// Spell choices of "additionalSpells": a fixed list of names offers exactly these spells, never the whole data.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter, validateCharacter} from "../../shared/character.js";
import {t} from "../../client/src/i18n/index.js";
import {collectorsFor} from "../helpers/collectors.mjs";

let idx;
before(async () => {
	({idx} = await fixtureIndex());
});

const CHOICE = "gift:spells:known:_:0";

function run (spec, {choices = {}, ruleset = "2024"} = {}) {
	const {spells, decisions} = collectorsFor(validateCharacter({...newCharacter({ruleset, name: "List"}), choices}), idx);
	spells.add([{known: {_: [spec]}}], "gift", {type: "feat", name: "Gift"});
	return {choice: decisions.choices.find(c => c.id === CHOICE), grants: spells.list.map(g => [g.key, g.kind])};
}

test("a fixed list offers its spells only, with or without a source, a cantrip mark and any case", () => {
	const {choice, grants} = run({choose: {from: ["quick word", "Kind Word|TST#c", "mend wounds|tst#c", "no such spell", "quick word|tst"], count: 2}});
	assert.deepEqual(choice.options.map(o => [o.label, o.value]), [["Kind Word", "kind word|tst"], ["Mend Wounds", "mend wounds|tst"], ["Quick Word", "quick word|tst"]]);
	assert.deepEqual([choice.count, choice.missing, grants], [2, true, []]);
});

test("a stored spell from outside the list counts no longer, and the decision is open again", () => {
	const spec = {choose: {from: ["kind word", "quick word"], count: 1}};
	const wrong = run(spec, {choices: {[CHOICE]: ["grow test|tst"]}});
	assert.deepEqual([wrong.grants, wrong.choice.missing], [[], true]);
	const right = run(spec, {choices: {[CHOICE]: ["quick word|tst"]}});
	assert.deepEqual([right.grants, right.choice.missing], [[["quick word|tst", "known"]], false]);
});

test("a name without a source means the core book of the ruleset first", () => {
	for (const source of ["XPHB", "PHB"]) idx.spells.set(`twin test|${source.toLowerCase()}`, {name: "Twin Test", source, level: 0, entries: ["Test."]});
	const keys = ruleset => run({choose: {from: ["twin test"], count: 1}}, {ruleset}).choice.options.map(o => o.value);
	assert.deepEqual([keys("2024"), keys("2014")], [["twin test|xphb"], ["twin test|phb"]]);
});

test("a choice in a form that the app does not know offers nothing, instead of every spell", () => {
	for (const spec of [{choose: {}}, {choose: {from: "kind word"}}, {choose: 3}, {choose: ["kind word"]}]) {
		const {choice, grants} = run(spec);
		assert.deepEqual([choice, grants], [undefined, []], JSON.stringify(spec));
	}
	// A filter as text still works, and an empty one means every spell.
	assert.ok(run({choose: "level=0"}).choice.options.length > 0);
});

test("a filter can leave out a source", () => {
	idx.spells.set("other spark|oth", {name: "Other Spark", source: "OTH", level: 0, school: "V", entries: ["Test."]});
	const sources = filter => [...new Set(run({choose: filter}).choice.options.map(o => o.value.split("|")[1]))].sort();
	assert.ok(sources("level=0").includes("oth"));
	assert.ok(!sources("level=0|source=!OTH").includes("oth"));
	assert.deepEqual(sources("level=0|source=OTH"), ["oth"]);
});

test("spells that a class feature gives as known count against the spells known", () => {
	const wizard = idx.classes.get("wizard|tst");
	const limit = additionalSpells => {
		const cls = {...wizard, preparedSpells: undefined, preparedSpellsProgression: undefined, spellsKnownProgressionFixed: undefined, spellsKnownProgression: [6, 6], ...(additionalSpells ? {additionalSpells} : {})};
		const own = {...idx, classes: new Map(idx.classes).set("wizard|tst", cls)};
		const char = {...newCharacter({ruleset: "2024", name: "Secret"}), levels: [{class: "wizard|tst", hp: null}]};
		return evaluate(validateCharacter(char), own).pools.filter(p => p.kind === "spell").map(p => p.limit);
	};
	assert.deepEqual([limit(), limit([{known: {1: [{choose: "level=1"}, "bolt|tst"]}}])], [[3, 6], [3, 4]]);
});

