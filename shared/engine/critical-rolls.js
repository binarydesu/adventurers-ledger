// The additional dice of critical hits, the attacks that are critical below a 20, and the death saves that count as a 20,
// from the effects of the character. The forms of the texts are in text-criticals.js and text-critical-range.js.
import {CRITICAL_FEATURES} from "./curated.js";
import {damageTypeName} from "./items.js";
import {ruleFor} from "./rule-differences.js";
import {sum} from "./numbers.js";
import {lc} from "../util.js";

/** "Brutal Critical (2 dice)" is a later form of "Brutal Critical (1 die)", so only the higher number counts. */
const plainName = name => String(name).replace(/ \([^)]*\)$/, "");

/** The effects with additional dice for a critical hit: [{name, count, attack, type}]. `effects` are the ones of featureEffects. */
export function criticalExtras (effects) {
	const byName = new Map();
	for (const {rule: {criticalDice}, named} of effects.filter(({rule}) => rule.criticalDice)) {
		const name = plainName(named.name);
		if (!(byName.get(name)?.count >= criticalDice.count)) byName.set(name, {name, ...criticalDice});
	}
	return [...byName.values()];
}

/** Whether an additional die counts for an attack of the sheet. An unarmed strike is a melee attack, and it is no weapon. */
function countsFor ({attack, type}, row) {
	if (type && damageTypeName(row.damageType) !== type) return false;
	if (/\bmelee\b/.test(attack) && !row.reach) return false;
	if (/\branged\b/.test(attack) && !row.range) return false;
	if (row.unarmed || row.asStrike) return Boolean(type) || /\bunarmed\b/.test(attack);
	return Boolean(type) || !row.isSpell;
}

/** The additional dice for a critical hit with this attack: [{name, count}]. */
export function criticalExtrasOf (extras, row) {
	return /\dd\d/.test(row.damage || "") ? extras.filter(extra => countsFor(extra, row)).map(({name, count}) => ({name, count})) : [];
}

/** What a well-known feature gives when no form fits its text. */
function knownRanges (effects, named) {
	const inTexts = new Set(effects.filter(({rule}) => rule.criticalFrom).map(({named: {name}}) => lc(name)));
	return named.filter(({name}) => CRITICAL_FEATURES[lc(name)] && !inTexts.has(lc(name)))
		.map(one => ({rule: {criticalFrom: CRITICAL_FEATURES[lc(one.name)], criticalFor: {words: "weapon attacks and unarmed strikes"}}, named: one}));
}

/** The effects that change the number for a critical hit: [{name, from, less, for}]. */
export function criticalRanges ({effects, named}) {
	const found = new Map(); // two readers can give the same rule of a feature
	for (const {rule, named: {name}} of [...effects, ...knownRanges(effects, named)]) {
		if (!(rule.criticalFrom || rule.criticalLess) || rule.criticalFor?.isOwn) continue;
		const range = {name, from: rule.criticalFrom || 20, less: rule.criticalLess || 0, for: rule.criticalFor || null};
		found.set(JSON.stringify(range), range);
	}
	return [...found.values()];
}

const isUnarmed = row => Boolean(row.unarmed || row.asStrike);
/** Whether a lower number counts for an attack. In the 2014 rules, an unarmed strike is an attack with a melee weapon. */
function isInRange (scope, row, ruleset) {
	if (!scope) return true;
	const has = word => new RegExp(`\\b${word}`).test(scope.words);
	if (scope.type && damageTypeName(row.damageType) !== scope.type) return false;
	if ((has("melee") && !row.reach && !has("ranged")) || (has("ranged") && !row.range && !has("melee"))) return false;
	if (row.isForm) return !(has("weapon") || has("unarmed") || has("spell")) || (has("weapon") && ruleFor(ruleset, "strikeIsWeaponAttack"));
	if (row.isSpell) return has("spell") || !(has("weapon") || has("unarmed"));
	if (isUnarmed(row)) return has("unarmed") || !(has("weapon") || has("spell")) || (has("weapon") && ruleFor(ruleset, "strikeIsWeaponAttack"));
	return has("weapon") || !(has("unarmed") || has("spell"));
}

/**
 * The lowest number on the d20 that makes an attack critical, with what gives it: {from, reasons}, or null for 20. The best
 * "19 or 20" counts, and what lowers the number comes on top. `own` are ranges of the weapon itself. `row` is an attack of
 * the sheet, {isSpell: true} for the spell attacks, or {isForm: true, reach} for the attacks of a Wild Shape form.
 */
export function criticalOf (ranges, row, {ruleset, own = []}) {
	const all = [...own, ...ranges.filter(one => isInRange(one.for, row, ruleset))];
	const best = all.reduce((lowest, one) => (one.from < (lowest?.from ?? 20) ? one : lowest), null);
	const lowering = all.filter(({less}) => less);
	const from = Math.max(2, (best?.from ?? 20) - sum(lowering.map(({less}) => less)));
	return from < 20 ? {from, reasons: [...new Set([...(best ? [best] : []), ...lowering].map(({name}) => name))]} : null;
}

/** The dice for `expression`, such as "+1d12" for "1d12+4" with one additional die. An empty text without one. */
export function extraDice (extras = [], expression = "") {
	const [, faces] = /\d*d(\d+)/.exec(expression) || [];
	const count = extras.reduce((all, one) => all + one.count, 0);
	return faces && count ? `+${count}d${faces}` : "";
}

/** What helps like a 20 on a death save: {from, name}. `from` is the lowest number on the d20, and `name` the feature. */
export function deathSaveCritical (effects) {
	const found = effects.map(({rule, named: {name}}) => ({name, from: rule.deathSaveFrom || 20}));
	return found.reduce((best, one) => (one.from < best.from && one.from >= 2 ? one : best), {name: null, from: 20});
}
