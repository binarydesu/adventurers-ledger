// The ability scores that an item changes: the ones that only its text names, and the ones that the player chooses, such as
// "one ability score of your choice increases by 2". Such a choice is play state like a Mode (modes.js): the player makes it
// when the character has the item, and not in the builder.
import {ABILITY as ABILITY_NAMES, abilityOf} from "./ability-words.js";
import {allTexts, sentences} from "./feature-text.js";
import {pickedMode} from "./modes.js";
import {numberOf} from "./number-words.js";
import {ABILITIES} from "../util.js";

/** "While wearing this cloak, your Constitution score increases by 2": without these words in front, it can be a card or a drink. */
const INCREASE = new RegExp("^(?:while|when) (?:you (?:are |wear |hold )?)?(?:wearing |attuned |holding )?[^,.]{3,60}, "
	+ `your (?<names>(?:${ABILITY_NAMES})(?:(?:, | and |, and )(?:${ABILITY_NAMES}))*)(?: ability)? scores? (?:both |each )?increases? by (?<amount>\\w+)`
	+ "(?=\\.|, (?:and|to a maximum|you)\\b| and\\b)(?![^.]*\\b(?:until|for \\d+|for one|as does)\\b)", "i");
const IN_USE = /^(?:while|when) [^,.]{0,20}\b(?:wear|wearing|attuned|holding|hold)\b/i;
/** "Another ability score of your choice decreases by 2": the other half of the same choice. */
const DECREASE = /\banother ability score of your choice decreases by (\w+)/i;
/** A higher number in the data is the new score and not an increase: "Your Intelligence or Charisma score becomes 22". */
const LARGEST_INCREASE = 10;
const LABELS = {str: "Strength", dex: "Dexterity", con: "Constitution", int: "Intelligence", wis: "Wisdom", cha: "Charisma"};

const linesOf = ({entries}) => (Array.isArray(entries) ? allTexts(entries).flatMap(sentences) : []);

/** The increases that only the text of an item in use gives, as {con: 2}, or null. */
export function scoresInText (item) {
	if (item.ability) return null;
	const found = linesOf(item).filter(line => IN_USE.test(line)).map(line => INCREASE.exec(line)?.groups).filter(Boolean);
	const pairs = found.flatMap(({names, amount}) => names.match(new RegExp(ABILITY_NAMES, "gi")).map(name => [abilityOf(name), numberOf(amount)]));
	return pairs.length && pairs.every(([, amount]) => amount) ? Object.fromEntries(pairs) : null;
}

/** What the player chooses for an item: [{id, name, options, value, change, item, entryId}]. `change` is what the picked score gets. */
export function scorePicksOf ({entry, item}, state) {
	const choice = Array.isArray(item.ability?.choose) ? item.ability.choose[0] : null;
	const from = Array.isArray(choice?.from) ? choice.from.filter(ability => ABILITIES.includes(ability)) : [];
	if (!from.length || !Number.isInteger(choice.amount) || (choice.count || 1) !== 1) return [];
	const less = linesOf(item).map(line => numberOf(DECREASE.exec(line)?.[1])).find(Boolean);
	const pick = (part, abilities, change) => {
		const id = `item:${entry.id}:${part}`;
		const options = abilities.map(value => ({value, label: LABELS[value]}));
		return {id, name: less ? `${item.name}: ${part}` : item.name, options, value: pickedMode(state, id, options), change, item, entryId: entry.id};
	};
	const isSet = choice.amount > LARGEST_INCREASE;
	const first = pick("increase", from, isSet ? {set: choice.amount} : {add: choice.amount});
	return less ? [first, pick("decrease", from.filter(ability => ability !== first.value), {add: -less})] : [first];
}

/** The item with the scores that the player has picked for it. */
export function withPickedScores (item, picks) {
	const own = picks.filter(pick => pick.value);
	if (!own.length) return item;
	const added = own.filter(({change}) => change.add).map(({value, change}) => [value, change.add]);
	const set = own.filter(({change}) => change.set).map(({value, change}) => [value, change.set]);
	return {...item, ability: {...Object.fromEntries(added), ...(set.length ? {static: Object.fromEntries(set)} : {})}};
}
