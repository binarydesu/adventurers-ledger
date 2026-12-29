// Counters of class features whose uses are only in the text. The texts are invented, and only their form counts.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter, newState} from "../../shared/character.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {restState} from "../../shared/engine/rest.js";

let json;
before(async () => {
	json = (await fixtureIndex()).res.json;
});

const named = (name, ...entries) => ({type: "entries", name, entries});

/**
 * The sheet of a character with one class. `features` are [name, ...entries] or [level, name, ...entries]. The
 * character has Charisma 16, Intelligence 8 and, at level 5, a proficiency bonus of 3.
 */
function sheetWith (features, {level = 5, name = "Tester", cls = {}, choices = {}, ruleset = "2024"} = {}) {
	const data = JSON.parse(json);
	const list = features.map(f => (typeof f[0] === "number" ? f : [1, ...f]));
	data.class.push({name, source: "HB", hd: {number: 1, faces: 8}, proficiency: ["wis", "cha"], startingProficiencies: {}, classFeatures: list.map(([at, feature]) => `${feature}|${name}|HB|${at}`), ...cls});
	data.classFeature.push(...list.map(([at, feature, ...entries]) => ({name: feature, source: "HB", className: name, classSource: "HB", level: at, entries})));
	const char = {...newCharacter({ruleset}), choices, abilities: {method: "manual", base: {str: 10, dex: 10, con: 10, int: 8, wis: 14, cha: 16}}, levels: Array.from({length: level}, () => ({class: `${name}|hb`.toLowerCase(), hp: null}))};
	return evaluate(char, createIndex(data)).sheet;
}
const counters = (features, options) => sheetWith(features, options).resources.map(r => `${r.name} ${r.max}/${r.recharge}`);
/** The number and the rest of a feature with these texts, or null. */
const usesOf = (...entries) => counters([["Glow", ...entries]])[0]?.replace("Glow ", "") ?? null;

const LONG = "You regain all expended uses when you finish a {@variantrule Long Rest|XPHB}.";

test("a feature with one use has a counter with its rest", () => {
	const [counter] = sheetWith([["Glow", "You shine.", "Once you use this feature, you can't use it again until you finish a long rest."]]).resources;
	assert.deepEqual(counter, {id: "res:glow:tester|hb", name: "Glow", max: 1, recharge: "long", origin: {type: "class", name: "Glow", classKey: "tester|hb"}});
	for (const [text, uses] of [
		["Once you use this feature, you can't do so again until you finish a Short or Long Rest.", "1/short"],
		["Once you use this feature, you must finish a short or long rest before you can use it again.", "1/short"],
		["You can’t use this feature again until you finish a long rest.", "1/long"],
		["You must finish a short or long rest before you can use this feature again.", "1/short"],
		["Once you take this bonus action, you can't do so again until you finish a long rest, unless you expend a spell slot of 2nd level or higher to take it again.", "1/long"],
		["Once you make a lamp with this feature, you can't do so again until you finish a long rest or expend a spell slot to make one.", "1/long"],
	]) assert.equal(usesOf(text), uses, text);
});

test("a feature with a number of uses has a counter with this number", () => {
	const back = "and you regain all expended uses when you finish a long rest";
	for (const [text, uses] of [
		[`You can use this feature twice, ${back}.`, "2/long"],
		[`You can use this feature three times, ${back.replace("uses", "uses of it")}.`, "3/long"],
		["You have two uses of this ability, and you regain all expended uses of it when you finish a short or long rest.", "2/short"],
		[`You can use this feature a number of times equal to your proficiency bonus, ${back}.`, "3/long"],
		[`You can take this {@action Reaction} a number of times equal to your proficiency bonus, ${back}.`, "3/long"],
		[`You can use this feature a number of times equal to your Charisma modifier (minimum of once), ${back}.`, "3/long"],
		[`You can use this feature a number of times equal to your Intelligence modifier (a minimum of once), ${back}.`, "1/long"],
		[`You can use this benefit only once per turn, you can use it a number of times equal to your Charisma modifier (minimum of once), ${back}.`, "3/long"],
		[`You can use this feature twice, but you can use it no more than once per roll. ${LONG}`, "2/long"],
	]) assert.equal(usesOf(text), uses, text);
	assert.equal(usesOf(`You can use this feature a number of times equal to your Intelligence modifier, ${back}.`), null, "a negative modifier without a minimum gives no use");
});

