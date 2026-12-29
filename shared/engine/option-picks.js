// An optional feature that the player can take more than once: how often, and the id and the name of each pick.
import {stripTags} from "../util.js";
import {textGrants} from "./text-grants.js";

/** "You can gain this invocation more than once. Each time ..." A further pick then gives the same as the first. */
const TAKE_AGAIN = /\byou (?:can|may) (?:gain|learn|take|choose|select|pick) this (?:[a-z]+ ){1,3}(?:(twice)|more than once|multiple times)\b/i;
/** The limit for a text that names no number. */
const MOST_PICKS = 8;

/** How often a character can take an optional feature. */
export function optionTimes (option) {
	const {times} = textGrants(option);
	if (times > 1) return times;
	const again = TAKE_AGAIN.exec(stripTags(JSON.stringify(option.entries || [])));
	if (!again) return times;
	return again[1] ? 2 : MOST_PICKS;
}

/** The first pick of an option has its key as the id, so the ids of Pools and Choices stay the same. */
export const pickId = (key, pick) => (pick > 1 ? `${key}*${pick}` : key);
export const pickName = (name, pick) => (pick > 1 ? `${name} (×${pick})` : name);

/**
 * The picks behind the values of a Pool: [{value, key, pick}]. `key` is the key of the optional feature. The first picks
 * come first, because a further pick can depend on them.
 */
export function picksOf (options, values) {
	const keys = new Map(options.map(o => [o.value, o.entity.key]));
	const numberOf = (value, key) => (value === key ? 1 : Number(value.slice(key.length + 1)));
	const picks = values.map(value => ({value, key: keys.get(value), pick: numberOf(value, keys.get(value))}));
	return picks.sort((a, b) => a.pick - b.pick);
}
