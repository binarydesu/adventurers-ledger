// The ready-made effects: well-known spells such as Bless that change the rolls and the numbers of a character. The list
// with the numbers is SPELL_EFFECTS of curated.js. What is on a character is play state: `state.spellEffects` has the key
// of the spell and {own?, choice?}. `own` marks a spell that this character concentrates on. The effect counts only as
// long as this concentration lasts, also when it is on another version of the spell: the names count. An effect without
// the mark comes from another character, or needs no concentration.
import {SPELL_EFFECTS} from "./curated.js";

const lc = s => String(s ?? "").toLowerCase();
const nameOf = key => lc(key).split("|")[0];
const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);

/** The row of the list for a spell: {changes, choice?, long?, harmful?}. null for a spell that is not in the list. */
export const spellEffect = key => (typeof key === "string" && Object.hasOwn(SPELL_EFFECTS, key) ? SPELL_EFFECTS[key] : null);

const CHOICES = {skill: /^skill\.[a-z][a-z' ]{0,40}$/};
const fits = (row, choice) => (row.choice ? typeof choice === "string" && CHOICES[row.choice].test(choice) : choice == null);

/** The play state of the effects after a check: only spells of the list, and an own effect only while its concentration lasts. */
export function cleanSpellEffects (map, concentration) {
	const out = {};
	for (const [key, value] of Object.entries(isObj(map) ? map : {})) {
		const row = spellEffect(key);
		if (!row || !isObj(value) || !fits(row, value.choice) || (value.own === true && nameOf(concentration) !== nameOf(key))) continue;
		out[key] = {...(value.own === true ? {own: true} : {}), ...(row.choice ? {choice: value.choice} : {})};
	}
	return Object.keys(out).length ? out : null;
}

/** The changes of an effect. The one that asks for a choice changes what the player chose. */
const changesOf = (row, choice) => row.changes.map(c => (row.choice ? {...c, target: choice} : c));

const needsConcentration = spell => (Array.isArray(spell?.duration) ? spell.duration : []).some(d => d?.concentration);

/**
 * The ready-made effects that are on: [{key, name, changes, own, long, choice}]. The loaded data must have the spell. Two
 * versions of one spell count once. An own effect of the player with the same name counts instead, so `names` has those.
 */
export function activeSpellEffects (state, idx, names = []) {
	const seen = new Set(names.map(lc));
	const out = [];
	for (const [key, value] of Object.entries(cleanSpellEffects(state?.spellEffects, state?.concentration) || {})) {
		const spell = idx.spells.get(key);
		if (!spell || seen.has(lc(spell.name))) continue;
		seen.add(lc(spell.name));
		const row = spellEffect(key);
		out.push({
			key,
			name: spell.name,
			changes: changesOf(row, value.choice),
			own: Boolean(value.own),
			long: Boolean(row.long),
			choice: value.choice || null,
		});
	}
	return out;
}

/**
 * What "+ Effect" offers: one row for each spell of the list that the data has. The version of the ruleset comes first.
 * When the data has this version but the list does not, the older one is not offered, because it does something else.
 */
export function offeredSpellEffects (idx, ruleset) {
	const first = ruleset === "2024" ? "xphb" : "phb";
	const byName = new Map();
	for (const [key, row] of Object.entries(SPELL_EFFECTS)) {
		const spell = idx.spells.get(key);
		if (!spell || (!key.endsWith(`|${first}`) && idx.spells.get(`${nameOf(key)}|${first}`))) continue;
		byName.set(nameOf(key), {
			key,
			name: spell.name,
			source: spell.source,
			concentration: needsConcentration(spell),
			changes: row.changes,
			choice: row.choice || null,
			long: Boolean(row.long),
		});
	}
	return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}

// The functions below change the play state that they get.

export function endSpellEffect (s, key) {
	const rest = Object.entries(s.spellEffects || {}).filter(([k]) => nameOf(k) !== nameOf(key));
	if (rest.length) s.spellEffects = Object.fromEntries(rest);
	else delete s.spellEffects;
}

/**
 * Put an effect on the character. While the character concentrates on this spell, the effect is the own one and ends with
 * the concentration. An effect of another character that is on already stays as it is, because it lasts longer.
 */
export function putSpellEffect (s, key, choice = null) {
	const row = spellEffect(key);
	if (!row || !fits(row, choice)) return;
	const old = Object.entries(s.spellEffects || {}).find(([k]) => nameOf(k) === nameOf(key))?.[1];
	const own = nameOf(s.concentration) === nameOf(key) && !(old && !old.own && (old.choice || null) === choice);
	endSpellEffect(s, key);
	s.spellEffects = {...s.spellEffects, [key]: {...(own ? {own: true} : {}), ...(choice ? {choice} : {})}};
}

/** The own effects end with the concentration, also when the same spell starts again: it can be on others then. */
export function endOwnEffects (s) {
	for (const [key, value] of Object.entries(s.spellEffects || {})) if (value?.own) endSpellEffect(s, key);
}

/** The effects that a rest ends. An own effect with concentration ends with the concentration. */
export function endEffectsAtRest (s, kind) {
	for (const [key, value] of Object.entries(s.spellEffects || {})) {
		if (kind === "long" || !(value?.own || spellEffect(key)?.long)) endSpellEffect(s, key);
	}
}
