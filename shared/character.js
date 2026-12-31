// Character document model: creation, schema validation (shape + size limits) and migrations.
// Used by the client (before saving) and the server (on every write) - the server never trusts input.
// The other files take everything for a document from here, also what character-state.js and validation.js have.

import {cleanAvatar, PICTURES} from "./avatar.js";
import {CRITICAL_RULES} from "./dice.js";
import {newState, pruneState, validateState} from "./character-state.js";
import {cleanCrest} from "./crest.js";
import {ACTION_TYPES} from "./engine/actions.js";
import {EFFECT_TIMES} from "./engine/duration-of.js";
import {repairContainers} from "./engine/bags.js";
import {FAVORITE_RE} from "./engine/favorites.js";
import {parseItemRules} from "./engine/item-rules.js";
import {isDefense} from "./engine/own-defenses.js";
import {PROFICIENCY_ROLL_RE} from "./engine/proficiency.js";
import {EFFECT_DICE_RE, isRollTarget} from "./engine/roll-mods.js";
import {isLine, isText} from "./text-rules.js";
import {
	ID_RE, LIMITS, ValidationError, checkedList, int, isInherited, isObj, key, moreValues, requiredStr, str, weightOf,
} from "./validation.js";

export {LIMITS, ValidationError} from "./validation.js";
export {newState, pruneState, validateState} from "./character-state.js";

export const SCHEMA_VERSION = 1;

const ABILS = ["str", "dex", "con", "int", "wis", "cha"];
const COINS = ["cp", "sp", "ep", "gp", "pp"];
const MAX_COINS = 1e9;
const DETAIL_FIELDS = [
	"alignment", "age", "height", "weight", "eyes", "skin", "hair", "faith", "appearance", "personality", "ideals", "bonds", "flaws",
	"backstory", "allies", "notes", "player",
];
const LONG_DETAILS = new Set(["backstory", "notes", "appearance", "allies"]);
const MOD_TARGETS_RE = /^(ac|hp|initiative|speed|attack|damage|spellDc|spellAttack|check|save|passive\.perception|save\.(str|dex|con|int|wis|cha|hon|san)|skill\.[a-z ]{3,20}|ability\.(str|dex|con|int|wis|cha|hon|san))$/;
const PORTRAIT_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/;

/** What the lists need to show the picture of a character. The uploaded picture itself has its own address. */
export const lookOf = data => ({
	portrait: Boolean(data.portrait),
	picture: data.picture || null,
	avatar: data.avatar || null,
	crest: data.crest || null,
});

/** The live event "character" for a party: what its pages show of a stored character. */
export const characterEvent = doc => ({
	id: doc.id,
	name: doc.data.name,
	summary: doc.summary,
	state: doc.data.state,
	look: lookOf(doc.data),
	level: doc.data.levels.length,
	version: doc.version,
});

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

export function migrate (doc) {
	const d = {...doc};
	if (!d.schema) d.schema = 1;
	// Future migrations: if (d.schema < 2) { ...; d.schema = 2; }
	return d;
}

/** A field that only a character with a value has: {} without one. */
const optional = (field, value) => (value == null ? {} : {[field]: value});

// --- Notes ----------------------------------------------------------------------------------------------------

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

function validateJournal (journal) {
	const seen = new Set();
	let total = 0;
	return checkedList(journal, {path: "journal", max: LIMITS.journalEntries, tooMany: "too many entries"}, (e, path) => {
		if (!isObj(e)) throw new ValidationError("invalid entry", path);
		if (typeof e.id !== "string" || !ID_RE.test(e.id)) throw new ValidationError("invalid id", `${path}.id`);
		if (seen.has(e.id)) throw new ValidationError("duplicate id", `${path}.id`);
		seen.add(e.id);
		const fields = validateNoteEntry(e, path);
		total += fields.text.length;
		if (total > LIMITS.journalTotal) throw new ValidationError(`journal longer than ${LIMITS.journalTotal} characters`, "journal");
		return {id: e.id, ...fields};
	});
}

// --- The build: levels and answers ------------------------------------------------------------------------------

