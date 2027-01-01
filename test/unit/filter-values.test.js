import {test} from "node:test";
import assert from "node:assert/strict";
import {spellFilterValues, featFilterValues, itemFilterValues, speciesFilterValues, backgroundFilterValues, classFilterValues, DURATIONS} from "../../client/src/lib/filter-values.js";

const spell = extra => ({name: "X", source: "TST", level: 1, time: [{number: 1, unit: "action"}], duration: [{type: "instant"}], components: {v: true, s: true}, ...extra});

test("spell values: casting time", () => {
	const time = sp => spellFilterValues(sp).time;
	assert.equal(time(spell()), "Action");
	assert.equal(time(spell({time: [{number: 1, unit: "bonus"}]})), "Bonus action");
	assert.equal(time(spell({time: [{number: 1, unit: "reaction", condition: "when hit"}]})), "Reaction");
	assert.equal(time(spell({time: [{number: 10, unit: "minute"}]})), "Minutes");
	assert.equal(time(spell({time: [{number: 8, unit: "hour"}]})), "Hours");
	assert.equal(time(spell({time: []})), "Special");
	assert.equal(time(spell({time: undefined})), "Special");
});

test("spell values: the steps of the duration, from short to long", () => {
	const dur = duration => DURATIONS[spellFilterValues(spell({duration})).duration];
	const timed = (type, amount) => dur([{type: "timed", duration: {type, amount}}]);
	assert.deepEqual([dur([{type: "instant"}]), timed("round", 1), timed("minute", 1), timed("minute", 10), timed("minute", 60), timed("hour", 1), timed("hour", 8), timed("hour", 24), timed("day", 7), dur([{type: "permanent", ends: ["dispel"]}]), dur([{type: "special"}]), dur([])],
		["Instant", "1 Round", "1 Minute", "10 Minutes", "1 Hour", "1 Hour", "8 Hours", "24+ Hours", "24+ Hours", "Permanent", "Special", "Special"]);
});

test("spell values: range, components and the words of the tags", () => {
	const range = r => spellFilterValues(spell({range: r})).range;
	assert.deepEqual([range({type: "point", distance: {type: "self"}}), range({type: "point", distance: {type: "touch"}}), range({type: "point", distance: {type: "feet", amount: 60}}), range({type: "cone", distance: {type: "feet", amount: 15}}), range({type: "special"}), range(undefined)],
		["Self", "Touch", "Point", "Self (Area)", "Special", "Special"]);
	const misc = extra => spellFilterValues(spell(extra)).misc;
	assert.deepEqual(misc({components: {v: true, s: true, m: "a pearl"}}), ["Verbal", "Somatic", "Material"]);
	assert.deepEqual(misc({components: {m: {text: "x", cost: 5000, consume: true}}, meta: {ritual: true}, duration: [{type: "timed", concentration: true}], miscTags: ["HL", "??"]}), ["Concentration", "Ritual", "Material", "Material with cost", "Material is consumed", "Healing"], "an unknown tag is no value");
	assert.deepEqual(misc({components: undefined}), []);
	const v = spellFilterValues(spell({damageInflict: ["fire", "radiant"], savingThrow: ["dexterity"], conditionInflict: ["blinded"], areaTags: ["S"], spellAttack: ["R"], abilityCheck: ["strength"], _classes: ["wizard|tst", "wizard|ts2"]}));
	assert.deepEqual([v.damage, v.save, v.condition, v.area, v.attack, v.check, v.cls], [["Fire", "Radiant"], ["Dexterity"], ["Blinded"], ["Sphere"], ["Ranged"], ["Strength"], ["Wizard"]]);
});

