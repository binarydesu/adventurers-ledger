// The values of the sheet while the character is in a Wild Shape form. The other modules of this folder compute them from
// facts with the body of the form.
import {labeled, named as part, totalOf} from "../parts.js";
import {abilityMod} from "../../util.js";
import {ruleFor} from "../rule-differences.js";

/** The custom modifiers of the player for these are about the own body and its armor. Effects count in a form too. */
const OF_BODY = ["ac", "speed"];

/**
 * The facts for all values that depend on the body: Strength, Dexterity and Constitution of the form, and no items. The hit
 * points and the counters stay the ones of the character, so they read the facts without a form.
 */
export function factsInForm (facts) {
	const {form, ruleset, scores, mod, modifierParts, effectParts} = facts;
	if (!form) return facts;
	const keeps = origin => ruleFor(ruleset, "wildShape").keepsSpecies || origin !== "species";
	const body = Object.fromEntries(Object.entries(form.scores).map(([ability, score]) => [ability, abilityMod(score)]));
	return {
		...facts,
		scores: {...scores, ...form.scores},
		mod: {...mod, ...body},
		inventory: [],
		named: facts.named.filter(({origin}) => keeps(origin)),
		withUses: facts.withUses.filter(({origin}) => keeps(origin)),
		effects: facts.effects.filter(({named}) => keeps(named.origin)),
		modifierParts: target => (OF_BODY.includes(target) ? effectParts(target) : modifierParts(target)),
	};
}

/** An ability of the body, which belongs to the form: "Brown Bear" gives +4 for Strength. */
export function abilityPart ({mod, form}, ability) {
	const value = mod[ability] || 0;
	return form && Object.hasOwn(form.scores, ability) ? {...labeled(`ability.${ability}`, value), from: form.name} : labeled(`ability.${ability}`, value);
}

/**
 * The parts of a value for which the stat block of the form has a number too. A higher number of the stat block counts instead.
 * `isPrinted` says that it does.
 */
export function orPrinted (parts, printed, {form}) {
	const isPrinted = printed !== undefined && printed > totalOf(parts);
	return {parts: isPrinted ? [part(form.name, printed)] : parts, isPrinted};
}

/** The ways to an armor class in a form: the stat block, and what a feature gives instead, such as "13 plus your Wisdom modifier". */
export function formArmor ({form, mod}) {
	return [
		{label: form.name, value: form.ac ?? 10 + mod.dex},
		...form.armorClasses.map(({name, base, ability}) => ({label: name, value: base + mod[ability]})),
	];
}

/** What the page says about the form. Only a character in one has the field. */
export const formFields = ({form}) => (form ? {form: {name: form.name, casts: form.casts}} : {});
