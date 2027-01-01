import test from "node:test";
import assert from "node:assert/strict";
import {disadvantageKey, rollModeOfKeys} from "../../client/src/lib/roll-keys.js";

test("Shift rolls with advantage, Ctrl or Cmd with disadvantage", () => {
	assert.equal(rollModeOfKeys({shiftKey: true}), "advantage");
	assert.equal(rollModeOfKeys({ctrlKey: true}), "disadvantage");
	assert.equal(rollModeOfKeys({metaKey: true}), "disadvantage", "a click with Ctrl rolls nothing on a Mac");
	assert.equal(rollModeOfKeys({shiftKey: true, metaKey: true}), "advantage");
	for (const none of [{}, null, undefined]) assert.equal(rollModeOfKeys(none), null);
});

test("the sheet names the key that the keyboard has", () => {
	assert.equal(disadvantageKey("MacIntel"), "Cmd");
	for (const other of ["Win32", "Linux x86_64", "", undefined]) assert.equal(disadvantageKey(other), "Ctrl");
});
