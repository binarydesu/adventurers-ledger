// The form of an NPC: every field is a text, as the DM types it. A field that the DM leaves alone keeps the stored value
// as it is, so a copy of a monster loses nothing. `npcOf` gives the NPC and the errors at the fields. The messages are the
// ones of the server, because both use the same check.
import {MOVES, SIZE_NAMES} from "../../../shared/monster-stat.js";
import {CONDITIONS, DEFENSES, NPC_LISTS, armorList, commaParts, defenseList, entriesOf, npcEntry, npcStat, parseNpc, typeOf, wordList} from "../../../shared/npc.js";
import {entriesToText, textToEntries} from "../../../shared/npc-text.js";
import {parseDice} from "../../../shared/dice.js";
import {ABILITIES, DAMAGE_TYPES, SKILLS, abilityMod, crToPb, fmtMod} from "../../../shared/util.js";

export const LISTS = Object.keys(NPC_LISTS);
/** The sizes and the challenge ratings for a list to choose from. A copy can have two sizes. */
export const sizeChoices = now => [...new Set([...Object.keys(SIZE_NAMES), now])].filter(Boolean).map(x => [x, x.split(",").map(s => SIZE_NAMES[s]).join(" / ")]);
export const crChoices = now => [...new Set(["0", "1/8", "1/4", "1/2", ...Array.from({length: 30}, (_, i) => String(i + 1)), now])].filter(Boolean);

const str = v => (v == null ? "" : String(v));
/** A number of a field. Text that is no number becomes NaN, and the check refuses it. */
const numberOf = v => (/^\d+$/.test(v.trim()) ? Number(v) : NaN);
const numberOrNull = v => (v.trim() ? numberOf(v) : null);
/** "4" is a bonus of +4. Other texts, such as "+2 plus PB", stay as they are. */
const bonusOf = v => (/^\d+$/.test(v.trim()) ? `+${v.trim()}` : v.trim().replace(/^−/, "-"));
const isDice = v => {
	try {
		return parseDice(v).some(x => x.type === "dice");
	} catch {
		return false;
	}
};

let lastId = 0;
const newId = () => `e${++lastId}`;

/**
 * One trait, action or reaction in the form. `was` is what the stored entry shows, and `links` are the tags of its text.
 * `attack` has the fields of an attack, and then the text is the "Extra" behind its damage.
 */
export function entryForm ({name, entries, attack} = {name: "", entries: []}) {
	const stored = attack ? attack.extra : entries;
	const {text, links} = entriesToText(stored);
	return {id: newId(), name, text, links, was: {text, entries: stored}, attack: attack ? {
		kind: attack.kind, toHit: fmtMod(attack.toHit), reach: str(attack.reach), range: str(attack.range), target: attack.target, damage: attack.damage.map(d => ({...d})),
	} : null};
}

/** The parts of an attack: the field of the form, and its value. */
const ATTACK_PARTS = {
	kind: a => a.kind, toHit: a => (/^[+-]?\d+$/.test(a.toHit.trim().replace("−", "-")) ? Number(a.toHit.replace("−", "-")) : NaN), reach: a => numberOrNull(a.reach),
	range: a => a.range.replace(/\s+|ft\.?$/g, "") || null, target: a => a.target, damage: a => a.damage,
};
function entryOf (e) {
	const entries = e.text === e.was.text ? e.was.entries : textToEntries(e.text, e.links);
	return e.attack ? {name: e.name, attack: {...Object.fromEntries(Object.entries(ATTACK_PARTS).map(([key, value]) => [key, value(e.attack)])), extra: entries}} : {name: e.name, entries};
}

/** The errors of an entry by the name of its field: the id of the entry, or the id with "-reach", "-dice0" and so on. */
function entryErrors (key, e, entry) {
	const errors = {};
	const test = (id, part) => {
		const error = check({[key]: [part]});
		if (error) errors[id] = error;
	};
	if (entry.attack) {
		const empty = {kind: "mw", toHit: 0, damage: [], extra: []};
		test(e.id, {name: e.name, entries: []});
		for (const part of ["toHit", "reach", "range", "target"]) test(`${e.id}-${part}`, {name: "x", attack: {...empty, [part]: entry.attack[part]}});
		entry.attack.damage.forEach((d, i) => test(`${e.id}-dice${i}`, {name: "x", attack: {...empty, damage: [d]}}));
		if (!Object.keys(errors).length) test(`${e.id}-text`, entry);
	} else {
		test(e.id, {name: e.name, entries: []});
		if (!errors[e.id]) test(`${e.id}-text`, entry);
	}
	return errors;
}

/** Attack fields for an entry that is free text. They come from its sentence, or the whole text goes into "Extra". */
export function toAttack (key, e, form) {
	const {attack} = npcEntry(key, entryOf(e));
	if (attack) return {...entryForm({name: e.name, attack}), id: e.id};
	const mod = abilityMod(numberOf(form.str)) || 0;
	return {...e, attack: {kind: "mw", toHit: fmtMod(mod + crToPb(form.cr || null)), reach: "5", range: "", target: "", damage: [{dice: `1d6${mod ? ` ${mod > 0 ? "+" : "-"} ${Math.abs(mod)}` : ""}`, type: "slashing"}]}};
}
/** The sentence of an attack without errors as free text. It comes from the checked attack, as in the stat block. */
export function toText (e, ruleset) {
	const [checked] = parseNpc({name: "x", action: [{...entryOf(e), name: "x"}]}).action;
	return {...entryForm({name: e.name, entries: entriesOf(checked, ruleset)}), id: e.id};
}

