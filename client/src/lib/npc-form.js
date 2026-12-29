// The form of an NPC: every field is a text, as the DM types it. A field that the DM leaves alone keeps the stored value
// as it is, so a copy of a monster loses nothing. `npcOf` gives the NPC and the errors at the fields. The messages are the
// ones of the server, because both use the same check. A value that the app computes is in `own` only when the DM has
// overwritten it (shared/npc/npc-values.js). `computedTexts` gives the text of the other ones.
import {MOVES} from "../../../shared/monster-stat.js";
import {DEFENSES, NPC_LISTS, armorList, checkHitDice, commaParts, defenseList, entriesOf, npcEntry, npcStat, parseNpc, typeOf,
	wordList} from "../../../shared/npc/npc.js";
import {entriesToText, textToEntries} from "../../../shared/npc/npc-text.js";
import {canCompute, computedValue, hitDiceCount, valueKeys, valueOf} from "../../../shared/npc/npc-values.js";
import {parseDice} from "../../../shared/dice.js";
import {ABILITIES, CONDITIONS, DAMAGE_TYPES, abilityMod, fmtMod, SIZE_NAMES} from "../../../shared/util.js";

export const LISTS = Object.keys(NPC_LISTS);
/** The sizes and the challenge ratings for a list to choose from. A copy can have two sizes. */
export const sizeChoices = now => [...new Set([...Object.keys(SIZE_NAMES), now])].filter(Boolean)
	.map(x => [x, x.split(",").map(s => SIZE_NAMES[s]).join(" / ")]);
export const crChoices = now => [...new Set(["0", "1/8", "1/4", "1/2", ...Array.from({length: 30}, (_, i) => String(i + 1)), now])].filter(Boolean);

const str = v => (v == null ? "" : String(v));
/** A number of a field. Text that is no number becomes NaN, and the check refuses it. */
const numberOf = v => (/^\d+$/.test(v.trim()) ? Number(v) : NaN);
const numberOrNull = v => (v.trim() ? numberOf(v) : null);
/** "4" is a bonus of +4. Other texts, such as "+2 plus PB", stay as they are. */
const bonusOf = v => (/^\d+$/.test(v.trim()) ? `+${v.trim()}` : v.trim().replace(/^−/, "-"));
const signedNumber = v => (/^[+-]?\d+$/.test(v.trim().replace("−", "-")) ? Number(v.trim().replace("−", "-")) : NaN);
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
		kind: attack.kind, toHit: fmtMod(attack.toHit), reach: str(attack.reach), range: str(attack.range), target: attack.target,
		damage: attack.damage.map(d => ({...d})), ability: attack.ability,
	} : null};
}

