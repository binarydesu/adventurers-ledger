// Data service: owns the 5etools loader, the compiled compendium, homebrew and the monster index.

import {fork} from "node:child_process";
import {fileURLToPath} from "node:url";
import {DataLoader, fetchBrewImage, loaderConfigFromEnv} from "./data/loader.js";
import {RequestQueue, lendPlaces} from "./data/request-queue.js";
import {DataError} from "./data/sanitize.js";
import {readHomebrewFile} from "./homebrew-file.js";
import {oneLine, quoted} from "./http.js";
import {newId} from "./store.js";
import {SOURCE_NAMES} from "../shared/source-names.js";
import {assertAllowedHost as guardAllowedHost} from "./data/net-guard.js";

/** Source ids that are always treated as official, even before any data was loaded. */
const KNOWN_OFFICIAL = new Set(Object.keys(SOURCE_NAMES).map(s => s.toLowerCase()));

export const HOMEBREW_MAX_FILES = 100;

/** An empty field keeps the stored password, but only for the same user at the same site. */
function keptPassword (prev, url, user) {
	return user && prev.user === user && prev.url && new URL(prev.url).origin === url.origin ? prev.pass : null;
}

/** An address that the admin wrote. It must be a website on an allowed host. */
async function checkedAddress (text, {invalid, scheme}) {
	let u;
	try {
		u = new URL(text);
	} catch {
		throw new DataError(invalid);
	}
	if (!["http:", "https:"].includes(u.protocol)) throw new DataError(scheme);
	await assertAllowedHost(u.hostname);
	return u;
}

/** The data source of a website, as the settings store it. A name and a password in the address count too. */
async function urlSource ({url, user, pass, imgUrl}, prev) {
	const u = await checkedAddress(String(url || ""), {invalid: "Invalid URL", scheme: "URL must start with http:// or https://"});
	if (u.username || u.password) {
		user = decodeURIComponent(u.username);
		pass = decodeURIComponent(u.password);
		u.username = "";
		u.password = "";
	}
	const img = imgUrl
		? await checkedAddress(String(imgUrl), {invalid: "Invalid image URL", scheme: "Image URL must start with http:// or https://"})
		: null;
	return {
		mode: "url",
		url: u.toString(),
		user: user ? String(user).slice(0, 200) : null,
		pass: pass ? String(pass).slice(0, 500) : keptPassword(prev, u, user),
		imgUrl: img ? img.toString() : null,
	};
}

/** The configuration of the loader for a stored data source, or null. */
function loaderConfigOf (ds) {
	if (ds?.mode === "url" && ds.url) {
		return {url: ds.url, user: ds.user || undefined, pass: ds.pass || undefined, imgUrl: ds.imgUrl || undefined};
	}
	return ds?.mode === "dir" && ds.dir ? {dir: ds.dir} : null;
}

/** An answer of the build process as the server keeps it. The compressed answers arrive as plain byte arrays. */
function compendiumFrom (r) {
	const asBuffer = b => Buffer.from(b.buffer, b.byteOffset, b.byteLength);
	const zipped = answer => ({...answer, gzip: asBuffer(answer.gzip)});
	return {
		...zipped(r),
		monsterList: zipped(r.monsterList),
		gameTables: zipped(r.gameTables),
		imagePaths: new Set(r.imagePaths || []),
		imageUrls: new Map(r.imageUrls || []),
		monsterStats: new Map((r.monsterStats || []).map(s => [s.k, s])),
	};
}

/** Why the build process ended without an answer. */
function exitReason (code, signal) {
	const outOfMemory = code === 134 || signal === "SIGABRT" || signal === "SIGTRAP";
	if (outOfMemory) return "Data build ran out of memory";
	return `Data build stopped unexpectedly (${signal || `exit code ${code}`})`;
}

/** Whether a failed build can be the fault of a homebrew file: it failed at the data, or at its time or memory. */
const canBeHomebrew = e => e.resource || e.phase === "process";

