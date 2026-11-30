// What a character can do with an action, a bonus action or a reaction because of a feature, a feat or a trait.
// The data has no field for this, so the rule text is read. The list is a help, not a ruling: the player can hide
// a row and add one by hand. The data is untrusted, so the walk and the length of every pattern test have limits.
import {stripTags} from "../util.js";

/** "other" is for the rows that a player adds, such as Action Surge. The text never gives it. */
export const ACTION_TYPES = ["action", "bonus", "reaction", "other"];

const MAX_DEPTH = 8;
const MAX_PARTS = 60;
const MAX_TEXT = 8000;
/** How much text in front of a phrase decides whether it counts. */
const LOOK_BACK = 160;

const GRANTS = [
	["action", [
		/\bas an action\b/g,
		/\bas a (?:magic|utilize|study|search|influence) action\b/g,
		/\b(?:use|spend|expend|take) (?:an|your) action (?:to|and)\b/g,
		/\b(?:use|take) (?:a|the) (?:magic|utilize) action\b/g,
		/\busing (?:an|your) action\b/g,
	]],
	["bonus", [
		/\bas a bonus action\b/g,
		/\b(?:use|spend|expend|take) (?:a|your) bonus action\b/g,
		/\b(?:with|using) (?:a|your) bonus action\b/g,
	]],
	["reaction", [
		/\bas a reaction\b/g,
		/\b(?:use|spend|expend|take) (?:a|your) reaction\b/g,
		/\b(?:with|using) (?:a|your|this) reaction\b/g,
		/\byou can make an opportunity attack\b/g,
		/\bprovokes? (?:an )?opportunity attacks? from you\b/g,
	]],
];

