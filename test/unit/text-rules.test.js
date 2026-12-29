// A name that one page of the app takes works on all pages.
import {test} from "node:test";
import assert from "node:assert/strict";
import {validateNoteEntry} from "../../shared/character.js";
import {parseClockFields} from "../../shared/clocks.js";
import {parseEncounter} from "../../shared/encounter-plan.js";
import {parseNpc} from "../../shared/npc/npc.js";
import {cleanLine} from "../../shared/text-rules.js";
import {parseName} from "../../shared/treasury.js";

const monster = {key: "wolf|tst", cr: "1", count: 1};
const encounter = (name, more) => parseEncounter({name, monsters: [{...monster, name}], ...more}, {id: "e", version: 1, isId: () => true});
/** What each check makes of a name, or null when it refuses the name. */
const CHECKS = {
	npc: name => parseNpc({name}).name, "npc for players": name => parseNpc({name: "x", playersName: name}).playersName, encounter: name => encounter(name).name, monster: name => encounter(name).monsters[0].name,
	treasury: parseName, clock: name => parseClockFields({name, steps: 4}).name, note: name => validateNoteEntry({title: name}, "note").title,
};
const each = name => Object.fromEntries(Object.entries(CHECKS).map(([kind, check]) => {
	try {
		return [kind, check(name)];
	} catch {
		return [kind, null];
	}
}));

test("each check of a name takes and refuses the same names", () => {
	for (const name of ["Mira", "Ærinn d'Or", "龍", "🐉 Dragon", "A-b_c (2)"]) for (const [kind, got] of Object.entries(each(name))) assert.equal(got, name, kind);
	for (const name of ["a\u0000b", "a\nb", "a\tb", "a\u007fb"]) for (const [kind, got] of Object.entries(each(name))) assert.equal(got, null, `${kind} ${JSON.stringify(name)}`);
});

test("an NPC and an encounter of an older version lose what nobody sees, and all checks take the rest", () => {
	for (const mark of ["\u0085", "\u009f", "\u200e", "\u200f", "\u202e", "\u2066", "\u2069"]) {
		const {npc, encounter: plan, monster: row, treasury, clock, note} = each(`Mi${mark}ra`);
		assert.deepEqual([npc, plan, row, treasury, clock, note], ["Mira", "Mira", "Mira", null, null, null]);
	}
	assert.equal(parseNpc({name: "x", note: "a\u202eb\n\tc\u200f"}).note, "ab\n\tc\u200f");
	assert.equal(encounter("x", {note: "a\u202eb\nc"}).note, "ab\nc");
	assert.equal(cleanLine("a\nb\u202ec\u0000"), "a bc");
});