test("spell values: hostile data never throws and never gives non-strings", () => {
	for (const bad of [{time: "x"}, {duration: 5}, {components: "vsm"}, {damageInflict: "fire"}, {savingThrow: [null, {}, 3]}, {conditionInflict: {a: 1}}, {time: [null]}, {duration: [null]}, {range: 5}, {range: {type: "point"}}, {miscTags: {a: 1}}, {_classes: [null, {}]}, {areaTags: "S"}]) {
		const v = spellFilterValues(spell(bad));
		for (const k of ["damage", "save", "condition", "misc", "area", "attack", "check", "cls", "creature"]) assert.ok(Array.isArray(v[k]) && v[k].every(x => typeof x === "string"), `${JSON.stringify(bad)} ${k}`);
		assert.equal(typeof v.time, "string");
		assert.equal(typeof v.range, "string");
		assert.ok(DURATIONS[v.duration]);
	}
});

test("feat values: ability bonus, prerequisites and benefits", () => {
	const v = ft => featFilterValues(ft);
	assert.deepEqual(v({ability: [{str: 1}]}).abilityBonus, ["Strength"]);
	assert.deepEqual(v({ability: [{choose: {from: ["str", "dex"], amount: 1}}]}).abilityBonus, ["Strength", "Dexterity"]);
	assert.deepEqual(v({ability: [{str: 1, con: 1}]}).abilityBonus, ["Strength", "Constitution"]);
	assert.deepEqual(v({prerequisite: [{level: 4}]}).prereqLevel, ["Level 4"]);
	assert.deepEqual(v({prerequisite: [{level: {level: 8, class: {name: "Wizard"}}}]}).prereqLevel, ["Level 8"]);
	assert.deepEqual(v({prerequisite: [{level: 4}, {level: 4}]}).prereqLevel, ["Level 4"], "no duplicates");
	assert.deepEqual([v({}).prereq, v({prerequisite: [{level: 4}]}).prereq, v({prerequisite: [{level: 4, ability: [{str: 13}]}, {spellcasting: true}]}).prereq], [["None"], [], ["Ability score", "Spellcasting"]]);
	assert.deepEqual(v({armorProficiencies: [{light: true}], additionalSpells: [{}], skillProficiencies: []}).benefit, ["Armor proficiency", "Spellcasting"]);
	assert.deepEqual(v({ability: "x", prerequisite: [null, {level: "high"}]}), {abilityBonus: [], prereqLevel: [], prereq: [], benefit: [], guard: []});
});

test("species, background and class values", () => {
	const r = speciesFilterValues({size: ["S", "M"], speed: {walk: 25, fly: 50}, ability: [{dex: 2, str: -2}], darkvision: 120, traitTags: ["NPC Race"], resist: [{choose: {from: ["fire", "cold"]}}], languageProficiencies: [{common: true, anyStandard: 1}], creatureTypes: ["fey"]});
	assert.deepEqual([r.size, r.speed, r.abilityBonus, r.trait, r.guard, r.language, r.creature], [["Small", "Medium"], ["Walk (slow)", "Fly"], ["Dexterity"], ["Superior darkvision", "NPC race"], ["Fire resistance", "Cold resistance"], ["Common"], ["Fey"]]);
	assert.deepEqual([speciesFilterValues({speed: 30}).speed, speciesFilterValues({speed: 35}).speed, speciesFilterValues({}).creature], [["Walk"], ["Walk (fast)"], ["Humanoid"]]);
	const b = backgroundFilterValues({ability: [{choose: {weighted: {from: ["int", "wis"], weights: [2, 1]}}}], skillProficiencies: [{insight: true, choose: {from: ["history"]}}], toolProficiencies: [{anyArtisansTool: 1}], feats: [{"magic initiate; cleric|tst": true}]});
	assert.deepEqual(b, {abilityBonus: ["Intelligence", "Wisdom"], skill: ["Insight", "History"], tool: ["Any artisan's tool"], feat: ["Magic Initiate"]});
	const names = backgroundFilterValues({skillProficiencies: [{"animal handling": true, "sleight of hand": true}], toolProficiencies: [{"calligrapher's supplies": true, "vehicles (land)": true}]});
	assert.deepEqual([names.skill, names.tool], [["Animal Handling", "Sleight of Hand"], ["Calligrapher's Supplies", "Vehicles (Land)"]], "names of the game have capital letters");
	assert.deepEqual(classFilterValues({hd: {faces: 8}, proficiency: ["str", "dex"], primaryAbility: [{dex: true, wis: true}], casterProgression: "1/2"}), {primary: ["Dexterity", "Wisdom"], die: "d8", save: ["Strength", "Dexterity"], caster: "Half caster"});
	for (const bad of [null, "x", {ability: 5, feats: "x", speed: "fast", size: "M", resist: {a: 1}, skillProficiencies: [null, {choose: 3}], hd: 8, proficiency: {str: 1}, primaryAbility: [null]}]) {
		for (const read of [speciesFilterValues, backgroundFilterValues, classFilterValues]) for (const value of Object.values(read(bad)).flat()) assert.ok(value === null || typeof value === "string", JSON.stringify(bad));
	}
});

