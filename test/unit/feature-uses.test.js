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
	assert.equal(usesOf("Once you use this benefit, you can't use it again until you finish a long rest.", named("Dusk", "Once you use this benefit, you can't use it again until you finish a short or long rest.")), null, "a limit without a name");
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

test("named parts with a limit of their own have a counter each, unless the player chooses between them", () => {
	const parts = [named("Dawn", "Once you use this benefit, you can't use it again until you finish a long rest."), named("Dusk", "Once you use this benefit, you can't use it again until you finish a short or long rest.")];
	for (const ruleset of ["2014", "2024"]) {
		assert.deepEqual(counters([["Glow", "You gain the following benefits:", ...parts]], {ruleset}), ["Glow: Dawn 1/long", "Glow: Dusk 1/short"]);
		assert.deepEqual(counters([["Glow", "Choose one of the following benefits:", ...parts]], {ruleset}), []);
		assert.deepEqual(counters([["Glow", "Your lamp gives you a special bright trait:", ...parts]], {ruleset}), []);
	}
	const ids = sheetWith([["Glow", ...parts]]).resources.map(r => r.id);
	assert.deepEqual(ids, ["res:glow:tester|hb:dawn", "res:glow:tester|hb:dusk"]);
	assert.deepEqual(counters([["Glow", parts[0], named("Dusk", "You can use this benefit twice.")]]), [], "one part is not clear");
});

test("a limit after an event, with another verb or with another way to be ready again", () => {
	for (const [text, uses] of [
		["Once this feature turns a failure into a success, you can't use it again until you finish a long rest.", "1/long"],
		["After the saving throw succeeds, you can't use this feature again until you finish a long rest.", "1/long"],
		["Once you light the lamp, you can't light it again until you finish a long rest.", "1/long"],
		["Once you light the lamp, you can't light it again until you finish a short or long rest, unless you expend 3 ki points to light it again.", "1/short"],
		["Once you use this feature, you can't use it again until you finish a long rest or you cast a fire spell of 1st level or higher.", "1/long"],
		["Once you do so, you must cast a tester spell with a spell slot or finish a long rest before you can use this feature again.", "1/long"],
		["To use this feature again, you must finish a long rest or destroy one of your lamps.", "1/long"],
		["You can't use the feature again until you finish a rest.", "1/short"],
		["Regardless of the number of lamps, you can use this feature a number of times equal to your Charisma modifier (minimum of once), and you regain all expended uses of it when you finish a long rest.", "3/long"],
		["You can use these benefits a total number of times equal to your Charisma modifier (minimum of once). You regain all expended uses when you finish a long rest.", "3/long"],
		["You carry a light; you can use this boon a number of times equal to your proficiency bonus, and you regain all expended uses when you finish a long rest:", "3/long"],
	]) assert.equal(usesOf(text), uses, text);
	assert.equal(usesOf("Once you light the lamp, you can't burn it again until you finish a long rest."), null, "another verb says something else");
});

test("a limit for one creature does not hide the limit of the feature", () => {
	const twice = "You can use this feature twice, and you regain all expended uses when you finish a long rest.";
	assert.equal(usesOf("Once a creature receives this light, that creature can't receive it again until after a long rest.", twice), "2/long");
	assert.equal(usesOf("If the creature succeeds, you can't use this feature on that creature again for 24 hours."), null);
	assert.equal(usesOf("The light lasts until you finish a long rest. You use a strand of light that lasts until you finish a long rest.", twice), "2/long");
	assert.equal(usesOf(twice, "While you have no uses available, you can spend 2 ki points to use this feature again."), "2/long");
});

/* Pools of dice */

test("a pool of dice has the number of its text and comes back with its rest, in both rules", () => {
	const back = "Your pool regains all expended dice when you finish a long rest.";
	for (const ruleset of ["2014", "2024"]) {
		const pool = (...texts) => counters([["Glow", ...texts]], {ruleset})[0] ?? null;
		assert.equal(pool("You have a pool of d6s that you spend to fuel this light. The number of dice in the pool equals 1 + your tester level.", "The maximum number of dice you can spend at once equals your Charisma modifier (minimum of one die).", back), "Glow 6/long");
		assert.equal(pool("You have a pool of warm light represented by a number of {@dice d6}s equal to your tester level.", "You regain all expended dice when you finish a short or long rest."), "Glow 5/short");
		assert.equal(pool("You have a pool of d8s to fuel this light. The number of dice in the pool equals one plus your Charisma modifier (minimum of one die).", back), "Glow 4/long");
		assert.equal(pool("You have a pool of four d12s that you can spend to heal yourself.", back), "Glow 4/long");
	}
});

