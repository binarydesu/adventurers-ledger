// The ready-made effects: well-known spells such as Bless that change the rolls and the numbers of a character. The list
// with the numbers is SPELL_EFFECTS of curated.js. What is on a character is play state: `state.spellEffects` has the key
// of the spell and {own?, choice?, weapon?}. `weapon` is the id of the attack row that a spell such as Magic Weapon is on.
// `own` marks a spell that this character concentrates on. The effect counts only as long as this concentration lasts, also
// when it is on another version of the spell: the names count. An effect without the mark comes from another character, or
// needs no concentration.
import {SPELL_EFFECTS} from "./curated.js";
import {handbookOf} from "./core-books.js";
import {spellFitsRuleset} from "./rules-version.js";
import {makeSourceFilter} from "./sources.js";
import {spellValues} from "./spell-values.js";
import {lc} from "../util.js";

/** More than a character ever has. */
const MAX_EFFECTS = 40;
const nameOf = key => lc(key).split("|")[0];
const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);

const isListed = key => typeof key === "string" && Object.hasOwn(SPELL_EFFECTS, key);

/**
 * The effect of a spell: {changes, values, options, choice?, onWeapon?, long?, harmful?}, or null. The list of curated.js counts
 * first. The loaded data (`idx`) give the text of any other spell.
 */
export function spellEffect (key, idx = null) {
	const row = isListed(key) ? SPELL_EFFECTS[key] : spellValues(idx?.spells.get(key));
	return row && {...row, changes: row.changes || [], values: row.values || {}, options: row.options || []};
}