/** Validate a JSON value used as a choice value: limited depth/size, primitives, arrays and plain objects only. */
function choiceValue (v, path, depth = 0) {
	if (depth > 4) throw new ValidationError("too deep", path);
	if (v == null || typeof v === "number" || typeof v === "boolean") return v;
	if (typeof v === "string") return str(v, LIMITS.key, path);
	if (Array.isArray(v)) {
		if (v.length > 50) throw new ValidationError("too many values", path);
		return v.map((x, i) => choiceValue(x, `${path}[${i}]`, depth + 1));
	}
	if (!isObj(v)) throw new ValidationError("invalid value", path);
	const entries = Object.entries(v);
	if (entries.length > 20) throw new ValidationError("too many keys", path);
	return Object.fromEntries(entries.map(([k, x]) => {
		if (k.length > 60 || isInherited(k)) throw new ValidationError("invalid key", path);
		return [k, choiceValue(x, `${path}.${k}`, depth + 1)];
	}));
}

/** An object after `check(key, value)`, which gives the clean pair. What is no object has no entries. */
function checkedMap (map, {path, max, tooMany}, check) {
	const entries = isObj(map) ? Object.entries(map) : [];
	if (entries.length > max) throw new ValidationError(tooMany, path);
	return Object.fromEntries(entries.map(([k, v]) => check(k, v)));
}

/** The build of a character or of its plan: class levels, subclasses and the answers. `at` names the part for the errors. */
function validateBuild (c, at = "") {
	const [levels, subclasses, choices, pools] = ["levels", "subclasses", "choices", "pools"].map(field => `${at}${field}`);
	const assertId = (id, message, path) => {
		if (id.length > 200 || isInherited(id)) throw new ValidationError(message, path);
	};
	return {
		levels: checkedList(c.levels, {path: levels, max: LIMITS.levels, tooMany: "too many levels"}, (l, path) => {
			if (!isObj(l)) throw new ValidationError("invalid level", path);
			return {class: key(l.class, `${path}.class`), hp: l.hp == null ? null : int(l.hp, 1, 20, `${path}.hp`)};
		}),
		subclasses: checkedMap(c.subclasses, {path: subclasses, max: 20, tooMany: "too many subclasses"}, (k, v) => {
			const cls = key(k, subclasses);
			if (isInherited(cls)) throw new ValidationError("invalid key", subclasses);
			return [cls, key(v, `${subclasses}.${k}`)];
		}),
		choices: checkedMap(c.choices, {path: choices, max: LIMITS.choices, tooMany: "too many choices"}, (id, v) => {
			assertId(id, "invalid choice id", choices);
			return [id, choiceValue(v, `${choices}.${id}`)];
		}),
		pools: checkedMap(c.pools, {path: pools, max: LIMITS.pools, tooMany: "too many pools"}, (id, v) => {
			assertId(id, "invalid pool id", pools);
			if (!Array.isArray(v) || v.length > LIMITS.poolItems) throw new ValidationError("invalid pool", `${pools}.${id}`);
			return [id, v.map((x, i) => key(x, `${pools}.${id}[${i}]`))];
		}),
	};
}

/** What the player plans for the levels to come (shared/engine/plan.js), or null for a plan without anything. */
function validatePlan (plan) {
	if (plan == null) return null;
	if (!isObj(plan)) throw new ValidationError("must be an object", "plan");
	const build = validateBuild(plan, "plan.");
	return Object.values(build).some(part => Object.keys(part).length) ? build : null;
}

/** The spells that were copied into a spellbook, for each class, or null without such spells. */
function validateCopiedSpells (copied) {
	if (copied == null) return null;
	if (!isObj(copied)) throw new ValidationError("must be an object", "copiedSpells");
	const entries = Object.entries(copied);
	if (entries.length > 20) throw new ValidationError("too many spellbooks", "copiedSpells");
	const books = entries.flatMap(([cls, spells]) => {
		if (cls === "__proto__") throw new ValidationError("invalid class", "copiedSpells");
		if (!Array.isArray(spells) || spells.length > LIMITS.poolItems) throw new ValidationError("invalid spell list", `copiedSpells.${cls}`);
		const known = [...new Set(spells.map((x, i) => key(x, `copiedSpells.${cls}[${i}]`)).filter(Boolean))];
		return known.length ? [[key(cls, "copiedSpells"), known]] : [];
	});
	// fromEntries also takes a name of Object.prototype, which the frozen prototype refuses on assignment.
	return books.length ? Object.fromEntries(books) : null;
}

// --- Scores and origin --------------------------------------------------------------------------------------------

