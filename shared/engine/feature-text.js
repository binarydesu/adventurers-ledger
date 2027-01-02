// The one way from the entries of a feature to the sentences that the readers of texts know. A reader gets blocks with
// sentences that have no tags and the usual words, and it only looks for its forms in them. The data is untrusted, so
// this module limits the depth of the entries, the number of blocks and the length of a sentence.
import {plainAttack} from "./attack-words.js";
import {usualUses} from "./uses/wording.js";
import {stripTags, lc} from "../util.js";

/** The longest sentence that a reader takes. A longer one has no known form. */
export const MAX_SENTENCE = 600;
/** How deep an entry can stand in other entries. */
export const MAX_DEPTH = 8;
const MAX_BLOCKS = 60;
const NAME_LENGTH = 60;

/** One form of the apostrophe and of the space. */
const plainSigns = text => text.replace(/’/g, "'").replace(/\s+/g, " ");

/** Some books forget the period: "to make unarmed strikes When you hit with it, ...", "for 1 minute Once you use this trait" */
const NO_PERIOD = new RegExp("(?<=[a-z)]) (?=(?:You (?:can|can't|have|gain|regain)|(?:Once|When|If|While) you|(?:When|If) (?:an?|the)"
	+ "|As an? (?:bonus )?(?:action|reaction)|For the duration|On a (?:failed|successful)|The target) [a-z]|As an? (?:bonus )?(?:action|reaction),)", "g");
/** "of your choice.Your unarmed strikes deal": there is no space behind the period. */
const NO_SPACE = /(?<=[a-z])\.(?=(?:You|Your|When|If) )/g;
const withPeriods = text => text.replace(NO_PERIOD, ". ").replace(NO_SPACE, ". ");

const MAX_KNOWN = 20000;
/**
 * The same function that remembers what it gave for a text. The sheet is calculated after every change, and its texts stay
 * the same. The lists are frozen, because all callers get the same one. A full memory starts again, so it never grows.
 */
function remembered (read) {
	const known = new Map();
	return text => {
		const before = known.get(text);
		if (before) return before;
		if (known.size >= MAX_KNOWN) known.clear();
		const list = Object.freeze(read(text));
		known.set(text, list);
		return list;
	};
}

