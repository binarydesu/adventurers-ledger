// Another ability for the attacks with weapons, for all that a text names or for one that the player picks. All texts are
// made up.
import {test} from "node:test";
import assert from "node:assert/strict";
import {runKeeper as run} from "../helpers/keeper.mjs";
import {newState} from "../../shared/character.js";

const RULESETS = ["2014", "2024"];
const SCORES = {method: "manual", base: {str: 10, dex: 14, con: 10, int: 8, wis: 10, cha: 18}};
const weapon = (name, type, property, more = {}) => ({
	name, type, property, dmg1: "1d8", dmgType: "S", weapon: true, weaponCategory: "simple", rarity: "none", ...(type === "R" ? {range: "80/320"} : {}), ...more,
});
const ITEMS = [
	weapon("Staff", "M", ["V"]), weapon("Big Axe", "M", ["H", "2H"]), weapon("Bow", "R", ["2H"]), weapon("Star Blade", "M", ["V"], {rarity: "rare"}),
];
const TRAINED = {startingProficiencies: {weapons: ["simple"]}};
/** The sheet of a character with the feature "Trick". `pick` is the id of the weapon of its switch. */
const sheetOf = (text, {pick = null, features = [], ...more} = {}) => run({
	features: [{name: "Trick", entries: [text].flat()}, ...features], items: ITEMS, cls: TRAINED, level: 5,
	...more, char: {abilities: SCORES, state: {...newState(), modes: pick ? {"state-trick": pick} : {}}},
}).sheet;
/** The weapons that attack with Charisma. */
const withCharisma = sheet => sheet.attacks.filter(attack => attack.ability === "cha").map(attack => attack.name);
const attackOf = (sheet, name) => sheet.attacks.find(attack => attack.name === name);

const USES = {
	2014: "you can use your Charisma modifier, instead of Strength or Dexterity, for the attack and damage rolls",
	2024: "you can use your Charisma modifier for the attack and damage rolls instead of using Strength or Dexterity",
};
const TOUCH = `Whenever you finish a long rest, you can touch one weapon that you are proficient with and that lacks the two-handed property. When you attack with that weapon, ${USES[2014]}. This benefit lasts until you finish a long rest. If you later gain the Star Pact feature, this benefit extends to every weapon you make with that feature, no matter the weapon's type.`;
const BOND = [
	"As a Bonus Action, you can conjure a blade in your hand—a Simple or Martial Melee weapon of your choice with which you bond—or create a bond with a magic weapon you touch. Until the bond ends, you have proficiency with the weapon.",
	`Whenever you attack with the bonded weapon, ${USES[2024]}; and you can cause the weapon to deal Radiant damage.`,
];

test("the player picks the weapon that attacks with another ability, in both rules", () => {
	for (const ruleset of RULESETS) {
		const off = sheetOf(TOUCH, {ruleset});
		assert.deepEqual(off.states[0].options.map(o => o.label), ["Staff", "Star Blade"], "no weapon for two hands");
		assert.deepEqual(withCharisma(off), []);
		const on = sheetOf(TOUCH, {ruleset, pick: "i0"});
		assert.deepEqual(withCharisma(on), ["Staff"], ruleset);
		const {toHit, damage, toHitParts, damageParts} = attackOf(on, "Staff");
		assert.deepEqual([toHit, damage], [7, "1d8+4"]);
		assert.deepEqual([toHitParts[0], damageParts[0]], Array(2).fill({label: "ability.cha", value: 4, from: "Trick"}), "the sheet says why");
		assert.deepEqual(on.states[0].isOn && on.states[0].gives, [{kind: "attackBoost", attack: 0, damage: 0, words: null, ability: "cha"}]);
	}
});

test("a later feature opens the choice for the other weapons", () => {
	const {states} = sheetOf(TOUCH, {features: [{name: "Star Pact", entries: ["You have a pact."]}]});
	assert.deepEqual(states[0].options.map(o => o.label), ["Staff", "Big Axe", "Bow", "Star Blade"]);
});

test("a bond takes a melee weapon or a magic weapon, and gives the proficiency, in both rules", () => {
	const magicBow = weapon("Moon Bow", "R", ["2H"], {rarity: "rare"});
	for (const ruleset of RULESETS) {
		const sheet = pick => sheetOf(BOND, {ruleset, pick, cls: {startingProficiencies: {}}, items: [...ITEMS, magicBow]});
		assert.deepEqual(sheet(null).states[0].options.map(o => o.label), ["Staff", "Big Axe", "Star Blade", "Moon Bow"]);
		const axe = attackOf(sheet("i1"), "Big Axe");
		assert.deepEqual([axe.toHit, axe.damage, axe.proficient], [7, "1d8+4", true], ruleset);
		assert.equal(attackOf(sheet("i1"), "Staff").proficient, false);
	}
});

test("a text can name all weapons of a kind, in both rules", () => {
	for (const ruleset of RULESETS) {
		const of = (words, uses = USES[ruleset]) => withCharisma(sheetOf(`When you attack with ${words}, ${uses}.`, {ruleset}));
		assert.deepEqual(of("a magic weapon"), ["Star Blade"], ruleset);
		assert.deepEqual(of("a weapon with which you have proficiency"), ["Staff", "Big Axe", "Bow", "Star Blade"], ruleset);
		assert.deepEqual(of("a ranged weapon", "you can use your Charisma modifier, instead of Dexterity, for the attack and damage rolls"), ["Bow"], ruleset);
		assert.deepEqual(of("a two-handed melee weapon", "you can use your Charisma modifier, instead of your Strength modifier, for both the attack and damage rolls"), ["Big Axe"], ruleset);
		assert.deepEqual(withCharisma(sheetOf(`When you attack with a weapon with which you have proficiency, ${USES[ruleset]}.`, {ruleset, cls: {}})), [], ruleset);
	}
});

test("the ability of a state counts only while the state is on", () => {
	const text = ["The song lasts for 1 minute.", "While the song is active, you gain the following benefits.",
		{type: "entries", name: "Speed", entries: ["Your speed increases by 10 feet."]},
		{type: "entries", name: "Work", entries: [`Whenever you attack with a weapon with which you have proficiency, ${USES[2024]}.`]}];
	for (const ruleset of RULESETS) {
		assert.deepEqual(withCharisma(sheetOf(text, {ruleset})), [], ruleset);
		assert.equal(withCharisma(sheetOf(text, {ruleset, pick: "on"})).length, 4, ruleset);
	}
});

test("a better ability of the weapon stays", () => {
	const text = `When you attack with a weapon, ${USES[2014].replace("Charisma", "Intelligence")}.`;
	const {ability, toHitParts} = attackOf(sheetOf(text), "Bow");
	assert.deepEqual([ability, toHitParts[0].from], ["dex", undefined]);
});

test("a text about another condition or another weapon gives nothing", () => {
	const no = text => {
		const sheet = sheetOf(text);
		assert.deepEqual([withCharisma(sheet), sheet.states], [[], undefined], text);
	};
	no(`When you attack with that weapon, ${USES[2014]}.`);
	no(`When you attack with a pistol held in your mage hand, ${USES[2014]}.`);
	no(`When you attack with a weapon while you are angry, ${USES[2014]}.`);
	no(`For 1 minute, a ghost holds a weapon. It can use its Charisma modifier, instead of Strength, for the attack and damage rolls.`);
});
