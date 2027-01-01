// The monster browser (companions and Wild Shape forms): the entries of the server list, the rows and filters of
// the list, and the filters that match the Wild Shape limits. Plain functions without React code, so tests can
// run them. Monster data is untrusted (homebrew), so every value is checked here again.

import {rangeGroup} from "./filter-logic.js";
import {entKey, crToNumber} from "../../../shared/util.js";
import {wildShapeFilters} from "../../../shared/engine/companions.js";
import {makeSourceFilter} from "../../../shared/engine/sources.js";

const SIZES = new Map([["T", "Tiny"], ["S", "Small"], ["M", "Medium"], ["L", "Large"], ["H", "Huge"], ["G", "Gargantuan"], ["V", "Varies"]]);
const SIZE_ORDER = [...SIZES.keys()];
const CR_FRACTIONS = new Map([[0.125, "1/8"], [0.25, "1/4"], [0.5, "1/2"]]);
const MOVE_LETTERS = new Map([["f", "fly"], ["s", "swim"], ["c", "climb"], ["b", "burrow"]]);

const isText = v => typeof v === "string";
const capitalize = s => (s ? s[0].toUpperCase() + s.slice(1) : "");

/** The filter groups of single words, in the order of the 5etools bestiary. `folded` ones start closed. */
const TAG_GROUPS = [
	["tag", true], ["family", true], ["place"], ["vulnerable", true], ["resist", true], ["immune", true], ["conditionImmune", true], ["trait", true],
	["action", true], ["misc"], ["casting", true],
	["size"], ["move"], ["alignment", true], ["save", true], ["skill", true], ["sense", true], ["language", true], ["damage", true],
	["condition", true], ["forced", true], ["treasure", true],
];
const ABILITY_KEYS = ["str", "dex", "con", "int", "wis", "cha"];
const NUMBERS = ["ac", "passive", "fastest", ...ABILITY_KEYS];

/**
 * What the filters know besides the row: {numbers: {ac, passive, ...}, tags: {group: [words]}}. The format is described
 * at monsterListAnswer (server/data/monster-stat.js).
 */
function decodeDetails (detail, words) {
	const list = Array.isArray(detail) ? detail : [];
	const numbers = Object.fromEntries(NUMBERS.map((key, i) => [key, Number.isFinite(list[i]) ? list[i] : null]));
	const tags = {};
	for (const id of list.slice(NUMBERS.length)) {
		const word = Array.isArray(words) ? words[id] : null;
		const at = isText(word) ? word.indexOf(":") : -1;
		const group = at > 0 ? word.slice(0, at) : null;
		if (TAG_GROUPS.some(([g]) => g === group)) (tags[group] ||= []).push(word.slice(at + 1));
	}
	return {numbers, tags};
}

/**
 * The answer of /api/data/monsters?list=1 as entries: {k, name, source, cr, crNum, type, sizes, hp, speed, numbers,
 * tags, places?, treasure?, named?, legendary?, rules?, xp?}. `xp` is there only when the monster has its own points.
 * The row format is described at monsterListRows (server/data/monster-stat.js). `speed` has only the ways to
 * move besides walking, so that formProblems can read it.
 */
export function decodeMonsterList (payload) {
	const out = [];
	for (const [i, row] of (Array.isArray(payload?.monsters) ? payload.monsters : []).entries()) {
		if (!Array.isArray(row)) continue;
		const [name, source, cr, sizes, type, hp, move, key, places, treasure, marks, xp] = row;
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
			...decodeDetails(payload.details?.[i], payload.tags),
			// Only where the data has it: the places of the monster, its treasure, and whether it is a single person or legendary.
			...(Array.isArray(places) && places.length ? {places: places.filter(isText)} : {}),
			...(Array.isArray(treasure) && treasure.length ? {treasure: treasure.filter(isText)} : {}),
			...(isText(marks) && marks.includes("n") ? {named: true} : {}),
			...(isText(marks) && marks.includes("l") ? {legendary: true} : {}),
			...(isText(marks) && marks.includes("o") ? {rules: "2014"} : {}),
			...(isText(marks) && marks.includes("w") ? {rules: "2024"} : {}),
			...(Number.isFinite(xp) && xp >= 0 ? {xp} : {}),
		});
	}
	return out;
}

/** The source of an NPC in the lists. It is the label too. */
export const NPC_SOURCE = "NPC";

