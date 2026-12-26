// Compact stat blocks of monsters for companions and Wild Shape forms.
// The data layer keeps one stat block per monster of the (policy-filtered) bestiary. Monster data is
// untrusted (homebrew), so every value is type-checked, cut to a size limit and copied into plain objects.

import {DAMAGE_TYPES, stripTags, crToNumber, entKey} from "../../shared/util.js";

const SIZE_NAMES = {__proto__: null, T: "Tiny", S: "Small", M: "Medium", L: "Large", H: "Huge", G: "Gargantuan"};
const MOVES = ["walk", "fly", "swim", "climb", "burrow"];
const ABILS = ["str", "dex", "con", "int", "wis", "cha"];
const ENTRY_TYPES = new Set(["entries", "list", "table", "item", "itemSub", "inset", "insetReadaloud", "quote", "cell", "section"]);
const ENTRY_KEYS = ["type", "name", "entries", "items", "entry", "caption", "colLabels", "rows", "style"];

export const STAT_LIMITS = Object.freeze({entryChars: 20000, string: 3000, items: 60, depth: 6, sections: 30});

const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);
const text = (v, max = 300) => (typeof v === "string" ? stripTags(v).replace(/\s+/g, " ").trim().slice(0, max) : "");
const num = (v, min, max) => (typeof v === "number" && Number.isFinite(v) ? Math.max(min, Math.min(max, Math.trunc(v))) : null);

function moveValue (v) {
	if (typeof v === "number") return Math.max(0, Math.min(999, Math.trunc(v)));
	if (isObj(v) && typeof v.number === "number") return Math.max(0, Math.min(999, Math.trunc(v.number)));
	return 0;
}

/** Speed of a monster as plain numbers: {walk, fly, swim, climb, burrow, hover}. Missing movement is 0. */
export function speedNumbers (speed) {
	const out = {walk: 0, fly: 0, swim: 0, climb: 0, burrow: 0, hover: false};
	if (typeof speed === "number") {
		out.walk = moveValue(speed);
		return out;
	}
	if (!isObj(speed)) return out;
	for (const k of MOVES) out[k] = moveValue(speed[k]);
	out.hover = speed.canHover === true;
	return out;
}

/** "30 ft., fly 60 ft. (hover)" */
export function speedLine (sp) {
	const parts = [];
	if (sp.walk) parts.push(`${sp.walk} ft.`);
	for (const k of MOVES.slice(1)) if (sp[k]) parts.push(`${k} ${sp[k]} ft.${k === "fly" && sp.hover ? " (hover)" : ""}`);
	return parts.join(", ") || "0 ft.";
}

function sizeText (size) {
	const list = Array.isArray(size) ? size : [size];
	return list.filter(s => typeof s === "string").map(s => SIZE_NAMES[s] || text(s, 20)).join(" or ").slice(0, 60);
}

function typeText (type) {
	if (typeof type === "string") return text(type, 40);
	if (!isObj(type)) return "";
	let base = "";
	if (typeof type.type === "string") base = text(type.type, 40);
	else if (isObj(type.type) && Array.isArray(type.type.choose)) base = type.type.choose.filter(s => typeof s === "string").map(s => text(s, 40)).join(" or ");
	const tags = Array.isArray(type.tags) ? type.tags.map(t => (typeof t === "string" ? text(t, 30) : text(t?.tag, 30))).filter(Boolean) : [];
	return `${base}${tags.length ? ` (${tags.join(", ")})` : ""}`.slice(0, 100);
}

/** Armor class: a number for the first entry, and the text of all entries. */
function armorClass (ac) {
	if (!Array.isArray(ac) || !ac.length) return {value: null, text: ""};
	let value = null;
	const parts = [];
	for (const a of ac.slice(0, 5)) {
		if (typeof a === "number") {
			if (value == null) value = a;
			parts.push(String(a));
		} else if (isObj(a)) {
			if (typeof a.ac === "number") {
				if (value == null) value = a.ac;
				const from = Array.isArray(a.from) ? a.from.filter(s => typeof s === "string").map(s => text(s, 60)).join(", ") : "";
				parts.push(`${a.ac}${from ? ` (${from})` : ""}${typeof a.condition === "string" ? ` ${text(a.condition, 60)}` : ""}`);
			} else if (typeof a.special === "string") parts.push(text(a.special, 80));
		}
	}
	return {value: value == null ? null : Math.max(0, Math.min(99, value)), text: parts.join(", ").slice(0, 200)};
}