export class DataService {
	constructor ({store, cfg, log = console.log}) {
		this.store = store;
		this.cfg = cfg;
		this.log = log;
		this.compendium = null;
		this.status = {state: "starting", error: null, builtAt: null, lastRefresh: null};
		this.building = null;
		this.rebuildQueued = false;
		this.loaderCfg = null;
		this.queue = new RequestQueue();
		this.brewQueue = new RequestQueue(); // for the pictures of homebrew, which come from other hosts
	}

	/** True when the data source is configured through environment variables (then the UI cannot change it). */
	get envManaged () {
		return Boolean(process.env.FIVETOOLS_DIR || process.env.FIVETOOLS_URL);
	}

	async init () {
		clearTimeout(this.nextCheck);
		const lc = this.envManaged ? await loaderConfigFromEnv() : loaderConfigOf(this.store.settings.data.dataSource);
		if (!lc) {
			this.loader = null;
			this.loaderCfg = null;
			this.status = {state: "unconfigured", error: null, builtAt: null, lastRefresh: null};
			return;
		}
		this.loaderCfg = {...lc, cacheDir: this.cfg.cacheDir, refreshHours: this.cfg.dataRefreshHours};
		// A new data source can have less than the old one.
		this.lastCounts = null;
		// The main-thread loader serves images and status; the compendium is built in a worker.
		this.loader = new DataLoader(this.loaderCfg, this.queue);
		await this.rebuild();
	}

	/** Save a data source chosen in the UI (admin only) and reload. Password is write-only. */
	async configure ({mode, url, user, pass, dir, imgUrl}) {
		if (this.envManaged) throw new DataError("The data source is set via environment variables");
		const prev = this.store.settings.data.dataSource || {};
		let ds;
		if (mode === "url") {
			ds = await urlSource({url, user, pass, imgUrl}, prev);
		} else if (mode === "dir") {
			if (typeof dir !== "string" || !dir.trim() || dir.length > 1000) throw new DataError("Invalid folder");
			ds = {mode: "dir", dir: dir.trim()};
		} else throw new DataError("Invalid mode");
		// Validate before saving: the source must answer with 5etools data.
		const test = new DataLoader(loaderConfigOf(ds), this.queue);
		const index = await test.loadJson("class/index.json").catch(e => {
			throw new DataError(`Could not read 5etools data: ${e.message}.${dataSourceHint(e.message)}`);
		});
		if (!index || typeof index !== "object") throw new DataError("This does not look like 5etools data");
		this.store.settings.data.dataSource = ds;
		await this.store.settings.save();
		await this.init();
	}

	publicDataSource () {
		if (this.envManaged) return {envManaged: true, ...(this.loader?.describe() || {})};
		const ds = this.store.settings.data.dataSource;
		if (!ds) return {envManaged: false, configured: false};
		return {
			envManaged: false,
			configured: true,
			mode: ds.mode,
			url: ds.url || null,
			user: ds.user || null,
			passwordSet: Boolean(ds.pass),
			dir: ds.dir || null,
			imgUrl: ds.imgUrl || null,
		};
	}

	/** Homebrew that takes part in builds (quarantined and switched off files are skipped). */
	activeBrews () {
		return this.store.homebrew.all().filter(b => !b.quarantined && !b.disabled);
	}

	/**
	 * (Re)build the compendium. Calls during a running build are merged into one follow-up build,
	 * so changes made meanwhile (e.g. a new homebrew file) are never lost.
	 * `revalidate` asks the source about every file. With `onlyIfChanged`, no new build follows when all files are the same.
	 */
	rebuild ({revalidate = false, onlyIfChanged = false} = {}) {
		if (!this.loaderCfg) return Promise.resolve();
		this.buildQueued = this.buildQueued || !onlyIfChanged;
		this.revalidateQueued = this.revalidateQueued || revalidate;
		if (this.building) {
			this.rebuildQueued = true;
			return this.building;
		}
		this.building = (async () => {
			try {
				do {
					this.rebuildQueued = false;
					const rv = this.revalidateQueued;
					const always = this.buildQueued;
					this.revalidateQueued = this.buildQueued = false;
					await this.buildOnce(rv, !always);
				} while (this.rebuildQueued && this.loaderCfg);
			} finally {
				this.building = null;
				this.planCheck();
			}
		})();
		return this.building;
	}

