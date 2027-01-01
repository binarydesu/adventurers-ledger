// The data layer keeps one stat block per monster of the (policy-filtered) bestiary (shared/monster-stat.js), and the
// short list of all monsters for the monster browser. Monster data is untrusted (homebrew).

import {ABILITIES, CONDITIONS, DAMAGE_TYPES, entKey, parseUid, SIZE_NAMES} from "../../shared/util.js";
import {reprintPasses} from "../../shared/engine/rules-version.js";
import {MOVES, isObj, moveValue, num, text} from "../../shared/monster-stat.js";

export {STAT_LIMITS, buildMonsterStat, initiativeBonus, speedLine, speedNumbers} from "../../shared/monster-stat.js";

const MAX_MONSTER_XP = 1e6;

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
const PLACE_NAMES = new Map(Object.entries({
	coast: "coastal", "jungle/tropical": "jungle", marsh: "swamp", marshes: "swamp", "outer planes": "planar", plains: "grassland",
}));
const PLANE_NAMES = new Map(Object.entries({
	fey: "feywild", shadow: "shadowfell", "lower planes": "lower", "lower levels": "lower", "upper planes": "upper",
}));

/** One place in the words of 5etools. A place that only one book has stays as it is. */
function placeWord (word) {
	const plane = /^planar\s*[(,]\s*([^)]+?)\s*\)?$/.exec(word)?.[1].replace(/^elemental plane of /, "");
	if (plane) return `planar, ${PLANE_NAMES.get(plane) || plane}`;
	const one = word.replace(/s$/, "");
	return PLACE_NAMES.get(word) || (PLACES.has(one) ? one : word);
}
const placeWords = v => [...new Set(listWords(v).map(placeWord))];

/** The own experience points of a monster, or null when those of its challenge rating count. */
function ownXp (m, xpByCr) {
	const table = m.xpFactor ? xpByCr.get(listCr(m.cr)) : null;
	return num(m.xp, 0, MAX_MONSTER_XP) ?? num(table == null ? null : table * m.xpFactor, 0, MAX_MONSTER_XP);
}

/** "w" for a monster of the 2024 rules, "o" for one of the 2014 rules: by its mark, or because the list has a newer print. */
function rulesMark (m, keys) {
	if (m.edition) return m.edition === "2024" ? "w" : "o";
	return reprintPasses(m, uid => keys.has(parseUid(uid).key)) ? "o" : "";
}

/**
 * The monster browser filters in the browser, so it gets the whole bestiary in one answer. `index` is the monster
 * index of the compendium. A row is a short list, because there are thousands of them:
 * [name, source, CR or null, size letters ("SM"), type or list of types, hit points or null,
 *  movement besides walking (f fly, s swim, c climb, b burrow)] and, only when name and source do not give the
 * key of the stat block, the key. A monster that the encounter planner knows more about has four more values:
 * [key or null, places, kinds of treasure, marks (n a single person, l legendary actions,
 * o of the 2014 rules, w of the 2024 rules)]. A monster with own experience points has them as one more value.
 * `xpTable` has the pairs [CR, experience points] of the books.
 */
export function monsterListRows (index, xpTable = null) {
	const xpByCr = new Map(xpTable || []);
	const rows = new Map();
	const keys = new Set((index || []).map(m => m?.k));
	for (const m of index || []) {
		if (!isObj(m) || typeof m.name !== "string" || typeof m.source !== "string") continue;
		const name = text(m.name, 120);
		const source = text(m.source, 40);
		if (!name || !source) continue;
		const sizes = (typeof m.size === "string" ? m.size.split("/") : []).filter(s => Object.hasOwn(SIZE_NAMES, s));
		const moves = MOVES.slice(1).filter(k => moveValue(m.speed?.[k])).map(k => k[0]);
		const row = [name, source, listCr(m.cr), sizes.join(""), listType(m.type), num(m.hp, 0, 99999), moves.join("")];
		const key = entKey(name, source) !== m.k ? String(m.k) : null;
		const marks = `${m.named ? "n" : ""}${m.legendary ? "l" : ""}${rulesMark(m, keys)}`;
		const more = [placeWords(m.places), listWords(m.treasure), marks];
		const xp = ownXp(m, xpByCr);
		if (xp != null) row.push(key, ...more, xp);
		else if (more.some(v => v.length)) row.push(key, ...more);
		else if (key) row.push(key);
		rows.set(m.k, row); // a later entry with the same key replaces the first one, as in the stat blocks
	}
	return [...rows.values()];
}

// --- The filters of the monster browser ----------------------------------------------------------------

