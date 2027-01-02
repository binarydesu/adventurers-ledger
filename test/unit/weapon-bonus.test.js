// The bonus that a feature gives to one weapon that the player picks. All texts are made up.
import {test} from "node:test";
import assert from "node:assert/strict";
import {runKeeper} from "../helpers/keeper.mjs";
import {pickedWeaponBonus} from "../../shared/engine/weapon-bonus.js";
import {newState} from "../../shared/character.js";

const RULESETS = ["2014", "2024"];
const weapon = (name, more = {}) => ({name, type: "M", dmg1: "1d8", dmgType: "S", weapon: true, weaponCategory: "simple", ...more});
const ITEMS = [weapon("Axe"), weapon("Bow", {type: "R", range: "80/320"}), weapon("Old Blade", {bonusWeapon: "+1"})];
const sheetOf = (text, modes = {}, more = {}) => runKeeper({
	features: [{name: "Oak Edge", entries: [text].flat()}], items: ITEMS, cls: {startingProficiencies: {weapons: ["simple"]}}, level: 5,
	...more, char: {state: {...newState(), modes}},
}).sheet;
const optionsOf = (text, more) => (sheetOf(text, {}, more).states || []).flatMap(({options}) => options.map(({label}) => label));
/** What a weapon gains with the option of this name: [attack roll, damage]. */
function gains (text, label, more) {
	const off = sheetOf(text, {}, more);
	const option = off.states[0].options.find(o => o.label === label);
	const on = sheetOf(text, {[off.states[0].id]: option.value}, more);
	const numbers = ({attacks}) => attacks.map(({toHit, damage}) => [toHit, Number(/\+(\d+)$/.exec(damage)?.[1] || 0)]);
	const before = numbers(off);
	return Object.fromEntries(numbers(on).map(([hit, damage], i) => [on.attacks[i].name, [hit - before[i][0], damage - before[i][1]]])
		.filter(([, [hit, damage]]) => hit || damage));
}

const PLAIN = "Touch one weapon. The weapon becomes a magic weapon with a +1 bonus to attack and damage rolls.";

for (const ruleset of RULESETS) {
	test(`${ruleset}: the player picks the weapon that gets the bonus, and no other attack changes`, () => {
		for (const text of [PLAIN, "This magic weapon grants a +1 bonus to attack and damage rolls made with it.",
			"Your bonded weapon gains a +1 bonus to its attack and damage rolls.", "You gain a +1 bonus to attack and damage rolls made with the weapon."]) {
			assert.deepEqual(optionsOf(text, {ruleset}), ["Axe", "Bow", "Old Blade"], text);
			assert.deepEqual(gains(text, "Axe", {ruleset}), {Axe: [1, 1]}, text);
		}
		assert.deepEqual(gains("Your bonded weapon gains a +2 bonus to its damage rolls.", "Bow", {ruleset}), {Bow: [0, 2]});
	});

	test(`${ruleset}: the bonus grows with the level of the class`, () => {
		const grows = [PLAIN, "This bonus increases at 9th level (+2) and at 15th level (+3)."];
		assert.deepEqual([5, 9, 15].map(level => gains(grows, "Axe", {ruleset, level}).Axe[1]), [1, 2, 3]);
		assert.deepEqual(gains([PLAIN, "When you reach level 10 in this class, the bonus increases to +2."], "Axe", {ruleset, level: 10}), {Axe: [2, 2]});
	});

	test(`${ruleset}: the bonus adds to the one of a magic weapon, but of two such features only the better one counts`, () => {
		assert.deepEqual(gains(PLAIN, "Old Blade", {ruleset}), {"Old Blade": [1, 1]});
		const features = [{name: "Oak Edge", entries: [PLAIN]}, {name: "Elm Edge", entries: [PLAIN.replace("+1", "+2")]}];
		const sheet = modes => sheetOf("", modes, {ruleset, features});
		const axe = Object.fromEntries(sheet({}).states.map(({id, options}) => [id, options[0].value]));
		const hitWith = modes => sheet(modes).attacks.find(({name}) => name === "Axe").toHit;
		assert.equal(hitWith(axe) - hitWith({}), 2);
	});

	test(`${ruleset}: a bonus that the player pays for has an option for each number`, () => {
		const paid = "You can expend up to 3 ki points to grant one oak weapon you touch a bonus to attack and damage rolls. The bonus equals the number of ki points you spent.";
		assert.deepEqual(optionsOf(paid, {ruleset}).slice(0, 3), ["Axe, +1", "Bow, +1", "Old Blade, +1"]);
		assert.deepEqual(gains(paid, "Axe, +3", {ruleset}), {Axe: [3, 3]});
	});
}

test("a text can leave out some weapons", () => {
	assert.deepEqual(optionsOf("The weapon gains a +1 bonus to attack and damage rolls, unless it already has a bonus to those rolls."), ["Axe", "Bow"]);
	assert.deepEqual(optionsOf("This magic weapon grants a +1 bonus to attack and damage rolls made with it when it's used to make a ranged attack."), ["Bow"]);
});

test("a bonus for all weapons of a kind, for a moment or from a table gives nothing to pick", () => {
	for (const text of [
		"When you are wielding a melee weapon in one hand, you gain a +2 bonus to damage rolls with that weapon.",
		"You gain a +2 bonus to attack rolls you make with ranged weapons.",
		"The weapon gains one of the following benefits. The weapon has a +1 bonus to attack rolls.",
		"The weapon has a +1 bonus to attack rolls, as shown in the Edge column of the table.",
	]) assert.equal(pickedWeaponBonus({entries: [text]}), null, text);
});
