// Magic ammunition, speeds for a time, uses without a limit, and what an item gives only to some. All data are invented.
import assert from "node:assert/strict";
import {test} from "node:test";
import {runKeeper} from "../helpers/keeper.mjs";

const both = (name, check) => {
	for (const ruleset of ["2014", "2024"]) test(`${name} (${ruleset})`, () => check(ruleset));
};
const sheetOf = (ruleset, opts) => runKeeper({ruleset, ...opts}).sheet;
const BOW = {name: "Hunting Bow", type: "R", weapon: true, weaponCategory: "martial", property: ["A"], dmg1: "1d8", dmgType: "P", range: "150/600", ammoType: "arrow|tst"};
const ARROW = {name: "Bright Arrow", type: "A", bonusWeapon: "+2", arrow: true};

both("magic ammunition counts for the attack roll and the damage, with its name", ruleset => {
	const bowOf = (ammoId, qty = 5) => sheetOf(ruleset, {items: [BOW, ARROW], char: {inventory: [
		{id: "i0", ref: "hunting bow|hb", qty: 1, equipped: true, ammo: ammoId}, {id: "i1", ref: "bright arrow|hb", qty},
	]}}).attacks.find(a => a.name === "Hunting Bow");
	const [plain, magic] = [bowOf("off"), bowOf("i1")];
	assert.equal(magic.ammo?.name && magic.ammo.id, "i1");
	assert.equal(magic.toHit, plain.toHit + 2);
	assert.deepEqual(magic.toHitParts.filter(p => p.name), [{name: "Bright Arrow", value: 2}]);
	assert.deepEqual(magic.damageParts.filter(p => p.name), [{name: "Bright Arrow", value: 2}]);
	assert.equal(magic.ammo.item, undefined);
});

const FLIER = {speed: {walk: 30, fly: 40, climb: true}};
const effects = [{id: "a", name: "Haste of the Wind", changes: [{target: "speed", value: 10}]}, {id: "b", name: "Mud", changes: [{target: "speed", value: -20}]}];
const speedOf = (ruleset, on) => sheetOf(ruleset, {species: FLIER, char: {effects, state: {activeEffects: on}}}).speed;

test("a change of the speed for a time counts for each speed only in the 2024 rules", () => {
	const only = ({walk, fly, climb}) => [walk, fly, climb];
	assert.deepEqual(only(speedOf("2024", ["a"])), [40, 50, 40]);
	assert.deepEqual(only(speedOf("2014", ["a"])), [40, 40, 40]);
	assert.deepEqual(only(speedOf("2024", ["b"])), [10, 20, 10]);
	assert.deepEqual(only(speedOf("2014", ["b"])), [10, 40, 10]);
});

test("armor that is too heavy slows each speed only in the 2024 rules", () => {
	const items = [{name: "Slab Mail", type: "HA", ac: 16, strength: "15"}];
	const speed = ruleset => sheetOf(ruleset, {species: FLIER, items}).speed;
	assert.deepEqual([speed("2024").walk, speed("2024").fly], [20, 30]);
	assert.deepEqual([speed("2014").walk, speed("2014").fly], [20, 40]);
	assert.deepEqual(sheetOf("2024", {species: FLIER, items}).speedParts, [{label: "base", value: 30}, {name: "Slab Mail", value: -10}]);
});

both("a lasting bonus to the walking speed stays with the walking speed", ruleset => {
	const {speed} = sheetOf(ruleset, {species: FLIER, features: ["Your walking speed increases by 10 feet."]});
	assert.deepEqual([speed.walk, speed.fly], [40, 40]);
});

both("a feature takes the limit from a counter, and a spell without a limit takes it from none", ruleset => {
	const table = {classTableGroups: [{colLabels: ["Wild Shape"], rows: Array.from({length: 20}, () => [2])}]};
	const counterOf = features => sheetOf(ruleset, {cls: table, features}).resources.find(r => r.name === "Wild Shape");
	assert.deepEqual([counterOf([]).max, counterOf([]).unlimited], [2, undefined]);
	assert.deepEqual([counterOf(["You can use your Wild Shape an unlimited number of times."])].map(r => [r.max, r.unlimited]), [[0, true]]);
	assert.equal(counterOf(["You can cast wild shape an unlimited number of times with this trait."]).unlimited, undefined);
});

const BELT = {name: "Stone Belt", entries: [
	"While wearing this belt, you gain the following benefits:", {type: "list", items: ["You have advantage on Charisma (Persuasion) checks made to interact with dwarves."]},
	"If you aren't a dwarf, you gain the following additional benefits while wearing the belt:",
	{type: "list", items: ["You have {@sense darkvision} out to a range of 60 feet."]},
]};
both("a benefit for all but one species", ruleset => {
	assert.equal(sheetOf(ruleset, {items: [BELT]}).senses.darkvision, 60);
	assert.equal(sheetOf(ruleset, {items: [BELT], species: {name: "Folk", creatureTypeTags: ["dwarf"]}}).senses.darkvision, undefined);
});

both("a bonus for some checks is a note, and one for all of them is in the value", ruleset => {
	const text = "While wearing these gloves, climbing and swimming don't cost you extra movement, and you gain a +5 bonus to Strength ({@skill Athletics}) checks made to climb or swim.";
	const [without, sheet] = [sheetOf(ruleset, {}), sheetOf(ruleset, {items: [{name: "Frog Gloves", entries: [text]}]})];
	assert.deepEqual(sheet.rollNotes, [{name: "Frog Gloves", targets: ["skill.athletics"], condition: "made to climb or swim", kind: "bonus", value: 5}]);
	assert.equal(sheet.skills.athletics.total, without.skills.athletics.total);
	const always = sheetOf(ruleset, {items: [{name: "Thief Gloves", entries: ["While wearing them, you gain a +5 bonus to Dexterity (Sleight of Hand) checks."]}]});
	assert.equal(always.rollNotes, undefined);
	assert.deepEqual(always.skills["sleight of hand"].parts.at(-1), {name: "Thief Gloves", value: 5});
});

both("the data has the most that Dexterity gives to an armor", ruleset => {
	const acOf = (type, dexterityMax) => sheetOf(ruleset, {
		items: [{name: "Moss Mail", type, armor: true, ac: 14, ...(dexterityMax === undefined ? {} : {dexterityMax})}],
		char: {abilities: {method: "manual", base: {str: 10, dex: 18, con: 10, int: 10, wis: 10, cha: 10}}},
	}).ac.value;
	assert.deepEqual([undefined, null, 3].map(max => acOf("MA", max)), [16, 18, 17]);
	assert.deepEqual([undefined, 2].map(max => acOf("LA", max)), [18, 16]);
	assert.equal(acOf("HA", null), 14);
});

both("a speed equal to another speed follows it", ruleset => {
	const speed = text => sheetOf(ruleset, {items: [{entries: [text]}], species: {speed: {walk: 30, fly: 50}}}).speed;
	assert.equal(speed("While you wear this cloak, you have a swimming speed equal to your flying speed.").swim, 50);
});
