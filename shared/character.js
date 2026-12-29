// Character document model: creation, schema validation (shape + size limits) and migrations.
// Used by the client (before saving) and the server (on every write) - the server never trusts input.

import {repairContainers} from "./engine/bags.js";
import {CHECK_LIMIT} from "./engine/concentration.js";
import {cleanWeight} from "./engine/own-items.js";
import {parseItemRules} from "./engine/item-rules.js";
import {ACTION_TYPES} from "./engine/actions.js";
import {counterOwner} from "./engine/counters.js";
import {FAVORITE_RE, MAX_FAVORITES} from "./engine/favorites.js";
import {isDefense} from "./engine/own-defenses.js";
import {cleanCrest} from "./crest.js";
import {PICTURES, cleanAvatar} from "./avatar.js";
import {MAX_XP} from "./leveling.js";
import {EFFECT_DICE_RE, isRollTarget} from "./engine/roll-mods.js";
import {MORE_ABILITIES} from "./engine/more-abilities.js";
import {PROFICIENCY_ROLL_RE} from "./engine/proficiency.js";
import {cleanSpellEffects} from "./engine/spell-effects.js";
import {isLine, isText} from "./text-rules.js";

export const SCHEMA_VERSION = 1;

export const LIMITS = Object.freeze({
	name: 80,
	text: 20000,
	shortText: 500,
	levels: 20,
	inventory: 500,
	choices: 2000,
	pools: 200,
	poolItems: 200,
	customModifiers: 100,
	customDefenses: 60,
	effects: 40,
	favorites: MAX_FAVORITES,
	effectChanges: 12,
	customResources: 50,
	companions: 12,
	companionNotes: 2000,
	conditions: 30,
	modes: 40,
	actionHidden: 300,
	actionAdded: 100,
	actionId: 300,
	portraitBytes: 350 * 1024,
	documentBytes: 1024 * 1024,
	key: 200,
	// Journal entries and party notes.
	noteTitle: 120,
	noteDate: 40,
	noteText: 10000,
	journalEntries: 200,
	journalTotal: 300000,
});

const ABILS = ["str", "dex", "con", "int", "wis", "cha"];
const DETAIL_FIELDS = ["alignment", "age", "height", "weight", "eyes", "skin", "hair", "faith", "appearance", "personality", "ideals", "bonds", "flaws", "backstory", "allies", "notes", "player"];
const MOD_TARGETS_RE = /^(ac|hp|initiative|speed|attack|damage|spellDc|spellAttack|check|save|passive\.perception|save\.(str|dex|con|int|wis|cha|hon|san)|skill\.[a-z ]{3,20}|ability\.(str|dex|con|int|wis|cha|hon|san))$/;
/** The value of a Mode: the name of an option as `slug` writes it. */
const MODE_RE = /^[a-z0-9-]{1,60}$/;
const NOTE_ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
const COMPANION_ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
const PORTRAIT_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/;

export class ValidationError extends Error {
	constructor (msg, path) {
		super(`${msg}${path ? ` (${path})` : ""}`);
		this.path = path;
	}
}

/** What the lists need to show the picture of a character. The uploaded picture itself has its own address. */
export const lookOf = data => ({portrait: Boolean(data.portrait), picture: data.picture || null, avatar: data.avatar || null, crest: data.crest || null});

/** The live event "character" for a party: what its pages show of a stored character. */
export const characterEvent = doc => ({id: doc.id, name: doc.data.name, summary: doc.summary, state: doc.data.state, look: lookOf(doc.data), level: doc.data.levels.length, version: doc.version});

export function newCharacter ({name = "", ruleset = "2024", sourcePolicy = null} = {}) {
	return {
		schema: SCHEMA_VERSION,
		name,
		ruleset,
		sourcePolicy: sourcePolicy || {mode: "all", list: []},
		abilities: {method: "standard", base: {str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10}},
		species: {key: null},
		background: {key: null},
		levels: [],
		subclasses: {},
		choices: {},
		pools: {},
		inventory: [],
		currency: {cp: 0, sp: 0, ep: 0, gp: 0, pp: 0},
		customModifiers: [],
		customResources: [],
		companions: [],
		details: {},
		journal: [],
		portrait: null,
		crest: null,
		avatar: null,
		picture: null,
		state: newState(),
	};
}

export function newState () {
	return {hp: {current: null, temp: 0}, deathSaves: {success: 0, fail: 0}, hitDiceUsed: {}, slotsUsed: [0, 0, 0, 0, 0, 0, 0, 0, 0], pactUsed: 0, resourcesUsed: {}, conditions: [], exhaustion: 0, concentration: null, concentrationChecks: [], inspiration: false, activeEffects: [], companionHp: {}, wildShape: null};
}

export function migrate (doc) {
	const d = {...doc};
	if (!d.schema) d.schema = 1;
	// Future migrations: if (d.schema < 2) { ...; d.schema = 2; }
	return d;
}

