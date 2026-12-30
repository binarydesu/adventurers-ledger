// The parts of a party that a backup file holds, with a check of each field. The backup of the server (backup.js) and
// the file of the editions without a server (client/src/backend/static/ledger.js) use the same checks. This file runs
// in the browser too.
import {MAX_TEMP_HP} from "../shared/hp-change.js";
import crypto from "node:crypto";
import {HttpError} from "./http.js";
import {isId, newId} from "./store.js";
import {NOTE_LIMITS, noteChars} from "./notes.js";
import {validateNoteEntry, ValidationError} from "../shared/character.js";
import {CLOCK_LIMITS, parseClock} from "../shared/clocks.js";
import {TREASURY_LIMITS, COINS, TreasuryError, newTreasury, parseEntry, countEntries} from "../shared/treasury.js";
import {LOOT_LIMITS, parseDrop, countDropEntries} from "../shared/loot.js";
import {ENCOUNTER_LIMITS, parseEncounter} from "../shared/encounter-plan.js";
import {EVERYBODY} from "../shared/npc/sidekick-share.js";
import {NPC_LIMITS} from "../shared/npc/npc.js";
import {cleanLine} from "../shared/text-rules.js";
import {readVariants} from "../shared/variants.js";
import {LevelingError, parseLeveling} from "../shared/leveling.js";

/** What a party has besides its name, its rules, its members and its game: the part that a backup file and the trash keep. */
export const PARTY_CONTENT = ["notes", "clocks", "treasury", "loot", "encounters", "sidekicks", "playersAddItems", "leveling", "variants"];

export const bad = message => new HttpError(400, "invalid_backup", message);
export const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);

/** A reader for short texts. `fail(text)` makes the error for a wrong value. */
export const lineReader = fail => (v, max, name, {required = false} = {}) => {
	if (v == null || v === "") {
		if (required) throw fail(`${name} is required`);
		return null;
	}
	if (typeof v !== "string" || v.length > max) throw fail(`${name} is invalid`);
	// A pasted name can have characters that nobody sees. They go, so that one name does not stop the whole restore.
	return cleanLine(v) || (required ? "?" : null);
};
export const str = lineReader(bad);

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

export function date (v, name) {
	if (typeof v !== "string" || v.length > 40 || Number.isNaN(Date.parse(v))) throw bad(`${name} is not a date`);
	return v;
}

export function int (v, min, max, name) {
	const n = Number(v);
	if (!Number.isInteger(n) || n < min || n > max) throw bad(`${name} is out of range`);
	return n;
}

/** The form of the code that a player enters. */
export const INVITE_RE = /^[A-Z0-9]{8}$/;

export function inviteCode () {
	const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
	let s = "";
	for (let i = 0; i < 8; ++i) s += alphabet[crypto.randomInt(alphabet.length)];
	return s;
}

function notes (list, what) {
	if (list == null) return [];
	if (!Array.isArray(list) || list.length > NOTE_LIMITS.count) throw bad(`${what} has invalid notes`);
	const seen = new Set();
	const out = list.map((n, i) => {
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
		return {
			id: n.id,
			...fields,
			visible: n.visible,
			createdAt: date(n.createdAt, `${where} createdAt`),
			updatedAt: date(n.updatedAt, `${where} updatedAt`),
		};
	});
	if (noteChars(out) > NOTE_LIMITS.totalChars) throw bad(`${what} has too much note text`);
	return out;
}

/** The clocks of a party, with the same limits as their API. */
function clocks (list, what) {
	if (!Array.isArray(list) || list.length > CLOCK_LIMITS.count) throw bad(`${what} has invalid clocks`);
	const seen = new Set();
	return list.map((c, i) => {
		const where = `${what} clock ${i + 1}`;
		if (!isObj(c) || !isId(c.id) || seen.has(c.id) || typeof c.visible !== "boolean") throw bad(`${where} is invalid`);
		seen.add(c.id);
		date(c.createdAt, `${where} createdAt`);
		try {
			return parseClock(c);
		} catch (e) {
			if (e instanceof ValidationError) throw bad(`${where}: ${e.message}`);
			throw e;
		}
	});
}

