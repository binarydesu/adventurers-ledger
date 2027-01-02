// An item that is a weapon by its text alone has an attack. All items are invented.
import assert from "node:assert/strict";
import {test} from "node:test";
import {runKeeper} from "../helpers/keeper.mjs";

const attackOf = (item, ruleset) => {
	const change = ({baseitem}) => baseitem.push({
		name: "Oakblade", source: "HB", type: "M", rarity: "none", weapon: true, weaponCategory: "martial", dmg1: "1d8", dmgType: "S",
	});
	const row = runKeeper({ruleset, items: [{name: "Oak Thing", ...item}], change}).sheet.attacks.find(({name}) => name === "Oak Thing");
	return row && [row.damage, row.damageType, row.toHitParts.find(({name}) => name === "Oak Thing")?.value || 0];
};

for (const ruleset of ["2014", "2024"]) {
	test(`an item that its text calls a weapon has an attack (${ruleset})`, () => {
		for (const [text, bonus] of [
			["A curved blade, this {@item +1 oakblade|HB} can detect water.", 1],
			["You can use a bonus action to transform the key into a magic oakblade. You gain a +2 bonus to attack and damage rolls made with it.", 2],
			["The rod functions as a oakblade.", 0],
		]) {
			const [damage, type, found] = attackOf({type: "OTH", entries: [text]}, ruleset) || [];
			assert.match(damage || "", /^1d8/, text);
			assert.deepEqual([type, found], ["S", bonus], text);
		}
	});

	test(`an item that only names a weapon has none (${ruleset})`, () => {
		for (const text of [
			"You can hammer it with an object, such as a oakblade.",
			"It changes back into a oakblade and breaks.",
			"One half turns into a oakblade, and the other into a longbow.",
			"It becomes a magic oakblade. The sword deals 2d4 radiant damage.",
			"This cloak hides a oakblade.",
		]) assert.equal(attackOf({entries: [text]}, ruleset), undefined, text);
	});
}
