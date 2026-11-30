// The action list: which texts give an action, a bonus action or a reaction, and what the player changes by hand.
import {test} from "node:test";
import assert from "node:assert/strict";
import {actionList, addAction, featureActions, hideAction, showAction, typesOfText} from "../../shared/engine/actions.js";
import {newCharacter, validateCharacter} from "../../shared/character.js";

const feature = (name, entries, extra = {}) => ({name, source: "TST", entries, origin: {type: "feat", name}, ...extra});
const brief = rows => rows.map(r => [r.type, r.name, r.from]);

test("the phrases of both editions give their type", () => {
	const cases = [
		["As a {@variantrule Bonus Action|XPHB}, you study the target.", ["bonus"]],
		["On your turn, you can use a bonus action to move.", ["bonus"]],
		["You can take a Bonus Action to take the Dash action.", ["bonus"]],
		["You can end it with a bonus action.", ["bonus"]],
		["As a Magic action, you present your symbol.", ["action"]],
		["You can use your action to become unseen.", ["action"]],
		["As an action, you touch a creature.", ["action"]],
		["You can take a {@variantrule Reaction|XPHB} to halve the damage.", ["reaction"]],
		["When a creature misses you, you can use your reaction to strike it.", ["reaction"]],
		["When a creature leaves, you can make an Opportunity Attack against it.", ["reaction"]],
		["As an action, you mark a creature. As a bonus action, you move the mark.", ["action", "bonus"]],
		["You have darkvision.", []],
	];
	for (const [text, types] of cases) assert.deepEqual(typesOfText(text), types, text);
});

test("a phrase that gives no use of its own does not count", () => {
	const none = [
		// Changes an action that something else gives.
		"When you take a Bonus Action to activate it, you also gain 5 temporary hit points.",
		"If you use your action to cast a spell, the range doubles.",
		"Whenever you activate your Second Wind with a Bonus Action, you can move without risk.",
		// Forbids it.
		"You can't take a reaction until the start of your next turn.",
		"You move there without using your reaction.",
		// Somebody else acts.
		"The target can use an action to repeat the save.",
		"A creature wearing the boots can take a bonus action to jump.",
		"The creature can use its reaction to add the die.",
		// Names the action without giving a use.
		"This counts as part of the Attack action.",
		"It has a casting time of a bonus action.",
	];
	for (const text of none) assert.deepEqual(typesOfText(text), [], text);
	// The other creature stands in an earlier part of the sentence, so the character acts.
	assert.deepEqual(typesOfText("When a creature you can see attacks you, you can take a Reaction to impose Disadvantage."), ["reaction"]);
	assert.deepEqual(typesOfText("While a creature is grappled by you, you can use your bonus action to squeeze it."), ["bonus"]);
	assert.deepEqual(typesOfText("When you activate this form and as a Bonus Action on your later turns, you can shoot."), ["bonus"]);
});

test("a named part gives its own row, and the feature a row for its own text", () => {
	const rows = featureActions([
		feature("Gift Test", [{type: "entries", name: "Aim Test.", entries: ["As a Bonus Action, you aim."]}, {type: "entries", name: "Path Test", entries: ["You know the way."]}]),
		feature("Focus Test", ["You have points.", {type: "list", style: "list-hang-notitle", items: [
			{type: "item", name: "Flurry Test", entry: "You can strike twice as a Bonus Action."},
			{type: "item", name: "Guard Test", entries: ["You can take a Reaction to block."]},
		]}]),
		feature("Rage Test", ["You can enter it as a Bonus Action.", {type: "entries", name: "Rage Test", entries: ["As a Bonus Action, you roar."]}]),
		// "Duration" and "Using …" say nothing on their own, so the row has the name of the feature.
		feature("Fury Test", ["You rage.", {type: "entries", name: "Duration.", entries: ["Take a Bonus Action to extend it."]}]),
		feature("Song Test", [{type: "entries", name: "Using Song Test", entries: ["As a Bonus Action, you sing."]}]),
	]);
	assert.deepEqual(brief(rows), [
		["bonus", "Aim Test", "Gift Test"],
		["bonus", "Flurry Test", "Focus Test"],
		["reaction", "Guard Test", "Focus Test"],
		// A part with the name of its feature is the feature.
		["bonus", "Rage Test", null],
		["bonus", "Fury Test", null],
		["bonus", "Song Test", null],
	]);
	assert.deepEqual(rows[0].entries, ["As a Bonus Action, you aim."], "a part opens its own text");
});

