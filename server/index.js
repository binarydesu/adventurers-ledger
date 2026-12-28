// Adventurer's Ledger server entry point.

import http from "node:http";
import https from "node:https";
import fs from "node:fs/promises";
import fsSync from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {loadConfig} from "./config.js";
import {Router, HttpError, sendJson, setSecurityHeaders, assertSameOrigin, clientIp, isHttps, oneLine, RateLimiter, buildCsp} from "./http.js";
import {NotSavedError, Store} from "./store.js";
import {Auth} from "./auth.js";
import {DataService} from "./datasvc.js";
import {LiveHub} from "./live.js";
import {ImageCache} from "./images.js";
import {registerApi, readSetupToken} from "./api.js";
import {sweepTrash} from "./trash.js";

// Defence in depth: no code path may add properties to Object.prototype (prototype pollution).
// LEDGER_UNFROZEN=1 turns this off for debugging only.
if (process.env.LEDGER_UNFROZEN !== "1") Object.freeze(Object.prototype);

const MIME = {
	".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
	".json": "application/json; charset=utf-8", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml",
	".png": "image/png", ".webp": "image/webp", ".ico": "image/x-icon", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8",
};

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
	const router = new Router();
	const csp = buildCsp(cfg.homebrewHosts);

	let setupToken = null;
	if (!auth.users.length) {
		setupToken = await readSetupToken(cfg.storageDir);
		log(`[setup] No accounts yet. Open the app and create the admin account with this setup token: ${setupToken}`);
	}
	const deps = {cfg, store, auth, data, live, images, limiter, get setupToken () { return setupToken; }, consumeSetupToken: async () => {
		setupToken = null;
		await fs.rm(path.join(cfg.storageDir, "setup-token.txt"), {force: true});
	}};
	const api = registerApi(router, deps);

	const staticRoot = cfg.staticDir;
	const hasStatic = fsSync.existsSync(path.join(staticRoot, "index.html"));

	async function serveStatic (req, res, pathname) {
		if (!hasStatic) {
			res.writeHead(404, {"Content-Type": "text/plain"});
			return res.end("Client not built. Run: npm run build");
		}
		let rel;
		try {
			rel = decodeURIComponent(pathname);
		} catch {
			res.writeHead(400);
			return res.end();
		}
		if (rel.includes("\0")) {
			res.writeHead(400);
			return res.end();
		}
		let file = path.resolve(staticRoot, `.${rel}`);
		if (!file.startsWith(staticRoot + path.sep) && file !== staticRoot) {
			res.writeHead(403);
			return res.end();
		}
		let stat = await fs.stat(file).catch(() => null);
		const isAsset = rel.startsWith("/assets/");
		if (!stat || stat.isDirectory()) {
			if (isAsset || path.extname(rel)) {
				res.writeHead(404, {"Content-Type": "text/plain"});
				return res.end("Not found");
			}
			file = path.join(staticRoot, "index.html"); // SPA fallback
			stat = await fs.stat(file);
		}
		const ext = path.extname(file).toLowerCase();
		const headers = {"Content-Type": MIME[ext] || "application/octet-stream", "Content-Length": stat.size};
		if (isAsset) headers["Cache-Control"] = "public, max-age=31536000, immutable";
		else headers["Cache-Control"] = "no-cache";
		if (path.basename(file) === "sw.js") headers["Service-Worker-Allowed"] = "/";
		res.writeHead(200, headers);
		if (req.method === "HEAD") return res.end();
		fsSync.createReadStream(file).pipe(res);
	}

	async function handler (req, res) {
		const started = Date.now();
		const secure = isHttps(req, cfg.trustProxy);
		setSecurityHeaders(res, {https: secure, hsts: cfg.hsts, csp});
		const ip = clientIp(req, cfg.trustProxy);
		let url;
		try {
			url = new URL(req.url, "http://localhost");
		} catch {
			res.writeHead(400);
			return res.end();
		}
		const pathname = url.pathname;
		try {
			if (!limiter.take(`all:${ip}`, 1200, 60e3)) throw new HttpError(429, "rate_limited", "Too many requests");
			if (pathname.startsWith("/api/")) {
				assertSameOrigin(req, cfg);
				const m = router.match(req.method, pathname);
				if (!m) throw new HttpError(404, "not_found", "Not found");
				if (m.methodNotAllowed) throw new HttpError(405, "method_not_allowed", "Method not allowed");
				const session = auth.resolveSession(req);
				const ctx = {req, res, url, params: m.params, user: session?.user || null, sessionKey: session?.sessionKey || null, ip};
				// Accounts created by an admin must set their own password first.
				if (ctx.user?.mustChangePassword && !["/api/session", "/api/account/password", "/api/logout"].includes(pathname)) throw new HttpError(403, "password_change_required", "Please set a new password first");
				await m.route.handler(ctx);
			} else if (req.method === "GET" || req.method === "HEAD") {
				await serveStatic(req, res, pathname);
			} else throw new HttpError(405, "method_not_allowed", "Method not allowed");
		} catch (e0) {
			const e = api.mapError(e0);
			if (e instanceof HttpError) {
				if (!res.headersSent) sendJson(res, e.status, {error: e.code, message: e.message});
				else res.end();
			} else {
				const ref = crypto.randomBytes(4).toString("hex");
				// The message can hold parts of the request. Only the lines of the stack stay lines.
				const [message, ...frames] = String(e0?.stack || e0).split(/\n(?=\s+at )/);
				console.error([`[error ${ref}] ${req.method} ${pathname}: ${oneLine(message)}`, ...frames].join("\n"));
				if (!res.headersSent) sendJson(res, 500, e0 instanceof NotSavedError ? {error: e0.code, message: e0.message} : {error: "internal", message: `Internal error (ref ${ref})`});
				else res.end();
			}
		} finally {
			if (cfg.logRequests && !pathname.startsWith("/assets/") && !pathname.endsWith("/events") && pathname !== "/api/health") {
				res.once("finish", () => log(`${req.method} ${pathname} ${res.statusCode} ${Date.now() - started}ms`));
			}
		}
	}

	let server;
	if (cfg.tlsCertFile && cfg.tlsKeyFile) {
		server = https.createServer({cert: fsSync.readFileSync(cfg.tlsCertFile), key: fsSync.readFileSync(cfg.tlsKeyFile), minVersion: "TLSv1.2"}, handler);
	} else server = http.createServer(handler);
	server.headersTimeout = 30_000;
	server.requestTimeout = 120_000;
	server.keepAliveTimeout = 10_000;
	server.maxHeadersCount = 100;

	let stopping = null;
	return {
		server,
		store,
		data,
		auth,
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
			stopping ??= (async () => {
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
			})();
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
