// A sidekick: what a level gives, the values that it changes, ten steps as one, and the way back.
import {test} from "node:test";
import assert from "node:assert/strict";
import {createIndex} from "../../shared/engine/data-index.js";
import {emptyNpc, npcStat, parseNpc} from "../../shared/npc/npc.js";
import {averageLevel, changedValues, isTooStrong, levelBehind, levelPlan, sidekickClass, sidekickClasses, takeBack, takeSteps} from "../../shared/npc/sidekick.js";
import {ValidationError} from "../../shared/character.js";
import {textsWithNumbers} from "../../shared/npc/npc-numbers.js";
import {sidekickData, sidekickKey} from "../fixtures/sidekick-fixtures.mjs";

const data = sidekickData("TSK");
const idx = createIndex({...data, class: [...data.class, {name: "Fighter", source: "TST", classFeatures: []}]});
const key = sidekickKey("TSK");
const cls = idx.classes.get(key);
const attack = (more = {}) => ({kind: "mw", toHit: 4, reach: 5, damage: [{dice: "1d6 + 2", type: "piercing"}], extra: [], ...more});
const base = (more = {}) => parseNpc({
	...emptyNpc("2014"), name: "Tib", cr: "1/4", str: 10, dex: 14, con: 12, hp: {formula: "2d8"}, own: [], ac: [12, {ac: 14, from: ["shield"]}],
	action: [{name: "Knife", attack: attack()}, {name: "Net", entries: ["{@atk rw} {@hit 4} to hit. {@h}The target makes a {@dc 12} Strength saving throw."]}], ...more,
});
const PICKS = {
	1: {"0-0": ["dex"], "0-1": ["stealth", "perception"], "1-2": ["Bright"]}, 3: {"0-0": ["stealth"]}, 4: {"0-0": ["dex", "dex"]}, 5: {hp: 8}, 6: {"0-0": ["con", "str"]},
	8: {"0-0": ["Illusion"]}, 9: {"0-0": ["dex", "dex"]}, 10: {"0-0": ["wis"]},
};
const steps = (npc, to, answers = {}) => takeSteps(npc, {idx, cls, to, answers: {levels: PICKS, ...answers}, parties: [{id: "p1"}]});
/** An attack keeps the note about its score, which changes no value. */
const plain = npc => ({...npc, action: npc.action.map(({attack: a, ...x}) => (a ? {...x, attack: {...a, ability: undefined}} : x))});

test("the classes come from the data, and a data without one has none", () => {
	assert.deepEqual(sidekickClasses(idx), [{key, name: "Lantern Bearer", source: "TSK"}]);
	assert.deepEqual([sidekickClasses(createIndex({})), sidekickClasses(null), sidekickClass(idx, "fighter|tst"), sidekickClass(idx, "x|y")], [[], [], null, null]);
	assert.equal(sidekickClass(idx, key), cls);
});

test("a level says what it gives and what the DM chooses", () => {
	const plan = levelPlan(idx, cls, 1);
	assert.deepEqual(plan.notes, ["The creature must like {@b lamps}."]);
	assert.deepEqual(plan.features.map(f => [f.name, f.entries.length]), [["Lamp Lessons", 2], ["Way of Light", 2]]);
	assert.deepEqual(plan.decisions.map(({kind, count, from}) => [kind, count, from]), [["saves", 1, ["str", "dex", "wis"]], ["skills", 2, ["animal handling", "nature", "perception", "stealth"]], ["option", 1, ["Bright", "Dim"]]]);
	assert.deepEqual(levelPlan(idx, cls, 2).decisions, [], "a sentence about a later level does not count");
	assert.deepEqual([3, 4, 6, 10].map(n => levelPlan(idx, cls, n).decisions.map(d => [d.kind, d.count])), [[["expertise", 1]], [["scores", 2]], [["scores", 2]], [["saves", 1]]]);
	assert.equal(levelPlan(idx, cls, 8).decisions[0].from.length, 8);
	assert.deepEqual(levelPlan(idx, cls, 5), {level: 5, notes: [], features: [], decisions: [], cast: null});
});

test("a level changes the hit points, the proficiency bonus, the choices and the attacks with fields", () => {
	const npc = base();
	assert.equal(npc.hp.average, 11);
	const one = steps(npc, 1);
	assert.equal(one.missing, 0);
	assert.deepEqual([one.npc.hp, one.npc.pb, one.npc.save, one.npc.skill, one.npc.passive], [{average: 17, formula: "3d8 + 3"}, 2, {dex: "+4"}, {stealth: "+4", perception: "+2"}, 12]);
	assert.equal(one.npc.action[0].attack.toHit, 6, "the bonus of the option");
	const five = steps(npc, 5).npc;
	// 11 at the start, four averages of 5 + 1, and a roll of 8 + 1.
	assert.deepEqual([five.hp, five.pb, five.dex], [{average: 44, formula: "7d8 + 7"}, 3, 16]);
	assert.deepEqual([five.skill, five.save], [{stealth: "+9", perception: "+3"}, {dex: "+6"}]);
	assert.deepEqual([five.action[0].attack.toHit, five.action[0].attack.damage[0].dice], [8, "1d6 + 3"]);
	assert.deepEqual(five.action[1], npc.action[1], "an attack in free text does not change");
	const seven = steps(npc, 7).npc;
	assert.deepEqual(seven.ac, [13, {ac: 15, from: ["shield"]}]);
	assert.deepEqual(npc, base(), "the old NPC stays as it is");
});

