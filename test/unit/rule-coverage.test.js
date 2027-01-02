// The count of the rules that the app applies (scripts/rule-coverage.mjs). All texts are invented.
import {test} from "node:test";
import assert from "node:assert/strict";
import {bookSets, measureCoverage, tableOf, lostValues} from "../helpers/rule-coverage.mjs";
import {keeperCase} from "../helpers/keeper.mjs";

const RULESETS = ["2014", "2024"];
const FEATURES = [
	{name: "Applied", entries: ["Your speed increases by 10 feet."]},
	{name: "Half", entries: ["You gain a +2 bonus to initiative. The oak hums, which gives a bonus to your AC."]},
	{name: "Words", entries: ["The oak hums, which gives a bonus to your AC."]},
	{name: "Story", entries: ["You remember the names of all birds."]},
];

/** The data with one homebrew file "hb.json", and that file. `meta` are more fields of its source. */
function homebrewCase ({edition = "2024", meta = {}, ...more} = {}) {
	const change = data => {
		data.sources.push({id: "HB", name: "Invented", edition, homebrew: {brewId: "b0"}});
		more.change?.(data);
	};
	const {idx} = keeperCase({features: FEATURES, ...more, change});
	return {bundle: idx.bundle, homebrew: [{id: "b0", name: "hb.json", data: {_meta: {sources: [{json: "HB", ...meta}]}}}]};
}
const homebrewOf = ({bundle, homebrew}, opts) => measureCoverage(bundle, bookSets(bundle, homebrew)[1], opts);
const stateOf = (found, name) => found.find(one => one.name === name)?.state;

test("the count tells what the app applies, a part of it, and what is only text", () => {
	for (const edition of RULESETS) {
		const found = homebrewOf(homebrewCase({edition}));
		assert.deepEqual(FEATURES.map(({name}) => stateOf(found, name)), ["full", "part", "text", "none"]);
		assert.deepEqual([...new Set(found.map(one => one.ruleset))], [edition]);
	}
});

test("partner content and homebrew count apart, and they do not change the official numbers", () => {
	const plain = keeperCase({}).idx.bundle;
	const without = {...plain, class: plain.class.filter(({source}) => source !== "HB"), subclass: plain.subclass.filter(({source}) => source !== "HB"), race: plain.race.filter(({source}) => source !== "HB")};
	const {bundle, homebrew} = homebrewCase({meta: {partnered: true}});
	const sets = bookSets(bundle, homebrew);
	assert.deepEqual(sets.map(({origin}) => origin), ["official", "partner"]);
	assert.deepEqual(bookSets(bundle, homebrewCase().homebrew)[1].origin, "homebrew");
	assert.deepEqual(measureCoverage(bundle, sets[0]), measureCoverage(without, sets[0]));
});

test("the same data gives the same result, and the parts of the work give all of it", () => {
	const given = homebrewCase({sub: ["You have resistance to fire damage."]});
	const all = homebrewOf(given);
	const ids = list => list.map(({id}) => id).sort();
	assert.deepEqual(homebrewOf(given), all);
	assert.deepEqual(ids([0, 1, 2].flatMap(part => homebrewOf(given, {part, parts: 3}))), ids(all));
	assert.equal(new Set(ids(all)).size, all.length);
});

test("a decision of a feature gets an answer, so its value counts", () => {
	const pick = {name: "Pick", entries: ["You gain proficiency in one of the following skills of your choice: Arcana or History."]};
	for (const edition of RULESETS) assert.equal(stateOf(homebrewOf(homebrewCase({edition, features: [pick]})), "Pick"), "full");
});

test("a counter and an action of a feature count", () => {
	const song = {name: "Song", entries: ["As a bonus action, you sing. You can do so twice, and you regain all expended uses when you finish a long rest."]};
	for (const edition of RULESETS) {
		const found = homebrewOf(homebrewCase({edition, features: [song]})).find(({name}) => name === "Song");
		assert.deepEqual([found.promised, found.state], [["bonusAction", "uses"], "full"]);
	}
});

test("an error in one entry does not stop the count", () => {
	const broken = homebrewCase({change: data => data.feat.push({name: "Broken", source: "HB", get entries () { throw new Error("no text"); }})});
	const found = homebrewOf(broken);
	assert.equal(stateOf(found, "Applied"), "full");
	assert.ok(found.some(({state, name}) => state === "unknown" && name.includes("no text")));
});

const entry = (state, promised, missing, more = {}) => ({id: `${state} ${promised}`, ruleset: "2014", origin: "official", kind: "feat", state, promised, missing, behindDecision: [], lasting: [], ...more});