/** The end of a sentence, also where the period is missing: "is halved In addition, you gain". The period of "saves vs. poison" and "30 ft. of you" is none. */
const SENTENCE_END = /(?<=[a-z]) (?=(?:In addition|Additionally|As an action), )|(?<=[.!?])(?<!\b(?:vs|i\.e|e\.g)\.)(?<!\bft\.(?=\s+[a-z(]))\s+/;
/** Some books part the story of an item from what it does: "Appearance: ...", "Rules: While wearing this ring, ...". */
const RULES_LEAD = /^\s*Rules: /;
const withoutLead = text => plainSigns(stripTags(text)).replace(RULES_LEAD, "");
/** The sentences of a text, without tags. */
export const sentences = remembered(text => withPeriods(withoutLead(text)).split(SENTENCE_END).map(s => s.trim()).filter(Boolean));

/** Lower case, with one form of the apostrophe and of the space. */
export const lowerWords = text => lc(plainSigns(text));

// ---------- What each reader needs ----------

/** Entries that are not about the feature: random effects, sidebars and stat blocks. */
export const NOT_ABOUT_FEATURE = ["table", "image", "gallery", "inset", "insetReadaloud", "quote", "statblock", "statblockInline"];

/** A block with such a name describes the weapon of the feature around it. */
const PLAIN_NAME = /^(?:statistics?|stats|offen[sc]e|attacks?|weapons?|damage|melee|ranged|propert(?:y|ies)|traits?|activation|range)$/i;
/** Names of blocks that are no benefit of their own. Their texts are about the complete feature. */
export const PLAIN_PART = /^(?:number of uses|uses?|using .+|activation|duration)$/i;

/**
 * How a reader takes a text:
 * - `tooLong`: what happens to a sentence over the limit: "drop", or "keep" for a reader that looks at the length itself
 * - `wording(sentence)`: the sentence in the usual words, as a list, because one sentence can have two in it
 * - `blockName(name, type, around)`: the name of the block that a named entry opens, or undefined when it opens none.
 *   `around` is the name of the block around it.
 */
const AS_WRITTEN = {
	tooLong: "drop",
	wording: sentence => [sentence],
	blockName: () => undefined,
};

/** For the weapons and the unarmed strikes of a feature. */
const FOR_WEAPONS = {
	...AS_WRITTEN,
	wording: plainAttack,
	blockName (name, type, around) {
		if (type === "list") return undefined;
		return PLAIN_NAME.test(name) ? around : name;
	},
};

/** For natural weapons. A paragraph with a very long sentence gives nothing, so the reader must see it. */
const FOR_NATURAL_WEAPONS = {
	...FOR_WEAPONS,
	tooLong: "keep",
};

/** For the attack of a bonus action or a reaction. */
const FOR_TURNS = {...AS_WRITTEN, wording: sentence => [lc(sentence)]};

/** For the number of uses. */
const FOR_USES = {
	...AS_WRITTEN,
	wording: sentence => [lc(sentence).replace(/\bcannot\b/g, "can't").replace(/\bcomplete(?= a (?:short|long)\b)/g, "finish")],
	blockName: name => (PLAIN_PART.test(name) ? null : name.trim().slice(0, NAME_LENGTH)),
};

/** For the number of uses of a feature, also in the many words of homebrew. */
const FOR_FEATURE_USES = {...FOR_USES, wording: sentence => FOR_USES.wording(sentence).map(usualUses)};

export const READING = {
	asWritten: AS_WRITTEN, weapons: FOR_WEAPONS, naturalWeapons: FOR_NATURAL_WEAPONS, turns: FOR_TURNS, uses: FOR_USES, featureUses: FOR_FEATURE_USES,
};

// ---------- From the entries to the sentences ----------

const inWordsOf = ({tooLong, wording}) => text => sentences(text).flatMap(sentence => {
	if (sentence.length <= MAX_SENTENCE) return wording(sentence);
	return tooLong === "keep" ? [sentence] : [];
});
const readBy = new WeakMap();

/** The sentences of one text in the words of a reader. `reading` is one of READING. */
export function sentencesOf (text, reading) {
	if (!readBy.has(reading)) readBy.set(reading, remembered(inWordsOf(reading)));
	return readBy.get(reading)(String(text));
}

/** The name of an entry without the period or the colon at its end. */
const nameOf = ({name}) => (typeof name === "string" ? stripTags(name).replace(/\s*[.:]\s*$/, "") : "");

/** What stands in an entry. The player did not take all features of a list of options, and the text does not say which. */
function childrenOf ({type, entries, items, entry}) {
	const inner = entries ?? items ?? entry;
	return type === "options" && Array.isArray(inner) ? inner.filter(child => child?.type !== "optfeature") : inner;
}

/**
 * The blocks of a text: [{name, texts, lines, raw, above, items}]. An entry without a name belongs to the block around it.
 * - `texts`: the sentences of each paragraph, and `lines` the same in one list
 * - `raw`: the paragraphs as the data has them, with their tags
 * - `above`: the sentences before the block
 * - `items`: the references to items in it
 * `leavesOut(entry)` says which entries do not count. `reading` is one of READING.
 */
export function blocksOf (name, entries, reading, leavesOut = () => false) {
	const {blockName} = reading;
	const blocks = [];
	const open = (ownName, above) => {
		const block = {name: ownName, texts: [], lines: [], raw: [], above, items: []};
		blocks.push(block);
		return block;
	};
	const addText = (block, text) => {
		const lines = sentencesOf(text, reading);
		block.texts.push(lines);
		block.lines.push(...lines);
		block.raw.push(text);
	};
	const walk = (node, block, depth) => {
		if (node == null || depth > MAX_DEPTH || blocks.length > MAX_BLOCKS) return;
		if (typeof node === "string") return void addText(block, node);
		if (Array.isArray(node)) return node.forEach(child => walk(child, block, depth));
		if (typeof node !== "object" || leavesOut(node)) return;
		if (node.type === "statblock" && node.tag === "item") block.items.push(node);
		if (NOT_ABOUT_FEATURE.includes(node.type)) return;
		const ownName = nameOf(node) ? blockName(nameOf(node), node.type, block.name) : undefined;
		const inner = ownName === undefined ? block : open(ownName, [...block.above, ...block.lines]);
		if (node.type === "list" && reading.pointsApart && Array.isArray(node.items)) {
			// Only what stands before the list counts for its points, and no point counts for another one.
			const above = [...inner.above, ...inner.lines];
			return node.items.forEach(item => walk(item, open(inner.name, above), depth + 1));
		}
		walk(childrenOf(node), inner, depth + 1);
	};
	walk(entries, open(name, []), 0);
	return blocks;
}

/** All texts at any place of the entries, with their tags, also the ones of tables. */
export function allTexts (node, out = [], depth = 0) {
	if (typeof node === "string") out.push(node);
	else if (node && typeof node === "object" && depth < MAX_DEPTH) for (const child of Object.values(node)) allTexts(child, out, depth + 1);
	return out;
}

/** The same without tags. */
export const plainTexts = entries => allTexts(entries).map(stripTags);

/** The match of the first sentence that has one of the forms, or null. */
export function findForm (lines, forms) {
	for (const line of lines) {
		const form = forms.find(expr => expr.test(line));
		if (form) return form.exec(line);
	}
	return null;
}

const CHOOSES_FROM = /\bchoose (?:one|two|three|four|five|\d) [^.]{0,300}\b(?:following|below)\b/i;

/** The entries without the lists and the parts of which the player takes only some: "Choose three traits from the list below." */
export function withoutChoices (entries, depth = 0) {
	if (!Array.isArray(entries) || depth > MAX_DEPTH) return [];
	const isChoice = entries.some(entry => typeof entry === "string" && CHOOSES_FROM.test(stripTags(entry)));
	return entries.filter(entry => typeof entry === "string" || (!isChoice && entry?.type !== "options"))
		.map(entry => (Array.isArray(entry?.entries) ? {...entry, entries: withoutChoices(entry.entries, depth + 1)} : entry));
}

/**
 * A reader for one question to the sentences of an entry: `ask(sentence)` gives a value or nothing. The reader returns the
 * values as a list. It asks each text once, because the sheet is calculated after every change. `partOf` gives the part of
 * the entries that counts.
 */
export function sentenceReader (ask, partOf = entries => entries) {
	const known = new WeakMap();
	return entries => {
		if (!Array.isArray(entries)) return [];
		if (!known.has(entries)) known.set(entries, allTexts(partOf(entries)).flatMap(sentences).map(ask).filter(Boolean));
		return known.get(entries);
	};
}
