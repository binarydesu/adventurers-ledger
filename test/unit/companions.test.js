import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {crToPb, stripTags} from "../../shared/util.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {
	parseWildShapeTable, wildShapeInfo, wildShapeFilters, formProblems, startWildShape, endWildShape, damageWildShape, healWildShape,
	damagePool, healPool, tempPool, companionHp, changeCompanionHp, monsterAttacks,
} from "../../shared/engine/companions.js";
import {buildMonsterStat, speedNumbers, speedLine, STAT_LIMITS} from "../../server/data/monster-stat.js";
import {newCharacter, newState, validateCharacter, validateState, ValidationError, LIMITS} from "../../shared/character.js";

let res;
let idx;
before(async () => {
	({res, idx} = await fixtureIndex());
});

const index = name => res.monsterIndex.find(m => m.name === name);
const stat = name => res.monsterStats.find(m => m.name === name);

function druid (level) {
	return {...newCharacter({ruleset: "2014", name: "Dru"}), levels: Array.from({length: level}, () => ({class: "druid|ts1", hp: null}))};
}

// --- Limits from the class data ---------------------------------------------------------------------

test("Wild Shape limits come from the table of the feature and follow the druid level", () => {
	const at = lvl => wildShapeInfo(evaluate(druid(lvl), idx));
	assert.equal(at(1).available, false, "the feature starts at level 2");
	const l2 = at(2);
	assert.equal(l2.available, true);
	assert.equal(l2.classLevel, 2);
	assert.deepEqual([l2.limit.maxCr, l2.limit.noFly, l2.limit.noSwim], [0.125, true, true]);
	assert.deepEqual([at(4).limit.maxCr, at(4).limit.noFly, at(4).limit.noSwim], [0.125, true, true], "the row of level 2 applies until level 5");
	assert.deepEqual([at(5).limit.maxCr, at(5).limit.noFly, at(5).limit.noSwim], [0.5, true, false]);
	assert.deepEqual([at(9).limit.maxCr, at(9).limit.noFly, at(9).limit.noSwim], [2, false, false]);
	assert.deepEqual([at(20).limit.maxCr, at(20).limit.noFly, at(20).limit.noSwim], [2, false, false]);
});

test("a character without the feature has no Wild Shape", () => {
	const fighter = {...newCharacter({ruleset: "2024"}), levels: [{class: "fighter|tst", hp: null}]};
	assert.deepEqual(wildShapeInfo(evaluate(fighter, idx)), {available: false});
});

test("the limits table is found by its column labels, not by position", () => {
	const entries = [{type: "entries", entries: [{type: "table", colLabels: ["Druid Level", "Max CR", "Known Forms", "Fly Speed"], rows: [["2", "1/4", "4", "No"], ["8", "1", "8", "Yes"]]}]}];
	assert.deepEqual(parseWildShapeTable(entries).map(r => [r.level, r.maxCr, r.noFly, r.noSwim]), [[2, 0.25, true, false], [8, 1, false, false]]);
});

test("without a readable table the limits are unknown (free choice)", () => {
	assert.equal(parseWildShapeTable(["Only text, no table."]), null);
	assert.equal(parseWildShapeTable([{type: "table", colLabels: ["Name", "Example"], rows: [["a", "b"]]}]), null);
	assert.equal(parseWildShapeTable([{type: "table", colLabels: ["Level", "Max. CR"], rows: [["x", "y"], ["2nd", "—"]]}]), null, "rows that do not parse are dropped");
	assert.equal(parseWildShapeTable(null), null);
	const info = wildShapeInfo({features: [{name: "Wild Shape", classKey: "druid|ts1", entries: ["Text only."]}], sheet: {classes: [{key: "druid|ts1", level: 5, name: "Druid"}]}});
	assert.equal(info.available, true);
	assert.equal(info.limit, null);
	assert.deepEqual(wildShapeFilters(info), {type: "beast"});
});

test("the filters for the monster list follow the limit", () => {
	const info = wildShapeInfo(evaluate(druid(5), idx));
	assert.deepEqual(wildShapeFilters(info), {type: "beast", maxCr: "1/2", noFly: true});
});