test("the table has a row for each rules version and origin, with the share of features and of values", () => {
	const rows = tableOf([
		entry("full", ["ac"], [], {lasting: ["ac"]}), entry("part", ["ac", "save"], ["save"], {lasting: ["ac", "save"]}), entry("text", ["damage"], ["damage"]), entry("none", [], []),
		entry("decision", ["hp"], [], {behindDecision: ["hp"], lasting: ["hp"]}), entry("full", ["ac"], [], {origin: "homebrew"}),
	]);
	assert.deepEqual(rows.map(({ruleset, origin}) => [ruleset, origin]), [["2014", "official"], ["2014", "homebrew"]]);
	const [{features, full, part, text, decision, none, unknown, fullShare, valueShare, lastingShare}] = rows;
	assert.deepEqual({features, full, part, text, decision, none, unknown}, {features: 5, full: 1, part: 1, text: 1, decision: 1, none: 1, unknown: 0});
	assert.deepEqual([fullShare, valueShare, lastingShare].map(share => share.toFixed(1)), ["33.3", "50.0", "66.7"]);
});

test("the comparison names each value that the app does not apply any more", () => {
	const before = [entry("full", ["ac", "hp"], [], {id: "a"}), entry("text", ["hp"], ["hp"], {id: "b"}), entry("full", ["ac"], [], {id: "gone"})];
	const after = [entry("part", ["ac", "hp"], ["hp"], {id: "a"}), entry("full", ["hp"], [], {id: "b"})];
	assert.deepEqual(lostValues(before, after), [{id: "a", kinds: ["hp"]}, {id: "gone", kinds: ["ac"]}]);
	assert.deepEqual(lostValues(after, before), [{id: "b", kinds: ["hp"]}]);
	assert.deepEqual(lostValues(before, before), []);
});

test("a value also counts as lost when only a decision could still give it, or when it leaves the decision for the text", () => {
	const [sheet, decision, text] = [entry("full", ["ac"], []), entry("decision", ["ac"], [], {behindDecision: ["ac"]}), entry("text", ["ac"], ["ac"])].map(one => [{...one, id: "a"}]);
	assert.deepEqual([[sheet, decision], [decision, text], [sheet, text]].map(([a, b]) => lostValues(a, b).length), [1, 1, 1]);
	assert.deepEqual([[decision, sheet], [text, decision], [text, sheet]].map(([a, b]) => lostValues(a, b).length), [0, 0, 0]);
});

test("a value behind a Decision counts when an option gives it, also after one more Decision", () => {
	const options = (...entries) => ["You gain one of the following benefits of your choice.", ...entries.map(([name, text]) => ({type: "entries", name, entries: [text]}))];
	const features = [
		{name: "Skilled", entries: options(["Guest", "You eat for free."], ["Walker", "You gain proficiency in your choice of one of the following skills: Athletics or History."])},
		{name: "Lost", entries: options(["Guest", "You eat for free."], ["Hum", "The oak hums, which gives a bonus to your AC."])},
	];
	for (const edition of RULESETS) {
		const found = homebrewOf(homebrewCase({edition, features}));
		assert.deepEqual(features.map(({name}) => stateOf(found, name)), ["full", "text"]);
	}
});

test("hit points, damage and ability scores at a moment count, in the notes, in a row or in the scores", () => {
	const features = [
		{name: "Sap", entries: ["When you fell a tree, you gain 5 temporary hit points."]},
		{name: "Bark", entries: ["As an action, you regain 2d6 hit points."]},
		{name: "Thorn", entries: ["When you fall, each creature near you takes 2d6 piercing damage."]},
		{name: "Crown", entries: ["Your Strength score increases by 4, to a maximum of 24."]},
	];
	for (const edition of RULESETS) {
		const found = homebrewOf(homebrewCase({edition, features}));
		const lineOf = name => found.find(one => one.name === name);
		assert.deepEqual(["Sap", "Bark", "Thorn", "Crown"].map(name => [lineOf(name).promised.at(-1), lineOf(name).state]), [
			["tempHp", "full"], ["healing", "full"], ["harm", "full"], ["score", "full"],
		]);
	}
});

test("the saving throw of another creature and a roll that you can repeat count", () => {
	const features = [
		{name: "Creak", entries: ["When you fell a tree, each creature near it must succeed on a DC 13 Dexterity saving throw or fall."]},
		{name: "Groan", entries: ["When you fell a tree, each creature near it must succeed on a Dexterity saving throw with a DC that the DM picks."]},
		{name: "Second Look", entries: ["When you roll a 1 on an attack roll, you can reroll the die."]},
	];
	for (const edition of RULESETS) {
		const found = homebrewOf(homebrewCase({edition, features}));
		assert.deepEqual(features.map(({name}) => {
			const {promised, state} = found.find(one => one.name === name);
			return [promised.join(), state];
		}), [["saveDc", "full"], ["saveDc", "text"], ["reroll", "full"]]);
	}
});
