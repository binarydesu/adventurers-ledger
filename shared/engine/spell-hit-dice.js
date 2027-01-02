// The Hit Dice that a spell rolls: "Roll one of your unexpended Hit Point Dice, and regain a number of Hit Points equal to the roll". The text has no
// dice for them, because each character has other ones. casting.js reads the dice that the text names.
import {DAMAGE_TYPES, lc} from "../util.js";

const COUNT = "(?<count>an?|one or two|one|two|three|four|five|six|seven|eight|nine|ten)";
const DICE = "hit (?:points? )?di(?:c?e)";
/** "you must expend three Hit Point Dice", "Expend and roll one Hit Die", "Roll one or two of your unexpended Hit Point Dice" */
const SPENDS = new RegExp(`\\b(?:expend|spend|roll)s?(?: and (?:expend|spend|roll)s?)? ${COUNT} (?:of your )?(?:unexpended |unspent )?${DICE}\\b`, "i");
/** "The target must expend and roll a Hit Die", "it can use a Bonus Action to expend a Hit Die" */
const OF_OTHERS = /\b(?:target|creature|it) (?:must|can)\b/i;
/** "For each spell slot level above 2": one more Hit Die, if the sentence is about the number of the dice. */
const GROWS = new RegExp(`\\b${DICE}\\b.*\\bfor each (?:spell )?slot level above\\b`, "i");
/** "when you reach levels 5 (2 total), 11 (3 total), and 17 (4 total)" */
const TOTALS = /\b(\d{1,2})(?:st|nd|rd|th)?(?: level)? \((\d{1,2}) total\)/g;
const NUMBERS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

const ROLLED = "(?:a roll of|the (?:added |total of the )?(?:number|result|roll|dice|hit (?:points? )?di(?:c?e))|(?:the )?number(?:ed)? rolled)";
const EQUAL = `[^.]{0,40}\\bequal to ${ROLLED}`;
/** What the roll is for. Twice the roll is no dice that a button can roll. */
const KINDS = [
	["temporary", new RegExp(`\\btemporary hit points${EQUAL}`, "i")],
	["heal", new RegExp(`\\b(?:regain|restore)(?:s|ing)? (?:a number of )?hit points${EQUAL}`, "i")],
	["damage", new RegExp(`\\b(?:(?<type>${DAMAGE_TYPES.join("|")}) )?damage${EQUAL}`, "i")],
	["damage", new RegExp(`^to determine (?:this|the) damage, roll\\b[^.]*\\b${DICE}\\b`, "i")],
];
const TWICE = new RegExp(`\\b${DICE} twice\\b`, "i");
const PLUS_ABILITY = /\bplus your spellcasting ability modifier\b/i;

const numberOf = word => (/^an?$/i.test(word) ? 1 : NUMBERS.indexOf(lc(word)));
/** The largest Hit Die of the character, such as "d10", or null. */
const largestDie = hitDice => Object.keys(hitDice || {}).sort((a, b) => b.slice(1) - a.slice(1))[0] || null;

/** How many dice more the cast rolls. */
function moreDice (higher, {level, slotLevel, characterLevel}) {
	const totals = higher.flatMap(line => [...line.matchAll(TOTALS)]).filter(([, from]) => from <= characterLevel);
	if (!level) return Math.max(0, ...totals.map(([, , all]) => all - 1));
	return higher.some(line => GROWS.test(line)) ? Math.max(0, slotLevel - level) : 0;
}

/**
 * The rolls of a spell with Hit Dice, in the form of casting.js: [{kind, expression, type, label: null, plusAbility}]. `texts` and `higher` are the
 * sentences of the spell and the ones for higher levels, without tags. `hitDice` are the ones of the sheet: {d8: 3}.
 */
export function hitDiceRolls ({texts, higher, level}, {slotLevel, characterLevel, hitDice}) {
	const die = largestDie(hitDice);
	const count = SPENDS.exec(texts.find(line => SPENDS.test(line) && !OF_OTHERS.test(line)) || "")?.groups.count;
	if (!die || !count) return [];
	const more = moreDice(higher, {level, slotLevel, characterLevel});
	const counts = /^one or two$/i.test(count) ? [1, 2] : [numberOf(count)];
	const rolls = new Map();
	for (const line of texts) {
		const [kind, match] = KINDS.map(([name, form]) => [name, form.exec(line)]).find(([, found]) => found) || [];
		if (!kind || rolls.has(kind)) continue;
		const times = texts.some(text => TWICE.test(text)) ? 2 : 1;
		const roll = {kind, type: match.groups?.type ? lc(match.groups.type) : null, label: null, plusAbility: PLUS_ABILITY.test(line)};
		rolls.set(kind, counts.map(number => ({...roll, expression: `${(number + more) * times}${die}`})));
	}
	return [...rolls.values()].flat();
}