const names = {property: uid => ({V: "Versatile", L: "Light"})[uid.split("|")[0]], mastery: () => null};

test("item values: weapons with full names of the codes", () => {
	const v = itemFilterValues({name: "X", type: "M|TST", weaponCategory: "martial", property: ["V|TST", {uid: "L|TST", note: "x"}, "ZZ|TST"], mastery: ["Sap|TST"], dmgType: "S", value: 1500, rarity: "none"}, names);
	assert.deepEqual(v.weapon, ["Martial", "Melee"]);
	assert.deepEqual(v.property, ["Versatile", "Light", "ZZ"]);
	assert.deepEqual(v.mastery, ["Sap"]);
	assert.deepEqual(v.damage, ["Slashing"]);
	assert.equal(v.cost, 15);
	assert.deepEqual(v.trait, ["Mundane"]);
});

test("item values: the numbers of the ranges", () => {
	const cost = value => itemFilterValues({value}).cost;
	assert.deepEqual([0, 5, 100, 1550, undefined, "5", -5, NaN].map(cost), [0, 0.05, 1, 15.5, null, null, null, null]);
	const v = itemFilterValues({weight: 2.5, ac: 14, range: "80/320", dmg1: "1d8", dmg2: "1d10"});
	assert.deepEqual([v.weight, v.ac, v.rangeNormal, v.rangeLong, v.dice], [2.5, 14, 80, 320, ["1d8", "1d10"]]);
	assert.deepEqual([itemFilterValues({range: "60"}).rangeNormal, itemFilterValues({range: "far"}).rangeNormal, itemFilterValues({dmg1: "<b>"}).dice], [60, null, []]);
});

test("item values: magic items", () => {
	const v = itemFilterValues({type: "WD|TST", rarity: "rare", tier: "major", reqAttune: "by a wizard", reqAttuneTags: [{class: "wizard"}, {class: "druid|tst"}, {alignment: ["G"]}], bonusWeapon: "+1", bonusSpellSaveDc: "+2",
		resist: ["fire"], immune: ["poison"], recharge: "dawn", charges: 7, attachedSpells: {charges: {1: ["x"]}}, curse: true, focus: ["Wizard"], scfType: "arcane"});
	assert.deepEqual([v.tier, v.recharge, v.weapon], ["Major", "Dawn", []]);
	assert.deepEqual(v.attuneBy, ["Wizard", "Druid"]);
	assert.deepEqual(v.bonus, ["Weapon +1", "Spell save DC +2"]);
	assert.deepEqual(v.guard, ["Fire resistance", "Poison immunity"]);
	assert.deepEqual(v.focus, ["Arcane focus", "Wizard"]);
	assert.deepEqual(v.trait, ["Magic", "Has charges", "Casts spells", "Cursed", "No price"]);
});

test("item values: hostile data never throws and never gives non-strings", () => {
	for (const bad of [null, {type: 5}, {property: "V"}, {property: [null, {}, 3]}, {mastery: {a: 1}}, {resist: {a: 1}}, {reqAttuneTags: [null, {class: {}}]}, {bonusWeapon: {}, bonusAc: "<b>"}, {dmgType: {}}, {focus: true}, {tier: []}, {age: 4}, {value: NaN}, {value: -5}]) {
		for (const value of Object.values(itemFilterValues(bad, names)).flat()) assert.ok(value === null || typeof value === "string" || Number.isFinite(value), JSON.stringify(bad));
	}
});