test("the number and the rest can stand in two sentences and in two paragraphs", () => {
	assert.equal(usesOf("You can use this feature twice.", LONG), "2/long");
	assert.equal(usesOf(`You shine. You can use this feature a number of times equal to your Charisma modifier (minimum of once). ${LONG}`), "3/long");
	assert.equal(usesOf("You can use this feature twice. When you finish a short or long rest, you regain all expended uses."), "2/short");
	assert.equal(usesOf("You can use this feature twice.", "You regain one expended use when you finish a Short Rest, and you regain all expended uses when you finish a Long Rest."), "2/short1");
	assert.equal(usesOf("You can use this feature twice."), null, "no rest");
	assert.equal(usesOf(LONG), null, "no number");
});

test("two different numbers or rests give no counter", () => {
	assert.equal(usesOf("You can use this feature twice.", "You can use this feature a number of times equal to your proficiency bonus.", LONG), null);
	assert.equal(usesOf("You can use this feature twice.", LONG, "You regain all expended uses when you finish a short or long rest."), null);
	assert.equal(usesOf(named("Dawn", "Once you use this benefit, you can't use it again until you finish a long rest."), named("Dusk", "Once you use this benefit, you can't use it again until you finish a short or long rest.")), null);
	const once = "Once you use this feature, you can't use it again until you finish a long rest.";
	assert.equal(usesOf(once), "1/long");
	for (const more of [
		"Starting at 17th level, you can use it twice before a rest.",
		"You gain additional uses when you reach certain levels in this class.",
		"You can use this feature the number of times shown in the Glows column.",
		"You can't use this feature on that creature again until you finish 1d4 long rests.",
		"You can cast one of these spells once without a spell slot.",
		"You can then use it again after 7 days.",
	]) assert.equal(usesOf(once, more), null, more);
});

test("a sentence with another form gives nothing", () => {
	for (const text of [
		"Once you cast a spell in this way, you can't do so again until you finish a long rest.",
		"Once you use one of these benefits, you can't use it again until you finish a long rest.",
		"The light lasts until you finish a long rest or until you use this feature again.",
		"Once you use this feature, you can't use it again until you finish 1d4 long rests.",
		"When the spirit uses this feature, it can't use the feature again until it finishes a long rest.",
	]) assert.equal(usesOf(text), null, text);
});

test("a feature that spends another resource has no counter of its own", () => {
	const once = "Once you use this feature, you can't use it again until you finish a long rest.";
	assert.equal(usesOf("As an action, you can expend one use of your Glimmer to shine."), null);
	assert.equal(usesOf("As an action, you can expend one use of your Glimmer to shine.", once), null);
	assert.equal(usesOf("You can spend 2 light points to shine.", once), null);
	assert.equal(usesOf("When you expend a light die, you can shine.", once), "1/long", "this is a moment and no cost");
	assert.equal(usesOf(once, "You can also restore your use of it by expending a level 5 spell slot (no action required)."), "1/long", "the player can pay for more");
});

test("the limit of one named part gives a counter that names this part", () => {
	const features = [["Lamps", "You have two lamps.", named("Red Lamp", "As an action, you shine.", "Once you use this benefit, you can't do so again until you finish a long rest."), named("Blue Lamp", "As a bonus action, you glow.")]];
	const {resources, actions} = sheetWith(features);
	assert.deepEqual(resources, [{id: "res:lamps:tester|hb", name: "Lamps: Red Lamp", max: 1, recharge: "long", origin: {type: "class", name: "Lamps", part: "Red Lamp", classKey: "tester|hb"}}]);
	assert.deepEqual(actions.rows.map(r => [r.name, r.uses]), [["Red Lamp", ["res:lamps:tester|hb"]], ["Blue Lamp", []]]);
	assert.deepEqual(counters([["Lamp", named("Number of Uses", "You can use this feature twice.", LONG)]]), ["Lamp 2/long"]);
});

