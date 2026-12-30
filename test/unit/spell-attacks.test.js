// The spell attacks that stand only in the text of a feature. All names and texts are invented.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {createIndex} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {readSpellAttack} from "../../shared/engine/spell-attacks.js";
import {newCharacter} from "../../shared/character.js";

const facts = (...lines) => {
	const attack = readSpellAttack(lines);
	return attack && [attack.die, attack.type, attack.feet, attack.isRanged, attack.ability, attack.damageAbility];
};

test("the forms of a spell attack", () => {
	assert.deepEqual(facts("As a bonus action, you can make a ranged spell attack, hurling a spark that targets one creature within 60 feet of you.", "On a hit, the attack deals radiant damage equal to 1d8 + your Wisdom modifier."), ["1d8", "radiant", 60, true, "wis", "wis"]);
	assert.deepEqual(facts("Make a ranged spell attack against a target you can see within 30 feet.", "On a hit, the target takes 2d6 cold damage."), ["2d6", "cold", 30, true, null, null]);
	assert.deepEqual(facts("You can make a melee spell attack against a creature, dealing 1d10 fire damage on a hit."), ["1d10", "fire", 5, false, null, null]);
	assert.deepEqual(facts("You can make a ranged spell attack with a range of 90 feet.", "Constitution is your spellcasting ability for it.", "It deals 1d6 + your spellcasting ability modifier acid damage."), ["1d6", "acid", 90, true, "con", "spellcasting"]);
});

test("a spell attack that is not clear gives nothing", () => {
	const hit = "On a hit, the target takes 1d8 cold damage.";
	const isNone = [
		["When you make a ranged spell attack against a creature within 60 feet of you, you can glow.", hit],
		["You can command the spirit to make a ranged spell attack against a creature within 60 feet of you.", hit],
		["You can make a ranged spell attack against a creature within 60 feet of you.", hit, "The range increases to 120 feet at 14th level."],
		["You can make a ranged spell attack against a creature within 60 feet of you.", "On a hit, it takes force damage equal to 1d8 + half your level."],
		["You can make a ranged spell attack against a creature within 60 feet of you.", "On a hit, it takes 1d4 radiant damage for each level of the slot."],
		["You can make a ranged spell attack against a creature within 60 feet of you.", hit, "At 10th level, you can add your Wisdom modifier to this damage."],
		["You can make a ranged spell attack.", hit],
		["You can make a ranged spell attack against a creature within 60 feet of you.", "On a hit, it is blind."],
		["You can make a ranged spell attack against a creature within 60 feet of you.", "On a hit, it takes 1d8 cold damage plus 1d8 fire damage."],
		["You can make a ranged spell attack against a creature within 60 feet of you.", hit, "The damage increases to 2d8, 3d8 and 4d8 at 5th level."],
	];
	for (const lines of isNone) assert.equal(facts(...lines), null, lines.join(" "));
});

test("the die grows with the level", () => {
	const laterOf = text => readSpellAttack(["You can make a ranged spell attack against a creature within 60 feet of you.", "On a hit, it takes 1d8 cold damage.", text]).later.map(({level, die}) => [level, die]);
	const grown = [[5, "2d8"], [11, "3d8"]];
	assert.deepEqual(laterOf("This damage increases by 1d8 when you reach 5th level (2d8) and 11th level (3d8)."), grown);
	assert.deepEqual(laterOf("The damage increases by 1d8 when you reach levels 5 (2d8) and 11 (3d8)."), grown);
	assert.deepEqual(laterOf("The damage increases by 1d8 at 5th and 11th level."), grown);
	assert.deepEqual(laterOf("The damage increases by 1d8 for each slot level above 1st."), []);
});

test("the second step of a die adds to the first", () => {
	const {later} = readSpellAttack(["You can make a melee spell attack against a creature within 5 feet of you.", "On a hit, it takes 2d8 cold damage.", "At 11th level, the damage increases by 1d8.", "At 17th level, it increases by an additional 1d8."]);
	assert.deepEqual(later, [{level: 11, die: "3d8"}, {level: 17, die: "4d8"}]);
});