/** Flatten a 5etools resist / immune / vulnerable list into one line. */
function damageText (list, depth = 0) {
	if (!Array.isArray(list) || depth > 3) return "";
	const parts = [];
	for (const x of list.slice(0, 30)) {
		if (typeof x === "string") parts.push(text(x, 60));
		else if (isObj(x)) {
			for (const key of ["resist", "immune", "vulnerable", "conditionImmune"]) if (Array.isArray(x[key])) parts.push(damageText(x[key], depth + 1));
			if (typeof x.note === "string") parts.push(text(x.note, 100));
			if (typeof x.special === "string") parts.push(text(x.special, 100));
		}
	}
	return parts.filter(Boolean).join(", ").slice(0, 400);
}

/** Copy entries with a size budget. Unknown entry types and keys are dropped. */
function cleanEntries (node, budget, depth = 0) {
	if (node == null || depth > STAT_LIMITS.depth || budget.chars <= 0) return null;
	if (typeof node === "string") {
		const s = node.slice(0, STAT_LIMITS.string);
		budget.chars -= s.length;
		return s;
	}
	if (typeof node === "number") return node;
	if (Array.isArray(node)) {
		const out = [];
		for (const x of node.slice(0, STAT_LIMITS.items)) {
			const c = cleanEntries(x, budget, depth + 1);
			if (c != null) out.push(c);
		}
		return out;
	}
	if (!isObj(node) || typeof node.type !== "string" || !ENTRY_TYPES.has(node.type)) return null;
	const out = {};
	for (const k of ENTRY_KEYS) {
		if (node[k] == null) continue;
		const c = cleanEntries(node[k], budget, depth + 1);
		if (c != null) out[k] = c;
	}
	return out;
}

function cleanSection (list, budget) {
	if (!Array.isArray(list)) return [];
	const out = [];
	for (const x of list.slice(0, STAT_LIMITS.sections)) {
		if (!isObj(x) || typeof x.name !== "string") continue;
		const entries = cleanEntries(x.entries, budget);
		out.push({name: text(x.name, 120), entries: Array.isArray(entries) ? entries : []});
	}
	return out;
}

/** Spellcasting blocks of a monster become trait entries (header text and spell lines). */
function spellcastingTraits (list, budget) {
	if (!Array.isArray(list)) return [];
	const out = [];
	for (const sc of list.slice(0, 5)) {
		if (!isObj(sc)) continue;
		const lines = [];
		const names = arr => (Array.isArray(arr) ? arr.filter(s => typeof s === "string").slice(0, 40).join(", ") : "");
		if (Array.isArray(sc.headerEntries)) for (const h of sc.headerEntries.slice(0, 5)) if (typeof h === "string") lines.push(h.slice(0, 1000));
		if (names(sc.will)) lines.push(`At will: ${names(sc.will)}`);
		if (isObj(sc.daily)) for (const [k, v] of Object.entries(sc.daily).slice(0, 10)) if (names(v)) lines.push(`${text(k, 6).replace(/e$/, "")}/day${k.endsWith("e") ? " each" : ""}: ${names(v)}`);
		if (isObj(sc.spells)) {
			for (const [lvl, v] of Object.entries(sc.spells).slice(0, 10)) {
				const list2 = names(v?.spells);
				if (list2) lines.push(`${lvl === "0" ? "Cantrips" : `Level ${text(lvl, 3)}`}${typeof v.slots === "number" ? ` (${v.slots} slots)` : ""}: ${list2}`);
			}
		}
		if (!lines.length) continue;
		const entries = cleanEntries(lines, budget);
		out.push({name: text(sc.name || "Spellcasting", 120), entries: Array.isArray(entries) ? entries : []});
	}
	return out;
}

// --- The light list of the monster browser ------------------------------------------------------------

/** "1/4" or "12". Anything else ("Unknown", "None", markup) counts as no CR. */
function listCr (cr) {
	const raw = isObj(cr) ? cr.cr : cr;
	const s = typeof raw === "number" ? String(raw) : typeof raw === "string" ? raw.trim() : "";
	return /^(\d{1,3}|1\/[248])$/.test(s) ? s : null;
}

/** The type in lower case, or a list of types when the data leaves a choice ("celestial or fiend"). */
function listType (type) {
	const one = v => text(v, 40).toLowerCase();
	if (!isObj(type)) return one(type);
	return Array.isArray(type.choose) ? type.choose.slice(0, 8).map(one).filter(Boolean) : "";
}

/** Short words of the data, such as the places where a monster lives. */
const listWords = v => (Array.isArray(v) ? [...new Set(v.slice(0, 20).map(x => text(x, 40).toLowerCase()).filter(Boolean))] : []);

