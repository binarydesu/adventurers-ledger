import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import en from "../../client/src/i18n/en.js";
import {LANGUAGES} from "../../client/src/i18n/index.js";

const root = path.resolve(import.meta.dirname, "../..");
const placeholders = s => (typeof s === "string" ? [...s.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort() : []);

async function sourceFiles (dir) {
	const out = [];
	for (const ent of await fs.readdir(dir, {withFileTypes: true})) {
		const p = path.join(dir, ent.name);
		if (ent.isDirectory()) out.push(...await sourceFiles(p));
		else if (/\.(jsx?|mjs)$/.test(ent.name)) out.push(p);
	}
	return out;
}

/** The keys where a translation differs from the English texts: a key too much or too few, or other placeholders. */
const differences = (dict, base) => [...new Set([...Object.keys(dict), ...Object.keys(base)])].filter(k => !(k in dict) || !(k in base) || String(placeholders(dict[k])) !== String(placeholders(base[k])));

test("every translation has the same keys and placeholders as English", () => {
	assert.deepEqual(differences({a: "{n} von {total}", b: "x", d: "{m}"}, {a: "{total}: {n}", c: "x", d: "{n}"}), ["b", "d", "c"], "the comparison finds what is wrong");
	for (const [code, {dict}] of Object.entries(LANGUAGES)) assert.deepEqual(differences(dict, en), [], code);
});

test("every literal translation key used in the code exists in en.js", async () => {
	const files = [...await sourceFiles(path.join(root, "client/src")), ...await sourceFiles(path.join(root, "shared"))];
	const missing = new Set();
	for (const f of files) {
		const src = await fs.readFile(f, "utf8");
		for (const m of src.matchAll(/\bt\(\s*"([a-zA-Z][\w.]*)"/g)) if (!(m[1] in en)) missing.add(`${m[1]} (${path.relative(root, f)})`);
		for (const m of src.matchAll(/\b(?:labelKey|key):\s*"((?:choice|warn|pool|feature|origin)\.[\w.]+)"/g)) if (!(m[1] in en)) missing.add(`${m[1]} (${path.relative(root, f)})`);
		for (const m of src.matchAll(/\bthis\.warn\(\s*"([\w.]+)"/g)) if (!(m[1] in en)) missing.add(`${m[1]} (${path.relative(root, f)})`);
	}
	assert.deepEqual([...missing], []);
});
