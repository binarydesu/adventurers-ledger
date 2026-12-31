// docs/FEATURE-TESTS.md names a test for each feature of docs/FEATURES.md, or says that no test checks it. This test finds a
// feature without an entry, an entry without a feature, and a test that was renamed or removed.
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync, existsSync} from "node:fs";

const root = new URL("../../", import.meta.url);
const read = path => readFileSync(new URL(path, root), "utf8");

/** The lines of the feature list, without the promises of version 1, which are no features. */
function features () {
	const list = read("docs/FEATURES.md").split("\n## What version 1 promises")[0];
	return [...list.matchAll(/^ *- (.+)$/gm)].map(m => m[1]);
}

/** The entries of the second file: [{start, tests: [{file, name}], gaps: []}]. */
function entries () {
	const out = [];
	const body = read("docs/FEATURE-TESTS.md").split("\n## ").slice(1).join("\n## ");
	for (const line of body.split("\n")) {
		if (line.startsWith("- ")) out.push({start: line.slice(2), tests: [], gaps: []});
		else if (line.startsWith("  - GAP: ")) out.at(-1).gaps.push(line.slice(9));
		else if (line.startsWith("  - ")) {
			const [, file, name] = line.match(/^ {2}- (\S+): (.+)$/) || [];
			assert.ok(name, `not a test line: ${line}`);
			out.at(-1).tests.push({file, name});
		}
	}
	return out;
}

/** The names of the tests of one file, as its code writes them. */
function namesIn (file) {
	const names = read(`test/${file}`).matchAll(/^\s*(?:test|it|both)\(\s*(["'`])((?:\\.|(?!\1).)*)\1/gm);
	return new Set([...names].map(m => m[2]));
}

test("every feature has an entry with a test or a named gap", () => {
	const lines = features();
	const list = entries();
	assert.ok(lines.length > 100 && list.length > 100, "the test reads both files");
	const withoutEntry = lines.filter(line => list.filter(e => line.startsWith(e.start)).length !== 1);
	assert.deepEqual(withoutEntry, [], "give each of these features one entry in docs/FEATURE-TESTS.md");
	const withoutFeature = list.filter(e => lines.filter(line => line.startsWith(e.start)).length !== 1).map(e => e.start);
	assert.deepEqual(withoutFeature, [], "each entry starts like exactly one line of docs/FEATURES.md");
	const empty = list.filter(e => !e.tests.length && !e.gaps.length).map(e => e.start);
	assert.deepEqual(empty, [], "name a test, or write a GAP line");
});

test("every named test is there", () => {
	const wrong = entries().flatMap(e => e.tests)
		.filter(({file, name}) => !existsSync(new URL(`test/${file}`, root)) || !namesIn(file).has(name))
		.map(({file, name}) => `${file}: ${name}`);
	assert.deepEqual(wrong, []);
});

test("the gaps", t => {
	const open = entries().filter(e => e.gaps.length);
	const none = open.filter(e => !e.tests.length).length;
	t.diagnostic(`${open.length} features have a gap, ${none} of them have no test at all`);
});