test("a new Constitution counts for all hit dice, and a level gives at least 1 hit point", () => {
	const strong = takeSteps(base(), {idx, cls, to: 4, answers: {levels: {4: {"0-0": ["con", "con"]}}}}).npc;
	assert.deepEqual(strong.hp, {average: 9 + 2 * 2 + 4 * 7, formula: "6d8 + 12"});
	const weak = takeSteps(base({con: 1}), {idx, cls, to: 2, answers: {levels: {1: {hp: 1}}}}).npc;
	assert.deepEqual(weak.hp, {average: 1 + 1 + 1, formula: "4d8 - 20"});
});

test("a start at level 10 is the same as ten single steps", () => {
	for (const npc of [base(), base({own: ["hp", "hpDice"], hp: {average: 20, formula: "3d12 + 1"}}), base({own: ["hp"], hp: {average: 9}}), base({own: ["save.dex", "pb"], save: {dex: "+9"}, prof: {save: {dex: 1}}, pb: 4})]) {
		let now = npc;
		for (let level = 1; level <= 10; level++) now = steps(now, level).npc;
		assert.deepEqual(now, steps(npc, 10).npc);
		assert.equal(now.sidekick.levels.length, 10);
	}
});

test("the last level goes back, also when the DM has changed the NPC in the meantime", () => {
	for (const npc of [base(), base({own: ["hp", "hpDice"], hp: {average: 20, formula: "3d12 + 1"}}), base({own: ["hp"], hp: {average: 9}}), base({cr: "9"})]) {
		const all = [npc];
		for (let level = 1; level <= 10; level++) all.push(steps(all.at(-1), level).npc);
		for (let level = 10; level > 0; level--) {
			const back = takeBack(all[level]);
			assert.equal(back.missing, 0);
			assert.deepEqual(plain(back.npc), plain(all[level - 1]), `back to ${level - 1}`);
		}
		assert.equal(takeBack(all[1]).npc.sidekick, null);
	}
	const four = steps(base(), 4).npc;
	const changed = parseNpc({...four, str: 13, note: "New", trait: [{name: "Loud", entries: ["It sings."]}]});
	const three = takeBack(changed).npc;
	assert.deepEqual([three.str, three.dex, three.note, three.trait.length], [13, 14, "New", 1]);
});

test("a level back keeps a saving throw that the DM overwrote", () => {
	const {npc: one} = steps(base(), 1);
	const {npc: back} = takeBack({...one, own: ["save.dex"], save: {...one.save, dex: "+9"}});
	assert.deepEqual([back.save.dex, back.own, back.prof.save], ["+9", ["save.dex"], {}]);
	const again = steps(back, 1);
	assert.deepEqual([again.npc.save.dex, again.npc.prof.save], ["+9", {dex: 1}]);
});

test("the choices leave out what the NPC has, and a score stops at 20", () => {
	const full = base({dex: 19, wis: 20, prof: {save: {dex: 1}}, skill: {stealth: "+1", nature: "+1"}});
	const [one, , three, four] = takeSteps(full, {idx, cls, to: 4, answers: {levels: {4: {"0-0": ["dex", "dex"]}}}}).steps;
	assert.deepEqual(one.decisions.map(d => d.from), [["str", "wis"], ["animal handling", "perception"], ["Bright", "Dim"]]);
	assert.deepEqual(three.decisions[0].from, ["nature", "stealth"]);
	assert.deepEqual([four.decisions[0].room.dex, four.decisions[0].from.includes("wis")], [1, false]);
	const {npc, missing} = takeSteps(full, {idx, cls, to: 4, answers: {levels: {4: {"0-0": ["dex", "dex"]}}}});
	assert.deepEqual([npc.dex, missing], [20, 4 + 1 + 1 + 1], "level 1, level 3, the second point, and the score of the attack. No missing answer stops the preview.");
	const done = takeSteps(base({str: 20, dex: 20, con: 20, int: 20, wis: 20, cha: 20}), {idx, cls, to: 4});
	assert.deepEqual(done.steps[3].decisions, [], "nothing is left to raise");
});

