// The spent uses of counters: how many are left, a change by hand or by a cast, a rest and a new day.
import {test} from "node:test";
import assert from "node:assert/strict";
import {runKeeper} from "../helpers/keeper.mjs";
import {dayRolls, newDayCounters, restCounters, setSpent, spendUses, spentUses, usesLeft, spentCharges, withCharges, withoutCharges} from "../../shared/engine/counters.js";

const rage = {id: "rage", name: "Rage", max: 3, recharge: "short1"};
const endless = {id: "endless", name: "Endless", max: 0, unlimited: true, recharge: "long"};
const stateOf = used => ({hp: {current: 5}, resourcesUsed: used});

test("the uses that are left are the maximum without the spent ones", () => {
	assert.deepEqual([usesLeft(stateOf({rage: 1}), rage), spentUses(stateOf({rage: 1}), rage)], [2, 1]);
	assert.equal(usesLeft(stateOf({}), rage), 3);
	assert.deepEqual([undefined, null, {}].map(state => usesLeft(state, rage)), [3, 3, 3], "a character without a play state");
});

test("with 5 of 3 spent, 0 are left, and only a change brings the stored number down", () => {
	const state = stateOf({rage: 5});
	assert.deepEqual([usesLeft(state, rage), spentUses(state, rage), state.resourcesUsed.rage], [0, 3, 5]);
	spendUses(state, rage);
	assert.equal(state.resourcesUsed.rage, 3);
	const byHand = stateOf({rage: 5});
	setSpent(byHand, rage, 7);
	assert.equal(byHand.resourcesUsed.rage, 3);
	setSpent(byHand, rage, -1);
	assert.equal(byHand.resourcesUsed.rage, 0);
	const rested = stateOf({rage: 5});
	restCounters(rested, [rage], "short");
	assert.equal(rested.resourcesUsed.rage, 2, "the rest gives back one of the 3 uses");
});

test("a cast can spend more than one use", () => {
	const state = stateOf({rage: 1});
	spendUses(state, rage, 2);
	assert.equal(state.resourcesUsed.rage, 3);
});

test("a counter without a limit is never spent", () => {
	const state = stateOf({});
	setSpent(state, endless, 2);
	spendUses(state, endless);
	assert.deepEqual([state.resourcesUsed, spentUses(stateOf({endless: 4}), endless)], [{}, 0]);
	const stored = stateOf({endless: 4});
	restCounters(stored, [endless], "long");
	assert.deepEqual(stored.resourcesUsed, {endless: 4}, "a value from a lower level stays");
});

test("a rest gives back the counters of its kind", () => {
	const counters = ["short", "short1", "long", "day", "none"].map(recharge => ({id: recharge, name: recharge, max: 4, recharge}));
	const after = kind => {
		const state = stateOf({short: 3, short1: 3, long: 3, day: 3, none: 3});
		restCounters(state, counters, kind);
		return state.resourcesUsed;
	};
	assert.deepEqual(after("short"), {short: 0, short1: 2, long: 3, day: 3, none: 3});
	assert.deepEqual(after("long"), {short: 0, short1: 0, long: 0, day: 3, none: 3});
	const untouched = stateOf({});
	restCounters(untouched, counters, "long");
	assert.deepEqual(untouched.resourcesUsed, {}, "a counter with nothing spent gets no entry");
});

test("a new day gives back all charges, a fixed number, or the rolled number", () => {
	const day = (id, amount) => ({id, name: id, max: 7, recharge: "day", ...(amount ? {amount} : {})});
	const counters = [day("all"), day("two", "2"), day("rolled", "1d4+1"), day("full", "1d4"), {...day("rest"), recharge: "long"}];
	const spent = () => stateOf({all: 6, two: 6, rolled: 9, rest: 6});
	assert.deepEqual(dayRolls(spent(), counters).map(r => r.id), ["rolled"], "only a counter with spent charges rolls");
	const state = spent();
	newDayCounters(state, counters, {rolled: 3});
	assert.deepEqual(state.resourcesUsed, {all: 0, two: 4, rolled: 4, rest: 6});
	const waiting = spent();
	newDayCounters(waiting, counters);
	assert.equal(waiting.resourcesUsed.rolled, 7, "without a roll, nothing comes back");
	const few = stateOf({two: 1, rolled: 1});
	newDayCounters(few, counters, {rolled: 5});
	assert.deepEqual(few.resourcesUsed, {two: 0, rolled: 0});
});

test("the spent charges go with their item", () => {
	const state = stateOf({"item:a": 2, rage: 1});
	assert.deepEqual([spentCharges(state, "a"), spentCharges(state, "b"), spentCharges(undefined, "a")], [2, 0, 0]);
	assert.deepEqual(withCharges(state, "b", 4), stateOf({"item:a": 2, "item:b": 4, rage: 1}));
	assert.deepEqual(withCharges(undefined, "b", 4), {resourcesUsed: {"item:b": 4}});
	assert.deepEqual(withoutCharges(state, ["a", "c"]), stateOf({rage: 1}));
	assert.deepEqual(withoutCharges({pactUsed: 1}, ["a"]), {pactUsed: 1});
	assert.deepEqual(state, stateOf({"item:a": 2, rage: 1}), "the input stays as it is");
});

for (const ruleset of ["2014", "2024"]) {
	test(`a feature brings a part of the points back at a short rest (${ruleset})`, () => {
		const features = ["You have an oak pool. You can use this feature 6 times, and you regain all expended uses when you finish a long rest."]
			.map(text => ({name: "Oak Points", entries: [text], level: 1}));
		const back = {name: "Oak Return", entries: ["At 20th level, you regain 4 expended oak points whenever you finish a short rest."], level: 1};
		const counterOf = list => runKeeper({ruleset, features: list}).sheet.resources.find(({name}) => name === "Oak Points");
		assert.deepEqual([counterOf(features).recharge, counterOf(features).atShortRest], ["long", undefined]);
		const counter = counterOf([...features, back]);
		assert.deepEqual([counter.recharge, counter.atShortRest], ["short1", 4]);
		const state = {resourcesUsed: {[counter.id]: 6}};
		restCounters(state, [counter], "short");
		assert.equal(state.resourcesUsed[counter.id], 2);
		restCounters(state, [counter], "long");
		assert.equal(state.resourcesUsed[counter.id], 0);
	});
}
