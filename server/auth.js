// Accounts and sessions.
// Passwords: scrypt (OWASP setting N=2^15, r=8, p=3 - 32 MiB), per-user salt, constant-time compare,
// limited hashing concurrency. Sessions: random 256-bit tokens, stored server-side only as SHA-256 hashes,
// idle + absolute timeouts, HttpOnly + SameSite=Strict (+ Secure / __Host- prefix on HTTPS) cookies.

import crypto from "node:crypto";
import {promisify} from "node:util";
import {HttpError, randomToken, sha256, parseCookies, serializeCookie, appendCookie, isHttps} from "./http.js";
import {newId} from "./store.js";

const scrypt = promisify(crypto.scrypt);
const SCRYPT = {N: 2 ** 15, r: 8, p: 3, keylen: 32};
const SCRYPT_OPTS = {N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p, maxmem: 64 * 1024 * 1024};
// A stored hash has exactly this shape (a restore checks it before it accepts a hash from a backup file).
export const PASSHASH_RE = new RegExp(`^scrypt\\$${SCRYPT.N}\\$${SCRYPT.r}\\$${SCRYPT.p}\\$[A-Za-z0-9+/]{22}==\\$[A-Za-z0-9+/]{43}=$`);
export const USERNAME_RE =/^[A-Za-z0-9_.-]{3,32}$/;
export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 200;

// Allow at most 2 concurrent hashes (memory-hard KDF) to keep memory bounded under load.
let active = 0;
const waiting = [];
async function withHashSlot (fn) {
	if (active >= 2) await new Promise(r => waiting.push(r));
	active++;
	try {
		return await fn();
	} finally {
		active--;
		waiting.shift()?.();
	}
}

