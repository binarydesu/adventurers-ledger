// A character in a Wild Shape form (GLOSSARY.md). The stat block takes the place of the body: its senses, speeds and defenses
// count, and the ones of the body do not. What the features give in a form comes on top. The items merge with the form, so
// they give nothing. In the 2014 rules the character keeps the traits of its species, and in 2024 it does not.
import {CONDITIONS, DAMAGE_TYPES, lc} from "../../util.js";
import {defenseList} from "../../monster-stat.js";
import {DEFENSE_KINDS} from "../own-defenses.js";
import {plainTexts, sentences} from "../feature-text.js";
import {effectOf} from "../text-effects.js";
import {castsInForm, formValues} from "../form-values.js";
import {isLostInForm} from "./rules.js";
import {giveValues} from "./states.js";
import {ruleFor} from "../rule-differences.js";

const SENSE = /\b(blindsight|darkvision|tremorsense|truesight)\s+(\d{1,4})/gi;
const PHYSICAL = ["str", "dex", "con"];

/** "The frog's long jump is up to 20 feet and its high jump is ..." in the words of a feature. */
const usualWords = line => line.replace(/^the [a-z' -]{2,40}'s long jump/i, "Your long jump").replace(/\bits (?=high jump)/i, "your ");

/** The body of the form: its senses, speeds and defenses. */
function takeBody (values, {name, speed, senses, ...stat}) {
	values.setBody(Object.fromEntries(Object.entries(speed || {}).filter(([kind, feet]) => kind === "walk" || feet > 0)));
	for (const [, sense, feet] of String(senses || "").matchAll(SENSE)) values.addSense(lc(sense), Number(feet));
	for (const kind of DEFENSE_KINDS) {
		const known = kind === "conditionImmune" ? CONDITIONS : DAMAGE_TYPES;
		// A defense with a condition stays a text on the stat block.
		for (const value of defenseList(stat[kind], known).filter(one => typeof one === "string")) values.addDefense(kind, value, name);
	}
}

/** The temporary hit points of a new form, from the best feature: {value, name}, or null. */
function temporaryHp (found, {classes}) {
	const levelOf = className => classes.keys.map(key => classes.of(key)).find(({cls}) => lc(cls?.name) === className)?.level || 0;
	const all = found.filter(({tempHp}) => tempHp).map(({name, tempHp}) => ({name, value: tempHp.times * levelOf(tempHp.className)}));
	return all.reduce((best, one) => (one.value > (best?.value || 0) ? one : best), null);
}

/** What the features say about a form: [{name, values, armorClasses, tempHp}]. A merged item counts only with such a text. */
function textsAboutForms ({rules, features}, inventory) {
	const own = features.all.filter(feature => !feature.state && !isLostInForm(rules, feature));
	const items = inventory.active.map(item => ({name: item.name, entries: item.entries, isItem: true}));
	return [...own, ...items].map(({name, entries, isItem}) => {
		const found = formValues({entries});
		return found && {name, ...found, ...(isItem ? {tempHp: null} : {})};
	}).filter(Boolean);
}

/** Which spells the character can cast in a form: "all", or the names of the features whose spells work. */
function castingInForm ({features}) {
	const found = features.all.map(({name, entries}) => ({name, casts: castsInForm({entries})})).filter(({casts}) => casts);
	return found.some(({casts}) => casts === "all") ? "all" : [...new Set(found.map(({name}) => name))];
}

/** What the sheet offers when the character takes a form: the temporary hit points. null without such a text. */
export const formTempHp = (collectors, inventory) => temporaryHp(textsAboutForms(collectors, inventory), collectors);

const numbersOf = rows => new Map((rows || []).map(([name, bonus]) => [lc(name), Number(bonus)]).filter(([, bonus]) => Number.isFinite(bonus)));

/**
 * Puts the form of `rules.form` in the place of the body, and returns what the sheet needs to know about it, or null without one:
 * {name, ac, size, scores, saves, skills, initiative, armorClasses, casts, effects, jumps}. `saves` and `skills` are Maps with the bonuses of
 * the stat block. `effects` have the changed rolls.
 */
export function enterForm (collectors, inventory) {
	const {rules, values} = collectors;
	const {form: stat, ruleset} = rules;
	if (!stat) return null;
	values.leaveBody(ruleFor(ruleset, "wildShape"));
	takeBody(values, stat);
	const texts = textsAboutForms(collectors, inventory);
	for (const {name, values: given} of texts) giveValues(values, name, given);
	const changesOf = given => given.flatMap(more => more.changes || []);
	// "Standing Leap" and the like: how far the creature jumps.
	const jumps = (stat.traits || []).flatMap(({entries}) => plainTexts(entries).flatMap(sentences))
		.map(line => effectOf(usualWords(line.replace(/\.$/, "")))).filter(rule => rule?.jump);
	return {
		name: stat.name,
		ac: stat.ac,
		size: /^[TSMLHG]/.exec(stat.size || "")?.[0] || null,
		scores: Object.fromEntries(PHYSICAL.map((ability, i) => [ability, stat.abil[i]])),
		saves: numbersOf(stat.saves),
		skills: numbersOf(stat.skills),
		initiative: Number(stat.initiative) || 0,
		armorClasses: texts.flatMap(({name, armorClasses}) => armorClasses.map(way => ({name, ...way}))),
		casts: castingInForm(collectors),
		effects: texts.filter(({values: given}) => changesOf(given).length).map(({name, values: given}) => ({name, changes: changesOf(given)})),
		jumps,
	};
}
