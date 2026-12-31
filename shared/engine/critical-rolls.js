// The additional dice of critical hits and the death saves that count as a 20, from the effects of the character. The forms
// of the texts are in text-criticals.js.
import {damageTypeName} from "./items.js";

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
