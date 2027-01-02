// What a state costs when the player switches it on, such as one of the rages. The text of the feature says it: a limit of
// its own, or points and uses of something else. What a player paid is play state: `state.paid` has
// {id of the state: {id of the counter: count}}, so that the player can take it back while the state is on.
import {countersNamed, setSpent, spendUses, spentUses, usesLeft} from "./counters.js";
import {plainTexts, sentences} from "./feature-text.js";
import {setMode} from "./modes.js";
import {lc} from "../util.js";

const WORDS = new Map([["a", 1], ["an", 1], ["one", 1], ["two", 2], ["three", 3], ["four", 4], ["five", 5], ["six", 6]]);
const COUNT = `(\\d{1,2}|${[...WORDS.keys()].join("|")})`;
const END = "(?= feature| as | to | when | and | on |[,.;(]|$)";
/** "you can spend 4 ki points", "expend one use of your Channel Divinity", "use your Channel Divinity to" */
const SPENDS = new RegExp(`\\b(?:spend|expend) ${COUNT}(?: or more)? (?:uses? of (?:your |the )?|of your )?([a-z][a-z' -]{1,40}?)(?: or more)?${END}`);
const USES = /\buse your ([a-z][a-z' -]{3,40}?)(?= feature| to |[,.;(]|$)/;
/** The words of a sentence that pays for something else: a use that comes back, a hit, or what the character can do later. */
const PAYS_FOR_OTHER = /\b(?:unless|restore|again|regain|creature|you hit|the roll)\b|^(?:while|when(?:ever)?|if|once|each time|additionally|in addition)\b/;

/** "Whenever you assume your Martial Form, you can expend an additional 3 Focus Points to gain": the state of this feature costs them. */
const FOR_MORE = /^when(?:ever)? you [^,.]{3,60}, you can (?:expend|spend) (?:an additional|another) (?=[a-z0-9]+ [a-z ]{3,30}? to gain\b)/;

const numberOf = word => WORDS.get(word) ?? Number(word);
/** The two rules have two names for the points of the monk, and a subclass of one can be with the class of the other. */
const OTHER_NAMES = new Map([["ki point", "focus points"], ["ki points", "focus points"], ["focus point", "ki points"], ["focus points", "ki points"]]);
/** A die of a pool has the name "Superiority Dice", and the text says "one superiority die". */
const nameOf = words => words.replace(/\bdie$/, "dice");

/** The counters of features. A free cast of a spell pays for no state. */
const ofFeatures = (resources, name) => countersNamed(resources, name).filter(({origin}) => !origin?.spell);

/** What a sentence takes from the counters: {counter, count}, or null. */
function costOf (written, resources) {
	const sentence = written.replace(FOR_MORE, "you can expend ");
	if (PAYS_FOR_OTHER.test(sentence)) return null;
	const [, count = "one", spent] = SPENDS.exec(sentence) || [];
	const name = spent || USES.exec(sentence)?.[1];
	const [counter] = [name && nameOf(name), OTHER_NAMES.get(name)].filter(Boolean).flatMap(one => ofFeatures(resources, one));
	return counter ? {counter, count: numberOf(count)} : null;
}

/**
 * What switching on a state costs: [{id, name, count}] with the ids of the counters. A pick inside a state costs nothing,
 * and neither does one that no time ends: the player makes it at a rest.
 */
export function stateCost ({name, of, ends, feature}, resources) {
	if (of || !ends) return [];
	const [own] = [name, feature.name].flatMap(one => ofFeatures(resources, one));
	const spent = plainTexts(feature.entries).flatMap(sentences).map(line => costOf(lc(line), resources)).filter(Boolean);
	// A list of things with a price each says nothing about the state.
	const other = spent.every(({count}) => count === spent[0].count) ? spent[0] : null;
	const all = [own && {counter: own, count: 1}, other && other.counter !== own ? other : null];
	return all.filter(one => one && !one.counter.unlimited).map(({counter, count}) => ({id: counter.id, name: counter.name, count}));
}

const counterOf = (resources, id) => resources.find(counter => counter.id === id);

/** Whether the counters have enough left for a state. */
export const canPay = (state, {cost = []}, resources) => cost.every(({id, count}) => usesLeft(state, counterOf(resources, id)) >= count);

// The functions below change the play state that they get.

/** Set the pick of a state, or switch it off. Switching it on spends its cost when there is enough left. */
export function pickState (s, one, value, resources) {
	const isStart = Boolean(value) && !s.modes?.[one.id];
	const pays = isStart && one.cost?.length > 0 && canPay(s, one, resources);
	setMode(s, one.id, value);
	if (!pays) return;
	for (const {id, count} of one.cost) spendUses(s, counterOf(resources, id), count);
	s.paid = {...s.paid, [one.id]: Object.fromEntries(one.cost.map(({id, count}) => [id, count]))};
}

/** What the player paid for a state that is on: [{id, name, count}]. */
export const paidFor = (state, {id: stateId, cost = []}) => cost.filter(({id}) => state?.paid?.[stateId]?.[id]);

/** Give back what a state cost. The state stays on. */
export function takeBack (s, {id: stateId}, resources) {
	const {[stateId]: paid = {}, ...others} = s.paid || {};
	for (const [id, count] of Object.entries(paid)) {
		const counter = counterOf(resources, id);
		if (counter) setSpent(s, counter, spentUses(s, counter) - count);
	}
	if (Object.keys(others).length) s.paid = others;
	else delete s.paid;
}