	/** The next question to the source. It does not keep the process alive. A folder needs none. */
	planCheck () {
		clearTimeout(this.nextCheck);
		if (this.closed || !this.loaderCfg?.url) return;
		const due = this.askedAt + (this.loaderCfg.refreshHours || 24) * 3600e3;
		this.nextCheck = setTimeout(() => this.rebuild({revalidate: true, onlyIfChanged: true}), Math.max(0, due - Date.now()));
		this.nextCheck.unref();
	}

	/** The server stops: no new check of the source. */
	close () {
		this.closed = true;
		clearTimeout(this.nextCheck);
	}

	async buildOnce (revalidate, onlyIfChanged = false) {
		// After an error, the files on the disk can be newer than the data that the server has.
		const job = {revalidate, onlyIfChanged: onlyIfChanged && Boolean(this.compendium) && !this.status.error};
		this.askedAt = Date.now();
		this.status.state = this.compendium ? "refreshing" : "loading";
		try {
			const {out, brews} = await this.runWithoutBroken(this.activeBrews(), job);
			if (out.askedAt) this.askedAt = out.askedAt;
			const r = out.result;
			if (!r) {
				this.status = {...this.status, state: "ready", lastRefresh: new Date().toISOString()};
				return;
			}
			const lost = lostLists(this.lastCounts, r.officialCounts);
			if (lost.length) {
				throw new DataError(`The new 5etools data has far fewer entries than before (${lost.join(", ")}). Its format has probably changed. `
					+ "The server keeps the data from before. To use the new data, start the server again.");
			}
			this.lastCounts = r.officialCounts;
			this.compendium = compendiumFrom(r);
			this.officialSources = new Set(r.sources.filter(src => !src.homebrew).map(src => src.id.toLowerCase()));
			const now = new Date().toISOString();
			this.status = {state: "ready", error: null, builtAt: now, lastRefresh: now, warnings: r.warnings.length};
			this.report = r.report;
			for (const b of brews) {
				if (b.verified || !this.isStored(b)) continue;
				b.verified = true;
				await this.store.homebrew.put(b).catch(() => {}); // the mark only saves time at the next start
			}
		} catch (e) {
			this.status = {...this.status, state: this.compendium ? "ready" : "error", error: e.message};
			this.log(`[data] build failed: ${oneLine(e.message)}`);
		}
	}

	/**
	 * One build with these homebrew files. When it fails because of a file that was not yet part of a good build, that file
	 * goes into quarantine, and the build runs again without it. Returns {out, brews} with the files of the good build.
	 */
	async runWithoutBroken (brews, job) {
		try {
			return {out: await this.runWorker(brews, job), brews};
		} catch (e) {
			const suspects = brews.filter(b => !b.verified);
			if (!canBeHomebrew(e) || !suspects.length) throw e;
			const guilty = await this.findGuilty(suspects, brews.filter(b => b.verified), job);
			await this.quarantine(guilty, e.message);
			const rest = brews.filter(b => !guilty.includes(b));
			return {out: await this.runWorker(rest, job), brews: rest};
		}
	}

	/** Tests each new file alone, so that one bad upload cannot take other uploads down with it. */
	async findGuilty (suspects, trusted, job) {
		if (suspects.length === 1 || suspects.length > 10) return suspects;
		const guilty = [];
		for (const b of suspects) {
			try {
				await this.runWorker([...trusted, b], job);
			} catch (e) {
				if (!canBeHomebrew(e)) throw e;
				guilty.push(b);
			}
		}
		return guilty.length ? guilty : suspects; // they only fail together
	}

