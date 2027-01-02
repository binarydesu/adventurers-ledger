// Weapon Mastery: the kinds of two classes add up, and the share of a melee-only class stays melee.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex, seededRand} from "../helpers/helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {fill, fitsCaps} from "../../shared/engine/decisions.js";
import {meleeOnlyMastery} from "../../shared/engine/items.js";
import {masteriesIn} from "../../shared/engine/weapon-mastery.js";
import {classFeatureId, parseClassFeatureRef} from "../../shared/engine/data-index.js";
import {newCharacter} from "../../shared/character.js";

const MELEE_TEXT = "mastery of two kinds of {@filter Simple|items|type=simple weapon;melee weapon=sand} or {@filter Martial Melee weapons|items|type=martial weapon;melee weapon=sand}";

let idx;
before(async () => {
	({idx} = await fixtureIndex());
	// This file runs in its own process, so the changes of the index stay here. The Wizard gets two masteries,
	// and two more ranged weapons give a cap something to cut.
	idx.classes.get("wizard|tst").itemMasteriesProgression = {1: 2};
	for (const name of ["Test Sling", "Test Blowgun"]) {
		idx.baseitems.set(`${name.toLowerCase()}|tst`, {...idx.baseitems.get("longbow|tst"), name, property: [], weaponCategory: "simple"});
	}
});

/** Give the Wizard of this file a "Weapon Mastery" feature with the given text. */
function wizardMastery (text) {
	const uid = "Weapon Mastery|Wizard|TST|1";
	const wizard = idx.classes.get("wizard|tst");
	if (!wizard.classFeatures.includes(uid)) wizard.classFeatures = [...wizard.classFeatures, uid];
	idx.classFeatures.set(classFeatureId(parseClassFeatureRef(uid)), {name: "Weapon Mastery", source: "TST", className: "Wizard", classSource: "TST", level: 1, entries: [text]});
}

const hero = (classes, mastery) => ({
	...newCharacter({ruleset: "2024"}),
	abilities: {method: "manual", base: {str: 15, dex: 14, con: 12, int: 14, wis: 10, cha: 10}},
	levels: classes.map(c => ({class: c, hp: null})),
	pools: mastery ? {mastery} : {},
});
const poolOf = char => evaluate(char, idx).pools.find(p => p.id === "mastery");
const RANGED = ["longbow|tst", "test sling|tst", "test blowgun|tst"];

test("only a text whose weapon filters all ask for melee weapons makes a class melee only", () => {
	assert.equal(meleeOnlyMastery({entries: [MELEE_TEXT]}), true);
	assert.equal(meleeOnlyMastery({entries: ["two kinds of {@filter Simple|items|type=simple weapon} or {@filter Martial|items|type=martial weapon}"]}), false);
	assert.equal(meleeOnlyMastery({entries: ["{@filter Simple|items|type=simple weapon;melee weapon=sand} or {@filter any|items|type=martial weapon}"]}), false);
	assert.equal(meleeOnlyMastery({entries: ["weapons with which you have proficiency, such as {@item Longsword|XPHB}"]}), false);
	assert.equal(meleeOnlyMastery(null), false);
});

test("the kinds of two classes add up, and each class counts with its own level", () => {
	wizardMastery("any two kinds of weapons");
	assert.equal(poolOf(hero(["fighter|tst", "fighter|tst", "fighter|tst"])).limit, 3);
	assert.equal(poolOf(hero(["fighter|tst", "fighter|tst", "fighter|tst", "wizard|tst"])).limit, 5);
	assert.equal(poolOf(hero(["fighter|tst", "fighter|tst", "fighter|tst", "fighter|tst", "wizard|tst"])).limit, 6, "the Fighter has 4 from level 4");
	assert.equal(poolOf(hero(["wizard|tst"])).limit, 2);
	assert.deepEqual(poolOf(hero(["wizard|tst", "fighter|tst"])).caps, []);
});