// The short codes of the 5etools data, in words.
const DAMAGE_CODES = new Map(Object.entries({
	A: "acid", B: "bludgeoning", C: "cold", F: "fire", O: "force", L: "lightning", N: "necrotic", P: "piercing", I: "poison",
	Y: "psychic", R: "radiant", S: "slashing", T: "thunder",
}));
const SENSE_CODES = new Map(Object.entries({B: "blindsight", D: "darkvision", SD: "superior darkvision", T: "tremorsense", U: "truesight"}));
const ALIGNMENT_CODES = new Map(Object.entries({
	L: "lawful", N: "neutral", NX: "neutral", NY: "neutral", C: "chaotic", G: "good", E: "evil", U: "unaligned", A: "any",
}));
const LANGUAGE_CODES = new Map(Object.entries({
	AB: "Abyssal", AQ: "Aquan", AU: "Auran", C: "Common", CE: "Celestial", CS: "Cannot speak", CSL: "Common Sign Language",
	D: "Dwarvish", DR: "Draconic", DS: "Deep Speech", DU: "Druidic", E: "Elvish", G: "Gnomish", GI: "Giant", GO: "Goblin",
	GTH: "Gith", H: "Halfling", I: "Infernal", IG: "Ignan", LF: "Known in life", O: "Orc", OTH: "Other", P: "Primordial",
	S: "Sylvan", T: "Terran", TC: "Thieves' Cant", TP: "Telepathy", U: "Undercommon", X: "Any (choose)", XX: "All",
}));
const SPELL_CODES = new Map(Object.entries({
	P: "Psionics", I: "Innate", F: "Form only", S: "Shared", O: "Other",
	CA: "Artificer", CB: "Bard", CC: "Cleric", CD: "Druid", CP: "Paladin", CR: "Ranger", CS: "Sorcerer", CL: "Warlock", CW: "Wizard",
}));
const MISC_CODES = new Map(Object.entries({
	AOE: "Areas of effect", CUR: "Inflicts a curse", DIS: "Inflicts a disease", HPR: "Lowers the hit point maximum",
	MW: "Melee weapon attacks", RW: "Ranged weapon attacks", MA: "Melee attacks", RA: "Ranged attacks",
	MLW: "Melee weapons", RNG: "Ranged weapons", RCH: "Reach attacks", THW: "Thrown weapons",
}));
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

const SENSES = ["blindsight", "darkvision", "tremorsense", "truesight"];

/** Homebrew often has no `senseTags`. Then the text of the senses says it. */
function senseWords (m) {
	if (Array.isArray(m.senseTags)) return coded(SENSE_CODES, m.senseTags);
	const texts = listOf(m.senses).filter(s => typeof s === "string").map(s => s.slice(0, 200).toLowerCase());
	return texts.flatMap(s => SENSES.filter(w => s.includes(w)));
}

const has = v => Array.isArray(v) && v.length > 0;

/** What a monster has besides its values. `type` is its type as an object. */
const miscWords = (m, type) => [
	has(m.legendary) && "Legendary actions",
	has(m.mythic) && "Mythic actions",
	isObj(m.legendaryGroup) && "Lair or regional effects",
	has(m.bonus) && "Bonus actions",
	has(m.reaction) && "Reactions",
	(m.isNpc || m.isNamedCreature) && "Named person",
	m.familiar === true && "Familiar",
	type.swarmSize && "Swarm",
	...coded(MISC_CODES, m.miscTags),
];

const skillWords = skill => Object.keys(skill).slice(0, 30).filter(k => k !== "other").map(k => text(k, 40).toLowerCase());

/** The abilities of forced saving throws. The data has "dexterity" or "dex". */
const forcedSaves = m => listOf([m.savingThrowForced, m.savingThrowForcedSpell, m.savingThrowForcedLegendary].flat())
	.map(v => (typeof v === "string" ? v.slice(0, 3).toLowerCase() : null))
	.filter(a => ABILITIES.includes(a));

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
		misc: miscWords(m, type),
		casting: coded(SPELL_CODES, m.spellcastingTags),
		alignment: alignmentWords(m.alignment),
		save: isObj(m.save) ? ABILITIES.filter(a => Object.hasOwn(m.save, a)) : [],
		skill: isObj(m.skill) ? skillWords(m.skill) : [],
		sense: senseWords(m),
		language: coded(LANGUAGE_CODES, m.languageTags),
		damage: coded(DAMAGE_CODES, m.damageTags, m.damageTagsSpell, m.damageTagsLegendary),
		condition: known(CONDITIONS, m.conditionInflict, m.conditionInflictSpell, m.conditionInflictLegendary),
		forced: forcedSaves(m),
	};
}

/**
 * The answer for the monster browser: {monsters, tags, details}. `details` has one entry for each row of `monsters`:
 * [armor class, passive Perception, fastest speed, the six ability scores] and then the numbers of its words in `tags`.
 * A word is "group:word". So the list stays small, although many monsters share their words. `raws` maps the key of
 * a monster to its raw entry.
 */
export function monsterListAnswer (index, raws, xpTable = null) {
	const monsters = monsterListRows(index, xpTable);
	const byKey = new Map((index || []).filter(isObj).map(m => [m.k, m]));
	const tags = new Map(); // word -> its number
	const details = monsters.map(row => {
		const k = row[7] || entKey(row[0], row[1]);
		const m = byKey.get(k);
		const speed = Math.max(0, ...MOVES.map(move => moveValue(m?.speed?.[move])));
		const numbers = [num(m?.ac, 0, 99), num(m?.passive, 0, 99), speed, ...ABILITIES.map((a, i) => num(m?.abil?.[i], 0, 99) ?? 10)];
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
