// The uses of a feature in the Foundry files of a 5etools copy, for the tests with real data. The app does not read these files.
/** Each modifier is different from the others and from most proficiency bonuses. */
export const SCORES = {str: 24, dex: 26, con: 28, int: 30, wis: 22, cha: 12};
const modOf = ab => Math.floor((SCORES[ab] - 10) / 2);

/** The number of a Foundry formula, or null for a form that this test does not read, such as a scale. */
function maxOf (formula, pb) {
	const text = String(formula ?? "").replace(/\s+/g, "").replace(/^\((.*)\)$/, "$1").replace(/@prof\b/g, pb).replace(/@abilities\.(\w{3})\.mod/g, (m, ab) => modOf(ab));
	const m = /^max\((-?\d+),(-?\d+)\)$/.exec(text);
	return m ? Math.max(m[1], m[2]) : /^-?\d+$/.test(text) ? Number(text) : null;
}

const RECHARGES = {lr: "long", sr: "short", "lr+sr": "short", "lr+one": "short1", day: "day"};
function rechargeOf (recovery) {
	const parts = (Array.isArray(recovery) ? recovery : []).filter(r => ["lr", "sr", "day"].includes(r?.period)).map(r => (r.type === "formula" ? "one" : r.period)).sort();
	return RECHARGES[parts.join("+")] || null;
}

/** A use that costs a die, such as 1d4 of 4, stands for "until you finish 1d4 long rests". Its maximum is no number of uses. */
const costsDie = ({consumption} = {}) => (consumption?.targets || []).some(({value}) => /^\d*d\d+$/.test(String(value)));

/** {max, recharge} of a Foundry entry: of the feature, or of its only activity with uses. */
export function foundryUses (entry, pb) {
	const sys = entry.system || {};
	const own = {max: sys["uses.max"] ?? sys.uses?.max, recovery: sys["uses.recovery"] ?? sys.uses?.recovery};
	const activities = (Array.isArray(entry.activities) ? entry.activities : []).map(a => a?.uses).filter(u => u?.max);
	const uses = own.max ? own : activities.length === 1 ? activities[0] : null;
	if (uses && !own.max && entry.activities.some(costsDie)) return null;
	return uses ? {max: maxOf(uses.max, pb), recharge: rechargeOf(uses.recovery)} : null;
}

/**
 * Compares counters with the Foundry files. `add` takes a label, the uses of the file and the counter of the app. `same`
 * agrees, `unread` has a formula that `maxOf` does not read, `none` has no counter, and `different` has other numbers.
 */
export function comparison () {
	const seen = {same: 0, unread: 0, none: [], different: []};
	const add = (label, want, counter) => {
		if (!counter) seen.none.push(`${label}: ${want.max}/${want.recharge}`);
		else if ((want.max !== null && want.max !== counter.max) || (want.recharge && want.recharge !== counter.recharge)) seen.different.push(`${label}: ${counter.max}/${counter.recharge}, not ${want.max}/${want.recharge}`);
		else if (want.max === null) seen.unread++;
		else seen.same++;
	};
	return {seen, add};
}