function validateSourcePolicy (policy) {
	const {mode, list} = isObj(policy) ? policy : {mode: "all", list: []};
	if (!["all", "whitelist", "blacklist"].includes(mode)) throw new ValidationError("invalid mode", "sourcePolicy.mode");
	if (!Array.isArray(list) || list.length > 300) throw new ValidationError("invalid list", "sourcePolicy.list");
	return {mode, list: list.map((s, i) => requiredStr(s, 80, `sourcePolicy.list[${i}]`))};
}

function validateAbilities (abilities) {
	const ab = isObj(abilities) ? abilities : {};
	// Custom formulas (e.g. 1d20 or 2d6+6) can give values outside 3-18.
	const score = (v, path) => int(v, 1, 30, path, 10);
	const isFormula = typeof ab.rollFormula === "string" && /^[0-9dklh+\- ]{1,30}$/i.test(ab.rollFormula);
	return {
		method: ["standard", "pointbuy", "manual", "roll"].includes(ab.method) ? ab.method : "manual",
		base: Object.fromEntries(ABILS.map(a => [a, score(ab.base?.[a], `abilities.base.${a}`)])),
		...(Array.isArray(ab.rolled) ? {rolled: ab.rolled.slice(0, 6).map((v, i) => score(v, `abilities.rolled[${i}]`))} : {}),
		...optional("more", moreValues(ab.more, 1, 30, "abilities.more")),
		...optional("moreRolled", moreValues(ab.moreRolled, 1, 30, "abilities.moreRolled")),
		...(isFormula ? {rollFormula: ab.rollFormula.trim()} : {}),
	};
}

function validateBackground (background) {
	const name = background?.customName;
	return {
		key: key(background?.key, "background.key"),
		...(name == null || name === "" ? {} : {customName: str(name, 80, "background.customName")}),
	};
}

// --- Inventory ------------------------------------------------------------------------------------------------------

function validateCustomItem (custom, path) {
	if (!isObj(custom)) throw new ValidationError("invalid custom item", path);
	return {
		name: str(custom.name ?? "Item", LIMITS.name, `${path}.name`),
		description: str(custom.description, LIMITS.shortText * 4, `${path}.description`),
		weight: custom.weight == null ? 0 : weightOf(Number(custom.weight) || 0, `${path}.weight`),
		...optional("rules", parseItemRules(custom.rules, message => {
			throw new ValidationError(message, `${path}.rules`);
		})),
	};
}

/** What an entry is: an own item, a magic variant of a base item, or an item of the data. */
function validateItemKeys (e, path) {
	if (e.custom) return {custom: validateCustomItem(e.custom, `${path}.custom`)};
	const keys = e.variant ? {variant: key(e.variant, `${path}.variant`), base: key(e.base, `${path}.base`)} : {ref: key(e.ref, `${path}.ref`)};
	// An own name and an own weight of an item of the data. An own item has them in `custom`.
	const name = str(e.name, LIMITS.name, `${path}.name`)?.trim();
	const weight = e.weight == null ? null : weightOf(e.weight, `${path}.weight`);
	// The spell of a spell scroll. Only an item of the item list is a scroll.
	const spell = keys.ref && e.spell !== "" ? key(e.spell, `${path}.spell`) : null;
	return {...keys, ...(name ? {name} : {}), ...optional("weight", weight), ...optional("spell", spell)};
}

function validateItem (e, path) {
	if (!isObj(e)) throw new ValidationError("invalid item", path);
	const isId = v => typeof v === "string" && v.length > 0 && v.length <= 40;
	return {
		id: requiredStr(e.id, 40, `${path}.id`),
		qty: int(e.qty, 0, 99999, `${path}.qty`, 1),
		equipped: e.equipped === true,
		attuned: e.attuned === true,
		notes: str(e.notes, LIMITS.shortText, `${path}.notes`),
		...validateItemKeys(e, path),
		// Bags. Only entries that use them get these fields. A bad reference is dropped, not refused.
		...(e.bag === true ? {bag: true} : {}),
		// The ammunition of a weapon: the id of an entry, or "off".
		...(typeof e.ammo === "string" && ID_RE.test(e.ammo) ? {ammo: e.ammo} : {}),
		...(isId(e.container) ? {container: e.container} : {}),
	};
}

function validateCurrency (currency) {
	const coins = isObj(currency) ? currency : {};
	return Object.fromEntries(COINS.map(coin => [coin, int(coins[coin], 0, MAX_COINS, `currency.${coin}`)]));
}

