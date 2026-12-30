// The attacks of a character with two classes on the whole sheet. All names and texts are invented.
import {test} from "node:test";
import assert from "node:assert/strict";
import {createIndex} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter} from "../../shared/character.js";

const cls = (name, classFeatures = []) => ({name, source: "HB", hd: {faces: 8}, proficiency: ["str"], startingProficiencies: {}, classFeatures});
const ofBoxer = (name, ...entries) => ({name, source: "HB", className: "Boxer", classSource: "HB", level: 1, entries});
const FISTS = ofBoxer("Fists", "You can roll a {@dice d4} in place of the normal damage of your unarmed strike, and you add your proficiency bonus to the damage. This increases to {@dice 1d8} at 5th level.");
const CLAWS = ofBoxer("Moss Claws", "Your claws are natural weapons, which you can use to make unarmed strikes. If you hit with them, you deal slashing damage equal to {@damage 1d6} + your Strength modifier. This damage increases to {@damage 1d10} at 5th level.");
const PUSH = ofBoxer("Push", "As a bonus action, you can make one melee weapon attack.");

const idx = createIndex({
	sources: [{id: "HB", edition: "2014"}],
	class: [cls("Boxer", ["Fists|Boxer|HB|1", "Moss Claws|Boxer|HB|1", "Push|Boxer|HB|1"]), cls("Guard")],
	classFeature: [FISTS, CLAWS, PUSH],
});
const sheetOf = (ruleset, boxer, guard) => evaluate({
	...newCharacter({ruleset, name: "Test"}), abilities: {method: "manual", base: {str: 16, dex: 10, con: 10, int: 10, wis: 10, cha: 10}},
	levels: [...Array(boxer).fill({class: "boxer|hb", hp: null}), ...Array(guard).fill({class: "guard|hb", hp: null})],
}, idx).sheet;

test("a die grows with the level of the class that gives it, for both rules", () => {
	const damages = (...args) => ["Unarmed Strike", "Moss Claws"].map(name => sheetOf(...args).attacks.find(a => a.name === name).damage);
	for (const ruleset of ["2014", "2024"]) {
		assert.deepEqual(damages(ruleset, 3, 6), ["1d4+7", "1d6+3"], ruleset);
		assert.deepEqual(damages(ruleset, 5, 4), ["1d8+7", "1d10+3"], ruleset);
	}
});

test("only the rules of 2014 let an unarmed strike be a melee weapon attack", () => {
	const attackOf = ruleset => sheetOf(ruleset, 1, 0).actions.rows.find(row => row.name === "Push")?.attack?.with?.name;
	assert.equal(attackOf("2014"), "Moss Claws");
	assert.equal(attackOf("2024"), undefined);
});
