// Foundry VTT import: builds a character document from the JSON of a dnd5e actor.
// The file is untrusted: actor-file.js reads each field. See docs/FOUNDRY.md.

import {at, htmlToText, int, isObj, own, readItems, text} from "./actor-file.js";
import {FOUNDRY_FLAG, FOUNDRY_FORMAT, FOUNDRY_LIMITS, isFoundryActor} from "./format.js";
import {applyAnswers, fillFromFacts, readFacts} from "./import-answers.js";
import {readInventory} from "./import-inventory.js";
import {readState} from "./import-state.js";
import {newCharacter, validateCharacter, validateState, ValidationError} from "../character.js";
import {classKey} from "../engine/data-index.js";
import {pick} from "../engine/decisions.js";
import {evaluate} from "../engine/evaluate.js";
import {MORE_ABILITIES} from "../engine/more-abilities.js";
import {fitsRuleset} from "../engine/rules-version.js";
import {makeSourceFilter} from "../engine/sources.js";
import {ABILITIES, lc} from "../util.js";

export class FoundryImportError extends Error {
	constructor (code, message) {
		super(message || code);
		this.code = code;
	}
}

/** The text of a JSON file as an object. Refuses a big file and bad JSON. */
export function parseFoundryText (src) {
	if (typeof src !== "string" || src.length > FOUNDRY_LIMITS.fileBytes) throw new FoundryImportError("tooLarge", "File too large");
	try {
		return JSON.parse(src);
	} catch {
		throw new FoundryImportError("notJson", "The file is not valid JSON");
	}
}

const MAX_UNMATCHED = 200;

/** What the player reads after the import: the names that the data does not have, and the codes of the notes. */
class ImportReport {
	unmatched = [];
	#notes = new Set();

	miss (kind, name) {
		if (this.unmatched.length < MAX_UNMATCHED) this.unmatched.push({kind, name: text(name, 80)});
	}

	note (code) {
		this.#notes.add(code);
	}