const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);

function str (v, max, path, {allowNull = true} = {}) {
	if (v == null) {
		if (allowNull) return null;
		throw new ValidationError("required", path);
	}
	if (typeof v !== "string") throw new ValidationError("must be a string", path);
	if (v.length > max) throw new ValidationError(`longer than ${max}`, path);
	return v;
}

/** A weight in lb. with two decimals. */
function weightOf (v, path) {
	const weight = typeof v === "number" ? cleanWeight(v) : null;
	if (weight === null) throw new ValidationError("must be a weight from 0 to 9999", path);
	return weight;
}

function int (v, min, max, path, dflt = 0) {
	if (v == null) return dflt;
	if (typeof v !== "number" || !Number.isInteger(v)) throw new ValidationError("must be an integer", path);
	if (v < min || v > max) throw new ValidationError(`out of range ${min}..${max}`, path);
	return v;
}

function bool (v) {
	return v === true;
}

function key (v, path) {
	if (v == null) return null;
	if (typeof v !== "string" || v.length > LIMITS.key || /[\u0000-\u001f<>]/.test(v)) throw new ValidationError("invalid key", path);
	return v.toLowerCase();
}

/** Names such as toString or valueOf would hide the members of Object.prototype, and a frozen one refuses them. */
const isInherited = k => k in Object.prototype || k === "prototype";

/** Validate a JSON value used as a choice value: limited depth/size, primitives, arrays and plain objects only. */
function choiceValue (v, path, depth = 0) {
	if (depth > 4) throw new ValidationError("too deep", path);
	if (v == null || typeof v === "number" || typeof v === "boolean") return v;
	if (typeof v === "string") return str(v, LIMITS.key, path);
	if (Array.isArray(v)) {
		if (v.length > 50) throw new ValidationError("too many values", path);
		return v.map((x, i) => choiceValue(x, `${path}[${i}]`, depth + 1));
	}
	if (isObj(v)) {
		const out = {};
		const entries = Object.entries(v);
		if (entries.length > 20) throw new ValidationError("too many keys", path);
		for (const [k, x] of entries) {
			if (k.length > 60 || isInherited(k)) throw new ValidationError("invalid key", path);
			out[k] = choiceValue(x, `${path}.${k}`, depth + 1);
		}
		return out;
	}
	throw new ValidationError("invalid value", path);
}

/** Validate the fields that a journal entry and a party note share: date, title and text. Missing values become "". */
export function validateNoteEntry (e, path) {
	if (!isObj(e)) throw new ValidationError("invalid entry", path);
	const date = str(e.date ?? "", LIMITS.noteDate, `${path}.date`) || "";
	const title = str(e.title ?? "", LIMITS.noteTitle, `${path}.title`) || "";
	const text = str(e.text ?? "", LIMITS.noteText, `${path}.text`) || "";
	if (!isLine(date)) throw new ValidationError("invalid characters", `${path}.date`);
	if (!isLine(title)) throw new ValidationError("invalid characters", `${path}.title`);
	if (!isText(text)) throw new ValidationError("invalid characters", `${path}.text`);
	return {date, title, text};
}

function validateJournal (j) {
	if (j == null) return [];
	if (!Array.isArray(j)) throw new ValidationError("must be an array", "journal");
	if (j.length > LIMITS.journalEntries) throw new ValidationError("too many entries", "journal");
	const seen = new Set();
	let total = 0;
	return j.map((e, i) => {
		const path = `journal[${i}]`;
		if (!isObj(e)) throw new ValidationError("invalid entry", path);
		if (typeof e.id !== "string" || !NOTE_ID_RE.test(e.id)) throw new ValidationError("invalid id", `${path}.id`);
		if (seen.has(e.id)) throw new ValidationError("duplicate id", `${path}.id`);
		seen.add(e.id);
		const fields = validateNoteEntry(e, path);
		total += fields.text.length;
		if (total > LIMITS.journalTotal) throw new ValidationError(`journal longer than ${LIMITS.journalTotal} characters`, "journal");
		return {id: e.id, ...fields};
	});
}

function validateActionList (a) {
	if (a == null) return null;
	if (!isObj(a)) throw new ValidationError("must be an object", "actionList");
	const list = (v, max, path) => {
		if (!Array.isArray(v)) throw new ValidationError("must be an array", path);
		if (v.length > max) throw new ValidationError("too many entries", path);
		return v;
	};
	const ids = field => [...new Set(list(a[field] ?? [], LIMITS.actionHidden, `actionList.${field}`).map((x, i) => str(x, LIMITS.actionId, `actionList.${field}[${i}]`, {allowNull: false})))];
	const [hidden, shown] = [ids("hidden"), ids("shown")];
	const added = list(a.added ?? [], LIMITS.actionAdded, "actionList.added").map((x, i) => {
		const path = `actionList.added[${i}]`;
		if (!isObj(x) || !ACTION_TYPES.includes(x.type)) throw new ValidationError("invalid action", path);
		return {feature: str(x.feature, LIMITS.actionId, `${path}.feature`, {allowNull: false}), type: x.type};
	});
	return hidden.length || added.length || shown.length ? {hidden, added, ...(shown.length ? {shown} : {})} : null;
}

