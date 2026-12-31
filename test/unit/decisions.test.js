import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex, seededRand} from "../helpers/helpers.mjs";
import {answer, pick, fill, open, openByAge} from "../../shared/engine/decisions.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter} from "../../shared/character.js";
import {equipmentMissing, replaceStartingEquipment} from "../../shared/engine/equipment.js";
import {randomStartingEquipment} from "../../shared/engine/random-character.js";

let idx;
before(async () => {
	({idx} = await fixtureIndex());
});

/** A level 5 Fighter with every decision answered. */
function fighter5 () {
	return {
		...newCharacter({ruleset: "2024", name: "Fig"}),
		species: {key: "testling|tst"},
		background: {key: "sentinel|tst"},
		abilities: {method: "manual", base: {str: 15, dex: 13, con: 14, int: 8, wis: 12, cha: 10}},
		levels: Array.from({length: 5}, () => ({class: "fighter|tst", hp: null})),
		subclasses: {"fighter|tst": "fighter|tst|champion|tst"},
		choices: {
			"species:size": ["M"],
			"species:skill:0": ["perception"],
			"species:feat:0": "tough|tst",
			"bg:ability:alt": 0,
			"bg:ability": {str: 2, con: 1},
			"bg:tool:0": ["dice set"],
			"origin:languages": ["elvish", "dwarvish"],
			"L1:class:skill:0": ["athletics", "survival"],
			"L1:fp:fighting-style:0": "defense|tst",
			"L4:asi": "ability score improvement|tst",
			"feat:L4:asi:ability:alt": 0,
			"feat:L4:asi:ability": {str: 2},
		},
		pools: {mastery: ["longsword|tst", "dagger|tst", "longbow|tst"]},
	};
}

const decision = (result, id) => result.choices.find(c => c.id === id) || result.pools.find(p => p.id === id);

test("answer: a Choice leaves the open state when it is answered, and the input document stays as it was", () => {
	const c = fighter5();
	delete c.choices["L1:class:skill:0"];
	const before = structuredClone(c);
	assert.equal(decision(evaluate(c, idx), "L1:class:skill:0").missing, true);
	const {char, result} = answer(c, idx, "L1:class:skill:0", ["athletics", "survival"]);
	assert.deepEqual(c, before, "the input document is not changed");
	assert.deepEqual(char.choices["L1:class:skill:0"], ["athletics", "survival"]);
	assert.equal(decision(result, "L1:class:skill:0").missing, false);
	assert.deepEqual(result, evaluate(char, idx), "the result belongs to the new document");
});

test("answer: null or an empty list removes the Answer and the Choice is open again", () => {
	for (const empty of [null, []]) {
		const {char, result} = answer(fighter5(), idx, "L1:class:skill:0", empty);
		assert.ok(!("L1:class:skill:0" in char.choices));
		assert.equal(decision(result, "L1:class:skill:0").missing, true);
	}
});

test("answer: a Pool has the same missing flag as a Choice", () => {
	const c = fighter5();
	const open = answer(c, idx, "mastery", ["longsword|tst"]);
	assert.equal(decision(open.result, "mastery").missing, true);
	const full = answer(c, idx, "mastery", ["longsword|tst", "dagger|tst", "longbow|tst"]);
	assert.equal(decision(full.result, "mastery").missing, false);
	assert.deepEqual(full.char.pools.mastery, ["longsword|tst", "dagger|tst", "longbow|tst"]);
	for (const p of full.result.pools) assert.equal(typeof p.missing, "boolean", `${p.id} has a missing flag`);
});

test("answer: an id that is no Decision of this character is refused, including prototype keys", () => {
	for (const id of ["__proto__", "constructor", "toString", "nope", "L9:class:skill:0"]) {
		assert.throws(() => answer(fighter5(), idx, id, ["x"]), RangeError, id);
	}
	assert.equal(Object.prototype.polluted, undefined);
});

test("answer: the subclass Answer goes to char.subclasses under the class key", () => {
	const c = fighter5();
	delete c.subclasses["fighter|tst"];
	assert.equal(decision(evaluate(c, idx), "subclass:fighter|tst").missing, true);
	const {char, result} = answer(c, idx, "subclass:fighter|tst", "fighter|tst|champion|tst");
	assert.deepEqual(char.subclasses, {"fighter|tst": "fighter|tst|champion|tst"});
	assert.ok(!("subclass:fighter|tst" in char.choices), "not stored as a plain Answer");
	assert.equal(decision(result, "subclass:fighter|tst").missing, false);
	const cleared = answer(char, idx, "subclass:fighter|tst", null);
	assert.deepEqual(cleared.char.subclasses, {});
	assert.equal(decision(cleared.result, "subclass:fighter|tst").missing, true);
});

