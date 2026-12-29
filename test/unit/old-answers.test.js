// A new species, background or class deletes the Answers of the old one, also those that are several steps away from it.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {pick, rootOf} from "../../shared/engine/decisions.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {newCharacter} from "../../shared/character.js";

const pool = (name, type) => [{name, featureType: [type], progression: {"*": 1}}];
const skill = {skillProficiencies: [{choose: {from: ["arcana", "history"], count: 1}}]};

let idx;
before(async () => {
	const data = JSON.parse((await fixtureIndex()).res.json);
	const top = (name, type) => (data.class.find(c => c.name === name).optionalfeatureProgression = pool("Top", type));
	top("Fighter", "F1");
	top("Wizard", "W1");
	const entry = (prop, name, fields) => data[prop].push({name, source: "TST", entries: [], ...fields});
	entry("feat", "Opener", {category: "O", optionalfeatureProgression: pool("Sub", "S1")});
	entry("optionalfeature", "Step", {featureType: ["S1"], ...skill, optionalfeatureProgression: pool("Deep", "S2")});
	entry("optionalfeature", "Deeper", {featureType: ["S2"], ...skill});
	entry("optionalfeature", "Giver", {featureType: ["F1"], featProgression: [{name: "Gift", category: ["O"], progression: {"*": 1}}]});
	entry("optionalfeature", "Study", {featureType: ["W1"], ...skill});
	entry("background", "Opened", {edition: "one", ability: [{str: 2}], feats: [{"opener|tst": true}]});
	entry("race", "Openling", {edition: "one", size: ["M"], speed: 30, feats: [{"opener|tst": true}]});
	idx = createIndex(data);
});

/** The Answers behind a feat "Opener" that the origin with this id gave: its Pool, the Pool in its option, and their skills. */
const behind = id => ({
	pools: {[`opt:feat|${id}:sub`]: ["step|tst"], "opt:optf|step|tst:deep": ["deeper|tst"]},
	choices: {"optf:step-tst:skill:0": ["arcana"], "optf:deeper-tst:skill:0": ["history"]},
});
const hero = (parts, answers) => ({
	...newCharacter({ruleset: "2024", name: "A"}), species: {key: "testling|tst"}, background: {key: "sentinel|tst"}, levels: [{class: "fighter|tst", hp: null}], ...parts, ...answers,
});
const values = (char, ids) => {
	const res = evaluate(char, idx);
	return ids.map(id => [...res.pools, ...res.choices].find(d => d.id === id)?.value);
};
const GONE = [{}, {}];

for (const [which, parts, id, next] of [
	["background", {background: {key: "opened|tst"}}, "bg-feat-0", "sentinel|tst"],
	["species", {species: {key: "openling|tst"}}, "species-feat-0", "testling|tst"],
]) {
	test(`a new ${which} deletes the Answers of an option in the Pool of its feat`, () => {
		const answers = behind(id);
		const char = hero(parts, answers);
		assert.deepEqual(values(char, [...Object.keys(answers.pools), ...Object.keys(answers.choices)]), [["step|tst"], ["deeper|tst"], ["arcana"], ["history"]], "all of them count");
		const after = pick(char, idx, which, next).char;
		assert.deepEqual([after.pools, after.choices], GONE);
		const back = pick(after, idx, which, char[which].key).result;
		assert.deepEqual(back.pools.filter(p => /:sub$/.test(p.id)).map(p => [p.value, p.missing]), [[[], true]], "nothing comes back");
	});
}

test("a new class deletes the Answers behind its option, and the Answers of another class stay", () => {
	const mine = behind("optf-giver-tst-fp-gift-0");
	const other = {pools: {"opt:wizard|tst:top": ["study|tst"]}, choices: {"optf:study-tst:skill:0": ["arcana"]}};
	const char = hero({levels: ["fighter|tst", "wizard|tst"].map(c => ({class: c, hp: null}))}, {
		pools: {"opt:fighter|tst:top": ["giver|tst"], ...mine.pools, ...other.pools},
		choices: {"optf:giver-tst:fp:gift:0": "opener|tst", ...mine.choices, ...other.choices},
	});
	assert.deepEqual(values(char, Object.keys(mine.choices)), [["arcana"], ["history"]], "all of them count");
	const cleric = [...idx.classes.keys()].find(k => !/^(fighter|wizard)\|/.test(k));
	const after = pick(char, idx, "class", cleric).char;
	assert.deepEqual([after.pools, after.choices], [other.pools, other.choices]);
});

test("a new background keeps the Answers behind the species and the class", () => {
	const char = hero({species: {key: "openling|tst"}}, behind("species-feat-0"));
	const after = pick(char, idx, "background", "opened|tst").char;
	assert.deepEqual([after.pools, after.choices], [char.pools, char.choices]);
});

test("the first origin of a Decision, and an origin that contains itself", () => {
	const background = {type: "background", name: "B"};
	assert.equal(rootOf({origin: {type: "optionalfeature", from: {type: "feat", from: background}}}), background);
	assert.equal(rootOf({origin: background}), background);
	assert.equal(rootOf({}), undefined);
	const loop = {type: "feat"};
	loop.from = {type: "optionalfeature", from: loop};
	assert.ok(["feat", "optionalfeature"].includes(rootOf({origin: loop}).type));
});
