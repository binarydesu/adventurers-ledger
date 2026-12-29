// Server configuration from environment variables (with safe defaults).

import path from "node:path";
import {MIN_REGISTRATION_CODE} from "../shared/text-rules.js";

function bool (v, dflt) {
	if (v == null || v === "") return dflt;
	return ["1", "true", "yes", "on"].includes(String(v).toLowerCase());
}

function num (v, dflt, min, max) {
	const n = Number(v);
	if (!Number.isFinite(n)) return dflt;
	return Math.max(min, Math.min(max, n));
}

export function loadConfig (env = process.env) {
	const storageDir = path.resolve(env.STORAGE_DIR || "./storage");
	const cookieSecure = String(env.COOKIE_SECURE || "auto").toLowerCase();
	return {
		host: env.HOST || "0.0.0.0",
		port: num(env.PORT, 8080, 1, 65535),
		storageDir,
		cacheDir: path.join(storageDir, "cache"),
		staticDir: path.resolve(env.STATIC_DIR || "./client/dist"),
		publicUrl: env.PUBLIC_URL ? new URL(env.PUBLIC_URL).origin : null,
		trustProxy: bool(env.TRUST_PROXY, false),
		cookieSecure: ["true", "false", "auto"].includes(cookieSecure) ? cookieSecure : "auto",
		hsts: bool(env.HSTS, false),
		tlsCertFile: env.TLS_CERT_FILE || null,
		tlsKeyFile: env.TLS_KEY_FILE || null,
		sessionIdleHours: num(env.SESSION_IDLE_HOURS, 24 * 7, 1, 24 * 90),
		sessionMaxDays: num(env.SESSION_MAX_DAYS, 30, 1, 365),
		registration: ["open", "code", "closed"].includes(env.REGISTRATION) ? env.REGISTRATION : "closed",
		registrationCode: env.REGISTRATION_CODE?.length >= MIN_REGISTRATION_CODE ? env.REGISTRATION_CODE : null,
		// The start of the server writes them into the log.
		warnings: env.REGISTRATION_CODE && env.REGISTRATION_CODE.length < MIN_REGISTRATION_CODE
			? [`REGISTRATION_CODE is shorter than ${MIN_REGISTRATION_CODE} characters, so nobody can register with it`]
			: [],
		imgCacheMaxMb: num(env.IMG_CACHE_MAX_MB, 1024, 16, 1024 * 64),
		fivetoolsPublicUrl: env.FIVETOOLS_PUBLIC_URL || null,
		// A timer takes 24 days at most.
		dataRefreshHours: num(env.DATA_REFRESH_HOURS || 24, 24, 0.25, 24 * 24),
		logRequests: bool(env.LOG_REQUESTS, true),
		maxHomebrewMb: num(env.MAX_HOMEBREW_MB, 8, 1, 64),
		// Budget of the data build worker (protects the server from hostile or broken homebrew).
		buildMemoryMb: num(env.BUILD_MEMORY_MB, 512, 192, 8192),
		buildLoadTimeoutMs: num(env.BUILD_LOAD_TIMEOUT_MIN, 15, 1, 120) * 60e3,
		buildProcessTimeoutMs: num(env.BUILD_PROCESS_TIMEOUT_SEC, 120, 10, 3600) * 1e3,
		// Hosts the browser may download homebrew JSON from (client-side fetch, so the server never fetches user URLs).
		homebrewHosts: String(env.HOMEBREW_HOSTS ?? "https://raw.githubusercontent.com").split(",").map(s => s.trim()).filter(Boolean),
	};
}