/** A value for each additional ability that has one, or null: only a character of a party with this variant gets the field. */
function moreValues (v, min, max, path) {
	if (v == null) return null;
	if (!isObj(v)) throw new ValidationError("must be an object", path);
	const known = MORE_ABILITIES.filter(a => Object.hasOwn(v, a) && v[a] != null);
	return known.length ? Object.fromEntries(known.map(a => [a, int(v[a], min, max, `${path}.${a}`)])) : null;
}

/** The build of a character or of its plan: class levels, subclasses and the answers. `at` names the part for the errors. */
function validateBuild (c, at = "") {
	const out = {};
	if (!Array.isArray(c.levels ?? [])) throw new ValidationError("must be an array", `${at}levels`);
	if ((c.levels || []).length > LIMITS.levels) throw new ValidationError("too many levels", `${at}levels`);
	out.levels = (c.levels || []).map((l, i) => {
		if (!isObj(l)) throw new ValidationError("invalid level", `${at}levels[${i}]`);
		return {class: key(l.class, `${at}levels[${i}].class`), hp: l.hp == null ? null : int(l.hp, 1, 20, `${at}levels[${i}].hp`)};
	});

	out.subclasses = {};
	if (isObj(c.subclasses)) {
		const entries = Object.entries(c.subclasses);
		if (entries.length > 20) throw new ValidationError("too many subclasses", `${at}subclasses`);
		for (const [k, v] of entries) {
			const cls = key(k, `${at}subclasses`);
			if (isInherited(cls)) throw new ValidationError("invalid key", `${at}subclasses`);
			out.subclasses[cls] = key(v, `${at}subclasses.${k}`);
		}
	}

	out.choices = {};
	if (isObj(c.choices)) {
		const entries = Object.entries(c.choices);
		if (entries.length > LIMITS.choices) throw new ValidationError("too many choices", `${at}choices`);
		for (const [k, v] of entries) {
			if (k.length > 200 || isInherited(k)) throw new ValidationError("invalid choice id", `${at}choices`);
			out.choices[k] = choiceValue(v, `${at}choices.${k}`);
		}
	}

	out.pools = {};
	if (isObj(c.pools)) {
		const entries = Object.entries(c.pools);
		if (entries.length > LIMITS.pools) throw new ValidationError("too many pools", `${at}pools`);
		for (const [k, v] of entries) {
			if (k.length > 200 || isInherited(k)) throw new ValidationError("invalid pool id", `${at}pools`);
			if (!Array.isArray(v) || v.length > LIMITS.poolItems) throw new ValidationError("invalid pool", `${at}pools.${k}`);
			out.pools[k] = v.map((x, i) => key(x, `${at}pools.${k}[${i}]`));
		}
	}
	return out;
}

/**
 * Validate and normalise a character document. Unknown properties are dropped.
 * Returns a clean copy; throws ValidationError on invalid input.
 */