/** A phrase does not count where the words in front of it say that it gives no use of its own. */
const NOT_A_GRANT = [
	// "When you take a bonus action to rage, you can also …" and "Whenever you activate it with a bonus action, …" change
	// an action that something else gives. The phrase stands in the "when you" clause itself, so no comma comes first.
	// "When you activate it and as a bonus action on your later turns, …" does give a use, so "and" ends the clause.
	/\b(?:when|whenever|if|after|each time) you (?:(?!\b(?:and|or)\b)[^,.:;])*$/,
	// "You can't take a reaction", "without using an action".
	/(?:\bcan't|\bcannot|\bcan not|\bunable to|\bnot|\bwithout|\bnever)(?: (?:take|use|spend|expend))? $/,
	// "The target can use an action to …": somebody else acts.
	/\b(?:a|an|another|the|that|this|each|any) (?:other |affected |chosen |willing )?(?:creature|target|ally)\b[^,.:;]*\b(?:can|may|must) (?:then |also |immediately )?$/,
];

/** Blocks whose text describes something else: random effects, sidebars, stat blocks and lists of options. */
const SKIPPED = new Set(["table", "image", "gallery", "inset", "insetReadaloud", "quote", "statblock", "statblockInline", "refOptionalfeature"]);
const REFS = new Set(["refClassFeature", "refSubclassFeature"]);

/** Names of blocks that say nothing on their own, such as the "Duration" of Rage. Their rows take the name of the feature. */
const PLAIN_PART = /^(?:duration|activation|uses?|using .+)$/i;

const lc = text => String(text ?? "").toLowerCase();
const partName = name => stripTags(String(name)).replace(/\s*[.:]\s*$/, "").trim();

/** The types that one paragraph gives. */
export function typesOfText (text) {
	const plain = lc(stripTags(text).slice(0, MAX_TEXT)).replace(/’/g, "'").replace(/\s+/g, " ");
	const counts = match => {
		const before = plain.slice(Math.max(0, match.index - LOOK_BACK), match.index);
		return !NOT_A_GRANT.some(rx => rx.test(before));
	};
	return GRANTS.filter(([, patterns]) => patterns.some(rx => [...plain.matchAll(rx)].some(counts))).map(([type]) => type);
}

/** The identity of a feature on a sheet. Two classes can have a feature with the same name, such as Channel Divinity. */
export const featureId = f => `${lc(f.name)}|${lc(f.source)}|${lc(f.classKey)}`;

/**
 * The parts of a feature: its own paragraphs, and every named block inside it, such as "Flurry of Blows". A paragraph
 * belongs to the closest named block. `expand` gives the feature behind a reference, or null.
 */
function partsOf (feature, expand) {
	const parts = [{name: null, entries: feature.entries, texts: []}];
	const open = (name, entries) => {
		const part = {name: partName(name), entries: Array.isArray(entries) ? entries : [entries], texts: []};
		parts.push(part);
		return part;
	};
	const walk = (node, part, depth) => {
		if (node == null || depth > MAX_DEPTH) return;
		if (typeof node === "string") return void part.texts.push(node);
		if (Array.isArray(node)) return node.forEach(child => walk(child, part, depth));
		if (typeof node !== "object" || SKIPPED.has(node.type) || parts.length >= MAX_PARTS) return;
		if (REFS.has(node.type)) {
			const found = expand?.(node, feature);
			if (found?.name) walk(found.entries, open(found.name, found.entries || []), depth + 1);
			return;
		}
		// The chosen option of a "choose one" block is a feature of its own, so its reference is not followed here.
		if (node.type === "options") return walk((node.entries || []).filter(e => !REFS.has(e?.type)), part, depth + 1);
		const inner = node.entries ?? node.items ?? node.entry;
		walk(inner, node.name && inner != null && node.type !== "list" ? open(node.name, inner) : part, depth + 1);
	};
	walk(feature.entries, parts[0], 0);
	return parts;
}

/** The rows that the texts of the features give, in the order of the features. */
export function featureActions (features, expand = null) {
	const rows = new Map();
	for (const feature of features || []) {
		if (!feature?.name) continue;
		const id = featureId(feature);
		for (const part of partsOf(feature, expand)) {
			const types = new Set(part.texts.flatMap(typesOfText));
			const named = part.name && lc(part.name) !== lc(feature.name) && !PLAIN_PART.test(part.name) ? part.name : null;
			for (const type of types) {
				const key = `${id}|${lc(named)}|${type}`;
				if (rows.has(key)) continue;
				rows.set(key, {id: key, featureId: id, type, name: named || feature.name, from: named ? feature.name : null, source: feature.source, origin: feature.origin || null, entries: named ? part.entries : feature.entries, manual: false});
			}
		}
	}
	return [...rows.values()];
}

/**
 * The action list of a sheet: the rows of the texts and the rows that the player added, without the hidden ones.
 * `hidden` holds the rows that the player can show again.
 */
export function actionList (features, own, expand = null) {
	const found = featureActions(features, expand);
	const byKey = new Map(found.map(row => [row.id, row]));
	const byFeature = new Map();
	for (const feature of features || []) if (feature?.name && !byFeature.has(featureId(feature))) byFeature.set(featureId(feature), feature);
	for (const {feature: id, type} of own?.added || []) {
		const feature = byFeature.get(id);
		const key = `${id}||${type}`;
		if (!feature || byKey.has(key)) continue;
		byKey.set(key, {id: key, featureId: id, type, name: feature.name, from: null, source: feature.source, origin: feature.origin || null, entries: feature.entries, manual: true});
	}
	const hidden = new Set(own?.hidden || []);
	const all = [...byKey.values()];
	return {rows: all.filter(row => !hidden.has(row.id)), hidden: all.filter(row => hidden.has(row.id))};
}

/** The character with its own action rows changed. A character without a change has no field for them. */
function withOwn (char, change) {
	const own = change({hidden: char.actionList?.hidden || [], added: char.actionList?.added || []});
	const out = {...char};
	if (own.hidden.length || own.added.length) out.actionList = own;
	else delete out.actionList;
	return out;
}

export const hideAction = (char, row) => withOwn(char, own => (row.manual
	// A row that the player added is simply removed again.
	? {...own, added: own.added.filter(a => `${a.feature}||${a.type}` !== row.id)}
	: {...own, hidden: [...new Set([...own.hidden, row.id])]}));

export const showAction = (char, rowId) => withOwn(char, own => ({...own, hidden: own.hidden.filter(id => id !== rowId)}));

export const addAction = (char, id, type) => withOwn(char, own => ({
	// Adding a row that the player hid before shows it again.
	hidden: own.hidden.filter(key => key !== `${id}||${type}`),
	added: [...own.added.filter(a => a.feature !== id || a.type !== type), {feature: id, type}],
}));
