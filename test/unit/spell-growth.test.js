// The dice of a spell with a higher slot, when only the words say how they grow. All spells are invented.
import {test} from "node:test";
import assert from "node:assert/strict";
import {spellRolls} from "../../shared/engine/casting.js";

const FIRE = "Each creature takes {@damage 3d6} fire damage.";
const TWO = "The target takes {@damage 2d6} fire damage and {@damage 1d8} cold damage.";
const HEAL = "A creature regains {@dice 2d4} hit points.";
const spell = (higher, text = FIRE, level = 2) => ({name: "Mossfire", level, entries: [text], entriesHigherLevel: [{type: "entries", name: "At Higher Levels", entries: [higher]}]});
const at = (slotLevel, ...about) => spellRolls(spell(...about), {slotLevel}).rolls.map(({expression}) => expression);

test("the damage grows with each slot level, in the words of both rules", () => {
	for (const text of [
		"When you cast this spell using a spell slot of 3rd level or higher, the damage increases by 1d6 for each slot level above 2nd.",
		"The damage increases by 1d6 for each spell slot level above 2.",
		"The fire damage increases by 1d6 for every level above 2nd.",
		"The spell deals an additional 1d6 fire damage for each slot level above 2nd.",
	]) {
		assert.deepEqual(at(2, text), ["3d6"], text);
		assert.deepEqual(at(5, text), ["6d6"], text);
	}
});

test("a step can have two slot levels", () => {
	const text = "The damage increases by 1d6 for every two slot levels above 2nd.";
	assert.deepEqual([3, 4, 5, 6].map(level => at(level, text)[0]), ["3d6", "4d6", "4d6", "5d6"]);
});

test("some slots have new dice", () => {
	const text = "When you cast this spell using a spell slot of 5th level or higher, the damage increases to 8d6.";
	assert.deepEqual([4, 5, 9].map(level => at(level, text)[0]), ["3d6", "8d6", "8d6"]);
	assert.deepEqual([3, 4, 5].map(level => at(level, "With a 3rd- or 4th-level spell slot, the damage increases to 5d6.")[0]), ["5d6", "5d6", "3d6"]);
});

test("a damage type says which of two dice grow", () => {
	assert.deepEqual(at(3, "The cold damage increases by 1d8 for each slot level above 2nd.", TWO), ["2d6", "2d8"]);
	assert.deepEqual(at(3, "The initial damage increases by 1d6 for each slot level above 2nd.", TWO), ["3d6", "1d8"]);
	assert.deepEqual(at(3, "The damage increases by 1d8 for each slot level above 2nd.", TWO), ["2d6", "2d8"], "only one of them has such a die");
});

test("two tags with two sizes of dice grow two rolls, also if both name the first one", () => {
	const text = tag => `The initial and ongoing damage increases by {@scaledamage 2d6|2-9|1d6} and {@scaledamage ${tag}}, respectively, for each slot level above 2nd.`;
	for (const tag of ["1d8|2-9|1d8", "2d6|2-9|1d8,"]) assert.deepEqual(at(4, text(tag), TWO), ["4d6", "3d8"], tag);
});

test("healing and temporary hit points grow", () => {
	assert.deepEqual(at(4, "The healing increases by 2d4 for each slot level above 2nd.", HEAL), ["6d4"]);
	assert.deepEqual(at(3, "The target regains an additional 1d4 hit points for each slot level above 2nd.", HEAL), ["3d4"]);
	const moss = "You gain {@dice 1d6} temporary hit points.";
	assert.deepEqual(at(3, "You gain an additional 1d6 temporary hit points for each slot level above 2nd.", moss), ["2d6"]);
});

test("words that do not say which dice grow change nothing", () => {
	for (const [text, entries] of [
		["The damage increases by 1d10 for each slot level above 2nd.", TWO],
		["The damage you take is reduced by 1d6 for each slot level above 2nd.", TWO],
		["The radius increases by 10 feet for each slot level above 2nd.", TWO],
		["You can target one more creature for each slot level above 2nd.", TWO],
	]) assert.deepEqual(at(5, text, entries), ["2d6", "1d8"], text);
});

