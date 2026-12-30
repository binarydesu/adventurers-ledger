// The named blocks in the text of a feature, each with its sentences. feature-weapons.js and better-strikes.js look for
// their forms in them. The data is untrusted, so the walk and the length of a sentence have limits.
import {plainAttack} from "./attack-words.js";
import {stripTags} from "../util.js";
import {sentences} from "./text-grants.js";

const MAX_DEPTH = 6;
const MAX_BLOCKS = 40;
/** A longer sentence has no known form. */
const MAX_SENTENCE = 400;

/** A block with such a name describes the weapon of the feature around it. */
const PLAIN_NAME = /^(?:statistics?|stats|offen[sc]e|attacks?|weapons?|damage|melee|ranged|propert(?:y|ies)|traits?|activation|range)$/i;
/** The player took one of these options for good, and the text does not say which. */
export const PICK = new RegExp([
	"\\b(?:choose|choice of) (?:one|two|an?)\\b", "\\bone of the following\\b",
	// "Choose the fist, the crown, or the eye"
	"\\bchoose (?:the|your) [^.]{1,80},? or ",
	// "You get 2 enhancements", but not "you get 2 ki points"
	"\\byou get (?:\\d|two|three) (?!feet\\b|(?:[a-z]+ )?(?:hit )?points?\\b)[a-z]+s\\b",
].join("|"), "i");

const plain = text => sentences(text).filter(line => line.length <= MAX_SENTENCE).flatMap(plainAttack);

/** The match of the first sentence that has one of the forms, or null. */
export function findForm (lines, forms) {
	for (const line of lines) {
		const form = forms.find(expr => expr.test(line));
		if (form) return form.exec(line);
	}
	return null;
}

/**
 * The blocks of a text: [{name, lines, above, items}]. A block without a name belongs to the one around it. `above` has
 * the sentences before the block, and `items` the references to items in it.
 */
export function blocksOf (name, entries) {
	const blocks = [];
	const walk = (node, block, depth) => {
		if (node == null || depth > MAX_DEPTH || blocks.length > MAX_BLOCKS) return;
		if (typeof node === "string") return void block.lines.push(...plain(node));
		if (Array.isArray(node)) return node.forEach(child => walk(child, block, depth));
		if (typeof node !== "object") return;
		if (node.type === "statblock") return void (node.tag === "item" && block.items.push(node));
		if (![undefined, "entries", "section", "list", "item", "options"].includes(node.type)) return;
		let inner = block;
		if (typeof node.name === "string" && node.name && node.type !== "list") {
			const own = stripTags(node.name).replace(/\s*[.:]\s*$/, "");
			inner = {name: PLAIN_NAME.test(own) ? block.name : own, lines: [], above: [...block.above, ...block.lines], items: []};
			blocks.push(inner);
		}
		walk(node.entries ?? node.items ?? node.entry, inner, depth + 1);
	};
	const own = {name, lines: [], above: [], items: []};
	blocks.push(own);
	walk(entries, own, 0);
	return blocks;
}
