import {test} from "node:test";
import assert from "node:assert/strict";
import {spellFilterValues, featFilterValues, itemFilterValues, COST_ORDER} from "../../client/src/lib/filter-values.js";

const spell = extra => ({name: "X", source: "TST", level: 1, time: [{number: 1, unit: "action"}], duration: [{type: "instant"}], components: {v: true, s: true}, ...extra});

test("spell values: casting time", () => {
	const time = sp => spellFilterValues(sp).time;
	assert.equal(time(spell()), "Action");
	assert.equal(time(spell({time: [{number: 1, unit: "bonus"}]})), "Bonus action");
	assert.equal(time(spell({time: [{number: 1, unit: "reaction", condition: "when hit"}]})), "Reaction");
	assert.equal(time(spell({time: [{number: 10, unit: "minute"}]})), "Minute or longer");
	assert.equal(time(spell({time: [{number: 8, unit: "hour"}]})), "Minute or longer");
	assert.equal(time(spell({time: []})), "Other");
	assert.equal(time(spell({time: undefined})), "Other");
});

test("spell values: duration", () => {
	const dur = sp => spellFilterValues(sp).duration;
	assert.equal(dur(spell()), "Instantaneous");
	assert.equal(dur(spell({duration: [{type: "timed", duration: {type: "hour", amount: 1}}]})), "Timed");
	assert.equal(dur(spell({duration: [{type: "timed", duration: {type: "minute", amount: 1}, concentration: true}]})), "Concentration");
	assert.equal(dur(spell({duration: [{type: "permanent", ends: ["dispel"]}]})), "Permanent");
	assert.equal(dur(spell({duration: [{type: "special"}]})), "Special");
	assert.equal(dur(spell({duration: []})), "Special");
});

test("spell values: components, damage, saves and conditions", () => {
	assert.deepEqual(spellFilterValues(spell({components: {v: true, s: true, m: "a pearl"}})).components, ["V", "S", "M"]);
	assert.deepEqual(spellFilterValues(spell({components: {m: {text: "x"}}})).components, ["M"]);
	assert.deepEqual(spellFilterValues(spell({components: undefined})).components, []);
	const v = spellFilterValues(spell({damageInflict: ["fire", "radiant"], savingThrow: ["dexterity"], conditionInflict: ["blinded"]}));
	assert.deepEqual(v.damage, ["Fire", "Radiant"]);
	assert.deepEqual(v.save, ["Dexterity"]);
	assert.deepEqual(v.condition, ["Blinded"]);
	assert.deepEqual(spellFilterValues(spell()).damage, []);
});

test("spell values: hostile data never throws and never gives non-strings", () => {
	for (const bad of [{time: "x"}, {duration: 5}, {components: "vsm"}, {damageInflict: "fire"}, {savingThrow: [null, {}, 3]}, {conditionInflict: {a: 1}}, {time: [null]}, {duration: [null]}]) {
		const v = spellFilterValues(spell(bad));
		for (const k of ["damage", "save", "condition", "components"]) assert.ok(Array.isArray(v[k]) && v[k].every(x => typeof x === "string"), `${JSON.stringify(bad)} ${k}`);
		assert.equal(typeof v.time, "string");
		assert.equal(typeof v.duration, "string");
	}
});

test("feat values: ability bonus and prerequisite level", () => {
	assert.deepEqual(featFilterValues({ability: [{str: 1}]}), {abilityBonus: ["Strength"], prereqLevel: []});
	assert.deepEqual(featFilterValues({ability: [{choose: {from: ["str", "dex"], amount: 1}}]}).abilityBonus, ["Strength", "Dexterity"]);
	assert.deepEqual(featFilterValues({ability: [{str: 1, con: 1}]}).abilityBonus, ["Strength", "Constitution"]);
	assert.deepEqual(featFilterValues({prerequisite: [{level: 4}]}).prereqLevel, ["Level 4"]);
	assert.deepEqual(featFilterValues({prerequisite: [{level: {level: 8, class: {name: "Wizard"}}}]}).prereqLevel, ["Level 8"]);
	assert.deepEqual(featFilterValues({prerequisite: [{level: 4}, {level: 4}]}).prereqLevel, ["Level 4"], "no duplicates");
	assert.deepEqual(featFilterValues({}), {abilityBonus: [], prereqLevel: []});
	assert.deepEqual(featFilterValues({ability: "x", prerequisite: [null, {level: "high"}]}), {abilityBonus: [], prereqLevel: []});
});

const names = {property: uid => ({V: "Versatile", L: "Light"})[uid.split("|")[0]], mastery: () => null};

test("item values: weapons with full names of the codes", () => {
	const v = itemFilterValues({name: "X", type: "M|TST", weaponCategory: "martial", property: ["V|TST", {uid: "L|TST", note: "x"}, "ZZ|TST"], mastery: ["Sap|TST"], dmgType: "S", value: 1500, rarity: "none"}, names);
	assert.deepEqual(v.weapon, ["Martial", "Melee"]);
	assert.deepEqual(v.property, ["Versatile", "Light", "ZZ"]);
	assert.deepEqual(v.mastery, ["Sap"]);
	assert.deepEqual(v.damage, ["Slashing"]);
	assert.equal(v.cost, "10 to 49 gp");
	assert.deepEqual(v.trait, ["Mundane"]);
});

test("item values: price groups", () => {
	const cost = value => itemFilterValues({value}).cost;
	assert.deepEqual([0, 99, 100, 999, 1000, 5000, 10000, 49999, 50000, undefined, "5"].map(cost), ["Under 1 gp", "Under 1 gp", "1 to 9 gp", "1 to 9 gp", "10 to 49 gp", "50 to 99 gp", "100 to 499 gp", "100 to 499 gp", "500 gp or more", "No price", "No price"]);
	for (const v of [0, 100, 1000, 5000, 10000, 50000, null]) assert.ok(COST_ORDER.includes(cost(v)));
});

test("item values: magic items", () => {
	const v = itemFilterValues({type: "WD|TST", rarity: "rare", tier: "major", reqAttune: "by a wizard", reqAttuneTags: [{class: "wizard"}, {class: "druid|tst"}, {alignment: ["G"]}], bonusWeapon: "+1", bonusSpellSaveDc: "+2",
		resist: ["fire"], immune: ["poison"], recharge: "dawn", charges: 7, attachedSpells: {charges: {1: ["x"]}}, curse: true, focus: ["Wizard"], scfType: "arcane"});
	assert.deepEqual([v.tier, v.recharge, v.weapon], ["Major", "Dawn", []]);
	assert.deepEqual(v.attuneBy, ["Wizard", "Druid"]);
	assert.deepEqual(v.bonus, ["Weapon +1", "Spell save DC +2"]);
	assert.deepEqual(v.guard, ["Fire resistance", "Poison immunity"]);
	assert.deepEqual(v.focus, ["Arcane focus", "Wizard"]);
	assert.deepEqual(v.trait, ["Magic", "Has charges", "Casts spells", "Cursed"]);
});

test("item values: hostile data never throws and never gives non-strings", () => {
	for (const bad of [null, {type: 5}, {property: "V"}, {property: [null, {}, 3]}, {mastery: {a: 1}}, {resist: {a: 1}}, {reqAttuneTags: [null, {class: {}}]}, {bonusWeapon: {}, bonusAc: "<b>"}, {dmgType: {}}, {focus: true}, {tier: []}, {age: 4}, {value: NaN}, {value: -5}]) {
		for (const value of Object.values(itemFilterValues(bad, names)).flat()) assert.ok(value === null || typeof value === "string", JSON.stringify(bad));
	}
});