/** The parts of an attack: the field of the form, and its value. */
const ATTACK_PARTS = {
	kind: a => a.kind, toHit: a => signedNumber(a.toHit), reach: a => numberOrNull(a.reach),
	range: a => a.range.replace(/\s+|ft\.?$/g, "") || null, target: a => a.target, damage: a => a.damage, ability: a => a.ability,
};
function entryOf (e) {
	const entries = e.text === e.was.text ? e.was.entries : textToEntries(e.text, e.links);
	if (!e.attack) return {name: e.name, entries};
	const parts = Object.fromEntries(Object.entries(ATTACK_PARTS).map(([key, value]) => [key, value(e.attack)]));
	return {name: e.name, attack: {...parts, extra: entries}};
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
export function toAttack (key, e, npc) {
	const {attack} = npcEntry(key, entryOf(e));
	if (attack) return {...entryForm({name: e.name, attack}), id: e.id};
	const mod = abilityMod(npc.str);
	const bonus = mod ? ` ${mod > 0 ? "+" : "-"} ${Math.abs(mod)}` : "";
	const damage = [{dice: `1d6${bonus}`, type: "slashing"}];
	return {...e, attack: {kind: "mw", toHit: fmtMod(mod + npc.pb), reach: "5", range: "", target: "", damage}};
}
/** The sentence of an attack without errors as free text. It comes from the checked attack, as in the stat block. */
export function toText (e, ruleset) {
	const [checked] = parseNpc({name: "x", action: [{...entryOf(e), name: "x"}]}).action;
	return {...entryForm({name: e.name, entries: entriesOf(checked, ruleset)}), id: e.id};
}

// --- The computed values --------------------------------------------------------------------------------

const BONUSES = ["pb", "initiative"];
const valueText = (key, value) => (value == null ? "" : BONUSES.includes(key) ? fmtMod(value) : str(value).replace(/^-/, "−"));
/** The text of a value as the NPC stores it. */
const READ = {
	__proto__: null, pb: signedNumber, initiative: signedNumber, passive: numberOrNull, hp: numberOrNull,
	hpDice: v => (isDice(v) ? {formula: v} : {special: v}),
};

/** The texts of all values of an NPC by their key. A save without proficiency is the plain modifier. */
export const computedTexts = npc => Object.fromEntries(valueKeys(npc).map(key => {
	const value = valueOf(npc, key) ?? (key.startsWith("save.") ? computedValue(npc, key) : null);
	return [key, valueText(key, value)];
}));

const sorted = own => Object.fromEntries(Object.entries(own).sort(([a], [b]) => (a < b ? -1 : 1)));
/** The part of the form that changes when the DM types into a value, or takes the computed value back. */
export const overwrite = (form, key, text) => ({
	own: sorted({...form.own, [key]: text}),
	...(key === "hpDice" && hitDiceCount(text) ? {dice: str(hitDiceCount(text))} : {}),
});
export const takeBack = (form, key) => ({own: Object.fromEntries(Object.entries(form.own).filter(([k]) => k !== key))});
/** The number of overwritten values that the DM can take back. */
export const ownCount = form => Object.keys(form.own).filter(canCompute).length;

/** The form of an NPC. */
export function npcForm (npc) {
	const stat = npcStat(npc);
	return {
		name: npc.name, playersName: npc.playersName || "", token: npc.token || "", note: npc.note, ruleset: npc.ruleset, sidekick: npc.sidekick,
		size: npc.size.join(","), kind: str(npc.type.type ?? npc.type), tags: (npc.type.tags || []).join(", "), cr: str(npc.cr),
		ac: stat.acText, dice: str(hitDiceCount(npc.hp.formula)),
		...Object.fromEntries(MOVES.map(k => [k, npc.speed[k] ? str(npc.speed[k]) : ""])), hover: npc.speed.canHover === true,
		...Object.fromEntries(ABILITIES.map(a => [a, str(npc[a])])),
		saves: Object.keys(npc.prof.save), skills: Object.keys(npc.skill).map(key => ({key, level: npc.prof.skill[key] || 1})), initiative: npc.prof.initiative,
		own: sorted(Object.fromEntries(npc.own.map(key => [key, valueText(key, valueOf(npc, key))]))),
		senses: stat.senses, languages: stat.languages,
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
	{fields: ["ruleset"], value: f => ({ruleset: f.ruleset})},
	{fields: ["sidekick"], value: f => ({sidekick: f.sidekick})},
	{fields: ["size"], value: f => ({size: f.size.split(",").filter(Boolean)})},
	{fields: ["kind", "tags"], value: f => ({type: typeOf(f.kind, commaParts(f.tags))})},
	{fields: ["cr"], value: f => ({cr: f.cr || null})},
	{fields: ["ac"], value: f => ({ac: armorList(f.ac)})},
	{
		fields: ["walk", "fly", "swim", "climb", "burrow", "hover"],
		value: f => ({speed: {...Object.fromEntries(MOVES.map(k => [k, numberOrNull(f[k]) ?? 0])), canHover: f.hover}}),
	},
	...ABILITIES.map(a => ({fields: [a], value: f => ({[a]: numberOf(f[a])})})),
	{fields: ["senses"], value: f => ({senses: wordList(f.senses)})},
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
/** The part of an NPC with this overwritten value. */
const partOf = (key, value) => {
	const [kind, name] = key.split(".");
	const part = name ? {[kind]: {[name]: value}} : kind === "hp" ? {hp: {average: value}} : kind === "hpDice" ? {hp: value} : {[kind]: value};
	return {...part, own: [key]};
};

/** The proficiencies and the overwritten values of a form. A wrong one stays as it was, and has a message in `errors`. */
function valuesOf (form, base, start, errors) {
	const prof = {
		save: Object.fromEntries(form.saves.map(a => [a, 1])),
		skill: Object.fromEntries(form.skills.map(x => [x.key, x.level])),
		initiative: form.initiative,
	};
	const out = {prof, own: [], save: {}, skill: Object.fromEntries(form.skills.map(x => [x.key, "+0"])), hp: {}};
	const put = (key, part) => {
		const [kind, name] = key.split(".");
		out.own.push(key);
		if (name || kind === "hpDice" || kind === "hp") {
			const field = name ? kind : "hp";
			out[field] = {...out[field], ...part[field]};
		} else out[kind] = part[kind];
	};
	const stored = key => partOf(key, key === "hpDice" ? {formula: base.hp.formula, special: base.hp.special} : valueOf(base, key));
	for (const [key, text] of Object.entries(form.own)) {
		const part = text === start.own[key] ? stored(key) : partOf(key, READ[key]?.(text) ?? (key in READ ? null : bonusOf(text)));
		const error = text === start.own[key] ? null : check(part);
		if (error) errors[key] = error;
		if (!error) put(key, part);
		else if (base.own.includes(key)) put(key, stored(key));
	}
	// Only the number of the dice counts here. The size and Constitution give the rest.
	if (!out.own.includes("hpDice")) {
		let count = numberOrNull(form.dice);
		try {
			checkHitDice(count);
		} catch (e) {
			errors.dice = e.message;
			count = hitDiceCount(base.hp.formula);
		}
		if (count) out.hp.formula = `${count}d8`;
		if (base.hp.special && !start.own.hpDice) out.hp.special = base.hp.special;
	}
	return out;
}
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
		if (same(form, start, fields) && (fields[0] !== "name" || form.name)) continue;
		const part = value(form);
		const error = check(part);
		if (error) errors[fields.find(k => form[k] !== start[k]) || fields[0]] = error;
		else npc = {...npc, ...part};
	}
	npc = {...npc, ...valuesOf(form, base, start, errors)};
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
		// An empty form has no name yet, and its values follow the scores all the same.
		npc = npc.name ? parseNpc(npc) : {...parseNpc({...npc, name: "x"}), name: ""};
	} catch (e) {
		errors.all = e.message;
		npc = base;
	}
	return {npc, errors};
}

/** True when the form has a change that is not stored. */
export const isChanged = (form, start) => JSON.stringify(form) !== JSON.stringify(start);

/** The name for a duplicate: "Mira (2)", also from "Mira" or "Mira (1)". */
export function nextName (name, taken, max) {
	const base = name.replace(/ \(\d+\)$/, "");
	for (let n = 2; ; n++) {
		const next = `${base.slice(0, max - ` (${n})`.length)} (${n})`;
		if (!taken.includes(next)) return next;
	}
}