test("pick: a new class deletes the Answers of the old class (Fighter to Wizard)", () => {
	const c = fighter5();
	// Both class lists offer History and Insight. Without clearing, the old Answer would match by accident.
	c.choices["L1:class:skill:0"] = ["history", "insight"];
	const {char, result} = pick(c, idx, "class", "wizard|tst");
	assert.deepEqual(char.levels.map(l => l.class), Array(5).fill("wizard|tst"));
	assert.ok(!("L1:class:skill:0" in char.choices), "the skill Answer is gone");
	assert.ok(!("L1:fp:fighting-style:0" in char.choices));
	assert.ok(!("L4:asi" in char.choices) && !("feat:L4:asi:ability" in char.choices), "level Answers and their feat Answers are gone");
	assert.deepEqual(char.subclasses, {});
	assert.deepEqual(char.pools, {}, "class Pools are gone");
	assert.equal(decision(result, "L1:class:skill:0").missing, true);
	assert.equal(decision(result, "L1:class:skill:0").value?.length ?? 0, 0);
	for (const k of ["species:size", "species:feat:0", "bg:ability", "bg:tool:0", "origin:languages"]) assert.ok(k in char.choices, `${k} stays`);
});

test("pick: a new species or background deletes only its own Answers", () => {
	const c = fighter5();
	const sp = pick(c, idx, "species", "oldling|ts1");
	assert.equal(sp.char.species.key, "oldling|ts1");
	assert.ok(!Object.keys(sp.char.choices).some(k => k.startsWith("species")), "no species Answers");
	assert.ok(!Object.keys(sp.char.choices).some(k => k.includes("species:feat")), "no Answers of the species feat");
	for (const k of ["bg:ability", "L1:class:skill:0", "L4:asi"]) assert.ok(k in sp.char.choices, `${k} stays`);
	assert.deepEqual(sp.char.pools, c.pools);
	const bg = pick(c, idx, "background", "clerk|ts1");
	assert.equal(bg.char.background.key, "clerk|ts1");
	assert.ok(!Object.keys(bg.char.choices).some(k => k.startsWith("bg:") || k.startsWith("origin:")), "no background Answers");
	for (const k of ["species:size", "L1:class:skill:0"]) assert.ok(k in bg.char.choices, `${k} stays`);
});

test("pick: a Pool of the old pick goes with it, and a Pool of another pick stays", () => {
	const POOL = "opt:feat|species-feat-0:test-invocations";
	const c = fighter5();
	c.choices["species:feat:0"] = "initiate|tst";
	c.pools[POOL] = ["test invocation|tst"];
	assert.deepEqual(decision(evaluate(c, idx), POOL).value, ["test invocation|tst"], "the Pool exists and holds the Answer");
	const sp = pick(c, idx, "species", "oldling|ts1");
	assert.ok(!(POOL in sp.char.pools), "the species feat Pool Answer is gone");
	assert.deepEqual(sp.char.pools.mastery, c.pools.mastery, "the class Pool stays");
	const bg = pick(c, idx, "background", "clerk|ts1");
	assert.deepEqual(bg.char.pools, c.pools, "a background change keeps the species Pool");
	const cl = pick(c, idx, "class", "wizard|tst");
	assert.ok(!("mastery" in cl.char.pools), "the class Pool is gone");
	assert.deepEqual(cl.char.pools[POOL], ["test invocation|tst"], "a class change keeps the species Pool");
});

test("pick: a class change deletes the Answers of the old subclass too", () => {
	const ID = "sub:spellblade:spells:known:3:0";
	const c = fighter5();
	c.subclasses["fighter|tst"] = "fighter|tst|spellblade|tst";
	c.choices[ID] = ["bolt|tst"];
	assert.deepEqual(decision(evaluate(c, idx), ID).value, ["bolt|tst"], "the subclass Decision exists and holds the Answer");
	const {char} = pick(c, idx, "class", "wizard|tst");
	assert.ok(!(ID in char.choices), "the subclass Answer is gone");
	assert.deepEqual(char.subclasses, {});
});

