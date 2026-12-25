// The texts for speeds: those of the character in the print view, and those of a species of the data.
import test from "node:test";
import assert from "node:assert/strict";
import {sheetSpeedText, speedText} from "../../client/src/lib/speed.js";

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

test("species: a speed as fast as walking shows the walking speed", () => {
	assert.equal(speedText({walk: 30, fly: true}), "30 ft., fly 30 ft.");
	assert.equal(speedText({climb: true, walk: {number: 25, condition: "..."}}), "climb 25 ft., 25 ft.");
	assert.equal(speedText({fly: true}), "", "no walking speed to compare with");
});

test("species: a speed with a condition shows its number, and what is no speed stays out", () => {
	assert.equal(speedText({walk: 30, fly: {number: 30, condition: "..."}}), "30 ft., fly 30 ft.");
	assert.equal(speedText({walk: 30, fly: 50, canHover: true, choose: {from: ["swim"], amount: 30}}), "30 ft., fly 50 ft.");
	for (const bad of [null, "fast", {}, {number: "x"}, {toString: 1, valueOf: 1}, [], false]) assert.equal(speedText({walk: 30, swim: bad}), "30 ft.", JSON.stringify(bad));
});

test("species: a speed with only numbers looks the same as before", () => {
	assert.equal(speedText({walk: 35}), "35 ft.");
	assert.equal(speedText({walk: 30, fly: 40, swim: 0}), "30 ft., fly 40 ft.");
	assert.equal(speedText({walk: 0, fly: 40}), "fly 40 ft.");
	assert.equal(speedText(25), "25 ft.");
	assert.equal(speedText(null), "");
});