export function validateCharacter (input) {
	if (!isObj(input)) throw new ValidationError("character must be an object");
	const c = migrate(input);
	const out = {schema: SCHEMA_VERSION};
	out.name = str(c.name ?? "", LIMITS.name, "name", {allowNull: false});
	out.ruleset = c.ruleset === "2014" ? "2014" : "2024";

	const sp = isObj(c.sourcePolicy) ? c.sourcePolicy : {mode: "all", list: []};
	if (!["all", "whitelist", "blacklist"].includes(sp.mode)) throw new ValidationError("invalid mode", "sourcePolicy.mode");
	if (!Array.isArray(sp.list) || sp.list.length > 300) throw new ValidationError("invalid list", "sourcePolicy.list");
	out.sourcePolicy = {mode: sp.mode, list: sp.list.map((s, i) => str(s, 80, `sourcePolicy.list[${i}]`, {allowNull: false}))};

	const ab = isObj(c.abilities) ? c.abilities : {};
	out.abilities = {method: ["standard", "pointbuy", "manual", "roll"].includes(ab.method) ? ab.method : "manual", base: {}};
	for (const a of ABILS) out.abilities.base[a] = int(ab.base?.[a] ?? 10, 1, 30, `abilities.base.${a}`, 10);
	// Custom formulas (e.g. 1d20 or 2d6+6) can give values outside 3-18.
	if (Array.isArray(ab.rolled)) out.abilities.rolled = ab.rolled.slice(0, 6).map((v, i) => int(v, 1, 30, `abilities.rolled[${i}]`, 10));
	for (const f of ["more", "moreRolled"]) {
		const values = moreValues(ab[f], 1, 30, `abilities.${f}`);
		if (values) out.abilities[f] = values;
	}
	if (typeof ab.rollFormula === "string" && /^[0-9dklh+\- ]{1,30}$/i.test(ab.rollFormula)) out.abilities.rollFormula = ab.rollFormula.trim();

	out.species = {key: key(c.species?.key, "species.key")};
	out.background = {key: key(c.background?.key, "background.key")};
	if (c.background?.customName != null && c.background.customName !== "") out.background.customName = str(c.background.customName, 80, "background.customName");

	Object.assign(out, validateBuild(c));

	// What the player plans for the levels to come (shared/engine/plan.js). Only a character with a plan gets the field.
	if (c.plan != null) {
		if (!isObj(c.plan)) throw new ValidationError("must be an object", "plan");
		const plan = validateBuild(c.plan, "plan.");
		if (plan.levels.length || Object.keys(plan.choices).length || Object.keys(plan.pools).length || Object.keys(plan.subclasses).length) out.plan = plan;
	}

	// The spells that were copied into a spellbook, for each class. Only a character with such spells gets the field.
	if (c.copiedSpells != null) {
		if (!isObj(c.copiedSpells)) throw new ValidationError("must be an object", "copiedSpells");
		const entries = Object.entries(c.copiedSpells);
		if (entries.length > 20) throw new ValidationError("too many spellbooks", "copiedSpells");
		const books = [];
		for (const [k, v] of entries) {
			if (k === "__proto__") throw new ValidationError("invalid class", "copiedSpells");
			if (!Array.isArray(v) || v.length > LIMITS.poolItems) throw new ValidationError("invalid spell list", `copiedSpells.${k}`);
			const list = [...new Set(v.map((x, i) => key(x, `copiedSpells.${k}[${i}]`)).filter(Boolean))];
			if (list.length) books.push([key(k, "copiedSpells"), list]);
		}
		// fromEntries also takes a name of Object.prototype, which the frozen prototype refuses on assignment.
		if (books.length) out.copiedSpells = Object.fromEntries(books);
	}

	if (!Array.isArray(c.inventory ?? [])) throw new ValidationError("must be an array", "inventory");
	if ((c.inventory || []).length > LIMITS.inventory) throw new ValidationError("too many items", "inventory");
	const inventory = (c.inventory || []).map((e, i) => {
		if (!isObj(e)) throw new ValidationError("invalid item", `inventory[${i}]`);
		const item = {
			id: str(e.id, 40, `inventory[${i}].id`, {allowNull: false}),
			qty: int(e.qty ?? 1, 0, 99999, `inventory[${i}].qty`, 1),
			equipped: bool(e.equipped),
			attuned: bool(e.attuned),
			notes: str(e.notes ?? null, LIMITS.shortText, `inventory[${i}].notes`),
		};
		if (e.custom) {
			if (!isObj(e.custom)) throw new ValidationError("invalid custom item", `inventory[${i}].custom`);
			item.custom = {name: str(e.custom.name ?? "Item", LIMITS.name, `inventory[${i}].custom.name`, {allowNull: false}), description: str(e.custom.description ?? null, LIMITS.shortText * 4, `inventory[${i}].custom.description`), weight: e.custom.weight == null ? 0 : weightOf(Number(e.custom.weight) || 0, `inventory[${i}].custom.weight`)};
			const rules = parseItemRules(e.custom.rules, message => {
				throw new ValidationError(message, `inventory[${i}].custom.rules`);
			});
			if (rules) item.custom.rules = rules;
		} else if (e.variant) {
			item.variant = key(e.variant, `inventory[${i}].variant`);
			item.base = key(e.base, `inventory[${i}].base`);
		} else item.ref = key(e.ref, `inventory[${i}].ref`);
		// An own name and an own weight of an item of the data. An own item has them in `custom`.
		if (!item.custom) {
			const label = str(e.name ?? null, LIMITS.name, `inventory[${i}].name`)?.trim();
			if (label) item.name = label;
			if (e.weight != null) item.weight = weightOf(e.weight, `inventory[${i}].weight`);
		}
		// The spell of a spell scroll. Only an item of the item list is a scroll.
		if (item.ref && e.spell != null && e.spell !== "") item.spell = key(e.spell, `inventory[${i}].spell`);
		// Bags. Only entries that use them get these fields. A bad reference is dropped, not refused.
		if (e.bag === true) item.bag = true;
		// The ammunition of a weapon: the id of an entry, or "off".
		if (typeof e.ammo === "string" && NOTE_ID_RE.test(e.ammo)) item.ammo = e.ammo;
		if (typeof e.container === "string" && e.container && e.container.length <= 40) item.container = e.container;
		return item;
	});
	out.inventory = repairContainers(inventory);

	const cur = isObj(c.currency) ? c.currency : {};
	out.currency = {};
	for (const k of ["cp", "sp", "ep", "gp", "pp"]) out.currency[k] = int(cur[k] ?? 0, 0, 1e9, `currency.${k}`);

	// What the starting equipment added, so that the builder can replace it instead of adding it twice.
	if (c.startingGear != null) {
		const gear = c.startingGear;
		if (!isObj(gear) || !Array.isArray(gear.ids) || gear.ids.length > LIMITS.inventory) throw new ValidationError("invalid starting equipment record", "startingGear");
		out.startingGear = {ids: gear.ids.map((id, i) => str(id, 40, `startingGear.ids[${i}]`, {allowNull: false})), cp: int(gear.cp ?? 0, 0, 1e9, "startingGear.cp")};
	}

	if (!Array.isArray(c.customModifiers ?? [])) throw new ValidationError("must be an array", "customModifiers");
	if ((c.customModifiers || []).length > LIMITS.customModifiers) throw new ValidationError("too many modifiers", "customModifiers");
	out.customModifiers = (c.customModifiers || []).map((m, i) => {
		if (!isObj(m) || typeof m.target !== "string" || !MOD_TARGETS_RE.test(m.target)) throw new ValidationError("invalid modifier", `customModifiers[${i}]`);
		return {id: str(m.id, 40, `customModifiers[${i}].id`, {allowNull: false}), target: m.target, value: int(m.value, -99, 99, `customModifiers[${i}].value`), note: str(m.note ?? null, LIMITS.shortText, `customModifiers[${i}].note`)};
	});

	// Only a character with own resistances or immunities gets the field.
	if (c.customDefenses != null) {
		if (!Array.isArray(c.customDefenses)) throw new ValidationError("must be an array", "customDefenses");
		if (c.customDefenses.length > LIMITS.customDefenses) throw new ValidationError("too many resistances and immunities", "customDefenses");
		const defenses = c.customDefenses.map((e, i) => validateDefense(e, `customDefenses[${i}]`));
		if (new Set(defenses.map(e => e.id)).size !== defenses.length) throw new ValidationError("duplicate id", "customDefenses");
		if (defenses.length) out.customDefenses = defenses;
	}

	if (Array.isArray(c.favorites)) {
		if (c.favorites.length > LIMITS.favorites) throw new ValidationError("too many favorites", "favorites");
		const favorites = [...new Set(c.favorites.filter(f => typeof f === "string" && FAVORITE_RE.test(f)))];
		if (favorites.length) out.favorites = favorites;
	}

	// Only a character with effects gets the field.
	if (c.effects != null) {
		if (!Array.isArray(c.effects)) throw new ValidationError("must be an array", "effects");
		if (c.effects.length > LIMITS.effects) throw new ValidationError("too many effects", "effects");
		if (c.effects.length) out.effects = c.effects.map((e, i) => validateEffect(e, `effects[${i}]`));
		if (new Set(c.effects.map(e => e.id)).size !== c.effects.length) throw new ValidationError("duplicate id", "effects");
	}

	if (!Array.isArray(c.customResources ?? [])) throw new ValidationError("must be an array", "customResources");
	if ((c.customResources || []).length > LIMITS.customResources) throw new ValidationError("too many resources", "customResources");
	out.customResources = (c.customResources || []).map((r, i) => {
		if (!isObj(r)) throw new ValidationError("invalid resource", `customResources[${i}]`);
		return {id: str(r.id, 40, `customResources[${i}].id`, {allowNull: false}), name: str(r.name, LIMITS.name, `customResources[${i}].name`, {allowNull: false}), max: int(r.max, 1, 999, `customResources[${i}].max`, 1), recharge: ["short", "long", "short1", "none"].includes(r.recharge) ? r.recharge : "long"};
	});

	out.companions = validateCompanions(c.companions);

	// The rows of the action list that the player hid or added by hand. Only a character with such rows gets the field.
	const actions = validateActionList(c.actionList);
	if (actions) out.actionList = actions;

	out.details = {};
	if (isObj(c.details)) for (const f of DETAIL_FIELDS) if (c.details[f] != null) out.details[f] = str(c.details[f], ["backstory", "notes", "appearance", "allies"].includes(f) ? LIMITS.text : LIMITS.shortText, `details.${f}`);

	out.journal = validateJournal(c.journal);

	if (c.portrait != null) {
		if (typeof c.portrait !== "string" || c.portrait.length > LIMITS.portraitBytes * 1.4 || !PORTRAIT_RE.test(c.portrait)) throw new ValidationError("invalid portrait (png/jpeg/webp data URL, max 350 KB)", "portrait");
		out.portrait = c.portrait;
	} else out.portrait = null;
	// The parts of the crest that the player chose. A part that this version does not know is left out.
	out.crest = cleanCrest(c.crest);
	// The same for the drawn character. `picture` says which of the three pictures shows.
	out.avatar = cleanAvatar(c.avatar);
	out.picture = PICTURES.includes(c.picture) ? c.picture : null;

	out.state = validateState(pruneState(c.state, out));

	const size = JSON.stringify(out).length;
	if (size > LIMITS.documentBytes) throw new ValidationError("character too large", "document");
	return out;
}