test("pick: a Pool that a feat of another pick also feeds keeps the Answers that still fit", () => {
	const c = fighter5();
	c.choices["species:feat:0"] = "weapon master|tst";
	const before = decision(evaluate(c, idx), "mastery");
	assert.ok(before.limit > 3, "the feat adds one slot to the class slots");
	const {char, result} = pick(c, idx, "class", "wizard|tst");
	const pool = decision(result, "mastery");
	assert.equal(pool.limit, 1, "only the feat slot is left");
	// A Wizard cannot use a Longsword, so the first valid Answer is the Dagger.
	assert.deepEqual(char.pools.mastery, ["dagger|tst"], "the valid Answers stay, cut to the new limit");
	assert.deepEqual(pool.value, char.pools.mastery);
});

test("pick: a class change touches only the levels and Pools of the old class (multiclass)", () => {
	const c = fill({
		...fighter5(),
		levels: [{class: "fighter|tst", hp: null}, ...Array.from({length: 4}, () => ({class: "wizard|tst", hp: null}))],
		subclasses: {},
		choices: {},
		pools: {},
	}, idx, {rand: seededRand(2)}).char;
	const wizardChoices = Object.keys(c.choices).filter(id => id === "L5:asi" || id.startsWith("spells:wizard"));
	const wizardPools = Object.keys(c.pools).filter(id => id.startsWith("spells:wizard|tst"));
	assert.ok(c.choices["L5:asi"] && wizardPools.length, "the test character has Answers of the second class");
	assert.ok(c.choices["L1:class:skill:0"], "and an Answer of the first class");
	const {char} = pick(c, idx, "class", "brawler|tsw");
	assert.deepEqual(char.levels.map(l => l.class), ["brawler|tsw", ...Array(4).fill("wizard|tst")]);
	assert.ok(!("L1:class:skill:0" in char.choices), "the Answers of the old class are gone");
	for (const id of wizardChoices) assert.deepEqual(char.choices[id], c.choices[id], `${id} stays`);
	for (const id of wizardPools) assert.deepEqual(char.pools[id], c.pools[id], `${id} stays`);
});

test("answer: the Decisions that pick or abilities own are refused", () => {
	const blank = newCharacter({ruleset: "2024"});
	for (const id of ["species", "background", "class", "abilities"]) {
		assert.ok(decision(evaluate(blank, idx), id), `${id} is a Decision of a blank character`);
		assert.throws(() => answer(blank, idx, id, "x"), RangeError, id);
	}
	assert.deepEqual(blank.choices, {}, "nothing was written");
});

test("answer: a value that is no option never shows in the result", () => {
	const {char, result} = answer(fighter5(), idx, "L1:class:skill:0", ["nonsense", "athletics"]);
	assert.deepEqual(decision(result, "L1:class:skill:0").value, ["athletics"]);
	assert.equal(decision(result, "L1:class:skill:0").missing, true);
	assert.deepEqual(result, evaluate(char, idx));
	const pool = answer(fighter5(), idx, "mastery", ["nonsense", "longsword|tst"]);
	assert.deepEqual(decision(pool.result, "mastery").value, ["longsword|tst"]);
});

test("pick: the same pick again changes nothing; bad input is refused", () => {
	const c = fighter5();
	assert.deepEqual(pick(c, idx, "class", "fighter|tst").char, c);
	assert.deepEqual(pick(c, idx, "species", "testling|tst").char, c);
	assert.throws(() => pick(c, idx, "class", "nope|tst"), RangeError);
	assert.throws(() => pick(c, idx, "class", "__proto__"), RangeError);
	assert.throws(() => pick(c, idx, "abilities", "x"), RangeError);
	assert.throws(() => pick(c, idx, "constructor", "fighter|tst"), RangeError);
});

test("pick: a blank character gets a level 1 class", () => {
	const {char, result} = pick(newCharacter({ruleset: "2024"}), idx, "class", "fighter|tst");
	assert.deepEqual(char.levels, [{class: "fighter|tst", hp: null}]);
	assert.ok(!result.choices.some(c => c.id === "class"), "the class Decision is gone");
});

test("open: lists the open Choices and Pools of a result", () => {
	const c = fighter5();
	assert.deepEqual(open(evaluate(c, idx)), []);
	delete c.choices["L1:class:skill:0"];
	c.pools.mastery = [];
	assert.deepEqual(open(evaluate(c, idx)).map(d => d.id).sort(), ["L1:class:skill:0", "mastery"]);
});

test("fill: a blank character gets every Decision answered, with a fresh result", () => {
	for (const ruleset of ["2014", "2024"]) {
		const {char, result} = fill(newCharacter({ruleset}), idx, {rand: seededRand(5)});
		assert.equal(result.pending, 0, ruleset);
		assert.deepEqual(open(result), []);
		assert.deepEqual(result, evaluate(char, idx));
		assert.deepEqual(Object.values(char.abilities.base).sort((a, b) => a - b), [8, 10, 12, 13, 14, 15]);
	}
});

