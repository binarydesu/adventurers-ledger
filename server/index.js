// Adventurer's Ledger server entry point.

import http from "node:http";
import https from "node:https";
import fs from "node:fs/promises";
import fsSync from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {loadConfig} from "./config.js";
import {
	Router, HttpError, sendJson, setSecurityHeaders, assertSameOrigin, clientIp, isHttps, oneLine, RateLimiter, buildCsp,
} from "./http.js";
import {NotSavedError, Store} from "./store.js";
import {Auth} from "./auth.js";
import {DataService} from "./datasvc.js";
import {LiveHub} from "./live.js";
import {ImageCache} from "./images.js";
import {registerApi, readSetupToken} from "./api.js";
import {staticFiles} from "./static-files.js";
import {sweepTrash} from "./trash.js";

// Defence in depth: no code path may add properties to Object.prototype (prototype pollution).
// LEDGER_UNFROZEN=1 turns this off for debugging only.
if (process.env.LEDGER_UNFROZEN !== "1") Object.freeze(Object.prototype);

/** What a user can still do who has to set an own password first. */
const PATHS_WITHOUT_PASSWORD = ["/api/session", "/api/account/password", "/api/logout"];

/** The token for the first account, until this account is there. */
async function setupTokenOf (auth, cfg, log) {
	let token = null;
	if (!auth.users.length) {
		token = await readSetupToken(cfg.storageDir);
		log(`[setup] No accounts yet. Open the app and create the admin account with this setup token: ${token}`);
	}
	return {
		get value () {
			return token;
		},
		consume: async () => {
			token = null;
			await fs.rm(path.join(cfg.storageDir, "setup-token.txt"), {force: true});
		},
	};
}

/** An error that the code did not expect. The log has its text, and the client gets only the number of the entry. */
function answerUnexpected (req, res, pathname, error) {
	const ref = crypto.randomBytes(4).toString("hex");
	// The message can hold parts of the request. Only the lines of the stack stay lines.
	const [message, ...frames] = String(error?.stack || error).split(/\n(?=\s+at )/);
	console.error([`[error ${ref}] ${req.method} ${pathname}: ${oneLine(message)}`, ...frames].join("\n"));
	if (res.headersSent) res.end();
	else if (error instanceof NotSavedError) sendJson(res, 500, {error: error.code, message: error.message});
	else sendJson(res, 500, {error: "internal", message: `Internal error (ref ${ref})`});
}

function answerError (req, res, pathname, error, mapError) {
	const known = mapError(error);
	if (!(known instanceof HttpError)) answerUnexpected(req, res, pathname, error);
	else if (res.headersSent) res.end();
	else sendJson(res, known.status, {error: known.code, message: known.message});
}

/** The function that answers each request: the routes below /api/, and the files of the client. */
function requestHandler ({cfg, auth, limiter, log}, router, mapError) {
	const csp = buildCsp(cfg.homebrewHosts);
	const serveStatic = staticFiles(cfg.staticDir);

	const answerApi = async (req, res, url, ip) => {
		assertSameOrigin(req, cfg);
		const match = router.match(req.method, url.pathname);
		if (!match) throw new HttpError(404, "not_found", "Not found");
		if (match.methodNotAllowed) throw new HttpError(405, "method_not_allowed", "Method not allowed");
		const session = auth.resolveSession(req);
		const ctx = {req, res, url, params: match.params, user: session?.user || null, sessionKey: session?.sessionKey || null, ip};
		// Accounts created by an admin must set their own password first.
		if (ctx.user?.mustChangePassword && !PATHS_WITHOUT_PASSWORD.includes(url.pathname)) {
			throw new HttpError(403, "password_change_required", "Please set a new password first");
		}
		await match.route.handler(ctx);
	};

	const answer = async (req, res, url, ip) => {
		if (!limiter.take(`all:${ip}`, 1200, 60e3)) throw new HttpError(429, "rate_limited", "Too many requests");
		if (url.pathname.startsWith("/api/")) await answerApi(req, res, url, ip);
		else if (req.method === "GET" || req.method === "HEAD") await serveStatic(req, res, url.pathname);
		else throw new HttpError(405, "method_not_allowed", "Method not allowed");
	};

	/** The files of the client, the live streams and the health check would fill the log. */
	const isLogged = pathname => cfg.logRequests && !pathname.startsWith("/assets/") && !pathname.endsWith("/events") && pathname !== "/api/health";

	return async (req, res) => {
		const started = Date.now();
		setSecurityHeaders(res, {https: isHttps(req, cfg.trustProxy), hsts: cfg.hsts, csp});
		const ip = clientIp(req, cfg.trustProxy);
		if (!URL.canParse(req.url, "http://localhost")) {
			res.writeHead(400);
			return res.end();
		}
		const url = new URL(req.url, "http://localhost");
		const {pathname} = url;
		// Before the answer: a short one is complete at once.
		if (isLogged(pathname)) res.once("finish", () => log(`${req.method} ${pathname} ${res.statusCode} ${Date.now() - started}ms`));
		try {
			await answer(req, res, url, ip);
		} catch (e) {
			answerError(req, res, pathname, e, mapError);
		}
	};
}