test("a melee-only class alone offers no ranged weapon; a stored one stays and is reported", () => {
	wizardMastery(MELEE_TEXT);
	const pool = poolOf(hero(["wizard|tst"]));
	assert.deepEqual(pool.options.filter(o => RANGED.includes(o.value)), []);
	assert.ok(pool.options.length > 0);
	assert.deepEqual(pool.caps, []);
	// The Wizard is proficient with simple weapons only, so the stored ranged weapon is a simple one.
	const old = evaluate(hero(["wizard|tst"], ["test sling|tst"]), idx);
	assert.deepEqual(old.pools.find(p => p.id === "mastery").value, ["test sling|tst"], "nothing is dropped without a word");
	assert.ok(old.warnings.some(w => w.key === "warn.masteryRanged"), JSON.stringify(old.warnings));
});

test("with a second class, as many ranged weapons are possible as the other classes give", () => {
	wizardMastery(MELEE_TEXT);
	idx.classes.get("fighter|tst").itemMasteriesProgression = {1: 1};
	const char = hero(["wizard|tst", "fighter|tst"]);
	const pool = poolOf(char);
	assert.equal(pool.limit, 3);
	assert.equal(pool.caps.length, 1);
	assert.equal(pool.caps[0].limit, 1);
	assert.deepEqual([...pool.caps[0].values].sort(), [...RANGED].sort());
	assert.equal(fitsCaps([], "longbow|tst", pool.caps), true);
	assert.equal(fitsCaps(["longbow|tst"], "test sling|tst", pool.caps), false);
	assert.equal(fitsCaps(["longbow|tst"], "dagger|tst", pool.caps), true);
	for (let seed = 1; seed <= 30; seed++) {
		const out = fill(char, idx, {ids: ["mastery"], rand: seededRand(seed)});
		const picked = out.char.pools.mastery;
		assert.ok(picked.filter(v => RANGED.includes(v)).length <= 1, `seed ${seed}: ${picked}`);
		assert.equal(picked.length, Math.min(3, pool.options.length - 2), `seed ${seed}: ${picked}`);
		assert.ok(!out.result.warnings.some(w => w.key === "warn.masteryRanged"));
	}
	const over = evaluate(hero(["wizard|tst", "fighter|tst"], ["longbow|tst", "test sling|tst"]), idx);
	assert.ok(over.warnings.some(w => w.key === "warn.masteryRanged"));
	idx.classes.get("fighter|tst").itemMasteriesProgression = {1: 3, 4: 4};
});

test("a class without the field of the data has the number from its table or from its text, and only with the 2024 rules", () => {
	const wizard = idx.classes.get("wizard|tst");
	const {itemMasteriesProgression, classTableGroups} = wizard;
	delete wizard.itemMasteriesProgression;
	const levels = n => Array.from({length: n}, () => "wizard|tst");
	const text = kinds => `Your training allows you to use the mastery properties of two kinds of ${kinds}weapons of your choice, such as Oak and Ash.`;
	wizardMastery(text(""));
	assert.equal(poolOf(hero(levels(1))).limit, 2);
	assert.equal(poolOf({...hero(levels(1)), ruleset: "2014"}), undefined);
	wizard.classTableGroups = [...classTableGroups || [], {colLabels: ["Weapon Mastery"], rows: [["2"], ["2"], ["3"]]}];
	assert.deepEqual([1, 3].map(n => poolOf(hero(levels(n))).limit), [2, 3]);
	wizardMastery(text("Simple or Martial Melee "));
	assert.equal(poolOf(hero(levels(1))).meleeOnly, true);
	wizardMastery(text("Simple or Martial Ranged "));
	assert.ok(poolOf(hero(levels(1))).options.every(({value}) => RANGED.includes(value)));
	Object.assign(wizard, {itemMasteriesProgression, classTableGroups});
});

test("the text of another feature gives kinds of weapons too", () => {
	assert.deepEqual(masteriesIn(["Your power allows you to use the mastery property of one kind of weapon of your choice, such as Oak."]), {count: 1, meleeOnly: false, rangedOnly: false});
	assert.equal(masteriesIn(["You can't use the Oak mastery property with these attacks."]), null);
});