test("a pool of dice grows at the levels of its text", () => {
	const grows = "The pool's maximum number of dice increases by one when you reach Tester levels 6 (5 dice), 12 (6 dice), and 17 (7 dice).";
	const at = level => counters([["Glow", "You have a pool of four d12s that you can spend to heal yourself.", "Your pool regains all expended dice when you finish a long rest.", grows]], {level})[0];
	assert.deepEqual([5, 6, 11, 12, 17].map(at), ["Glow 4/long", "Glow 5/long", "Glow 5/long", "Glow 6/long", "Glow 7/long"]);
});

test("dice with a name give the counter this name", () => {
	const texts = ["This light is represented by your Lamp dice. You have a number of these dice equal to twice your proficiency bonus, and they fuel your lamps.", "You regain all your expended Lamp dice when you finish a long rest. In addition, as a bonus action, you can regain one expended Lamp die, but you can't do so again until you finish a short or long rest."];
	const [counter] = sheetWith([["Glow", ...texts]], {ruleset: "2014"}).resources;
	assert.deepEqual([counter.id, counter.name, counter.max, counter.recharge, counter.origin.name], ["res:lamp-dice:tester|hb", "Lamp Dice", 6, "long", "Glow"]);
});

test("a pool that grows in words that no rule knows has no counter", () => {
	const pool = ["You have a pool of four d6s that you can spend to heal yourself.", "Your pool regains all expended dice when you finish a long rest."];
	for (const grows of ["Your pool grows at 7th level (5d6) and 10th level (6d6).", "The number of dice in your pool increases by one at 7th level."]) {
		for (const ruleset of ["2014", "2024"]) assert.deepEqual(counters([["Glow", ...pool, grows]], {ruleset}), [], grows);
	}
});

test("a use that comes twice before the rest counts two uses", () => {
	const text = "Once you use this feature twice, you can't use it again until you finish a long rest.";
	for (const ruleset of ["2014", "2024"]) assert.deepEqual(counters([["Glow", text]], {ruleset}), ["Glow 2/long"]);
});

test("a pool without a clear number or rest has no counter", () => {
	const back = "Your pool regains all expended dice when you finish a long rest.";
	for (const texts of [
		["You have a pool of four d12s that you can spend to heal yourself."],
		["You have a pool of d6s that you spend to fuel this light.", back],
		["You have a pool of four d12s that you can spend to heal yourself.", back, "You can expend 2 sorcery points to add a die."],
		["You have a pool of d6s that you spend to fuel this light. The number of dice in the pool equals 1 + your wizard level.", back],
	]) assert.equal(usesOf(...texts), null, texts.join(" "));
});

test("a sentence with another form gives nothing", () => {
	for (const text of [
		"Once you cast a spell in this way, you can't do so again until you finish a long rest.",
		"Once you use one of these benefits, you can't use it again until you finish a long rest.",
		"The light lasts until you finish a long rest or until you use this feature again.",
		"When the spirit uses this feature, it can't use the feature again until it finishes a long rest.",
	]) assert.equal(usesOf(text), null, text);
});

test("a use that comes back after a number of rests has a counter, and the player counts the rests", () => {
	assert.equal(usesOf("Once you use this feature, you can't use it again until you finish 1d4 long rests."), "1/none");
});

