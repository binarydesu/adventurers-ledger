// The text of the weapons that a class gives by property, against a real 5etools copy.
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
import {test} from "node:test";
import assert from "node:assert/strict";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {validateCharacter, newCharacter} from "../../shared/character.js";

const dir = process.env.FIVETOOLS_DIR;
const opts = {skip: dir ? false : "FIVETOOLS_DIR is not set"};

test("the 2024 rogue and monk name their martial weapons with the properties, and the wizard names none", opts, async () => {
	const idx = createIndex(JSON.parse((await buildCompendium(new DataLoader({dir}), [])).json));
	const weapons = cls => {
		const p = evaluate(validateCharacter({...newCharacter({ruleset: "2024"}), levels: [{class: cls}]}), idx).sheet.proficiencies;
		return [...p.weapons, ...p.weaponNames];
	};
	assert.deepEqual(weapons("rogue|xphb"), ["simple", "Martial weapons (Finesse or Light)"]);
	assert.deepEqual(weapons("monk|xphb"), ["simple", "Martial weapons (Light)"]);
	assert.deepEqual(weapons("wizard|xphb"), ["simple"]);
});