test("a sentence with a tag counts once", () => {
	assert.deepEqual(at(4, "The damage increases by {@scaledamage 3d6|2-9|1d6} for each slot level above 2nd."), ["5d6"]);
});

test("a cantrip without a table in the data grows with the steps of its text", () => {
	const cantrip = text => ({name: "Spark", level: 0, entries: ["The target takes {@damage 1d6} fire damage.", text]});
	const steps = cantrip("This spell's damage increases by 1d6 when you reach 5th level (2d6), 11th level (3d6), and 17th level (4d6).");
	assert.deepEqual([1, 5, 10, 11, 17].map(characterLevel => spellRolls(steps, {characterLevel}).rolls[0].expression), ["1d6", "2d6", "2d6", "3d6", "4d6"]);
	const other = cantrip("The damage increases by 1d6 when you reach levels 5 (2d6), 11 (3d6), and 17 (4d6).");
	assert.equal(spellRolls(other, {characterLevel: 11}).rolls[0].expression, "3d6");
	assert.equal(spellRolls(cantrip("The spark gets brighter at 5th level."), {characterLevel: 11}).rolls[0].expression, "1d6");
});

test("plain dice in front of damage are damage", () => {
	const [roll] = spellRolls({name: "Chillmoss", level: 1, entries: ["A creature takes {@dice 5d6} cold damage."]}, {slotLevel: 1}).rolls;
	assert.deepEqual([roll.kind, roll.expression], ["damage", "5d6"]);
});

test("texts in a wrong form change nothing", () => {
	for (const entriesHigherLevel of [null, {}, "x", [null, 7, {type: "entries"}]]) {
		assert.equal(spellRolls({...spell("x"), entriesHigherLevel}, {slotLevel: 5}).rolls[0].expression, "3d6");
	}
});

test("the words say which of two damages grow", () => {
	const SAME = "The target takes {@damage 4d6} fire damage at the start of each of its turns. If it moves, it takes another {@damage 2d6} fire damage.";
	for (const [text, entries, expected] of [
		["The damage increases by 1d6 for each slot level above 2nd.", SAME, ["4d6", "2d6"]],
		["The damage at the start of the target's turns increases by 1d6 for each slot level above 2nd.", SAME, ["5d6", "2d6"]],
		["The damage you take and the extra damage your spells deal both increase by 1d6 for each slot level above 2nd.", SAME, ["5d6", "3d6"]],
		["The base damage and maximum damage increases by 1d6 for each slot level above 2nd.", SAME, ["5d6", "3d6"]],
		["You increase the size of the moss by 20 feet, and the damage by 2d6 for each slot level above 2nd.", FIRE, ["5d6"]],
		["Increase the fire and cold damage by 1d8 for each slot level above 2nd.", TWO, ["2d6+1d8", "2d8"]],
		["You can increase the damage dealt by the thorn by 1d6 for each slot level above 2nd.", FIRE, ["4d6"]],
		["The damage and radius of the moss increase by 1d6 and 5 feet, respectively, for each slot level above 2nd.", FIRE, ["4d6"]],
	]) assert.deepEqual(at(3, text, entries), expected, text);
});

test("the damage of each option grows, and the damage outside of the options is the main one", () => {
	const higher = [{type: "entries", name: "At Higher Levels", entries: ["The damage increases by 1d8 for each spell slot level above 2."]}];
	const options = {type: "list", items: ["Thorns. The target takes {@damage 3d8} piercing damage.", "Frost. The target takes {@damage 3d8} cold damage."]};
	const rolls = entries => spellRolls({name: "Mosswrath", level: 2, entries, entriesHigherLevel: higher}, {slotLevel: 4}).rolls.map(({expression}) => expression);
	assert.deepEqual(rolls(["Choose one of the following effects:", options]), ["5d8", "5d8"]);
	assert.deepEqual(rolls(["Each target takes {@damage 4d8} damage.", {type: "list", items: ["Fire. The target takes {@damage 1d8} fire damage at the end of its turn."]}]), ["6d8", "1d8"]);
});

