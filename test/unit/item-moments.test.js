// A field of the data says that an item gives a defense, and the text can bind it to a moment. All items are invented.
import {test} from "node:test";
import assert from "node:assert/strict";
import {runKeeper} from "../helpers/keeper.mjs";

for (const ruleset of ["2014", "2024"]) {
	const defenses = item => {
		const {resist, immune, conditionImmune} = runKeeper({ruleset, items: [item]}).sheet;
		return {resist, immune, conditionImmune};
	};

	test(`a defense for a moment is not one that always counts (${ruleset})`, () => {
		assert.deepEqual(defenses({immune: ["fire"], entries: ["As an action, you can become immune to fire damage for 10 minutes."]}).immune, []);
		assert.deepEqual(defenses({resist: ["cold"], entries: ["When you drink this potion, you have resistance to cold damage for 1 hour."]}).resist, []);
		assert.deepEqual(defenses({conditionImmune: ["charmed"], entries: ["For 1 minute, you can't be charmed."]}).conditionImmune, []);
	});

	test(`a defense that also counts at other times stays (${ruleset})`, () => {
		assert.deepEqual(defenses({resist: ["cold"], entries: ["While wearing this cloak, you have resistance to cold damage."]}).resist, ["cold"]);
		assert.deepEqual(defenses({resist: ["cold"], entries: [
			"You have resistance to cold damage while you wear this cloak.", "As an action, you can give an ally resistance to cold damage for 1 minute.",
		]}).resist, ["cold"]);
		assert.deepEqual(defenses({immune: ["poison"], entries: ["Test."]}).immune, ["poison"]);
	});

	test(`a defense for one species counts only for it (${ruleset})`, () => {
		const list = {type: "list", items: ["You have immunity to poison damage."]};
		const item = {immune: ["poison"], entries: ["If you are a stonefolk attuned to the pick, you gain the following benefits:", list]};
		const immune = name => runKeeper({ruleset, items: [item], species: name ? {name} : {}, char: name ? {species: {key: `${name.toLowerCase()}|hb`}} : {}}).sheet.immune;
		assert.deepEqual(immune(), []);
		assert.deepEqual(immune("Stonefolk"), ["poison"]);
	});

	test(`a bonus that needs empty hands counts only without a shield (${ruleset})`, () => {
		const badge = {bonusAc: "+2", entries: ["While wearing the badge, you gain a +2 bonus to AC if you aren't using a shield."]};
		const armorClass = items => runKeeper({ruleset, items, cls: {startingProficiencies: {armor: ["light", "shield"]}}}).sheet.ac.value;
		assert.equal(armorClass([badge]) - armorClass([]), 2);
		assert.equal(armorClass([{type: "LA", ac: 11, entries: ["Test."]}, badge]) - armorClass([{type: "LA", ac: 11, entries: ["Test."]}]), 2);
		const shield = {type: "S", ac: 2, entries: ["Test."]};
		assert.equal(armorClass([shield, badge]), armorClass([shield]));
	});

	test(`what an item makes for a time or gives later does not count at once (${ruleset})`, () => {
		const scarf = {bonusAc: "+1", immune: ["radiant"], entries: [
			"For 1 hour, the leaf becomes a +1 shield, which you or another creature can use. A creature wielding the shield has immunity to radiant damage.",
		]};
		const {ac, immune} = runKeeper({ruleset, items: [scarf]}).sheet;
		assert.deepEqual([ac.value, immune], [runKeeper({ruleset}).sheet.ac.value, []]);
		const ring = {ability: {dex: 2}, entries: ["Once the ring has 50 marks, your Dexterity ability score increases by 2."]};
		assert.equal(runKeeper({ruleset, items: [ring]}).sheet.scores.dex, runKeeper({ruleset}).sheet.scores.dex);
	});

	test(`the type of the damage and the charges that come back follow the text (${ruleset})`, () => {
		const weapon = {type: "M", dmg1: "1d8", dmgType: "S", weapon: true, weaponCategory: "martial"};
		const typeOf = entry => runKeeper({ruleset, items: [{...weapon, name: "Oak Blade", entries: [entry]}]}).sheet.attacks.find(({name}) => name === "Oak Blade").damageType;
		assert.equal(typeOf("You gain a +1 bonus to attack rolls made with this weapon, which deals cold damage instead of slashing damage."), "C");
		assert.equal(typeOf("While the blade hums, it deals cold damage instead of slashing damage."), "S");
		assert.equal(typeOf("You can have it deal cold damage instead of slashing damage."), "S");
		const gain = (charges, entry) => runKeeper({ruleset, items: [{name: "Oak Rod", charges, recharge: "dawn", rechargeAmount: "1d6+2", entries: [entry]}]}).sheet.resources
			.find(({name}) => name === "Oak Rod").amount;
		assert.equal(gain(10, "The rod has 10 charges and it regains 1d6 + 4 expended charges daily at dawn."), "1d6+4");
		assert.equal(gain(10, "The rod has 4 charges and it regains 1d4 expended charges daily at dawn."), "1d6+2");
	});
}