/** A resistance or an immunity that the player added: its kind, a damage type or a condition, and a note. */
function validateDefense (e, path) {
	if (!isObj(e)) throw new ValidationError("invalid resistance or immunity", path);
	if (typeof e.id !== "string" || !NOTE_ID_RE.test(e.id)) throw new ValidationError("invalid id", `${path}.id`);
	if (!isDefense(e.kind, e.value)) throw new ValidationError("unknown damage type or condition", path);
	return {id: e.id, kind: e.kind, value: e.value, note: str(e.note ?? null, LIMITS.shortText, `${path}.note`)};
}

/** An effect that the player switches on and off: a name, when it ends, and what it changes. */
function validateEffect (e, path) {
	if (!isObj(e)) throw new ValidationError("invalid effect", path);
	if (typeof e.id !== "string" || !NOTE_ID_RE.test(e.id)) throw new ValidationError("invalid id", `${path}.id`);
	const name = str(e.name, LIMITS.name, `${path}.name`, {allowNull: false});
	if (!Array.isArray(e.changes) || !e.changes.length || e.changes.length > LIMITS.effectChanges) throw new ValidationError(`needs 1 to ${LIMITS.effectChanges} changes`, `${path}.changes`);
	const changes = e.changes.map((c, i) => {
		const at = `${path}.changes[${i}]`;
		if (!isObj(c) || typeof c.target !== "string" || !MOD_TARGETS_RE.test(c.target)) throw new ValidationError("invalid target", at);
		if (c.dice != null) {
			if (typeof c.dice !== "string" || !EFFECT_DICE_RE.test(c.dice) || !isRollTarget(c.target)) throw new ValidationError("invalid dice", at);
			return {target: c.target, dice: c.dice};
		}
		if (c.mode != null) {
			if (!["advantage", "disadvantage"].includes(c.mode) || !isRollTarget(c.target) || c.target === "damage") throw new ValidationError("invalid roll mode", at);
			return {target: c.target, mode: c.mode};
		}
		return {target: c.target, value: int(c.value, -99, 99, `${at}.value`)};
	});
	return {id: e.id, name, until: ["short", "long"].includes(e.until) ? e.until : null, changes};
}