test("form problems name the reasons why a monster does not fit", () => {
	const l2 = wildShapeInfo(evaluate(druid(2), idx));
	const l5 = wildShapeInfo(evaluate(druid(5), idx));
	const l9 = wildShapeInfo(evaluate(druid(9), idx));
	assert.deepEqual(formProblems(index("Mock Rat"), l2), []);
	assert.deepEqual(formProblems(index("Mock Wolf"), l2), ["cr"]);
	assert.deepEqual(formProblems(index("Mock Wolf"), l5), []);
	assert.deepEqual(formProblems(index("Mock Eagle"), l5), ["fly"]);
	assert.deepEqual(formProblems(index("Mock Crocodile"), l2), ["cr", "swim"]);
	assert.deepEqual(formProblems(index("Mock Crocodile"), l5), []);
	assert.deepEqual(formProblems(index("Mock Eagle"), l9), []);
	assert.deepEqual(formProblems(index("Mock Bear"), l5), ["cr"]);
	assert.deepEqual(formProblems(index("Mock Imp"), l9), ["type"]);
	assert.deepEqual(formProblems(index("Mock Imp"), {limit: null}), ["type"], "without limits only the type counts");
});

// --- Hit points -------------------------------------------------------------------------------------

test("damage uses temporary hit points first and stops at 0", () => {
	assert.deepEqual(damagePool({current: 10, temp: 4}, 3, 10), {current: 10, temp: 1});
	assert.deepEqual(damagePool({current: 10, temp: 4}, 9, 10), {current: 5, temp: 0});
	assert.deepEqual(damagePool({current: 3, temp: 0}, 50, 10), {current: 0, temp: 0});
	assert.deepEqual(damagePool({current: null, temp: 0}, 4, 10), {current: 6, temp: 0}, "null current means full");
	assert.deepEqual(damagePool({current: 5, temp: 0}, -7, 10), {current: 5, temp: 0}, "negative damage does nothing");
	assert.deepEqual(healPool({current: 8, temp: 2}, 9, 10), {current: 10, temp: 2});
	assert.deepEqual(tempPool({current: 8, temp: 5}, 3, 10), {current: 8, temp: 5});
	assert.deepEqual(tempPool({current: 8, temp: 5}, 7, 10), {current: 8, temp: 7});
});

function stateWith (cur, temp = 0) {
	const s = newState();
	s.hp = {current: cur, temp};
	return s;
}

test("Wild Shape: the form pool takes damage and the own hit points stay untouched", () => {
	const s0 = startWildShape(stateWith(20), {form: "Mock Wolf|TST", name: "Mock Wolf", hpMax: 11});
	assert.deepEqual(s0.wildShape, {form: "mock wolf|tst", name: "Mock Wolf", hp: 11, hpMax: 11, pool: true});
	const r = damageWildShape(s0, 4, 30);
	assert.equal(r.ended, false);
	assert.equal(r.state.wildShape.hp, 7);
	assert.equal(r.state.hp.current, 20);
	assert.equal(s0.wildShape.hp, 11, "the input state is not changed");
});

test("Wild Shape: at 0 hit points the form ends and the excess damage carries over", () => {
	const s0 = startWildShape(stateWith(20, 3), {form: "mock wolf|tst", name: "Mock Wolf", hpMax: 11});
	const exact = damageWildShape(s0, 11, 30);
	assert.equal(exact.ended, true);
	assert.equal(exact.carried, 0);
	assert.equal(exact.state.wildShape, null);
	assert.deepEqual(exact.state.hp, {current: 20, temp: 3});
	const over = damageWildShape(s0, 18, 30);
	assert.equal(over.carried, 7);
	assert.deepEqual(over.state.hp, {current: 16, temp: 0}, "7 excess: 3 temporary, then 4 hit points");
	const dead = damageWildShape(s0, 200, 30);
	assert.equal(dead.state.hp.current, 0);
});

