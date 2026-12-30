// When the app asks for a new file, what a file has besides the documents, and the older files in the folder.
import {test} from "node:test";
import assert from "node:assert/strict";
import {saveIsDue} from "../../client/src/lib/save-due.js";
import {olderFile} from "../../client/src/lib/folder-files.js";
import {readSettings, takeSettings} from "../../client/src/lib/settings.js";

const NOW = Date.parse("2026-12-20T12:00:00Z");
const due = (savedAt, unsavedSince) => saveIsDue({savedAt, unsavedSince}, NOW);

test("a file is due without any file, or when a change is not in a file for seven days", () => {
	assert.equal(due(null, null), true);
	assert.equal(due("2026-12-19", "2026-12-20T11:00:00Z"), false);
	assert.equal(due("2026-11-01", "2026-12-14T12:00:00Z"), false);
	assert.equal(due("2026-11-01", "2026-12-13T12:00:00Z"), true);
});

test("where the browser can delete the data of an unused page, a file is due after one day", () => {
	const soon = (savedAt, unsavedSince) => saveIsDue({savedAt, unsavedSince, mayDelete: true}, NOW);
	assert.equal(soon("2026-12-19", "2026-12-19T13:00:00Z"), false);
	assert.equal(soon("2026-12-19", "2026-12-19T12:00:00Z"), true);
	assert.equal(soon("2020-01-02", false), false, "the file has everything");
	assert.equal(soon(null, null), true);
});

test("an old file is enough while nothing changes", () => {
	assert.equal(due("2020-01-02", false), false);
});

test("a browser that an older version used: the day of its file counts, and a damaged day asks", () => {
	assert.equal(due("2026-12-15", null), false);
	assert.equal(due("2026-12-01", null), true);
	assert.equal(due("never", null), true);
});

test("the first save of a day keeps the last file of the day before", () => {
	const friday = new Date(2026, 11, 18, 20).getTime();
	assert.equal(olderFile("adventurers-ledger-ab12.json", friday, new Date(2026, 11, 18, 23, 59).getTime()), null);
	assert.equal(olderFile("adventurers-ledger-ab12.json", friday, new Date(2026, 11, 19, 0, 1).getTime()), "adventurers-ledger-ab12-friday.json");
	assert.equal(olderFile("adventurers-ledger-ab12.json", friday, new Date(2026, 11, 25, 20).getTime()), "adventurers-ledger-ab12-friday.json");
	assert.equal(olderFile("adventurers-ledger-ab12.json", null, NOW), null);
});

const memory = (start = {}) => {
	const rows = new Map(Object.entries(start));
	return {rows, get: (key, dflt = null) => rows.get(key) ?? dflt, set: (key, value) => void rows.set(key, value)};
};

test("the settings go from one browser to another", () => {
	const old = memory({"ledger.night": true, "ledger.initGroup": false, "ledger.secretRolls": ["party0001"], "ledger.source": {login: {pass: "x"}}});
	const settings = readSettings(old);
	assert.deepEqual(settings, {night: true, initGroup: false, secretRolls: ["party0001"]}, "no login, and nothing that was never set");
	const next = memory({"ledger.night": false, "ledger.secretRolls": ["party0002"]});
	takeSettings(next, settings);
	assert.equal(next.rows.get("ledger.night"), true);
	assert.equal(next.rows.get("ledger.initGroup"), false);
	assert.deepEqual(next.rows.get("ledger.secretRolls"), ["party0002", "party0001"], "no file switches secret rolls off");
});

test("damaged settings of a file change nothing", () => {
	for (const bad of [undefined, null, 5, "x", [], {night: "yes", secretRolls: "x", other: true}, {secretRolls: [5, "x".repeat(65), "../a"]}]) {
		const next = memory();
		takeSettings(next, bad);
		assert.deepEqual([...next.rows], []);
	}
});