test("the app asks for the score of an attack only when it is not clear and the score changes", () => {
	const npc = base({str: 14, action: [{name: "Knife", attack: attack()}, {name: "Odd", attack: attack({toHit: 9})}, {name: "Spit", attack: attack({kind: "rs", toHit: 2, damage: [{dice: "1d8", type: "acid"}]})}]});
	const none = steps(npc, 3);
	assert.deepEqual(none.steps.flatMap(s => s.attacks), []);
	const {steps: list, missing, npc: before} = steps(npc, 4);
	assert.deepEqual(list[3].attacks.map(x => [x.key, x.name, x.from]), [["action.0", "Knife", ["str", "dex"]], ["action.1", "Odd", ["str", "dex"]]]);
	assert.equal(missing, 2);
	assert.deepEqual(before.action.map(x => x.attack.toHit), [6, 11, 4]);
	const {npc: done, missing: left} = steps(npc, 9, {attacks: {"action.0": "dex", "action.1": "none"}});
	assert.equal(left, 0);
	assert.deepEqual(done.action.map(x => [x.attack.toHit, x.attack.damage[0].dice, x.attack.ability]), [[10, "1d6 + 4", "dex"], [13, "1d6 + 2", "none"], [6, "1d8", undefined]]);
});

test("a score that was clear at the start stays clear when another one catches up", () => {
	const npc = base({str: 11, dex: 12, action: [{name: "Knife", attack: attack({toHit: 3, damage: [{dice: "1d6 + 1", type: ""}]})}]});
	const picks = {4: {"0-0": ["str", "dex"]}, 6: {"0-0": ["str", "dex"]}, 9: {"0-0": ["str", "str"]}};
	const {npc: nine, steps: list} = takeSteps(npc, {idx, cls, to: 9, answers: {levels: picks}});
	assert.deepEqual(list.flatMap(x => x.attacks), []);
	assert.deepEqual([nine.str, nine.dex, nine.action[0].attack.toHit, nine.action[0].attack.damage[0].dice], [15, 14, 2 + 4, "1d6 + 2"]);
});

test("the damage follows the score only when it is in it", () => {
	const npc = base({action: ["1d6 + 2", "1d4", "3", "2d6 + 4", "1d8 + 1d6 + 2"].map(dice => ({name: dice, attack: attack({damage: [{dice, type: ""}, {dice: "1d6 + 2", type: "fire"}]})}))});
	assert.deepEqual(steps(npc, 4).npc.action.map(x => x.attack.damage.map(d => d.dice)), [["1d6 + 3", "1d6 + 2"], ["1d4", "1d6 + 2"], ["4", "1d6 + 2"], ["2d6 + 5", "1d6 + 2"], ["1d8 + 1d6 + 3", "1d6 + 2"]]);
});

test("a save DC follows the proficiency bonus, and a DC of the rules does not", () => {
	const npc = base({
		trait: [{name: "Stench", entries: ["Make a {@dc 11} Constitution saving throw.", {type: "list", items: ["{@actSave dex} {@dc 12}, then a {@dc 15} Strength check.", "It is grappled (escape {@dc 13})."]}]}, {name: "Stubborn", entries: ["It makes a Constitution saving throw with a {@dc 5} plus the damage.", "A Wisdom saving throw against {@dc 5} plus the damage."]}],
		action: [{name: "Bite", attack: attack({extra: [", and a {@dc 12} Strength or Dexterity saving throw"]})}],
	});
	const {npc: five} = steps(npc, 5);
	assert.deepEqual(five.trait[0].entries, ["Make a {@dc 12} Constitution saving throw.", {type: "list", items: ["{@actSave dex} {@dc 13}, then a {@dc 15} Strength check.", "It is grappled (escape {@dc 14})."]}]);
	assert.deepEqual(five.trait[1].entries, npc.trait[1].entries, "a DC that grows with something else is one of the rules");
	assert.deepEqual(five.action[0].attack.extra, [", and a {@dc 13} Strength or Dexterity saving throw"]);
});

test("the stat block has the features with their texts, once each, and keeps them without the data", () => {
	const {npc} = steps(base({trait: [{name: "Loud", entries: ["It sings."]}]}), 10);
	const stat = npcStat(parseNpc(JSON.parse(JSON.stringify(npc))));
	assert.deepEqual(stat.traits.map(x => x.name), ["Loud", "Lamp Lessons", "Way of Light: Bright", "Quick Wick", "Trained Eye", "Growth", "Thick Coat", "Favorite Trick: Illusion", "Calm Mind"]);
	assert.deepEqual(stat.traits[2].entries, ["The helper gains a +2 bonus to all attack rolls."]);
	assert.deepEqual(stat.traits[3].entries[0], "The helper lights a lamp as a bonus action.", "without the line that names the level");
	assert.deepEqual([stat.sidekick, npcStat(base()).sidekick], [{name: "Lantern Bearer", level: 10}, undefined]);
	assert.deepEqual(npc.sidekick.levels[4], {hp: 8}, "a level has only what it changes");
	assert.deepEqual(npc.sidekick.parties, [{id: "p1"}]);
});

