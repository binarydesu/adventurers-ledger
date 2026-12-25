// Weapon proficiencies that a class gives by property, against a real 5etools copy.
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
const WEAPONS = ["rapier", "shortsword", "longsword"];

test("the 2024 rogue and monk are proficient with the martial weapons that have their properties", opts, async () => {
	const idx = createIndex(JSON.parse((await buildCompendium(new DataLoader({dir}), [])).json));
	const proficient = cls => {
		const char = validateCharacter({
			...newCharacter({ruleset: "2024"}),
			levels: [{class: cls}],
			inventory: WEAPONS.map(name => ({id: name, ref: `${name}|xphb`, qty: 1, equipped: true})),
		});
		const {attacks} = evaluate(char, idx).sheet;
		assert.deepEqual(WEAPONS.filter(name => !attacks.some(a => a.id === name)), [], "the data has each weapon");
		return attacks.filter(a => WEAPONS.includes(a.id) && a.proficient).map(a => a.id);
	};
	assert.deepEqual(proficient("rogue|xphb"), ["rapier", "shortsword"]);
	assert.deepEqual(proficient("monk|xphb"), ["shortsword"]);
});
