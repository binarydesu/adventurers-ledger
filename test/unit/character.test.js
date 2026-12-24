import {test} from "node:test";
import assert from "node:assert/strict";
import {validateCharacter, newCharacter, ValidationError, validateSummary, validateState} from "../../shared/character.js";

test("a new character validates", () => {
	const c = validateCharacter(newCharacter({name: "Ada"}));
	assert.equal(c.name, "Ada");
	assert.equal(c.ruleset, "2024");
});

test("unknown fields are dropped and keys normalised", () => {
	const c = validateCharacter({...newCharacter(), evil: "<script>", species: {key: "Elf|XPHB", extra: 1}});
	assert.equal(c.evil, undefined);
	assert.equal(c.species.key, "elf|xphb");
	assert.equal(c.species.extra, undefined);
});

test("rejects bad types, sizes and dangerous values", () => {
	const bad = [
		{name: 5},
		{name: "x".repeat(81)},
		{levels: Array.from({length: 21}, () => ({class: "a|b"}))},
		{levels: [{class: "a|b", hp: 50}]},
		{abilities: {base: {str: 99}}},
		{inventory: [{id: "1", ref: "x|y", qty: -1}]},
		{portrait: "data:image/svg+xml;base64,PHN2Zz4="},
		{portrait: "javascript:alert(1)"},
		{customModifiers: [{id: "1", target: "constructor", value: 1}]},
		{choices: {a: {b: {c: {d: {e: {f: 1}}}}}}},
		{sourcePolicy: {mode: "evil", list: []}},
		{species: {key: "<img src=x>"}},
	];
	for (const b of bad) assert.throws(() => validateCharacter({...newCharacter(), ...b}), ValidationError, JSON.stringify(b).slice(0, 80));
	// Own "__proto__" keys (as produced by JSON.parse) are rejected.
	assert.throws(() => validateCharacter({...newCharacter(), choices: JSON.parse('{"__proto__": 1}')}), ValidationError);
});

test("prototype pollution via JSON input is rejected and has no effect", () => {
	const input = JSON.parse('{"name":"P","choices":{"x":{"__proto__":{"polluted":true}}}}');
	assert.throws(() => validateCharacter({...newCharacter(), ...input}), ValidationError);
	assert.equal(({}).polluted, undefined);
});

test("state and summary validation clamp ranges", () => {
	assert.throws(() => validateState({hp: {current: 1e9}}), ValidationError);
	const st = validateState({slotsUsed: [1, 2], conditions: ["poisoned|tst", "poisoned|tst"], exhaustion: 2});
	assert.equal(st.slotsUsed.length, 9);
	assert.deepEqual(st.conditions, ["poisoned|tst"]);
	assert.equal(validateSummary(null), null);
	assert.throws(() => validateSummary({ac: 1000}), ValidationError);
	assert.deepEqual(validateSummary({pact: {level: 3, count: 2, more: 1}}).pact, {level: 3, count: 2});
	assert.equal(validateSummary({}).pact, null);
	assert.throws(() => validateSummary({pact: {level: 3, count: 99}}), ValidationError);
});

test("choice values with keys of Object.prototype are refused", () => {
	for (const bad of [{toString: 1}, [{valueOf: 2}], {a: {constructor: 1}}]) {
		assert.throws(() => validateCharacter({name: "X", choices: {"species:size": bad}}), /invalid key/);
	}
	// The same names as the id of an answer.
	for (const wrong of [{choices: {toString: "a"}}, {choices: {constructor: "a"}}, {pools: {valueOf: ["a"]}}, {subclasses: {CONSTRUCTOR: "a"}}]) assert.throws(() => validateCharacter({name: "X", ...wrong}), ValidationError, JSON.stringify(wrong));
	assert.deepEqual(validateState({resourcesUsed: {toString: 1, rage: 2}}).resourcesUsed, {rage: 2});
	assert.doesNotThrow(() => validateCharacter({name: "X", choices: {"species:size": ["m"], "L1:asi": {mode: "asi", bonuses: {str: 2}}}}));
});

test("the roll formula only allows dice notation", () => {
	assert.equal(validateCharacter({name: "X", abilities: {method: "roll", rollFormula: "2d6+6"}}).abilities.rollFormula, "2d6+6");
	// Anything else is dropped; the builder then uses the default 4d6kh3.
	assert.equal(validateCharacter({name: "X", abilities: {method: "roll", rollFormula: "<script>"}}).abilities.rollFormula, undefined);
});

test("the counters of removed items, resources and companions go, and those of the rules stay", () => {
	const char = validateCharacter({
		...newCharacter({name: "Tidy"}),
		inventory: [{id: "a", ref: "wand|tst", qty: 1}], customResources: [{id: "r", name: "Luck", max: 3, recharge: "long"}],
		companions: [{id: "c", monster: "raven|tst", name: "Poe", hpMax: 4}],
		state: {
			resourcesUsed: {"item:a": 2, "item:gone": 5, "custom:r": 1, "custom:gone": 1, "res:rage": 2},
			companionHp: {c: {current: 1, temp: 0}, ...Object.fromEntries(Array.from({length: 12}, (_, i) => [`old${i}`, {current: 1, temp: 0}]))},
		},
	});
	assert.deepEqual(char.state.resourcesUsed, {"item:a": 2, "custom:r": 1, "res:rage": 2});
	assert.deepEqual(char.state.companionHp, {c: {current: 1, temp: 0}});
	// A state alone keeps an unknown counter, because its item can be on the way. Only too many of them go.
	const state = keys => ({resourcesUsed: Object.fromEntries(keys.map(k => [k, 1]))});
	assert.deepEqual(validateState(state(["item:a", "item:new"]), char).resourcesUsed, {"item:a": 1, "item:new": 1});
	const many = Array.from({length: 201}, (_, i) => `item:x${i}`);
	assert.deepEqual(validateState(state(["item:a", ...many]), char).resourcesUsed, {"item:a": 1});
	assert.throws(() => validateState(state(many)), /too many resources/);
});