test("Wild Shape: healing is capped, a form without pool leaves damage to the own hit points, revert needs no damage", () => {
	let s = startWildShape(stateWith(20), {form: "mock wolf|tst", name: "Mock Wolf", hpMax: 11});
	s = damageWildShape(s, 5, 30).state;
	assert.equal(healWildShape(s, 2).wildShape.hp, 8);
	assert.equal(healWildShape(s, 99).wildShape.hp, 11);
	const nopool = startWildShape(stateWith(20), {form: "mock wolf|tst", name: "Mock Wolf", hpMax: 11, pool: false});
	const r = damageWildShape(nopool, 6, 30);
	assert.equal(r.state.hp.current, 14);
	assert.equal(r.state.wildShape.hp, 11, "the form stays");
	assert.equal(healWildShape(nopool, 3).wildShape.hp, 11);
	const back = endWildShape(s);
	assert.equal(back.wildShape, null);
	assert.equal(back.hp.current, 20, "own hit points are as before the form");
	assert.equal(damageWildShape(endWildShape(s), 5, 30).state.hp.current, 15);
});

test("Wild Shape: a form needs a name and a hit point value that the document accepts", () => {
	const s = startWildShape(stateWith(20), {form: "MOCK WOLF|TST", name: "x".repeat(500), hpMax: 1e9});
	assert.equal(s.wildShape.name.length, LIMITS.name);
	assert.equal(s.wildShape.hpMax, 9999);
	assert.doesNotThrow(() => validateState(s));
});

test("companion hit points: missing entries mean full, changes are saved by companion id", () => {
	const comp = {id: "c1", monster: "mock raven|tst", name: "Poe", role: "familiar", hpMax: 6, notes: null};
	let st = newState();
	assert.deepEqual(companionHp(st, comp), {current: 6, temp: 0, max: 6});
	st = changeCompanionHp(st, comp, "temp", 3);
	st = changeCompanionHp(st, comp, "damage", 5);
	assert.deepEqual(companionHp(st, comp), {current: 4, temp: 0, max: 6});
	st = changeCompanionHp(st, comp, "heal", 10);
	assert.equal(companionHp(st, comp).current, 6);
	// The typed fields set a value directly: setting the current hit points keeps the temporary ones.
	st = changeCompanionHp(st, comp, "temp", 4);
	st = changeCompanionHp(st, comp, "set", 2);
	assert.deepEqual(companionHp(st, comp), {current: 2, temp: 4, max: 6});
	st = changeCompanionHp(st, comp, "set", 99);
	assert.equal(companionHp(st, comp).current, 6, "not above the maximum");
	st = changeCompanionHp(st, comp, "setTemp", 1);
	assert.equal(companionHp(st, comp).temp, 1, "the temporary field can also lower the value");
	st = changeCompanionHp(st, comp, "setTemp", 0);
	assert.equal(companionHp(st, comp).temp, 0);
	assert.deepEqual(newState().companionHp, {}, "the change did not touch the original");
});

// --- Monster data -----------------------------------------------------------------------------------

test("the monster index has the speed and the abilities of every monster", () => {
	assert.deepEqual(index("Mock Eagle").speed, {walk: 10, fly: 60});
	assert.deepEqual(index("Mock Imp").speed, {walk: 20, fly: 40});
	assert.deepEqual(index("Mock Bear").speed, {walk: 40, climb: 30});
	assert.deepEqual(index("Mock Wolf").abil, [12, 15, 12, 3, 12, 6]);
	assert.deepEqual(index("Test Goblin").speed, {}, "a monster without speed data has no movement");
	assert.equal(index("Mock Wolf").type, "beast");
	assert.equal(index("Mock Imp").type, "fiend");
});

test("speed numbers read numbers, objects with conditions and hover", () => {
	assert.deepEqual(speedNumbers({walk: 30, fly: {number: 60, condition: "(hover)"}, canHover: true}), {walk: 30, fly: 60, swim: 0, climb: 0, burrow: 0, hover: true});
	assert.equal(speedNumbers(25).walk, 25);
	assert.deepEqual(speedNumbers("fast"), {walk: 0, fly: 0, swim: 0, climb: 0, burrow: 0, hover: false});
	assert.equal(speedNumbers({walk: -5, swim: "x", fly: 1e9}).fly, 999);
	assert.equal(speedLine(speedNumbers({walk: 30, fly: {number: 60}, canHover: true, swim: 20})), "30 ft., fly 60 ft. (hover), swim 20 ft.");
});

