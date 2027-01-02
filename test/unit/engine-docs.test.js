// Holds docs/engine to the code: the example runs, the named functions exist, and the page of the result names each field.
import test from "node:test";
import assert from "node:assert/strict";
import {execFile} from "node:child_process";
import fs from "node:fs";
import {fileURLToPath} from "node:url";
import {promisify} from "node:util";
import {newCharacter} from "../../shared/character.js";
import {classKey} from "../../shared/engine/data-index.js";
import {fill, pick, setLevel} from "../../shared/engine/decisions.js";
import {fixtureIndex, seededRand} from "../helpers/helpers.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const page = name => fs.readFileSync(`${ROOT}docs/engine/${name}`, "utf8");

test("the example of docs/engine runs with the free rules, in both rules versions", async () => {
	for (const ruleset of ["2014", "2024"]) {
		const {stdout} = await promisify(execFile)(process.execPath, [`${ROOT}scripts/engine-example.mjs`, "--ruleset", ruleset]);
		assert.match(stdout, /level 5 Fighter\n/);
		assert.match(stdout, /AC \d+ {2}HP \d+/);
		assert.doesNotMatch(stdout, /Warning:/);
	}
});

test("each function that PLAY.md names is an export of its module", async () => {
	const rows = [...page("PLAY.md").matchAll(/^\| `(shared\/[\w/-]+\.js)` \| (.+) \|$/gm)];
	assert.ok(rows.length > 10);
	for (const [, file, cell] of rows) {
		const module = await import(`${ROOT}${file}`);
		for (const [, name] of cell.split(" gives ")[0].matchAll(/`(\w+)`/g)) assert.equal(typeof module[name], "function", `${file}: ${name}`);
	}
});

test("RESULT.md names each field of the result and of the sheet", async () => {
	const {idx} = await fixtureIndex();
	const named = new Set([...page("RESULT.md").matchAll(/`(\w+)`/g)].map(m => m[1]));
	for (const cls of idx.classes.values()) {
		const picked = pick(newCharacter(), idx, "class", classKey(cls)).char;
		const {result} = fill(setLevel(picked, idx, 5).char, idx, {rand: seededRand(3)});
		for (const field of [...Object.keys(result), ...Object.keys(result.sheet)]) assert.ok(named.has(field), `docs/engine/RESULT.md does not name "${field}"`);
	}
});
