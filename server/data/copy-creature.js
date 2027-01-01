// What only creatures have in a `_copy`: the `_mod` operations for senses, skills, spells and the like, and the texts such as
// "<$to_hit__str$>", which depend on the numbers of the creature. Behaviour follows the reference implementation in 5etools
// (js/utils.js, MIT License, (c) TheGiddyLimit and contributors). Homebrew can use all of this, so nothing here trusts the data.

import {ABILITIES, SKILLS, SIZE_NAMES, abilityMod, crToPb} from "../../shared/util.js";

const SIZES = Object.keys(SIZE_NAMES);
const isObject = value => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const asArray = value => (Array.isArray(value) ? value : [value]);
const signed = n => (n >= 0 ? `+${n}` : String(n));
const own = (obj, key) => (Object.hasOwn(obj, key) ? obj[key] : undefined);
const put = (obj, key, value) => Object.defineProperty(obj, key, {value, writable: true, enumerable: true, configurable: true});

/** The result of a formula with numbers, + - * / and brackets, or null. */
export function calculate (formula) {
	const tokens = String(formula).replace(/\s/g, "").match(/\d+(?:\.\d+)?|[-+*/()]/g) || [];
	if (tokens.length > 100 || tokens.join("") !== String(formula).replace(/\s/g, "")) return null;
	let at = 0;
	const value = () => {
		const token = tokens[at++];
		if (token === "-") return -value();
		if (token === "+") return value();
		if (token !== "(") return Number(token);
		const inner = sum();
		return tokens[at++] === ")" ? inner : NaN;
	};
	const product = () => {
		let left = value();
		while (tokens[at] === "*" || tokens[at] === "/") left = tokens[at++] === "*" ? left * value() : left / value();
		return left;
	};
	function sum () {
		let left = product();
		while (tokens[at] === "+" || tokens[at] === "-") left = tokens[at++] === "+" ? left + product() : left - product();
		return left;
	}
	const result = sum();
	return at === tokens.length && Number.isFinite(result) ? result : null;
}

// --- Texts with numbers of the creature --------------------------------------------------------------------

/** "the goblin", or the name itself for a creature with a name of its own. */
function shortName (creature, isTitle) {
	const name = String(creature.name ?? "");
	const isNamed = Boolean(creature.isNamedCreature);
	const prefix = isNamed ? "" : isTitle ? "The " : "the ";
	if (creature.shortName === true) return `${prefix}${name}`;
	if (typeof creature.shortName === "string" && creature.shortName) return `${prefix}${isNamed ? creature.shortName : creature.shortName.toLowerCase()}`;
	const base = name.split(",")[0].replace(/(?:adult|ancient|young) \w+ (dragon|dracolich)/gi, "$1");
	return `${prefix}${isNamed ? base.split(" ")[0] : base.toLowerCase()}`;
}

const SIZE_FACTOR = {__proto__: null, L: 2, H: 3, G: 4};
const sizeFactor = creature => SIZE_FACTOR[creature.size?.[0]] || 1;
const modOf = (creature, ability) => (ABILITIES.includes(ability) ? abilityMod(creature[ability]) : NaN);
const numberOr = (n, text) => (Number.isFinite(n) ? text(n) : null);
const spellDc = (creature, ability) => numberOr(8 + modOf(creature, ability) + crToPb(creature.cr), String);

