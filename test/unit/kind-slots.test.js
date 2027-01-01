// The slots of a Choice between skills, tools and languages.
import assert from "node:assert/strict";
import {test} from "node:test";
import {kindOfValue, kindsOf, placeSlots} from "../../client/src/lib/kind-slots.js";

const options = values => values.map(value => ({value}));

test("kind slots: only the kinds of the options are offered, in a fixed order", () => {
	assert.deepEqual(kindsOf(options(["language:elvish", "tool:smith's tools"])), ["tool", "language"]);
	assert.deepEqual(kindsOf(options(["tool:lute", "skill:arcana", "tool:flute"])), ["skill", "tool"]);
});

test("kind slots: the kind comes from the stored value", () => {
	assert.equal(kindOfValue("language:elvish"), "language");
	assert.equal(kindOfValue("tool:thieves' tools"), "tool");
});

test("kind slots: a value stays in its slot while the player fills the others", () => {
	assert.deepEqual(placeSlots(["", "skill:arcana"], ["skill:arcana"], 2), ["", "skill:arcana"]);
	assert.deepEqual(placeSlots(["", "skill:arcana"], ["tool:lute", "skill:arcana"], 2), ["tool:lute", "skill:arcana"]);
});

test("kind slots: an Answer that the app did not set from here fills the slots in order", () => {
	assert.deepEqual(placeSlots([], ["tool:lute", "language:elvish"], 2), ["tool:lute", "language:elvish"]);
	assert.deepEqual(placeSlots(["skill:arcana", ""], ["tool:lute"], 2), ["tool:lute", ""]);
});