/** An HTTPS server when the settings have a certificate, else an HTTP server. */
function httpServer (cfg, handler) {
	const isSecure = cfg.tlsCertFile && cfg.tlsKeyFile;
	const certificate = isSecure && {cert: fsSync.readFileSync(cfg.tlsCertFile), key: fsSync.readFileSync(cfg.tlsKeyFile), minVersion: "TLSv1.2"};
	const server = isSecure ? https.createServer(certificate, handler) : http.createServer(handler);
	server.headersTimeout = 30_000;
	server.requestTimeout = 120_000;
	server.keepAliveTimeout = 10_000;
	server.maxHeadersCount = 100;
	return server;
}

/** Take no new requests, let the running ones end, and write what is not saved yet. `grace` is in milliseconds. */
async function shutDown ({server, live, data, store}, grace) {
	// close() takes no new connections and calls back when the last one has ended.
	const closed = new Promise(resolve => server.close(resolve));
	// The live stream of an open page never ends by itself.
	live.closeAll();
	data.close();
	server.closeIdleConnections?.();
	// A running request gets some seconds. Then its connection is cut.
	const cut = setTimeout(() => server.closeAllConnections?.(), grace);
	await closed;
	clearTimeout(cut);
	await store.flush();
}

/** {server, store, data, auth, start(), stop()}. The server listens after `start`. */
export async function createServer (cfg = loadConfig(), {log = console.log} = {}) {
	const store = new Store(cfg.storageDir);
	await store.init();
	await sweepTrash(store);
	setInterval(() => sweepTrash(store).catch(e => log(`[store] trash: ${e.message}`)), 3600e3).unref();
	const auth = new Auth(store, cfg);
	const data = new DataService({store, cfg, log});
	const live = new LiveHub({isSessionValid: key => auth.sessionValid(key)});
	const images = new ImageCache({dir: path.join(cfg.cacheDir, "img"), maxBytes: cfg.imgCacheMaxMb * 1024 * 1024, loaderRef: () => data});
	await images.init();
	const limiter = new RateLimiter();
	const setupToken = await setupTokenOf(auth, cfg, log);

	const router = new Router();
	const deps = {
		cfg, store, auth, data, live, images, limiter,
		get setupToken () {
			return setupToken.value;
		},
		consumeSetupToken: setupToken.consume,
	};
	const {mapError} = registerApi(router, deps);
	const server = httpServer(cfg, requestHandler({cfg, auth, limiter, log}, router, mapError));

	let stopping = null;
	return {
		server, store, data, auth,
		async start () {
			await new Promise(resolve => server.listen(cfg.port, cfg.host, resolve));
			const addr = server.address();
			log(`Adventurer's Ledger listening on ${cfg.tlsCertFile ? "https" : "http"}://${addr.address}:${addr.port}`);
			for (const text of cfg.warnings || []) log(`[config] ${text}`);
			data.init().catch(e => log(`[data] ${e.message}`));
			return addr;
		},
		/** Stop the server. A second call waits for the same stop. */
		stop ({grace = 5000} = {}) {
			stopping ??= shutDown({server, live, data, store}, grace);
			return stopping;
		},
	};
}

// Run directly
if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith(path.join("server", "index.js"))) {
	const app = await createServer();
	await app.start();
	let closing = false;
	const shutdown = async sig => {
		// A further Ctrl+C changes nothing: the shutdown runs already.
		if (closing) return;
		closing = true;
		console.log(`[server] ${sig} received, shutting down`);
		// A last safeguard, so that the process ends even when something hangs.
		setTimeout(() => process.exit(1), 15_000).unref();
		await app.stop().catch(e => console.error(`[server] shutdown: ${e.message}`));
		process.exit(0);
	};
	process.on("SIGINT", () => shutdown("SIGINT"));
	process.on("SIGTERM", () => shutdown("SIGTERM"));
	// Windows sends SIGHUP when the console window closes: save pending writes first.
	process.on("SIGHUP", () => shutdown("SIGHUP"));
}