/** Prepared loot drops, with the same limits as the loot API. */
function loot (list, what) {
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
function encounters (list, what) {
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

const isShare = v => v == null || v === EVERYBODY || isId(v);

/** Whom the DM shares each sidekick with, and its hit points. The NPC itself is not a part of the party. */
function sidekicks (list, what) {
	if (!Array.isArray(list) || list.length > NPC_LIMITS.npcs) throw bad(`${what} has an invalid list of sidekicks`);
	const seen = new Set();
	return list.map((x, i) => {
		const where = `${what} sidekick ${i + 1}`;
		if (!isObj(x) || !isId(x.npcId) || seen.has(x.npcId) || !isShare(x.sharedWith)) throw bad(`${where} is invalid`);
		seen.add(x.npcId);
		return {
			npcId: x.npcId,
			...(x.tempHp ? {tempHp: int(x.tempHp, 1, MAX_TEMP_HP, `${where} temporary hit points`)} : {}),
			sharedWith: x.sharedWith ?? null,
			hp: x.hp == null ? null : int(x.hp, 0, 99999, `${where} hit points`),
			version: int(x.version, 0, 1e9, `${where} version`),
		};
	});
}

/** The party treasury: coins, items and history, with the same limits as the treasury API. */
function treasury (t, what) {
	if (t == null) return newTreasury();
	const isList = (list, max) => Array.isArray(list) && list.length <= max;
	const isValid = isObj(t) && isObj(t.coins) && isList(t.items, TREASURY_LIMITS.items) && isList(t.history, TREASURY_LIMITS.history);
	if (!isValid) throw bad(`${what} has an invalid treasury`);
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

/**
 * The documents of one kind that belong to a DM (shared/dm-docs.js): [{raw, what, id, createdAt, updatedAt, data}]. `raw` has
 * what only one of the two backups knows, and `what` is the name for a message. A file from before this kind has no list.
 */
export function dmDocs ({word, max, parse}, list, maxAll = max) {
	if (list === undefined) return [];
	if (!Array.isArray(list) || list.length > maxAll) throw bad(`The backup has an invalid list of ${word}s`);
	const seen = new Set();
	return list.map((raw, i) => {
		const what = `${word} #${i + 1}`;
		if (!isObj(raw) || !isId(raw.id) || seen.has(raw.id)) throw bad(`${what} is invalid`);
		seen.add(raw.id);
		try {
			return {
				raw,
				what,
				id: raw.id,
				createdAt: date(raw.createdAt, `${what} createdAt`),
				updatedAt: date(raw.updatedAt, `${what} updatedAt`),
				data: parse(raw.data),
			};
		} catch (e) {
			if (e instanceof ValidationError) throw bad(`${what}: ${e.message}`);
			throw e;
		}
	});
}

/** The name, the rules version and the allowed sources of a party. */
export function partyRules (p, what) {
	const sp = p.sourcePolicy == null ? {mode: "all", list: []} : p.sourcePolicy;
	const isValid = isObj(sp) && ["all", "whitelist", "blacklist"].includes(sp.mode) && Array.isArray(sp.list) && sp.list.length <= 300;
	if (!isValid) throw bad(`${what} has an invalid source policy`);
	return {
		name: str(p.name, 80, `${what} name`, {required: true}),
		ruleset: p.ruleset === "2014" ? "2014" : "2024",
		sourcePolicy: {mode: sp.mode, list: sp.list.map(s => str(s, 80, `${what} source`, {required: true}))},
	};
}

/**
 * What the DM prepared and the group owns, and the rule for levels. A field that the party did not have stays away, so
 * the restore of an identical file changes nothing.
 */
export function partyContent (p, what) {
	const content = {};
	if (p.notes != null) content.notes = notes(p.notes, what);
	if (p.clocks != null) content.clocks = clocks(p.clocks, what);
	if (p.treasury != null) content.treasury = treasury(p.treasury, what);
	if (p.loot != null) content.loot = loot(p.loot, what);
	if (p.encounters != null) content.encounters = encounters(p.encounters, what);
	if (p.sidekicks != null) content.sidekicks = sidekicks(p.sidekicks, what);
	const variants = readVariants(p.variants);
	if (variants) content.variants = variants;
	if (p.playersAddItems === false) content.playersAddItems = false;
	if (p.leveling != null) {
		try {
			const leveling = parseLeveling(p.leveling);
			if (leveling) content.leveling = leveling;
		} catch (e) {
			if (e instanceof LevelingError) throw bad(`${what}: ${e.message}`);
			throw e;
		}
	}
	return content;
}
