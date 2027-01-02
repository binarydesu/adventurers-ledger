// Spell scrolls. An inventory entry of a scroll holds one spell (`entry.spell`). This module says whether a
// character can read it, what the text of the scroll states (DCs and attack bonus), what the copy into a spellbook
// costs, and how reading or copying changes the character. All functions return new values and never change what
// they get. The data and the character are untrusted.
import {plainTexts} from "./feature-text.js";
import {lc} from "../util.js";
import {newState} from "../character.js";
import {itemTypeCode} from "./items.js";
import {spellFitsRuleset} from "./rules-version.js";
import {makeSourceFilter} from "./sources.js";
import {removeEntries} from "./bags.js";
import {pay} from "./shop.js";
import {setConcentration} from "./concentration.js";

/** The level of the spell that a scroll holds, or null. Other items have such a level too, so the type counts. */
export function scrollLevel (item) {
	const level = item?.spellScrollLevel;
	return itemTypeCode(item) === "SC" && Number.isInteger(level) && level >= 0 && level <= 9 ? level : null;
}

// -------------------------------------------------------------------------------------------------
// The numbers of the text

// Each number comes from a few words of the text. `about` names the paragraph, when the words alone could be
// in another one. The 2014 and the 2024 books word these sentences in two ways.
const NUMBERS = [
	["checkDc", /ability check using your spellcasting ability/i, /\bDC (?:is )?(\d{1,2})\b/],
	["saveDc", null, /\bsave DC (?:is |of )(\d{1,2})\b/i],
	["attack", null, /\battack bonus (?:is |of )\+?(\d{1,2})\b/i],
	["copyDc", null, /\bDC (\d{1,2}) Intelligence \(Arcana\)/i],
];

const BOOKS = new WeakMap();

/** The scrolls of the books, by rules year and level. Homebrew is no such book. */
function bookScrolls (idx) {
	let found = BOOKS.get(idx);
	if (!found) {
		found = new Map();
		for (const item of idx.items.values()) {
			const level = scrollLevel(item);
			if (level === null) continue;
			const source = idx.sourceById.get(lc(item.source));
			if (!source || source.homebrew) continue;
			const id = `${source.edition}|${level}`;
			if (!found.has(id)) found.set(id, item);
		}
		BOOKS.set(idx, found);
	}
	return found;
}

/**
 * What the text states: {checkDc, saveDc, attack, copyDc}, with null for a number that it does not state. The text
 * is that of the scroll of the same level in the books of the rules year of the character: a character with 2014
 * rules follows the 2014 text, whatever book its scroll is from. Without such a book, the held scroll counts.
 */
export function scrollNumbers (idx, ruleset, item) {
	const paragraphs = plainTexts((bookScrolls(idx).get(`${ruleset}|${scrollLevel(item)}`) || item)?.entries);
	return Object.fromEntries(NUMBERS.map(([name, about, number]) => {
		const found = paragraphs.filter(p => !about || about.test(p)).map(p => number.exec(p)).find(Boolean);
		return [name, found ? Number(found[1]) : null];
	}));
}

// -------------------------------------------------------------------------------------------------
// Copy into a spellbook

/** The 2014 and the 2024 wizard text ask the same for each level of a spell that the wizard copies. */
export const COPY_PER_LEVEL = Object.freeze({hours: 2, gp: 50});

const SCHOOL_CODES = new Map([
	["abjuration", "A"], ["conjuration", "C"], ["divination", "D"], ["enchantment", "E"],
	["evocation", "V"], ["illusion", "I"], ["necromancy", "N"], ["transmutation", "T"],
]);

// The 2014 savant features of the schools halve gold and time. The 2024 ones give free spells instead.
const HALVED = /\bcopy an? (\w+) spell\b[^.]{0,80}?\bhalved\b/i;

/** The coins and the time for the copy of a spell. `features` are the features of the character. */
export function copyCost (spell, features, classKey) {
	const halved = (features || []).some(f => (f.classKey || f.origin?.classKey) === classKey
		&& plainTexts(f.entries).some(text => {
			const school = HALVED.exec(text)?.[1];
			return Boolean(school) && SCHOOL_CODES.get(lc(school)) === spell.school;
		}));
	const factor = spell.level * (halved ? 0.5 : 1);
	return {gp: COPY_PER_LEVEL.gp * factor, hours: COPY_PER_LEVEL.hours * factor, halved};
}

// -------------------------------------------------------------------------------------------------
// One scroll of a character

/**
 * What the sheet shows for a scroll entry. `casters` are the classes with a spell list:
 * {classKey, className, ability, maxLevel, spells (the keys of the whole list), book (the keys in the spellbook, or
 * null)}. `checkBonus(ability)` is {bonus, dice?} of an ability check, `arcana` the same of the Arcana skill, and
 * `usable(spell)` says whether the character can add the spell (sources and rules year).
 * `state`: "none" (no spell chosen), "missing" (the data does not have it), "unreadable" (on no list of a class),
 * "ready" or "check" (above the level that a class with this spell can cast).
 */