/** name of a variable -> its text, or null when the creature or the data does not have what it needs. */
const VARIABLES = {
	__proto__: null,
	name: creature => String(creature.name),
	short_name: creature => shortName(creature, false),
	title_short_name: creature => shortName(creature, true),
	dc: spellDc,
	spell_dc: spellDc,
	to_hit: (creature, ability) => numberOr(modOf(creature, ability) + crToPb(creature.cr), signed),
	damage_mod: (creature, ability) => numberOr(modOf(creature, ability), n => (n ? ` ${n > 0 ? "+" : "-"} ${Math.abs(n)}` : "")),
	damage_avg: (creature, formula = "") => {
		const numbers = formula.replace(/\b(str|dex|con|int|wis|cha)\b/gi, ability => `(${modOf(creature, ability.toLowerCase())})`)
			.replace(/\bsize_mult\b/g, sizeFactor(creature));
		const result = calculate(numbers);
		return result === null ? null : String(Math.floor(result));
	},
	size_mult: (creature, formula) => {
		const result = formula ? calculate(`${sizeFactor(creature)}*${formula}`) : sizeFactor(creature);
		return result === null ? null : String(Math.floor(result));
	},
};

/** A text with its variables filled in. An unknown one stays. */
export const fillVariables = (text, creature) => text.replace(/<\$([^$]+)\$>/g, (all, variable) => {
	const [name, detail] = variable.split("__");
	return VARIABLES[name]?.(creature, detail) ?? all;
});

// --- Operations of `_mod` ----------------------------------------------------------------------------------

/** Give a creature skills or saves. 1 is proficient, 2 is expertise. A better number that it has already stays. */
function addRolls (creature, field, levels, abilityOf) {
	if (!isObject(levels)) return;
	if (!isObject(creature[field])) creature[field] = {};
	for (const [name, level] of Object.entries(levels)) {
		const total = Number(level) * crToPb(creature.cr) + modOf(creature, abilityOf(name));
		if (!Number.isFinite(total)) continue;
		const now = own(creature[field], name);
		if (now === undefined || Number(now) < total) put(creature[field], name, signed(total));
	}
}

/** The order of the spells of a level. An entry can be an object, such as a hidden spell. */
const byText = (a, b) => {
	const [x, y] = [a, b].map(spell => (typeof spell === "string" ? spell.toLowerCase() : ""));
	return x < y ? -1 : x > y ? 1 : 0;
};

const SPELL_LISTS = ["constant", "will", "ritual"];
const SPELL_USES = ["recharge", "legendary", "charges", "rest", "restLong", "daily", "weekly", "monthly", "yearly"];

function spellTrait ({spellcasting}, name) {
	const trait = Array.isArray(spellcasting) ? name ? spellcasting.find(t => t?.name === name) : spellcasting[0] : null;
	if (!isObject(trait)) throw new Error("the creature has no such spellcasting");
	return trait;
}

/** Change the lists of spells of a trait that `modInfo` names: `change(list, entry)` gives the new list. */
function changeSpells (trait, modInfo, change) {
	const inGroup = (group, key, entry) => put(group, key, change(asArray(own(group, key) ?? []), asArray(entry)));
	const inOrder = (group, key, entry) => {
		inGroup(group, key, entry);
		group[key].sort(byText);
	};
	for (const field of SPELL_LISTS) if (modInfo[field]) inGroup(trait, field, modInfo[field]);
	for (const field of SPELL_USES) {
		if (!isObject(modInfo[field])) continue;
		if (!isObject(trait[field])) trait[field] = {};
		for (const [uses, entry] of Object.entries(modInfo[field])) inGroup(trait[field], uses, entry);
	}
	if (!isObject(modInfo.spells)) return;
	if (!isObject(trait.spells)) trait.spells = {};
	for (const [level, entry] of Object.entries(modInfo.spells)) {
		const group = isObject(own(trait.spells, level)) ? trait.spells[level] : {};
		if (isObject(entry)) for (const [key, value] of Object.entries(entry)) {
			if (Array.isArray(value)) inOrder(group, key, value);
			else put(group, key, value);
		} else inOrder(group, "spells", entry);
		put(trait.spells, level, group);
	}
}

/** Add a number to each `{@hit 5}` or `{@dc 15}` in the texts at a place. */
const addToTags = re => ({at, set, modInfo, mapTexts}) => {
	const found = at();
	const add = Number(modInfo.scalar);
	if (found && Number.isFinite(add)) set(mapTexts(found, text => text.replace(re, (all, tag, n) => `{@${tag} ${Number(n) + add}}`)));
};