/** Whether the character still has what a counter of the play state belongs to. Counters of the rules always count. */
function hasOwner (char) {
	const ids = list => new Set((Array.isArray(list) ? list : []).map(e => e?.id));
	const [companions, effects] = [ids(char.companions), ids(char.effects)];
	const owners = {item: ids(char.inventory), custom: ids(char.customResources)};
	return {
		resource: key => {
			const owner = counterOwner(key);
			return !owner || owners[owner.type].has(owner.id);
		},
		companion: id => companions.has(id),
		effect: id => effects.has(id),
	};
}

/**
 * The play state without the counters of removed items and own resources, and without the hit points of removed
 * companions. Without this, they count against the limits for ever.
 */
export function pruneState (state, char) {
	if (!isObj(state)) return state;
	const has = hasOwner(char);
	const keep = (map, test) => (isObj(map) ? Object.fromEntries(Object.entries(map).filter(([k]) => test(k))) : map);
	const active = Array.isArray(state.activeEffects) ? {activeEffects: state.activeEffects.filter(has.effect)} : {};
	return {...state, ...active, resourcesUsed: keep(state.resourcesUsed, has.resource), companionHp: keep(state.companionHp, has.companion)};
}

/**
 * A checked play state. `owner` is the stored character of a request that has only the play state. Its old
 * counters go when there are too many. Below the limits they stay, because the request can be earlier than the save
 * that adds an item or a companion.
 */