test("the stat block has the values that a card needs", () => {
	const w = stat("Mock Wolf");
	assert.equal(w.k, "mock wolf|tst");
	assert.deepEqual([w.ac, w.acText, w.hp, w.cr, w.crNum, w.size, w.type], [13, "13 (natural armor)", 11, "1/4", 0.25, "Medium", "beast"]);
	assert.equal(w.speedText, "40 ft.");
	assert.deepEqual(w.skills, [["perception", "+3"]]);
	assert.equal(w.senses, "darkvision 30 ft.");
	assert.equal(w.traits[0].name, "Sharp Nose");
	assert.equal(w.actions.length, 2);
	const imp = stat("Mock Imp");
	assert.equal(imp.type, "fiend (devil)");
	assert.equal(imp.speedText, "20 ft., fly 40 ft. (hover)");
	assert.equal(imp.resist, "cold; fire from nonmagical attacks");
	assert.equal(imp.immune, "poison");
	assert.ok(imp.traits.some(t => t.name === "Innate Spellcasting" && JSON.stringify(t.entries).includes("At will:") && JSON.stringify(t.entries).includes("1/day each")), "spellcasting becomes a trait");
});

test("attacks are read from the action text: to hit, damage dice and damage type", () => {
	const atk = monsterAttacks(stat("Mock Bear"));
	assert.deepEqual(atk.map(a => [a.name, a.toHit, a.damage]), [
		["Claws", 6, [{expr: "2d6+4", type: "slashing"}]],
		["Bite", 6, [{expr: "1d8+4", type: "piercing"}]],
	]);
	assert.equal(atk[0].kind, "mw");
	assert.equal(atk[0].reach, "5");
	assert.match(atk[0].text, /^Melee Weapon|^mw|to hit, reach 5 ft/);
	const sting = monsterAttacks(stat("Mock Imp"))[0];
	assert.deepEqual(sting.damage, [{expr: "1d4+3", type: "piercing"}, {expr: "3d6", type: "poison"}]);
	assert.equal(monsterAttacks(stat("Mock Wolf")).length, 1, "Multiattack is not an attack roll");
	assert.deepEqual(monsterAttacks(null), []);
});

test("the attack and saving throw tags of stat blocks read as words", () => {
	for (const [tags, words] of [
		["{@atkr m} 1, reach 5 ft. {@h}1 damage.", "Melee Attack Roll: 1, reach 5 ft. Hit: 1 damage."],
		["{@atkr r}", "Ranged Attack Roll:"],
		["{@atkr m,r}", "Melee or Ranged Attack Roll:"],
		["{@atk mw}", "Melee Weapon Attack:"],
		["{@atk mw,rw}", "Melee or Ranged Weapon Attack:"],
		["{@atk rs}", "Ranged Spell Attack:"],
		["{@actSave dex} {@actSaveFail} Prone. {@actSaveSuccess} Half.", "Dexterity Saving Throw: Failure: Prone. Success: Half."],
		["{@actSaveFail 2} {@actSaveSuccessOrFail} {@actSaveFailBy 5}", "Second Failure: Failure or Success: Failure by 5 or More:"],
		["{@actTrigger} A hit. {@actResponse} A dodge.", "Trigger: A hit. Response: A dodge."],
		["{@hom}1 damage.", "Hit or Miss: 1 damage."],
		["a{@unknownTag}b", "ab"],
		["Go to {@area 12|1a3|x}, then to {@area 4|1b2}. {@area 7|1c5|u} is empty.", "Go to 12, then to area 4. Area 7 is empty."],
	]) assert.equal(stripTags(tags), words, tags);
});