/** What the starting equipment added, so that the builder can replace it instead of adding it twice. */
function validateStartingGear (gear) {
	if (gear == null) return null;
	if (!isObj(gear) || !Array.isArray(gear.ids) || gear.ids.length > LIMITS.inventory) {
		throw new ValidationError("invalid starting equipment record", "startingGear");
	}
	return {ids: gear.ids.map((id, i) => requiredStr(id, 40, `startingGear.ids[${i}]`)), cp: int(gear.cp, 0, MAX_COINS, "startingGear.cp")};
}

// --- What the player added by hand ----------------------------------------------------------------------------------

/** The target of a change of a number, such as "ac" or "skill.stealth". */
const isTarget = target => typeof target === "string" && MOD_TARGETS_RE.test(target);

function validateModifier (m, path) {
	if (!isObj(m) || !isTarget(m.target)) throw new ValidationError("invalid modifier", path);
	return {
		id: requiredStr(m.id, 40, `${path}.id`),
		target: m.target,
		value: int(m.value, -99, 99, `${path}.value`),
		note: str(m.note, LIMITS.shortText, `${path}.note`),
	};
}

/** A resistance or an immunity that the player added: its kind, a damage type or a condition, and a note. */
function validateDefense (e, path) {
	if (!isObj(e)) throw new ValidationError("invalid resistance or immunity", path);
	if (typeof e.id !== "string" || !ID_RE.test(e.id)) throw new ValidationError("invalid id", `${path}.id`);
	if (!isDefense(e.kind, e.value)) throw new ValidationError("unknown damage type or condition", path);
	return {id: e.id, kind: e.kind, value: e.value, note: str(e.note, LIMITS.shortText, `${path}.note`)};
}

/** One change of an effect: dice, advantage or disadvantage, or a number. */
function validateChange (c, path) {
	if (!isObj(c) || !isTarget(c.target)) throw new ValidationError("invalid target", path);
	const {target, dice, mode, value} = c;
	if (dice != null) {
		if (typeof dice !== "string" || !EFFECT_DICE_RE.test(dice) || !isRollTarget(target)) throw new ValidationError("invalid dice", path);
		return {target, dice};
	}
	if (mode != null) {
		const isMode = ["advantage", "disadvantage"].includes(mode);
		if (!isMode || !isRollTarget(target) || target === "damage") throw new ValidationError("invalid roll mode", path);
		return {target, mode};
	}
	return {target, value: int(value, -99, 99, `${path}.value`)};
}

/** An effect that the player switches on and off: a name, when it ends, and what it changes. */
function validateEffect (e, path) {
	if (!isObj(e)) throw new ValidationError("invalid effect", path);
	if (typeof e.id !== "string" || !ID_RE.test(e.id)) throw new ValidationError("invalid id", `${path}.id`);
	const name = requiredStr(e.name, LIMITS.name, `${path}.name`);
	if (!Array.isArray(e.changes) || !e.changes.length || e.changes.length > LIMITS.effectChanges) {
		throw new ValidationError(`needs 1 to ${LIMITS.effectChanges} changes`, `${path}.changes`);
	}
	const changes = e.changes.map((c, i) => validateChange(c, `${path}.changes[${i}]`));
	return {id: e.id, name, until: ["short", "long", ...EFFECT_TIMES.keys()].includes(e.until) ? e.until : null, changes};
}

/** A list whose entries have an id each, or null for an empty one: only a character with entries gets the field. */
function validateOwnList (list, limits, check) {
	const entries = checkedList(list, limits, check);
	if (new Set(entries.map(e => e.id)).size !== entries.length) throw new ValidationError("duplicate id", limits.path);
	return entries.length ? entries : null;
}

function validateFavorites (favorites) {
	if (!Array.isArray(favorites)) return null;
	if (favorites.length > LIMITS.favorites) throw new ValidationError("too many favorites", "favorites");
	const known = [...new Set(favorites.filter(f => typeof f === "string" && FAVORITE_RE.test(f)))];
	return known.length ? known : null;
}

function validateResource (r, path) {
	if (!isObj(r)) throw new ValidationError("invalid resource", path);
	return {
		id: requiredStr(r.id, 40, `${path}.id`),
		name: requiredStr(r.name, LIMITS.name, `${path}.name`),
		max: int(r.max, 1, 999, `${path}.max`, 1),
		recharge: ["short", "long", "short1", "none"].includes(r.recharge) ? r.recharge : "long",
	};
}

/**
 * Companions: monsters from the bestiary with their own name and notes. The hit points are play state. Without an own
 * `hpMax`, the maximum comes from the stat block. `spellLevel` and `kind` are choices for the formulas of the stat block.
 */