export function scrollInfo (idx, {entry, item, casters, ruleset, features, checkBonus, arcana, usable}) {
	const level = scrollLevel(item);
	const numbers = scrollNumbers(idx, ruleset, item);
	const out = {
		level, spell: null, name: null, source: null, state: "none", check: null, copy: null, concentration: false,
		saveDc: numbers.saveDc, attack: numbers.attack,
	};
	const key = typeof entry.spell === "string" ? entry.spell : null;
	if (!key) return out;
	const sp = idx.spells.get(key);
	if (!sp) return {...out, spell: key, state: "missing"};
	// A scroll holds a spell of its own level only.
	if (sp.level !== level) return out;
	const concentration = Array.isArray(sp.duration) && sp.duration.some(d => Boolean(d?.concentration));
	Object.assign(out, {spell: key, name: sp.name, source: sp.source, concentration});
	const lists = casters.filter(c => c.spells.has(key));
	if (!lists.length) return {...out, state: "unreadable"};
	if (lists.some(c => level <= c.maxLevel)) out.state = "ready";
	else {
		// With two such classes, the texts do not say which ability counts. The better one does.
		const [best] = lists.map(c => ({ability: c.ability, ...checkBonus(c.ability)})).sort((a, b) => b.bonus - a.bonus);
		out.state = "check";
		out.check = {...best, dc: numbers.checkDc};
	}
	const wizard = lists.find(c => c.book && level >= 1 && level <= c.maxLevel && !c.book.has(key));
	if (wizard && numbers.copyDc !== null && usable(sp)) {
		const {classKey, className} = wizard;
		out.copy = {classKey, className, dc: numbers.copyDc, ...arcana, ...copyCost(sp, features, classKey)};
	}
	return out;
}

/** Whether a spell is on the list of one of the classes, by their names. */
const isOfClasses = (spell, names) => [...(spell._classes || []), ...(spell._classVariants || [])].some(key => names.includes(key.split("|")[0]));

/** Whether a scroll or another item can hold this spell of the data. */
export const canHold = ({least, most, schools, classes, names}, spell) => spell.level >= least && spell.level <= most
	&& (!names || names.includes(lc(spell.name)))
	&& (!schools || schools.includes(spell.school)) && (!classes || isOfClasses(spell, classes));

/**
 * The spells that a scroll of a level can hold: from the allowed sources, in the version of the rules year. Another item can
 * hold the spells of several levels (`least` to `level`), only those of some schools or classes, or only the ones with these names.
 */
export function scrollSpells (idx, {ruleset, policy, level, least = level, schools = null, classes = null, names = null}) {
	const allowed = makeSourceFilter(policy);
	return [...idx.spells]
		.filter(([, spell]) => canHold({least, most: level, schools, classes, names}, spell) && allowed(spell.source) && spellFitsRuleset(idx, spell, ruleset))
		.map(([key, spell]) => ({key, spell}))
		.sort((a, b) => a.spell.name.localeCompare(b.spell.name));
}

/** Choose the spell of a scroll entry, or remove it (`spell` empty). */
export function setScrollSpell (inventory, entryId, spell) {
	return inventory.map(e => {
		if (e.id !== entryId) return e;
		const {spell: before, ...rest} = e;
		return spell ? {...rest, spell} : rest;
	});
}

/** The inventory with one scroll less of the entry. The last one takes the entry along. null when it is gone. */
function spendScroll (inventory, entryId, spell) {
	const entry = (inventory || []).find(e => e.id === entryId);
	const qty = entry?.qty ?? 1;
	if (!entry || entry.spell !== spell || !(qty >= 1)) return null;
	return qty > 1 ? inventory.map(e => (e.id === entryId ? {...e, qty: qty - 1} : e)) : removeEntries(inventory, [entryId]);
}

/**
 * The character after it read a scroll. The scroll is used up, also after a failed check (`cast` false). A cast
 * spell with concentration starts it. null when the entry does not hold this spell any more.
 */
export function readScroll (char, {entryId, spell, cast, concentration = false}) {
	const inventory = spendScroll(char.inventory, entryId, spell);
	if (!inventory) return null;
	if (!(cast && concentration)) return {...char, inventory};
	const state = structuredClone(char.state || newState());
	setConcentration(state, spell);
	return {...char, inventory, state};
}

/**
 * The character after it tried to copy a scroll into the spellbook. The scroll is destroyed in both cases. The texts
 * do not say what a failed check costs, so the coins are taken only for a spell that is copied. null when the entry
 * does not hold this spell any more, or when the coins are not enough.
 */
export function copyScroll (char, {entryId, spell, classKey, gp, success}) {
	const inventory = spendScroll(char.inventory, entryId, spell);
	if (!inventory) return null;
	if (!success) return {...char, inventory};
	const currency = pay(char.currency, gp * 100);
	if (!currency) return null;
	const copies = char.copiedSpells || {};
	const before = Object.hasOwn(copies, classKey) ? copies[classKey] : [];
	return {...char, inventory, currency, copiedSpells: {...copies, [classKey]: [...new Set([...before, spell])]}};
}
