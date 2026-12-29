// Minimal HTTP toolkit: routing, JSON bodies with size limits, security headers, CSRF/origin checks,
// cookies and rate limiting. Node built-ins only.

import crypto from "node:crypto";

export class HttpError extends Error {
	constructor (status, code, message) {
		super(message || code);
		this.status = status;
		this.code = code;
	}
}

// --- Security headers --------------------------------------------------------------------------

export function buildCsp (connectHosts = []) {
	const extra = connectHosts.filter(h => /^https:\/\/[A-Za-z0-9.-]+$/.test(h)).join(" ");
	return [
		"default-src 'self'",
		"script-src 'self'",
		"style-src 'self'",
		"img-src 'self' data: blob:",
		"font-src 'self'",
		`connect-src 'self'${extra ? ` ${extra}` : ""}`,
		"manifest-src 'self'",
		"worker-src 'self'",
		"object-src 'none'",
		"base-uri 'none'",
		"form-action 'self'",
		"frame-ancestors 'none'",
	].join("; ");
}

export const CSP = buildCsp();

export function setSecurityHeaders (res, {https, hsts, csp = CSP}) {
	res.setHeader("Content-Security-Policy", csp);
	res.setHeader("X-Content-Type-Options", "nosniff");
	res.setHeader("Referrer-Policy", "no-referrer");
	res.setHeader("X-Frame-Options", "DENY");
	res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
	res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
	res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()");
	if (https && hsts) res.setHeader("Strict-Transport-Security", "max-age=31536000");
}

// --- Request context ---------------------------------------------------------------------------

/** Last value of a comma-separated forwarding header: the one our own reverse proxy added. */
function lastForwarded (value) {
	const parts = String(value || "").split(",").map(x => x.trim()).filter(Boolean);
	return parts.length ? parts[parts.length - 1] : "";
}

/**
 * Client address. With TRUST_PROXY exactly one reverse proxy is assumed in front of the app:
 * earlier X-Forwarded-For entries come from the client and can be forged, so only the last one counts.
 */
export function clientIp (req, trustProxy) {
	if (trustProxy) {
		const xff = lastForwarded(req.headers["x-forwarded-for"]).slice(0, 64);
		if (xff) return xff;
	}
	return req.socket.remoteAddress || "unknown";
}

export function isHttps (req, trustProxy) {
	if (req.socket.encrypted) return true;
	return Boolean(trustProxy) && lastForwarded(req.headers["x-forwarded-proto"]).toLowerCase() === "https";
}

export function requestOrigin (req, cfg) {
	if (cfg.publicUrl) return cfg.publicUrl;
	const proto = isHttps(req, cfg.trustProxy) ? "https" : "http";
	const host = (cfg.trustProxy && lastForwarded(req.headers["x-forwarded-host"])) || req.headers.host || "";
	return `${proto}://${String(host).trim()}`;
}

/**
 * CSRF defence for state-changing requests:
 * 1) SameSite=Strict session cookie, 2) custom header (forces a CORS preflight that we never answer),
 * 3) Origin / Sec-Fetch-Site must indicate same origin.
 */
export function assertSameOrigin (req, cfg) {
	if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return;
	if (req.headers["x-requested-with"] !== "ledger") throw new HttpError(403, "csrf", "Missing request header");
	const site = req.headers["sec-fetch-site"];
	if (site && !["same-origin", "none"].includes(site)) throw new HttpError(403, "csrf", "Cross-site request");
	const origin = req.headers.origin;
	if (origin && origin !== requestOrigin(req, cfg)) throw new HttpError(403, "csrf", "Origin mismatch");
}

// --- Cookies -----------------------------------------------------------------------------------

export function parseCookies (req) {
	const out = Object.create(null); // The names come from the browser.
	for (const part of String(req.headers.cookie || "").split(";")) {
		const ix = part.indexOf("=");
		if (ix < 0) continue;
		const k = part.slice(0, ix).trim();
		if (!k || k.length > 64) continue;
		let v = part.slice(ix + 1).trim();
		try {
			v = decodeURIComponent(v);
		} catch {
			continue; // malformed encoding: ignore this cookie instead of failing the request
		}
		out[k] = v.slice(0, 512);
	}
	return out;
}