function validateCompanions (companions) {
	const ids = new Set();
	return checkedList(companions, {path: "companions", max: LIMITS.companions, tooMany: "too many companions"}, (e, path) => {
		if (!isObj(e)) throw new ValidationError("invalid companion", path);
		const id = requiredStr(e.id, 40, `${path}.id`);
		// The id is a key of the play state, so it must not shadow a member of Object.prototype.
		if (!ID_RE.test(id) || id in Object.prototype) throw new ValidationError("invalid id", `${path}.id`);
		if (ids.has(id)) throw new ValidationError("duplicate id", `${path}.id`);
		ids.add(id);
		return {
			id,
			monster: key(requiredStr(e.monster, LIMITS.key, `${path}.monster`), `${path}.monster`),
			name: str(e.name ?? "", LIMITS.name, `${path}.name`),
			role: ["familiar", "animal", "summoned", "mount", "other"].includes(e.role) ? e.role : "other",
			hpMax: e.hpMax === null ? null : int(e.hpMax, 0, 9999, `${path}.hpMax`),
			...(e.spellLevel == null ? {} : {spellLevel: int(e.spellLevel, 1, 9, `${path}.spellLevel`)}),
			...(e.kind == null ? {} : {kind: str(e.kind, LIMITS.name, `${path}.kind`)}),
			notes: str(e.notes, LIMITS.companionNotes, `${path}.notes`),
		};
	});
}

/** The weapon of each row that attacks: {row: attack}. A pick for a row that is gone does no harm. */
function validateRowWeapons (weapons) {
	const given = isObj(weapons) ? Object.entries(weapons) : [];
	if (given.length > LIMITS.actionWeapons) throw new ValidationError("too many entries", "actionList.weapons");
	const isPick = ([row, attack]) => typeof attack === "string" && attack && [row, attack].every(id => id.length <= LIMITS.actionId);
	return Object.fromEntries(given.filter(isPick));
}

/** The rows of the action list that the player hid, showed or added by hand, and the weapons of rows, or null without any. */
function validateActionList (actionList) {
	if (actionList == null) return null;
	if (!isObj(actionList)) throw new ValidationError("must be an object", "actionList");
	const list = (field, max, check) => checkedList(actionList[field], {path: `actionList.${field}`, max, tooMany: "too many entries"}, check);
	const ids = field => [...new Set(list(field, LIMITS.actionHidden, (id, path) => requiredStr(id, LIMITS.actionId, path)))];
	const [hidden, shown] = [ids("hidden"), ids("shown")];
	const added = list("added", LIMITS.actionAdded, (x, path) => {
		if (!isObj(x) || !ACTION_TYPES.includes(x.type)) throw new ValidationError("invalid action", path);
		return {feature: requiredStr(x.feature, LIMITS.actionId, `${path}.feature`), type: x.type};
	});
	const weapons = validateRowWeapons(actionList.weapons);
	const picks = Object.keys(weapons).length > 0;
	if (!hidden.length && !added.length && !shown.length && !picks) return null;
	return {hidden, added, ...(shown.length ? {shown} : {}), ...(picks ? {weapons} : {})};
}

function validateDetails (details) {
	const given = isObj(details) ? DETAIL_FIELDS.filter(field => details[field] != null) : [];
	const maxOf = field => (LONG_DETAILS.has(field) ? LIMITS.text : LIMITS.shortText);
	return Object.fromEntries(given.map(field => [field, str(details[field], maxOf(field), `details.${field}`)]));
}

function validatePortrait (portrait) {
	if (portrait == null) return null;
	if (typeof portrait !== "string" || portrait.length > LIMITS.portraitBytes * 1.4 || !PORTRAIT_RE.test(portrait)) {
		throw new ValidationError("invalid portrait (png/jpeg/webp data URL, max 350 KB)", "portrait");
	}
	return portrait;
}

// --- The document -----------------------------------------------------------------------------------------------------

const MODIFIERS = {path: "customModifiers", max: LIMITS.customModifiers, tooMany: "too many modifiers"};
const DEFENSES = {path: "customDefenses", max: LIMITS.customDefenses, tooMany: "too many resistances and immunities"};
const EFFECTS = {path: "effects", max: LIMITS.effects, tooMany: "too many effects"};
const RESOURCES = {path: "customResources", max: LIMITS.customResources, tooMany: "too many resources"};
const INVENTORY = {path: "inventory", max: LIMITS.inventory, tooMany: "too many items"};

