// Short and long rests: what comes back, what ends, and the comparison for the undo.
import {test} from "node:test";
import assert from "node:assert/strict";
import {hitDiceRegained, hitDieHeal, restChanges, restState, samePlayState, newDaysOf} from "../../shared/engine/rest.js";
import {dayAmount} from "../../shared/engine/counters.js";
import {newState} from "../../shared/character.js";
import {spentPoints} from "../../shared/engine/spell-points.js";

const sheet = {
	hp: {max: 40}, hitDice: {d10: 3, d6: 2}, mod: {con: 2},
	spellcasting: {slots: [4, 2, 0, 0, 0, 0, 0, 0, 0], pact: {count: 1, level: 1}},
	resources: [
		{id: "short", name: "Second Wind", max: 3, recharge: "short"},
		{id: "one", name: "Channel", max: 3, recharge: "short1"},
		{id: "long", name: "Recovery", max: 1, recharge: "long"},
		{id: "manual", name: "Own", max: 5, recharge: "none"},
		{id: "endless", name: "Rage", max: 0, unlimited: true, recharge: "long"},
	],
};
const tired = () => ({
	...newState(), hp: {current: 5, temp: 3}, deathSaves: {success: 1, fail: 2}, hitDiceUsed: {d10: 3, d6: 2},
	slotsUsed: [3, 1, 0, 0, 0, 0, 0, 0, 0], pactUsed: 1, resourcesUsed: {short: 2, one: 2, long: 1, manual: 4},
	exhaustion: 2, concentration: "haste|tst", wildShape: {form: "wolf|tst", name: "Wolf", pool: false},
});
const char = (ruleset, state = tired()) => ({ruleset, state});

test("a long rest gives back what it should, and leaves the manual resources", () => {
	const before = char("2024");
	const after = restState(before, sheet, "long");
	assert.deepEqual(after.hp, {current: 40, temp: 0});
	assert.deepEqual(after.slotsUsed, [0, 0, 0, 0, 0, 0, 0, 0, 0]);
	assert.equal(after.pactUsed, 0);
	assert.deepEqual(after.resourcesUsed, {short: 0, one: 0, long: 0, manual: 4});
	assert.deepEqual(after.hitDiceUsed, {d10: 0, d6: 0});
	assert.deepEqual([after.exhaustion, after.concentration, after.wildShape], [1, null, null]);
	assert.deepEqual(after.deathSaves, {success: 0, fail: 0});
	assert.deepEqual(before.state, tired(), "the old state stays as it was");
});

test("2014 gives back half of all hit dice, the larger ones first, and at least one", () => {
	assert.deepEqual(hitDiceRegained(sheet.hitDice, {d10: 3, d6: 2}, "2014"), {d10: 2, d6: 0});
	assert.deepEqual(hitDiceRegained(sheet.hitDice, {d10: 1, d6: 2}, "2014"), {d10: 1, d6: 1});
	assert.deepEqual(hitDiceRegained({d8: 1}, {d8: 1}, "2014"), {d8: 1});
	assert.deepEqual(hitDiceRegained(sheet.hitDice, {d10: 3, d6: 2}, "2024"), {d10: 3, d6: 2});
	assert.deepEqual(restState(char("2014"), sheet, "long").hitDiceUsed, {d10: 1, d6: 2});
});

test("a short rest gives back the short resources and spends the rolled hit dice", () => {
	const state = {...tired(), hitDiceUsed: {d10: 1}};
	const after = restState(char("2024", state), sheet, "short", {hitDice: [{die: "d10", total: 9}, {die: "d6", total: -1}]});
	assert.deepEqual(after.resourcesUsed, {short: 0, one: 1, long: 1, manual: 4});
	assert.equal(after.pactUsed, 0);
	assert.deepEqual(after.hitDiceUsed, {d10: 2, d6: 1});
	assert.equal(after.hp.current, 15, "2024: each die heals at least 1");
	const old = restState(char("2014", state), sheet, "short", {hitDice: [{die: "d10", total: 9}, {die: "d6", total: -1}]});
	assert.equal(old.hp.current, 14, "2014: at least 0");
	assert.deepEqual([hitDieHeal(0, "2024"), hitDieHeal(0, "2014"), hitDieHeal(7, "2024")], [1, 0, 7]);
	assert.deepEqual(after.deathSaves, {success: 0, fail: 0});
	assert.deepEqual([after.exhaustion, after.concentration, after.slotsUsed[0]], [2, "haste|tst", 3]);
	// No free die of a size: the roll counts for nothing. Hit points stop at the maximum.
	const none = restState(char("2024"), sheet, "short", {hitDice: [{die: "d10", total: 9}]});
	assert.equal(none.hp.current, 5);
	assert.equal(restState(char("2024", {...newState(), hp: {current: 39, temp: 0}, hitDiceUsed: {}}), sheet, "short", {hitDice: [{die: "d6", total: 6}]}).hp.current, 40);
});

test("the preview names every change of a long rest", () => {
	const changes = restChanges(tired(), restState(char("2024"), sheet, "long"), sheet);
	assert.deepEqual(changes.map(c => c.kind), ["hp", "temp", "hitDice", "hitDice", "slots", "slots", "pact", "resource", "resource", "resource", "exhaustion", "concentration", "wildShape", "deathSaves"]);
	assert.deepEqual(changes[0], {kind: "hp", from: 5, to: 40});
	assert.deepEqual(changes[4], {kind: "slots", level: 1, count: 3});
	assert.deepEqual(changes[7], {kind: "resource", id: "short", name: "Second Wind", from: 1, to: 3});
	const fresh = newState();
	assert.deepEqual(restChanges(fresh, restState(char("2024", fresh), sheet, "long"), sheet), []);
});

