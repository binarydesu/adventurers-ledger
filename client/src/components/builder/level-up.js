// What the level-up page works out: the class of the new level, the preview of it and the character after it.
import {evaluate} from "@shared/engine/evaluate.js";
import {answer, openByAge} from "@shared/engine/decisions.js";
import {withSameDamage} from "@shared/engine/damage.js";
import {swapped} from "@shared/engine/level-changes.js";
import {hasPlan, planOf, takePlan, tidyPlan} from "@shared/engine/plan.js";
import {classKey} from "@shared/engine/data-index.js";
import {multiclassRequirement, meetsRequirement} from "@shared/engine/multiclass.js";
import {spellLevelLabel} from "../../lib/format.js";

/** A decision belongs to a set of decisions if it is in it, or follows from one that is in it. */
export function isShown (shown, id) {
	if (!shown) return false;
	if (shown.has(id)) return true;
	for (const s of shown) if (id.startsWith(`${s}:`) || id.startsWith(`feat:${s}:`)) return true;
	return false;
}

/** One line of "What changes". A counter without a limit has no number. */
export function changeText (t, c) {
	const number = n => (n === null ? t("sheet.unlimited") : n);
	const name = c.labelKey ? t(c.labelKey, c.params) : c.name;
	return t(`levelup.change.${c.kind}`, {name, level: c.level ? spellLevelLabel(c.level) : "", from: number(c.from), to: number(c.to)});
}

/**
 * The classes that the new level can go to, and the one that is chosen. `picked` is the choice of the player, or null.
 * `classes` are the classes that the rules allow. `rule` is the rule of the party for levels, or null.
 */
export function classChoice ({char, idx, classes, rule, picked, scores}) {
	const levels = char.levels || [];
	const current = [...new Set(levels.map(l => l.class))];
	// The planned class is chosen from the start, when the character can still take it.
	const plannedKey = hasPlan(char) ? planOf(char).levels[levels.length].class : null;
	const canPlan = plannedKey && (current.includes(plannedKey) || (rule?.multiclass !== false && classes.some(c => classKey(c) === plannedKey)));
	const chosenKey = picked || (canPlan ? plannedKey : current[current.length - 1]);
	const chosen = idx.classes.get(chosenKey);
	const newClasses = rule?.multiclass === false
		? []
		: classes.filter(c => !current.includes(classKey(c))).sort((a, b) => a.name.localeCompare(b.name));
	const isNew = !current.includes(chosenKey);
	// A new class has to meet its own prerequisite, and so has every class that the character already has.
	const needed = (isNew ? [chosen, ...current.map(k => idx.classes.get(k))] : []).map(c => ({name: c?.name, requirement: multiclassRequirement(c)}));
	const unmet = needed.filter(n => !meetsRequirement(n.requirement, scores));
	return {current, plannedKey, canPlan, chosenKey, chosen, newClasses, isNew, unmet};
}

/** The features that a character got at a level, without those that only stand in the text of another one. */
export const gainedAt = (result, level) => result.features.filter(f => f.origin?.charLevel === level && !f.hiddenInList);

/** The hit points that the player typed: a whole number that the die can show, or null. */
export function rolledHp (text, faces) {
	const value = /^\s*\d+\s*$/.test(text) ? Number(text) : 0;
	return value >= 1 && value <= faces ? value : null;
}

/** The character after the level-up, to show what is gained. `hp` is the rolled value, or null for the average. */
export function previewLevel ({char, idx, classKey: chosenKey, hp, policy}) {
	const levels = char.levels || [];
	const level = levels.length + 1;
	const next = {...char, levels: [...levels, {class: chosenKey, hp}]};
	const res = evaluate(next, idx, {sourcePolicy: policy});
	const gained = gainedAt(res, level);
	const isNewChoice = c => c.level === level || String(c.id).startsWith(`L${level}:`) || c.origin?.charLevel === level || c.id.startsWith("subclass:");
	const newChoices = res.choices.filter(c => c.missing && isNewChoice(c));
	return {next, res, gained, newChoices};
}

/**
 * The level-up with the replacements of the player, and with the plan when `withPlan`. `result` is the one before the
 * level-up, `preview` the one of `previewLevel`, `swaps` the offered ones that are chosen, `values` their {from, to}.
 * Returns {char, lost, ages}: the decisions of the new level are `ages.fresh`, those open before are `ages.older`.
 */
export function applyLevel ({idx, result, preview, swaps, values, withPlan, policy}) {
	let next = {char: preview.next, result: preview.res};
	for (const s of swaps) next = answer(next.char, idx, s.id, swapped(next.result, s, values[s.id].from, values[s.id].to), {sourcePolicy: policy});
	const ages = openByAge(result, next.result);
	const planned = withPlan ? takePlan(next.char, idx, result, {sourcePolicy: policy}) : {char: tidyPlan(next.char), lost: []};
	return {char: withLevelHp({char: planned.char, idx, result, policy}), lost: planned.lost, ages};
}

/** `char` with the hit points that a new level or its decisions bring. `result` is the one before the change. */
export function withLevelHp ({char, idx, result, policy}) {
	return withSameDamage(char, result.sheet.hp.max, evaluate(char, idx, {sourcePolicy: policy}).sheet.hp.max);
}