test("the check of an NPC takes no wrong sidekick", () => {
	const {npc} = steps(base(), 2);
	const {sidekick} = npc;
	assert.deepEqual(parseNpc(npc), npc);
	for (const wrong of [5, [], {}, {...sidekick, class: {key: "x"}}, {...sidekick, levels: []}, {...sidekick, levels: Array(21).fill({hp: null})}, {...sidekick, levels: [5]}, {...sidekick, levels: [{hp: 0}]}, {...sidekick, levels: [{saves: ["toString"]}]}, {...sidekick, levels: [{scores: {str: 99}}]}, {...sidekick, parties: ["p1"]}, {...sidekick, parties: [{id: "../x"}]}]) {
		assert.throws(() => parseNpc({...npc, sidekick: wrong}), ValidationError, JSON.stringify(wrong));
	}
	assert.throws(() => parseNpc({...npc, trait: Array.from({length: 30}, (_, i) => ({name: `T${i}`, entries: []}))}), /at most 30 traits/);
	assert.equal(parseNpc({...npc, sidekick: undefined}).sidekick, null);
});

test("the list of old and new values names each value that changes, and an overwritten one that does not", () => {
	const npc = base({own: ["save.dex"], save: {dex: "+9"}, prof: {save: {dex: 1}}});
	const picks = {...PICKS, 1: {...PICKS[1], "0-0": ["wis"]}};
	const rows = changedValues(npc, takeSteps(npc, {idx, cls, to: 5, answers: {levels: picks}}).npc);
	assert.deepEqual(rows.map(r => [r.id, r.from, r.to, r.own]), [
		["hp", [11, "2d8 + 2"], [44, "7d8 + 7"], undefined], ["dex", 14, 16, undefined], ["pb", 2, 3, undefined], ["save.dex", "+9", "+9", true], ["save.wis", "+0", "+3", undefined],
		["skill.stealth", "+2", "+9", undefined], ["skill.perception", "+0", "+3", undefined], ["initiative", 2, 3, undefined], ["passive", 10, 13, undefined],
		["attack:action.0", {toHit: 4, damage: [{dice: "1d6 + 2", type: "piercing"}]}, {toHit: 8, damage: [{dice: "1d6 + 3", type: "piercing"}]}, undefined],
	]);
	const back = changedValues(steps(npc, 1).npc, npc);
	assert.deepEqual(back.find(r => r.id === "skill.stealth").to, "+2");
	assert.deepEqual(changedValues(npc, npc), []);
});

test("the free texts with a number, without distances and times", () => {
	const npc = base({trait: [{name: "Loud", entries: ["It sings for 1 minute, 30 feet away."]}, {name: "Hot", entries: ["Deals {@damage 1d4} damage."]}, {name: "Shy", entries: ["It hides."]}]});
	assert.deepEqual(textsWithNumbers(npc), [{name: "Hot", text: "Deals 1d4 damage."}, {name: "Net", text: "Ranged Weapon Attack: +4 to hit. Hit: The target makes a DC 12 Strength saving throw."}]);
});

test("the average level of a party, and the warning about a strong creature", () => {
	assert.deepEqual([averageLevel([{level: 3}, {level: 4}, {level: 4}]), averageLevel([]), averageLevel(undefined)], [3, null, null]);
	assert.deepEqual(["1/2", "1", null].map(cr => isTooStrong({cr})), [false, true, false]);
});

test("a sidekick is behind only the parties where it travels, and only when a new level is possible", () => {
	const row = {name: "Lantern Bearer", key: sidekickKey("TSK"), level: 3, parties: ["a", "b"]};
	const party = (id, ...levels) => ({id, members: levels.map(level => ({level}))});
	assert.equal(levelBehind(row, party("a", 4, 5), idx), 4, "4.5 is 4");
	assert.equal(levelBehind(row, party("b", 6, 6), idx), 6, "each party on its own");
	assert.equal(levelBehind(row, party("a", 3, 4), idx), null);
	assert.equal(levelBehind(row, party("a"), idx), null, "a party without characters");
	assert.equal(levelBehind(row, party("c", 9), idx), null, "it does not travel with this party");
	assert.equal(levelBehind(undefined, party("a", 9), idx), null, "no sidekick");
	assert.equal(levelBehind({...row, key: "gone|gone"}, party("a", 9), idx), null, "the class is gone");
	assert.equal(levelBehind(row, party("a", 9), null), null, "no data yet");
	assert.equal(levelBehind({...row, level: 20}, party("a", 20, 21), idx), null, "the last level");
});