test("the undo compares the content of two states, not the order of their keys", () => {
	const a = restState(char("2024"), sheet, "long");
	const reordered = Object.fromEntries(Object.entries(a).reverse());
	assert.equal(samePlayState(a, reordered), true);
	assert.equal(samePlayState(a, {...a, hp: {current: 39, temp: 0}}), false);
	assert.equal(samePlayState(a, {...a, exhaustion: 99}), false, "a state that the server refuses is never the same");
});

test("a long rest fills the hit points up to the maximum after the rest", () => {
	const after = (ruleset, exhaustion) => restState(char(ruleset, {...tired(), exhaustion}), {...sheet, hp: {max: ruleset === "2014" && exhaustion >= 4 ? 20 : 40, whole: 40}}, "long");
	assert.deepEqual([after("2014", 4).hp.current, after("2014", 4).exhaustion], [40, 3]);
	assert.deepEqual([after("2014", 5).hp.current, after("2014", 5).exhaustion], [20, 4]);
	assert.equal(after("2024", 4).hp.current, 40);
	const halved = {...sheet, hp: {max: 20, whole: 40}};
	const before = {...tired(), exhaustion: 4};
	assert.deepEqual(restChanges(before, restState(char("2014", before), halved, "long"), halved).find(c => c.kind === "hp"), {kind: "hp", from: 5, to: 40});
});

test("a character that lost levels: a rest counts no more spent dice and uses than the character has", () => {
	// Stored before the levels went away: 8 dice of a kind with 3, dice of a class that is gone, and more uses than there are.
	const lost = {...tired(), hitDiceUsed: {d10: 8, d6: 1, d12: 4}, resourcesUsed: {short: 2, one: 9, long: 1, manual: 4}};
	assert.deepEqual(restState(char("2024", lost), sheet, "long").hitDiceUsed, {d10: 0, d6: 0, d12: 0});
	assert.deepEqual(restState(char("2014", lost), sheet, "long").hitDiceUsed, {d10: 1, d6: 1, d12: 0}, "2014 gives back half of 5 dice");
	assert.equal(restState(char("2024", lost), sheet, "short").resourcesUsed.one, 2, "a short rest gives back one of 3");
});

test("Epic Heroism: a long rest without a full night gives back half of the slots of a level, and none above level 5", () => {
	const caster = {...sheet, spellcasting: {slots: [4, 3, 3, 3, 2, 1, 1, 0, 0], pact: null}};
	const state = {...tired(), slotsUsed: [4, 3, 1, 0, 2, 1, 1, 0, 2]};
	const after = restState(char("2024", state), caster, "long", {halfSlots: true});
	assert.deepEqual(after.slotsUsed, [2, 2, 0, 0, 1, 1, 1, 0, 0]);
	assert.equal(after.hp.current, 40, "everything else comes back as always");
	assert.deepEqual(restChanges(state, after, caster).filter(c => c.kind === "slots"), [{kind: "slots", level: 1, count: 2}, {kind: "slots", level: 2, count: 1}, {kind: "slots", level: 3, count: 1}, {kind: "slots", level: 5, count: 1}]);
	assert.deepEqual(restState(char("2024", state), caster, "long").slotsUsed, [0, 0, 0, 0, 0, 0, 0, 0, 0], "a full night");
});

test("the variants of the rests change how many new days a rest has", () => {
	assert.deepEqual([newDaysOf("short"), newDaysOf("long")], [null, {days: 1, usual: true}]);
	assert.deepEqual([newDaysOf("short", "heroic"), newDaysOf("long", "heroic").usual], [null, false]);
	assert.deepEqual([newDaysOf("short", "gritty").days, newDaysOf("long", "gritty").days], [1, 7]);
	const wands = {...sheet, resources: [{id: "wand", max: 20, recharge: "day", amount: "1d6+1"}, {id: "rod", max: 20, recharge: "day", amount: "2"}, {id: "gem", max: 3, recharge: "day"}]};
	assert.equal(dayAmount(wands.resources[0]), "1d6+1");
	assert.equal(dayAmount(wands.resources[0], 7), "7d6+7");
	const spent = {...newState(), resourcesUsed: {wand: 20, rod: 20, gem: 3}};
	const used = newDay => restState(char("2024", spent), wands, "long", {newDay, regained: {wand: 5}}).resourcesUsed;
	assert.deepEqual(used(true), {wand: 15, rod: 18, gem: 0});
	assert.deepEqual(used(7), {wand: 15, rod: 6, gem: 0});
	assert.deepEqual(used(0), {wand: 20, rod: 20, gem: 3});
});

test("Epic Heroism with spell points: half of the pool comes back, and a slot of level 6 does not", () => {
	const slots = [4, 3, 3, 3, 2, 1, 0, 0, 0];
	const caster = {...sheet, spellcasting: {slots, points: {max: 73, level: 6}, pact: null}};
	const before = char("2014", {...newState(), slotsUsed: [2, 0, 0, 0, 0, 0, 0, 0, 0], spellPoints: {used: 50, high: [6]}});
	const short = restState(before, caster, "long", {halfSlots: true});
	assert.deepEqual(spentPoints(short, slots), {used: 14, high: [6], left: 59});
	assert.deepEqual(short.slotsUsed, [0, 0, 0, 0, 0, 0, 0, 0, 0]);
	const night = restState(before, caster, "long");
	assert.deepEqual(spentPoints(night, slots), {used: 0, high: [], left: 73});
	assert.equal(night.spellPoints, undefined);
});
