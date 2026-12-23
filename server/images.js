// Image cache: images are fetched on first use, stored on disk and served from this server. They come from the configured
// 5etools source, or for homebrew from a host of HOMEBREW_HOSTS. A request names only a path (no arbitrary URLs).

import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import {IMAGE_PATH_RE} from "./data/loader.js";

export class ImageCache {
	constructor ({dir, maxBytes, loaderRef}) {
		this.dir = dir;
		this.maxBytes = maxBytes;
		this.loaderRef = loaderRef; // () => DataService
		this.inflight = new Map();
		this.missing = new Map(); // path -> timestamp of last failure (negative cache)
		this.upstreamActive = 0;
	}

	async init () {
		await fs.mkdir(this.dir, {recursive: true, mode: 0o700});
	}

	fileFor (imgPath) {
		const h = crypto.createHash("sha256").update(imgPath).digest("hex");
		return path.join(this.dir, h.slice(0, 2), `${h}.bin`);
	}

	/** Returns {buf, type} or null if unavailable. */
	async get (imgPath) {
		if (!IMAGE_PATH_RE.test(imgPath)) return null;
		const file = this.fileFor(imgPath);
		try {
			const [buf, meta] = await Promise.all([fs.readFile(file), fs.readFile(`${file}.type`, "utf8")]);
			fs.utimes(file, new Date(), new Date()).catch(() => {});
			return {buf, type: meta.trim()};
		} catch { /* not cached */ }
		const failedAt = this.missing.get(imgPath);
		if (failedAt && Date.now() - failedAt < 3600e3) return null;
		if (this.inflight.has(imgPath)) return this.inflight.get(imgPath);
		const p = this.fetchAndStore(imgPath, file).finally(() => this.inflight.delete(imgPath));
		this.inflight.set(imgPath, p);
		return p;
	}

	async fetchAndStore (imgPath, file) {
		if (this.upstreamActive >= 4) await new Promise(r => setTimeout(r, 250));
		this.upstreamActive++;
		try {
			const {buf, type} = await this.loaderRef().loadImage(imgPath);
			await fs.mkdir(path.dirname(file), {recursive: true, mode: 0o700});
			await fs.writeFile(file, buf, {mode: 0o600});
			await fs.writeFile(`${file}.type`, type, {mode: 0o600});
			this.maybeEvict();
			return {buf, type};
		} catch {
			this.missing.set(imgPath, Date.now());
			if (this.missing.size > 5000) this.missing.clear();
			return null;
		} finally {
			this.upstreamActive--;
		}
	}

	async usage () {
		let bytes = 0;
		let files = 0;
		for (const sub of await fs.readdir(this.dir).catch(() => [])) {
			for (const f of await fs.readdir(path.join(this.dir, sub)).catch(() => [])) {
				if (!f.endsWith(".bin")) continue;
				const st = await fs.stat(path.join(this.dir, sub, f)).catch(() => null);
				if (st) {
					bytes += st.size;
					files++;
				}
			}
		}
		return {bytes, files};
	}

	/** Least-recently-used eviction when over budget (throttled). */
	async maybeEvict () {
		if (this.evicting || Date.now() - (this.lastEvict || 0) < 60_000) return;
		this.evicting = true;
		this.lastEvict = Date.now();
		try {
			const entries = [];
			let total = 0;
			for (const sub of await fs.readdir(this.dir).catch(() => [])) {
				for (const f of await fs.readdir(path.join(this.dir, sub)).catch(() => [])) {
					if (!f.endsWith(".bin")) continue;
					const full = path.join(this.dir, sub, f);
					const st = await fs.stat(full).catch(() => null);
					if (!st) continue;
					entries.push({full, size: st.size, atime: st.mtimeMs});
					total += st.size;
				}
			}
			if (total <= this.maxBytes) return;
			entries.sort((a, b) => a.atime - b.atime);
			for (const e of entries) {
				if (total <= this.maxBytes * 0.9) break;
				await fs.rm(e.full, {force: true});
				await fs.rm(`${e.full}.type`, {force: true});
				total -= e.size;
			}
		} finally {
			this.evicting = false;
		}
	}

	async clear () {
		await fs.rm(this.dir, {recursive: true, force: true});
		await this.init();
	}
}