	/** Run one build in a child process with a time and memory budget. */
	runWorker (brews, {revalidate, onlyIfChanged}) {
		return new Promise((resolve, reject) => {
			const child = fork(fileURLToPath(new URL("./data/build-process.js", import.meta.url)), [], {
				// Explicit flags: never inherit --watch, inspector or test flags from the server process.
				execArgv: [`--max-old-space-size=${this.cfg.buildMemoryMb}`],
				serialization: "advanced",
				stdio: ["ignore", "inherit", "inherit", "ipc"],
			});
			lendPlaces(this.queue, child);
			let phase = "load";
			let settled = false;
			let timer = null;
			const fail = (message, extra = {}) => Object.assign(new Error(message), {phase, ...extra});
			const finish = (err, value) => {
				if (settled) return;
				settled = true;
				clearTimeout(timer);
				if (child.exitCode == null && child.signalCode == null) child.kill("SIGKILL");
				if (err) reject(err);
				else resolve(value);
			};
			const arm = ms => {
				clearTimeout(timer);
				const tooLong = () => fail(`Data build took too long (${phase === "load" ? "loading" : "processing"})`, {resource: true});
				timer = setTimeout(() => finish(tooLong()), ms);
			};
			arm(this.cfg.buildLoadTimeoutMs);
			child.on("message", msg => {
				if (msg?.type === "log") this.log(`[data] ${oneLine(String(msg.message).slice(0, 500))}`);
				else if (msg?.type === "phase") {
					phase = msg.phase;
					arm(this.cfg.buildProcessTimeoutMs);
				} else if (msg?.type === "done" || msg?.type === "error") {
					this.addStats(msg.stats);
					if (msg.type === "done") finish(null, msg);
					else finish(fail(msg.message, {phase: msg.phase}));
				}
			});
			child.on("error", e => finish(fail(`Data build could not run: ${e?.message}`, {resource: true})));
			child.on("exit", (code, signal) => finish(fail(exitReason(code, signal), {resource: true})));
			child.send({
				loaderCfg: this.loaderCfg,
				revalidate,
				onlyIfChanged,
				contentPolicy: this.store.settings.data.contentPolicy || null,
				imageHosts: this.cfg.homebrewHosts || [],
				brews: brews.map(b => ({id: b.id, name: b.name, data: b.data})),
			});
		});
	}

	/** Adds what the build process has loaded to the numbers of the loader. */
	addStats (stats) {
		if (!stats || !this.loader) return;
		for (const k of Object.keys(this.loader.stats)) this.loader.stats[k] += Number(stats[k]) || 0;
	}

	/** False when the file was deleted or replaced during a build. Saving it then would bring it back. */
	isStored (brew) {
		return this.store.homebrew.get(brew.id) === brew;
	}

	async quarantine (brews, reason) {
		for (const b of brews) {
			if (!this.isStored(b)) continue;
			b.quarantined = {reason: String(reason).slice(0, 300), at: new Date().toISOString()};
			b.verified = false;
			await this.store.homebrew.put(b);
			this.log(`[security] homebrew ${quoted(b.name)} (${b.id}) quarantined: ${oneLine(reason)}`);
		}
	}

	/** Admin: give a quarantined homebrew file another chance. */
	async releaseHomebrew (id) {
		const b = this.store.homebrew.get(id);
		if (!b) return null;
		b.quarantined = null;
		b.verified = false;
		await this.store.homebrew.put(b);
		this.rebuild();
		return b;
	}

	statusInfo () {
		return {
			...this.status,
			source: this.loader?.describe() || null,
			stats: this.loader?.stats || null,
			counts: this.compendium?.counts || null,
			quarantined: this.store.homebrew.all().filter(b => b.quarantined).length,
			findings: this.report?.official.total || 0,
			brewFindings: this.store.homebrew.all().reduce((n, b) => n + this.brewFindings(b).total, 0),
			monsters: this.compendium?.monsterIndex.length || 0,
			sizeGzip: this.compendium?.gzip.length || 0,
		};
	}

