// The texts of the options of a Choice, and the parts that they stand in.
import {capital} from "@shared/util.js";

const GROUPS = ["skill", "tool", "standard", "exotic", "rare", "other", "homebrew"];

/** Option text: translated when the engine gives a key (skills, sizes), else the data name. */
export function optLabel (o, t) {
	const label = o?.labelKey ? t(o.labelKey, {fallback: o.label}) : o?.label;
	// Data and homebrew can have a name with a small first letter. Only the display changes.
	return label && capital(label);
}

/**
 * The options in their parts, such as standard and rare languages: [{id, label, options, source}]. One part needs no
 * label. `source` is the book of a part with a label whose options are all from this book. In a part that mixes books,
 * `source` is null and each option names its own book.
 */
export function optionGroups (options, t) {
	const groups = GROUPS.map(id => ({id, options: options.filter(o => o.group === id)})).filter(g => g.options.length);
	if (groups.length < 2) return [{id: "all", label: null, options}];
	const onlyBook = list => (list.every(o => o.source === list[0].source) ? list[0].source || null : null);
	return groups.map(g => ({
		...g, source: onlyBook(g.options),
		label: t(g.options.some(o => o.ask) ? "choice.group.ask" : `choice.group.${g.id}`, {group: t(`choice.group.${g.id}`)})
	}));
}
