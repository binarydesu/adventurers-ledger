// The saving throws that a feature makes others roll, as notes of the sheet. moment-saves.js reads them.
import {usualDcIn, momentSavesIn} from "../moment-saves.js";
import {aboutFeature, numbersOf} from "../text-numbers.js";
import {plainName} from "./moment-notes.js";

/** More saving throws are a table of effects, and then the text says more than a list. */
const MAX_SAVES = 6;

/** The DC that a feature gives for all others of its class, such as the one of the maneuvers: key of the class -> DC. */
function usualDcs (named, sheet) {
	const found = new Map();
	for (const {entries, feature} of named) {
		const about = aboutFeature(feature, sheet);
		const dc = about.classKey && usualDcIn(entries, about);
		// With two of them, nobody knows which one counts.
		if (dc) found.set(about.classKey, found.has(about.classKey) && found.get(about.classKey) !== dc ? null : dc);
	}
	return found;
}

/** Adds the DC of the saving throws to `rollNotes`. A feature with a row in "Actions" that shows the DC gets no note. */
export function addSaveNotes (sheet, named) {
	const usual = usualDcs(named, sheet);
	const rows = [...sheet.actions.rows, ...sheet.actions.more].filter(row => !row.spell);
	const inRow = (name, dc) => rows.filter(row => [row.name, row.from].some(own => own && plainName(own) === plainName(name)))
		.some(row => numbersOf(row.entries, aboutFeature(row, sheet)).some(({kind, text}) => kind === "dc" && dc === text));
	const notes = named.flatMap(({name, entries, feature}) => {
		const about = aboutFeature(feature, sheet);
		const own = momentSavesIn(entries, about, usual.get(about.classKey)).filter(({value}) => !inRow(name, value.split(" ").at(-1)));
		return own.length > MAX_SAVES ? [] : own.map(note => ({name, ...note}));
	});
	if (notes.length) sheet.rollNotes = [...sheet.rollNotes || [], ...notes];
}
