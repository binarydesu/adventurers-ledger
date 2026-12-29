// What a spell says, read straight from its data: the control for the tests of the spell cards.
import {stripTags} from "../../shared/util.js";

/** Fields that are no text for the reader, such as the way that a table looks. */
const SKIP = new Set(["type", "style", "colStyles", "tag", "source", "page", "href", "data", "prop", "displayName", "width"]);
const words = text => text.match(/[\p{L}\p{N}]+/gu) || [];

/** Every word of the entries in their order. A cell with a range of a die has its two numbers. */
export function wordsOfEntries (node, out = []) {
	if (typeof node === "string") out.push(...words(stripTags(node.replace(/\{@chance (\d+)(\|\|[^{}]*)?\}/g, "$1 percent"))));
	else if (typeof node === "number") out.push(String(node));
	else if (Array.isArray(node)) for (const x of node) wordsOfEntries(x, out);
	else if (node && typeof node === "object") {
		if (node.type === "cell" && node.roll) return wordsOfEntries(node.roll.exact ?? [node.roll.min, node.roll.max], out);
		const {name, caption, colLabels, colLabelRows, ...rest} = node;
		for (const part of [name, caption, colLabels, colLabelRows]) wordsOfEntries(part, out);
		for (const [key, value] of Object.entries(rest)) if (!SKIP.has(key)) wordsOfEntries(value, out);
	}
	return out;
}

export const wordsOfText = text => words(text);
