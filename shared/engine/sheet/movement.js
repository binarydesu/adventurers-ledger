// Jumps and falls. The rules of 2014 and 2024 have the same numbers: a long jump of the Strength score in feet, a high jump of 3
// feet plus the Strength modifier, the half without a running start, and 1d6 damage for each 10 feet of a fall.
import {labeled, named as part, shownParts, totalOf} from "../parts.js";
import {ABILITIES} from "../../util.js";

const RUN_UP = 10;
const HIGH_JUMP = 3;
const FEET_PER_DIE = 10;
const MAX_DICE = 20;

/** "proficiency bonus" or "dexterity modifier" as a number. */
const amountOf = (words, {mod, pb}) => (words.startsWith("proficiency") ? pb : mod[ABILITIES.find(ability => words.startsWith(ability))] || 0);

/** The ability for the jumps: Strength, or the one of a feature that is better. {ability, name} */
function jumpAbility (rules, {scores}) {
	const others = rules.filter(({rule}) => rule.ability && scores[rule.ability] > scores.str).sort((a, b) => scores[b.rule.ability] - scores[a.rule.ability]);
	return others.length ? {ability: others[0].rule.ability, name: others[0].name} : {ability: "str", name: null};
}

/**
 * One jump: {run, stand, parts}. `parts` are the ones of the jump with a running start. `base` are the first ones, and only they
 * are half without a running start. `field` is "long" or "high", and `runField` what counts only while running.
 */
function jump (base, rules, facts, {field, runField, needsNoRun}) {
	const always = rules.map(({name, rule}) => part(name, rule[field] || 0));
	const running = rules.map(({name, rule}) => part(name, rule[runField] ? amountOf(rule[runField], facts) : 0));
	const parts = [...base, ...always, ...running];
	let run = Math.max(0, totalOf(parts));
	let stand = needsNoRun ? run : Math.max(0, Math.floor(totalOf(base) / 2) + totalOf(always));
	for (const {name, rule: {times}} of rules.filter(({rule}) => rule.times)) {
		parts.push(part(name, run * (times - 1)));
		run *= times;
		stand *= times;
	}
	for (const {name, rule: {fixed}} of rules.filter(({rule}) => rule.fixed)) {
		if (fixed[field] > run) {
			parts.push(part(name, fixed[field] - run));
			run = fixed[field];
		}
		stand = Math.max(stand, fixed[field]);
	}
	return {run, stand, parts: shownParts(parts)};
}

/**
 * The jumps: {long, high, runUp, runUpBy, by}. `runUp` are the feet of the running start, and `runUpBy` names what makes it
 * shorter. `by` names what lets another ability count, or null.
 */
export function jumps (facts) {
	const ofForm = (facts.form?.jumps || []).map(rule => ({rule, named: facts.form}));
	const rules = [...ofForm, ...facts.effects.filter(({rule}) => rule.jump)].map(({rule, named: {name}}) => ({name, rule: rule.jump}));
	const {ability, name: by} = jumpAbility(rules, facts);
	const shorter = rules.filter(({rule}) => rule.runUp !== undefined).sort((a, b) => a.rule.runUp - b.rule.runUp)[0];
	const needsNoRun = shorter?.rule.runUp === 0;
	const from = facts.form && Object.hasOwn(facts.form.scores, ability) ? {from: facts.form.name} : {};
	const score = {...labeled(`ability.${ability}`, facts.scores[ability]), ...from};
	const modifier = {...labeled(`ability.${ability}`, facts.mod[ability]), ...from};
	return {
		long: jump([score], rules, facts, {field: "long", runField: "runLong", needsNoRun}),
		high: jump([labeled("base", HIGH_JUMP), modifier], rules, facts, {field: "high", runField: "runHigh", needsNoRun}),
		runUp: shorter?.rule.runUp ?? RUN_UP,
		runUpBy: shorter?.name || null,
		by,
	};
}

/** What features change at a fall: [{name, none?, upTo?, half?, lessFeet?, less?, reaction?}]. `less` is a number of damage. */
export function fallRules ({effects, pb, totalLevel, classes}) {
	const levelOf = className => {
		if (className === "character") return totalLevel;
		return classes.find(({cls}) => String(cls?.name).toLowerCase() === className)?.level || 0;
	};
	return effects.filter(({rule}) => rule.fall).map(({rule: {fall}, named: {name}}) => {
		if (!fall.less) return {name, ...fall};
		const {times, level, pb: byBonus} = fall.less;
		return {name, ...fall, less: times * (byBonus ? pb : levelOf(level))};
	}).filter(({less}) => less !== 0);
}

/** The dice of a fall from a height, after what makes the height less. "" for a fall without damage. */
export function fallDice (feet) {
	const dice = Math.min(MAX_DICE, Math.floor(feet / FEET_PER_DIE));
	return dice > 0 ? `${dice}d6` : "";
}

/**
 * A fall: {feet, dice, less, half, by}. `rules` are the ones of `fallRules` that count now. `by` names those that change
 * something. The damage is `total - less`, and then the half of it with `half`.
 */
export function fall (height, rules) {
	const shorter = rules.filter(({lessFeet}) => lessFeet);
	const feet = Math.max(0, height - Math.max(0, ...shorter.map(({lessFeet}) => lessFeet)));
	const none = rules.filter(rule => rule.none && (!rule.upTo || height <= rule.upTo));
	const dice = none.length ? "" : fallDice(feet);
	const softer = dice ? rules.filter(({less}) => less) : [];
	const half = dice ? rules.filter(rule => rule.half) : [];
	return {
		feet, dice, less: softer.reduce((all, {less}) => all + less, 0), half: half.length > 0,
		by: [...shorter, ...none, ...softer, ...half].map(({name}) => name),
	};
}

export const fallDamage = (total, {less, half}) => Math.floor(Math.max(0, total - less) / (half ? 2 : 1));
