// The armor class: the "Unarmored Defense" of only one class, and natural armor beside worn armor.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixedValues} from "../../shared/engine/fixed-values.js";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter} from "../../shared/character.js";
import {createIndex} from "../../shared/engine/data-index.js";

const DEFENSE = "Unarmored Defense";
let idx;
before(async () => {
	const data = JSON.parse((await fixtureIndex()).res.json);
	const add = (name, features, extra = {}) => {
		data.class.push({name, source: "HB", hd: {number: 1, faces: 8}, proficiency: ["str", "dex"], startingProficiencies: {}, multiclassing: {}, classFeatures: features.map(([f, l]) => `${f}|${name}|HB|${l}`), ...extra});
		for (const [f, level] of features) data.classFeature.push({name: f, source: "HB", className: name, classSource: "HB", level, entries: ["Test."]});
	};
	add("Monk", [[DEFENSE, 1]]);
	// A homebrew class with the same name as a class of the rules, but the feature comes at another level.
	add("Barbarian", [[DEFENSE, 2]]);
	add("Shellguard", [[DEFENSE, 1]]);
	add("Sorcerer", [["Draconic Resilience", 1]]);
	add("Paladin", [["Genie's Splendor", 1]]);
	add("Mystic", [["Immortal Durability", 1]]);
	idx = createIndex(data);
});

const hero = (classes, scores = {}, extra = {}) => ({
	...newCharacter({ruleset: "2014", name: "Ac"}), abilities: {method: "manual", base: {str: 10, dex: 14, con: 18, int: 10, wis: 16, cha: 10, ...scores}},
	levels: classes.map(c => ({class: c, hp: null})), ...extra,
});
const ac = (char, index = idx) => evaluate(char, index).sheet.ac;
const labels = a => a.candidates.map(c => c.label).sort();
const wear = (...names) => ({inventory: names.map((n, i) => ({id: `i${i}`, ref: n, qty: 1, equipped: true, attuned: true}))});

/** The index with one more species that has natural armor with this text. */
const LIZARD = {species: {key: "scaleling|hb"}};
const withTrait = (entries, name = "Natural Armor") => ({...idx, races: new Map(idx.races).set("scaleling|hb", {name: "Scaleling", source: "HB", size: ["M"], speed: 30, entries: [{type: "entries", name, entries}]})});

test("only the Unarmored Defense of the class that came first counts", () => {
	for (const ruleset of ["2014", "2024"]) {
		assert.equal(ac(hero(["monk|hb", "barbarian|ts1"], {}, {ruleset})).value, 15, `${ruleset}: 10 + 2 Dexterity + 3 Wisdom`);
		assert.equal(ac(hero(["barbarian|ts1", "monk|hb"], {}, {ruleset})).value, 16, `${ruleset}: 10 + 2 Dexterity + 4 Constitution`);
	}
});

test("first is the class that got the feature first, not the class of the first level", () => {
	assert.equal(ac(hero(["barbarian|hb", "monk|hb", "barbarian|hb"])).value, 15, "this Barbarian gets the feature at its level 2");
	assert.equal(ac(hero(["barbarian|hb", "barbarian|hb", "monk|hb"])).value, 16);
	assert.equal(ac(hero(["fighter|tst", "monk|hb", "barbarian|ts1"])).value, 15);
	assert.equal(ac(hero(["monk|hb"])).value, 15, "one class alone works as before");
	assert.equal(ac(hero(["fighter|tst"])).value, 12);
});

test("with a shield, the formula of the second class does not take the place of the first", () => {
	assert.equal(ac(hero(["monk|hb", "barbarian|ts1"], {}, wear("shield|tst"))).value, 14, "10 + 2 Dexterity + 2 shield");
	assert.equal(ac(hero(["barbarian|ts1", "monk|hb"], {}, wear("shield|tst"))).value, 18);
});

test("a homebrew class whose formula the app does not know still comes first", () => {
	assert.deepEqual(labels(ac(hero(["shellguard|hb", "monk|hb"]))), ["unarmored"]);
	assert.equal(ac(hero(["monk|hb", "shellguard|hb"])).value, 15);
});

