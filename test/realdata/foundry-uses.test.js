// The uses in the Foundry VTT export and import, against a real 5etools copy.
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
import {test} from "node:test";
import assert from "node:assert/strict";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter, validateCharacter} from "../../shared/character.js";
import {exportFoundryActor} from "../../shared/foundry.js";
import {importFoundryActor} from "../../shared/foundry-import.js";

const dir = process.env.FIVETOOLS_DIR;
const opts = {skip: dir ? false : "FIVETOOLS_DIR is not set"};
let idx;

test("load data", opts, async () => {
	idx = createIndex(JSON.parse((await buildCompendium(new DataLoader({dir}), [])).json));
});

/** The file of a character, as Foundry gets it. */
const file = char => JSON.parse(JSON.stringify(exportFoundryActor(char, evaluate(char, idx), idx)));

test("the points of a monk and of a sorcerer are at their feature, and come back", opts, () => {
	for (const [cls, ruleset, column, feature] of [
		["monk|phb", "2014", "ki-points", "Ki"], ["monk|xphb", "2024", "focus-points", "Monk's Focus"],
		["sorcerer|phb", "2014", "sorcery-points", "Font of Magic"], ["sorcerer|xphb", "2024", "sorcery-points", "Font of Magic"],
	]) {
		const c = newCharacter({ruleset, name: "Pat"});
		const id = `res:${cls}:${column}`;
		const at = level => validateCharacter({...c, levels: Array.from({length: level}, () => ({class: cls, hp: null})), state: {...c.state, resourcesUsed: level > 1 ? {[id]: 2} : {}}});
		const actor = file(at(5));
		const {max, spent} = actor.items.find(i => i.name === feature).system.uses;
		assert.deepEqual([max, spent], ["5", 2], cls);
		assert.deepEqual(importFoundryActor(actor, idx).char.state.resourcesUsed, {[id]: 2}, cls);
		assert.equal(file(at(1)).items.some(i => i.name === feature), false, cls);
	}
});
