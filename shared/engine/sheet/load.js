// What a character carries and can carry. The rules of 2014 and 2024 have the same numbers. Only 2014 has the variant
// "encumbrance": a load takes speed, and a heavy load gives disadvantage too.
import {clampInt, sum} from "../numbers.js";
import {named as part} from "../parts.js";
import {inventoryWeight} from "./inventory.js";
import {ruleFor} from "../rule-differences.js";

/** How much a creature carries, by its size. The size comes from the data. `__proto__: null` keeps "constructor" and the like out. */
const SIZE_LOADS = {__proto__: null, T: 0.5, S: 1, M: 1, L: 2, H: 4, G: 8};
const SIZES = Object.keys(SIZE_LOADS);
const POUNDS_PER_STRENGTH = 15;
/** Pushing, dragging and lifting. */
const LIFTS_TIMES = 2;
const COINS_PER_POUND = 50;
const COINS = ["cp", "sp", "ep", "gp", "pp"];

const round = n => Math.round(n * 100) / 100;

/** The effects that let the character carry more: [{name, size?, times}]. The largest step in size counts once. */
function reasonsOf ({size, effects}) {
	const own = SIZES.includes(size) ? SIZES.indexOf(size) : SIZES.indexOf("M");
	const [larger] = effects.filter(({rule}) => rule.carrySizes).sort((a, b) => b.rule.carrySizes - a.rule.carrySizes);
	const counted = Math.min(SIZES.length - 1, own + (larger?.rule.carrySizes || 0));
	const [before, after] = [SIZE_LOADS[SIZES[own]], SIZE_LOADS[SIZES[counted]]];
	return [
		{size: SIZES[own], times: before},
		...(larger ? [{name: larger.named.name, times: after / before}] : []),
		...effects.filter(({rule}) => rule.carryTimes).map(({rule, named: {name}}) => ({name, times: rule.carryTimes})),
	].filter(({times}) => times !== 1);
}

/**
 * The load: {capacity, lifts, weight, coins, strength, reasons, isOver}. `weight` has the coins, `coins` is their part of it.
 * `reasons` multiply the capacity of a creature of middle size: {size, times} for the own size, {name, times} for a feature.
 */
export function carriedLoad ({char, inventory, scores, ...facts}) {
	const reasons = reasonsOf(facts);
	const capacity = reasons.reduce((all, {times}) => all * times, scores.str * POUNDS_PER_STRENGTH);
	const coins = round(sum(COINS.map(coin => clampInt(char.currency?.[coin], 0, 1e9, 0))) / COINS_PER_POUND);
	const weight = round(inventoryWeight(inventory) + coins);
	return {capacity, lifts: capacity * LIFTS_TIMES, weight, coins, strength: scores.str, reasons, isOver: weight > capacity};
}

/** The steps of the variant, from the heavy one: above `share` of the capacity, the speed is `slower` feet less. */
const ENCUMBRANCE = [
	{share: 2 / 3, name: "Heavily encumbered", slower: 20, isHeavy: true},
	{share: 1 / 3, name: "Encumbered", slower: 10, isHeavy: false},
];
const HEAVY_TARGETS = ["str", "dex", "con"].flatMap(ability => [`check.${ability}`, `save.${ability}`, `attack.${ability}`]);

/** What the load does with the variant of the 2014 rules: {name, slower, mods}, or null. The things of a form have no weight. */
export function encumbrance (facts) {
	if (!ruleFor(facts.ruleset, "hasEncumbrance") || facts.variants.encumbrance !== "on" || facts.form) return null;
	const {weight, capacity} = carriedLoad(facts);
	const step = ENCUMBRANCE.find(({share}) => weight > capacity * share);
	if (!step) return null;
	const mods = step.isHeavy ? [{name: step.name, source: "gear", targets: HEAVY_TARGETS, mode: "disadvantage"}] : [];
	return {name: step.name, slower: step.slower, mods};
}

/** The facts with the load of the variant: its disadvantage in the rolls, and what it takes from the speed. */
export function withEncumbrance (facts) {
	const load = encumbrance(facts);
	return load ? {...facts, rollMods: [...facts.rollMods, ...load.mods], loadPart: part(load.name, -load.slower)} : facts;
}