const SKILL_CHOICE = /^skill\.[a-z][a-z' ]{0,40}$/;
const OPTION = /^[a-z0-9-]{1,130}$/;
const WEAPON_ID = /^[^<>]{1,130}$/;
const isKey = key => /^[^|<>]{1,100}\|[^|<>]{1,60}$/.test(key);

/** Whether a choice belongs to the effect. Without the data, an effect that is not in the list can have any option. */
function fits (row, choice) {
	if (!row) return choice == null || (typeof choice === "string" && OPTION.test(choice));
	if (row.choice) return typeof choice === "string" && SKILL_CHOICE.test(choice);
	return row.options.length ? row.options.some(({value}) => value === choice) : choice == null;
}

/** The play state of the effects after a check. An own effect is only there while its concentration lasts. */
export function cleanSpellEffects (map, concentration) {
	const out = {};
	for (const [key, value] of Object.entries(isObj(map) ? map : {}).slice(0, MAX_EFFECTS)) {
		const row = spellEffect(key);
		if (!isKey(key) || !isObj(value) || !fits(row, value.choice) || (value.own === true && nameOf(concentration) !== nameOf(key))) continue;
		const weapon = typeof value.weapon === "string" && WEAPON_ID.test(value.weapon) && (!row || row.onWeapon) ? value.weapon : null;
		out[key] = {...(value.own === true ? {own: true} : {}), ...(value.choice ? {choice: value.choice} : {}), ...(weapon ? {weapon} : {})};
	}
	return Object.keys(out).length ? out : null;
}

/** What the effect gives to the one weapon that the player picked, as values. */
const weaponValues = (boost, weapon) => (boost && weapon ? [{rules: [{attackBoost: {...boost, on: {id: weapon}}}]}] : []);

/**
 * What an effect changes with the choice of the player: {changes, values, label, harmful}. `values` is a list in the form of
 * text-states.js.
 */
function given (row, {choice, weapon}) {
	const option = row.options.find(({value}) => value === choice);
	const {changes = [], ...more} = option?.values || {};
	return {
		changes: [...row.changes.map(c => (row.choice ? {...c, target: choice} : c)), ...(option?.changes || []), ...changes],
		values: [row.values, more, ...weaponValues(option?.boost || row.boost, weapon)],
		label: option?.label || null,
		harmful: Boolean(row.harmful || option?.harmful),
	};
}

/** The values of an effect before the player picks a weapon and an option. */
export const usualValues = ({values, boost}) => [values, ...(boost ? [{rules: [{attackBoost: {...boost, on: {}}}]}] : [])];

const needsConcentration = spell => (Array.isArray(spell?.duration) ? spell.duration : []).some(d => d?.concentration);

/**
 * The ready-made effects that are on: [{key, name, changes, values, label, harmful, own, long, choice, weapon}]. The loaded
 * data must have the spell. Two versions of one spell count once. An own effect of the player with the same name counts instead, so `names` has those.
 */
export function activeSpellEffects (state, idx, names = []) {
	const seen = new Set(names.map(lc));
	const out = [];
	for (const [key, value] of Object.entries(cleanSpellEffects(state?.spellEffects, state?.concentration) || {})) {
		const spell = idx.spells.get(key);
		const row = spell && spellEffect(key, idx);
		if (!row || !fits(row, value.choice) || seen.has(lc(spell.name))) continue;
		seen.add(lc(spell.name));
		out.push({
			key,
			name: spell.name,
			...given(row, value),
			own: Boolean(value.own),
			long: Boolean(row.long),
			choice: value.choice || null,
			weapon: value.weapon || null,
		});
	}
	return out;
}

/**
 * What "+ Effect" offers: one row for each spell of the data with an effect. `policy` has the allowed sources, and the spell
 * must belong to the ruleset. The version of the handbook comes first. When this version has no effect, the older one is not
 * offered, because it does something else.
 */
export function offeredSpellEffects (idx, ruleset, policy) {
	const handbook = lc(handbookOf(ruleset));
	const allowed = makeSourceFilter(policy);
	const isOffered = spell => allowed(spell.source) && spellFitsRuleset(idx, spell, ruleset);
	const ofHandbook = key => idx.spells.get(`${nameOf(key)}|${handbook}`);
	const byName = new Map();
	for (const [key, spell] of idx.spells) {
		if (!isOffered(spell)) continue;
		const row = spellEffect(key, idx);
		const better = ofHandbook(key);
		if (!row || (better && better !== spell && isOffered(better))) continue;
		byName.set(nameOf(key), {
			key,
			name: spell.name,
			source: spell.source,
			concentration: needsConcentration(spell),
			changes: row.changes,
			values: usualValues(row),
			options: row.options.map(({value, label}) => ({value, label})),
			choice: row.choice || null,
			onWeapon: row.onWeapon || null,
			long: Boolean(row.long) && !row.options.some(option => option.afterLongRest),
		});
	}
	return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * The attacks that a spell on one weapon can change: [{id, name}]. `kind` is "melee", "ranged" or "any". A spell needs a
 * weapon, so the fist and the claws are not there.
 */
export function weaponsForSpell (attacks, kind) {
	const fits = {melee: a => a.reach != null, ranged: a => a.range != null, any: () => true}[kind];
	return attacks.filter(a => !a.unarmed && !a.natural && !a.ofFeature && fits(a)).map(({id, name}) => ({id, name}));
}

/** The options that a caster wants for itself. A spell such as Hex also has ones for its target. */
export const helpfulOptions = ({options}) => options.filter(option => !option.harmful);

/** Whether nobody puts the effect of the own spell on itself. */
export const isHarmful = row => Boolean(row.harmful || (row.options.length && !helpfulOptions(row).length));

// The functions below change the play state that they get.

/** The time of a thing that ends or that starts again (timers.js) does not count any more. `keepTimers` gives it a new one. */
export function forgetTimer (s, key) {
	if (s.timers?.[key]) s.timers[key] = null;
}

export function endSpellEffect (s, key) {
	for (const k of Object.keys(s.spellEffects || {})) if (nameOf(k) === nameOf(key)) forgetTimer(s, `spell:${k}`);
	const rest = Object.entries(s.spellEffects || {}).filter(([k]) => nameOf(k) !== nameOf(key));
	if (rest.length) s.spellEffects = Object.fromEntries(rest);
	else delete s.spellEffects;
}

/**
 * Put an effect on the character. While the character concentrates on this spell, the effect is the own one and ends with
 * the concentration. An effect of another character that is on already stays as it is, because it lasts longer.
 */
export function putSpellEffect (s, key, choice = null, weapon = null) {
	const row = spellEffect(key);
	if (!fits(row, choice)) return;
	const old = Object.entries(s.spellEffects || {}).find(([k]) => nameOf(k) === nameOf(key))?.[1];
	const own = nameOf(s.concentration) === nameOf(key) && !(old && !old.own && (old.choice || null) === choice && (old.weapon || null) === weapon);
	endSpellEffect(s, key);
	s.spellEffects = {...s.spellEffects, [key]: {...(own ? {own: true} : {}), ...(choice ? {choice} : {}), ...(weapon ? {weapon} : {})}};
}

/** The own effects end with the concentration, also when the same spell starts again: it can be on others then. */
export function endOwnEffects (s) {
	for (const [key, value] of Object.entries(s.spellEffects || {})) if (value?.own) endSpellEffect(s, key);
}

/** The choice after a long rest for an effect that gets weaker each time, or undefined. */
const laterChoice = (key, {choice}) => spellEffect(key)?.options.find(option => option.value === choice)?.afterLongRest;

/** The effects that a rest ends. An own effect with concentration ends with the concentration. `isLong(key)`: it outlasts a short rest. */
export function endEffectsAtRest (s, kind, isLong = key => Boolean(spellEffect(key)?.long)) {
	for (const [key, value] of Object.entries(s.spellEffects || {})) {
		const later = kind === "long" && laterChoice(key, value || {});
		if (later) s.spellEffects = {...s.spellEffects, [key]: {...value, choice: later}};
		else if (kind === "long" || !(value?.own || isLong(key))) endSpellEffect(s, key);
	}
}