test("formulas with another name still count beside Unarmored Defense", () => {
	const both = ac(hero(["monk|hb", "sorcerer|hb"], {wis: 10}));
	assert.deepEqual(labels(both), ["Draconic Resilience", DEFENSE, "unarmored"]);
	assert.equal(both.value, 15, "13 + 2 Dexterity");
	const scales = withTrait(["You have scales. When you aren't wearing armor, your AC is 15 + your Dexterity modifier."]);
	const natural = ac(hero(["monk|hb", "barbarian|ts1"], {}, LIZARD), scales);
	assert.deepEqual(labels(natural), ["Natural Armor", DEFENSE, "unarmored"]);
	assert.equal(natural.value, 17);
});

test("the subclasses with a formula of their own have it only without armor, and with a shield only where the text says so", () => {
	const genie = extra => ac(hero(["paladin|hb"], {cha: 16}, extra));
	assert.deepEqual([genie().value, genie().label], [15, "Genie's Splendor"], "10 + 2 Dexterity + 3 Charisma");
	assert.equal(genie(wear("shield|tst")).value, 17, "a shield counts too");
	const immortal = extra => ac(hero(["mystic|hb"], {}, extra));
	assert.deepEqual([immortal().value, immortal().label], [16, "Immortal Durability"], "10 + 2 Dexterity + 4 Constitution");
	assert.deepEqual([immortal(wear("shield|tst")).value, immortal(wear("shield|tst")).label], [14, "unarmored"], "not with a shield");
	for (const [cls, name] of [["paladin|hb", "Genie's Splendor"], ["mystic|hb", "Immortal Durability"]]) assert.ok(!labels(ac(hero([cls], {cha: 16}, wear("chain mail|tst")))).includes(name), `${name}: not in armor`);
});

const SCALES = "You have scales. When you aren't wearing armor, your AC is 13 + your Dexterity modifier.";
const OVER = "You can use your natural armor to determine your AC if the armor you wear would leave you with a lower AC.";
const lizard = (worn, extra = {}) => hero(["fighter|tst"], {}, {...LIZARD, ...wear(...worn), ...extra});

test("natural armor counts beside worn armor when its text allows it", () => {
	const index = withTrait([`${SCALES} ${OVER} A shield's benefits apply as normal while you use your natural armor.`]);
	assert.equal(ac(lizard([]), index).value, 15);
	const worn = ac(lizard(["leather armor|tst"]), index);
	assert.deepEqual([worn.value, worn.label, worn.armor], [15, "Natural Armor", "Leather Armor"]);
	assert.deepEqual(worn.candidates, [{label: "Natural Armor", value: 15}, {label: "Leather Armor", value: 13}]);
	const better = ac(lizard(["chain mail|tst"]), index);
	assert.deepEqual([better.value, better.label], [16, "Chain Mail"]);
});

test("natural armor whose text does not clearly allow worn armor works as before", () => {
	for (const text of [
		SCALES,
		`${SCALES} You can't use your natural armor to determine your AC if the armor you wear would leave you with a lower AC.`,
		`${SCALES} While you rage, you can use your natural armor to determine your AC if the armor you wear would leave you with a lower AC.`,
		`${SCALES} You can use your natural armor to determine your AC if the armor you wear would leave you with a lower AC and is made of wood.`,
		"Your shell gives you a base AC of 17. While you swim, you gain no benefit from wearing armor.",
		"Your shell gives you a base AC of 17. You gain no benefit from wearing armor that is made of wood.",
	]) assert.deepEqual(ac(lizard(["leather armor|tst"]), withTrait([text])).candidates, [{label: "Leather Armor", value: 13}], text);
	assert.deepEqual(labels(ac(lizard(["leather armor|tst"]), withTrait([SCALES, OVER], "Thick Skin"))), ["Leather Armor", "Thick Skin"], "the name of the trait does not count");
});

