// What the table of somebody else sends. The pages read these objects without a check, so everything here gets built
// anew from the known fields, with limits. A part that this app does not understand stays out.
import {MAX_TEMP_HP} from "../../../../shared/hp-change.js";
import {IMAGE_PATH_RE} from "../../../../server/data/loader.js";
import {isId} from "../../../../server/store.js";
import {PICTURES, cleanAvatar} from "../../../../shared/avatar.js";
import {LIMITS, validateCharacter, validateNoteEntry, validateState, validateSummary} from "../../../../shared/character.js";
import {withoutPrivate} from "../../../../shared/character-fields.js";
import {CLOCK_LIMITS, parseClock} from "../../../../shared/clocks.js";
import {cleanCrest} from "../../../../shared/crest.js";
import {readVariants} from "../../../../shared/variants.js";
import {parseLeveling} from "../../../../shared/leveling.js";
import {readRollResult} from "../../../../shared/dice.js";
import {ROLL_TEXT_MAX} from "../../../../shared/roll-table.js";
import {copyStat} from "../../../../shared/monster-stat.js";
import {NPC_LIMITS} from "../../../../shared/npc/npc.js";
import {marksField} from "../../../../shared/mastery-marks.js";
import {COINS, emptyCoins, parseEntry} from "../../../../shared/treasury.js";

const MARK_RE = /^[0-9a-f]{32}$/;
const KEY_RE = /^[0-9a-f]{64}$/;
const ROLL_KINDS = ["attack", "damage", "check", "save", "initiative", "other"];
const HISTORY_KINDS = ["coins", "claim.coins", "split", "loot", "item.add", "item.edit", "item.remove", "claim.item", "give.item"];

const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);
const text = (v, max = 80) => (typeof v === "string" ? v.slice(0, max) : null);
const whole = (v, min, max) => (Number.isSafeInteger(v) && v >= min && v <= max ? v : null);
const time = v => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : new Date(0).toISOString());
const oneOf = (v, list) => (list.includes(v) ? v : null);

/** The entries that `read` understands. */
function each (list, max, read) {
	const out = [];
	for (const entry of Array.isArray(list) ? list.slice(0, max) : []) {
		try {
			const value = isObj(entry) ? read(entry) : null;
			if (value) out.push(value);
		} catch { /* not an entry of this app */ }
	}
	return out;
}
const texts = (list, max, length = 80) => (Array.isArray(list) ? list : []).filter(v => typeof v === "string").slice(0, max).map(v => v.slice(0, length));

const lookOf = v => ({
	portrait: MARK_RE.test(v?.portrait) ? v.portrait : false,
	picture: oneOf(v?.picture, PICTURES),
	avatar: cleanAvatar(v?.avatar),
	crest: cleanCrest(v?.crest),
});

function readMember (m) {
	if (!isId(m.characterId)) return null;
	return {
		characterId: m.characterId, userId: text(m.userId, 64) || "", player: text(m.player) || "?", name: text(m.name) || "?",
		version: whole(m.version, 0, 1e9) ?? 0,
		summary: validateSummary(m.summary), state: validateState(m.state), ...lookOf(m), level: whole(m.level, 0, 20) ?? 0, granted: whole(m.granted, 0, 20),
	};
}

const readSignal = s => (isObj(s) && isId(s.id) && ["short", "long", "level"].includes(s.kind) ? {id: s.id, kind: s.kind, at: time(s.at)} : null);

function readPolicy (policy) {
	const mode = oneOf(policy?.mode, ["all", "whitelist", "blacklist"]);
	if (!mode) throw new Error("not a list of sources");
	return {mode, list: texts(policy.list, 300)};
}

/** What a new character needs to know about the party of an invite, or an error. */
export function readInvitedParty (p) {
	if (!isObj(p) || typeof p.name !== "string" || !["2014", "2024"].includes(p.ruleset)) throw new Error("not a party");
	return {name: text(p.name), ruleset: p.ruleset, sourcePolicy: readPolicy(p.sourcePolicy), variants: readVariants(p.variants)};
}

/** The id of an invited party, or null. The app of an older DM does not send it. Only the backend uses it, not the pages. */
export const readInvitedId = p => (isObj(p) && isId(p.id) ? p.id : null);

/** The version of a character at the table, or an error. */
export function readVersion (answer) {
	const version = whole(answer?.version, 0, Number.MAX_SAFE_INTEGER);
	if (version === null) throw new Error("no version");
	return version;
}