test("less damage and the hit points of a thing grow", () => {
	assert.deepEqual(at(4, "The damage reduction increases by 1d10 for each spell level above 2nd.", "The damage of the attack is reduced by {@dice 1d10}."), ["3d10"]);
	assert.deepEqual(at(4, "The amount of damage the moss absorbs increases by 1d6 for each spell slot level above 2.", "The damage is reduced by {@dice 1d6}."), ["3d6"]);
	assert.deepEqual(at(4, "The shield's hit points increase by 1d8 for each spell slot level above 2.", "You create a shield of moss with {@dice 3d8} hit points."), ["5d8"]);
	assert.deepEqual(at(4, "The damage increases by 1d12 for each spell level above 2nd.", "The ship regains {@dice 4d12} hit points."), ["6d12"], "a spell that only heals");
});

test("dice without a tag count when the words behind them name damage", () => {
	const rolls = text => spellRolls({name: "Mosslight", level: 1, entries: [text]}).rolls.map(({kind, expression, type}) => [kind, expression, type]);
	assert.deepEqual(rolls("On a failure, a creature takes 3d10 radiant damage and is blinded."), [["damage", "3d10", "radiant"]]);
	assert.deepEqual(rolls("You gain 1d4 temporary hit points."), [["temporary", "1d4", null]]);
	assert.deepEqual(rolls("Roll 1d4 for the number of hours."), []);
	assert.deepEqual(rolls("The target takes necrotic damage from the moss equal to {@dice 1d8}."), [["damage", "1d8", "necrotic"]]);
	assert.deepEqual(rolls("You take {@dice 1d6} points of psychic damage."), [["damage", "1d6", "psychic"]]);
});

test("a list with dice has the damage that the text in front of it names", () => {
	const list = {type: "list", items: ["1-10 feet: {@dice 5d6}", "11-60 feet: {@dice 4d6}"]};
	const thrown = {name: "Mossball", level: 1, damageInflict: ["bludgeoning"], entries: ["The target takes damage based on how far away it is.", list]};
	assert.deepEqual(spellRolls(thrown).rolls.map(({kind, expression}) => [kind, expression]), [["damage", "5d6"], ["damage", "4d6"]]);
	assert.deepEqual(spellRolls({...thrown, damageInflict: undefined}).rolls.map(({kind}) => kind), ["other", "other"]);
});

const cantrip = (text, higher) => characterLevel => spellRolls({name: "Mosspark", level: 0, entries: [text], entriesHigherLevel: [higher]}, {characterLevel})
	.rolls.map(({kind, expression}) => `${kind} ${expression}`);

test("a cantrip with two damages, with temporary hit points, or with damage that starts later", () => {
	const two = "The target takes {@damage 1d6} radiant damage, and later {@damage 1d6} psychic damage.";
	for (const higher of [
		"Both the initial and additional damage increase by 1d6 when you reach levels 5 (2d6), 11 (3d6), and 17 (4d6).",
		"Both of the spell's damage types increase by 1d6 when you reach 5th level (2d6 each), 11th level (3d6 each), and 17th level (4d6 each).",
	]) assert.deepEqual([1, 5, 17].map(cantrip(two, higher)), [["damage 1d6", "damage 1d6"], ["damage 2d6", "damage 2d6"], ["damage 4d6", "damage 4d6"]], higher);
	const other = cantrip("The target takes {@damage 1d8} piercing damage. Another one takes {@damage 1d4} piercing damage.",
		"The damage increases by 1d8 and 1d4, respectively, when you reach levels 5 (2d8, 2d4), 11 (3d8, 3d4), and 17 (4d8, 4d4).");
	assert.deepEqual(other(11), ["damage 3d8", "damage 3d4"]);
	const vines = cantrip("You gain {@dice 1d4} temporary hit points.", "The temporary hit points granted increase by 1d4 when you reach levels 5 (2d4), 11 (3d4), and 17 (4d4).");
	assert.deepEqual([1, 5].map(vines), [["temporary 1d4"], ["temporary 2d4"]]);
	const blade = cantrip("You make one melee attack.", "The attack deals extra fire damage when you reach levels 5 (1d6), 11 (2d6), and 17 (3d6).");
	assert.deepEqual([4, 5, 17].map(blade), [[], ["damage 1d6"], ["damage 3d6"]]);
});
