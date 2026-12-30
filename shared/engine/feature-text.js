// The one way from the entries of a feature to the sentences that the readers of texts know. A reader gets blocks with
// sentences that have no tags and the usual words, and it only looks for its forms in them. The data is untrusted, so
// this module limits the depth of the entries, the number of blocks and the length of a sentence.
import {plainAttack} from "./attack-words.js";
import {stripTags, lc} from "../util.js";

/** The longest sentence that a reader takes. A longer one has no known form. */
export const MAX_SENTENCE = 600;
/** How deep an entry can stand in other entries. */
export const MAX_DEPTH = 8;
const NAME_LENGTH = 60;

/** The sentences of a text, without tags. */
export const sentences = text => stripTags(text).split(/(?<=[.!?])\s+/).map(s => s.trim()).filter(Boolean);

/** Lower case, with one form of the apostrophe and of the space. */
export const lowerWords = text => lc(text).replace(/’/g, "'").replace(/\s+/g, " ");

// ---------- What each reader needs ----------

/** Entries that are not about the feature: random effects, sidebars and stat blocks. */
export const NOT_ABOUT_FEATURE = ["table", "image", "gallery", "inset", "insetReadaloud", "quote", "statblock", "statblockInline"];
const READ_TYPES = [undefined, "entries", "section", "list", "item", "options"];

/** A block with such a name describes the weapon of the feature around it. */
const PLAIN_NAME = /^(?:statistics?|stats|offen[sc]e|attacks?|weapons?|damage|melee|ranged|propert(?:y|ies)|traits?|activation|range)$/i;
/** Names of blocks that are no benefit of their own. Their texts are about the complete feature. */
export const PLAIN_PART = /^(?:number of uses|uses?|using .+|activation|duration)$/i;

/** The books forget the period here: "to make unarmed strikes When you hit with it, ..." */
const NO_PERIOD = /(?<=[a-z]) (?=(?:When|If) you hit\b)/g;
/** "of your choice.Your unarmed strikes deal": there is no space behind the period. */
const NO_SPACE = /(?<=[a-z])\.(?=(?:You|Your|When|If) )/g;

/**
 * How a reader takes a text:
 * - `maxDepth`, `maxBlocks` and `maxSentence` are its limits
 * - `tooLong`: what happens to a longer sentence: "drop", "cut", or "keep" for a reader that looks at the length itself
 * - `mend(text)`: corrects a text before it is split into sentences
 * - `wording(sentence)`: the sentence in the usual words, as a list, because one sentence can have two in it
 * - `reads(type)`: whether an entry of this type counts
 * - `blockName(name, type, around)`: the name of the block that a named entry opens, or undefined when it opens none.
 *   `around` is the name of the block around it.
 */
const AS_WRITTEN = {
	maxDepth: MAX_DEPTH,
	maxBlocks: 60,
	maxSentence: 400,
	tooLong: "drop",
	mend: text => text,
	wording: sentence => [sentence],
	reads: () => true,
	blockName: () => undefined,
};

/** For the weapons and the unarmed strikes of a feature. */
const FOR_WEAPONS = {
	...AS_WRITTEN,
	maxDepth: 6,
	maxBlocks: 40,
	wording: plainAttack,
	reads: type => READ_TYPES.includes(type),
	blockName (name, type, around) {
		if (type === "list") return undefined;
		return PLAIN_NAME.test(name) ? around : name;
	},
};

/** For natural weapons. A paragraph with a very long sentence gives nothing, so the reader must see it. */
const FOR_NATURAL_WEAPONS = {
	...FOR_WEAPONS,
	maxDepth: 4,
	tooLong: "keep",
	mend: text => text.replace(NO_PERIOD, ". ").replace(NO_SPACE, ". "),
};

/** For the attack of a bonus action or a reaction. */
const FOR_TURNS = {...AS_WRITTEN, maxSentence: MAX_SENTENCE, wording: sentence => [lowerWords(sentence)]};

/** For the number of uses. */
const FOR_USES = {
	...AS_WRITTEN,
	maxDepth: 4,
	maxSentence: MAX_SENTENCE,
	tooLong: "cut",
	wording: sentence => [lowerWords(sentence).replace(/\bcannot\b/g, "can't").replace(/\bcomplete(?= a (?:short|long)\b)/g, "finish")],
	reads: type => !NOT_ABOUT_FEATURE.includes(type),
	blockName: name => (PLAIN_PART.test(name) ? null : name.trim().slice(0, NAME_LENGTH)),
};

export const READING = {asWritten: AS_WRITTEN, weapons: FOR_WEAPONS, naturalWeapons: FOR_NATURAL_WEAPONS, turns: FOR_TURNS, uses: FOR_USES};

// ---------- From the entries to the sentences ----------

/** The sentences of one text in the words of a reader. `reading` is one of READING. */
export function sentencesOf (text, {mend, maxSentence, tooLong, wording}) {
	return sentences(mend(String(text))).flatMap(sentence => {
		if (sentence.length <= maxSentence) return wording(sentence);
		if (tooLong === "drop") return [];
		return tooLong === "cut" ? wording(sentence.slice(0, maxSentence)) : [sentence];
	});
}

/** The name of an entry without the period or the colon at its end. */
const nameOf = ({name}) => (typeof name === "string" ? stripTags(name).replace(/\s*[.:]\s*$/, "") : "");

/**
 * The blocks of a text: [{name, texts, lines, raw, above, items}]. An entry without a name belongs to the block around it.
 * - `texts`: the sentences of each paragraph, and `lines` the same in one list
 * - `raw`: the paragraphs as the data has them, with their tags
 * - `above`: the sentences before the block
 * - `items`: the references to items in it
 * `leavesOut(entry)` says which entries do not count. `reading` is one of READING.
 */
export function blocksOf (name, entries, reading, leavesOut = () => false) {
	const {maxDepth, maxBlocks, reads, blockName} = reading;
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
		if (node == null || depth > maxDepth || blocks.length > maxBlocks) return;
		if (typeof node === "string") return void addText(block, node);
		if (Array.isArray(node)) return node.forEach(child => walk(child, block, depth));
		if (typeof node !== "object" || leavesOut(node)) return;
		if (node.type === "statblock" && node.tag === "item") block.items.push(node);
		if (!reads(node.type)) return;
		const ownName = nameOf(node) ? blockName(nameOf(node), node.type, block.name) : undefined;
		const inner = ownName === undefined ? block : open(ownName, [...block.above, ...block.lines]);
		walk(node.entries ?? node.items ?? node.entry, inner, depth + 1);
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
