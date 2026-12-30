// What changes a roll: effects that the player switches on and off, conditions, critical hits, resistances and death
// saves.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {adjustRoll} from "../../shared/engine/roll-mods.js";
import {applyDeathSave, hitWhileDown, resistedDamage} from "../../shared/engine/damage.js";
import {restChanges, restState} from "../../shared/engine/rest.js";
import {criticalDice, parseDice} from "../../shared/dice.js";
import {parseHpText} from "../../client/src/lib/hp-input.js";
import {exportFoundryActor} from "../../shared/foundry/export.js";
import {importFoundryActor} from "../../shared/foundry/import.js";
import {newCharacter, newState, pruneState, validateCharacter} from "../../shared/character.js";

let idx;
before(async () => {
	({idx} = await fixtureIndex());
});

const BLESSED = {id: "bless", name: "Blessed", until: "long", changes: [{target: "attack", dice: "1d4"}, {target: "save", dice: "1d4"}, {target: "ac", value: 2}]};
const hero = (extra = {}, state = {}) => ({
	...newCharacter({ruleset: "2024", name: "Effy"}), levels: [1, 2, 3].map(() => ({class: "fighter|tst", hp: null})),
	abilities: {method: "manual", base: {str: 16, dex: 14, con: 12, int: 10, wis: 10, cha: 8}}, ...extra, state: {...newState(), ...state},
});
const sheetOf = (extra, state) => evaluate(hero(extra, state), idx).sheet;
const roll = (sheet, tags, extra = {}, opts) => adjustRoll({expression: "1d20+5", tags, ...extra}, sheet.rollMods, opts);

test("an effect changes numbers and rolls only while it is on", () => {
	const off = sheetOf({effects: [BLESSED]});
	const on = sheetOf({effects: [BLESSED]}, {activeEffects: ["bless"]});
	assert.equal(on.ac.value, off.ac.value + 2);
	assert.equal(off.ac.value, sheetOf().ac.value);
	assert.deepEqual(roll(off, ["attack"]), {expression: "1d20+5", mode: "normal", reasons: []});
	assert.deepEqual(roll(on, ["attack"]), {expression: "1d20+5+1d4", mode: "normal", reasons: [{name: "Blessed"}]});
	assert.equal(roll(on, ["save", "save.con"]).expression, "1d20+5+1d4");
	for (const tags of [["check", "skill.athletics"], ["damage"], ["spellAttack"], ["initiative", "check"]]) assert.equal(roll(on, tags).expression, "1d20+5", tags[0]);
});

test("an effect on checks counts for skills, plain ability checks and initiative", () => {
	const effect = {id: "e", name: "Helped", until: null, changes: [{target: "check", value: 2}, {target: "skill.stealth", mode: "advantage"}]};
	const [off, on] = [sheetOf({effects: [effect]}), sheetOf({effects: [effect]}, {activeEffects: ["e"]})];
	assert.equal(on.skills.athletics.total, off.skills.athletics.total + 2);
	assert.equal(on.initiative, off.initiative + 2);
	assert.equal(roll(on, ["check", "ability"]).expression, "1d20+5+2");
	assert.equal(roll(on, ["check", "skill.athletics"]).expression, "1d20+5", "the sheet has the number already");
	assert.equal(roll(on, ["check", "skill.stealth"]).mode, "advantage");
});

test("old custom modifiers work as before, and effects are checked and kept", () => {
	const mods = [{id: "m", target: "ac", value: 1, note: null}];
	assert.equal(sheetOf({customModifiers: mods}).ac.value, sheetOf().ac.value + 1);
	assert.equal(validateCharacter(hero()).effects, undefined, "a character without effects has no such field");
	const kept = validateCharacter(hero({effects: [BLESSED]}, {activeEffects: ["bless", "gone"]}));
	assert.deepEqual([kept.effects, kept.state.activeEffects], [[BLESSED], ["bless"]]);
	assert.deepEqual(pruneState(kept.state, {...kept, effects: []}).activeEffects, []);
	for (const changes of [[], [{target: "ac", dice: "1d4"}], [{target: "damage", mode: "advantage"}], [{target: "nope", value: 1}], [{target: "save", dice: "1d4+1d4"}], [{target: "save", value: 1000}]]) {
		assert.throws(() => validateCharacter(hero({effects: [{...BLESSED, changes}]})), undefined, JSON.stringify(changes));
	}
	assert.throws(() => validateCharacter(hero({effects: [BLESSED, BLESSED]})), /duplicate/);
	const actor = JSON.parse(JSON.stringify(exportFoundryActor(kept, evaluate(kept, idx), idx)));
	assert.deepEqual(importFoundryActor(actor, idx).char.effects, [BLESSED]);
});