export function validateState (s, owner = null) {
	const over = (map, limit) => isObj(map) && Object.keys(map).length > limit;
	if (owner && isObj(s) && (over(s.resourcesUsed, 200) || over(s.companionHp, LIMITS.companions) || (Array.isArray(s.activeEffects) && s.activeEffects.length > LIMITS.effects))) s = pruneState(s, owner);
	const st = isObj(s) ? s : {};
	const out = newState();
	if (isObj(st.hp)) {
		out.hp.current = st.hp.current == null ? null : int(st.hp.current, -999, 9999, "state.hp.current");
		out.hp.temp = int(st.hp.temp ?? 0, 0, 9999, "state.hp.temp");
	}
	if (isObj(st.deathSaves)) {
		out.deathSaves.success = int(st.deathSaves.success ?? 0, 0, 3, "state.deathSaves.success");
		out.deathSaves.fail = int(st.deathSaves.fail ?? 0, 0, 3, "state.deathSaves.fail");
	}
	if (isObj(st.hitDiceUsed)) {
		for (const [k, v] of Object.entries(st.hitDiceUsed)) {
			if (!/^d(4|6|8|10|12|20)$/.test(k)) continue;
			out.hitDiceUsed[k] = int(v, 0, 40, `state.hitDiceUsed.${k}`);
		}
	}
	if (Array.isArray(st.slotsUsed)) out.slotsUsed = Array.from({length: 9}, (_, i) => int(st.slotsUsed[i] ?? 0, 0, 20, `state.slotsUsed[${i}]`));
	out.pactUsed = int(st.pactUsed ?? 0, 0, 10, "state.pactUsed");
	// Only a character that uses the variant "spell points" gets the field. See shared/engine/spell-points.js.
	if (isObj(st.spellPoints)) {
		const high = Array.isArray(st.spellPoints.high) ? st.spellPoints.high.slice(0, 20).map((n, i) => int(n, 6, 9, `state.spellPoints.high[${i}]`)) : [];
		out.spellPoints = {used: int(st.spellPoints.used ?? 0, 0, 9999, "state.spellPoints.used"), high: [...new Set(high)]};
	}
	if (isObj(st.resourcesUsed)) {
		const entries = Object.entries(st.resourcesUsed);
		if (entries.length > 200) throw new ValidationError("too many resources", "state.resourcesUsed");
		for (const [k, v] of entries) {
			if (k.length > 200 || isInherited(k)) continue;
			out.resourcesUsed[k] = int(v, 0, 999, `state.resourcesUsed.${k}`);
		}
	}
	// What the player picked for features such as an armor model (shared/engine/modes.js). Only a character with a pick gets the field.
	if (isObj(st.modes)) {
		const modes = Object.entries(st.modes).filter(([k, v]) => k && k.length <= 200 && !isInherited(k) && typeof v === "string" && MODE_RE.test(v));
		if (modes.length > LIMITS.modes) throw new ValidationError("too many modes", "state.modes");
		if (modes.length) out.modes = Object.fromEntries(modes);
	}
	if (Array.isArray(st.conditions)) {
		if (st.conditions.length > LIMITS.conditions) throw new ValidationError("too many conditions", "state.conditions");
		out.conditions = [...new Set(st.conditions.map((x, i) => key(x, `state.conditions[${i}]`)))];
	}
	out.exhaustion = int(st.exhaustion ?? 0, 0, 10, "state.exhaustion");
	out.concentration = st.concentration == null ? null : key(st.concentration, "state.concentration");
	out.inspiration = bool(st.inspiration);
	// Only a character that counts experience points gets the field.
	if (st.xp != null) out.xp = int(st.xp, 0, MAX_XP, "state.xp");
	// What the DM gave or took from an additional ability during play.
	const scoreChange = moreValues(st.scoreChange, -29, 29, "state.scoreChange");
	if (scoreChange) out.scoreChange = scoreChange;
	if (Array.isArray(st.activeEffects)) {
		if (st.activeEffects.length > LIMITS.effects) throw new ValidationError("too many effects", "state.activeEffects");
		out.activeEffects = [...new Set(st.activeEffects.filter(id => typeof id === "string" && NOTE_ID_RE.test(id)))];
	}
	if (isObj(st.companionHp)) {
		const entries = Object.entries(st.companionHp);
		if (entries.length > LIMITS.companions) throw new ValidationError("too many companions", "state.companionHp");
		for (const [k, v] of entries) {
			if (!COMPANION_ID_RE.test(k) || isInherited(k) || !isObj(v)) continue;
			out.companionHp[k] = {current: v.current == null ? null : int(v.current, 0, 9999, `state.companionHp.${k}.current`), temp: int(v.temp ?? 0, 0, 9999, `state.companionHp.${k}.temp`)};
		}
	}
	// The spells that are on the character, such as Bless (shared/engine/spell-effects.js). Only a character with one gets the field.
	const spellEffects = cleanSpellEffects(st.spellEffects, out.concentration);
	if (spellEffects) out.spellEffects = spellEffects;
	out.wildShape = validateWildShape(st.wildShape);
	out.concentrationChecks = validateConcentrationChecks(st.concentrationChecks, out.concentration);
	return out;
}

/** Open concentration saves (shared/engine/concentration.js). Only those of the current spell stay. */
function validateConcentrationChecks (list, spell) {
	if (list == null) return [];
	const path = "state.concentrationChecks";
	if (!Array.isArray(list) || list.length > CHECK_LIMIT) throw new ValidationError("too many open saves", path);
	const snapshot = (v, at) => {
		if (!isObj(v) || !isObj(v.hp)) throw new ValidationError("invalid hit points", at);
		return {hp: {current: v.hp.current == null ? null : int(v.hp.current, -999, 9999, `${at}.current`), temp: int(v.hp.temp, 0, 9999, `${at}.temp`)}, wildShape: validateWildShape(v.wildShape)};
	};
	return list.map((c, i) => {
		const at = `${path}[${i}]`;
		if (!isObj(c) || typeof c.id !== "string" || !COMPANION_ID_RE.test(c.id)) throw new ValidationError("invalid save", at);
		return {id: c.id, spell: key(c.spell, `${at}.spell`), damage: int(c.damage, 1, 9999, `${at}.damage`), before: snapshot(c.before, `${at}.before`), after: snapshot(c.after, `${at}.after`)};
	}).filter(c => spell && c.spell === spell);
}