test("a feature that spends another resource has a counter only for a limit of its own", () => {
	const once = "Once you use this feature, you can't use it again until you finish a long rest.";
	assert.equal(usesOf("As an action, you can expend one use of your Glimmer to shine."), null);
	assert.equal(usesOf("As an action, you can expend one use of your Glimmer to shine.", once), "1/long");
	assert.equal(usesOf("You can spend 2 light points to shine.", once), "1/long");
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

test("the start of a fight, a restored use and all uses are words of a limit too", () => {
	for (const [text, expected] of [
		["Once you use this benefit, you can't use it again until you roll Initiative or finish a Short or Long Rest.", "1/short"],
		["Once you use this ability, you can't use it again until you roll initiative at the start of combat or until you finish a short or long rest.", "1/short"],
		["You can use this benefit a number of times equal to your Proficiency Bonus, and you recover all expended uses when you finish a Long Rest.", "3/long"],
		["You can take this Bonus Action twice, and you regain all uses when you finish a Long Rest.", "2/long"],
		["This benefit can be used twice, and all expended uses are restored when you finish a long rest.", "2/long"],
		["Once you've used this benefit, you can't use it again until you finish a Long Rest.", "1/long"],
		["Once you catch a shadow with this feature, you can't catch another one with it until you finish a short or long rest.", "1/short"],
		["When you hit, you can roll a die an additional time. Once you use this ability, you can't use it again until you finish a long rest.", "1/long"],
	]) assert.equal(usesOf(text), expected, text);
});

test("the free use of a spell that is only in the text has a counter, but not when the text names no spell or several", () => {
	const free = "You can cast it once without a spell slot, and you regain the ability to cast it in this way when you finish a Long Rest.";
	assert.equal(usesOf("You always have the {@spell glow|HB} spell prepared.", free), "1/long");
	assert.equal(usesOf("You always have the {@spell glow|HB} spell prepared.",
		"In addition, you can cast it without expending a spell slot, but you must finish a Long Rest before you can cast it in this way again."), "1/long");
	assert.equal(usesOf("You learn a spell of your choice.", free), null);
	assert.equal(usesOf("You learn {@spell glow|HB} and {@spell shine|HB}.", free), null);
});

test("the things that a feature makes are a stock with a number, when the feature has no other limit", () => {
	for (const ruleset of ["2014", "2024"]) {
		const stock = (...entries) => counters([["Glow", ...entries]], {ruleset});
		assert.deepEqual(stock("Whenever you finish a long rest, you can create a number of glass lamps equal to your proficiency bonus."), ["Glow 3/long"]);
		assert.deepEqual(stock("With one hour of work or when you finish a long rest, you can cook a number of cakes equal to your proficiency bonus."), ["Glow 3/long"]);
		assert.deepEqual(stock("When you finish a Short or Long Rest, you can use Glass Tools to make a number of lamps equal to your Charisma modifier (minimum of one)."), ["Glow 3/short"]);
		assert.deepEqual(stock("With 1 hour of work using a kit and 5 gp, you can create a number of doses of oil equal to your proficiency bonus."), ["Glow 3/none"], "the player counts them");
		assert.deepEqual(stock("Whenever you finish a long rest, you can prepare a number of spells equal to your proficiency bonus."), []);
		assert.deepEqual(stock("You can use this feature twice.", LONG, "When you finish a long rest, you can make a number of lamps equal to your proficiency bonus."), ["Glow 2/long"]);
	}
});

test("a ritual that comes back when a long rest starts has a counter", () => {
	const text = "Once you perform the ritual, you can't do so again until you start a long rest";
	assert.equal(usesOf(`${text}.`), "1/long");
	assert.equal(usesOf(`${text}, and you know the chosen spell until you start a long rest.`), "1/long");
});

test("a spell that the player picks once until a rest has one use, and one of several named spells has none", () => {
	const once = "Once you cast a spell using this feature, you can't do so again until you finish a long rest.";
	for (const ruleset of ["2014", "2024"]) {
		const uses = text => sheetWith([["Gift", text, once]], {ruleset}).resources.filter(({name}) => name === "Gift").map(({max, recharge}) => [max, recharge]);
		assert.deepEqual(uses("You can cast {@spell alarm} without a spell slot."), [[1, "long"]]);
		assert.deepEqual(uses("You can cast each of {@spell alarm} and {@spell bane} without a spell slot."), []);
	}
});

test("the words 'after a rest' and 'before using it again' are a limit too, in both rules", () => {
	for (const ruleset of ["2014", "2024"]) {
		const uses = text => sheetWith([["Gift", text]], {ruleset}).resources.filter(({name}) => name === "Gift").map(({max, recharge}) => [max, recharge]);
		assert.deepEqual(uses("You can use this trait twice, and regain all expended uses after a short or long rest."), [[2, "short"]]);
		assert.deepEqual(uses("You can shine a number of times equal to your proficiency bonus, regaining all uses after a long rest."), [[3, "long"]]);
		assert.deepEqual(uses("After using this ability, you must finish a long rest before using it again."), [[1, "long"]]);
		assert.deepEqual(uses("After using this trait, you must take a short or long rest before doing so, again."), [[1, "short"]]);
	}
});
