// The monster browser (companions and Wild Shape forms): the entries of the server list, the rows and filters of
// the list, and the filters that match the Wild Shape limits. Plain functions without React code, so tests can
// run them. Monster data is untrusted (homebrew), so every value is checked here again.

import {entKey, crToNumber} from "../../../shared/util.js";
import {wildShapeFilters} from "../../../shared/engine/companions.js";
import {makeSourceFilter} from "../../../shared/engine/sources.js";

/** The CR filter value of a monster without a challenge rating. */
export const NO_CR = "none";

const SIZES = new Map([["T", "Tiny"], ["S", "Small"], ["M", "Medium"], ["L", "Large"], ["H", "Huge"], ["G", "Gargantuan"], ["V", "Varies"]]);
const SIZE_ORDER = [...SIZES.keys()];
const MOVE_LETTERS = new Map([["f", "fly"], ["s", "swim"], ["c", "climb"], ["b", "burrow"]]);

const isText = v => typeof v === "string";
const capitalize = s => (s ? s[0].toUpperCase() + s.slice(1) : "");

/**
 * The answer of /api/data/monsters?list=1 as entries: {k, name, source, cr, crNum, type, sizes, hp, speed, places?,
 * treasure?, named?, legendary?}.
 * The row format is described at monsterListRows (server/data/monster-stat.js). `speed` has only the ways to
 * move besides walking, so that formProblems can read it.
 */
export function decodeMonsterList (payload) {
	const out = [];
	for (const row of Array.isArray(payload?.monsters) ? payload.monsters : []) {
		if (!Array.isArray(row)) continue;
		const [name, source, cr, sizes, type, hp, move, key, places, treasure, marks] = row;
		if (!isText(name) || !name || !isText(source) || !source) continue;
		out.push({
			k: isText(key) ? key : entKey(name, source),
			name,
			source,
			cr: isText(cr) ? cr : null,
			crNum: crToNumber(isText(cr) ? cr : null),
			type: Array.isArray(type) ? type.filter(isText) : isText(type) ? type : "",
			sizes: isText(sizes) ? [...sizes].filter(s => SIZES.has(s)) : [],
			hp: Number.isFinite(hp) ? hp : null,
			speed: Object.fromEntries([...(isText(move) ? move : "")].filter(c => MOVE_LETTERS.has(c)).map(c => [MOVE_LETTERS.get(c), true])),
			// Only where the data has it: the places of the monster, its treasure, and whether it is a single person or legendary.
			...(Array.isArray(places) && places.length ? {places: places.filter(isText)} : {}),
			...(Array.isArray(treasure) && treasure.length ? {treasure: treasure.filter(isText)} : {}),
			...(isText(marks) && marks.includes("n") ? {named: true} : {}),
			...(isText(marks) && marks.includes("l") ? {legendary: true} : {}),
		});
	}
	return out;
}

/** The monsters from the sources that a party or a character allows, as in the lists of spells and items. */
export function allowedMonsters (entries, policy) {
	const allowed = makeSourceFilter(policy);
	return entries.filter(m => allowed(m.source));
}

/** One entry as a row of FilterList. `sub` is the line below the name when a narrow list hides type and size. */
export function monsterRow (entry) {
	const types = [entry.type].flat().filter(Boolean);
	const type = capitalize(types.join(" or "));
	const size = entry.sizes.map(s => SIZES.get(s)).join("/");
	const rank = entry.sizes.length ? SIZE_ORDER.indexOf(entry.sizes[0]) + (entry.sizes.length - 1) / 10 : SIZE_ORDER.length;
	return {
		key: entry.k,
		name: entry.name,
		entry,
		values: {cr: entry.cr ?? NO_CR, type: types, size: entry.sizes, move: Object.keys(entry.speed), source: entry.source},
		cells: {name: entry.name, cr: entry.cr ?? "—", type, size, source: entry.source},
		// A monster without CR comes after all others.
		sort: {name: entry.name, cr: entry.cr == null ? 10000 : entry.crNum, type, size: rank, source: entry.source},
		sub: [size, type.toLowerCase()].filter(Boolean).join(" "),
	};
}

export function monsterColumns (t) {
	return [
		{id: "name", label: t("filter.col.name")},
		{id: "cr", label: t("comp.cr"), className: "num"},
		{id: "type", label: t("filter.col.type")},
		{id: "size", label: t("comp.col.size")},
		{id: "source", label: t("filter.col.source")},
	];
}

/** The filter groups of the list. `preset` is a filter state: its values stay options, also when no row has them. */
export function monsterFilterDefs (rows, t, preset = null) {
	const present = id => [...new Set(rows.flatMap(r => r.values[id]).concat(Object.keys(preset?.[id] || {})))];
	const crRank = v => (v === NO_CR ? Infinity : crToNumber(v));
	const options = (values, label = v => v) => values.map(v => ({value: v, label: label(v)}));
	return [
		{id: "cr", label: t("comp.cr"), options: options(present("cr").sort((a, b) => crRank(a) - crRank(b)), v => (v === NO_CR ? t("comp.noCr") : v))},
		{id: "type", label: t("filter.type"), options: options(present("type").sort((a, b) => a.localeCompare(b)), capitalize)},
		{id: "size", label: t("comp.col.size"), options: options(present("size").sort((a, b) => SIZE_ORDER.indexOf(a) - SIZE_ORDER.indexOf(b)), v => SIZES.get(v) || v)},
		{id: "move", label: t("comp.filter.movement"), options: options([...MOVE_LETTERS.values()], v => t(`comp.move.${v}`))},
		{id: "source", label: t("filter.source"), options: options(present("source").sort((a, b) => a.localeCompare(b)))},
	];
}

/**
 * The filter state that matches the Wild Shape limits of a druid level: it shows exactly the entries for which
 * formProblems(entry, info) is empty. So a monster without CR counts as CR 0.
 */
export function wildShapePreset (info, entries) {
	const limits = wildShapeFilters(info);
	const preset = {type: {[limits.type]: "in"}};
	if (limits.maxCr != null) {
		const max = crToNumber(limits.maxCr);
		const allowed = new Set(entries.filter(m => m.crNum <= max).map(m => m.cr ?? NO_CR));
		// With no value at all, the CR group would not filter.
		if (!allowed.size) allowed.add(limits.maxCr);
		preset.cr = Object.fromEntries([...allowed].map(v => [v, "in"]));
	}
	const move = {...(limits.noFly ? {fly: "out"} : {}), ...(limits.noSwim ? {swim: "out"} : {})};
	if (Object.keys(move).length) preset.move = move;
	return preset;
}
