// What the features give to the companions of the character. All texts are made up.
import {test} from "node:test";
import assert from "node:assert/strict";
import {runKeeper} from "../helpers/keeper.mjs";
import {companionNotesIn} from "../../shared/engine/companion-notes.js";

const notesOf = (features, more) => runKeeper({features, ...more}).sheet.companionNotes;

test("the sheet has the sentences about the companion with the name of the feature, in both rules", () => {
	const entries = ["Your bond grows.", "Your steel defender gains a +2 bonus to Armor Class.", "You gain a +1 bonus to AC."];
	for (const ruleset of ["2014", "2024"]) {
		const [note, ...others] = notesOf([{name: "Oak Bond", entries}], {ruleset});
		assert.deepEqual([note.name, note.entries, others], ["Oak Bond", [entries[1]], []]);
		assert.equal(notesOf([{name: "Oak Skin", entries: entries.slice(2)}], {ruleset}), undefined, "no panel without a note");
	}
});

test("a creature counts only when the character makes it", () => {
	const line = "The creature adds your proficiency bonus to its damage rolls.";
	assert.deepEqual(companionNotesIn(["You can cast {@spell Animate Dead}.", line]), [line]);
	assert.deepEqual(companionNotesIn(["You look at a creature.", line]), []);
});

test("sentences that only name a beast or the undead are no notes", () => {
	for (const text of [
		"You have advantage on checks to turn undead.", "While you are in the form of a beast, you gain a +2 bonus to AC.",
		"The beast uses the stat block, which has your bonus.", "Your companion walks beside you.",
	]) assert.deepEqual(companionNotesIn([text]), [], text);
});

test("two features with the same sentence give one note", () => {
	const entries = ["The beast gains temporary hit points equal to your level."];
	assert.equal(notesOf([{name: "Oak A", entries}, {name: "Oak B", entries}]).length, 1);
});