/** The type of an NPC without its tags: "humanoid" for "humanoid (elf, wizard)". */
export const npcType = npc => npc.type.replace(/ \(.*$/, "").toLowerCase();

/** An NPC of the DM (a row of /api/npcs) as an entry of the monster browser. */
export function npcListEntry (npc) {
	const sizes = npc.size.split(" or ");
	return {
		k: npc.id, npcId: npc.id, name: npc.name, source: NPC_SOURCE, cr: npc.cr, crNum: crToNumber(npc.cr), type: npcType(npc),
		sizes: SIZE_ORDER.filter(s => sizes.includes(SIZES.get(s))), hp: npc.hp, speed: {}, numbers: {ac: npc.ac}, tags: {},
	};
}

/** The monsters from the sources that a party or a character allows, as in the lists of spells and items. */
export function allowedMonsters (entries, policy) {
	const allowed = makeSourceFilter(policy);
	return entries.filter(m => allowed(m.source));
}

/** The word in the group "Miscellaneous" for a monster without a challenge rating. */
export const NO_CR = "No challenge rating";

/**
 * One entry as a row of FilterList. `sub` is the line below the name when a narrow list hides type and size. `familiars` are
 * the keys of monsters that count as a familiar without the mark of the data.
 */
export function monsterRow (entry, familiars = null) {
	const types = [entry.type].flat().filter(Boolean);
	const type = capitalize(types.join(" or "));
	const size = entry.sizes.map(s => SIZES.get(s)).join("/");
	const rank = entry.sizes.length ? SIZE_ORDER.indexOf(entry.sizes[0]) + (entry.sizes.length - 1) / 10 : SIZE_ORDER.length;
	return {
		key: entry.k,
		name: entry.name,
		entry,
		// A monster without CR counts as CR 0, as for the limits of Wild Shape.
		values: {
			cr: entry.crNum, type: types, size: entry.sizes, move: Object.keys(entry.speed), source: entry.source, hp: entry.hp,
			...entry.numbers, ...entry.tags,
			misc: [...(entry.tags?.misc || []), ...(entry.cr == null ? [NO_CR] : []), ...(familiars?.has(entry.k) ? [FAMILIAR] : [])],
			place: entry.places || [], treasure: entry.treasure || [],
		},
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

/** The i18n key of the title of a filter group of tags. */
function tagTitle (id) {
	if (id === "size") return "comp.col.size";
	return id === "move" ? "comp.filter.movement" : `comp.filter.${id}`;
}

/**
 * The filter groups of the list, as on the bestiary page of 5etools. A group without a value in the rows stays out. `preset`
 * is a filter state: its values stay options, also when no row has them.
 */
export function monsterFilterDefs (rows, t, preset = null) {
	const seen = new Map(); // group -> its values
	for (const id of ["cr", "type", "source", ...TAG_GROUPS.map(([g]) => g)]) {
		const set = new Set();
		for (const r of rows) for (const v of [r.values[id]].flat()) if (v != null && v !== "") set.add(v);
		seen.set(id, set);
	}
	for (const [id, picked] of Object.entries(preset || {})) for (const [k, v] of Object.entries(picked)) seen.get(id)?.add(typeof v === "number" ? v : k);
	const text = v => t(`abilityShort.${v}`);
	const LABELS = {size: v => SIZES.get(v) || v, move: v => t(`comp.move.${v}`), save: text, forced: text};
	const ORDERS = {
		size: SIZE_ORDER, move: [...MOVE_LETTERS.values()], save: ABILITY_KEYS, forced: ABILITY_KEYS,
		alignment: ["lawful", "neutral", "chaotic", "good", "evil", "unaligned", "any"],
	};
	const group = (id, label, folded = false) => {
		const rank = v => (ORDERS[id] ? ORDERS[id].indexOf(v) : 0);
		const values = [...(id === "move" ? ORDERS.move : seen.get(id))].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
		const labelOf = v => LABELS[id]?.(v) ?? (id === "source" ? v : capitalize(v));
		return values.length ? [{id, label, folded, options: values.map(v => ({value: v, label: labelOf(v)}))}] : [];
	};
	const names = new Map(rows.map(r => [r.entry.crNum, r.entry.cr]).filter(([, cr]) => cr != null));
	const crs = [...seen.get("cr")].sort((a, b) => a - b).map(n => ({value: n, label: names.get(n) ?? CR_FRACTIONS.get(n) ?? String(n)}));
	const number = (id, label, folded = false) => rangeGroup(rows, id, label, {folded});
	return [
		...(crs.length ? [{id: "cr", label: t("comp.cr"), kind: "range", options: crs, steps: crs.map(o => o.value)}] : []),
		...group("type", t("filter.type")),
		...["ac", "hp"].flatMap(id => number(id, t(`comp.filter.${id}`))),
		...TAG_GROUPS.flatMap(([id, folded]) => group(id, t(tagTitle(id)), folded)),
		...["passive", "fastest"].flatMap(id => number(id, t(`comp.filter.${id}`), true)),
		...ABILITY_KEYS.flatMap(a => number(a, t(`ability.${a}`), true)),
		...group("source", t("filter.source")),
	];
}

/**
 * The filter state that matches the Wild Shape limits of a druid level: it shows exactly the entries for which
 * formProblems(entry, info) is empty. So a monster without CR counts as CR 0.
 */
export function wildShapePreset (info) {
	const limits = wildShapeFilters(info);
	const preset = {type: {[limits.type]: "in"}};
	if (limits.maxCr != null) preset.cr = {to: crToNumber(limits.maxCr)};
	const move = {...(limits.noFly ? {fly: "out"} : {}), ...(limits.noSwim ? {swim: "out"} : {})};
	if (Object.keys(move).length) preset.move = move;
	return preset;
}

/** The word in the group "Miscellaneous" for a form of a familiar. */
export const FAMILIAR = "Familiar";

/**
 * The keys of the monsters that the features of a character name as further forms of a familiar, such as Pact of the Chain.
 * The data does not mark all of them as a familiar.
 */
export function familiarForms (features) {
	const texts = (features || []).map(f => JSON.stringify(f.entries || "")).filter(text => /\bfind familiar\b/i.test(text));
	const links = texts.flatMap(text => [...text.matchAll(/\{@creature ([^{}|]+)(?:\|([^{}|]*))?/g)]);
	return new Set(links.map(([, name, source]) => entKey(name.trim(), source?.trim() || "MM")));
}

/**
 * The filter state with the forms that a familiar can take. In the 2014 rules, these are the marked monsters. In the 2024
 * rules, the spell takes each beast of CR 0. Who has `forms` of a feature gets the marked ones in these rules too.
 */
export function familiarPreset (ruleset, forms) {
	if (ruleset !== "2024" || forms.size) return {misc: {[FAMILIAR]: "in"}};
	return {type: {beast: "in"}, cr: {to: 0}, misc: {Swarm: "out", [NO_CR]: "out"}};
}