test("a shell that leaves worn armor without a benefit counts in its place", () => {
	const useless = withTrait(["Your shell gives you a base AC of 17. You gain no benefit from wearing armor, but if you are using a shield, you can use it."]);
	const forbidden = withTrait(["Your shell gives you a base AC of 17. You can't wear light, medium, or heavy armor."]);
	const warned = (worn, index) => evaluate(lizard(worn), index).warnings.filter(w => w.key === "warn.armorForbidden").map(w => w.params);
	for (const index of [useless, forbidden]) {
		for (const worn of [[], ["leather armor|tst"], ["chain mail|tst"]]) {
			assert.equal(ac(lizard(worn), index).value, 17, String(worn));
			assert.equal(ac(lizard([...worn, "shield|tst"]), index).value, 19, `${worn} and a shield`);
		}
		assert.deepEqual(ac(lizard(["chain mail|tst"]), index).candidates, [{label: "Natural Armor", value: 17}]);
	}
	assert.deepEqual(warned(["chain mail|tst"], useless), []);
	assert.deepEqual(warned(["shield|tst"], forbidden), []);
	assert.deepEqual(warned(["chain mail|tst"], forbidden), [{name: "Natural Armor", item: "Chain Mail"}]);
});

test("a fighting style for worn armor does not raise a shell that leaves the armor without a benefit", () => {
	const index = withTrait(["Your shell gives you a base AC of 17. You gain no benefit from wearing armor."]);
	index.optionalfeatures = new Map(idx.optionalfeatures).set("defense|hb", {name: "Defense", source: "HB", featureType: ["FS:F"], entries: ["Test."]});
	assert.equal(ac(lizard(["chain mail|tst"], {pools: {"extra:options": ["defense|hb"]}}), index).value, 17);
});

test("the sentence can stand in its own paragraph and with tags", () => {
	const tagged = OVER.replaceAll("AC", "{@variantrule Armor Class|XPHB|AC}");
	for (const entries of [[SCALES, OVER], [SCALES, tagged], [SCALES, {type: "list", items: [OVER]}]]) assert.equal(ac(lizard(["leather armor|tst"]), withTrait(entries)).value, 15);
	for (const bad of [null, 7, {}, [null, 5, {entries: 3}]]) assert.equal(ac(lizard(["leather armor|tst"]), withTrait(bad)).value, 13);
});

test("a shield counts once for each candidate", () => {
	const index = withTrait([SCALES, OVER]);
	assert.deepEqual(ac(lizard(["leather armor|tst", "shield|tst"]), index).candidates, [{label: "Natural Armor", value: 17}, {label: "Leather Armor", value: 15}]);
});

test("what needs or belongs to worn armor does not raise the natural armor", () => {
	const index = withTrait([SCALES, OVER]);
	index.optionalfeatures = new Map(idx.optionalfeatures).set("defense|hb", {name: "Defense", source: "HB", featureType: ["FS:F"], entries: ["Test."]});
	index.items = new Map(idx.items)
		.set("magic leather|hb", {name: "Magic Leather", source: "HB", type: "LA", ac: 11, armor: true, rarity: "rare", bonusAc: "+1"})
		.set("bracers of defense|hb", {name: "Bracers of Defense", source: "HB", rarity: "rare", wondrous: true, reqAttune: true, bonusAc: "+2",
			entries: ["The bonus to AC counts if you are wearing no armor and using no shield."]});
	const values = (worn, extra) => Object.fromEntries(ac(lizard(worn, extra), index).candidates.map(c => [c.label, c.value]));
	const style = {pools: {"extra:options": ["defense|hb"]}};
	assert.deepEqual(values(["leather armor|tst"], style), {"Leather Armor": 14, "Natural Armor": 15});
	assert.deepEqual(values(["magic leather|hb"]), {"Magic Leather": 14, "Natural Armor": 15});
	assert.deepEqual(values(["leather armor|tst", "bracers of defense|hb"]), {"Leather Armor": 13, "Natural Armor": 15});
	assert.deepEqual(values(["leather armor|tst", "cloak of testing|tst"]), {"Leather Armor": 14, "Natural Armor": 16}, "a cloak helps both");
	assert.deepEqual(values(["bracers of defense|hb"]), {unarmored: 14, "Natural Armor": 17});
});

