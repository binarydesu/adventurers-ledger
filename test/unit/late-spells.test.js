// Spells that only the text of a feature gives, in the wordings of a few books. All texts are invented, and so are the spells.
import {test} from "node:test";
import assert from "node:assert/strict";
import {runKeeper as run} from "../helpers/keeper.mjs";

const both = (name, run) => ["2014", "2024"].forEach(ruleset => test(`${name} (${ruleset})`, () => run(ruleset)));
/** [name, level, the class that has it on its list, more fields] */
const SPELLS = [["Moss Light", 0, "keeper"], ["Oak Song", 1, "keeper"], ["Root Grip", 2, "keeper", {subschools: ["hum"]}], ["Seed Rain", 2, "keeper"], ["Far Cry", 2, "other"]];
/** Like `runKeeper`, with the spells of this file. */
function runKeeper ({change = () => {}, ...about}) {
	return run({...about, change: data => {
		const [first] = data.spell;
		data.spell.push(...SPELLS.map(([name, level, cls, more]) => ({...first, name, level, source: "HB", _classes: [`${cls}|hb`], ...more})));
		change(data);
	}});
}
const BACK = "You can cast this spell once without expending a spell slot, and you must finish a Long Rest before you can do so again.";
const surge = filter => ({name: "Surge", entries: [`Choose one {@filter keeper spell|spells|${filter}} as your surge spell. ${BACK}`]});
const pickOf = result => result.choices.find(({kind, origin}) => kind === "spell" && origin.feature === "Surge");
const labelsOf = result => pickOf(result)?.options.map(({label}) => label);
const given = result => result.sheet.spellcasting.other.map(({name, uses}) => [name, uses?.per ?? null, uses?.count ?? null]);

both("a pick from a filter in the text", ruleset => {
	const features = [surge("level=2|class=Keeper")];
	const open = runKeeper({ruleset, features});
	assert.deepEqual(labelsOf(open), ["Root Grip", "Seed Rain"]);
	const [name, per, count] = given(runKeeper({ruleset, features, char: {choices: {[pickOf(open).id]: ["seed rain|hb"]}}})).at(-1);
	assert.deepEqual([name, ["long", "daily"].includes(per), count], ["Seed Rain", true, 1]);
});

both("a filter names a class with its book, or a subschool", ruleset => {
	const labels = filter => labelsOf(runKeeper({ruleset, features: [surge(filter)]}));
	assert.deepEqual(labels("level=2|class=keeper (hb'24)"), ["Root Grip", "Seed Rain"]);
	assert.deepEqual(labels("level=2|subschool=hum"), ["Root Grip"]);
});

both("no second pick when a field of the class has it already", ruleset => {
	const cls = {spellcastingAbility: "cha", casterProgression: "pact", spellsKnownProgression: [2, 2, 2, 2, 2, 2]};
	const surges = countBySpellLevel => runKeeper({ruleset, features: [surge("level=2|class=Keeper")], cls: {...cls, spellsKnownProgressionFixedByLevel: {3: countBySpellLevel}}});
	assert.equal(pickOf(surges({2: 1})), undefined);
	assert.ok(pickOf(surges({3: 1})), "another level");
});

both("a list of own spells", ruleset => {
	const text = "Your cantrip is {@spell Moss Light|HB}, and your spells are {@spell Oak Song|HB} and {@spell Root Grip|HB}.";
	assert.deepEqual(given(runKeeper({ruleset, features: [{name: "Glow", entries: [text]}]})), [["Moss Light", null, null], ["Oak Song", "long", 1], ["Root Grip", "long", 1]]);
});

both("a spell without a tag", ruleset => {
	const text = "You know the oak song spell, which counts as a wizard spell for you.";
	assert.deepEqual(given(runKeeper({ruleset, features: [{name: "Glow", entries: [text]}]})).map(([name]) => name), ["Oak Song"]);
});

/** A character with these feats: {name: fields}. */
function withFeats (ruleset, feats, {char = {}, ...more} = {}) {
	const ofRules = ruleset === "2024" ? {edition: "one", category: "G"} : {};
	const change = data => data.feat.push(...Object.entries(feats).map(([name, fields]) => ({name, source: "HB", ...ofRules, ...fields})));
	return runKeeper({ruleset, change, ...more, char: {pools: {"extra:feats": Object.keys(feats).map(name => `${name.toLowerCase()}|hb`)}, ...char}});
}

both("the uses follow the ability that the feat increases", ruleset => {
	const entries = ["You can hum a number of times equal to the modifier of the ability score increased by this feat, and you regain all expended uses when you finish a long rest."];
	const char = {abilities: {method: "manual", base: {str: 10, dex: 10, con: 10, int: 10, wis: 17, cha: 10}}};
	const {sheet} = withFeats(ruleset, {Hummer: {entries, ability: [{wis: 1}]}}, {char});
	assert.deepEqual(sheet.resources.map(({name, max}) => [name, max]), [["Hummer", 4]]);
});

test("a feat prepares the spells of a dragonmark up to the level of its slot", () => {
	const feats = {
		"Mark of Moss": {category: "D", entries: ["You have a mark."], additionalSpells: [{expanded: {s1: ["oak song|hb"], s2: ["root grip|hb"]}}]},
		"Strong Mark": {entries: ["You always have the spells on your Spells of the Mark list (if any) prepared."]},
	};
	const prepared = level => withFeats("2024", feats, {level}).sheet.spellcasting.other.filter(({kind}) => kind === "prepared").map(({name}) => name);
	assert.deepEqual([prepared(2), prepared(3)], [["Oak Song"], ["Oak Song", "Root Grip"]]);
});
