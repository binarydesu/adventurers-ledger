// The hit points and the damage that a feature gives at a moment, as notes of the sheet. moment-amounts.js reads them.
import {momentAmountsIn} from "../moment-amounts.js";
import {aboutFeature, numbersOf} from "../text-numbers.js";
import {groupOf, isInClassTable, plainName} from "./moment-notes.js";

/** The kinds of text-numbers.js for the amounts. */
const ROW_KINDS = {temp: "temp", heal: "healing", harm: "damage", less: "reduction"};
/** More amounts are a table of effects, and then the text says more than a list. */
const MAX_AMOUNTS = 6;
const ON_HIT = /^(?:on a hit|(?:once |whenever |when |if )[^,]*\b(?:hits?|attacks?)\b)/i;

/**
 * Adds the hit points and the damage that the features give at a moment, such as the temporary hit points of Dark One's
 * Blessing. The dice of the features and the rows of "Actions" come first: what they show gets no note.
 */
export function addAmountNotes (sheet, named) {
	const has = (list, name) => list.some(one => [one.name, one.feature].some(own => own && plainName(own) === plainName(name)));
	const states = (sheet.states || []).filter(({changes, gives}) => (
		[...changes, ...gives].some(({target, kind}) => groupOf(target || kind || "") === "damage")
	));
	/** The attack with the item, or with the natural weapon of the feature, has these dice already. */
	const inAttack = (name, {value, condition}) => sheet.attacks.some(attack => (
		[attack.name, attack.feature].some(own => own && plainName(own) === plainName(name)) && !value.includes(" + ")
			&& (attack.natural || ON_HIT.test(condition || ""))
			&& JSON.stringify([attack.damage, attack.versatile, attack.extra]).includes(value.split(/[ +]/)[0])
	));
	const dealsIt = name => [sheet.hitDamage, sheet.classDice, states].some(list => has(list, name));
	const rows = [...sheet.actions.rows, ...sheet.actions.more].filter(row => !row.spell);
	const inRow = (name, {kind, value}) => rows.filter(row => [row.name, row.from].some(own => own && plainName(own) === plainName(name)))
		.some(row => numbersOf(row.entries, aboutFeature(row, sheet))
			.some(one => one.kind === ROW_KINDS[kind] && one.text.replaceAll(" ", "") === value.split(" ")[0]));
	const known = sheet.rollNotes || [];
	const notes = named.filter(({name}) => !isInClassTable(name)).flatMap(({name, entries, feature}) => {
		const own = momentAmountsIn(entries, aboutFeature(feature, sheet)).filter(note => {
			if (note.kind === "harm" && (dealsIt(name) || inAttack(name, note))) return false;
			return !inRow(name, note) && !known.some(one => one.name === name && one.targets[0] === note.targets[0]);
		});
		return own.length > MAX_AMOUNTS ? [] : own.map(note => ({name, ...note}));
	});
	if (notes.length) sheet.rollNotes = [...known, ...notes];
}
