// The ability scores: from the scores of character creation, the increases, the items, and what the player and the DM
// have set by hand.
import {
	baseScore, MAX_SCORE, MIN_SCORE, openAbilities, pointBudget, pointsSpent, scoresFit,
} from "../more-abilities.js";
import {clampInt, dataNumber, sum} from "../numbers.js";
import {fromExtra, originLevel} from "../origins.js";
import {labeled, named} from "../parts.js";
import {effectValues} from "../roll-mods.js";
import {abilityMaximum, maximumOverFixed} from "../score-texts.js";

/** The modifiers that the player set by hand for a target, such as "ac" or "ability.str", as parts of the value. */
export function customParts (char, target) {
	const own = (char.customModifiers || []).filter(m => m && m.target === target);
	return own.map(({note, value}) => {
		const number = clampInt(value, -99, 99, 0);
		return note && typeof note === "string" ? named(note, number) : labeled("custom", number);
	});
}

const customModifiers = (char, target) => customParts(char, target).map(({value}) => value);

/** An increase stops at its maximum, but it never lowers a score that is over it already. */
const withIncrease = (score, {amount, max}) => Math.min(score + amount, Math.max(max || 20, 20, score));

/** The score with the bonuses of items and their fixed scores. The order of the inventory must not matter. */
function withItems (score, ability, items) {
	const bonuses = items.filter(item => typeof item.ability[ability] === "number").map(item => {
		const amount = item.ability[ability];
		const over = maximumOverFixed(item.entries);
		return {amount, isLast: over > 0, max: over || abilityMaximum(item.entries, ability, amount)};
	});
	// A penalty counts first, and a bonus with a low maximum before one with a higher maximum.
	bonuses.sort((a, b) => (a.amount > 0) - (b.amount > 0) || (a.max > b.max) - (a.max < b.max));
	const add = (from, {amount, max}) => (amount > 0 ? Math.max(from, Math.min(from + amount, max)) : from + amount);
	// First the bonuses, then the highest fixed score, and then what can go over it.
	const own = bonuses.filter(({isLast}) => !isLast).reduce(add, score);
	const fixed = Math.max(own, ...items.map(item => dataNumber(item.ability.static?.[ability])));
	return bonuses.filter(({isLast}) => isLast).reduce(add, fixed);
}

export class AbilityScores {
	/**
	 * `increases` is the list of `Increases`, `items` are the items that count, and `effects` the active effects.
	 * @param {{rules: import("./rules.js").Rules, increases: object[], items: object[], effects: object[]}} parts
	 */
	constructor ({rules, increases, items, effects}) {
		this.rules = rules;
		this.increases = increases;
		this.items = items.filter(item => item.ability);
		this.effects = effects;
		/** The scores of the sheet: {str: 15, ...}. */
		this.current = this.#scores(increases, {items: this.items, effects});
	}

	/**
	 * The scores that the character has before a feat (an entry of the FeatQueue). Increases of the same level
	 * count in the order of the queue. An increase without a known level counts. For a feat without a known level, all
	 * increases but its own count. A feat from the DM can come at any time, so there the scores of the sheet count.
	 * The active effects do not count, and the active items only with `items`.
	 */
	before ({origin, partsBefore, partsAfter}, {items = false} = {}) {
		if (fromExtra(origin)) return this.current;
		const at = originLevel(origin);
		const isBefore = (increase, i) => {
			if (i >= partsBefore && i < partsAfter) return false;
			const level = originLevel(increase.origin);
			if (at === null || level === null) return true;
			return level < at || (level === at && i < partsBefore);
		};
		return this.#scores(this.increases.filter(isBefore), {items: items ? this.items : [], effects: []});
	}

	#scores (increases, more) {
		const scores = {};
		for (const ability of this.rules.abilities) {
			scores[ability] = this.#scoreOf(ability, increases.filter(part => part.ability === ability), more);
		}
		return scores;
	}

	#scoreOf (ability, increases, {items, effects}) {
		const {char, moreAbilities, freeAbilities} = this.rules;
		const isMore = moreAbilities.includes(ability);
		let score = baseScore(char.abilities, ability);
		// What the DM gave or took during play counts first, so that a later increase of a level is not lost at the maximum.
		if (isMore) score = Math.max(MIN_SCORE, score + clampInt(char.state?.scoreChange?.[ability], -29, 29, 0));
		score = increases.reduce(withIncrease, score);
		const target = `ability.${ability}`;
		score += sum(customModifiers(char, target)) + sum(effectValues(effects, target));
		score = withItems(score, ability, items);
		if (!isMore) return score;
		// Honor never leaves its limits. Another score can go over 20, for example with an epic boon.
		return Math.max(MIN_SCORE, freeAbilities.includes(ability) ? score : Math.min(MAX_SCORE, score));
	}
}

/** The scores of character creation must match the chosen method. Otherwise the step stays open. */
export function checkBaseScores ({rules, decisions, notes}) {
	const {abilities, moreAbilities} = rules;
	const own = rules.char.abilities || {};
	if (own.method === "pointbuy") {
		const [cost, budget] = [pointsSpent(own, moreAbilities), pointBudget(moreAbilities)];
		const isOutside = abilities.map(ability => baseScore(own, ability)).some(score => score < 8 || score > 15);
		if (cost > budget || isOutside) notes.add("warn.pointBuy", {cost: Math.min(cost, 999), budget});
	}
	if (scoresFit(own, moreAbilities)) return;
	// A character from before the variant needs only the additional score. The six stay as they are.
	const open = openAbilities(own, moreAbilities);
	const isOnlyMore = open.length && scoresFit(own, moreAbilities.filter(ability => !open.includes(ability)));
	decisions.addOpen("abilities", isOnlyMore ? "choice.moreAbilities" : "choice.abilities");
}