	/** The short entries of the monsters with these keys, in the order of the bestiary. */
	monstersByKey (keys) {
		const want = new Set(keys);
		return (this.compendium?.monsterIndex || []).filter(m => want.has(m.k));
	}

	/**
	 * Search the monster index by name. `filters` narrows the list for Wild Shape forms:
	 * {type, maxCr, noFly, noSwim}. With filters and an empty search text the result is the filtered list by CR and name.
	 */
	searchMonsters (q, limit = 25, filters = null) {
		let idx = this.compendium?.monsterIndex || [];
		const needle = String(q || "").toLowerCase().trim();
		const f = filters || {};
		const filtered = Boolean(f.type) || f.maxCr != null || Boolean(f.noFly) || Boolean(f.noSwim);
		if (!needle && !filtered) return [];
		if (filtered) {
			idx = idx.filter(m => (!f.type || String(m.type || "").toLowerCase() === f.type)
				&& (f.maxCr == null || (m.crNum ?? 0) <= f.maxCr)
				&& !(f.noFly && m.speed?.fly)
				&& !(f.noSwim && m.speed?.swim));
			const byCr = (a, b) => (a.crNum ?? 0) - (b.crNum ?? 0) || a.name.localeCompare(b.name);
			if (!needle) return idx.slice().sort(byCr).slice(0, limit);
		}
		const starts = [];
		const contains = [];
		for (const m of idx) {
			const n = m.name.toLowerCase();
			if (n.startsWith(needle)) starts.push(m);
			else if (n.includes(needle)) contains.push(m);
			if (starts.length >= limit) break;
		}
		return starts.concat(contains).slice(0, limit);
	}

	/** Images are served only when the current (policy-filtered) data uses them. */
	imageAllowed (imgPath) {
		return Boolean(this.compendium?.imagePaths?.has(imgPath));
	}

	/** A picture of the data source, or a picture that a homebrew file names. */
	loadImage (imgPath) {
		const url = this.compendium?.imageUrls?.get(imgPath);
		return url ? this.brewQueue.run(() => fetchBrewImage(url)) : this.loader.loadImage(imgPath);
	}

	getMonster (key) {
		return (this.compendium?.monsterIndex || []).find(m => m.k === String(key).toLowerCase()) || null;
	}

	/** Full stat block of one monster of the served bestiary (policy-filtered), or null. */
	getMonsterStat (key) {
		return this.compendium?.monsterStats?.get(String(key).toLowerCase()) || null;
	}

	isOfficialSource (id) {
		const key = String(id).toLowerCase();
		return KNOWN_OFFICIAL.has(key) || Boolean(this.officialSources?.has(key));
	}

	/** Checks the text of a homebrew file (homebrew-file.js). */
	validateHomebrew (text) {
		return readHomebrewFile(text, {
			maxBytes: this.cfg.maxHomebrewMb * 1024 * 1024,
			isOfficial: id => this.isOfficialSource(id),
		});
	}

	async addHomebrew ({text, name, userId}) {
		if (this.store.homebrew.all().length >= HOMEBREW_MAX_FILES) throw new DataError(`Too many homebrew files (max ${HOMEBREW_MAX_FILES})`);
		const {data, count, sources, leftOut} = this.validateHomebrew(text);
		for (const b of this.store.homebrew.all()) {
			const taken = new Set((b.data?._meta?.sources || []).map(s => s.json.toLowerCase()));
			const clash = sources.find(s => taken.has(s.json.toLowerCase()));
			if (clash) throw new DataError(`Source "${clash.json}" is already provided by "${b.name}"`);
		}
		const doc = {
			id: newId(),
			name: String(name || sources[0].full).slice(0, 120),
			uploadedBy: userId,
			uploadedAt: new Date().toISOString(),
			count, sources, data,
			...(leftOut ? {leftOut} : {}),
			verified: false,
			quarantined: null,
		};
		await this.store.homebrew.put(doc);
		this.rebuild();
		return doc;
	}

