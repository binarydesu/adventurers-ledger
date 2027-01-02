// The limit of one part of a feature, from its sentences. A limit in a form that no rule reads makes the uses unclear: no
// counter is better than a wrong one.
import {numberIn} from "./amounts.js";
import {isNoLimit, isUnreadLimit, withoutLooks} from "./no-limit.js";
import {AT_LEVEL, firstMatch} from "./phrases.js";
import {POOL_RULES, STOCK, poolGrows} from "./pools.js";
import {RULES} from "./rules.js";

/** The first sentence can say when the character gets the feature. */
const GETS_IT = new RegExp(`^${AT_LEVEL}, `);
/** Words before a limit that change nothing. */
const LEAD = new RegExp(`^(?:${[
	"regardless of [^,.]{1,60}, ",
	"(?:additionally|in addition|however|finally|also|furthermore|moreover|then|either way|in either case|afterwards?),? ",
	"[^;.]{1,200}; (?=you can use )",
].join("|")})`);

const withoutLead = (line, i) => (i ? line : line.replace(GETS_IT, "")).replace(LEAD, "").replace(/:$/, ".");

/**
 * Whether two sentences say the same number, and only one of them has a rest: "You can use this only once. You can't do so
 * again until …" The first one can be about a cast: "You can cast it once. Once you use this feature, you can't …"
 */
const isSameNumber = (one, other) => one.times === other.times && !(one.rest && other.rest)
	&& (!one.isCast === !other.isCast || Boolean(one.isCast && other.rest));

/** Adds what the next sentence says to `limit`. False when the two do not fit together. */
function add (limit, found) {
	const {steps = [], ...rest} = found;
	for (const [key, value] of Object.entries(rest).filter(([, value]) => value)) {
		const fits = !limit[key] || (key === "label" && limit.label === value) || (/^(?:times|isCast)$/.test(key) && isSameNumber(limit, found));
		if (!fits) return false;
	}
	for (const [key, value] of Object.entries(rest)) limit[key] ||= value;
	if (steps.length) limit.steps = [...(limit.steps || []), ...steps];
	return true;
}

/** What the sentences say together as {limit, stock}, or null when one of them has a limit that no rule reads. */
function readLines (lines) {
	const limit = {};
	let stock = null;
	const isPool = lines.some(line => firstMatch(POOL_RULES, line)?.times);
	for (const line of lines.map(withoutLead)) {
		if (isNoLimit(line)) continue;
		const made = firstMatch(STOCK, line);
		const found = made ? null : firstMatch(isPool ? POOL_RULES : RULES, line);
		if (made) stock ||= made;
		else if (found) {
			if (!add(limit, found)) return null;
			limit.isWhole ||= /\bthis feat\b/.test(line);
		} else if (isUnreadLimit(line) || (isPool && poolGrows(withoutLooks(line)))) return null;
	}
	return {limit, stock};
}

/**
 * What one part says: null when it has no limit, false when it has one that is not clear, or {times, rest}. A limit for
 * "this feat" has `isWhole`: it counts for the complete feat, also when it stands in the last named block.
 */
export function readPart (lines) {
	const read = readLines(lines);
	if (!read) return false;
	const {limit, stock} = read;
	if (limit.isSingle) limit.times ||= "once";
	if (!limit.times && !limit.rest) return stock;
	const times = limit.rest && limit.times ? numberIn(limit.times) : null;
	if (!times) return false;
	const steps = limit.oneMoreAt ? limit.oneMoreAt.map((level, i) => [level, times.count + i + 1]) : limit.steps;
	return {...limit, times, steps};
}