	get notes () {
		return [...this.#notes];
	}
}

// --- Names of the data ------------------------------------------------------------------------------------

const NAME_INDEX = new WeakMap();
/** lower case name -> entities, cached per index map. */
function nameIndex (map) {
	if (!NAME_INDEX.has(map)) {
		const index = new Map();
		for (const ent of map.values()) {
			const name = lc(ent.name);
			if (!index.has(name)) index.set(name, []);
			index.get(name).push(ent);
		}
		NAME_INDEX.set(map, index);
	}
	return NAME_INDEX.get(map);
}

/**
 * Returns `find(map, item)`: the best entity of a map for the name of an item, or null. The book of the item, the rules
 * version and the source policy decide among equal names.
 */
function entityFinder (ruleset, sourcePolicy) {
	const isAllowed = makeSourceFilter(sourcePolicy);
	const scoreOf = (ent, book) => {
		const isOfBook = book && lc(ent.source) === book;
		return (isOfBook ? 4 : 0) + (fitsRuleset(ent, ruleset) ? 2 : 0) + (ent._versionOf ? 0 : 1);
	};
	return (map, {name, book}) => {
		let [best, bestScore] = [null, -1];
		for (const ent of nameIndex(map).get(lc(name)) || []) {
			const score = isAllowed(ent.source) ? scoreOf(ent, book) : -1;
			if (score > bestScore) [best, bestScore] = [ent, score];
		}
		return best;
	};
}

// --- The flag of this app -----------------------------------------------------------------------------------

const HINT_FIELDS = [
	"ruleset", "abilities", "levels", "subclasses", "choices", "pools", "copiedSpells", "customModifiers", "customDefenses", "effects",
	"customResources",
];

/** The flag of this app, checked by the same rules as a stored character. Null when it is missing or bad. */
function readHint (flag, name, report) {
	if (!isObj(flag) || flag.format !== FOUNDRY_FORMAT) return null;
	try {
		return validateCharacter({
			...newCharacter({name}),
			...Object.fromEntries(HINT_FIELDS.map(field => [field, flag[field]])),
			species: {key: flag.species},
			background: {key: flag.background, customName: flag.backgroundCustomName},
			state: {scoreChange: flag.scoreChange, modes: flag.modes, activeEffects: flag.activeEffects},
		});
	} catch (e) {
		if (!(e instanceof ValidationError)) throw e;
		report.note("flagIgnored");
		return null;
	}
}

// --- Parts of the character: with the flag from it, else from the values of the actor -------------------------

/** The most common rules version of the species, the background and the classes. */
function votedRuleset (items) {
	const votes = items.filter(it => ["class", "race", "background"].includes(it.type)).map(it => it.rules);
	const votesFor = ruleset => votes.filter(v => v === ruleset).length;
	return votesFor("2014") > votesFor("2024") ? "2014" : "2024";
}

/** Foundry keeps the final scores, so these base scores are too high. The report says it (`scoresFinal`). */
function readAbilities (system) {
	const score = (ability, dflt) => int(at(system, "abilities", ability, "value"), 1, 30, dflt);
	const base = Object.fromEntries(ABILITIES.map(ability => [ability, score(ability, 10)]));
	// Only a Foundry world with these optional abilities has them.
	const more = MORE_ABILITIES.map(ability => [ability, score(ability, null)]).filter(([, v]) => v !== null);
	return {method: "manual", base, ...(more.length ? {more: Object.fromEntries(more)} : {})};
}

function levelsOfHint (hint, idx, report) {
	return hint.levels.filter(({class: key}) => {
		const isKnown = Boolean(key) && idx.classes.has(key);
		if (!isKnown) report.miss("class", key || "?");
		return isKnown;
	});
}

/** The levels of the class items. The class of the first level comes first. */
function readLevels (system, items, {idx, find, report}) {
	const original = text(at(system, "details", "originalClass"), 40);
	const isOriginal = it => Boolean(it.id) && it.id === original;
	const classItems = items.filter(it => it.type === "class");
	const levels = [];
	for (const it of [...classItems.filter(isOriginal), ...classItems.filter(it => !isOriginal(it))]) {
		const cls = find(idx.classes, it);
		if (!cls) {
			report.miss("class", it.name);
			continue;
		}
		const count = int(own(it.system, "levels"), 1, 20, 1);
		for (let i = 0; i < count && levels.length < 20; ++i) levels.push({class: classKey(cls), hp: null});
	}
	return levels;
}

/** The key of the species or the background: the one of the flag, or the one that the item names. Null without one. */
function originKey (what, {map, key, item, find, report}) {
	if (key || item) {
		const ent = key ? null : find(map, item);
		const found = key || (ent && lc(`${ent.name}|${ent.source}`));
		if (found && map.has(found)) return found;
		report.miss(what, found || item.name);
	}
	return null;
}

/** Report the feats and the subclasses that the data does not have. Returns the items of the spells that it has. */
function checkNames (items, {idx, find, report}) {
	const subclassNames = new Set([...idx.subclasses.values()].flatMap(sc => [lc(sc.name), lc(sc.shortName)]));
	const spells = [];
	for (const it of items) {
		if (it.type === "spell") {
			if (find(idx.spells, it)) spells.push(it);
			else report.miss("spell", it.name);
		} else if (it.type === "feat") {
			// A "feat" item is also a feature of a class, a species or a background. These come with their origin.
			const subtype = at(it.system, "type", "value");
			const isFeat = typeof subtype !== "string" || !subtype || subtype === "feat";
			if (isFeat && !find(idx.feats, it)) report.miss("feat", it.name);
		} else if (it.type === "subclass" && !subclassNames.has(lc(it.name))) report.miss("subclass", it.name);
	}
	return spells;
}

function readCurrency (system) {
	return Object.fromEntries(["cp", "sp", "ep", "gp", "pp"].map(coin => [coin, int(at(system, "currency", coin), 0, 1e9, 0)]));
}

/** Field of the character -> field of the actor, for the short texts. */
const SHORT_DETAILS = Object.entries({
	alignment: "alignment", age: "age", height: "height", weight: "weight", eyes: "eyes", skin: "skin", hair: "hair", faith: "faith",
	personality: "trait", ideals: "ideal", bonds: "bond", flaws: "flaw",
});
/** Foundry has no place for these. */
const FLAG_DETAILS = ["allies", "notes", "player"];

/** `flag` is the flag of this app as it is in the file, and `hint` is the checked character of it, or null. */
function readDetails (system, hint, flag) {
	const fields = at(system, "details");
	const details = {
		...Object.fromEntries(SHORT_DETAILS.map(([field, name]) => [field, text(own(fields, name), 500).trim()])),
		appearance: htmlToText(own(fields, "appearance")),
		backstory: htmlToText(at(fields, "biography", "value")),
	};
	// The flag keeps these texts as the app wrote them, with all line breaks.
	if (hint) for (const field of FLAG_DETAILS) details[field] = text(at(flag, "details", field), 20000);
	return Object.fromEntries(Object.entries(details).filter(([, v]) => v));
}

/** The parts of the flag that need no other part of the character. */
function ownRulesOf (hint) {
	const {customModifiers, customResources, customDefenses, effects, copiedSpells} = hint;
	return {
		customModifiers, customResources,
		...(customDefenses ? {customDefenses} : {}),
		...(effects ? {effects} : {}),
		...(copiedSpells ? {copiedSpells} : {}),
	};
}

// --- Main -----------------------------------------------------------------------------------------------------

/**
 * Build a character from a Foundry dnd5e actor.
 * @param {unknown} raw  The parsed JSON. It is untrusted.
 * @param {object} idx  The data index. Names are matched against it.
 * @param {{sourcePolicy?: object}} [opts]
 * @returns {{char: object, result: object, report: {
 *   ruleset: string, flag: boolean, unmatched: {kind: string, name: string}[], notes: string[], pending: number}}}
 * @throws {FoundryImportError} when the file is no character actor or is too big.
 */
export function importFoundryActor (raw, idx, opts = {}) {
	if (!isFoundryActor(raw) || raw.type !== "character") throw new FoundryImportError("notActor", "The file is not a Foundry character actor");
	if (raw.items.length > FOUNDRY_LIMITS.items) throw new FoundryImportError("tooManyItems", `The actor has more than ${FOUNDRY_LIMITS.items} items`);
	const {system} = raw;
	const report = new ImportReport();
	const name = text(own(raw, "name"), 80).trim() || "Imported character";
	const items = readItems(raw.items);
	const flag = at(raw, "flags", FOUNDRY_FLAG);
	const hint = readHint(flag, name, report);

	const ruleset = hint ? hint.ruleset : votedRuleset(items);
	const sourcePolicy = opts.sourcePolicy || {mode: "all", list: []};
	const find = entityFinder(ruleset, sourcePolicy);
	const ctx = {idx, find, report};

	let char = newCharacter({name, ruleset, sourcePolicy});
	char.abilities = hint ? hint.abilities : readAbilities(system);
	if (!hint) report.note("scoresFinal");
	char.levels = hint ? levelsOfHint(hint, idx, report) : readLevels(system, items, ctx);

	// Species and background go in through pick, so that the Decisions that follow open.
	for (const [what, map, type] of [["species", idx.races, "race"], ["background", idx.backgrounds, "background"]]) {
		const key = originKey(what, {map, key: hint?.[what].key, item: items.find(it => it.type === type), find, report});
		if (key) char = pick(char, idx, what, key, {sourcePolicy}).char;
	}
	if (hint?.background.customName) char.background.customName = hint.background.customName;

	// Answers. With the flag of this app they come from it. Without it, names that the actor lists answer the Decisions.
	const spells = checkNames(items, ctx);
	if (hint) {
		const subclasses = Object.entries(hint.subclasses).map(([key, value]) => [`subclass:${key}`, value]);
		const applied = applyAnswers(char, idx, [...subclasses, ...Object.entries(hint.choices), ...Object.entries(hint.pools)]);
		char = applied.char;
		if (applied.skipped) report.note("answersSkipped");
	} else char = fillFromFacts(char, idx, readFacts(system, items, spells));

	const {inventory, sources} = readInventory(items, ctx);
	char = {...char, inventory, currency: readCurrency(system), details: readDetails(system, hint, flag), ...(hint ? ownRulesOf(hint) : {})};
	char.state = validateState(readState(system, char, {idx, items, sources, find, hint}));
	try {
		char = validateCharacter(char);
	} catch (e) {
		if (e instanceof ValidationError) throw new FoundryImportError("invalid", `The actor gives an invalid character: ${e.message}`);
		throw e;
	}
	const result = evaluate(char, idx);
	return {char, result, report: {ruleset, flag: Boolean(hint), unmatched: report.unmatched, notes: report.notes, pending: result.pending}};
}