	/** What the server could not use of a homebrew file: entries left out at the upload, and the rows of the data check. */
	brewFindings (brew) {
		const found = brew.disabled || brew.quarantined ? null : this.report?.brews[brew.id];
		const rows = [...(found?.rows || [])];
		if (brew.leftOut) rows.unshift({code: "source", kind: "", field: "source", n: brew.leftOut.n, names: brew.leftOut.names});
		return {total: (found?.total || 0) + (brew.leftOut ? 1 : 0), rows};
	}

	/** Switch a homebrew file off or on. The file stays stored and keeps its source ids. */
	async setHomebrewEnabled (id, enabled) {
		const b = this.store.homebrew.get(id);
		if (!b) return null;
		b.disabled = !enabled;
		await this.store.homebrew.put(b);
		this.rebuild();
		return b;
	}

	async removeHomebrew (id) {
		await this.store.homebrew.delete(id);
		this.rebuild();
	}

	/**
	 * Delete several files, or switch them off or on ("delete", "disable", "enable"). The data builds once
	 * for all of them: the store changes its memory at once, so the build starts with every change made.
	 * Returns one result per file: {brew, changed, error}. A file in the wanted state already does not change.
	 */
	async changeHomebrew (brews, action) {
		const off = action === "disable";
		const results = await Promise.all(brews.map(async brew => {
			try {
				if (action === "delete") await this.store.homebrew.delete(brew.id);
				else if (Boolean(brew.disabled) === off) return {brew, changed: false};
				else {
					brew.disabled = off;
					await this.store.homebrew.put(brew);
				}
				return {brew, changed: true};
			} catch (error) {
				return {brew, changed: false, error};
			}
		}));
		// After a failed save the file may have changed in memory, so the data follows it too.
		if (results.some(r => r.changed || r.error)) this.rebuild();
		return results;
	}
}

/** The lists that lost more than half of their entries: "race: 12 instead of 150". */
export function lostLists (before, now) {
	const countNow = kind => now?.[kind] || 0;
	return Object.entries(before || {})
		.filter(([kind, n]) => n > 0 && countNow(kind) < n / 2)
		.map(([kind, n]) => `${kind}: ${countNow(kind)} instead of ${n}`);
}

/**
 * Data source addresses may point to the local network (a NAS is the usual case), but not to
 * link-local, unspecified or cloud metadata addresses. The same check runs again on every
 * connection and redirect (see data/net-guard.js).
 */
export async function assertAllowedHost (hostname) {
	try {
		await guardAllowedHost(hostname);
	} catch (e) {
		throw new DataError(e.message);
	}
}

/** A short hint for the admin page, based on the error of the test request. */
export function dataSourceHint (message) {
	const m = String(message || "");
	if (/HTTP 401/.test(m)) return " The site wants a user name and password (Basic Auth), or the ones you entered are wrong.";
	if (/HTTP 403/.test(m)) {
		return " The site refuses requests from programs. Public 5etools sites do this: use your own copy instead "
			+ "(your self-hosted 5etools address, or a local folder with the 5etools files).";
	}
	if (/HTTP 404/.test(m)) return " Check the address: it must point to the folder that contains index.html and data/.";
	if (/ENOTFOUND|EAI_AGAIN|getaddrinfo/i.test(m)) return " The host name was not found.";
	if (/abort|timed? ?out|ETIMEDOUT|ECONNREFUSED|ECONNRESET/i.test(m)) return " The site did not answer. Check the address and the port.";
	if (/certificate|self[- ]signed|UNABLE_TO_VERIFY|CERT_/i.test(m)) {
		return " The site uses a certificate that is not trusted. "
			+ "Set NODE_EXTRA_CA_CERTS to your certificate authority, or use the http:// address in your home network.";
	}
	return "";
}
