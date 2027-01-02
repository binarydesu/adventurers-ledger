// Spells from the list of another class that only the text of a feature offers. All texts are invented.
import {test} from "node:test";
import assert from "node:assert/strict";
import {spellListPicks} from "../../shared/engine/spell-list-picks.js";
import {runKeeper} from "../helpers/keeper.mjs";

test("a text lets the player learn spells of other lists", () => {
	const ready = {own: "Keeper", slotLevel: 3};
	for (const [lines, picks] of [
		[["You learn one cantrip of your choice from the Artificer, Cleric, or Wizard spell list."], [{count: 1, filter: "level=0|class=artificer;cleric;wizard", isPrepared: false}]],
		[["In addition, choose a level 1 spell from the Warlock spell list. You always have it prepared."], [{count: 1, filter: "level=1|class=warlock", isPrepared: true}]],
		[["Choose a spell of 3rd level or lower from the warlock spell list. You add the spell to your spellbook."], [{count: 1, filter: "level=1;2;3|class=warlock", isPrepared: false}]],
		[["You learn two spells of your choice from any spell list. A spell you choose must be of a level you can cast."], [{count: 2, filter: "level=1;2;3", isPrepared: false}]],
		[
			["You learn two spells of your choice. These spells can come from the Cleric or Druid spell list. A spell you choose must have the Ritual tag."],
			[{count: 2, filter: "level=1;2;3|class=cleric;druid|components & miscellaneous=ritual", isPrepared: false}],
		],
		// The spellcasting of the own class, and a pick for one cast
		[["You know two cantrips of your choice from the keeper spell list."], []],
		[["Choose a level 1 spell from the Wizard spell list. You cast it at once."], []],
	]) assert.deepEqual(spellListPicks(lines, ready), picks, lines[0]);
});

for (const ruleset of ["2014", "2024"]) {
	test(`${ruleset}: the builder offers the pick, and the sheet has the spell`, () => {
		const change = data => {
			const [spell] = data.spell;
			data.spell.push({...spell, name: "Oak Light", source: "HB", level: 0, classes: {fromClassList: [{name: "Keeper", source: "HB"}]}});
		};
		const features = [{name: "Oak Lore", entries: ["You learn one cantrip of your choice from any spell list."]}];
		const {choices} = runKeeper({ruleset, features, change});
		const pick = choices.find(({id}) => id.startsWith("txt:keeper-hb:oak-lore:list"));
		assert.equal(pick.count, 1);
		const value = pick.options.find(({label}) => label === "Oak Light").value;
		const {sheet} = runKeeper({ruleset, features, change, char: {choices: {[pick.id]: [value]}}});
		assert.ok(JSON.stringify(sheet.spellcasting).includes("Oak Light"));
	});
}