// The words of 5etools for the places. Homebrew also writes "hills", "coast" or "planar (fey)" for the same place.
const PLACES = new Set(["any", "arctic", "coastal", "desert", "forest", "grassland", "hill", "mountain", "swamp", "underdark", "underwater", "urban"]);
const PLACE_NAMES = new Map(Object.entries({coast: "coastal", "jungle/tropical": "jungle", marsh: "swamp", marshes: "swamp", "outer planes": "planar", plains: "grassland"}));
const PLANE_NAMES = new Map(Object.entries({fey: "feywild", shadow: "shadowfell", "lower planes": "lower", "lower levels": "lower", "upper planes": "upper"}));

/** One place in the words of 5etools. A place that only one book has stays as it is. */
function placeWord (word) {
	const plane = /^planar\s*[(,]\s*([^)]+?)\s*\)?$/.exec(word)?.[1].replace(/^elemental plane of /, "");
	if (plane) return `planar, ${PLANE_NAMES.get(plane) || plane}`;
	const one = word.replace(/s$/, "");
	return PLACE_NAMES.get(word) || (PLACES.has(one) ? one : word);
}
const placeWords = v => [...new Set(listWords(v).map(placeWord))];

/**
 * The monster browser filters in the browser, so it gets the whole bestiary in one answer. `index` is the monster
 * index of the compendium. A row is a short list, because there are thousands of them:
 * [name, source, CR or null, size letters ("SM"), type or list of types, hit points or null,
 *  movement besides walking (f fly, s swim, c climb, b burrow)] and, only when name and source do not give the
 * key of the stat block, the key. A monster that the encounter planner knows more about has four more values:
 * [key or null, places, kinds of treasure, marks (n a single person, l legendary actions)].
 */
export function monsterListRows (index) {
	const rows = new Map();
	for (const m of index || []) {
		if (!isObj(m) || typeof m.name !== "string" || typeof m.source !== "string") continue;
		const name = text(m.name, 120);
		const source = text(m.source, 40);
		if (!name || !source) continue;
		const sizes = (typeof m.size === "string" ? m.size.split("/") : []).filter(s => Object.hasOwn(SIZE_NAMES, s));
		const row = [name, source, listCr(m.cr), sizes.join(""), listType(m.type), num(m.hp, 0, 99999), MOVES.slice(1).filter(k => moveValue(m.speed?.[k])).map(k => k[0]).join("")];
		const key = entKey(name, source) !== m.k ? String(m.k) : null;
		const more = [placeWords(m.places), listWords(m.treasure), `${m.named ? "n" : ""}${m.legendary ? "l" : ""}`];
		if (more.some(v => v.length)) row.push(key, ...more);
		else if (key) row.push(key);
		rows.set(m.k, row); // a later entry with the same key replaces the first one, as in the stat blocks
	}
	return [...rows.values()];
}

// --- The filters of the monster browser ----------------------------------------------------------------

// The short codes of the 5etools data, in words.
const DAMAGE_CODES = new Map(Object.entries({A: "acid", B: "bludgeoning", C: "cold", F: "fire", O: "force", L: "lightning", N: "necrotic", P: "piercing", I: "poison", Y: "psychic", R: "radiant", S: "slashing", T: "thunder"}));
const SENSE_CODES = new Map(Object.entries({B: "blindsight", D: "darkvision", SD: "superior darkvision", T: "tremorsense", U: "truesight"}));
const ALIGNMENT_CODES = new Map(Object.entries({L: "lawful", N: "neutral", NX: "neutral", NY: "neutral", C: "chaotic", G: "good", E: "evil", U: "unaligned", A: "any"}));
const LANGUAGE_CODES = new Map(Object.entries({
	AB: "Abyssal", AQ: "Aquan", AU: "Auran", C: "Common", CE: "Celestial", CS: "Cannot speak", CSL: "Common Sign Language", D: "Dwarvish", DR: "Draconic", DS: "Deep Speech", DU: "Druidic", E: "Elvish",
	G: "Gnomish", GI: "Giant", GO: "Goblin", GTH: "Gith", H: "Halfling", I: "Infernal", IG: "Ignan", LF: "Known in life", O: "Orc", OTH: "Other", P: "Primordial", S: "Sylvan", T: "Terran",
	TC: "Thieves' Cant", TP: "Telepathy", U: "Undercommon", X: "Any (choose)", XX: "All",
}));
const SPELL_CODES = new Map(Object.entries({
	P: "Psionics", I: "Innate", F: "Form only", S: "Shared", O: "Other", CA: "Artificer", CB: "Bard", CC: "Cleric", CD: "Druid", CP: "Paladin", CR: "Ranger", CS: "Sorcerer", CL: "Warlock", CW: "Wizard",
}));
const MISC_CODES = new Map(Object.entries({
	AOE: "Areas of effect", CUR: "Inflicts a curse", DIS: "Inflicts a disease", HPR: "Lowers the hit point maximum", MW: "Melee weapon attacks", RW: "Ranged weapon attacks", MA: "Melee attacks", RA: "Ranged attacks",
	MLW: "Melee weapons", RNG: "Ranged weapons", RCH: "Reach attacks", THW: "Thrown weapons",
}));
const CONDITIONS = ["blinded", "charmed", "deafened", "exhaustion", "frightened", "grappled", "incapacitated", "invisible", "paralyzed", "petrified", "poisoned", "prone", "restrained", "stunned", "unconscious"];
const MAX_WORDS = 40;
/** A file with more different words than this gets no further ones, because each of them is a button. */
const MAX_TAGS = 4000;