test("a second damage after \"or\" is an alternative with its condition, not an addition", () => {
	const stat = {actions: [
		{name: "Rake", entries: ["{@atkr m} {@hit 4}, reach 5 ft. {@h}4 ({@damage 1d4 + 2}) Slashing damage, or 9 ({@damage 3d4 + 2}) Slashing damage if the critter ran at the target first."]},
		{name: "Dart", entries: ["{@atkr m,r} {@hit 4}, reach 5 ft. or range 30/120 ft. {@h}5 ({@damage 1d6 + 2}) Piercing damage plus 2 ({@damage 1d4}) Thunder damage. It comes back."]},
		{name: "Sting", entries: ["{@atk mw} {@hit 3} to hit, reach 10 ft., one target. {@h}3 ({@damage 1d4 + 1}) piercing damage. The target must pass a check or take 7 ({@damage 2d6}) poison damage."]},
	]};
	const [rake, dart, sting] = monsterAttacks(stat);
	assert.deepEqual(rake.damage, [{expr: "1d4+2", type: "slashing"}, {expr: "3d4+2", type: "slashing", or: true, when: "if the critter ran at the target first"}]);
	assert.deepEqual(rake.ranges, ["5"]);
	assert.deepEqual(dart.damage, [{expr: "1d6+2", type: "piercing"}, {expr: "1d4", type: "thunder"}]);
	assert.deepEqual(dart.ranges, ["5", "30/120"]);
	assert.equal(sting.damage.some(d => d.or), false, "\"or take\" is no other damage of the hit");
	assert.deepEqual(sting.ranges, ["10"]);
});

test("an attack with a damage expression that is not dice is skipped, not rolled", () => {
	const hostile = {actions: [{name: "Odd", entries: ["{@atk mw} {@hit 3} to hit. {@h}1 ({@damage alert('x')}) fire damage."]}]};
	assert.deepEqual(monsterAttacks(hostile)[0].damage, []);
});

test("hostile monster data gives a bounded stat block and never throws", () => {
	assert.equal(buildMonsterStat(null, "x"), null);
	assert.equal(buildMonsterStat({name: 5, source: "X"}, "x"), null);
	const big = "A".repeat(100000);
	const m = {
		name: "Evil", source: "X", size: ["M", 5], type: {type: {choose: ["beast", "fey"]}, tags: [{tag: "shape"}, 3]}, ac: [{ac: 1e9}, "x", {special: "odd"}], hp: {average: -5, formula: big},
		speed: {walk: "x", fly: {number: 1e12}}, str: "20", dex: 1e9, cr: {cr: "1/2"}, save: {dex: 5, "__proto__": "+1", str: "+2"}, skill: "no",
		senses: [1, "darkvision 60 ft."], resist: [{resist: [{resist: [{resist: [{resist: ["deep"]}]}]}]}],
		trait: Array.from({length: 200}, (_, i) => ({name: `T${i}`, entries: [big, {type: "script", entries: ["alert(1)"]}, {type: "entries", entries: [{type: "entries", entries: Array.from({length: 50}, () => big)}]}]})),
		action: "not a list", legendary: [{name: 5}],
		spellcasting: [{will: [1, 2], daily: {"1": "x"}, spells: {"1": {spells: ["{@spell a}"], slots: 3}}}, null],
	};
	const s = buildMonsterStat(m, "evil|x");
	assert.ok(s);
	assert.equal(s.type, "beast or fey (shape)");
	assert.deepEqual([s.ac, s.hp, s.speed.walk, s.speed.fly, s.abil[0], s.abil[1]], [99, 0, 0, 999, 10, 99]);
	assert.deepEqual(s.saves, [["str", "+2"]]);
	assert.equal(s.traits.length, STAT_LIMITS.sections);
	assert.equal(s.actions.length, 0);
	assert.ok(JSON.stringify(s).length < STAT_LIMITS.entryChars * 3, `stat block is bounded (${JSON.stringify(s).length})`);
	assert.ok(!JSON.stringify(s).includes("alert(1)"), "unknown entry types are dropped");
});

// --- Character document -----------------------------------------------------------------------------

