import {test} from "node:test";
import assert from "node:assert/strict";
import {validateCharacter, newCharacter, validateNoteEntry, ValidationError, LIMITS} from "../../shared/character.js";

const entry = (over = {}) => ({id: "e1", date: "2026-11-25", title: "Day one", text: "We met in a tavern.\nIt rained.", ...over});

test("a new character has an empty journal and an old document gets one", () => {
	assert.deepEqual(validateCharacter(newCharacter({name: "Ada"})).journal, []);
	const old = newCharacter({name: "Old"});
	delete old.journal;
	old.details = {notes: "keep me"};
	const c = validateCharacter(old);
	assert.deepEqual(c.journal, []);
	assert.equal(c.details.notes, "keep me", "the older notes field is untouched");
});

test("journal entries are kept and cleaned", () => {
	const c = validateCharacter({...newCharacter(), journal: [entry(), entry({id: "e2", title: "", date: null, text: null, extra: "x"})]});
	assert.equal(c.journal.length, 2);
	assert.deepEqual(c.journal[0], entry());
	assert.deepEqual(c.journal[1], {id: "e2", date: "", title: "", text: ""});
});

test("journal text keeps tabs and line breaks, but a title takes none", () => {
	assert.equal(validateCharacter({...newCharacter(), journal: [entry({text: "a\tb\r\nc"})]}).journal[0].text, "a\tb\r\nc");
	assert.throws(() => validateNoteEntry({title: "a\nb", text: ""}, "n"), ValidationError);
});

test("journal input is limited in shape and size", () => {
	const bad = [
		"not an array",
		[null],
		[entry({id: undefined})],
		[entry({id: "bad id!"})],
		[entry({id: "x".repeat(41)})],
		[entry(), entry()],
		[entry({title: "t".repeat(LIMITS.noteTitle + 1)})],
		[entry({text: "t".repeat(LIMITS.noteText + 1)})],
		[entry({date: "d".repeat(LIMITS.noteDate + 1)})],
		[entry({title: 5})],
		[entry({text: {}})],
		[entry({text: "bell\u0007"})],
		[entry({title: "right-to-left ‮ override"})],
		Array.from({length: LIMITS.journalEntries + 1}, (_, i) => entry({id: `e${i}`})),
		// 40 entries of 10000 characters are more than the journal may hold in total.
		Array.from({length: 40}, (_, i) => entry({id: `e${i}`, text: "t".repeat(LIMITS.noteText)})),
	];
	for (const j of bad) assert.throws(() => validateCharacter({...newCharacter(), journal: j}), ValidationError, JSON.stringify(j).slice(0, 80));
});

test("the largest journal fits into a character document", () => {
	const n = Math.floor(LIMITS.journalTotal / LIMITS.noteText);
	const j = Array.from({length: n}, (_, i) => entry({id: `e${i}`, text: "t".repeat(LIMITS.noteText)}));
	assert.equal(validateCharacter({...newCharacter(), journal: j}).journal.length, n);
});

test("prototype-looking ids are plain strings and do not pollute", () => {
	const c = validateCharacter({...newCharacter(), journal: [entry({id: "__proto__"}), entry({id: "constructor"})]});
	assert.equal(c.journal.length, 2);
	assert.equal({}.polluted, undefined);
});
