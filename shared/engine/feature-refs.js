// The references inside the text of a feature to other features of the class or the subclass: which ones there are, which
// of them the player chooses, and what binds them to a state.
import {fixedValues} from "./fixed-values.js";

const isObj = v => Boolean(v) && typeof v === "object";
const isRef = e => e?.type === "refClassFeature" || e?.type === "refSubclassFeature";

/** An `options` block that asks for a choice between referenced class or subclass features. */
function isChoiceBlock (e) {
	return e?.type === "options" && Number(e.count) >= 1 && Array.isArray(e.entries) && e.entries.length > 0 && e.entries.every(isRef);
}

/** The references in entries: [{type, ref}]. With `skipOptions`, "choose N of these" blocks are left out, because they are decisions. */
export function collectRefs (entries, {skipOptions = false} = {}, out = []) {
	if (Array.isArray(entries)) entries.forEach(e => collectRefs(e, {skipOptions}, out));
	else if (isObj(entries)) {
		if (skipOptions && isChoiceBlock(entries)) return out;
		if (entries.type === "refSubclassFeature" && entries.subclassFeature) out.push({type: entries.type, ref: entries.subclassFeature});
		else if (entries.type === "refClassFeature" && entries.classFeature) out.push({type: entries.type, ref: entries.classFeature});
		if (entries.entries) collectRefs(entries.entries, {skipOptions}, out);
		if (entries.items) collectRefs(entries.items, {skipOptions}, out);
	}
	return out;
}

/** The optional features that a text refers to, as names with a source: ["Pact of the Blade|PHB"]. */
export function optionRefs (entries) {
	if (Array.isArray(entries)) return entries.flatMap(optionRefs);
	if (!isObj(entries)) return [];
	if (entries.type === "refOptionalfeature") return [String(entries.optionalfeature)];
	return [...optionRefs(entries.entries), ...optionRefs(entries.items)];
}

/** The "choose N of these" blocks in entries, as {count, entries}. */
export function collectOptionBlocks (entries, out = []) {
	if (Array.isArray(entries)) entries.forEach(e => collectOptionBlocks(e, out));
	else if (isChoiceBlock(entries)) out.push({count: Number(entries.count), entries: entries.entries});
	else if (isObj(entries) && entries.entries) collectOptionBlocks(entries.entries, out);
	return out;
}

/**
 * What binds a feature behind a reference, from weak to strong: see `fixedValues`. "choice" says that the player picks
 * only some.
 */
const STATES = [null, "unarmored", "time", "choice"];
export const strongerState = (a, b) => STATES[Math.max(STATES.indexOf(a), STATES.indexOf(b))];

/** What binds the feature behind a reference in the text of `feat`: one of STATES. */
export function stateOf (feat, ref) {
	const {bound, picks} = fixedValues(feat);
	if (picks.has(String(ref))) return "choice";
	const state = bound.get(String(ref));
	if (!state) return null;
	return state === "unarmored" ? "unarmored" : "time";
}

/** True when a feature that the player chose counts only in a state. The choice itself does not bind it. */
export const boundByState = (feat, ref) => ["time", "unarmored"].includes(fixedValues(feat).bound.get(String(ref)));