test("the document keeps valid companions and drops unknown fields", () => {
	const c = newCharacter({name: "A"});
	c.companions = [{id: "k1", monster: "Mock Raven|TST", name: "Poe", role: "familiar", hpMax: 1, notes: "Loves shiny things", extra: "x"}, {id: "k2", monster: "mock wolf|tst", role: "bogus", hpMax: 11}];
	const out = validateCharacter(c);
	assert.deepEqual(out.companions[0], {id: "k1", monster: "mock raven|tst", name: "Poe", role: "familiar", hpMax: 1, notes: "Loves shiny things"});
	assert.deepEqual(out.companions[1], {id: "k2", monster: "mock wolf|tst", name: "", role: "other", hpMax: 11, notes: null});
	assert.deepEqual(validateCharacter({name: "old"}).companions, [], "documents from before this feature load fine");
});

test("companion limits: count, notes, name, ids and hit points", () => {
	const comp = (over = {}) => ({id: "a", monster: "m|x", name: "n", role: "other", hpMax: 5, notes: null, ...over});
	const make = companions => ({...newCharacter({name: "A"}), companions});
	assert.throws(() => validateCharacter(make(Array.from({length: LIMITS.companions + 1}, (_, i) => comp({id: `c${i}`})))), ValidationError);
	assert.doesNotThrow(() => validateCharacter(make(Array.from({length: LIMITS.companions}, (_, i) => comp({id: `c${i}`})))));
	assert.throws(() => validateCharacter(make([comp({notes: "x".repeat(LIMITS.companionNotes + 1)})])), ValidationError);
	assert.throws(() => validateCharacter(make([comp({name: "x".repeat(LIMITS.name + 1)})])), ValidationError);
	assert.throws(() => validateCharacter(make([comp({hpMax: 1e6})])), ValidationError);
	assert.throws(() => validateCharacter(make([comp({hpMax: 1.5})])), ValidationError);
	assert.throws(() => validateCharacter(make([comp({monster: null})])), ValidationError);
	assert.throws(() => validateCharacter(make([comp({monster: "x".repeat(300)})])), ValidationError);
	assert.throws(() => validateCharacter(make([comp({id: "constructor"})])), ValidationError, "an id must not shadow Object.prototype");
	assert.throws(() => validateCharacter(make([comp({id: "a b"})])), ValidationError);
	assert.throws(() => validateCharacter(make([comp(), comp()])), ValidationError, "duplicate ids");
	assert.throws(() => validateCharacter(make("nope")), ValidationError);
	assert.throws(() => validateCharacter(make([5])), ValidationError);
});

test("play state: companion hit points and the Wild Shape form are validated", () => {
	const st = validateState({companionHp: {c1: {current: 3, temp: 2}, "bad id": {current: 1}, constructor: {current: 1}, c2: "x"}, wildShape: {form: "Mock Wolf|TST", name: "Wolf", hp: 50, hpMax: 11, pool: true}});
	assert.deepEqual(st.companionHp, {c1: {current: 3, temp: 2}});
	assert.deepEqual(st.wildShape, {form: "mock wolf|tst", name: "Wolf", hp: 11, hpMax: 11, pool: true}, "hit points never exceed the maximum");
	assert.equal(validateState({}).wildShape, null);
	assert.deepEqual(validateState({}).companionHp, {});
	assert.throws(() => validateState({companionHp: {c1: {current: -1}}}), ValidationError);
	assert.throws(() => validateState({wildShape: {form: null, name: "x", hp: 1, hpMax: 1}}), ValidationError);
	assert.throws(() => validateState({wildShape: {form: "a|b", name: "x", hp: 1, hpMax: 99999}}), ValidationError);
	assert.throws(() => validateState({wildShape: "wolf"}), ValidationError);
	const many = Object.fromEntries(Array.from({length: LIMITS.companions + 1}, (_, i) => [`c${i}`, {current: 1}]));
	assert.throws(() => validateState({companionHp: many}), ValidationError);
});

test("the proficiency bonus of a monster follows its challenge rating", () => {
	assert.deepEqual(["0", "1/2", "4", "5", "8", "9", "16", "17", "30"].map(crToPb), [2, 2, 2, 3, 3, 4, 5, 6, 9]);
});