test("the worn armor keeps its drawbacks while the natural armor counts", () => {
	const strong = withTrait([SCALES.replace("13", "17"), OVER]);
	const char = lizard(["chain mail|tst"]);
	const {sheet} = evaluate({...char, levels: [{class: "wizard|tst", hp: null}]}, strong);
	assert.deepEqual([sheet.ac.value, sheet.ac.label], [19, "Natural Armor"]);
	assert.equal(sheet.speed.walk, 20, "too little Strength for the heavy armor");
	assert.ok(evaluate({...char, levels: [{class: "wizard|tst", hp: null}]}, strong).warnings.some(w => w.key === "warn.armorProficiency"));
});

test("Dexterity counts in full with light armor, up to 2 with medium armor, and not with heavy armor", () => {
	const worn = (name, dex) => ac(hero(["fighter|tst"], {dex}, wear(name))).value;
	assert.deepEqual([18, 14, 8].map(dex => worn("leather armor|tst", dex)), [15, 13, 10]);
	assert.deepEqual([18, 14, 8].map(dex => worn("scale mail|tst", dex)), [16, 16, 13]);
	assert.deepEqual([18, 14, 8].map(dex => worn("chain mail|tst", dex)), [16, 16, 16]);
});

test("a sentence behind the formula can say that a shield ends the benefit", () => {
	const formula = "While you aren't wearing armor, your Armor Class equals 10 plus your Dexterity and Charisma modifiers.";
	const shieldOf = (...entries) => fixedValues({className: "Keeper", level: 1, entries}).armorClass.shield;
	assert.deepEqual([shieldOf(formula), shieldOf(formula, "You can use a shield and still gain this benefit.")], [true, true]);
	for (const end of ["You can't use a shield and gain the benefit.", "You can't use a shield and still gain this benefit."]) {
		assert.deepEqual([shieldOf(`${formula} ${end}`), shieldOf(formula, end)], [false, false], end);
	}
});

test("natural armor counts under each name of the trait, in both rules", () => {
	const trait = text => withTrait([text], "Chitin Shell");
	const values = (text, ruleset) => [[], ["shield|tst"], ["leather armor|tst"]].map(worn => ac(hero(["fighter|tst"], {}, {...LIZARD, ...wear(...worn), ruleset}), trait(text)).value);
	for (const ruleset of ["2014", "2024"]) {
		assert.deepEqual(values("When you aren't wearing armor, your AC is 13 + your Dexterity modifier.", ruleset), [15, 17, 13], ruleset);
		assert.deepEqual(values("While you aren't wearing armor, your base Armor Class is 13 + your Dexterity modifier. You can use your natural armor to determine your AC if the armor you wear would leave you with a lower AC.", ruleset), [15, 17, 15], ruleset);
		assert.deepEqual(values("When you aren't wearing armour, your AC is 12 + your Constitution modifier. You can use your natural armour to determine your AC if the armour you wear would leave you with a lower AC.", ruleset), [16, 18, 16], ruleset);
		assert.deepEqual(values("Your thick shell grants you a +1 bonus to AC.", ruleset), [13, 15, 14], ruleset);
	}
});

test("a trait with another name gives no armor class for a time, by an action or by choice", () => {
	const texts = [
		"As an action, you can harden your shell. Until the end of your next turn, your AC is 17.",
		"As a bonus action, you grow scales for 1 minute. When you aren't wearing armor, your AC is 13 + your Dexterity modifier.",
		"You can withdraw into your shell as an action. Until you emerge, you gain a +4 bonus to AC.",
		"Choose one of the following. You gain a +1 bonus to AC.",
	];
	for (const ruleset of ["2014", "2024"]) {
		for (const text of texts) assert.equal(ac(hero(["fighter|tst"], {}, {...LIZARD, ruleset}), withTrait([text], "Chitin Shell")).value, 12, text);
		const parts = withTrait([{type: "entries", name: "Scaled Skin", entries: ["When unarmored, your AC is equal to 11 + your Dexterity modifier."]}], "Variant Feature (Choose 1)");
		assert.equal(ac(hero(["fighter|tst"], {}, {...LIZARD, ruleset}), parts).value, 12, "one of several parts");
	}
});