test("a long rest gives the hit points of the maximum without the effects that end", () => {
	const full = evaluate(hero({}), idx).sheet.hp.max;
	for (const [target, value] of [["hp", 10], ["hp", -5], ["ability.con", 4], ["ability.con", -4]]) {
		const effects = [{id: "e1", name: "Change", until: "long", changes: [{target, value}]}];
		const char = hero({effects}, {activeEffects: ["e1"], hp: {current: 1, temp: 0}});
		const {sheet} = evaluate(char, idx);
		assert.notEqual(sheet.hp.max, full);
		assert.equal(restState(char, sheet, "long", {idx}).hp.current, full, `${target} ${value}`);
		// An effect without an end stays, and so does its maximum.
		const lasting = {...char, effects: [{...effects[0], until: null}]};
		assert.equal(restState(lasting, evaluate(lasting, idx).sheet, "long", {idx}).hp.current, sheet.hp.max);
		// The same at a short rest: the current hit points are never above the maximum.
		const short = {...char, effects: [{...effects[0], until: "short"}], state: {...char.state, hp: {current: sheet.hp.max, temp: 0}}};
		assert.equal(restState(short, evaluate(short, idx).sheet, "short", {idx}).hp.current, Math.min(full, sheet.hp.max));
	}
});

test("a rest counts the sources that the party allows", () => {
	const char = hero({ruleset: "2024", choices: {"L4:asi": "tough|tst"}, levels: Array(4).fill({class: "fighter|tst", hp: 10})}, {hp: {current: 1, temp: 0}});
	const without = {mode: "blacklist", list: ["TST"]};
	const all = {mode: "all", list: []};
	const max = (c, sourcePolicy) => evaluate(c, idx, {sourcePolicy}).sheet.hp.max;
	assert.notEqual(max(char, all), max(char, without));
	for (const [own, sourcePolicy] of [[all, without], [without, all]]) {
		const c = {...char, sourcePolicy: own};
		const {sheet} = evaluate(c, idx, {sourcePolicy});
		assert.equal(restState(c, sheet, "long", {idx, sourcePolicy}).hp.current, sheet.hp.max);
	}
});

test("an effect ends at the rest that the player chose", () => {
	const effects = [BLESSED, {...BLESSED, id: "short", name: "Quick", until: "short"}, {...BLESSED, id: "ever", name: "Ever", until: null}];
	const char = hero({effects}, {activeEffects: ["bless", "short", "ever"]});
	const {sheet} = evaluate(char, idx);
	assert.deepEqual(restState(char, sheet, "short").activeEffects, ["bless", "ever"]);
	const after = restState(char, sheet, "long");
	assert.deepEqual(after.activeEffects, ["ever"]);
	assert.deepEqual(restChanges(char.state, after, sheet).filter(c => c.kind === "effect").map(c => c.name), ["Blessed", "Quick"]);
});

test("conditions set the roll mode, name the reason and stop the speed", () => {
	const poisoned = sheetOf({}, {conditions: ["poisoned|tst"]});
	for (const tags of [["attack"], ["spellAttack"], ["check", "skill.stealth"], ["initiative", "check"]]) assert.deepEqual(roll(poisoned, tags), {expression: "1d20+5", mode: "disadvantage", reasons: [{name: "Poisoned", mode: "disadvantage"}]});
	assert.equal(roll(poisoned, ["save", "save.con"]).mode, "normal");
	assert.equal(roll(poisoned, ["attack"], {mode: "advantage"}).mode, "normal", "advantage and disadvantage cancel out");
	assert.deepEqual(roll(poisoned, ["attack"], {}, {ignoreConditions: true}), {expression: "1d20+5", mode: "normal", reasons: []});

	const held = sheetOf({}, {conditions: ["restrained|xphb"]});
	assert.deepEqual([held.speed.walk, held.speedZero], [0, "Restrained"]);
	assert.equal(roll(held, ["save", "save.dex"]).mode, "disadvantage");
	assert.equal(roll(held, ["save", "save.str"]).mode, "normal");
	const stiff = sheetOf({}, {conditions: ["paralyzed|xphb"]});
	assert.deepEqual(roll(stiff, ["save", "save.dex"]).reasons, [{name: "Paralyzed", fails: true}]);
	const free = sheetOf({}, {conditions: ["deafened|xphb", "constructor|x", "made up|x"]});
	assert.deepEqual([free.rollMods, free.speedZero, free.speed.walk], [[], null, sheetOf().speed.walk], "no row, no change");
	// The years differ: a 2014 stunned character cannot move.
	assert.equal(sheetOf({ruleset: "2014"}, {conditions: ["stunned|phb"]}).speed.walk, 0);
	assert.ok(sheetOf({}, {conditions: ["stunned|xphb"]}).speed.walk > 0);
	assert.equal(roll(sheetOf({ruleset: "2014"}, {exhaustion: 1}), ["check"]).mode, "disadvantage");
	assert.equal(roll(sheetOf({ruleset: "2014"}, {exhaustion: 1}), ["save"]).mode, "normal");
	assert.equal(roll(sheetOf({ruleset: "2014"}, {exhaustion: 3}), ["save"]).mode, "disadvantage");
	assert.equal(roll(sheetOf({}, {exhaustion: 3}), ["check"]).mode, "normal");
});