test("tables, sidebars and unchosen options give no row, and a reference is followed where nothing else lists it", () => {
	const entries = [
		{type: "table", rows: [["1", "As a bonus action, you glow."]]},
		{type: "inset", name: "Aside", entries: ["As an action, a reader nods."]},
		{type: "options", count: 1, entries: [{type: "refClassFeature", classFeature: "Option Test|Cls|TST|1"}]},
		{type: "refClassFeature", classFeature: "Turn Test|Cls|TST|2"},
		{type: "refOptionalfeature", optionalfeature: "Trick Test|TST"},
	];
	const asked = [];
	const rows = featureActions([feature("Divinity Test", entries)], ref => {
		asked.push(ref.classFeature);
		return {name: "Turn Test", entries: ["As an action, you turn them."]};
	});
	assert.deepEqual(asked, ["Turn Test|Cls|TST|2"]);
	assert.deepEqual(brief(rows), [["action", "Turn Test", "Divinity Test"]]);
	assert.deepEqual(featureActions([feature("Divinity Test", entries)]), []);
});

test("broken and very deep data gives no error and no row", () => {
	let deep = ["As an action, you dig."];
	for (let i = 0; i < 30; i++) deep = [{type: "entries", entries: deep}];
	assert.deepEqual(featureActions([null, {}, {name: "No Text"}, feature("Odd", [null, 7, {type: "entries"}, {name: "x"}]), feature("Deep", deep)]), []);
	assert.deepEqual(typesOfText(`${"a creature ".repeat(5000)}can use your action to wait`), []);
});

test("the player hides rows, adds features by hand and takes both back", () => {
	const features = [feature("Aim Test", ["As a bonus action, you aim."]), feature("Surge Test", ["You can act once more."])];
	let char = newCharacter({ruleset: "2024", name: "Hand"});
	const list = () => actionList(features, validateCharacter(char).actionList);
	assert.deepEqual(brief(list().rows), [["bonus", "Aim Test", null]]);

	char = hideAction(char, list().rows[0]);
	assert.deepEqual([list().rows, brief(list().hidden)], [[], [["bonus", "Aim Test", null]]]);
	char = showAction(char, list().hidden[0].id);
	assert.equal(list().rows.length, 1);
	assert.equal("actionList" in char, false, "no change, no field");

	char = addAction(char, "surge test|tst|", "other");
	char = addAction(char, "surge test|tst|", "other");
	assert.deepEqual(list().rows.map(r => [r.type, r.name, r.manual]), [["bonus", "Aim Test", false], ["other", "Surge Test", true]]);
	char = hideAction(char, list().rows[1]);
	assert.equal("actionList" in char, false);

	// By hand to a type that the text gives already: no second row.
	char = addAction(char, "aim test|tst|", "bonus");
	assert.equal(list().rows.length, 1);
	// A feature that the character no longer has gives no row.
	char = addAction(char, "gone|tst|", "action");
	assert.equal(list().rows.length, 1);
});

test("the document keeps only well-formed rows of the player", () => {
	const doc = actionListInput => validateCharacter({...newCharacter({name: "Doc"}), actionList: actionListInput});
	assert.equal("actionList" in doc(undefined), false);
	assert.equal("actionList" in doc({hidden: [], added: []}), false);
	assert.deepEqual(doc({hidden: ["a|b||bonus", "a|b||bonus"], added: [{feature: "a|b|", type: "other", more: 1}], extra: true}).actionList, {hidden: ["a|b||bonus"], added: [{feature: "a|b|", type: "other"}]});
	for (const bad of ["x", [], {hidden: "x"}, {hidden: [1]}, {hidden: ["x".repeat(301)]}, {hidden: Array(301).fill("a")}, {added: [{feature: "a", type: "free"}]}, {added: [{type: "bonus"}]}, {added: Array(101).fill({feature: "a", type: "bonus"})}]) {
		assert.throws(() => doc(bad), /actionList/, JSON.stringify(bad).slice(0, 60));
	}
});
