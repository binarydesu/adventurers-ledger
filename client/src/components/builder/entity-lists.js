// What the large list of a decision shows for each kind of entry: its rows, columns and filters.
import {getSubclassFeature} from "@shared/engine/data-index.js";
import {
	backgroundFeatureColumns, backgroundFeatureRow, featColumns, featFilterDefs, featRow, namedColumns, namedRow,
	optionalFeatureColumns, optionalFeatureFilterDefs, optionalFeatureRow, sourceFilterDefs, spellColumns, spellFilterDefs, spellRow
} from "../FilterList.jsx";
import {optLabel} from "./option-labels.js";

export function subclassEntries (idx, sc) {
	const out = [];
	for (const ref of sc.subclassFeatures || []) {
		const f = getSubclassFeature(idx, ref);
		if (f) out.push({type: "entries", name: `Level ${f.level}: ${f.name}`, entries: f.entries || []});
	}
	return out;
}

const named = kind => ({row: (ent, key) => namedRow(ent, key, kind), columns: namedColumns, filters: sourceFilterDefs});

const LISTS = new Map([
	["spell", {map: "spells", row: spellRow, columns: spellColumns, filters: spellFilterDefs}],
	["feat", {map: "feats", row: featRow, columns: featColumns, filters: featFilterDefs}],
	["optionalfeature", {map: "optionalfeatures", row: optionalFeatureRow, columns: optionalFeatureColumns, filters: optionalFeatureFilterDefs}],
	// The only Decision between backgrounds is the one for the feature.
	["background", {map: "backgrounds", row: (bg, key, option) => backgroundFeatureRow(bg, key, option.gives.name),
		columns: backgroundFeatureColumns, filters: sourceFilterDefs}],
	["subclass", {map: "subclasses", ...named("subclass")}],
	["race", {map: "races", ...named("race")}],
	["subrace", {map: "subraces", ...named("subrace")}],
]);

/** The kinds that have a large list with search and filters. */
export const LIST_KINDS = new Set(LISTS.keys());

export const listOf = kind => LISTS.get(kind) || LISTS.get("optionalfeature");

/** The entry behind an option, as the list and its details show it. */
export function lookupEntity (idx, kind, key) {
	const ent = idx[LISTS.get(kind)?.map]?.get(key) || null;
	if (ent && kind === "subclass") return {...ent, entries: subclassEntries(idx, ent)};
	return ent;
}

/** The name of a chosen option. A background feature also names its background. */
export function chosenName (option, t) {
	const name = optLabel(option, t);
	return option.entity?.kind === "background" ? `${option.gives.name} (${name})` : name;
}