/** The form of an NPC. */
export function npcForm (npc) {
	const stat = npcStat(npc);
	return {
		name: npc.name, playersName: npc.playersName || "", token: npc.token || "", note: npc.note,
		size: npc.size.join(","), kind: str(npc.type.type ?? npc.type), tags: (npc.type.tags || []).join(", "), cr: str(npc.cr),
		ac: stat.acText, hp: str(npc.hp.average), hpDice: npc.hp.formula || npc.hp.special || "",
		...Object.fromEntries(MOVES.map(k => [k, npc.speed[k] ? str(npc.speed[k]) : ""])), hover: npc.speed.canHover === true,
		...Object.fromEntries(ABILITIES.flatMap(a => [[a, str(npc[a])], [`${a}Save`, str(npc.save[a])]])),
		skills: Object.entries(npc.skill).map(([key, value]) => ({key, value})),
		senses: stat.senses, passive: str(npc.passive), languages: stat.languages,
		...Object.fromEntries(DEFENSES.map(key => [key, stat[key]])),
		...Object.fromEntries(LISTS.map(key => [key, npc[key].map(entryForm)])),
	};
}

/** The parts of an NPC: which fields of the form they come from, and how. The error of a part shows at its first field. */
const PARTS = [
	{fields: ["name"], value: f => ({name: f.name})},
	{fields: ["playersName"], value: f => ({playersName: f.playersName})},
	{fields: ["token"], value: f => ({token: f.token})},
	{fields: ["note"], value: f => ({note: f.note})},
	{fields: ["size"], value: f => ({size: f.size.split(",").filter(Boolean)})},
	{fields: ["kind", "tags"], value: f => ({type: typeOf(f.kind, commaParts(f.tags))})},
	{fields: ["cr"], value: f => ({cr: f.cr || null})},
	{fields: ["ac"], value: f => ({ac: armorList(f.ac)})},
	{fields: ["hp", "hpDice"], value: f => ({hp: {average: numberOrNull(f.hp), ...(isDice(f.hpDice) ? {formula: f.hpDice} : {special: f.hpDice})}})},
	{fields: ["walk", "fly", "swim", "climb", "burrow", "hover"], value: f => ({speed: {...Object.fromEntries(MOVES.map(k => [k, numberOrNull(f[k]) ?? 0])), canHover: f.hover}})},
	...ABILITIES.map(a => ({fields: [a], value: f => ({[a]: numberOf(f[a])})})),
	{fields: ABILITIES.map(a => `${a}Save`), value: f => ({save: Object.fromEntries(ABILITIES.filter(a => f[`${a}Save`].trim()).map(a => [a, bonusOf(f[`${a}Save`])]))})},
	{fields: ["skills"], value: f => ({skill: Object.fromEntries(f.skills.map(x => [x.key, bonusOf(x.value)]))})},
	{fields: ["senses"], value: f => ({senses: wordList(f.senses)})},
	{fields: ["passive"], value: f => ({passive: numberOrNull(f.passive)})},
	{fields: ["languages"], value: f => ({languages: wordList(f.languages)})},
	...DEFENSES.map(key => ({fields: [key], value: f => ({[key]: defenseList(f[key], key === "conditionImmune" ? CONDITIONS : DAMAGE_TYPES)})})),
];

const check = part => {
	try {
		parseNpc({name: "x", ...part});
		return null;
	} catch (e) {
		return e.message;
	}
};
const same = (a, b, fields) => fields.every(k => JSON.stringify(a[k]) === JSON.stringify(b[k]));

/**
 * The NPC of a form. `base` is the stored NPC, and `start` is its form. An invalid field has a message in `errors` (by the
 * name of the field, or see `entryErrors`), and `npc` keeps the stored value there, so that the preview always shows.
 * `valid` remembers the last valid state of each entry for the same reason.
 * @returns {{npc: object, errors: Record<string, string>}} `errors.all` is about the whole NPC
 */
export function npcOf (form, base, start, valid = new Map()) {
	const errors = {};
	let npc = {...base};
	for (const {fields, value} of PARTS) {
		if (same(form, start, fields)) continue;
		const part = value(form);
		const error = check(part);
		if (error) errors[fields.find(k => form[k] !== start[k])] = error;
		else npc = {...npc, ...part};
	}
	for (const key of LISTS) {
		npc[key] = form[key].flatMap(e => {
			const entry = entryOf(e);
			const wrong = entryErrors(key, e, entry);
			Object.assign(errors, wrong);
			if (!Object.keys(wrong).length) valid.set(e.id, entry);
			return valid.has(e.id) ? [valid.get(e.id)] : [];
		});
	}
	try {
		npc = parseNpc(npc);
	} catch (e) {
		errors.all = e.message;
		npc = base;
	}
	return {npc, errors};
}

/** True when the form has a change that is not stored. */
export const isChanged = (form, start) => JSON.stringify(form) !== JSON.stringify(start);

/** The bonus for a new skill: with proficiency for this challenge rating. */
export function skillBonus (form, key) {
	return fmtMod((abilityMod(numberOf(form[SKILLS[key]] ?? "10")) || 0) + crToPb(form.cr || null));
}

/** The name for a duplicate: "Mira (2)", also from "Mira" or "Mira (1)". */
export function nextName (name, taken, max) {
	const base = name.replace(/ \(\d+\)$/, "");
	for (let n = 2; ; n++) {
		const next = `${base.slice(0, max - ` (${n})`.length)} (${n})`;
		if (!taken.includes(next)) return next;
	}
}