test("the options of a choice between groups of spells name the spells when the data gives no name", () => {
	idx.spells.set("leaf test|tst", {name: "Leaf Test", source: "TST", level: 1, entries: ["Test."], _classes: ["druid|ts1"]}); // else the druid list has no spell
	const labels = blocks => {
		const {spells, decisions} = collectorsFor(validateCharacter(newCharacter({ruleset: "2024", name: "Alt"})), idx);
		spells.add(blocks, "gift", {type: "race", name: "Gift"});
		const choice = decisions.choices.find(c => c.id === "gift:spells:alt");
		assert.deepEqual(choice.options.map(o => o.value), blocks.map((_, i) => i));
		return choice.options.map(o => o.label);
	};
	const known = (...spells) => ({ability: {choose: ["int", "wis"]}, known: {1: spells}});
	assert.deepEqual(labels([known("kind word|tst#c"), {name: "Frost Legacy", ...known("bolt|tst")}, {innate: {3: {daily: {1: ["mend wounds|tst"]}}}, prepared: {5: ["no such spell"]}}]), ["Kind Word", "Frost Legacy", "No Such Spell, Mend Wounds"]);
	assert.deepEqual(labels([known({choose: "level=0|class=Wizard"}), known({choose: "level=1|class=cleric;druid", count: 2}), {expanded: {s1: [{all: "level=2"}]}}, known({choose: {from: ["bolt|tst", "kind word|tst"]}})]), ["one Wizard cantrip", "2 level 1 Cleric or Druid spells", "all level 2 spells", "one of Bolt, Kind Word"]);
	assert.deepEqual(labels([known("a", "b", "c", "d", "e"), known("a", "b", "c", "d", "e", "f"), known("a"), known("a"), {}]), ["A, B, C, D, E", "A, B, C, D and 2 more", "A (3)", "A (4)", "Option 5"]);
});

test("the player learns which ability and which level a spell of a block needs", () => {
	const block = {ability: {choose: ["int", "wis"]}, known: {1: ["kind word|tst"], 3: ["bolt|tst"]}, innate: {1: {daily: {"1e": ["quick word|tst"], pb: ["mend wounds|tst"]}}}};
	const {spells, decisions, notes} = collectorsFor({choices: {"gift:spells:ability": ["wis"]}}, idx);
	spells.add([block], "gift", {type: "feat", name: "Gift"}, {level: 2});
	assert.deepEqual(spells.list.map(g => [g.name, g.kind, g.ability, g.useList]), [
		["Kind Word", "known", "wis", null], ["Quick Word", "innate", "wis", null], ["Mend Wounds", "innate", "wis", "gift:1:daily:pb"],
	]);
	assert.deepEqual(decisions.choices[0].spells, ["Kind Word", "Quick Word", "Mend Wounds"]);
	spells.setUses({pb: 3, mod: {}});
	assert.deepEqual(spells.list.map(g => g.uses?.count), [undefined, 1, 3]);
	assert.deepEqual(notes.list, []);
});

test("a spell that the data does not have is one note for each origin, with all its uses", () => {
	const {spells, notes} = collectorsFor({}, idx);
	const block = {known: {_: ["lost word|tst"]}, innate: {_: {daily: {1: ["lost word|tst"]}}}, expanded: {_: ["other word|tst"]}};
	spells.add([block], "gift", {type: "feat", name: "Gift"});
	assert.deepEqual(notes.list.map(n => [n.key, n.params.spell, n.params.from]), [["warn.unknownSpell", "Lost Word", "Gift"]]);
	assert.deepEqual(spells.addMissing([]).map(row => row.usage), [[{id: "known"}, {id: "longRest", count: 1}]]);
});

test("a choice of spells names what the player picks and what gives it", () => {
	const name = spec => {
		const {labelKey, params} = run(spec).choice;
		return t(labelKey, params);
	};
	assert.equal(name({choose: {from: ["spark", "light"], count: 1}}), "Cantrip from Gift");
	assert.equal(name({choose: {from: ["spark", "light"], count: 2}}), "2 cantrips from Gift");
	assert.equal(name({choose: "level=1|class=Wizard"}), "Level 1 spell from Gift");
	assert.equal(name({choose: "level=0;1|class=Wizard", count: 3}), "3 spells from Gift");
});

test("of several spell lists, one without a fitting spell is not offered, in both rules", () => {
	const list = (name, filter) => ({name, known: {_: [{choose: filter}]}});
	const blocks = [list("Nobody", "level=0|class=Nobody"), list("Wizard", "level=0|class=Wizard"), {name: "Fixed", known: {_: ["spark|tst"]}}];
	for (const ruleset of ["2014", "2024"]) {
		idx.spells.set("old spark|ts1", {name: "Old Spark", source: "TS1", level: 0, entries: ["Test."], _classes: ["wizard|tst"]});
		const {spells, decisions} = collectorsFor(validateCharacter(newCharacter({ruleset, name: "List"})), idx);
		spells.add(blocks, "gift", {type: "feat", name: "Gift"});
		// The values stay the places in the data, so stored answers keep their meaning.
		assert.deepEqual(decisions.choices.find(c => c.id === "gift:spells:alt").options.map(o => [o.value, o.label]), [[1, "Wizard"], [2, "Fixed"]], ruleset);
	}
});