/** What names this browser at the table from now on: {user, key}, or an error. */
export function readAccess (answer) {
	if (!isId(answer?.user) || typeof answer.key !== "string" || !KEY_RE.test(answer.key)) throw new Error("no key");
	return {user: answer.user, key: answer.key};
}

/** A party, or an error when it is not one. */
export function readParty (p) {
	const named = isObj(p) && isId(p.id) && typeof p.name === "string" && typeof p.dm === "string";
	if (!named || !["2014", "2024"].includes(p.ruleset) || !Array.isArray(p.members)) throw new Error("not a party");
	return {
		id: p.id, name: text(p.name), ruleset: p.ruleset, sourcePolicy: readPolicy(p.sourcePolicy), playersAddItems: p.playersAddItems !== false,
		leveling: parseLeveling(p.leveling), variants: readVariants(p.variants),
		dm: text(p.dm), role: "member", members: each(p.members, 12, readMember), signal: readSignal(p.signal),
		myCharacters: texts(p.myCharacters, 12, 64).filter(isId),
	};
}

export function readRoll (r) {
	const result = readRollResult(r?.result);
	if (!result || !isId(r.id)) return null;
	return {
		id: r.id, at: time(r.at), userId: text(r.userId, 64), username: text(r.username) || "?",
		characterId: isId(r.characterId) ? r.characterId : null, characterName: text(r.characterName), label: text(r.label),
		text: text(r.text, ROLL_TEXT_MAX), kind: oneOf(r.kind, ROLL_KINDS) || "other", secret: false,
		result,
	};
}

const readCoins = (coins, min = 0) => Object.assign(emptyCoins(), Object.fromEntries(COINS.map(k => [k, whole(coins?.[k], min, 1e9) ?? 0])));

function readTreasury (tr) {
	return {
		coins: readCoins(tr?.coins), version: whole(tr?.version, 0, 1e9) ?? 0,
		items: each(tr?.items, 200, e => parseEntry(e, raw => {
			if (!isId(raw.id)) throw new Error("no id");
			return raw.id;
		})),
		history: each(tr?.history, 100, h => (HISTORY_KINDS.includes(h.kind) ? {
			id: text(h.id, 64) || "", at: time(h.at), by: text(h.by) || "?", kind: h.kind, characterName: text(h.characterName), what: text(h.what, 200),
			count: whole(h.count, 0, 99),
			...(isObj(h.coins) ? {coins: readCoins(h.coins, -1e9)} : {}),
			...(isObj(h.item) ? {item: {name: text(h.item.name) || "?", qty: whole(h.item.qty, 0, 1e6) ?? 1}} : {}),
		} : null)),
	};
}

const readNote = n => (isId(n?.id)
	? {id: n.id, ...validateNoteEntry(n, "note"), visible: true, createdAt: time(n.createdAt), updatedAt: time(n.updatedAt)}
	: null);

const readClock = c => (isId(c?.id) ? {...parseClock({...c, visible: true}), createdAt: time(c.createdAt)} : null);

/** The path of a token picture, or null. */
const readToken = token => (typeof token === "string" && IMAGE_PATH_RE.test(token) ? token : null);

/** The hit points of a sidekick: {hp, hpMax}, and its temporary ones while it has some. The pages draw them as a part of the maximum, so both must fit. */
function readHp (s) {
	const hpMax = whole(s.hpMax, 0, 99999);
	const tempHp = hpMax === null ? 0 : whole(s.tempHp, 0, MAX_TEMP_HP) ?? 0;
	return {hp: hpMax === null ? null : whole(s.hp, 0, hpMax) ?? 0, hpMax, ...(tempHp ? {tempHp} : {})};
}

/** The card of a shared sidekick with its stat block. */
function readSidekick (s) {
	// A name for the players that is longer than the real one can make the texts longer than those of an NPC.
	const stat = isId(s?.id) ? copyStat(s.stat, {entryChars: 2 * NPC_LIMITS.chars}) : null;
	if (!stat) return null;
	return {
		id: s.id, version: whole(s.version, 0, 1e9) ?? 0, name: text(s.name) || "?", token: readToken(s.token),
		ac: whole(s.ac, 0, 99), ...readHp(s), init: whole(s.init, -20, 99) ?? 0,
		sidekick: {name: text(s.sidekick?.name, 120) || "?", level: whole(s.sidekick?.level, 1, 20) ?? 1}, stat,
	};
}

