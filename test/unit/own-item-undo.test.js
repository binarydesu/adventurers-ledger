// "Undo changes" in the dialog of an item: shared/engine/own-items.js.
import test from "node:test";
import assert from "node:assert/strict";
import {editEntry, undoEdit} from "../../shared/engine/own-items.js";
import {setBagMark} from "../../shared/engine/bags.js";

const pack = {id: "a", key: "backpack|phb", qty: 1, bag: true, notes: ""};
const rope = {id: "b", key: "rope|phb", qty: 1, container: "a"};

test("undo gives back the fields of the dialog and keeps what changed elsewhere", () => {
	const edited = editEntry(pack, {name: "Old pack", text: "torn", weight: 3});
	const now = [{...edited, qty: 2, equipped: true}, rope];
	assert.deepEqual(undoEdit(now, [pack, rope], "a"), [{...pack, qty: 2, equipped: true}, rope]);
});

test("undo puts the things back into a bag that was no bag for a moment", () => {
	const before = [pack, rope];
	assert.deepEqual(undoEdit(setBagMark(before, "a", false), before, "a"), before);
});

test("undo leaves a thing where the user has moved it in the meantime", () => {
	const chest = {id: "c", key: "chest|phb", qty: 1, bag: true};
	const now = [pack, {...rope, container: "c"}, chest];
	assert.deepEqual(undoEdit(now, [pack, rope, chest], "a"), now);
});