test("the action and the place of the attack can stand in the text before it", () => {
	const place = (above, ...lines) => (({action, feet, isFromElsewhere}) => [action, feet, isFromElsewhere])(readSpellAttack([...lines, "On a hit, the target takes 1d8 cold damage."], above));
	assert.deepEqual(place(["As a bonus action, you call a vine at a point within 60 feet of you."], "When you create it, you can make a melee spell attack against a creature within 10 feet of the vine."), ["bonus", 10, true]);
	assert.deepEqual(place([], "As an action, choose one creature within 5 feet of your spirit.", "Make a melee spell attack originating from your spirit against the target."), ["action", 5, true]);
	assert.deepEqual(place([], "While you are within 5 feet of the wall, you can use your action to make a ranged spell attack against a creature within 50 feet of you."), ["action", 50, false]);
	assert.deepEqual(place([], "As an action, you call a blade.", "As a bonus action, you can move the blade 20 feet.", "When the blade appears, you can make a melee spell attack against a creature within 5 feet of it."), ["action", 5, true]);
	assert.deepEqual(place(["As a bonus action, you rest."], "You gain a ranged spell attack that you can use with the Attack action.", "When you use the attack action, you can make a ranged spell attack against a creature within 30 feet."), ["action", 30, false]);
	assert.deepEqual(place([], "As part of the Bonus Action to start the dance, you may make a ranged spell attack against one target for each lamp, within 30 feet."), ["bonus", 30, false]);
	assert.deepEqual(place([], "When you use the Attack action or cast a spell, you can use a bonus action on the same turn to make a melee spell attack against a creature within 5 feet of you."), ["bonus", 5, false]);
	assert.equal(readSpellAttack(["As a reaction, when an enemy within 50 feet of the blade hits an ally, you can make a melee spell attack against it.", "On a hit, it takes 1d8 cold damage."]), null, "the 50 feet are about the trigger");
	assert.deepEqual(place([], "As a reaction, when an enemy leaves a space within 5 feet of the ghost, you can make a melee spell attack originating from the ghost against the triggering enemy."), ["reaction", 5, true]);
	const inAura = ["While the aura lasts, you can use a bonus action to let the shadows attack one creature.", "Make a melee spell attack against the target.", "On a hit, the target takes 3d10 cold damage."];
	assert.equal(readSpellAttack(inAura), null, "nobody knows how far away the target is");
	assert.deepEqual(place([], "You can take a Bonus Action to raise your hand.", "Make a ranged spell attack against a creature within 60 feet of yourself."), ["bonus", 60, false]);
	assert.deepEqual(place([], "As a Bonus Action, you lift your lamp and spend one use of it to make a ranged spell attack against a creature within 60 feet of you."), ["bonus", 60, false]);
	assert.deepEqual(place([], "As an action, you call teeth in the space of a creature within 50 feet.", "Make a melee spell attack against the target."), ["action", 50, false]);
});

let idx;
let bundle;
before(async () => {
	const fixture = await fixtureIndex();
	({idx} = fixture);
	bundle = fixture.res.json;
});

/** The sheet of a character with this text in a feat, or in a feature of its class. */
function sheetWith (ruleset, entries, {later = []} = {}) {
	const source = "HB";
	const feats = new Map(idx.feats).set("spark|hb", {name: "Spark", source, category: "O", entries}).set("bright|hb", {name: "Bright", source, category: "O", entries: later});
	return evaluate({
		...newCharacter({ruleset, name: "Test"}), abilities: {method: "manual", base: {str: 10, dex: 12, con: 10, int: 10, wis: 16, cha: 10}},
		levels: Array(5).fill({class: "fighter|tst", hp: null}), pools: {"extra:feats": ["spark|hb", "bright|hb"]},
	}, {...idx, feats}).sheet;
}
const SPARK = ["As a bonus action, you can make a ranged spell attack against one creature within 60 feet of you. On a hit, the attack deals radiant damage equal to {@damage 1d8} + your Wisdom modifier."];

