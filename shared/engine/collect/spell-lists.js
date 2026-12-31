// Reads a block of `additionalSpells`, the field of the data for the spells that species, feats, classes and options
// give. A block names its spells by level, and spells with a limited use also by how often they can be cast.
import {ABILITIES, lc} from "../../util.js";

const isObj = v => Boolean(v) && typeof v === "object";

/** The number of free uses of a spell in the data: "2" or "2e", or what it comes from: "pb" or an ability, such as "cha". */
function useCount (text) {
	const by = lc(text).replace(/e$/, "");
	return by === "pb" || ABILITIES.includes(by) ? {count: 1, by} : {count: parseInt(text, 10) || 1};
}

/** The lists of `innate` for one level: [{uses, spells, isOpen?}]. `isOpen`: the data has no word about a limit. */
function innateLists (byUse, resourceName) {
	if (Array.isArray(byUse)) return [{uses: {will: true}, spells: byUse, isOpen: true}];
	const lists = [];
	for (const [per, value] of Object.entries(byUse || {})) {
		if (per === "will" || per === "ritual") {
			lists.push({uses: {[per]: true}, spells: value});
			continue;
		}
		if (!isObj(value)) continue;
		// "resource": the spell costs points of a class resource (ki, focus) instead of daily uses.
		const cost = per === "resource" ? {resourceName: String(resourceName || "").slice(0, 40) || null} : {};
		for (const [number, spells] of Object.entries(value)) {
			lists.push({uses: {per, ...useCount(number), each: number.endsWith("e"), ...cost}, spells});
		}
	}
	return lists;
}

/** The keys of a level that say how often the character casts its spells without a slot. */
const USE_KEYS = {
	prepared: ["will", "ritual", "daily", "rest", "resource"],
	// A cantrip that is known at will needs no note.
	known: ["daily", "rest", "resource"],
	expanded: [],
};

/** The lists of the other kinds for one level: [{part, spells, uses?}]. A level can have parts with a name. */
function partsOf (kind, list, resourceName) {
	if (Array.isArray(list)) return [{part: "_", spells: list, isOpen: kind === "known"}];
	return Object.entries(isObj(list) ? list : {}).flatMap(([part, spells]) => {
		if (!USE_KEYS[kind].includes(part)) return [{part, spells}];
		return innateLists({[part]: spells}, resourceName).map(limited => ({part, ...limited}));
	});
}

/**
 * The lists of spells in a block that the character has, as [{kind, minLevel, spells, uses?, isOpen?}]. `kind` is "known",
 * "prepared", "expanded" or "innate". A prepared or known list with `uses` also gives free uses. `minLevel` is the key
 * of the level in the data. `isReached(minLevel, kind)` tells
 * whether the character has this level.
 */
export function spellLists (block, isReached) {
	const lists = [];
	const reached = kind => Object.entries(block[kind] || {}).filter(([minLevel]) => isReached(minLevel, kind));
	for (const kind of ["known", "prepared", "expanded"]) {
		for (const [minLevel, list] of reached(kind)) {
			for (const {part, ...rest} of partsOf(kind, list, block.resourceName)) {
				lists.push({kind, minLevel: part === "_" ? minLevel : `${minLevel}-${part}`, ...rest});
			}
		}
	}
	for (const [minLevel, byUse] of reached("innate")) {
		for (const list of innateLists(byUse, block.resourceName)) lists.push({kind: "innate", minLevel, ...list});
	}
	return lists.filter(({spells}) => Array.isArray(spells));
}

/** The spell level that a key stands for, when it is no class level: the level itself, or the level where a full caster gets it. */
const LEVEL_OF_KEY = [key => key, key => (key + 1) / 2];

/** The value that most entries of a list have, or null. */
function mostCommon (values) {
	const countOf = value => values.filter(v => v === value).length;
	return values.length ? values.reduce((best, value) => (countOf(value) > countOf(best) ? value : best)) : null;
}

/**
 * Whether the keys of `known` or `prepared` are really the levels of the spells: {1: [level 1], 2: [level 2], 3: [level 3]}.
 * Homebrew also gives a half caster the keys of a full caster: {1: …, 3: [level 2], 5: [level 3]}. Such a table follows the
 * slots of the class. One key can differ. `levelOf` gives the level of a named spell.
 */
export function followsSpellLevels (byLevel, levelOf) {
	const rows = Object.entries(byLevel || {}).filter(([key, spells]) => /^\d+$/.test(key) && Array.isArray(spells)).map(([key, spells]) => {
		const levels = spells.filter(spell => typeof spell === "string").map(levelOf);
		return {key: Number(key), level: mostCommon(levels.filter(level => level > 0))};
	});
	return LEVEL_OF_KEY.some(levelFor => {
		const fitting = rows.filter(({key, level}) => levelFor(key) === level).length;
		return fitting >= 3 && fitting >= rows.length - 1;
	});
}
