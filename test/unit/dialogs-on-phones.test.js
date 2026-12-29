// Each dialog is open once in a test on a phone. A new dialog without a line in `DIALOGS` of test/helpers/phone-pages.mjs fails here.
import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {parseSync} from "vite";
import {DIALOGS} from "../helpers/phone-pages.mjs";

const root = path.resolve(import.meta.dirname, "../..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const files = dir => fs.readdirSync(path.join(root, dir), {recursive: true}).filter(f => f.endsWith(".jsx")).sort().map(f => path.join(dir, f));

/** "Clocks.jsx clock.title": the file and the first key of the title, or its code. A second one with the same title gets a 2. */
function dialogsOf (file) {
	const code = read(file);
	const found = [];
	const titles = new Map(); // the constants of the file with the name "title"
	const walk = node => {
		if (!node || typeof node !== "object") return;
		if (Array.isArray(node)) return node.forEach(walk);
		if (node.type === "VariableDeclarator" && node.id.name === "title" && node.init) titles.set("title", code.slice(node.init.start, node.init.end));
		if (node.type === "JSXOpeningElement" && node.name.name === "Modal") {
			const value = node.attributes.find(a => a.name?.name === "title").value;
			const text = value.type === "JSXExpressionContainer" ? code.slice(value.expression.start, value.expression.end) : value.value;
			const source = titles.get(text) ?? text;
			found.push(`${path.basename(file)} ${/\bt\([^"`)]*["`]([\w.]+?)\.?["`$]/.exec(source)?.[1] ?? source}`);
		}
		for (const key in node) walk(node[key]);
	};
	walk(parseSync(file, code).program);
	return found.map((name, i) => {
		const n = found.slice(0, i).filter(other => other === name).length;
		return n ? `${name} ${n + 1}` : name;
	});
}

test("a test on a phone opens each dialog", () => {
	const dialogs = files("client/src").flatMap(dialogsOf);
	assert.ok(dialogs.length > 40, "the search finds the dialogs");
	assert.deepEqual(Object.keys(DIALOGS).sort(), dialogs.sort());
	const tests = ["test/helpers/phone-pages.mjs", ...["e2e", "static", "hosted"].map(e => `test/${e}/phone.spec.js`)].map(read).join("\n");
	const missing = Object.entries(DIALOGS).filter(([, where]) => !where.startsWith("—") && !tests.includes(`check("${where}")`) && !tests.includes(`seen("${where}")`));
	assert.deepEqual(missing, []);
});