test("the row of the feature has the values of its spell attack, for both rules", () => {
	for (const ruleset of ["2014", "2024"]) {
		const {actions, attacks} = sheetWith(ruleset, SPARK);
		const rows = actions.rows.filter(row => row.name === "Spark");
		assert.deepEqual(rows.map(({type, attack}) => [type, attack?.toHit, attack?.damage, attack?.damageType, attack?.range]), [["bonus", 6, "1d8+3", "radiant", "60"]], ruleset);
		assert.equal(attacks.find(a => a.name === "Spark").inRow, true, "it has no second row among the weapons");
	}
});

test("a spell attack with an action stands in the row of its feature", () => {
	const {actions} = sheetWith("2024", ["As a Magic action, you make a ranged spell attack against one creature within 60 feet of you."]);
	assert.equal(actions.rows.find(row => row.name === "Spark")?.attack, undefined, "no damage, no values");
	const text = SPARK[0].replace("As a bonus action", "As an action");
	const [row] = sheetWith("2024", [text]).actions.rows.filter(r => r.name === "Spark");
	assert.deepEqual([row.type, row.attack.damage], ["action", "1d8+3"]);
});

test("a later feature can give the attack a better die, and a text without an ability gives no attack", () => {
	const {attacks} = sheetWith("2014", SPARK, {later: ["The {@dice 1d8} of the Spark and the Lamp becomes {@dice 2d8}."]});
	assert.equal(attacks.find(a => a.name === "Spark").damage, "2d8+3");
	const unclear = sheetWith("2014", ["You can use a bonus action to make a ranged spell attack against a creature within 60 feet of you. On a hit, it takes {@damage 1d8} cold damage."]);
	assert.equal(unclear.attacks.some(a => a.name === "Spark"), false);
});

/** A level 5 fighter with the subclass "Oak", whose feature names other features. */
function sheetOfOak (ruleset, start, parts) {
	const own = {source: "HB", className: "Fighter", classSource: "TST", subclassShortName: "Oak", subclassSource: "HB", level: 3};
	const all = JSON.parse(bundle);
	all.subclass.push({name: "Oak", shortName: "Oak", source: "HB", className: "Fighter", classSource: "TST", subclassFeatures: ["Oak|Fighter|TST|Oak|HB|3"]});
	all.subclassFeature.push({...own, name: "Oak", entries: start}, ...parts.map(part => ({...own, ...part})));
	return evaluate({
		...newCharacter({ruleset, name: "Test"}), abilities: {method: "manual", base: {str: 10, dex: 12, con: 10, int: 10, wis: 16, cha: 10}},
		levels: Array(5).fill({class: "fighter|tst", hp: null}), subclasses: {"fighter|tst": "fighter|tst|oak|hb"},
	}, createIndex(all)).sheet;
}

test("one of several forms that the player picks at the table has its attack while it lasts, for both rules", () => {
	const ref = name => ({type: "refSubclassFeature", subclassFeature: `${name}|Fighter|TST|Oak|HB|3`});
	const start = ["As a bonus action, you take on a shining form for 10 minutes. Whenever you assume your shining form, choose which of the following lights glimmers on you:", ref("Lamp"), ref("Moon")];
	const lamp = "A lamp appears. When you activate this form, and as a bonus action on your subsequent turns while it lasts, you can make a ranged spell attack, hurling light that targets one creature within 60 feet of you. On a hit, the attack deals radiant damage equal to {@damage 1d8} + your Wisdom modifier.";
	for (const ruleset of ["2014", "2024"]) {
		const sheet = sheetOfOak(ruleset, start, [{name: "Lamp", entries: [lamp]}, {name: "Moon", entries: ["You heal your friends."]}]);
		const row = sheet.actions.rows.find(({name, type}) => name === "Lamp" && type === "bonus");
		assert.deepEqual([row?.attack?.toHit, row?.attack?.damage, row?.attack?.when], [6, "1d8+3", {feature: "Lamp"}], ruleset);
	}
});