test("a critical hit rolls all dice twice, and a long roll stays readable for the roller", () => {
	assert.deepEqual(["1d8+3", "2d6-1", "1d4", "5"].map(criticalDice), ["2d8+3", "4d6-1", "2d4", "5"]);
	const extra = {id: "e", name: "Smite", until: null, changes: [{target: "damage", dice: "2d8"}]};
	const sheet = sheetOf({effects: [extra]}, {activeEffects: ["e"]});
	assert.equal(roll(sheet, ["damage"], {expression: "1d8+3", critical: true}).expression, "2d8+3+4d8");
	assert.equal(sheet.criticalFrom, 20);
	const many = {id: "e", name: "Many", until: null, changes: Array.from({length: 12}, () => ({target: "attack", dice: "+10d12"}))};
	const long = roll(sheetOf({effects: [many]}, {activeEffects: ["e"]}), ["attack"]).expression;
	assert.doesNotThrow(() => parseDice(long));
});

test("the off-hand line needs two light weapons and leaves out a positive ability modifier", () => {
	const daggers = (qty, extra = {}) => sheetOf({inventory: [{id: "d", ref: "dagger|tst", qty, equipped: true}], ...extra}).attacks.find(a => a.id === "d").offhand;
	assert.equal(daggers(1), null);
	assert.equal(daggers(2), "1d4");
	const weak = {abilities: {method: "manual", base: {str: 6, dex: 8, con: 10, int: 10, wis: 10, cha: 10}}};
	assert.equal(daggers(2, weak), "1d4-1", "a negative modifier counts");
	const pair = sheetOf({inventory: [{id: "d", ref: "dagger|tst", qty: 1, equipped: true}, {id: "s", ref: "longsword|tst", qty: 1, equipped: true}]});
	assert.deepEqual(pair.attacks.filter(a => a.offhand).length, 0, "a longsword is not light");
	const feats = new Map(idx.optionalfeatures);
	const styled = {...idx, classFeatures: new Map(idx.classFeatures), optionalfeatures: feats};
	const [id, feature] = [...styled.classFeatures].find(([, f]) => f.className === "Fighter" && f.level === 1);
	styled.classFeatures.set(id, {...feature, name: "Two-Weapon Fighting"});
	assert.equal(evaluate(hero({inventory: [{id: "d", ref: "dagger|tst", qty: 2, equipped: true}]}), styled).sheet.attacks[0].offhand, "1d4+3");
});

test("long limbs give 5 feet of reach to each attack, in both versions of the rules", () => {
	const [id, feature] = [...idx.classFeatures].find(([, f]) => f.className === "Fighter" && f.level === 1);
	const longLimbed = {...idx, classFeatures: new Map(idx.classFeatures).set(id, {...feature, name: "Long-Limbed"})};
	const inventory = [{id: "d", ref: "dagger|tst", qty: 1, equipped: true}];
	const reachOf = (index, ruleset) => evaluate(hero({ruleset, inventory}), index).sheet.attacks.map(a => a.reach);
	for (const ruleset of ["2014", "2024"]) {
		assert.deepEqual(reachOf(idx, ruleset), [5, 5], ruleset);
		assert.deepEqual(reachOf(longLimbed, ruleset), [10, 10], ruleset);
	}
});

test("a damage type meets resistances and immunities", () => {
	assert.deepEqual(parseHpText("-10 fire"), {kind: "damage", n: 10, type: "fire"});
	assert.deepEqual(parseHpText("10 bludg"), {kind: "damage", n: 10, type: "bludgeoning"});
	for (const bad of ["-10 xyz", "+5 fire", "-10 p", "=10 fire", "-10 fire cold"]) assert.equal(parseHpText(bad), null, bad);
	const sheet = {resist: ["fire"], immune: ["poison"]};
	assert.deepEqual(resistedDamage(10, "fire", sheet), {damage: 5, reason: "resist"});
	assert.deepEqual(resistedDamage(11, "fire", sheet), {damage: 5, reason: "resist"});
	assert.deepEqual(resistedDamage(10, "poison", sheet), {damage: 0, reason: "immune"});
	assert.deepEqual(resistedDamage(10, undefined, sheet), {damage: 10, reason: null});
	assert.deepEqual(resistedDamage(10, "cold", sheet), {damage: 10, reason: null});
});

test("a death save sets the marks", () => {
	const after = (natural, total = natural, deathSaves = {success: 1, fail: 1}) => {
		const s = {...newState(), hp: {current: 0, temp: 0}, deathSaves};
		const result = applyDeathSave(s, {natural, total});
		return [result, s.deathSaves.success, s.deathSaves.fail, s.hp.current];
	};
	assert.deepEqual(after(10), ["success", 2, 1, 0]);
	assert.deepEqual(after(9), ["failure", 1, 2, 0]);
	assert.deepEqual(after(8, 11), ["success", 2, 1, 0], "a bonus counts");
	assert.deepEqual(after(1, 12), ["failure", 1, 3, 0], "a natural 1 is two failures");
	assert.deepEqual(after(1, 1, {success: 0, fail: 2}), ["failure", 0, 3, 0]);
	assert.deepEqual(after(20), ["up", 0, 0, 1]);
	const s = {...newState(), deathSaves: {success: 2, fail: 2}};
	hitWhileDown(s);
	assert.deepEqual(s.deathSaves, {success: 2, fail: 3});
});