const listOf = v => (Array.isArray(v) ? v.slice(0, 200) : v == null ? [] : [v]);
const coded = (codes, ...lists) => lists.flatMap(listOf).map(c => (typeof c === "string" ? codes.get(c) : null));
const known = (list, ...values) => values.flatMap(listOf).map(v => (typeof v === "string" ? v.toLowerCase() : null)).filter(v => list.includes(v));
const named = v => listOf(v).map(x => (typeof x === "string" ? text(x, 40) : null));

/** The plain words of a list of resistances. A part with a condition counts too, as on 5etools. */
function defenseWords (list, key, words, depth = 0) {
	if (depth > 3) return [];
	return listOf(list).flatMap(x => (isObj(x) ? defenseWords(x[key], key, words, depth + 1) : known(words, x)));
}

function alignmentWords (list, depth = 0) {
	if (depth > 2) return [];
	return listOf(list).flatMap(a => (isObj(a) ? alignmentWords(a.alignment, depth + 1) : coded(ALIGNMENT_CODES, a)));
}

/** Homebrew often has no `senseTags`. Then the text of the senses says it. */
const senseWords = m => (Array.isArray(m.senseTags) ? coded(SENSE_CODES, m.senseTags)
	: listOf(m.senses).filter(s => typeof s === "string").flatMap(s => ["blindsight", "darkvision", "tremorsense", "truesight"].filter(w => s.slice(0, 200).toLowerCase().includes(w))));

const has = v => Array.isArray(v) && v.length > 0;

/** What the filters of the monster browser know of one raw monster besides its row: {group: [words]}. */
export function monsterTags (m) {
	const type = isObj(m.type) ? m.type : {};
	return {
		tag: listOf(type.tags).map(t => text(isObj(t) ? t.tag : t, 40).toLowerCase()),
		family: named(m.group),
		vulnerable: defenseWords(m.vulnerable, "vulnerable", DAMAGE_TYPES),
		resist: defenseWords(m.resist, "resist", DAMAGE_TYPES),
		immune: defenseWords(m.immune, "immune", DAMAGE_TYPES),
		conditionImmune: defenseWords(m.conditionImmune, "conditionImmune", CONDITIONS),
		trait: named(m.traitTags),
		action: named(m.actionTags),
		misc: [
			has(m.legendary) && "Legendary actions", has(m.mythic) && "Mythic actions", isObj(m.legendaryGroup) && "Lair or regional effects", has(m.bonus) && "Bonus actions", has(m.reaction) && "Reactions",
			(m.isNpc || m.isNamedCreature) && "Named person", m.familiar === true && "Familiar", type.swarmSize && "Swarm", ...coded(MISC_CODES, m.miscTags),
		],
		casting: coded(SPELL_CODES, m.spellcastingTags),
		alignment: alignmentWords(m.alignment),
		save: isObj(m.save) ? ABILS.filter(a => Object.hasOwn(m.save, a)) : [],
		skill: isObj(m.skill) ? Object.keys(m.skill).slice(0, 30).filter(k => k !== "other").map(k => text(k, 40).toLowerCase()) : [],
		sense: senseWords(m),
		language: coded(LANGUAGE_CODES, m.languageTags),
		damage: coded(DAMAGE_CODES, m.damageTags, m.damageTagsSpell, m.damageTagsLegendary),
		condition: known(CONDITIONS, m.conditionInflict, m.conditionInflictSpell, m.conditionInflictLegendary),
		forced: listOf([m.savingThrowForced, m.savingThrowForcedSpell, m.savingThrowForcedLegendary].flat()).map(v => (typeof v === "string" ? v.slice(0, 3).toLowerCase() : null)).filter(a => ABILS.includes(a)),
	};
}