test("fill: the same random source gives the same character", () => {
	const a = fill(newCharacter({ruleset: "2024"}), idx, {rand: seededRand(7)}).char;
	const b = fill(newCharacter({ruleset: "2024"}), idx, {rand: seededRand(7)}).char;
	assert.deepEqual(a, b);
});

test("fill with ids: re-rolls only the named Decisions (Choice, Pool, subclass)", () => {
	const c = fill(fighter5(), idx, {rand: seededRand(9)}).char;
	const next = fill(c, idx, {ids: ["L1:class:skill:0"], rand: seededRand(99)}).char;
	assert.deepEqual(next.choices["bg:ability"], c.choices["bg:ability"]);
	assert.equal(next.choices["L1:class:skill:0"].length, 2);
	const pool = fill(c, idx, {ids: ["mastery"], rand: seededRand(3)});
	assert.equal(pool.char.pools.mastery.length, c.pools.mastery.length);
	assert.deepEqual(pool.char.choices, c.choices);
	const sub = fill(c, idx, {ids: ["subclass:fighter|tst"], rand: seededRand(3)});
	// The new subclass can open Decisions of its own. A re-roll leaves them to the caller.
	assert.equal(decision(sub.result, "subclass:fighter|tst").missing, false);
	assert.deepEqual(sub.char.pools, c.pools);
});

test("fill with ids: 'abilities' rolls new scores", () => {
	const {char} = fill(fighter5(), idx, {ids: ["abilities"], rand: seededRand(4)});
	assert.equal(char.abilities.method, "roll");
	assert.equal(char.abilities.rolled.length, 6);
});

test("fill with ids: ids that are no Decision do no harm", () => {
	const c = fighter5();
	const {char} = fill(c, idx, {ids: ["__proto__", "constructor", "nope"], rand: seededRand(1)});
	assert.deepEqual(char.choices, c.choices);
	assert.equal(Object.prototype.polluted, undefined);
});

test("openByAge: a level-up tells its own decisions from the ones that were open before", () => {
	const at = (levels, change = c => c) => {
		const full = fighter5();
		return evaluate(change({...full, levels: full.levels.slice(0, levels)}), idx);
	};
	// One older decision stays open: the skill of the species.
	const gap = c => {
		const {"species:skill:0": _, ...choices} = c.choices;
		return {...c, choices};
	};
	const ages = openByAge(at(3, gap), at(4, c => {
		const {"L4:asi": _, ...choices} = gap(c).choices;
		return {...c, choices};
	}));
	assert.ok(ages.older.includes("species:skill:0"), JSON.stringify(ages));
	assert.ok(ages.fresh.includes("L4:asi"), JSON.stringify(ages));
	assert.ok(!ages.fresh.includes("species:skill:0") && !ages.older.includes("L4:asi"), JSON.stringify(ages));

	// A Pool that was open already, and now asks for one pick more, belongs to the new level.
	const oneMastery = c => ({...c, pools: {...c.pools, mastery: ["longsword|tst"]}});
	const before = at(3, oneMastery);
	const after = at(4, oneMastery);
	assert.ok(open(before).some(d => d.id === "mastery") && after.pools.find(p => p.id === "mastery").limit > before.pools.find(p => p.id === "mastery").limit, "the fixture raises the number of masteries at level 4");
	assert.ok(openByAge(before, after).fresh.includes("mastery"));

	// Without a change, everything that is open is older.
	assert.deepEqual(openByAge(before, before), {fresh: [], older: open(before).map(d => d.id)});
});

test("fill: two lists do not give the same spell, and prepared spells still come from the spellbook", () => {
	// This species gives one Wizard cantrip, and the class picks its cantrips from the same list.
	const blank = {
		...newCharacter({ruleset: "2024", name: "Twice"}),
		species: {key: "oldling|ts1"},
		background: {key: "sentinel|tst"},
		choices: {"species:subrace": "oldling|ts1|high|ts1"},
		levels: [{class: "wizard|tst", hp: null}],
	};
	for (let seed = 1; seed <= 40; seed++) {
		const {result} = fill(blank, idx, {rand: seededRand(seed)});
		assert.deepEqual(open(result).map(d => d.id), [], `seed ${seed}`);
		const extra = result.choices.find(c => c.kind === "spell");
		const cantrips = result.pools.find(p => p.id.endsWith(":cantrips"));
		assert.ok(extra?.value.length && cantrips?.value.length, "the character has both lists");
		assert.deepEqual(cantrips.value.filter(v => extra.value.includes(v)), [], `seed ${seed}`);
	}
});