/** The active Wild Shape form: a monster key, its name and a hit point pool. null when no form is active. */
function validateWildShape (w) {
	if (w == null) return null;
	if (!isObj(w)) throw new ValidationError("invalid form", "state.wildShape");
	const hpMax = int(w.hpMax, 0, 9999, "state.wildShape.hpMax");
	return {
		form: key(str(w.form, LIMITS.key, "state.wildShape.form", {allowNull: false}), "state.wildShape.form"),
		name: str(w.name ?? "", LIMITS.name, "state.wildShape.name", {allowNull: false}),
		hp: Math.min(hpMax, int(w.hp, 0, 9999, "state.wildShape.hp")),
		hpMax,
		pool: bool(w.pool),
	};
}

/** Companions: monsters from the bestiary with their own name and notes. The hit points are play state. */
function validateCompanions (list) {
	if (list == null) return [];
	if (!Array.isArray(list)) throw new ValidationError("must be an array", "companions");
	if (list.length > LIMITS.companions) throw new ValidationError("too many companions", "companions");
	const ids = new Set();
	return list.map((e, i) => {
		if (!isObj(e)) throw new ValidationError("invalid companion", `companions[${i}]`);
		const id = str(e.id, 40, `companions[${i}].id`, {allowNull: false});
		// The id is a key of the play state, so it must not shadow a member of Object.prototype.
		if (!COMPANION_ID_RE.test(id) || id in Object.prototype) throw new ValidationError("invalid id", `companions[${i}].id`);
		if (ids.has(id)) throw new ValidationError("duplicate id", `companions[${i}].id`);
		ids.add(id);
		return {
			id,
			monster: key(str(e.monster, LIMITS.key, `companions[${i}].monster`, {allowNull: false}), `companions[${i}].monster`),
			name: str(e.name ?? "", LIMITS.name, `companions[${i}].name`, {allowNull: false}),
			role: ["familiar", "animal", "summoned", "mount", "other"].includes(e.role) ? e.role : "other",
			hpMax: int(e.hpMax, 0, 9999, `companions[${i}].hpMax`),
			notes: str(e.notes ?? null, LIMITS.companionNotes, `companions[${i}].notes`),
		};
	});
}

/** Summary shown in rosters and party views (computed client-side, stored for listing). */
export function validateSummary (s) {
	if (!isObj(s)) return null;
	const out = {};
	out.level = int(s.level ?? 0, 0, 30, "summary.level");
	out.classes = str(s.classes ?? "", 200, "summary.classes") || "";
	out.species = str(s.species ?? "", 120, "summary.species") || "";
	out.hpMax = int(s.hpMax ?? 0, 0, 9999, "summary.hpMax");
	out.ac = int(s.ac ?? 0, 0, 99, "summary.ac");
	out.passivePerception = int(s.passivePerception ?? 0, 0, 99, "summary.passivePerception");
	out.passiveInsight = int(s.passiveInsight ?? 0, 0, 99, "summary.passiveInsight");
	out.passiveInvestigation = int(s.passiveInvestigation ?? 0, 0, 99, "summary.passiveInvestigation");
	out.initiative = int(s.initiative ?? 0, -20, 40, "summary.initiative");
	if (typeof s.initiativeDice === "string" && PROFICIENCY_ROLL_RE.test(s.initiativeDice)) out.initiativeDice = s.initiativeDice;
	out.speed = int(s.speed ?? 0, 0, 999, "summary.speed");
	out.spellDc = s.spellDc == null ? null : int(s.spellDc, 0, 99, "summary.spellDc");
	// The scores of the additional abilities. The DM sees them in the list of the party.
	const more = moreValues(s.more, -99, 199, "summary.more");
	if (more) out.more = more;
	out.pending = int(s.pending ?? 0, 0, 9999, "summary.pending");
	out.slots = Array.isArray(s.slots) ? s.slots.slice(0, 9).map((n, i) => int(n, 0, 20, `summary.slots[${i}]`)) : [];
	out.pact = isObj(s.pact) ? {level: int(s.pact.level, 0, 9, "summary.pact.level"), count: int(s.pact.count, 0, 20, "summary.pact.count")} : null;
	out.resources = Array.isArray(s.resources) ? s.resources.slice(0, 20).map((r, i) => ({name: str(r?.name ?? "", 80, `summary.resources[${i}].name`) || "", max: int(r?.max ?? 0, 0, 999, `summary.resources[${i}].max`), used: int(r?.used ?? 0, 0, 999, `summary.resources[${i}].used`)})) : [];
	return out;
}
