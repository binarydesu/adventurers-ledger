// Items that hold one spell of the choice of the DM or the player, besides the spell scrolls: an Enspelled Staff, a Spellwrought
// Tattoo, a spell gem. The entry of the inventory has the spell (`entry.spell`), as the one of a scroll. While the item is in
// use, the character casts it from the item like its other spells.
import {numberOf} from "./number-words.js";
import {canHold, scrollLevel} from "./scrolls.js";
import {allTexts, plainTexts} from "./feature-text.js";
import {lc} from "../util.js";

const HOLDS = "(?:bound into this [a-z]+ is|contains?|holds?|stores?)";
/** "Bound into this staff is a level 3 spell", "contains a single 1st level spell", "contains the essence of a level 1-3 spell" */
const ONE_SPELL = new RegExp(`\\b${HOLDS} (?:the essence of )?(?:an?|one|a single) `
	+ "(?:(?<cantrip>cantrip)|level (?<level>\\d)(?:-(?<upper>\\d))? spell|(?<ordinal>\\d)(?:st|nd|rd|th)[- ]level spell)\\b", "i");
/** "can store one spell of up to 5th level", "can store up to 8th level spells" */
const UP_TO = new RegExp(`\\b${HOLDS} (?:one |a )?(?:spells? of )?up to (?<level>\\d)(?:st|nd|rd|th)[- ]level\\b`, "i");
/** "you can choose one 1st-level spell from the bard or cleric spell list. Before you finish your next long rest, you can cast the chosen spell once" */
const FROM_LISTS = new RegExp("\\byou can choose (?:an?|one) (?:(?<cantrip>cantrip)|level (?<level>\\d) spell|(?<ordinal>\\d)(?:st|nd|rd|th)[- ]level spell) "
	+ "from the (?<lists>[a-z]+(?:(?:, |,? or )[a-z]+){0,5}) spell list\\b", "i");
const ONCE_A_REST = /\bbefore you finish your next long rest, you can cast the chosen spell once\b/i;
const COST = /\bexpend (an?|one|two|three|\d) charges? to cast (?:its|the|that) spell\b|\bto cast a spell from the [a-z]+, you must expend (an?|one|two|three|\d) charges?\b/i;
/** "pray to one of the gods listed on the table and store the listed spell in the helm": a table has the spells. */
const LISTED = /\bstore the listed spell in the [a-z]+\b/i;
/** "When you finish a long rest, choose a spell from any class list. You know the chosen spell and can cast it with your spell slots" */
const FROM_ANY_LIST = /\bchoose a spell from any class list\b/i;
const MOST = 9;
/** The schools in the link to the list of spells: {@filter Abjuration or Illusion|spells|school=A;I|level=1} */
const SCHOOLS = /\{@filter [^{}]{0,200}\|spells\|[^{}]{0,200}\bschool=([A-Z](?:;[A-Z])*)/;
const known = new WeakMap();

/** What an item holds: {least, most, charges, schools, classes?, names?, isOnceARest?}, or null. `names` are the only spells that it can hold. */
export function spellHolder (item) {
	if (!Array.isArray(item?.entries) || scrollLevel(item) !== null) return null;
	if (!known.has(item)) known.set(item, readHolder(item.entries));
	return known.get(item);
}

/** The levels of the spell: {least, most}, or null. */
function levelsIn (find) {
	const one = (find(ONE_SPELL) || find(FROM_LISTS))?.groups;
	if (one) {
		const level = one.cantrip ? 0 : Number(one.level || one.ordinal);
		return {least: level, most: Number(one.upper || level)};
	}
	if (find(LISTED) || find(FROM_ANY_LIST)) return {least: 0, most: MOST};
	const upTo = find(UP_TO)?.groups;
	return upTo ? {least: 0, most: Number(upTo.level)} : null;
}

/** The spells in the rows of the tables of a text, in lower case. */
const spellsInTables = entries => entries.filter(entry => entry?.type === "table" && Array.isArray(entry.rows))
	.flatMap(({rows}) => allTexts(rows)).flatMap(text => [...text.matchAll(/\{@spell ([^{}|]{1,80})/g)].map(([, name]) => lc(name)));

function readHolder (entries) {
	const texts = plainTexts(entries);
	const find = form => texts.map(text => form.exec(text)).find(Boolean);
	const levels = levelsIn(find);
	if (!levels) return null;
	const names = find(LISTED) ? spellsInTables(entries) : null;
	if (names && !names.length) return null;
	const count = find(COST)?.slice(1).find(Boolean);
	const schools = allTexts(entries).map(text => SCHOOLS.exec(text)?.[1]).find(Boolean);
	const lists = find(ONE_SPELL) ? null : find(FROM_LISTS)?.groups.lists;
	return {
		...levels, charges: count ? /^an?$/i.test(count) ? 1 : numberOf(count) : null, schools: schools ? schools.split(";") : null,
		...(names ? {names} : {}),
		...(lists ? {classes: lc(lists).split(/, or |, | or /), isOnceARest: Boolean(find(ONCE_A_REST))} : {}),
	};
}

/** The spell of an entry in the form of the field `attachedSpells`, or null. */
export function heldSpell (entry, item, findSpell) {
	const holder = typeof entry.spell === "string" ? spellHolder(item) : null;
	const spell = holder && findSpell(entry.spell);
	if (!spell || !canHold(holder, spell)) return null;
	if (holder.charges) return {charges: {[holder.charges]: [entry.spell]}};
	return holder.isOnceARest ? {daily: {1: [entry.spell]}} : {other: [entry.spell]};
}

/** What the sheet shows for such an item, in the form of `scrollInfo`. `numbers` are the ones of its spells: {dc, attack}. */
export function holderInfo (entry, item, findSpell, numbers) {
	const holder = spellHolder(item);
	if (!holder) return null;
	const key = typeof entry.spell === "string" ? entry.spell : null;
	const spell = key && findSpell(key);
	const state = !key || (spell && !canHold(holder, spell)) ? "none" : spell ? "held" : "missing";
	const isShown = state === "held";
	return {
		level: holder.most, least: holder.least, schools: holder.schools, classes: holder.classes || null, names: holder.names || null, isHolder: true,
		spell: state === "none" ? null : key, name: isShown ? spell.name : null,
		source: isShown ? spell.source : null, state, check: null, copy: null, concentration: false, saveDc: numbers.dc ?? null, attack: numbers.attack ?? null,
	};
}
