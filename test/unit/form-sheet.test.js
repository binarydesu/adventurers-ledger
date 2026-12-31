// The values of the sheet in a Wild Shape form, for both rules versions: the body of the stat block, the mind and the features of the
// character, and a reason for each value. All texts and creatures are made up.
import {test} from "node:test";
import assert from "node:assert/strict";
import {keeperCase, runKeeper} from "../helpers/keeper.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {castsInForm, formValues} from "../../shared/engine/form-values.js";
import {buildMonsterStat} from "../../shared/monster-stat.js";

const RULESETS = ["2014", "2024"];
const BOAR = {
	name: "Mock Boar", source: "TST", size: ["M"], type: "beast", ac: [11], hp: {average: 20, formula: "3d8 + 6"}, speed: {walk: 40, swim: 20}, cr: "1",
	str: 17, dex: 8, con: 15, int: 2, wis: 9, cha: 5, save: {con: "+9"}, skill: {perception: "+3", stealth: "+8"}, senses: ["blindsight 10 ft."],
	resist: ["cold", {resist: ["fire"], note: "from nonmagical attacks", cond: true}], conditionImmune: ["prone"],
};
const form = buildMonsterStat(BOAR, "mock boar|tst");
const ABILITIES = {method: "manual", base: {str: 10, dex: 14, con: 14, int: 10, wis: 18, cha: 10}};
/** The sheet of a character in the form of the boar, and its own one. */
function sheets (features, {ruleset = "2024", char = {}, stat = form, ...more} = {}) {
	const made = keeperCase({features, ruleset, char: {abilities: ABILITIES, ...char}, ...more});
	return {own: evaluate(made.char, made.idx).sheet, inForm: evaluate(made.char, made.idx, {form: stat}).sheet};
}
const partsOf = ({parts}) => parts.map(({name, label, value}) => [name || label, value]);
const named = (name, ...entries) => ({name, entries});

test("the body is the one of the form, and the mind and the hit points are the own ones", () => {
	for (const ruleset of RULESETS) {
		const {own, inForm} = sheets([], {ruleset});
		assert.deepEqual(inForm.scores, {str: 17, dex: 8, con: 15, int: 10, wis: 18, cha: 10}, ruleset);
		assert.deepEqual([inForm.mod.str, inForm.mod.dex, inForm.mod.wis], [3, -1, 4]);
		assert.deepEqual(inForm.hp, own.hp);
		assert.equal(inForm.form.name, "Mock Boar");
		assert.equal(own.form, undefined);
		assert.equal(inForm.initiative, -1);
	}
});

test("saves and skills: the own proficiencies stay, the ones of the form come on top, and the higher number counts", () => {
	for (const ruleset of RULESETS) {
		const {saves, skills} = sheets([], {ruleset}).inForm;
		assert.deepEqual(partsOf(saves.str), [["ability.str", 3], ["proficiency", 3]], "own proficiency with the Strength of the form");
		assert.equal(saves.str.parts[0].from, "Mock Boar", "the reason names the form");
		assert.deepEqual([saves.con.total, partsOf(saves.con)], [9, [["Mock Boar", 9]]], "the stat block is higher than 2 + 3");
		assert.deepEqual([saves.dex.total, saves.dex.prof], [-1, false]);
		assert.deepEqual([skills.perception.total, skills.perception.prof], [7, 1], "a skill of the form with the own Wisdom");
		assert.deepEqual([skills.stealth.total, partsOf(skills.stealth)], [8, [["Mock Boar", 8]]]);
		assert.equal(skills.acrobatics.total, -1);
	}
});

test("speeds, senses and defenses are the ones of the form, each with its reason", () => {
	for (const ruleset of RULESETS) {
		const {own, inForm} = sheets([], {ruleset, species: {darkvision: 60, speed: {walk: 30, fly: 50}}});
		assert.deepEqual(inForm.speed, {walk: 40, swim: 20});
		assert.deepEqual(partsOf({parts: inForm.speedParts}), [["Mock Boar", 40]]);
		assert.deepEqual([own.senses, inForm.senses], [{darkvision: 60}, {blindsight: 10}]);
		assert.deepEqual([inForm.resist, inForm.defenseSources.resist.cold, inForm.conditionImmune], [["cold"], ["Mock Boar"], ["prone"]]);
	}
	assert.equal(sheets([], {stat: {...form, speed: {walk: 0, swim: 60}}}).inForm.speed.walk, 0, "a fish does not walk");
});

test("traits of the species stay in the 2014 rules only", () => {
	const species = {resist: ["poison"], entries: [{type: "entries", name: "Natural Armor", entries: ["You gain a +1 bonus to Armor Class."]}]};
	const resistOf = ruleset => sheets([], {ruleset, species}).inForm.resist;
	assert.deepEqual([resistOf("2014"), resistOf("2024")], [["cold", "poison"], ["cold"]]);
});

test("the armor class: worn items merge with the form, and a feature can give a better way", () => {
	const items = [{name: "Mock Plate", type: "HA", ac: 18, armor: true}, {name: "Mock Ring", wondrous: true, bonusAc: "+1", bonusSavingThrow: "+1"}];
	const defense = named("Unarmored Defense", "While you are not wearing any armor, your Armor Class equals 10 plus your Dexterity and Wisdom modifiers.");
	for (const ruleset of RULESETS) {
		const {ac, saves} = sheets([], {ruleset, items}).inForm;
		assert.deepEqual([ac.value, ac.label, saves.dex.total], [11, "Mock Boar", -1]);
		const better = sheets([defense], {ruleset, items}).inForm.ac;
		assert.deepEqual([better.value, better.label], [13, "Unarmored Defense"], "10 - 1 + 4 with the Dexterity of the form");
	}
});