/**
 * Validate and normalise a character document. Unknown properties are dropped.
 * Returns a clean copy; throws ValidationError on invalid input. A document with two errors gives the one that comes
 * first here.
 */
export function validateCharacter (input) {
	if (!isObj(input)) throw new ValidationError("character must be an object");
	const c = migrate(input);
	const out = {
		schema: SCHEMA_VERSION,
		name: str(c.name ?? "", LIMITS.name, "name"),
		ruleset: c.ruleset === "2014" ? "2014" : "2024",
		sourcePolicy: validateSourcePolicy(c.sourcePolicy),
		abilities: validateAbilities(c.abilities),
		species: {key: key(c.species?.key, "species.key")},
		background: validateBackground(c.background),
		...validateBuild(c),
		...optional("plan", validatePlan(c.plan)),
		...optional("copiedSpells", validateCopiedSpells(c.copiedSpells)),
		inventory: repairContainers(checkedList(c.inventory, INVENTORY, validateItem)),
		currency: validateCurrency(c.currency),
		...optional("startingGear", validateStartingGear(c.startingGear)),
		customModifiers: checkedList(c.customModifiers, MODIFIERS, validateModifier),
		...optional("customDefenses", validateOwnList(c.customDefenses, DEFENSES, validateDefense)),
		...optional("favorites", validateFavorites(c.favorites)),
		...optional("effects", validateOwnList(c.effects, EFFECTS, validateEffect)),
		customResources: checkedList(c.customResources, RESOURCES, validateResource),
		companions: validateCompanions(c.companions),
		...optional("actionList", validateActionList(c.actionList)),
		// The rule for the damage of a critical hit. It counts while the character is in no party. Another value is left out.
		...optional("criticalRule", CRITICAL_RULES.includes(c.criticalRule) ? c.criticalRule : null),
		details: validateDetails(c.details),
		journal: validateJournal(c.journal),
		portrait: validatePortrait(c.portrait),
		// The parts of the crest and of the drawn character that the player chose. A part that this version does not know is left out.
		crest: cleanCrest(c.crest),
		avatar: cleanAvatar(c.avatar),
		// Which of the three pictures shows.
		picture: PICTURES.includes(c.picture) ? c.picture : null,
	};
	out.state = validateState(pruneState(c.state, out));
	if (JSON.stringify(out).length > LIMITS.documentBytes) throw new ValidationError("character too large", "document");
	return out;
}

/** Summary shown in rosters and party views (computed client-side, stored for listing). */
export function validateSummary (s) {
	if (!isObj(s)) return null;
	const number = (field, min, max) => int(s[field], min, max, `summary.${field}`);
	const pact = p => ({level: int(p.level, 0, 9, "summary.pact.level"), count: int(p.count, 0, 20, "summary.pact.count")});
	const resource = (r, path) => ({
		name: str(r?.name ?? "", 80, `${path}.name`),
		max: int(r?.max, 0, 999, `${path}.max`),
		used: int(r?.used, 0, 999, `${path}.used`),
	});
	const isDice = typeof s.initiativeDice === "string" && PROFICIENCY_ROLL_RE.test(s.initiativeDice);
	return {
		level: number("level", 0, 30),
		classes: str(s.classes ?? "", 200, "summary.classes"),
		species: str(s.species ?? "", 120, "summary.species"),
		hpMax: number("hpMax", 0, 9999),
		ac: number("ac", 0, 99),
		passivePerception: number("passivePerception", 0, 99),
		passiveInsight: number("passiveInsight", 0, 99),
		passiveInvestigation: number("passiveInvestigation", 0, 99),
		initiative: number("initiative", -20, 40),
		...(isDice ? {initiativeDice: s.initiativeDice} : {}),
		speed: number("speed", 0, 999),
		spellDc: s.spellDc == null ? null : number("spellDc", 0, 99),
		// The scores of the additional abilities. The DM sees them in the list of the party.
		...optional("more", moreValues(s.more, -99, 199, "summary.more")),
		pending: number("pending", 0, 9999),
		slots: Array.isArray(s.slots) ? s.slots.slice(0, 9).map((n, i) => int(n, 0, 20, `summary.slots[${i}]`)) : [],
		pact: isObj(s.pact) ? pact(s.pact) : null,
		resources: Array.isArray(s.resources) ? s.resources.slice(0, 20).map((r, i) => resource(r, `summary.resources[${i}]`)) : [],
	};
}
