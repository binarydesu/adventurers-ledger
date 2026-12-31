// A Mode is what a player picks for a feature during play and can change again (GLOSSARY.md), for example the model of an
// armor. The pick is play state: `state.modes` has {id: value}. It is no Decision, so it is never open. The table of the
// features with a Mode is FEATURE_MODES in curated.js. This module reads the options from the data and splits a feature
// into the part that always counts and the part of the picked option. The data and the character are untrusted.
import {slug, stripTags, lc} from "../util.js";
import {FEATURE_MODES} from "./curated.js";

const MAX_DEPTH = 8;
const MAX_OPTIONS = 20;
const BLOCKS = [undefined, "entries", "section", "item"];

/** The id of a Mode in the play state. Characters store it, so its form must not change. */
export const modeId = (rule, classKey) => `${slug(rule.feature)}:${classKey}`;

/** The rule for a feature that has a Mode, or whose text also depends on it (`also`). `cls` is the name of the class. */
export function modeRule (name, cls) {
	const names = rule => [rule.feature, ...(rule.also || [])].map(lc);
	return FEATURE_MODES.find(rule => lc(rule.cls) === lc(cls) && names(rule).includes(lc(name))) || null;
}

/** The feature that a reference names, or null for another node. */
function refOf (node) {
	if (node?.type === "refSubclassFeature") return node.subclassFeature;
	return node?.type === "refClassFeature" ? node.classFeature : null;
}

const isNamedBlock = node => BLOCKS.includes(node.type) && typeof node.name === "string" && Array.isArray(node.entries);

/** An option in the text: a reference to a feature, or a block with a name. {value, label}, or null. */
function optionOf (node) {
	if (!node || typeof node !== "object" || Array.isArray(node)) return null;
	const ref = refOf(node);
	const ownName = isNamedBlock(node) ? node.name : "";
	const name = typeof ref === "string" ? ref.split("|")[0] : ownName;
	const label = stripTags(name).replace(/[.:]\s*$/, "").trim().slice(0, 60);
	return slug(label) ? {value: slug(label), label} : null;
}

/** The options of a feature: the first list in its text with two or more of them, as [{value, label}]. */
export function modeOptions (entries) {
	const read = (list, depth) => {
		if (!Array.isArray(list) || depth > MAX_DEPTH) return [];
		const found = new Map(list.map(optionOf).filter(Boolean).map(o => [o.value, o]));
		if (found.size > 1) return [...found.values()].slice(0, MAX_OPTIONS);
		for (const node of list) {
			const inner = node && typeof node === "object" ? read(node.entries ?? node.items, depth + 1) : [];
			if (inner.length) return inner;
		}
		return [];
	};
	return read(entries, 0);
}

/** The entries without the options for which `drop` is true. The inside of an option that stays does not change. */
function without (entries, values, drop, depth = 0) {
	if (!Array.isArray(entries) || depth > MAX_DEPTH) return entries;
	const out = [];
	for (const node of entries) {
		const option = optionOf(node);
		if (option && values.has(option.value)) {
			if (!drop(option.value)) out.push(node);
			continue;
		}
		const field = node && typeof node === "object" ? ["entries", "items"].find(f => Array.isArray(node[f])) : null;
		out.push(field ? {...node, [field]: without(node[field], values, drop, depth + 1)} : node);
	}
	return out;
}

/** The options themselves, at any depth. */
function optionNodes (entries, values, out = [], depth = 0) {
	if (!Array.isArray(entries) || depth > MAX_DEPTH) return out;
	for (const node of entries) {
		const option = optionOf(node);
		if (option && values.has(option.value)) out.push({...option, node});
		else if (node && typeof node === "object") optionNodes(node.entries ?? node.items, values, out, depth + 1);
	}
	return out;
}

const cache = new WeakMap();
/**
 * A feature whose text depends on a Mode with these options: {common, blocks, refs, shown}. `common` is the feature
 * without its options. `blocks` has the options that are a block of text, as value -> {name, level, entries}. `refs` has
 * the options that are a reference, as reference -> value. `shown(value)` are the entries with only this option.
 */
export function modeParts (feat, options) {
	const key = options.map(o => o.value).join("|");
	const hit = cache.get(feat);
	if (hit?.key === key) return hit;
	const values = new Set(options.map(o => o.value));
	const blocks = new Map();
	const refs = new Map();
	for (const {value, label, node} of optionNodes(feat.entries, values)) {
		const ref = refOf(node);
		if (ref) refs.set(String(ref), value);
		else blocks.set(value, {name: label, level: feat.level, entries: [...(blocks.get(value)?.entries || []), ...node.entries]});
	}
	const shown = new Map();
	const parts = {
		key, blocks, refs,
		common: {...feat, entries: without(feat.entries, values, () => true)},
		shown: value => {
			if (!shown.has(value)) shown.set(value, without(feat.entries, values, v => v !== value));
			return shown.get(value);
		},
	};
	cache.set(feat, parts);
	return parts;
}

/** The stored value of a Mode when it is one of these options, else null. */
export function pickedMode (state, id, options) {
	const {modes} = state || {};
	const value = modes && typeof modes === "object" && Object.hasOwn(modes, id) ? modes[id] : null;
	return options.some(o => o.value === value) ? value : null;
}

/** Set the pick of a Mode. No value takes the pick away. It changes the play state that it gets. */
export function setMode (state, id, value) {
	const {[id]: _old, ...others} = state.modes || {};
	const modes = value ? {...others, [id]: value} : others;
	if (Object.keys(modes).length) state.modes = modes;
	else delete state.modes;
	if (!value) forgetPaid(state, id);
}

/** A state that is over gives nothing back any more (state-cost.js). */
function forgetPaid (state, id) {
	if (!state.paid) return;
	const {[id]: _old, ...others} = state.paid;
	if (Object.keys(others).length) state.paid = others;
	else delete state.paid;
}