/** mode -> function. `at()` and `set(value)` read and write the place that the `_mod` names. `mapTexts` changes all texts in a value. */
export const CREATURE_MODS = {
	__proto__: null,
	addSenses ({copyTo, modInfo}) {
		const senses = Array.isArray(copyTo.senses) ? [...copyTo.senses] : [];
		for (const {type, range} of asArray(modInfo.senses).filter(isObject)) {
			const start = `${type} `.toLowerCase();
			const i = senses.findIndex(s => typeof s === "string" && s.toLowerCase().includes(start));
			const now = i < 0 ? null : /\d+/.exec(senses[i].slice(senses[i].toLowerCase().indexOf(start)));
			if (i < 0) senses.push(`${type} ${range} ft.`);
			else if (now && Number(now[0]) < range) senses[i] = `${type} ${range} ft.`;
		}
		copyTo.senses = senses;
	},
	addSaves: ({copyTo, modInfo}) => addRolls(copyTo, "save", modInfo.saves, name => name),
	addAllSaves: ({copyTo, modInfo}) => addRolls(copyTo, "save", Object.fromEntries(ABILITIES.map(a => [a, modInfo.saves])), name => name),
	addSkills: ({copyTo, modInfo}) => addRolls(copyTo, "skill", modInfo.skills, name => SKILLS[name]),
	addAllSkills: ({copyTo, modInfo}) => addRolls(copyTo, "skill", Object.fromEntries(Object.keys(SKILLS).map(s => [s, modInfo.skills])), name => SKILLS[name]),
	addSpells ({copyTo, modInfo}) {
		changeSpells(spellTrait(copyTo, modInfo.name), modInfo, (list, added) => [...list, ...added]);
	},
	removeSpells ({copyTo, modInfo}) {
		changeSpells(spellTrait(copyTo), modInfo, (list, gone) => list.filter(spell => !gone.includes(spell)));
	},
	replaceSpells ({copyTo, modInfo}) {
		changeSpells(spellTrait(copyTo), modInfo, (list, changes) => changes.filter(isObject).reduce(
			(now, change) => now.flatMap(spell => (spell === change.replace ? asArray(change.with) : [spell])), list).sort(byText));
	},
	maxSize ({copyTo, modInfo}) {
		const max = SIZES.indexOf(modInfo.max);
		if (max < 0 || !Array.isArray(copyTo.size)) return;
		const fits = copyTo.size.filter(size => SIZES.indexOf(size) <= max);
		copyTo.size = fits.length ? fits : [modInfo.max];
	},
	scalarAddHit: addToTags(/\{@(hit) ([-+]?\d+)\}/g),
	scalarAddDc: addToTags(/\{@(dc) (\d+)(?:\|[^}]+)?\}/g),
	/** The points of a challenge rating come from a table of a book, so a creature without own points keeps the factor. */
	scalarMultXp ({copyTo, modInfo}) {
		const cr = isObject(copyTo.cr) ? {...copyTo.cr} : {cr: copyTo.cr};
		const factor = Number(modInfo.scalar);
		if (!Number.isFinite(factor)) return;
		if (cr.xp) cr.xp = Math.floor(cr.xp * factor);
		else cr.xpFactor = (cr.xpFactor ?? 1) * factor;
		copyTo.cr = cr;
	},
	calculateProp ({copyTo, at, set, modInfo}) {
		const values = {__proto__: null, prof_bonus: crToPb(copyTo.cr), dex_mod: abilityMod(copyTo.dex)};
		const result = calculate(String(modInfo.formula).replace(/<\$([^$]+)\$>/g, (all, name) => `(${values[name] ?? all})`));
		if (result === null) throw new Error("the formula is not clear");
		const target = isObject(at()) ? at() : {};
		put(target, String(modInfo.prop), result);
		set(target);
	},
};
