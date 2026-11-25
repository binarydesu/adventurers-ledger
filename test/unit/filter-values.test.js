import {test} from "node:test";
import assert from "node:assert/strict";
import {spellFilterValues, featFilterValues} from "../../client/src/lib/filter-values.js";

const spell = extra => ({name: "X", source: "TST", level: 1, time: [{number: 1, unit: "action"}], duration: [{type: "instant"}], components: {v: true, s: true}, ...extra});

test("spell values: casting time", () => {
	const time = sp => spellFilterValues(sp).time;
	assert.equal(time(spell()), "Action");
	assert.equal(time(spell({time: [{number: 1, unit: "bonus"}]})), "Bonus action");
	assert.equal(time(spell({time: [{number: 1, unit: "reaction", condition: "when hit"}]})), "Reaction");
	assert.equal(time(spell({time: [{number: 10, unit: "minute"}]})), "Minute or longer");
	assert.equal(time(spell({time: [{number: 8, unit: "hour"}]})), "Minute or longer");
	assert.equal(time(spell({time: []})), "Other");
	assert.equal(time(spell({time: undefined})), "Other");
});

test("spell values: duration", () => {
	const dur = sp => spellFilterValues(sp).duration;
	assert.equal(dur(spell()), "Instantaneous");
	assert.equal(dur(spell({duration: [{type: "timed", duration: {type: "hour", amount: 1}}]})), "Timed");
	assert.equal(dur(spell({duration: [{type: "timed", duration: {type: "minute", amount: 1}, concentration: true}]})), "Concentration");
	assert.equal(dur(spell({duration: [{type: "permanent", ends: ["dispel"]}]})), "Permanent");
	assert.equal(dur(spell({duration: [{type: "special"}]})), "Special");
	assert.equal(dur(spell({duration: []})), "Special");
});

test("spell values: components, damage, saves and conditions", () => {
	assert.deepEqual(spellFilterValues(spell({components: {v: true, s: true, m: "a pearl"}})).components, ["V", "S", "M"]);
	assert.deepEqual(spellFilterValues(spell({components: {m: {text: "x"}}})).components, ["M"]);
	assert.deepEqual(spellFilterValues(spell({components: undefined})).components, []);
	const v = spellFilterValues(spell({damageInflict: ["fire", "radiant"], savingThrow: ["dexterity"], conditionInflict: ["blinded"]}));
	assert.deepEqual(v.damage, ["Fire", "Radiant"]);
	assert.deepEqual(v.save, ["Dexterity"]);
	assert.deepEqual(v.condition, ["Blinded"]);
	assert.deepEqual(spellFilterValues(spell()).damage, []);
});

test("spell values: hostile data never throws and never gives non-strings", () => {
	for (const bad of [{time: "x"}, {duration: 5}, {components: "vsm"}, {damageInflict: "fire"}, {savingThrow: [null, {}, 3]}, {conditionInflict: {a: 1}}, {time: [null]}, {duration: [null]}]) {
		const v = spellFilterValues(spell(bad));
		for (const k of ["damage", "save", "condition", "components"]) assert.ok(Array.isArray(v[k]) && v[k].every(x => typeof x === "string"), `${JSON.stringify(bad)} ${k}`);
		assert.equal(typeof v.time, "string");
		assert.equal(typeof v.duration, "string");
	}
});

test("feat values: ability bonus and prerequisite level", () => {
	assert.deepEqual(featFilterValues({ability: [{str: 1}]}), {abilityBonus: ["Strength"], prereqLevel: []});
	assert.deepEqual(featFilterValues({ability: [{choose: {from: ["str", "dex"], amount: 1}}]}).abilityBonus, ["Strength", "Dexterity"]);
	assert.deepEqual(featFilterValues({ability: [{str: 1, con: 1}]}).abilityBonus, ["Strength", "Constitution"]);
	assert.deepEqual(featFilterValues({prerequisite: [{level: 4}]}).prereqLevel, ["Level 4"]);
	assert.deepEqual(featFilterValues({prerequisite: [{level: {level: 8, class: {name: "Wizard"}}}]}).prereqLevel, ["Level 8"]);
	assert.deepEqual(featFilterValues({prerequisite: [{level: 4}, {level: 4}]}).prereqLevel, ["Level 4"], "no duplicates");
	assert.deepEqual(featFilterValues({}), {abilityBonus: [], prereqLevel: []});
	assert.deepEqual(featFilterValues({ability: "x", prerequisite: [null, {level: "high"}]}), {abilityBonus: [], prereqLevel: []});
});
