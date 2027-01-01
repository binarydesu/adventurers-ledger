// Loads raw 5etools JSON (and images) from a local directory or an HTTP(S) 5etools site.
// HTTP mode: Basic Auth (or extra headers), on-disk cache with ETag/Last-Modified revalidation,
// a refresh TTL, low concurrency and backoff on 429/5xx, so the source site sees very little traffic.

import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import {safeJsonParse, DataError} from "./sanitize.js";
import {safeFetch} from "./net-guard.js";
import {RequestQueue} from "./request-queue.js";
import {IMAGE_PATH_RE} from "../../shared/util.js";

const FILE_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}\.json$/;
const MAX_FILE_BYTES = 80 * 1024 * 1024;
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 60_000;
const USER_AGENT = "AdventurersLedger/1.0 (self-hosted character builder; fetches 5etools data once and caches it)";

const STATIC_FILES = new Set([
	"class/index.json", "class/fluff-index.json", "spells/index.json", "spells/fluff-index.json", "bestiary/index.json",
	"races.json", "backgrounds.json", "feats.json", "optionalfeatures.json",
	"items.json", "items-base.json", "magicvariants.json",
	"languages.json", "skills.json", "conditionsdiseases.json", "senses.json",
	"books.json", "adventures.json", "generated/gendata-spell-source-lookup.json",
	"names.json", "life.json", "actions.json",
	"loot.json", "book/book-phb.json", "book/book-xphb.json", "book/book-xdmg.json", "book/book-dmg.json", "book/book-xmm.json",
	"fluff-races.json", "fluff-backgrounds.json", "fluff-feats.json", "fluff-items.json", "fluff-optionalfeatures.json",
]);
/** The style sheet of the site, which has the colors of the books. It lies beside the folder "data". */
export const STYLES_FILE = "css/main.css";
const INDEXED_DIRS = new Set(["class", "spells", "bestiary"]);
/** Fetch a picture of homebrew. The address comes from the build, on a host that the operator allows. A redirect is refused. */
export async function fetchBrewImage (url) {
	const headers = {"User-Agent": USER_AGENT, "Accept": "image/webp,image/png,image/jpeg,image/gif"};
	const res = await safeFetch(url, {headers, maxBytes: MAX_IMAGE_BYTES, timeoutMs: FETCH_TIMEOUT_MS, maxRedirects: 0});
	const type = String(res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
	if (res.status !== 200 || !IMAGE_TYPES.has(type)) throw new DataError("not an image");
	return {buf: res.buf, type};
}

export {IMAGE_PATH_RE};
const IMAGE_TYPES = new Set(["image/webp", "image/png", "image/jpeg", "image/gif"]);

export function isAllowedDataPath (rel) {
	if (STATIC_FILES.has(rel)) return true;
	const parts = rel.split("/");
	return parts.length === 2 && INDEXED_DIRS.has(parts[0]) && FILE_NAME_RE.test(parts[1]);
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

/**
 * Build the loader configuration from environment variables.
 * FIVETOOLS_DIR | FIVETOOLS_URL (+ FIVETOOLS_USER, FIVETOOLS_PASS | FIVETOOLS_PASS_FILE, FIVETOOLS_HEADERS_FILE, FIVETOOLS_IMG_URL)
 */
export async function loaderConfigFromEnv (env = process.env) {
	const cfg = {};
	if (env.FIVETOOLS_DIR) cfg.dir = env.FIVETOOLS_DIR;
	if (env.FIVETOOLS_URL) {
		const u = new URL(env.FIVETOOLS_URL);
		if (u.username || u.password) {
			cfg.user = decodeURIComponent(u.username);
			cfg.pass = decodeURIComponent(u.password);
			u.username = "";
			u.password = "";
		}
		cfg.url = u.toString();
	}
	if (env.FIVETOOLS_USER) cfg.user = env.FIVETOOLS_USER;
	if (env.FIVETOOLS_PASS) cfg.pass = env.FIVETOOLS_PASS;
	if (env.FIVETOOLS_PASS_FILE) cfg.pass = (await fs.readFile(env.FIVETOOLS_PASS_FILE, "utf8")).trim();
	if (env.FIVETOOLS_HEADERS_FILE) {
		const parsed = safeJsonParse(await fs.readFile(env.FIVETOOLS_HEADERS_FILE, "utf8"), {maxDepth: 2});
		cfg.headers = {};
		for (const [k, v] of Object.entries(parsed || {})) {
			if (/^[A-Za-z0-9-]{1,64}$/.test(k) && typeof v === "string" && v.length < 4096 && !/[\r\n]/.test(v)) cfg.headers[k] = v;
		}
	}
	if (env.FIVETOOLS_IMG_URL) cfg.imgUrl = env.FIVETOOLS_IMG_URL;
	return cfg;
}

export class DataLoader {
	/**
	 * @param {{dir?: string, url?: string, user?: string, pass?: string, headers?: object, imgUrl?: string, cacheDir?: string, refreshHours?: number}} cfg
	 * @param {RequestQueue} [queue] what limits the requests to the source, together with other loaders
	 */
	constructor (cfg, queue = new RequestQueue()) {
		this.cfg = cfg;
		this.queue = queue;
		this.stats = {network: 0, notModified: 0, cacheHits: 0, errors: 0};
		/** How many files came with another text than the copy on the disk, or without a copy. */
		this.changed = 0;
		/** When the source was asked about the oldest file that came from the cache without a question. */
		this.askedAt = null;
		if (cfg.dir) {
			this.mode = "dir";
		} else if (cfg.url) {
			const u = new URL(cfg.url);
			if (!["http:", "https:"].includes(u.protocol)) throw new DataError("FIVETOOLS_URL must be http(s)");
			if (!u.pathname.endsWith("/")) u.pathname += "/";
			this.base = u;
			this.imgBase = new URL(cfg.imgUrl || "img/", u);
			if (!this.imgBase.pathname.endsWith("/")) this.imgBase.pathname += "/";
			this.mode = "url";
		} else throw new DataError("No 5etools data source configured (FIVETOOLS_DIR or FIVETOOLS_URL)");
		this.forceRevalidate = false;
	}

	/** Description safe for display (never includes credentials). */
	describe () {
		if (this.mode === "dir") return {mode: "dir", location: path.resolve(this.cfg.dir)};
		let auth = "none";
		if (this.cfg.user) auth = "basic";
		else if (this.cfg.headers) auth = "headers";
		const addressOf = base => base.origin + base.pathname;
		return {mode: "url", location: addressOf(this.base), auth, images: addressOf(this.imgBase)};
	}

	/** The headers for an address. The password and the extra headers of the operator go only to the site of the data. */
	_headers (url, extra = {}) {
		const headers = {"User-Agent": USER_AGENT, ...extra};
		if (url.origin !== this.base.origin) return {headers};
		const siteHeaders = {...this.cfg.headers};
		if (this.cfg.user) siteHeaders.Authorization = `Basic ${Buffer.from(`${this.cfg.user}:${this.cfg.pass || ""}`).toString("base64")}`;
		return {headers, siteHeaders};
	}

	async _resolveDataDir () {
		if (this._dataDir) return this._dataDir;
		const root = path.resolve(this.cfg.dir);
		for (const cand of [path.join(root, "data"), root]) {
			try {
				await fs.access(path.join(cand, "class", "index.json"));
				this._dataDir = cand;
				this._rootDir = cand === root ? path.dirname(root) : root;
				return cand;
			} catch { /* try next */ }
		}
		throw new DataError(`No 5etools data found under ${root}`);
	}

	/** Each address has a folder of its own, so the files and the ETags of another site never count for this one. */
	_cacheDir () {
		return path.join(this.cfg.cacheDir, "data", crypto.createHash("sha256").update(this.base.href).digest("hex").slice(0, 16));
	}

	_cachePaths (rel) {
		const name = crypto.createHash("sha256").update(rel).digest("hex").slice(0, 40);
		return {body: path.join(this._cacheDir(), `${name}.json`), meta: path.join(this._cacheDir(), `${name}.meta.json`)};
	}

	/** Delete what other addresses left in the cache, and the files of a version before these folders. */
	async forgetOtherSites () {
		if (!this.cfg.cacheDir) return;
		const root = path.join(this.cfg.cacheDir, "data");
		const own = this.mode === "url" ? path.basename(this._cacheDir()) : null;
		for (const name of await fs.readdir(root).catch(() => [])) {
			if (name === own) continue;
			await fs.rm(path.join(root, name), {recursive: true, force: true}).catch(() => {});
		}
	}

	/** A request that waits because the source is busy keeps its place in the queue. */
	_fetchWithRetry (url, init, limits) {
		return this.queue.run(() => this._fetchNow(url, init, limits));
	}

	async _fetchNow (url, init, {maxBytes}) {
		let attempt = 0;
		for (;;) {
			// safeFetch checks every connection (and redirect) against link-local and metadata addresses.
			const res = await safeFetch(url, {...init, maxBytes, timeoutMs: FETCH_TIMEOUT_MS});
			if ((res.status === 429 || res.status >= 500) && attempt < 3) {
				const retryAfter = Math.min(60, Number(res.headers.get("retry-after")) || 2 ** (attempt + 1));
				attempt++;
				await sleep(retryAfter * 1000);
				continue;
			}
			if (res.status === 304) return {status: 304, headers: res.headers};
			if (res.status < 200 || res.status >= 300) throw new DataError(`HTTP ${res.status}`);
			if (res.buf.length > maxBytes) throw new DataError("too large");
			return {status: 200, headers: res.headers, buf: res.buf};
		}
	}

	async loadText (rel) {
		const isStyles = rel === STYLES_FILE;
		if (!isStyles && !isAllowedDataPath(rel)) throw new DataError(`Path not allowed: ${rel}`);
		if (this.mode === "dir") {
			const dataDir = await this._resolveDataDir();
			const folder = isStyles ? this._rootDir : dataDir;
			const full = path.resolve(folder, rel);
			if (!full.startsWith(folder + path.sep)) throw new DataError("Path outside data directory");
			const stat = await fs.stat(full);
			if (stat.size > MAX_FILE_BYTES) throw new DataError(`${rel} is too large`);
			return fs.readFile(full, "utf8");
		}

		// URL mode with on-disk cache.
		const cache = this.cfg.cacheDir ? this._cachePaths(rel) : null;
		let meta = null;
		if (cache) {
			try {
				meta = JSON.parse(await fs.readFile(cache.meta, "utf8"));
			} catch { /* no cache yet */ }
			const fresh = meta && !this.forceRevalidate && Date.now() - meta.checkedAt < (this.cfg.refreshHours || 24) * 3600e3;
			if (fresh) {
				try {
					const text = await fs.readFile(cache.body, "utf8");
					this.stats.cacheHits++;
					this.askedAt = Math.min(this.askedAt ?? meta.checkedAt, meta.checkedAt);
					return text;
				} catch { meta = null; }
			}
		}
		const url = new URL(isStyles ? rel : `data/${rel}`, this.base);
		const extra = {"Accept": isStyles ? "text/css" : "application/json"};
		if (meta?.etag) extra["If-None-Match"] = meta.etag;
		if (meta?.lastModified) extra["If-Modified-Since"] = meta.lastModified;
		try {
			const res = await this._fetchWithRetry(url, this._headers(url, extra), {maxBytes: MAX_FILE_BYTES});
			if (res.status === 304 && cache) {
				this.stats.notModified++;
				await fs.writeFile(cache.meta, JSON.stringify({...meta, checkedAt: Date.now()}));
				return fs.readFile(cache.body, "utf8");
			}
			this.stats.network++;
			const text = res.buf.toString("utf8");
			if (!cache || text !== await fs.readFile(cache.body, "utf8").catch(() => null)) this.changed++;
			if (cache) {
				await fs.mkdir(path.dirname(cache.body), {recursive: true});
				await fs.writeFile(cache.body, text);
				const meta = {rel, etag: res.headers.get("etag"), lastModified: res.headers.get("last-modified"), checkedAt: Date.now()};
				await fs.writeFile(cache.meta, JSON.stringify(meta));
			}
			return text;
		} catch (e) {
			this.stats.errors++;
			// Source unreachable: fall back to the cached copy, however old.
			if (cache) {
				try {
					return await fs.readFile(cache.body, "utf8");
				} catch { /* no cache */ }
			}
			// Network errors carry a code such as ENOTFOUND or ECONNREFUSED.
			const code = e?.code || e?.cause?.code || e?.cause?.name || "";
			throw new DataError(`${rel}: ${e.name === "AbortError" ? "timed out" : e.message}${code && !String(e.message).includes(code) ? ` (${code})` : ""}`);
		}
	}

	async loadJson (rel, {optional = false} = {}) {
		try {
			return safeJsonParse(await this.loadText(rel), {maxDepth: 80});
		} catch (e) {
			if (optional) return null;
			throw e;
		}
	}

	/** The style sheet of the site, or null. A copy can have the data only. */
	loadStyles () {
		return this.loadText(STYLES_FILE).catch(() => null);
	}

	/** Load all files listed in an index.json (e.g. class/index.json). */
	async loadIndexed (dir, indexName = "index.json") {
		const index = await this.loadJson(`${dir}/${indexName}`, {optional: indexName !== "index.json"});
		const files = [...new Set(Object.values(index || {}).filter(f => typeof f === "string" && FILE_NAME_RE.test(f)))];
		// The order of the index, not of the answers, so the same files always give the same data.
		const out = [];
		let next = 0;
		const workers = Array.from({length: 4}, async () => {
			while (next < files.length) {
				const i = next++;
				out[i] = await this.loadJson(`${dir}/${files[i]}`, {optional: true});
			}
		});
		await Promise.all(workers);
		return out.filter(Boolean);
	}

	/**
	 * Fetch an image by 5etools-internal path (e.g. "races/XPHB/Elf.webp").
	 * Returns {buf, type}. Only paths matching IMAGE_PATH_RE are accepted; never full URLs.
	 */
	async loadImage (imgPath) {
		if (!IMAGE_PATH_RE.test(imgPath)) throw new DataError("invalid image path");
		const ext = imgPath.split(".").pop().toLowerCase();
		const type = {webp: "image/webp", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif"}[ext];
		if (this.mode === "dir") {
			await this._resolveDataDir();
			const imgRoot = path.join(this._rootDir, "img");
			const full = path.resolve(imgRoot, imgPath);
			if (!full.startsWith(imgRoot + path.sep)) throw new DataError("invalid image path");
			const stat = await fs.stat(full);
			if (stat.size > MAX_IMAGE_BYTES) throw new DataError("image too large");
			return {buf: await fs.readFile(full), type};
		}
		const url = new URL(imgPath.split("/").map(encodeURIComponent).join("/"), this.imgBase);
		if (url.origin !== this.imgBase.origin || !url.pathname.startsWith(this.imgBase.pathname)) throw new DataError("invalid image path");
		const res = await this._fetchWithRetry(url, this._headers(url, {"Accept": "image/webp,image/png,image/jpeg,image/gif"}), {maxBytes: MAX_IMAGE_BYTES});
		const ct = String(res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
		if (!IMAGE_TYPES.has(ct)) throw new DataError("not an image");
		return {buf: res.buf, type: ct};
	}
}
