// The amounts of a spell without dice: "You gain 5 temporary hit points", "restoring 70 hit points", "takes 20 radiant damage",
// and "temporary hit points equal to your spellcasting ability modifier". casting.js reads the dice.
import {TYPES} from "./damage-words.js";
import {sentences} from "./feature-text.js";

const WHO = "(?:(?!\\b(?:hit|damage|until|if|when)\\b)[a-z']+ ){0,4}?";
const VERB = "\\b(?:gains?|regains?|restores?|restoring|bestows?|grants?|takes?|taking|deals?|dealing)";
const KIND = `(?:(?<temporary>temporary hit points)|(?<heal>hit points)|(?:(?<type>${TYPES}) )?(?<damage>damage))\\b`;
const NUMBER = new RegExp(`${VERB} (?:up to )?${WHO}(?<number>\\d{1,3}) ${KIND}`, "i");
/** "You gain a +2 bonus to AC and 10 temporary hit points" */
const AND_TEMPORARY = /\bgains? [^.]{3,60} and (?<number>\d{1,3}) (?<temporary>temporary hit points)\b/i;
const OF_ABILITY = new RegExp(`${VERB} ${WHO}(?:a number of )?${KIND} equal to your spellcasting ability modifier\\b(?! ?(?:\\+|plus|times))`, "i");
/** "expels you and deals 50 damage to you", "the spell ends when it has dealt 60 damage": no gift of the spell. */
const NOT_AN_AMOUNT = /\b(?:total of|dealt a total|at least|or (?:more|fewer)|expels you|must|for each creature)\b/i;
/** The one hit point of an ally that drops is no number to note. */
const LEAST = 2;

const GROWS = /\bfor each (?:spell )?slot level above\b/i;
const MORE = /\b(?:increases? by (\d{1,3})(?! ?d?\d)|(\d{1,3}) additional (?:temporary )?hit points)\b/i;
const NAMES = {temporary: /\btemporary hit points\b/i, heal: /\bhealing\b|(?<!temporary )\bhit points\b/i, damage: /\bdamage\b/i};

const kindOf = ({temporary, heal}) => (temporary ? "temporary" : heal ? "heal" : "damage");

/** How much an amount of a kind grows with each higher slot. */
function growthOf (kind, higher) {
	for (const line of higher.filter(text => GROWS.test(text) && !/\btotal\b/i.test(text))) {
		const match = MORE.exec(line);
		if (match && NAMES[kind].test(line.slice(0, match.index + match[0].length))) return Number(match[1] || match[2]);
	}
	return 0;
}

/**
 * The amounts of a spell at a slot level: [{kind, expression, type, isFixed: true}], with the kinds of casting.js. `texts` and
 * `higher` are the texts of the spell and the ones for higher levels, without tags.
 */
export function spellAmounts ({texts, higher, level}, {slotLevel, abilityMod}) {
	const found = new Map();
	const growing = higher.flatMap(sentences);
	for (const line of texts.flatMap(sentences)) {
		if (NOT_AN_AMOUNT.test(line)) continue;
		const number = (NUMBER.exec(line) || AND_TEMPORARY.exec(line))?.groups;
		const ofAbility = number ? null : OF_ABILITY.exec(line)?.groups;
		const groups = number || ofAbility;
		if (!groups || (ofAbility && !Number.isInteger(abilityMod))) continue;
		const kind = kindOf(groups);
		const amount = number ? Number(number.number) + Math.max(0, slotLevel - level) * growthOf(kind, growing) : Math.max(0, abilityMod);
		if (number ? amount < LEAST : !amount) continue;
		const type = groups.type?.toLowerCase() || null;
		found.set(`${kind} ${type} ${amount}`, {kind, expression: String(amount), type, label: null, isFixed: true});
	}
	return [...found.values()];
}