test("a later feature that changes the uses counts", () => {
	const glow = ["Glow", "You can use this feature twice.", LONG];
	const at = (level, ...more) => counters([glow, [3, ...more]], {level})[0];
	const sooner = ["Better Glow", "You regain all expended uses of your Glow when you finish a short or long rest."];
	assert.deepEqual([at(2, ...sooner), at(3, ...sooner)], ["Glow 2/long", "Glow 2/short"]);
	assert.equal(at(3, "Better Glow", "You regain one expended use of Glow when you finish a short rest."), "Glow 2/short1");
	assert.equal(at(3, "Better Glow", "You can now use your Glow feature three times between rests."), undefined, "an unclear change gives no counter");
	assert.equal(at(3, "Better Glow", "When you use your Glow, you have advantage."), "Glow 2/long");
	assert.deepEqual([at(2, "Glow", "You can use this feature three times.", LONG), at(3, "Glow", "You can use this feature three times.", LONG)], ["Glow 2/long", "Glow 3/long"], "the same name at a higher level");
});

test("a curated rule and a column of the class table win over the text", () => {
	const text = "Once you use this feature, you can't use it again until you finish a long rest.";
	const [curated] = sheetWith([["Bardic Inspiration", text]], {name: "Bard"}).resources;
	assert.deepEqual([curated.id, curated.max, curated.recharge], ["res:bardic-inspiration:bard|hb", 3, "short"]);
	const table = {classTableGroups: [{colLabels: ["Rages", "Second Wind"], rows: Array(20).fill([4, 2])}]};
	assert.deepEqual(counters([["Rage", text], ["Second Wind", text]], {cls: table}), ["Rages 4/short1", "Second Wind 2/short1"]);
});

test("a free spell with uses in the data has one counter", () => {
	const text = "You can cast {@spell Quick Test|TST} without a spell slot. You can do so a number of times equal to your Charisma modifier (minimum of once), and you regain all expended uses when you finish a long rest.";
	assert.deepEqual(counters([["Glow", text]]), ["Glow 3/long"], "the data has no uses");
	const spell = [...JSON.parse(json).spell][0];
	const cls = {additionalSpells: [{innate: {1: {daily: {1: [`${spell.name}|${spell.source}`.toLowerCase()]}}}}]};
	assert.deepEqual(counters([["Glow", text.replace("Quick Test|TST", `${spell.name}|${spell.source}`)]], {cls}), [`${spell.name} 1/long`]);
});

test("a wrong type in the data does not stop the engine", () => {
	const once = "Once you use this feature, you can't use it again until you finish a long rest.";
	const deep = Array.from({length: 40}).reduce(inner => ({type: "entries", entries: [inner]}), once);
	assert.deepEqual(counters([["Glow", null, 7, {type: "entries", name: 5, entries: "x"}, {name: {}, entries: {a: 1}}, once]]), ["Glow 1/long"]);
	assert.equal(usesOf(deep), null, "too deep");
	const start = performance.now();
	usesOf(`Once you ${"use this feature ".repeat(20000)}`, "you can a number of times ".repeat(20000), "again rest ".repeat(20000));
	assert.ok(performance.now() - start < 2000);
});

test("a rest gives the uses back", () => {
	const features = [["Glow", "You can use this feature twice.", "You regain one expended use when you finish a short rest, and you regain all expended uses when you finish a long rest."]];
	const sheet = sheetWith(features);
	const state = {...newState(), resourcesUsed: {"res:glow:tester|hb": 2}};
	const after = kind => restState({...newCharacter({}), state}, sheet, kind).resourcesUsed["res:glow:tester|hb"];
	assert.deepEqual([after("short"), after("long")], [1, 0]);
});
