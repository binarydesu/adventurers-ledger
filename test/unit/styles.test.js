// The style sheet is one file, so a class name has to have one owner.
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

const file = new URL("../../client/src/styles.css", import.meta.url);

/** The rules outside of "@media" and the like, with a single class as selector: [{name, props}]. */
function classRules (css) {
	const out = [];
	const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
	let depth = 0;
	let from = 0;
	for (let i = 0; i < text.length; i++) {
		if (text[i] === "{") {
			const selector = text.slice(from, i).trim();
			if (!depth && /^\.[\w-]+$/.test(selector)) {
				const body = text.slice(i + 1, text.indexOf("}", i));
				out.push({name: selector, props: new Map(body.split(";").filter(p => p.includes(":")).map(p => [p.slice(0, p.indexOf(":")).trim(), p.slice(p.indexOf(":") + 1).trim()]))});
			}
			depth++;
			from = i + 1;
		} else if (text[i] === "}") {
			depth--;
			from = i + 1;
		}
	}
	return out;
}

/** Class names with two rules that give one property two values. */
function clashes (css) {
	const seen = new Map();
	const out = [];
	for (const {name, props} of classRules(css)) {
		const before = seen.get(name) || new Map();
		for (const [prop, value] of props) if (before.has(prop) && before.get(prop) !== value) out.push(`${name}: ${prop}`);
		seen.set(name, new Map([...before, ...props]));
	}
	return out;
}

test("styles: two parts of the app do not use the same class name", async () => {
	assert.deepEqual(clashes(".row-a { gap: 1px; } @media print { .row-a { gap: 2px; } } .row-a { gap: 3px; }"), [".row-a: gap"], "the check finds a clash");
	assert.deepEqual(clashes(await readFile(file, "utf8")), []);
});