test("random starting equipment counts as starting equipment, so the builder can replace it", () => {
	const none = {...fighter5(), inventory: [], currency: {}};
	assert.equal(equipmentMissing(none, idx), true);
	const some = randomStartingEquipment(none, idx, {rand: seededRand(2)});
	assert.equal(equipmentMissing(some, idx), false);
	assert.deepEqual(some.startingGear.ids, some.inventory.map(e => e.id));
	const again = replaceStartingEquipment(some, idx, []).char;
	assert.deepEqual(again.inventory, [], "nothing of the first equipment stays");
	assert.ok(Object.values(again.currency).every(v => !v));
	assert.equal(equipmentMissing({...none, currency: {gp: 3}}, idx), false, "a character with money has made its choice");
});

test("the same increase for each ability of the list leaves nothing to choose", () => {
	const c = fighter5();
	c.choices["bg:ability:alt"] = 1; // "+1/+1/+1" on three abilities, with the answer to "+2/+1" still there
	const three = evaluate(c, idx);
	const {fixed, value, missing} = decision(three, "bg:ability");
	assert.deepEqual([fixed, value, missing], [{str: 1, con: 1, wis: 1}, {str: 1, con: 1, wis: 1}, false]);
	assert.equal(three.sheet.scores.wis, evaluate(fighter5(), idx).sheet.scores.wis + 1);
	assert.equal(decision(evaluate(fighter5(), idx), "bg:ability").fixed, null, "+2/+1 is a choice");
});

test("known: a choice marks what the character has from somewhere else, and an answer that gives nothing new", () => {
	const race = {name: "Babbler", source: "TST", size: ["M"], speed: 30, languageProficiencies: [{elvish: true, anyStandard: 1}], skillProficiencies: [{arcana: true, any: 1}], entries: []};
	const few = {...race, name: "Mimic", languageProficiencies: [{choose: {from: ["common", "elvish"], count: 1}, elvish: true}]};
	const own = {...idx, races: new Map(idx.races).set("babbler|tst", race).set("mimic|tst", few)};
	const marks = (choices, species = "babbler|tst") => {
		const res = evaluate({...newCharacter({ruleset: "2024", name: "Polyglot"}), species: {key: species}, choices}, own);
		return (id, key) => (res.choices.find(c => c.id === id)[key] || []).map(k => [k.value, k.origin.type]);
	};
	const SPECIES = "species:language:0";
	const fresh = marks({});
	assert.deepEqual([fresh(SPECIES, "known"), fresh("origin:languages", "known"), fresh("species:skill:0", "known")], [[["common", "rules"], ["elvish", "species"]], [["common", "rules"], ["elvish", "species"]], [["arcana", "species"]]].map(m => m.sort()));
	// An answer of one choice is known in the other one, but not in its own.
	const one = marks({[SPECIES]: ["dwarvish"]});
	assert.deepEqual([one(SPECIES, "known").length, one("origin:languages", "known").map(([v]) => v).sort()], [2, ["common", "dwarvish", "elvish"]]);
	// An answer from before stays an answer, and the later one is the one to change.
	const both = marks({[SPECIES]: ["dwarvish"], "origin:languages": ["dwarvish", "elvish"]});
	assert.deepEqual([both(SPECIES, "twice"), both("origin:languages", "twice").sort(), both("origin:languages", "known")], [[], [["dwarvish", "species"], ["elvish", "species"]], [["common", "rules"]]]);
	assert.deepEqual(marks({}, "mimic|tst")(SPECIES, "known"), [], "with nothing new to choose, every option stays open");
});

test("fill: a random language is one that the character does not have", () => {
	const own = {...idx, races: new Map(idx.races).set("babbler|tst", {name: "Babbler", source: "TST", size: ["M"], speed: 30, languageProficiencies: [{elvish: true, anyStandard: 1}], entries: []})};
	const char = {...newCharacter({ruleset: "2024", name: "Polyglot"}), species: {key: "babbler|tst"}, background: {key: "sentinel|tst"}};
	for (let i = 1; i <= 30; i++) {
		const {char: full, result} = fill(char, own, {rand: seededRand(i)});
		assert.equal(result.sheet.proficiencies.languages.length, 5, `Common, Elvish and three more: ${result.sheet.proficiencies.languages}`);
		const again = fill(full, own, {ids: ["origin:languages"], rand: seededRand(i + 100)});
		assert.equal(again.result.sheet.proficiencies.languages.length, 5, "also when only one choice is made again");
	}
});