test("effects and custom modifiers: an effect counts in a form, a custom modifier of the own armor class does not", () => {
	const char = {
		effects: [{id: "a", name: "Mock Shield", until: null, changes: [{target: "ac", value: 2}, {target: "speed", value: 10}, {target: "save", value: 1}]}],
		customModifiers: [{id: "m", target: "ac", value: 5, note: "Odd armor"}], state: {activeEffects: ["a"]},
	};
	for (const ruleset of RULESETS) {
		const {ac, speed, saves} = sheets([], {ruleset, char}).inForm;
		assert.deepEqual([ac.value, speed.walk, saves.con.total, saves.dex.total], [13, 50, 10, 0]);
	}
});

test("what the features give in a form counts only in one, with the name of the feature", () => {
	const hide = named("Bark Hide", "While you are transformed by your Wild Shape feature, you gain a +2 bonus to AC as moss covers you.");
	const list = named("Stone Body", "While you are transformed by Wild Shape, you gain the following benefits:",
		{type: "list", items: ["You gain a +1 bonus to Armor Class.", "You are resistant to thunder damage."]});
	const half = named("Tough", "While you are transformed by Wild Shape, you gain a bonus to your AC equal to half your proficiency bonus.");
	for (const ruleset of RULESETS) {
		const {own, inForm} = sheets([hide, list, half], {ruleset});
		assert.equal(inForm.ac.value, 11 + 2 + 1 + 1);
		assert.deepEqual(partsOf(inForm.ac), [["Mock Boar", 11], ["Bark Hide", 2], ["Stone Body", 1], ["Tough", 1]]);
		assert.deepEqual([own.resist, inForm.resist], [[], ["cold", "thunder"]]);
		assert.equal(own.ac.value, 12);
	}
});

test("an armor class and a save from the subclass, and the temporary hit points of a new form", () => {
	const shape = named("Wild Shape", "You take the shape of a Beast.", {type: "entries", name: "Temporary Hit Points", entries: [
		"When you assume a Wild Shape form, you gain a number of Temporary Hit Points equal to your Keeper level."]});
	const moon = named("Better Forms", "You are strong when you assume a Wild Shape form, granting you the benefits below.",
		{type: "entries", name: "Armor", entries: ["Until you leave the form, your AC equals 13 plus your Wisdom modifier if that total is higher than the Beast's AC."]},
		{type: "entries", name: "Vigor", entries: ["You gain a number of Temporary Hit Points equal to three times your Keeper level."]});
	const tough = named("Tough Forms", "While in a Wild Shape form, you gain the following benefits.",
		{type: "entries", name: "Toughness", entries: ["You can add your Wisdom modifier to your Constitution saving throws."]});
	const first = sheets([shape]);
	assert.deepEqual(first.own.formTempHp, {name: "Wild Shape", value: 6});
	const {own, inForm} = sheets([shape, moon, tough]);
	assert.deepEqual(own.formTempHp, {name: "Better Forms", value: 18});
	assert.deepEqual([inForm.ac.value, inForm.ac.label], [17, "Better Forms"]);
	assert.deepEqual(partsOf(inForm.saves.con), [["Mock Boar", 9], ["Tough Forms", 4]]);
	assert.equal(own.saves.con.total, 2);
	assert.equal(sheets([]).own.formTempHp, undefined);
});

test("a choice, a cost or another use of Wild Shape gives nothing", () => {
	const nothing = [
		"When you use your Wild Shape, you can expend a spell slot to gain a +1 bonus to your AC.",
		"While you are transformed by Wild Shape, you can choose to gain a +1 bonus to AC.",
	];
	for (const text of nothing) assert.deepEqual(formValues({entries: [text]}).values, [], text);
	assert.equal(formValues({entries: ["You can expend a use of Wild Shape to wake spores, rather than transforming into a beast form, and you gain a +1 bonus to AC."]}), null);
	assert.equal(formValues({entries: ["You gain a +1 bonus to AC."]}), null);
});

test("spells in a form: only with a feature that says so", () => {
	assert.equal(castsInForm({entries: ["While using Wild Shape, you can cast spells in Beast form."]}), "all");
	assert.equal(castsInForm({entries: ["In addition, you can cast the spells from this feature while you're in a Wild Shape form."]}), "own");
	assert.equal(castsInForm({entries: ["You can't cast spells while in Wild Shape."]}), null);
	assert.deepEqual(sheets([]).inForm.form.casts, []);
	assert.equal(sheets([named("Beast Magic", "While using Wild Shape, you can cast spells in Beast form.")]).inForm.form.casts, "all");
});

test("the choices of the character do not change with a form", () => {
	for (const ruleset of RULESETS) {
		const {char, idx} = keeperCase({ruleset});
		const [own, inForm] = [evaluate(char, idx), evaluate(char, idx, {form})];
		assert.deepEqual([inForm.pending, inForm.choices.map(c => c.id)], [own.pending, own.choices.map(c => c.id)]);
	}
	assert.ok(runKeeper({}).sheet);
});

test("a form has the lower number for a critical hit when the text fits the attack of a beast", () => {
	for (const ruleset of RULESETS) {
		const from = attacks => sheets([`Your ${attacks} score a critical hit on a roll of 19 or 20.`], {ruleset}).inForm.formCritical?.from;
		assert.deepEqual([from("attack rolls"), from("spell attacks"), from("weapon attacks")], [19, undefined, ruleset === "2014" ? 19 : undefined], ruleset);
	}
});
