// The increases of ability scores that the player spreads: which ones a grant of the data allows, and whether the stored
// Answer fits. The Answer comes from a document, so every ability and every number is checked.
import {ABILITIES, fmtMod} from "../util.js";

const NOTHING = {value: null, complete: false};
const orNull = value => (Object.keys(value).length ? value : null);

/**
 * The form of a `choose` of the data: {kind: "weighted", from, weights} with one number for each of several abilities,
 * such as +2/+1, or {kind: "choose", from, count, amount} with the same number for each.
 */
export function abilitySpec ({weighted, from, count, amount}) {
	if (weighted) return {kind: "weighted", from: weighted.from || ABILITIES, weights: weighted.weights || [1]};
	return {kind: "choose", from: from || ABILITIES, count: count || 1, amount: amount || 1};
}

/** The increases when each ability of the list gets the same one, as with "+1/+1/+1" on three abilities. Otherwise null. */
export function onlyAbilityValue ({kind, from, weights, count, amount}) {
	const each = kind === "weighted" ? weights : Array(count).fill(amount);
	const noChoice = from.length === each.length && each.every(w => w === each[0]);
	return noChoice ? Object.fromEntries(from.map(ab => [ab, each[0]])) : null;
}

/** The part of an Answer that a spec allows: {value: {[ability]: number} or null, complete}. */
export function validateAbilityValue (spec, raw) {
	if (!spec || !raw || typeof raw !== "object") return {...NOTHING};
	const entries = Object.entries(raw).filter(([ab, v]) => spec.from.includes(ab) && Number.isInteger(v) && v !== 0);
	const value = {};
	if (spec.kind === "weighted") {
		const left = [...spec.weights];
		for (const [ab, v] of entries) {
			const at = left.indexOf(v);
			if (at < 0) continue;
			left.splice(at, 1);
			value[ab] = v;
		}
		return {value: orNull(value), complete: left.length === 0};
	}
	for (const [ab, v] of entries.slice(0, spec.count)) if (v === spec.amount) value[ab] = v;
	return {value: orNull(value), complete: Object.keys(value).length === spec.count};
}

/** The most points of one ability score improvement: +2 on one ability, or +1 on two. */
const ASI_POINTS = 2;

/** 2014 ASI: {mode: "asi", bonuses: {str: 2}} | {mode: "asi", bonuses: {str: 1, dex: 1}} | {mode: "feat", feat: key} */
export function validateAsiValue (raw, feats, abilities = ABILITIES) {
	if (!raw || typeof raw !== "object") return {...NOTHING};
	if (raw.mode === "feat") {
		const known = typeof raw.feat === "string" && feats.has(raw.feat);
		return {value: {mode: "feat", feat: known ? raw.feat : null}, complete: known};
	}
	if (raw.mode !== "asi") return {...NOTHING};
	const bonuses = {};
	let total = 0;
	for (const [ab, v] of Object.entries(raw.bonuses || {})) {
		if (!abilities.includes(ab) || !Number.isInteger(v) || v < 1 || total + v > ASI_POINTS) continue;
		bonuses[ab] = v;
		total += v;
	}
	return {value: {mode: "asi", bonuses}, complete: total === ASI_POINTS};
}


/** One alternative of an `ability` grant in short words, such as "STR +2, 1× +1". */
export function describeAbilityAlt (alternative) {
	const parts = [];
	for (const ab of ABILITIES) {
		if (typeof alternative?.[ab] === "number") parts.push(`${ab.toUpperCase()} ${fmtMod(alternative[ab])}`);
	}
	const choose = alternative?.choose;
	if (choose?.weighted) parts.push(choose.weighted.weights.map(w => `+${w}`).join("/"));
	else if (choose) parts.push(`${choose.count || 1}× ${fmtMod(choose.amount || 1)}`);
	return parts.join(", ");
}