/**
 * The answer for the monster browser: {monsters, tags, details}. `details` has one entry for each row of `monsters`:
 * [armor class, passive Perception, fastest speed, the six ability scores] and then the numbers of its words in `tags`.
 * A word is "group:word". So the list stays small, although many monsters share their words. `raws` maps the key of
 * a monster to its raw entry.
 */
export function monsterListAnswer (index, raws) {
	const monsters = monsterListRows(index);
	const byKey = new Map((index || []).filter(isObj).map(m => [m.k, m]));
	const tags = new Map(); // word -> its number
	const details = monsters.map(row => {
		const k = row[7] || entKey(row[0], row[1]);
		const m = byKey.get(k);
		const speed = Math.max(0, ...MOVES.map(move => moveValue(m?.speed?.[move])));
		const numbers = [num(m?.ac, 0, 99), num(m?.passive, 0, 99), speed, ...ABILS.map((a, i) => num(m?.abil?.[i], 0, 99) ?? 10)];
		const ids = new Set();
		const raw = raws.get(k);
		for (const [group, words] of Object.entries(raw ? monsterTags(raw) : {})) {
			for (const word of words.filter(Boolean).slice(0, MAX_WORDS)) {
				let tag = `${group}:${word}`;
				// Homebrew writes "Red Dragon" for the group "Red Dragons".
				if (group === "family" && !tags.has(tag)) tag = [`${tag}s`, tag.replace(/s$/, "")].find(x => tags.has(x)) || tag;
				if (!tags.has(tag) && tags.size < MAX_TAGS) tags.set(tag, tags.size);
				if (tags.has(tag)) ids.add(tags.get(tag));
			}
		}
		return [...numbers, ...ids];
	});
	return {monsters, tags: [...tags.keys()], details};
}

const pairs = (obj, max = 20) =>(isObj(obj) ? Object.entries(obj).slice(0, max).filter(([, v]) => typeof v === "string").map(([k, v]) => [text(k, 30), text(v, 20)]) : []);

/** Stat block of one raw 5etools monster (already resolved for _copy). Returns null for unusable input. */
export function buildMonsterStat (m, k) {
	if (!isObj(m) || typeof m.name !== "string" || typeof m.source !== "string") return null;
	const budget = {chars: STAT_LIMITS.entryChars};
	const ac = armorClass(m.ac);
	const speed = speedNumbers(m.speed);
	const hp = isObj(m.hp) ? m.hp : {};
	const abil = ABILS.map(a => num(m[a], 0, 99) ?? 10);
	const traits = cleanSection(m.trait, budget).concat(spellcastingTraits(m.spellcasting, budget)).slice(0, STAT_LIMITS.sections);
	const legendaryRaw = cleanSection(m.legendary, budget);
	return {
		k,
		name: text(m.name, 120),
		source: text(m.source, 40),
		size: sizeText(m.size),
		type: typeText(m.type),
		cr: m.cr == null ? null : text(String(typeof m.cr === "object" ? m.cr.cr ?? "" : m.cr), 8),
		crNum: crToNumber(m.cr),
		ac: ac.value,
		acText: ac.text,
		hp: num(hp.average, 0, 99999),
		hpFormula: typeof hp.formula === "string" ? text(hp.formula, 40) : null,
		hpSpecial: typeof hp.special === "string" ? text(hp.special, 100) : null,
		speed,
		speedText: speedLine(speed),
		abil,
		saves: pairs(m.save),
		skills: pairs(m.skill),
		senses: Array.isArray(m.senses) ? m.senses.filter(s => typeof s === "string").slice(0, 10).map(s => text(s, 60)).join(", ") : "",
		passive: num(m.passive, 0, 99),
		languages: Array.isArray(m.languages) ? m.languages.filter(s => typeof s === "string").slice(0, 15).map(s => text(s, 60)).join(", ") : "",
		resist: damageText(m.resist),
		immune: damageText(m.immune),
		vulnerable: damageText(m.vulnerable),
		conditionImmune: damageText(m.conditionImmune),
		traits,
		actions: cleanSection(m.action, budget),
		bonus: cleanSection(m.bonus, budget),
		reactions: cleanSection(m.reaction, budget),
		legendary: legendaryRaw,
	};
}
