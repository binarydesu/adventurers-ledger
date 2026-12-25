// The texts for speeds: those of the character in the print view.
import test from "node:test";
import assert from "node:assert/strict";
import {sheetSpeedText} from "../../client/src/lib/speed.js";

test("print view: a walking speed of 0 shows, with the other speeds beside it", () => {
	assert.equal(sheetSpeedText({walk: 0, fly: 40}), "walk 0 ft., fly 40 ft.");
	assert.equal(sheetSpeedText({walk: 0}), "walk 0 ft.");
	assert.equal(sheetSpeedText({walk: 0, fly: 0}), "walk 0 ft.");
});

test("print view: a character with a walking speed looks the same as before", () => {
	assert.equal(sheetSpeedText({walk: 30}), "walk 30 ft.");
	assert.equal(sheetSpeedText({walk: 30, fly: 0, swim: 15}), "walk 30 ft., swim 15 ft.");
	assert.equal(sheetSpeedText({fly: 40, walk: 25}), "fly 40 ft., walk 25 ft.");
});
