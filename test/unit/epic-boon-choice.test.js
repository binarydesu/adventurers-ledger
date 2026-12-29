// The Epic Boon feature of the 2024 rules and the feats that it offers.
import test from "node:test";
import assert from "node:assert/strict";
import {evaluate} from "../../shared/engine/evaluate.js";
import {randomCharacter} from "../../shared/engine/random-character.js";
import {newCharacter} from "../../shared/character.js";
import {fixtureIndex, seededRand} from "../helpers/helpers.mjs";

const {idx} = await fixtureIndex();

const BOON = "L19:fp:epic-boon:0";
const boonEntry = {name: "Epic Boon", category: ["EB"], progression: {19: 1}};

/** The test index with an epic boon and a changed Fighter. The shared index stays as it is. */
function withFighter (more = {}) {
	const own = {...idx, classes: new Map(idx.classes), feats: new Map(idx.feats)};
	const fighter = idx.classes.get("fighter|tst");
	own.classes.set("fighter|tst", {...fighter, featProgression: [...fighter.featProgression, boonEntry], ...more});
	own.feats.set("test boon|tst", {name: "Test Boon", source: "TST", category: "EB", ability: [{str: 1, max: 30}], entries: []});
	return own;
}

const own = withFighter();
const hero = (classes, more = {}) => ({...newCharacter({ruleset: "2024", name: "B"}), levels: classes.map(c => ({class: `${c}|tst`, hp: null})), ...more});
const fighter = (n, more) => hero(Array(n).fill("fighter"), more);
const decision = (char, id, index = own) => evaluate(char, index).choices.find(c => c.id === id);
const offers = c => c.options.map(o => o.value);

test("the Epic Boon feature offers epic boons, general feats, origin feats and the fighting styles of the class", () => {
	const c = decision(fighter(19), BOON);
	for (const key of ["test boon|tst", "ability score improvement|tst", "tough|tst", "archery|tst"]) assert.ok(offers(c).includes(key), key);
	assert.equal(c.params.categories, "Epic Boon, General, Origin, Fighting Style");
});

test("the Epic Boon feature offers no fighting style to a class without one", () => {
	const plain = withFighter({featProgression: [boonEntry]});
	const c = decision(fighter(19), BOON, plain);
	assert.ok(offers(c).includes("tough|tst"));
	assert.ok(!offers(c).includes("archery|tst"));
});

test("an Ability Score Improvement offers epic boons from character level 19", () => {
	// The Wizard has this feature at class level 4, so the character level is 4 more than the levels of the Fighter.
	const at = n => decision(hero([...Array(n - 4).fill("fighter"), ...Array(4).fill("wizard")]), `L${n}:asi`);
	for (const n of [19, 20]) {
		assert.ok(offers(at(n)).includes("test boon|tst"), `level ${n}`);
		assert.ok(offers(at(n)).includes("tough|tst"), `level ${n}`);
		assert.equal(at(n).params.categories, "Epic Boon, General, Origin, Fighting Style");
	}
	assert.ok(!offers(at(18)).includes("test boon|tst"));
	assert.equal(at(18).params.categories, "General, Origin, Fighting Style");
});

test("other feats by level keep their categories, and so does the Epic Boon entry in the 2014 rules", () => {
	const more = withFighter({featProgression: [boonEntry, {name: "Late Style", category: ["FS"], progression: {19: 1}}, {name: "Second Boon", category: ["EB"], progression: {20: 1}}]});
	assert.deepEqual(offers(decision(fighter(20), "L19:fp:late-style:0", more)), ["archery|tst", "defense|tst"]);
	assert.deepEqual(offers(decision(fighter(20), "L20:fp:second-boon:0", more)), ["test boon|tst"]);
	more.feats.set("old boon|ts1", {name: "Old Boon", source: "TS1", category: "EB", entries: []});
	assert.deepEqual(offers(decision({...fighter(19), ruleset: "2014"}, BOON, more)).filter(k => !/boon/.test(k)), []);
});

test("a stored epic boon stays, and another feat counts as an answer", () => {
	for (const key of ["test boon|tst", "tough|tst"]) {
		const r = evaluate(fighter(19, {choices: {[BOON]: key}}), own);
		const c = r.choices.find(x => x.id === BOON);
		assert.deepEqual([c.value, c.missing], [key, false]);
		assert.ok(r.features.some(f => f.feat && `${f.name}|${f.source}`.toLowerCase() === key));
	}
});

test("a wrong category in the data does not stop the evaluation", () => {
	for (const category of [null, "EB", 7, {EB: 1}]) {
		const c = decision(fighter(19), BOON, withFighter({featProgression: [{...boonEntry, category}]}));
		assert.ok(offers(c).includes("tough|tst"), String(category));
	}
});

test("a random character takes an epic boon at level 19, and another feat only when there is no epic boon", () => {
	const none = withFighter();
	none.feats.delete("test boon|tst");
	for (let seed = 1; seed <= 25; ++seed) {
		const make = index => randomCharacter(index, {ruleset: "2024", level: 19, classKey: "fighter|tst", rand: seededRand(seed)}).choices[BOON];
		assert.equal(make(own), "test boon|tst", `seed ${seed}`);
		assert.ok(none.feats.has(make(none)), `seed ${seed}`);
	}
});
