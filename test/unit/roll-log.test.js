// The order of the rolls in the dice log and on the page of a party.
import test from "node:test";
import assert from "node:assert/strict";
import {withRoll} from "../../client/src/lib/roll-log.js";

const roll = (id, minute, more = {}) => ({id, at: `2026-01-01T10:${String(minute).padStart(2, "0")}:00.000Z`, ...more});
const ids = log => log.map(e => e.id);

test("a new roll is the first one, and the list has a limit", () => {
	const log = [roll("b", 2), roll("a", 1)];
	assert.deepEqual(ids(withRoll(log, roll("c", 3), 10)), ["c", "b", "a"]);
	assert.deepEqual(ids(withRoll(log, roll("c", 3), 2)), ["c", "b"]);
	assert.deepEqual(ids(withRoll([], roll("c", 3), 2)), ["c"]);
});

test("a roll that the DM shows later goes to the place of its time", () => {
	assert.deepEqual(ids(withRoll([roll("d", 4), roll("c", 3), roll("a", 1)], roll("b", 2), 10)), ["d", "c", "b", "a"]);
});

test("a roll that is in the list gets its new values and keeps its place", () => {
	const log = [roll("b", 2), roll("a", 1, {secret: true, partyId: "p"})];
	assert.deepEqual(withRoll(log, roll("a", 1, {secret: false}), 10), [roll("b", 2), roll("a", 1, {secret: false, partyId: "p"})]);
});

test("the clock of this browser does not move the rolls of a party", () => {
	assert.deepEqual(ids(withRoll([roll("own", 30, {local: true}), roll("a", 1)], roll("b", 2), 10)), ["b", "own", "a"]);
	assert.deepEqual(ids(withRoll([roll("c", 3), roll("own", 30, {local: true}), roll("a", 1)], roll("b", 2), 10)), ["c", "b", "own", "a"]);
});
