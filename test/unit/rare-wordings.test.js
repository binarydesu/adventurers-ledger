// Wordings that only a few books have: curses, light around an item, a free spell for the spellbook, a form with one speed. All texts are invented.
import {test} from "node:test";
import assert from "node:assert/strict";
import {freeBookSpells} from "../../shared/engine/free-book-spells.js";
import {spellHolder} from "../../shared/engine/spell-holders.js";
import {itemSpellsInText} from "../../shared/engine/text-spells.js";
import {scrollSpells} from "../../shared/engine/scrolls.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {keeperCase, runKeeper} from "../helpers/keeper.mjs";

const both = (name, run) => ["2014", "2024"].forEach(ruleset => test(`${name} (${ruleset})`, () => run(ruleset)));
const KEEPER = {abilities: {method: "manual", base: {str: 16, dex: 10, con: 12, int: 14, wis: 10, cha: 10}}};
const notes = sheet => (sheet.rollNotes || []).map(({targets, value, condition}) => [targets.join(), value, condition]);
const ofItem = (ruleset, text) => notes(runKeeper({ruleset, char: KEEPER, items: [{name: "Oak Token", entries: [text].flat()}]}).sheet);
const ofFeature = (ruleset, text, more) => notes(runKeeper({ruleset, char: KEEPER, features: [{name: "Oak Gift", entries: [text].flat()}], ...more}).sheet);

both("what an item gives under a condition of its own is a note", ruleset => {
	for (const [text, ...expected] of [
		["Any creature within that light whose alignment matches that of the lamp makes attack rolls and saving throws with advantage.",
			["rolls", "advantage on attack rolls and saving throws", "while you are within that light and your alignment matches that of the lamp"]],
		["Until the curse is broken, your speed is reduced by 5 feet, and your load is halved.", ["speed", "your speed is reduced by 5 feet", "until the curse is broken"]],
		["This stone grants you telepathy for as long as you remain attuned to it.", ["language", "telepathy for as long as you remain attuned to it", null]],
		["While the worm is inside you, you can speak, read, and write Deep Oak.", ["language", "speak, read, and write Deep Oak", "while the worm is inside you"]],
		[["When you cast a spell while wearing this band, you can let it bite. If you do, your current and maximum Hit Points are reduced by 2d6."],
			["hp", "your current and maximum Hit Points are reduced by 2d6", "when you cast a spell while wearing this band"]],
		["Ranged attack rolls made with this ammunition have advantage against any creature that is asleep.",
			["rolls", "ranged attack rolls made with this ammunition have advantage against any creature that is asleep", null]],
		["Whenever you roll a 20 on the attack roll, each creature within 5 feet of the target takes 5 damage of the type of the oak.",
			["damage", "5", "whenever you roll a 20 on the attack roll, each creature within 5 feet of the target"]],
		["You gain a +1 bonus to AC for every two allies within 5 feet of you.", ["ac", "1", "for every two allies within 5 feet of you"]],
	]) assert.deepEqual(ofItem(ruleset, text), expected, String(text));
});

both("another die, more damage and a total of temporary hit points are notes", ruleset => {
	for (const [text, expected] of [
		["When you use the Oak Sense benefit of your Oak feat, you can roll 1d6 instead of 1d4.", ["dice", "roll 1d6 instead of 1d4", "when you use the Oak Sense benefit of your Oak feat"]],
		["The damage die of your Oak Mark is a d10 rather than a d6.", ["damage", "the damage die of your Oak Mark is a d10 rather than a d6", null]],
		[["Immediately after you cast Oak Smite, you can expend one use of your gift. The total number of Temporary Hit Points equals 2d8 plus your Keeper level, divided among the creatures."],
			["hp", "2d8+6", "immediately after you cast Oak Smite"]],
		["If you fail a saving throw while you're raging, you can reroll it.", ["save", undefined, "while you're raging"]],
	]) assert.deepEqual(ofFeature(ruleset, text), [expected], String(text));
});

test("a failed saving throw in a rage can be rolled again, and the rage changes nothing by it", () => {
	const features = [
		{name: "Rage", entries: ["On your turn, you can enter a rage as a bonus action. While raging, you have advantage on Strength checks. Your rage lasts for 1 minute."]},
		{name: "Oak Will", entries: ["If you fail a saving throw while you're raging, you can reroll it, and you must use the new roll."]},
	];
	const {sheet} = runKeeper({features, char: KEEPER});
	assert.deepEqual(notes(sheet), [["save", undefined, "while you're raging"]]);
});

test("a table or any list says which spells an item holds", () => {
	const god = (name, spell) => [name, `{@spell ${spell}}`];
	const helm = {entries: ["You can pray and store the listed spell in the helm. The save DC is 13.", "To cast a spell from the helm, you must expend 1 charge.",
		{type: "table", colLabels: ["God", "Spell"], rows: [god("Oak", "Spark One"), god("Elm", "Ward One")]}]};
	assert.deepEqual(spellHolder(helm), {least: 0, most: 9, charges: 1, schools: null, names: ["spark one", "ward one"]});
	assert.equal(spellHolder({entries: helm.entries.slice(0, 2)}), null, "without the table, nobody knows the spells");
	const spell = (name, level) => ({name, source: "TST", level, school: "V", entries: ["Test."], time: [{number: 1, unit: "action"}]});
	const {idx} = keeperCase({change: data => data.spell.push(spell("Spark One", 1), spell("Spark Two", 2))});
	assert.deepEqual(scrollSpells(idx, {ruleset: "2024", policy: null, level: 9, least: 0, names: ["spark one", "ward one"]}).map(({key}) => key), ["spark one|tst"]);
	assert.deepEqual(spellHolder({entries: ["When you finish a long rest, choose a spell from any class list."]}), {least: 0, most: 9, charges: null, schools: null});
	const power = "The easiest way is to simply cast the spell using the stone's power, which requires no spell slots.";
	assert.deepEqual(itemSpellsInText([`You can make a hall such as {@spell oak hall}. ${power}`]), {other: ["oak hall"]});
	assert.equal(itemSpellsInText([power]), null);
});