export function serializeCookie (name, value, {maxAge, secure, path = "/"}) {
	const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${path}`, "HttpOnly", "SameSite=Strict"];
	if (secure) parts.push("Secure");
	if (maxAge != null) parts.push(`Max-Age=${Math.floor(maxAge)}`);
	return parts.join("; ");
}

/** Add a Set-Cookie header without replacing the ones already set. */
export function appendCookie (res, cookie) {
	const prev = res.getHeader("Set-Cookie");
	res.setHeader("Set-Cookie", prev == null ? [cookie] : [...(Array.isArray(prev) ? prev : [String(prev)]), cookie]);
}

// --- Bodies ------------------------------------------------------------------------------------

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export async function readJson (req, maxBytes = 64 * 1024) {
	const ct = String(req.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
	if (ct !== "application/json") throw new HttpError(415, "content_type", "Expected application/json");
	const len = Number(req.headers["content-length"] || 0);
	if (len > maxBytes) throw new HttpError(413, "too_large", "Request body too large");
	const chunks = [];
	let size = 0;
	for await (const chunk of req) {
		size += chunk.length;
		if (size > maxBytes) throw new HttpError(413, "too_large", "Request body too large");
		chunks.push(chunk);
	}
	const text = Buffer.concat(chunks).toString("utf8");
	if (!text) return {};
	if (jsonNestingDepth(text) > 64) throw new HttpError(400, "bad_json", "JSON nested too deeply");
	let body;
	try {
		body = JSON.parse(text, (k, v) => (FORBIDDEN_KEYS.has(k) ? undefined : v));
	} catch {
		throw new HttpError(400, "bad_json", "Invalid JSON");
	}
	return assertObject(body);
}

/** The routes read the fields of a body, so it must be an object. */
export function assertObject (body) {
	if (body === null || typeof body !== "object" || Array.isArray(body)) throw new HttpError(400, "bad_json", "Expected a JSON object");
	return body;
}

/** A text from outside for the log: in quotes, on one line, and without characters that change the display. */
export function quoted (text) {
	const escaped = c => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`;
	return JSON.stringify(String(text ?? "")).replace(/[\u007f-\u009f\u200e\u200f\u2028-\u202e\u2066-\u2069]/g, escaped);
}

/** The same for a longer text without quotes, such as the message of an error. */
export const oneLine = text => quoted(text).slice(1, -1).replace(/\\"/g, "\"");

/** Maximum nesting depth of JSON text, measured without parsing (linear, no recursion). */
export function jsonNestingDepth (text) {
	let depth = 0;
	let max = 0;
	let inString = false;
	for (let i = 0; i < text.length; ++i) {
		const c = text.charCodeAt(i);
		if (inString) {
			if (c === 92) i++; // backslash: skip the escaped character
			else if (c === 34) inString = false;
		} else if (c === 34) inString = true;
		else if (c === 123 || c === 91) {
			if (++depth > max) max = depth;
		} else if (c === 125 || c === 93) depth--;
	}
	return max;
}

export function sendJson (res, status, body, extraHeaders = {}) {
	const json = JSON.stringify(body);
	res.writeHead(status, {"Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extraHeaders});
	res.end(json);
}

// --- Router ------------------------------------------------------------------------------------

export class Router {
	constructor () {
		this.routes = [];
	}

	add (method, pattern, handler, opts = {}) {
		const keys = [];
		const re = new RegExp(`^${pattern.replace(/\//g, "\\/").replace(/:(\w+)/g, (m, k) => {
			keys.push(k);
			return "([A-Za-z0-9_-]{1,64})";
		}).replace(/\*$/, "(.*)")}$`);
		this.routes.push({method, re, keys, handler, opts, wildcard: pattern.endsWith("*")});
	}

	match (method, pathname) {
		let pathMatched = false;
		for (const r of this.routes) {
			const m = r.re.exec(pathname);
			if (!m) continue;
			pathMatched = true;
			if (r.method !== method && !(r.method === "GET" && method === "HEAD")) continue;
			const params = {};
			r.keys.forEach((k, i) => (params[k] = m[i + 1]));
			if (r.wildcard) params.rest = m[r.keys.length + 1];
			return {route: r, params};
		}
		return pathMatched ? {methodNotAllowed: true} : null;
	}
}

// --- Rate limiting (token bucket, in memory) ---------------------------------------------------

export class RateLimiter {
	constructor () {
		this.buckets = new Map();
		setInterval(() => this.sweep(), 60_000).unref?.();
	}

	bucket (key, capacity, windowMs) {
		const now = Date.now();
		let b = this.buckets.get(key);
		if (!b) {
			// Bounded memory even under a flood of distinct keys: drop the oldest buckets.
			if (this.buckets.size >= 50_000) {
				let n = 5_000;
				for (const k of this.buckets.keys()) {
					this.buckets.delete(k);
					if (--n <= 0) break;
				}
			}
			b = {tokens: capacity, updated: now, capacity, windowMs};
			this.buckets.set(key, b);
		}
		const refill = ((now - b.updated) / windowMs) * capacity;
		b.tokens = Math.min(capacity, b.tokens + refill);
		b.updated = now;
		return b;
	}

	/** Returns true if allowed. capacity tokens, refilled at capacity per windowMs. */
	take (key, capacity, windowMs, cost = 1) {
		const b = this.bucket(key, capacity, windowMs);
		if (b.tokens < cost) return false;
		b.tokens -= cost;
		return true;
	}

	/** True if a request would be allowed, without using a token. */
	available (key, capacity, windowMs, cost = 1) {
		return this.bucket(key, capacity, windowMs).tokens >= cost;
	}

	sweep () {
		const now = Date.now();
		for (const [k, b] of this.buckets) if (now - b.updated > b.windowMs * 2) this.buckets.delete(k);
	}
}

export function randomToken (bytes = 32) {
	return crypto.randomBytes(bytes).toString("base64url");
}

export function sha256 (s) {
	return crypto.createHash("sha256").update(s).digest("hex");
}

export function timingSafeEqualStr (a, b) {
	const ab = Buffer.from(String(a));
	const bb = Buffer.from(String(b));
	if (ab.length !== bb.length) return false;
	return crypto.timingSafeEqual(ab, bb);
}
