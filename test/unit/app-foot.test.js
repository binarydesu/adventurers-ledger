// The links in the last line of each page fill the forms on GitHub. GitHub ignores a name that the form does not have.
import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "../..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

test("feedback: the forms on GitHub have the fields and the editions of the app", () => {
	const names = [...read("client/src/components/AppFoot.jsx").matchAll(/form\("(\w+\.yml)"\)/g)].map(m => m[1]);
	assert.deepEqual(names, ["problem.yml", "idea.yml"]);
	const editions = [...read("client/src/lib/edition.js").match(/EDITION = (.*);/)[1].matchAll(/"(\w+)"/g)].map(m => m[1]);
	for (const name of names) {
		const form = read(`.github/ISSUE_TEMPLATE/${name}`);
		for (const id of ["version", "edition"]) assert.match(form, new RegExp(`id: ${id}\\n`), name);
		assert.deepEqual([...form.matchAll(/^ {8}- (\w+)$/gm)].map(m => m[1]).toSorted(), editions.toSorted(), name);
	}
});