test("a text adds spells to the spellbook", () => {
	const named = "At 6th level, you add the {@spell oak ward} and {@spell elm step} spells to your spellbook if they are not there already.";
	assert.deepEqual(freeBookSpells([named]), ["oak ward", "elm step"]);
	assert.deepEqual(freeBookSpells(["The gold you must spend to copy an evocation spell into your spellbook is halved."]), []);
});

both("the free spells stand in the spellbook beside the ones of the class", ruleset => {
	const change = data => {
		data.classFeature.push({source: "TST", className: "Wizard", classSource: "TST", level: 1, name: "Oak Thralls",
			entries: ["You add the Bone Step spell to your spellbook if it is not there already."]});
		const wizard = data.class.find(({name}) => name === "Wizard");
		wizard.classFeatures.push("Oak Thralls|Wizard|TST|1");
		const like = data.spell.find(({name}) => name === "Bolt");
		for (const name of ["Bone A", "Bone B", "Bone Step"]) data.spell.push({...like, name, school: "N", source: "HB"});
		data.spell.push({...like, name: "Bone Light", level: 0, school: "N", source: "HB"});
		wizard.additionalSpells = [{known: {1: ["bone a|hb", "bone light|hb#c"]}}];
	};
	const levels = [1, 2, 3].map(() => ({class: "wizard|tst", hp: null}));
	const pools = {"spells:wizard|tst:book": ["bone b|hb"]};
	const {char, idx} = keeperCase({ruleset, change, char: {levels, pools}});
	const result = evaluate(char, idx);
	const [box] = result.sheet.spellcasting.classes;
	const options = suffix => result.pools.find(({id}) => id.endsWith(suffix)).options.map(({value}) => value);
	assert.deepEqual(box.spellbook.toSorted(), ["bone a|hb", "bone b|hb", "bone step|hb"]);
	assert.deepEqual(box.bonusKnown, ["bone light|hb"], "a cantrip stays known");
	assert.ok(!options(":book").includes("bone a|hb"), "a free spell takes no place of the book");
	assert.ok(options(":prepared").includes("bone a|hb"), "it needs preparation");
});

both("a form with only one speed has no other one", ruleset => {
	const mist = {name: "Oak Mist", entries: ["As a bonus action, you turn into mist for 1 minute. While in this form, your only method of movement is a flying speed of 10 feet, and you can hover."]};
	const sheet = modes => runKeeper({ruleset, features: [mist], char: {state: {modes}}}).sheet;
	assert.deepEqual(sheet({}).speed, {walk: 30});
	const on = sheet({"state-oak-mist": "on"});
	assert.deepEqual(on.speed, {walk: 0, fly: 10});
	assert.deepEqual(on.speedParts.at(-1), {name: "Oak Mist", value: -30});
	assert.deepEqual(on.states[0].gives.map(({kind}) => kind), ["fly", "onlySpeed"]);
});

both("values that cost more points have a switch of their own", ruleset => {
	const features = [
		{name: "Oak Form", entries: ["As a bonus action, you can take on an oak form for 10 minutes. While in this form, you have resistance to fire damage."]},
		{name: "Elm Form", entries: ["Whenever you assume your Oak Form, you can expend an additional 3 Sap Points to gain the following benefits for as long as you remain in the form.",
			"You gain a +2 bonus to your Armor Class."]},
	];
	const states = runKeeper({ruleset, features}).sheet.states.map(({name, gives}) => [name, gives.map(({kind}) => kind)]);
	assert.deepEqual(states, [["Oak Form", ["resist"]], ["Elm Form", ["ac"]]]);
});

both("a use that comes back after several rests is a counter for the player", ruleset => {
	const {sheet} = runKeeper({ruleset, features: [{name: "Oak Sleep", entries: ["You can succeed instead. Once you use this trait, you can't do so again until you finish 1d4 Long Rests."]}]});
	assert.deepEqual(sheet.resources.map(({name, max, recharge}) => [name, max, recharge]), [["Oak Sleep", 1, "none"]]);
});

both("a trait in the form of a stat block limits its spells for each day", ruleset => {
	const spell = (name, level) => ({name, source: "TST", level, school: "V", entries: ["Test."], time: [{number: 1, unit: "action"}]});
	const list = {type: "list", items: [{type: "itemSpell", name: "At will:", entry: "{@spell oak veil|tst}"}, {type: "itemSpell", name: "1/day each:", entry: "{@spell oak blur|tst}"}]};
	const species = {additionalSpells: [{ability: "int", known: {1: ["oak veil|tst", "oak blur|tst"]}}], entries: [{type: "entries", name: "Innate Spellcasting", entries: ["You can cast:", list]}]};
	const {sheet} = runKeeper({ruleset, species, change: data => data.spell.push(spell("Oak Veil", 3), spell("Oak Blur", 2))});
	assert.deepEqual(sheet.spellcasting.other.map(({name, uses}) => [name, uses?.count ?? null]), [["Oak Veil", null], ["Oak Blur", 1]]);
});
