// What a user types into the dice roller of a 5etools site.
import test from "node:test";
import assert from "node:assert/strict";
import {typedRoll} from "../../client/src/lib/typed-roll.js";

test("dice become a roll, also with the command and the label of the site", () => {
	assert.deepEqual(typedRoll(" 2d6+3 "), {expression: "2d6+3", label: "2d6+3"});
	assert.deepEqual(typedRoll("/r 2d6+3"), {expression: "2d6+3", label: "2d6+3"});
	assert.deepEqual(typedRoll("Fire: 8d6"), {expression: "8d6", label: "Fire"});
});

test("what only the site knows is no roll of the app", () => {
	for (const text of ["", "/help", "/clear", "#macro", "4d6dl1", "2d4x4", "Fire:", "hello"]) assert.equal(typedRoll(text), null, text);
});
