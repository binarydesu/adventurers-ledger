// Backup and restore of the server data (admin only). Pure logic: the routes are in backup-api.js.
//
// A backup is one gzip-compressed JSON bundle. The bundle holds accounts, characters, parties,
// homebrew and the content policy. It never holds sessions, caches, the data source settings,
// the registration code, invite codes or the setup token. Password hashes are optional.
// See docs/server/SECURITY.md ("Backup and restore") for the reasons.
//
// A restore has two steps. `plan` validates the bundle and describes what would change. It writes
// nothing. `apply` runs the same plan again, checks that the admin confirmed exactly this plan,
// saves a pre-restore backup, and then writes all changes or none.

import fs from "node:fs/promises";
import fsSync from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import zlib from "node:zlib";
import {promisify} from "node:util";
import {HttpError, jsonNestingDepth, sha256} from "./http.js";
import {isId, newId, atomicWrite} from "./store.js";
import {USERNAME_RE, PASSHASH_RE} from "./auth.js";
import {DataError} from "./data/sanitize.js";
import {IMAGE_PATH_RE} from "./data/loader.js";
import {validateCharacter, validateSummary, validateNoteEntry, ValidationError} from "../shared/character.js";
import {TREASURY_LIMITS, COINS, TreasuryError, newTreasury, parseEntry, countEntries} from "../shared/treasury.js";
import {isRunning, readInit} from "../shared/initiative.js";
import {LOOT_LIMITS, parseDrop, countDropEntries} from "../shared/loot.js";
import {ENCOUNTER_LIMITS, parseEncounter} from "../shared/encounter-plan.js";
import {LevelingError, parseLeveling} from "../shared/leveling.js";
import {NOTE_LIMITS} from "./notes.js";

const gzip = promisify(zlib.gzip);
const gunzip = promisify(zlib.gunzip);

export const BACKUP_FORMAT = "adventurers-ledger-backup";
export const BACKUP_VERSION = 1;

export const BACKUP_LIMITS = Object.freeze({
	uploadBytes: 64 * 1024 * 1024,
	unpackedBytes: 256 * 1024 * 1024,
	nesting: 100,
	users: 1000,
	characters: 10000,
	parties: 1000,
	homebrew: 100,
	characterBytes: 1.5 * 1024 * 1024,
	partyMembers: 12,
	partyLog: 200,
	partyLogEntryBytes: 8 * 1024,
	combatants: 60,
	policySources: 2000,
	policyEntities: 5000,
	keepPreRestore: 10,
});

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const TOP_KEYS = new Set(["format", "version", "createdAt", "appVersion", "passwordHashes", "counts", "sha256", "data"]);
const DATA_KEYS = new Set(["users", "characters", "parties", "homebrew", "settings"]);
const POLICY_SOURCE_RE = /^[A-Za-z0-9_\-.:'() ]{1,80}$/;
const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f-\u009f‎‏‪-‮⁦-⁩]/;
const POLICY_KINDS = new Set(["class", "subclass", "race", "background", "feat", "optionalfeature", "spell", "item", "baseitem", "monster"]);
const ROLL_KINDS = new Set(["attack", "damage", "check", "save", "initiative", "other"]);
const SHA_RE = /^[0-9a-f]{64}$/;

const bad = message => new HttpError(400, "invalid_backup", message);
const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);

function appVersion () {
	try {
		return String(JSON.parse(fsSync.readFileSync(new URL("../package.json", import.meta.url), "utf8")).version || "unknown").slice(0, 40);
	} catch {
		return "unknown";
	}
}

function str (v, max, name, {required = false} = {}) {
	if (v == null || v === "") {
		if (required) throw bad(`${name} is required`);
		return null;
	}
	if (typeof v !== "string" || v.length > max || CONTROL_CHARS_RE.test(v)) throw bad(`${name} is invalid`);
	return v;
}

const HISTORY_KEY_RE = /^[A-Za-z][A-Za-z0-9]{0,23}$/;

/** A value of a treasury history entry: text, number, flag, or a small object of those. Keys must be plain words. */
function cleanHistoryValue (v, depth) {
	if (v === null || typeof v === "boolean") return v;
	if (typeof v === "number") return Number.isFinite(v) ? v : null;
	if (typeof v === "string") return str(v, 200, "treasury history text");
	if (isObj(v) && depth < 2) {
		const keys = Object.keys(v);
		if (keys.length > 16) throw bad("a treasury history entry has too many fields");
		const out = {};
		for (const k of keys) {
			if (!HISTORY_KEY_RE.test(k)) throw bad("a treasury history entry has an invalid field name");
			// defineProperty, because names such as "constructor" cannot be assigned on a plain object here.
			Object.defineProperty(out, k, {value: cleanHistoryValue(v[k], depth + 1), enumerable: true, writable: true, configurable: true});
		}
		return out;
	}
	throw bad("a treasury history entry has an invalid value");
}

function date (v, name) {
	if (typeof v !== "string" || v.length > 40 || Number.isNaN(Date.parse(v))) throw bad(`${name} is not a date`);
	return v;
}

function int (v, min, max, name) {
	const n = Number(v);
	if (!Number.isInteger(n) || n < min || n > max) throw bad(`${name} is out of range`);
	return n;
}

function clampInt (v, min, max) {
	return Math.max(min, Math.min(max, Math.trunc(Number(v) || 0)));
}