function readInitiative (init) {
	const number = v => (typeof v === "number" && Number.isFinite(v) && Math.abs(v) < 1000 ? v : null);
	return {
		round: whole(init?.round, 1, 999) ?? 1, started: init?.started === true, currentId: isId(init?.currentId) ? init.currentId : null,
		combatants: each(init?.combatants, 60, c => (isId(c.id) ? {
			id: c.id, kind: c.kind === "pc" ? "pc" : "npc", name: text(c.name) || "?", init: number(c.init),
			conditions: texts(c.conditions, LIMITS.conditions, LIMITS.key), hidden: false, ...marksField(c.masteryMarks),
			...(c.kind === "pc"
				? {initBonus: number(c.initBonus) ?? 0, note: text(c.note, 200), ...(isId(c.characterId) ? {characterId: c.characterId} : {})}
					: {
						token: readToken(c.token), status: oneOf(c.status, ["down", "bloodied", "healthy"]),
						...(isId(c.sidekickId) ? {sidekickId: c.sidekickId, ...readHp(c)} : {}),
					}),
			...(isId(c.group) ? {group: c.group} : {}),
		} : null)),
	};
}

/** The answers that a player can get inside a party. */
const PARTS = {
	party: readParty,
	treasury: readTreasury,
	log: list => each(list, 200, readRoll),
	roll: readRoll,
	notes: list => each(list, 100, readNote),
	clocks: list => each(list, CLOCK_LIMITS.count, readClock),
	sidekicks: list => each(list, NPC_LIMITS.npcs, readSidekick),
	sidekick: readSidekick,
	initiative: readInitiative,
};

export function readAnswer (answer) {
	const out = {ok: true};
	for (const [key, read] of Object.entries(PARTS)) if (isObj(answer) && Object.hasOwn(answer, key)) {
		out[key] = read(answer[key]);
		if (!out[key]) throw new Error(`no ${key}`);
	}
	return out;
}

/** An address on the web, or null. */
export const address = v => {
	try {
		return typeof v === "string" && v.length <= 500 && ["http:", "https:"].includes(new URL(v).protocol) ? v : null;
	} catch {
		return null;
	}
};

/** Where the DM has the rules data from: {kind, url, images, brews: [{id, name, size}]}. The page shows it, and the user decides. */
export function readSourceOffer (s) {
	const kind = oneOf(s?.kind, ["url", "login", "zip", "local"]);
	const remote = kind === "url" || kind === "login";
	const url = remote ? address(s.url) : null;
	if (!kind || (remote && !url)) throw new Error("not a source of data");
	const brews = each(s.brews, 100, b => (whole(b.id, 0, 1e12) === null
		? null
		: {id: b.id, name: text(b.name, 120) || "?", size: whole(b.size, 0, 1e9) ?? 0}));
	return {kind, url, images: url ? address(s.images) : null, brews};
}

/** What a live event tells about a character of the party. */
function readCharacterEvent (data) {
	if (!isId(data.id)) return null;
	return {
		id: data.id, name: text(data.name) || "?", summary: validateSummary(data.summary), state: validateState(data.state), look: lookOf(data.look),
		level: whole(data.level, 0, 20) ?? 0, version: whole(data.version, 0, 1e9) ?? 0,
	};
}

/** A live event for the pages, or null. */
export function readEvent (event, data) {
	switch (event) {
		case "party": return {reload: true};
		case "roll": return readRoll(data);
		case "treasury": return readTreasury(data);
		case "initiative": return readInitiative(data);
		case "signal": return readSignal(data);
		case "notes": {
			if (data.op === "delete") return isId(data.id) ? {op: "delete", id: data.id} : null;
			const note = readNote(data.note);
			return note && {op: "upsert", note};
		}
		case "clocks": {
			if (data.op === "delete") return isId(data.id) ? {op: "delete", id: data.id} : null;
			const clock = readClock(data.clock);
			return clock && {op: "upsert", clock};
		}
		case "sidekicks": {
			if (data.op === "delete") return isId(data.id) ? {op: "delete", id: data.id} : null;
			const sidekick = readSidekick(data.sidekick);
			return sidekick && {op: "upsert", sidekick};
		}
		case "character": return readCharacterEvent(data);
		default: return null;
	}
}

/** The character of another player. This player may only read it. */
export function readCharacter (c, id, partyId) {
	const data = validateCharacter(withoutPrivate(c?.data || {}));
	return {
		id, name: data.name, ruleset: data.ruleset, partyId, updatedAt: time(c.updatedAt), version: whole(c.version, 0, 1e9) ?? 0,
		summary: validateSummary(c.summary), levelReady: null, xp: data.state?.xp ?? null, ...lookOf(c), data, access: "partymember",
		shop: false, addItems: false, owner: text(c.owner) || "?",
	};
}