test("the reach of a level is no range, and a distance behind a melee attack is about another effect", () => {
	const feet = (...lines) => readSpellAttack(["You can make a melee spell attack against a creature within 10 feet of you.", "On a hit, it takes 1d8 cold damage.", ...lines])?.feet;
	assert.equal(feet("When you reach 10th level in this class, the damage increases to 2d8."), 10);
	assert.equal(feet("The reach of this attack increases to 20 feet at 10th level."), undefined);
	const bite = readSpellAttack(["As an action, make a melee spell attack.", "On a hit, the target takes 1d8 cold damage, and each creature within 15 feet of it can see it."]);
	assert.equal(bite.feet, 5);
});

test("an option without an ability uses the one of the class with its list, or of the only class with spells", () => {
	const option = {name: "Lamp Ray", source: "HB", featureType: ["LAMP"], entries: ["As an action, you can make a ranged spell attack against a creature within 60 feet of you. On a hit, it takes 1d8 cold damage."]};
	const all = JSON.parse(bundle);
	const pool = [{name: "Lamps", featureType: ["LAMP"], progression: {1: 1}}];
	const cls = (name, more) => ({name, source: "HB", hd: {faces: 8}, proficiency: ["str"], startingProficiencies: {}, classFeatures: [], ...more});
	all.class.push(cls("Binder", {spellcastingAbility: "cha", optionalfeatureProgression: pool}), cls("Guard", {}), cls("Seer", {spellcastingAbility: "wis"}));
	all.optionalfeature.push(option);
	const own = createIndex(all);
	const hitOf = (ruleset, classes, isFree) => {
		const id = isFree ? "extra:options" : evaluate({...newCharacter({ruleset, name: "T"}), levels: classes.map(name => ({class: `${name}|hb`, hp: null}))}, own).pools.find(p => p.types?.includes("LAMP")).id;
		const sheet = evaluate({
			...newCharacter({ruleset, name: "Test"}), abilities: {method: "manual", base: {str: 10, dex: 10, con: 10, int: 10, wis: 16, cha: 14}},
			levels: classes.map(name => ({class: `${name}|hb`, hp: null})), pools: {[id]: ["lamp ray|hb"]},
		}, own).sheet;
		return sheet.actions.rows.find(({name}) => name === "Lamp Ray")?.attack?.toHit;
	};
	for (const ruleset of ["2014", "2024"]) {
		assert.equal(hitOf(ruleset, ["binder", "seer"], false), 4, "the class of the list");
		assert.equal(hitOf(ruleset, ["seer", "guard"], true), 5, "the only class with spells");
		assert.equal(hitOf(ruleset, ["binder", "seer"], true), undefined, "nobody knows which class");
		assert.equal(hitOf(ruleset, ["guard"], true), undefined);
	}
});

test("a spell attack with a bonus of its own gives nothing", () => {
	assert.equal(facts("As an action, make a ranged spell attack with a +2 bonus against a creature within 60 feet of you.", "On a hit, it takes 1d8 cold damage."), null);
});

test("damage to an ally, dice that a score adds, and an attack without an action", () => {
	const ray = "make a ranged spell attack against a creature within 60 feet of you";
	const read = (...lines) => readSpellAttack(lines);
	assert.equal(read(`As an action, you can ${ray}, and you can deal 1d4 cold damage to one of your allies.`, "On a hit, the target takes 2d10 cold damage.").die, "2d10");
	assert.equal(read(`As an action, you can ${ray}.`, "On a hit, it takes 2d8 cold damage.", "The number of damage dice increases by 1 for each point of your Strength modifier."), null);
	assert.equal(read(`Immediately after you take the Attack action on your turn, you can ${ray}.`, "On a hit, it takes 1d8 cold damage."), null);
});