function inviteCode () {
	const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
	let s = "";
	for (let i = 0; i < 8; ++i) s += alphabet[crypto.randomInt(alphabet.length)];
	return s;
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/**
 * A character without the times of its last changes (shared/character-fields.js). A bundle does not have them: a
 * restored value is not a change that a player made.
 */
const withoutTimes = ({times: _omit, ...doc}) => doc;
const charSame = (a, b) => same(withoutTimes(a), withoutTimes(b));
/** Two homebrew documents are the same when only the build flag "verified" and the shape of "disabled" differ. */
const brewSame = (a, b) => same({...a, verified: false, disabled: Boolean(a.disabled)}, {...b, verified: false, disabled: Boolean(b.disabled)});

export class BackupService {
	constructor ({cfg, store, auth, data, live = null, log = console.log}) {
		this.cfg = cfg;
		this.store = store;
		this.auth = auth;
		this.data = data;
		this.live = live;
		this.log = log;
		this.limits = {
			...BACKUP_LIMITS,
			uploadBytes: cfg.backupMaxUploadMb ? cfg.backupMaxUploadMb * 1024 * 1024 : BACKUP_LIMITS.uploadBytes,
			unpackedBytes: cfg.backupMaxUnpackedMb ? cfg.backupMaxUnpackedMb * 1024 * 1024 : BACKUP_LIMITS.unpackedBytes,
		};
		this.dir = path.join(cfg.storageDir, "pre-restore");
		this.marker = path.join(cfg.storageDir, "restore-pending.json");
		this.busy = false;
		this.version = appVersion();
	}

	/** Log a warning at start-up when an earlier restore did not finish. */
	async checkInterrupted () {
		try {
			const m = JSON.parse(await fs.readFile(this.marker, "utf8"));
			this.log(`[backup] WARNING: a restore from ${m.startedAt} did not finish. The server data can be incomplete. The pre-restore backup is pre-restore/${m.preRestore}. Restore it in the admin page, then delete ${path.basename(this.marker)}.`);
		} catch { /* no marker: nothing to report */ }
	}

	// ---------------------------------------------------------------------------------------
	// Create

	/** Build the bundle. Returns {buffer, counts}. */
	async create ({includePasswords = false} = {}) {
		const users = this.auth.users.map(u => {
			const o = {id: u.id, username: u.username, role: u.role === "admin" ? "admin" : "user", createdAt: u.createdAt, disabled: Boolean(u.disabled), mustChangePassword: Boolean(u.mustChangePassword)};
			if (includePasswords && u.passHash) o.passHash = u.passHash;
			return o;
		});
		const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
		const data = {
			users: users.sort(byId),
			characters: this.store.characters.all().map(withoutTimes).sort(byId),
			// Invite codes stay out: whoever holds the file could join the parties.
			parties: this.store.parties.all().map(p => {
				const {inviteCode: _omit, ...rest} = p;
				return rest;
			}).sort(byId),
			homebrew: this.store.homebrew.all().sort(byId),
			settings: {contentPolicy: this.store.settings.data.contentPolicy || null},
		};
		const dataJson = JSON.stringify(data);
		const counts = {users: data.users.length, characters: data.characters.length, parties: data.parties.length, homebrew: data.homebrew.length};
		const bundle = {
			format: BACKUP_FORMAT,
			version: BACKUP_VERSION,
			createdAt: new Date().toISOString(),
			appVersion: this.version,
			passwordHashes: Boolean(includePasswords),
			counts,
			sha256: sha256(dataJson),
			data: null,
		};
		// Build the text by hand: the data text is already serialized, and the checksum covers exactly it.
		const head = JSON.stringify(bundle).replace(/"data":null\}$/, "");
		const buffer = await gzip(Buffer.from(`${head}"data":${dataJson}}`, "utf8"), {level: 6});
		return {buffer, counts};
	}

	// ---------------------------------------------------------------------------------------
	// Read and validate

	async open (buffer) {
		const lim = this.limits;
		if (!Buffer.isBuffer(buffer) || buffer.length < 20 || buffer[0] !== 0x1f || buffer[1] !== 0x8b) throw bad("The file is not a backup (gzip expected)");
		let raw;
		try {
			raw = await gunzip(buffer, {maxOutputLength: lim.unpackedBytes});
		} catch (e) {
			if (e?.code === "ERR_BUFFER_TOO_LARGE") throw new HttpError(413, "too_large", "The backup is too large after unpacking");
			throw bad("The file is damaged (gzip failed)");
		}
		const text = raw.toString("utf8");
		if (jsonNestingDepth(text) > lim.nesting) throw bad("The backup is nested too deeply");
		let forbidden = false;
		let b;
		try {
			b = JSON.parse(text, (k, v) => {
				if (FORBIDDEN_KEYS.has(k)) forbidden = true;
				return v;
			});
		} catch {
			throw bad("The file is damaged (JSON failed)");
		}
		if (forbidden) throw bad("The backup contains forbidden keys");
		if (!isObj(b) || b.format !== BACKUP_FORMAT) throw bad("The file is not an Adventurer's Ledger backup");
		if (b.version !== BACKUP_VERSION) throw bad(`Unsupported backup version ${typeof b.version === "number" ? b.version : "?"}. This server reads version ${BACKUP_VERSION}.`);
		for (const k of Object.keys(b)) if (!TOP_KEYS.has(k)) throw bad(`Unknown field "${k}" in the backup`);
		if (!isObj(b.data)) throw bad("The backup has no data");
		for (const k of Object.keys(b.data)) if (!DATA_KEYS.has(k)) throw bad(`Unknown collection "${k}" in the backup`);
		for (const [k, max] of [["users", lim.users], ["characters", lim.characters], ["parties", lim.parties], ["homebrew", lim.homebrew]]) {
			if (!Array.isArray(b.data[k])) throw bad(`The backup has no list of ${k}`);
			if (b.data[k].length > max) throw bad(`Too many ${k} in the backup (maximum ${max})`);
		}
		if (typeof b.sha256 !== "string" || !SHA_RE.test(b.sha256) || b.sha256 !== sha256(JSON.stringify(b.data))) throw bad("The checksum does not match: the backup is damaged or was changed");
		return {
			createdAt: date(b.createdAt, "createdAt"),
			appVersion: str(b.appVersion, 40, "appVersion") || "unknown",
			passwordHashes: b.passwordHashes === true,
			digest: b.sha256,
			data: b.data,
		};
	}

	/**
	 * Validate the bundle against this server. Returns {summary, planDigest, plan}. Writes nothing.
	 * `plan` holds the final documents. The summary holds only counts, names and conflicts.
	 */
	async plan (buffer) {
		const {createdAt, appVersion: appV, passwordHashes, digest, data: raw} = await this.open(buffer);
		const lim = this.limits;
		const {auth, store} = this;
		const conflicts = [];
		let repairs = 0;

		// --- Accounts. Local accounts always win: restore never changes an existing account.
		const localById = new Map(auth.users.map(u => [u.id, u]));
		const localByName = new Map(auth.users.map(u => [u.username.toLowerCase(), u]));
		const idMap = new Map();
		const seenIds = new Set();
		const seenNames = new Set();
		const added = [];
		const mapped = [];
		let unchanged = 0;
		raw.users.forEach((u, i) => {
			if (!isObj(u)) throw bad(`User #${i + 1} is not an object`);
			if (!isId(u.id)) throw bad(`User #${i + 1} has an invalid id`);
			if (typeof u.username !== "string" || !USERNAME_RE.test(u.username)) throw bad(`User #${i + 1} has an invalid name`);
			if (!["admin", "user"].includes(u.role)) throw bad(`User #${i + 1} has an invalid role`);
			if (u.passHash != null && (typeof u.passHash !== "string" || !PASSHASH_RE.test(u.passHash))) throw bad(`User #${i + 1} has an invalid password hash`);
			const lname = u.username.toLowerCase();
			if (seenIds.has(u.id) || seenNames.has(lname)) throw bad(`User #${i + 1} is a duplicate`);
			seenIds.add(u.id);
			seenNames.add(lname);
			const user = {id: u.id, username: u.username, role: u.role, createdAt: date(u.createdAt, `User #${i + 1} createdAt`), disabled: u.disabled === true, mustChangePassword: u.mustChangePassword === true, passHash: u.passHash || null};
			const sameId = localById.get(u.id);
			if (sameId) {
				if (sameId.username.toLowerCase() !== lname) conflicts.push({kind: "user-id", message: `The account id of "${u.username}" belongs to the local account "${sameId.username}"`});
				idMap.set(u.id, u.id);
				unchanged++;
				return;
			}
			const sameName = localByName.get(lname);
			if (sameName) {
				idMap.set(u.id, sameName.id);
				mapped.push({username: u.username, local: sameName.username});
				return;
			}
			idMap.set(u.id, u.id);
			added.push(user);
		});
		const addedIds = new Set(added.map(u => u.id));
		const finalUserKnown = id => localById.has(id) || addedIds.has(id);
		const mapUser = (id, what) => {
			const m = typeof id === "string" ? idMap.get(id) : undefined;
			if (!m) throw bad(`${what} refers to an unknown account`);
			return m;
		};

		// --- Characters
		const chars = new Map();
		raw.characters.forEach((c, i) => {
			const what = `Character #${i + 1}`;
			if (!isObj(c)) throw bad(`${what} is not an object`);
			if (!isId(c.id)) throw bad(`${what} has an invalid id`);
			if (chars.has(c.id)) throw bad(`${what} is a duplicate`);
			if (c.partyId != null && !isId(c.partyId)) throw bad(`${what} has an invalid party`);
			let data;
			try {
				data = validateCharacter(c.data);
			} catch (e) {
				if (e instanceof ValidationError) throw bad(`${what}: ${e.message}`);
				throw e;
			}
			if (JSON.stringify(data).length > lim.characterBytes) throw bad(`${what} is too large`);
			let summary = null;
			try {
				summary = validateSummary(c.summary);
			} catch (e) {
				if (e instanceof ValidationError) throw bad(`${what}: ${e.message}`);
				throw e;
			}
			chars.set(c.id, {id: c.id, ownerId: mapUser(c.ownerId, what), partyId: c.partyId || null, createdAt: date(c.createdAt, `${what} createdAt`), updatedAt: date(c.updatedAt, `${what} updatedAt`), version: int(c.version, 1, 1e9, `${what} version`), data, summary});
		});

		// --- Parties
		const localInvite = new Map(store.parties.all().map(p => [p.id, p.inviteCode]));
		const usedInvites = new Set(store.parties.all().map(p => p.inviteCode));
		const parties = new Map();
		raw.parties.forEach((p, i) => {
			const what = `Party #${i + 1}`;
			if (!isObj(p)) throw bad(`${what} is not an object`);
			if (!isId(p.id)) throw bad(`${what} has an invalid id`);
			if (parties.has(p.id)) throw bad(`${what} is a duplicate`);
			const sp = p.sourcePolicy == null ? {mode: "all", list: []} : p.sourcePolicy;
			if (!isObj(sp) || !["all", "whitelist", "blacklist"].includes(sp.mode) || !Array.isArray(sp.list) || sp.list.length > 300) throw bad(`${what} has an invalid source policy`);
			if (!Array.isArray(p.members) || p.members.length > lim.partyMembers) throw bad(`${what} has an invalid member list`);
			if (!Array.isArray(p.log) || p.log.length > lim.partyLog) throw bad(`${what} has an invalid log`);
			let code = localInvite.get(p.id);
			if (!code) {
				do code = inviteCode(); while (usedInvites.has(code));
				usedInvites.add(code);
			}
			const party = {
				id: p.id,
				name: str(p.name, 80, `${what} name`, {required: true}),
				ruleset: p.ruleset === "2014" ? "2014" : "2024",
				sourcePolicy: {mode: sp.mode, list: sp.list.map(s => str(s, 80, `${what} source`, {required: true}))},
				dmId: mapUser(p.dmId, what),
				inviteCode: code,
				members: p.members.map(m => {
					if (!isObj(m) || !isId(m.characterId)) throw bad(`${what} has an invalid member`);
					if (m.level != null && (!Number.isInteger(m.level) || m.level < 1 || m.level > 20)) throw bad(`${what} has a member with an invalid level`);
					return {userId: mapUser(m.userId, what), characterId: m.characterId, joinedAt: date(m.joinedAt, `${what} joinedAt`), ...(m.level != null ? {level: m.level} : {})};
				}),
				log: p.log.map((e, j) => {
					if (!isObj(e) || !isId(e.id) || !isObj(e.result)) throw bad(`${what} has an invalid log entry`);
					const entry = {
						id: e.id,
						at: date(e.at, `${what} log time`),
						userId: mapUser(e.userId, `${what} log entry ${j + 1}`),
						username: str(e.username, 64, `${what} log user`, {required: true}),
						characterId: e.characterId == null || isId(e.characterId) ? e.characterId ?? null : undefined,
						characterName: str(e.characterName, 80, `${what} log name`),
						label: str(e.label, 80, `${what} log label`),
						kind: ROLL_KINDS.has(e.kind) ? e.kind : "other",
						secret: e.secret === true,
						result: e.result,
					};
					if (entry.characterId === undefined || JSON.stringify(entry).length > lim.partyLogEntryBytes) throw bad(`${what} has a log entry that is too large`);
					return entry;
				}),
				initiative: null,
				createdAt: date(p.createdAt, `${what} createdAt`),
			};
			// Only parties that had notes, a treasury or loot drops get them back, so an identical bundle changes nothing.
			if (p.notes != null) party.notes = this.#notes(p.notes, what);
			if (p.treasury != null) party.treasury = this.#treasury(p.treasury, what);
			if (p.loot != null) party.loot = this.#loot(p.loot, what);
			if (p.encounters != null) party.encounters = this.#encounters(p.encounters, what);
			if (p.playersAddItems === false) party.playersAddItems = false;
			if (p.leveling != null) {
				try {
					const leveling = parseLeveling(p.leveling);
					if (leveling) party.leveling = leveling;
				} catch (e) {
					if (e instanceof LevelingError) throw bad(`${what}: ${e.message}`);
					throw e;
				}
			}
			if (p.signal != null) {
				if (!isObj(p.signal) || !isId(p.signal.id) || !["short", "long", "level"].includes(p.signal.kind)) throw bad(`${what} has an invalid signal`);
				party.signal = {id: p.signal.id, kind: p.signal.kind, at: date(p.signal.at, `${what} signal time`)};
			}
			party.initiative = this.#initiative(p.initiative, party, what);
			parties.set(party.id, party);
		});

		// --- Make characters and parties agree (a membership counts only if both sides say so).
		const finalChar = id => chars.get(id) || store.characters.get(id);
		for (const party of parties.values()) {
			const seen = new Set();
			const keep = party.members.filter(m => {
				const c = finalChar(m.characterId);
				const ok = c && c.partyId === party.id && c.ownerId === m.userId && finalUserKnown(m.userId) && !seen.has(m.characterId);
				seen.add(m.characterId);
				if (!ok) repairs++;
				return ok;
			});
			// Local characters that are not in the bundle keep their place in this party.
			for (const c of store.characters.all()) {
				if (c.partyId !== party.id || chars.has(c.id) || keep.some(m => m.characterId === c.id) || keep.length >= lim.partyMembers) continue;
				keep.push({userId: c.ownerId, characterId: c.id, joinedAt: c.createdAt});
			}
			party.members = keep;
			// Player combatants must be members of the party.
			const init = party.initiative;
			init.combatants = init.combatants.filter(c => c.kind !== "pc" || c.characterId == null || keep.some(m => m.characterId === c.characterId));
			init.turn = clampInt(init.turn, 0, Math.max(0, init.combatants.length - 1));
			if (!finalUserKnown(party.dmId)) throw bad("A party refers to an unknown Dungeon Master");
		}
		const finalParty = id => parties.get(id) || store.parties.get(id);
		for (const c of chars.values()) {
			if (!finalUserKnown(c.ownerId)) throw bad("A character refers to an unknown account");
			const p = c.partyId ? finalParty(c.partyId) : null;
			if (c.partyId && !(p && p.members.some(m => m.characterId === c.id))) {
				repairs++;
				c.partyId = null;
			}
			// A character that a local party outside the bundle still lists stays in that party.
			const local = store.characters.get(c.id);
			if (!c.partyId && local?.partyId && !parties.has(local.partyId)) {
				const lp = store.parties.get(local.partyId);
				if (lp?.members.some(m => m.characterId === c.id)) c.partyId = local.partyId;
			}
		}
		for (const party of parties.values()) for (const m of party.members) if (!finalChar(m.characterId)) throw bad("A party lists a character that does not exist");

		// --- Homebrew
		const brews = new Map();
		raw.homebrew.forEach((h, i) => {
			const what = `Homebrew #${i + 1}`;
			if (!isObj(h)) throw bad(`${what} is not an object`);
			if (!isId(h.id)) throw bad(`${what} has an invalid id`);
			if (brews.has(h.id)) throw bad(`${what} is a duplicate`);
			let v;
			try {
				v = this.data.validateHomebrew(JSON.stringify(h.data));
			} catch (e) {
				if (e instanceof DataError) throw bad(`${what}: ${e.message}`);
				throw e;
			}
			let quarantined = null;
			if (h.quarantined != null) {
				if (!isObj(h.quarantined)) throw bad(`${what} has an invalid quarantine`);
				quarantined = {at: date(h.quarantined.at, `${what} quarantine time`), reason: str(h.quarantined.reason, 500, `${what} quarantine reason`) || ""};
			}
			let uploadedBy = null;
			if (typeof h.uploadedBy === "string" && idMap.has(h.uploadedBy)) uploadedBy = idMap.get(h.uploadedBy);
			else repairs++;
			const doc = {id: h.id, name: str(h.name, 120, `${what} name`, {required: true}), uploadedBy, uploadedAt: date(h.uploadedAt, `${what} uploadedAt`), count: v.count, sources: v.sources, data: v.data, verified: false, quarantined};
			// The entries that the first upload left out: their names stay for the data check.
			if (h.leftOut != null) {
				if (!isObj(h.leftOut) || !Number.isInteger(h.leftOut.n) || h.leftOut.n < 1 || !Array.isArray(h.leftOut.names)) throw bad(`${what} has an invalid list of left out entries`);
				doc.leftOut = {n: h.leftOut.n, names: h.leftOut.names.slice(0, 5).map(n => str(n, 120, `${what} entry name`) || "")};
			}
			const local = store.homebrew.get(h.id);
			// The bundle never sets "verified". A file that is the same as the local one keeps the local flag and shape.
			if (local && brewSame(local, {...doc, disabled: h.disabled === true})) {
				brews.set(doc.id, local);
				return;
			}
			if (h.disabled === true) doc.disabled = true;
			brews.set(doc.id, doc);
		});
		const finalBrews = new Map(store.homebrew.all().map(b => [b.id, b]));
		for (const [id, b] of brews) finalBrews.set(id, b);
		if (finalBrews.size > 100) conflicts.push({kind: "homebrew-limit", message: `The restore would give ${finalBrews.size} homebrew files (maximum 100)`});
		const owner = new Map();
		for (const b of finalBrews.values()) {
			for (const s of b.sources || []) {
				const key = String(s.json).toLowerCase();
				if (owner.has(key) && owner.get(key) !== b.id) conflicts.push({kind: "homebrew-source", message: `The source "${s.json}" is in two homebrew files`});
				owner.set(key, b.id);
			}
		}

		// --- Settings
		let contentPolicy;
		const sraw = raw.settings;
		if (sraw !== undefined) {
			if (!isObj(sraw)) throw bad("Invalid settings");
			for (const k of Object.keys(sraw)) if (k !== "contentPolicy") throw bad(`Unknown setting "${k}"`);
			if (sraw.contentPolicy != null) contentPolicy = this.#policy(sraw.contentPolicy);
		}

		// --- Summary
		const diff = (map, local, eq = same) => {
			let identical = 0;
			let add = 0;
			const overwritten = [];
			for (const [id, doc] of map) {
				const l = local.get(id);
				if (!l) add++;
				else if (eq(l, doc)) identical++;
				else overwritten.push(id);
			}
			return {inBundle: map.size, added: add, identical, overwritten};
		};
		const charDiff = diff(chars, store.characters, charSame);
		const partyDiff = diff(parties, store.parties);
		const brewDiff = diff(brews, store.homebrew, brewSame);
		const nameOf = (id, kind) => (kind === "character" ? chars.get(id)?.data.name : kind === "party" ? parties.get(id)?.name : brews.get(id)?.name) || "?";
		const list = (diffRes, kind) => diffRes.overwritten.map(id => ({id, name: nameOf(id, kind)}));
		const policyChanged = contentPolicy !== undefined && !same(contentPolicy, store.settings.data.contentPolicy || null);
		const summary = {
			bundle: {createdAt, appVersion: appV, passwordHashes},
			users: {inBundle: raw.users.length, unchanged, mapped, added: added.map(u => ({username: u.username, role: u.role, hasPassword: Boolean(u.passHash)}))},
			newAdmins: added.filter(u => u.role === "admin").map(u => u.username).sort(),
			characters: {...charDiff, overwritten: list(charDiff, "character")},
			parties: {...partyDiff, overwritten: list(partyDiff, "party")},
			homebrew: {...brewDiff, overwritten: list(brewDiff, "homebrew")},
			contentPolicy: {changed: policyChanged},
			repairs,
			conflicts,
		};
		summary.users.added.sort((a, b) => a.username.localeCompare(b.username));
		summary.users.mapped.sort((a, b) => a.username.localeCompare(b.username));
		for (const k of ["characters", "parties", "homebrew"]) summary[k].overwritten.sort((a, b) => (a.id < b.id ? -1 : 1));
		// The invite code of a new party is random, so the digest leaves it out. It covers the rest of the plan.
		const planDigest = sha256(`${digest}|${JSON.stringify(summary)}|${JSON.stringify([...parties.values()].map(p => [p.id, p.members.map(m => m.characterId)]))}`);
		return {summary, planDigest, plan: {addedUsers: added, chars, parties, brews, contentPolicy: policyChanged ? contentPolicy : undefined}};
	}

	#policy (p) {
		if (!isObj(p) || !["whitelist", "blacklist"].includes(p.mode)) throw bad("Invalid content policy");
		if (!Array.isArray(p.sources) || p.sources.length > this.limits.policySources) throw bad("Invalid content policy sources");
		if (!Array.isArray(p.entities) || p.entities.length > this.limits.policyEntities) throw bad("Invalid content policy entries");
		const sourceId = x => {
			const v = str(x, 80, "policy source", {required: true});
			if (!POLICY_SOURCE_RE.test(v)) throw bad("Invalid source id in the content policy");
			return v;
		};
		return {
			mode: p.mode,
			sources: [...new Set(p.sources.map(sourceId))],
			entities: p.entities.map(e => {
				if (!isObj(e) || !POLICY_KINDS.has(e.kind)) throw bad("Unknown entry kind in the content policy");
				return {kind: e.kind, name: str(e.name, 200, "policy entry", {required: true}), source: sourceId(e.source)};
			}),
		};
	}

	/** Party notes: every note is checked like a note from the API, and the totals keep the party file small. */
	#notes (list, what) {
		if (list == null) return [];
		if (!Array.isArray(list) || list.length > NOTE_LIMITS.count) throw bad(`${what} has invalid notes`);
		const seen = new Set();
		let total = 0;
		return list.map((n, i) => {
			const where = `${what} note ${i + 1}`;
			if (!isObj(n) || !isId(n.id) || seen.has(n.id) || typeof n.visible !== "boolean") throw bad(`${where} is invalid`);
			seen.add(n.id);
			let fields;
			try {
				fields = validateNoteEntry(n, where);
			} catch (e) {
				if (e instanceof ValidationError) throw bad(`${where}: ${e.message}`);
				throw e;
			}
			total += fields.title.length + fields.text.length;
			if (total > NOTE_LIMITS.totalChars) throw bad(`${what} has too much note text`);
			return {id: n.id, ...fields, visible: n.visible, createdAt: date(n.createdAt, `${where} createdAt`), updatedAt: date(n.updatedAt, `${where} updatedAt`)};
		});
	}

	/** Prepared loot drops, with the same limits as the loot API. */
	#loot (list, what) {
		if (!Array.isArray(list) || list.length > LOOT_LIMITS.drops) throw bad(`${what} has invalid loot drops`);
		const seen = new Set();
		const drops = list.map((d, i) => {
			if (!isObj(d) || !isId(d.id) || seen.has(d.id)) throw bad(`${what} loot drop ${i + 1} is invalid`);
			seen.add(d.id);
			try {
				return parseDrop(d, {id: d.id, version: int(d.version, 1, 1e9, `${what} loot drop version`), newId, isId});
			} catch (e) {
				if (e instanceof TreasuryError) throw bad(`${what} loot drop ${i + 1}: ${e.message}`);
				throw e;
			}
		});
		if (countDropEntries(drops) > LOOT_LIMITS.total) throw bad(`${what} has too much prepared loot`);
		return drops;
	}

	/** Prepared encounters, with the same limits as their API. */
	#encounters (list, what) {
		if (!Array.isArray(list) || list.length > ENCOUNTER_LIMITS.encounters) throw bad(`${what} has invalid encounters`);
		const seen = new Set();
		return list.map((x, i) => {
			if (!isObj(x) || !isId(x.id) || seen.has(x.id)) throw bad(`${what} encounter ${i + 1} is invalid`);
			seen.add(x.id);
			try {
				return parseEncounter(x, {id: x.id, version: int(x.version, 1, 1e9, `${what} encounter version`), isId});
			} catch (e) {
				if (e instanceof TreasuryError) throw bad(`${what} encounter ${i + 1}: ${e.message}`);
				throw e;
			}
		});
	}

	/** The party treasury: coins, items and history, with the same limits as the treasury API. */
	#treasury (t, what) {
		if (t == null) return newTreasury();
		if (!isObj(t) || !isObj(t.coins) || !Array.isArray(t.items) || t.items.length > TREASURY_LIMITS.items || !Array.isArray(t.history) || t.history.length > TREASURY_LIMITS.history) throw bad(`${what} has an invalid treasury`);
		for (const k of Object.keys(t.coins)) if (!COINS.includes(k)) throw bad(`${what} treasury has an unknown coin`);
		const coins = {};
		for (const k of COINS) {
			const v = t.coins[k] ?? 0;
			if (!Number.isSafeInteger(v) || v < 0 || v > TREASURY_LIMITS.coin) throw bad(`${what} treasury has an invalid ${k} amount`);
			coins[k] = v;
		}
		const seen = new Set();
		const items = t.items.map((it, i) => {
			try {
				// A restore keeps the ids, so an entry without a valid one of its own makes the file invalid.
				return parseEntry(it, raw => {
					if (!isId(raw.id) || seen.has(raw.id)) throw bad(`${what} treasury item ${i + 1} is invalid`);
					seen.add(raw.id);
					return raw.id;
				});
			} catch (e) {
				if (e instanceof TreasuryError) throw bad(`${what} treasury item ${i + 1}: ${e.message}`);
				throw e;
			}
		});
		if (countEntries(items) > TREASURY_LIMITS.entries) throw bad(`${what} has an invalid treasury`);
		const history = t.history.map((h, i) => {
			const entry = cleanHistoryValue(h, 0);
			if (!isObj(entry) || !isId(entry.id)) throw bad(`${what} treasury history entry ${i + 1} is invalid`);
			date(entry.at, `${what} treasury history time`);
			return entry;
		});
		return {coins, items, history, version: Number.isSafeInteger(t.version) && t.version >= 1 ? t.version : 1};
	}

	#initiative (init, party, what) {
		if (!isObj(init) || !Array.isArray(init.combatants) || init.combatants.length > this.limits.combatants) throw bad(`${what} has an invalid initiative state`);
		const out = {round: clampInt(init.round || 1, 1, 999), turn: 0, started: isRunning(init), combatants: []};
		const orNull = (value, min, max) => (value == null ? null : clampInt(value, min, max));
		const seen = new Set();
		for (const c of init.combatants) {
			if (!isObj(c)) continue;
			const kind = c.kind === "pc" ? "pc" : "npc";
			const item = {
				id: isId(c.id) && !seen.has(c.id) ? c.id : newId(),
				kind,
				name: str(c.name, 80, `${what} combatant name`, {required: true}),
				init: readInit(c.init),
				initBonus: clampInt(c.initBonus, -20, 30),
				conditions: Array.isArray(c.conditions) ? c.conditions.slice(0, 12).map(x => str(x, 60, `${what} condition`, {required: true})) : [],
				hidden: c.hidden === true,
				note: str(c.note, 200, `${what} note`),
			};
			seen.add(item.id);
			if (isId(c.group)) item.group = c.group;
			if (kind === "pc") {
				if (c.characterId != null) {
					if (!isId(c.characterId)) continue;
					item.characterId = c.characterId;
				}
			} else {
				item.hpMax = orNull(c.hpMax, 0, 99999);
				item.hp = item.hpMax == null ? null : clampInt(c.hp, -999, 99999);
				item.ac = orNull(c.ac, 0, 99);
				item.monsterKey = str(c.monsterKey, 200, `${what} monster`);
				item.token = typeof c.token === "string" && IMAGE_PATH_RE.test(c.token) ? c.token : null;
			}
			out.combatants.push(item);
		}
		out.turn = clampInt(init.turn, 0, Math.max(0, out.combatants.length - 1));
		return out;
	}

	// ---------------------------------------------------------------------------------------
	// Apply


	/**
	 * Apply the restore. `confirm` is the planDigest that the admin saw. Everything is written or nothing is.
	 * Returns {summary, preRestore}.
	 */
	async apply (buffer, confirm) {
		if (this.busy) throw new HttpError(409, "busy", "A restore is already running");
		this.busy = true;
		try {
			const {summary, planDigest, plan} = await this.plan(buffer);
			if (typeof confirm !== "string" || confirm !== planDigest) throw new HttpError(409, "plan_changed", "The preview does not match this file or the server data changed. Run the preview again.");
			if (summary.conflicts.length) throw new HttpError(409, "conflicts", "The backup has conflicts. See the preview.");
			const preRestore = await this.#savePreRestore();
			await this.#commit(plan, preRestore);
			return {summary, preRestore};
		} finally {
			this.busy = false;
		}
	}

	async #savePreRestore () {
		await fs.mkdir(this.dir, {recursive: true, mode: 0o700});
		const {buffer} = await this.create({includePasswords: true});
		const name = `pre-restore-${new Date().toISOString().replace(/[:.]/g, "-")}.json.gz`;
		await atomicWrite(path.join(this.dir, name), buffer);
		const files = (await fs.readdir(this.dir)).filter(f => /^pre-restore-.*\.json\.gz$/.test(f)).sort();
		for (const f of files.slice(0, Math.max(0, files.length - this.limits.keepPreRestore))) await fs.rm(path.join(this.dir, f), {force: true});
		return name;
	}

	/**
	 * Write all changes or none. Step 1 stages every new file next to its final place, so a full disk or a
	 * missing folder stops the restore before anything changes. Step 3 swaps the memory in one synchronous
	 * block and renames the staged files in the write queue of each document. If a rename fails, the
	 * old documents come back. A crash between the first and the last rename leaves the marker file.
	 */
	async #commit (plan, preRestore) {
		const {store, auth} = this;
		const rid = crypto.randomBytes(4).toString("hex");
		const staged = [];
		const unstage = () => Promise.all(staged.map(tmp => fs.rm(tmp, {force: true}))).catch(() => {});
		const stage = async (file, text) => {
			const tmp = `${file}.restore-${rid}.tmp`;
			staged.push(tmp);
			const fh = await fs.open(tmp, "w", 0o600);
			try {
				await fh.writeFile(text);
				await fh.sync();
			} finally {
				await fh.close();
			}
			return tmp;
		};

		// A document that is already the same is skipped.
		const changes = [];
		const addChanges = (coll, map, eq = same) => {
			for (const [id, doc] of map) {
				const prev = coll.get(id);
				if (prev && eq(prev, doc)) continue;
				changes.push({coll, id, doc, prev: prev || null, file: path.join(coll.dir, `${id}.json`), tmp: null});
			}
		};
		addChanges(store.characters, plan.chars, charSame);
		addChanges(store.parties, plan.parties);
		addChanges(store.homebrew, plan.brews, brewSame);
		const newUsers = plan.addedUsers.map(u => ({id: u.id, username: u.username, role: u.role, passHash: u.passHash, createdAt: u.createdAt, mustChangePassword: u.passHash ? u.mustChangePassword : true, ...(u.disabled ? {disabled: true} : {})}));
		const usersChanged = newUsers.length > 0;
		const policyChanged = plan.contentPolicy !== undefined;
		const prevUsersJson = JSON.stringify(store.users.data);
		const prevSettingsJson = JSON.stringify(store.settings.data);
		let usersTmp = null;
		let settingsTmp = null;

		// 1. Stage. A failure here changes nothing.
		try {
			for (const ch of changes) ch.tmp = await stage(ch.file, JSON.stringify(ch.doc));
			if (usersChanged) usersTmp = await stage(store.users.file, JSON.stringify({...store.users.data, users: [...auth.users, ...newUsers]}));
			if (policyChanged) settingsTmp = await stage(store.settings.file, JSON.stringify({...store.settings.data, contentPolicy: plan.contentPolicy}));
			await atomicWrite(this.marker, JSON.stringify({id: rid, startedAt: new Date().toISOString(), preRestore}));
		} catch (e) {
			await unstage();
			await fs.rm(this.marker, {force: true}).catch(() => {});
			console.error(`[backup] restore could not stage its files: ${e.message}`);
			throw new HttpError(500, "restore_failed", "The restore failed before it changed anything. The data is unchanged.");
		}

		// 2. Swap the memory. No await in this block.
		for (const ch of changes) ch.coll.docs.set(ch.id, ch.doc);
		if (usersChanged) auth.users.push(...newUsers);
		if (policyChanged) store.settings.data.contentPolicy = plan.contentPolicy;

		// 3. Rename the staged files behind the writes that are already queued.
		const renames = [];
		const queued = (prev, tmp, file) => {
			const run = (prev || Promise.resolve()).then(() => fs.rename(tmp, file));
			renames.push(run);
			return run.catch(() => {});
		};
		for (const ch of changes) ch.coll.queues.set(ch.id, queued(ch.coll.queues.get(ch.id), ch.tmp, ch.file));
		if (usersChanged) store.users.queue = queued(store.users.queue, usersTmp, store.users.file);
		if (policyChanged) store.settings.queue = queued(store.settings.queue, settingsTmp, store.settings.file);
		try {
			await Promise.all(renames);
		} catch (e) {
			console.error(`[backup] restore failed while it wrote the files, rolling back: ${e.message}`);
			await Promise.allSettled(renames);
			await unstage();
			await this.#rollback({changes, usersChanged, newUsers, policyChanged, prevUsersJson, prevSettingsJson});
			throw new HttpError(500, "restore_failed", "The restore failed while it wrote the files. The server went back to the earlier data.");
		}
		await fs.rm(this.marker, {force: true});

		// 4. Follow-up work that cannot fail the restore.
		if (this.live) for (const ch of changes) if (ch.coll === store.parties) this.live.publish(ch.id, "party", {reload: true});
		if (changes.some(ch => ch.coll === store.homebrew) || policyChanged) this.data.rebuild();
	}

	async #rollback ({changes, usersChanged, newUsers, policyChanged, prevUsersJson, prevSettingsJson}) {
		const {store, auth} = this;
		let failed = 0;
		const attempt = async fn => {
			try {
				await fn();
			} catch (e) {
				failed++;
				console.error(`[backup] rollback step failed: ${e.message}`);
			}
		};
		for (const ch of changes) {
			if (ch.prev) {
				ch.coll.docs.set(ch.id, ch.prev);
				await attempt(() => atomicWrite(ch.file, JSON.stringify(ch.prev)));
			} else {
				ch.coll.docs.delete(ch.id);
				// Remove only a file. Something else at this path is not ours.
				await attempt(async () => {
					if ((await fs.stat(ch.file).catch(() => null))?.isFile()) await fs.rm(ch.file, {force: true});
				});
			}
		}
		if (usersChanged) {
			const drop = new Set(newUsers.map(u => u.id));
			for (let i = auth.users.length - 1; i >= 0; i--) if (drop.has(auth.users[i].id)) auth.users.splice(i, 1);
			await attempt(() => atomicWrite(store.users.file, prevUsersJson));
		}
		if (policyChanged) {
			const prev = JSON.parse(prevSettingsJson);
			if (prev.contentPolicy === undefined) delete store.settings.data.contentPolicy;
			else store.settings.data.contentPolicy = prev.contentPolicy;
			await attempt(() => atomicWrite(store.settings.file, prevSettingsJson));
		}
		if (failed) console.error(`[backup] ROLLBACK INCOMPLETE (${failed} steps). Restore the newest file in the pre-restore folder.`);
		else await fs.rm(this.marker, {force: true});
	}
}