export async function hashPassword (password) {
	const salt = crypto.randomBytes(16);
	const key = await withHashSlot(() => scrypt(password.normalize("NFKC"), salt, SCRYPT.keylen, SCRYPT_OPTS));
	return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString("base64")}$${key.toString("base64")}`;
}

export async function verifyPassword (password, stored) {
	const [alg, N, r, p, saltB64, keyB64] = String(stored || "").split("$");
	if (alg !== "scrypt") return false;
	const expected = Buffer.from(keyB64 || "", "base64");
	const salt = Buffer.from(saltB64 || "", "base64");
	const cost = {N: Number(N), r: Number(r), p: Number(p), maxmem: 64 * 1024 * 1024};
	const key = await withHashSlot(() => scrypt(password.normalize("NFKC"), salt, expected.length || 32, cost));
	return expected.length === key.length && crypto.timingSafeEqual(expected, key);
}

// Hash used when the user does not exist, so login timing does not reveal valid usernames.
let dummyHash = null;
async function getDummyHash () {
	dummyHash ||= await hashPassword(randomToken(12));
	return dummyHash;
}

export function validatePassword (pw) {
	if (typeof pw !== "string" || pw.length < PASSWORD_MIN) throw new HttpError(400, "weak_password", `Password must have at least ${PASSWORD_MIN} characters`);
	if (pw.length > PASSWORD_MAX) throw new HttpError(400, "password_too_long", "Password too long");
}

export function validateUsername (name) {
	if (typeof name !== "string" || !USERNAME_RE.test(name)) throw new HttpError(400, "invalid_username", "Username: 3-32 characters (letters, digits, . _ -)");
}

export class Auth {
	constructor (store, cfg) {
		this.store = store;
		this.cfg = cfg;
	}

	get users () {
		return this.store.users.data.users;
	}

	findUserByName (name) {
		const n = String(name || "").toLowerCase();
		return this.users.find(u => u.username.toLowerCase() === n) || null;
	}

	findUser (id) {
		return this.users.find(u => u.id === id) || null;
	}

	publicUser (u) {
		if (!u) return null;
		return {
			id: u.id,
			username: u.username,
			role: u.role,
			createdAt: u.createdAt,
			disabled: Boolean(u.disabled),
			mustChangePassword: Boolean(u.mustChangePassword),
		};
	}

	async createUser ({username, password, role = "user", mustChangePassword = false}) {
		validateUsername(username);
		validatePassword(password);
		if (this.findUserByName(username)) throw new HttpError(409, "username_taken", "Username already taken");
		const passHash = await hashPassword(password);
		// Somebody else can have taken the name during the work on the hash.
		if (this.findUserByName(username)) throw new HttpError(409, "username_taken", "Username already taken");
		const user = {id: newId(), username, role, passHash, createdAt: new Date().toISOString(), mustChangePassword};
		this.users.push(user);
		await this.store.users.save();
		return user;
	}

	async checkCredentials (username, password) {
		if (typeof username !== "string" || typeof password !== "string" || password.length > PASSWORD_MAX || username.length > 64) {
			await verifyPassword("x", await getDummyHash());
			return null;
		}
		const user = this.findUserByName(username);
		const ok = await verifyPassword(password, user?.passHash || await getDummyHash());
		if (!user || !ok || user.disabled) return null;
		return user;
	}

	async setPassword (user, password, {mustChange = false} = {}) {
		validatePassword(password);
		user.passHash = await hashPassword(password);
		user.mustChangePassword = mustChange;
		await this.store.users.save();
	}

	// --- Sessions

	cookieName (secure) {
		return secure ? "__Host-ledger_sid" : "ledger_sid";
	}

	isSecureRequest (req) {
		if (this.cfg.cookieSecure === "true") return true;
		if (this.cfg.cookieSecure === "false") return false;
		return isHttps(req, this.cfg.trustProxy);
	}

	async createSession (res, req, user) {
		const token = randomToken(32);
		const now = Date.now();
		this.store.sessions.data.sessions[sha256(token)] = {userId: user.id, createdAt: now, lastSeen: now};
		this.pruneSessions();
		await this.store.sessions.save();
		const secure = this.isSecureRequest(req);
		res.setHeader("Set-Cookie", serializeCookie(this.cookieName(secure), token, {maxAge: this.cfg.sessionMaxDays * 86400, secure}));
		this.issueDeviceCookie(res, req, user.username);
	}

	// --- Device cookies
	// After a successful sign-in the browser gets a signed "device" cookie for that account. Failed
	// sign-ins from a browser with this cookie count against the cookie only. So strangers who guess
	// passwords from many addresses cannot lock the owner out of the browsers they already use.

	deviceKey () {
		const data = this.store.sessions.data;
		if (typeof data.deviceKey !== "string" || data.deviceKey.length !== 64) {
			data.deviceKey = crypto.randomBytes(32).toString("hex");
			this.store.sessions.saveSoon();
		}
		return Buffer.from(data.deviceKey, "hex");
	}

	deviceMac (username, nonce) {
		return crypto.createHmac("sha256", this.deviceKey()).update(`${String(username).toLowerCase()}|${nonce}`).digest("base64url").slice(0, 32);
	}

	issueDeviceCookie (res, req, username) {
		const nonce = crypto.randomBytes(12).toString("base64url");
		const secure = this.isSecureRequest(req);
		appendCookie(res, serializeCookie("ledger_dev", `${nonce}.${this.deviceMac(username, nonce)}`, {maxAge: 180 * 86400, secure, path: "/api/login"}));
	}

	/** The nonce of a valid device cookie for this account, or null. */
	deviceNonce (req, username) {
		const raw = parseCookies(req).ledger_dev;
		if (typeof raw !== "string" || raw.length > 80) return null;
		const [nonce, mac] = raw.split(".");
		if (!nonce || !mac || !/^[A-Za-z0-9_-]{16}$/.test(nonce)) return null;
		const want = Buffer.from(this.deviceMac(username, nonce));
		const got = Buffer.from(mac);
		return got.length === want.length && crypto.timingSafeEqual(got, want) ? nonce : null;
	}

	/** Returns {user, sessionKey} or null. */
	resolveSession (req) {
		const cookies = parseCookies(req);
		const token = cookies["__Host-ledger_sid"] || cookies.ledger_sid;
		if (!token || token.length < 20 || token.length > 100) return null;
		const key = sha256(token);
		const s = this.store.sessions.data.sessions[key];
		if (!s) return null;
		const now = Date.now();
		if (now - s.lastSeen > this.cfg.sessionIdleHours * 3600e3 || now - s.createdAt > this.cfg.sessionMaxDays * 86400e3) {
			delete this.store.sessions.data.sessions[key];
			this.store.sessions.saveSoon();
			return null;
		}
		const user = this.findUser(s.userId);
		if (!user || user.disabled) return null;
		if (now - s.lastSeen > 60_000) {
			s.lastSeen = now;
			this.store.sessions.saveSoon();
		}
		return {user, sessionKey: key};
	}

	/** True while a session exists, has not expired, and its user may still sign in. Read-only. */
	sessionValid (key) {
		const s = this.store.sessions.data.sessions[key];
		if (!s) return false;
		const now = Date.now();
		if (now - s.lastSeen > this.cfg.sessionIdleHours * 3600e3 || now - s.createdAt > this.cfg.sessionMaxDays * 86400e3) return false;
		const user = this.findUser(s.userId);
		return Boolean(user && !user.disabled);
	}

	async destroySession (res, req, sessionKey) {
		if (sessionKey) delete this.store.sessions.data.sessions[sessionKey];
		await this.store.sessions.save();
		const secure = this.isSecureRequest(req);
		res.setHeader("Set-Cookie", serializeCookie(this.cookieName(secure), "", {maxAge: 0, secure}));
	}

	async destroyUserSessions (userId, exceptKey = null) {
		const {sessions} = this.store.sessions.data;
		for (const [k, s] of Object.entries(sessions)) if (s.userId === userId && k !== exceptKey) delete sessions[k];
		await this.store.sessions.save();
	}

	pruneSessions () {
		const now = Date.now();
		const {sessions} = this.store.sessions.data;
		for (const [k, s] of Object.entries(sessions)) {
			const isIdle = now - s.lastSeen > this.cfg.sessionIdleHours * 3600e3;
			const isOld = now - s.createdAt > this.cfg.sessionMaxDays * 86400e3;
			if (isIdle || isOld) delete sessions[k];
		}
	}
}
