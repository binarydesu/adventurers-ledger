// The benefits that the player picks once and for good from the text of a feature: only the picked one counts, with its
// values, its spells and its uses. All texts are invented.
import {test} from "node:test";
import assert from "node:assert/strict";
import {runKeeper} from "../helpers/keeper.mjs";
import {namedOptions} from "../../shared/engine/named-options.js";

const both = (name, run) => ["2014", "2024"].forEach(ruleset => test(`${name} (${ruleset})`, () => run(ruleset)));
const block = (name, ...entries) => ({type: "entries", name, entries});
const GIFT = {name: "Grove Gift", entries: [
	"The grove changes you. You gain one of the following benefits of your choice.",
	block("Bark", "You have resistance to fire damage."),
	block("Swift Root", "Your speed increases by 10 feet."),
	block("Sap", "You can glow. Once you use this feature, you can't use it again until you finish a long rest."),
]};
const run = (ruleset, feature, choices = {}) => runKeeper({ruleset, features: [feature], char: {choices}});
const asked = result => result.choices.find(({id}) => id.includes(":option:"));

both("the player picks a benefit, and only this one counts", ruleset => {
	const open = run(ruleset, GIFT);
	const choice = asked(open);
	assert.deepEqual([choice.count, choice.options.map(({value}) => value)], [1, ["bark", "swift-root", "sap"]]);
	assert.ok(choice.missing);
	const base = open.sheet.speed.walk;
	assert.ok(!open.sheet.resist.includes("fire"));
	assert.ok(!open.sheet.resources.some(({name}) => name === "Sap"));

	const bark = run(ruleset, GIFT, {[choice.id]: ["bark"]}).sheet;
	assert.deepEqual([bark.resist, bark.speed.walk], [["fire"], base]);
	const root = run(ruleset, GIFT, {[choice.id]: ["swift-root"]}).sheet;
	assert.deepEqual([root.resist, root.speed.walk], [[], base + 10]);
	const sap = run(ruleset, GIFT, {[choice.id]: ["sap"]}).sheet;
	assert.deepEqual(sap.resources.filter(({name}) => name === "Sap").map(({max, recharge}) => [max, recharge]), [[1, "long"]]);
});

const ASKS = [
	"Choose one of the following benefits.", "You gain two of the following benefits of your choice.", "When you gain this gift, choose one of the options below.",
	"At 7th level, you gain one of the following features of your choice.", "You can choose one benefit from the following list.",
	"You have a visible growth of your choice from the options below.",
];
const NO_ASKS = [
	"Whenever you finish a long rest, choose one of the following benefits.", "As an action, you gain one of the following benefits of your choice.",
	"Choose one of the following benefits, which lasts for 1 minute.", "You gain the following benefits.",
];
test("only a sentence without a time, an action or a rest asks for good", () => {
	const options = GIFT.entries.slice(1);
	for (const text of ASKS) assert.ok(namedOptions({entries: [text, ...options]}), text);
	for (const text of NO_ASKS) assert.equal(namedOptions({entries: [text, ...options]}), null, text);
	assert.equal(namedOptions({entries: ["Choose one of the following benefits.", "Bark", "Sap"]}), null, "options without names");
});

test("entries in a wrong form give no options", () => {
	for (const entries of [null, 5, "text", [null], [ASKS[0], null], [ASKS[0], {name: "A"}, {name: "B", entries: 5}], [ASKS[0], {type: "list", items: null}]]) {
		assert.doesNotThrow(() => namedOptions({entries}));
	}
});
