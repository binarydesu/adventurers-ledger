// A Mode: what the player picks for a feature during play, such as an armor model. See shared/engine/modes.js.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {modeCharacter, modeData, modeOf} from "../fixtures/mode-fixtures.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {modeOptions, setMode} from "../../shared/engine/modes.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {replaceState, restState, samePlayState} from "../../shared/engine/rest.js";
import {newCharacter, newState, pruneState, validateCharacter, validateState} from "../../shared/character.js";
import {applyFields, diffFields, mergeChanges} from "../../shared/character-fields.js";
import {exportFoundryActor} from "../../shared/foundry/export.js";
import {importFoundryActor} from "../../shared/foundry/import.js";

const ID = modeOf("HB");
const FORMS = ["refs", "blocks"];
const index = {};
let json;
before(async () => {
	json = (await fixtureIndex()).res.json;
	for (const form of FORMS) index[form] = indexOf(modeData("HB", {form}));
});

function indexOf (more) {
	const data = JSON.parse(json);
	for (const [kind, list] of Object.entries(more)) data[kind].push(...list);
	return createIndex(data);
}

const hero = (pick, level = 5, state = {}) => validateCharacter({...newCharacter({ruleset: "2024", name: "Plated"}), ...modeCharacter("HB", level), species: {key: "human|tst"}, state: {...newState(), ...state, ...(pick ? {modes: {[ID]: pick}} : {})}});
const run = (form, pick, level, state) => evaluate(hero(pick, level, state), index[form]);
const counters = res => res.sheet.resources.map(r => `${r.name} ${r.max}`);
const actions = res => res.sheet.actions.rows.filter(r => r.origin?.type === "subclass").map(r => `${r.type} ${r.name}`).sort();
const PULL = {refs: "Perfected Armor: Bulwark", blocks: "Bulwark"};
const VANISH = {refs: "Perfected Armor: Shade", blocks: "Shade"};

test("the sheet has the speed, the counters and the actions of the picked option, and of no other one", () => {
	for (const form of FORMS) {
		const walk = run(form).sheet.speed.walk;
		const bulwark = run(form, "bulwark");
		assert.deepEqual([bulwark.sheet.speed.walk, counters(bulwark), bulwark.sheet.resist], [walk, [form === "refs" ? "Bulwark: Shove Field 2" : "Shove Field 2", `${PULL[form]} 3`], []], form);
		assert.deepEqual(actions(bulwark), ["bonus Shove Field", "reaction Bulwark"], form);
		const shade = run(form, "shade");
		assert.deepEqual([shade.sheet.speed.walk, counters(shade), shade.sheet.resist], [walk + 5, [`${VANISH[form]} 3`], ["cold"]], form);
		assert.deepEqual(actions(shade), ["bonus Shade"], form);
		// Each action has its counter.
		for (const res of [bulwark, shade]) for (const row of res.sheet.actions.rows.filter(r => r.origin?.type === "subclass")) assert.equal(row.uses.length, 1, `${form} ${row.name}`);
	}
});

test("a Mode is no Decision: it is never open, and without a pick the models of the armor give nothing", () => {
	for (const form of FORMS) {
		const res = run(form, null, 1);
		assert.deepEqual([res.sheet.modes.map(m => [m.id, m.name, m.value, m.options, m.rests]), counters(res), actions(res)], [[[ID, "Armor Model", null, [{value: "bulwark", label: "Bulwark"}, {value: "shade", label: "Shade"}], ["short", "long"]]], [], ["bonus Shove Field"]], form);
		assert.equal(res.choices.some(c => /armor/i.test(c.id)), false);
		for (const pick of ["bulwark", "shade"]) assert.deepEqual([run(form, pick, 1).pending, run(form, pick).choices.length], [res.pending, run(form).choices.length]);
	}
	const {idx} = {idx: createIndex(JSON.parse(json))};
	assert.equal("modes" in evaluate({...newCharacter(), levels: [{class: "fighter|tst"}]}, idx).sheet, false, "only a character with a Mode has the field");
});

test("a picked feature with a choice in its data opens no Decision", () => {
	const data = modeData("HB", {form: "blocks"});
	Object.assign(data.subclassFeature.find(f => f.name === "Quick Steps"), {skillProficiencies: [{any: 1}], ability: [{choose: {from: ["str", "dex"]}}]});
	const idx = indexOf(data);
	const [none, shade] = [null, "shade"].map(pick => evaluate(hero(pick), idx));
	assert.deepEqual([shade.pending, shade.sheet.speed.walk], [none.pending, none.sheet.speed.walk + 5]);
});

test("a pick that the data does not have, and a broken one, do nothing", () => {
	const plain = run("refs").sheet;
	assert.deepEqual(run("refs", "wings").sheet, plain);
	for (const modes of [null, 5, "x", [], {[ID]: 5}, {[ID]: {}}, {[ID]: "constructor"}]) {
		const res = evaluate({...hero(), state: {...newState(), modes}}, index.refs);
		assert.deepEqual([res.sheet.modes[0].value, res.sheet.speed], [null, plain.speed]);
	}
	const odd = modeData("HB");
	odd.subclassFeature.find(f => f.name === "Armor Model").entries = [null, 5, {type: "entries", name: 7, entries: "x"}, {type: "refSubclassFeature"}, {type: "refSubclassFeature", subclassFeature: 5}];
	assert.doesNotThrow(() => evaluate(hero("shade"), indexOf(odd)));
	let deep = [{name: "A", entries: []}, {name: "B", entries: []}];
	for (let i = 0; i < 5000; i++) deep = [{type: "entries", entries: deep}];
	assert.deepEqual(modeOptions(deep), []);
});

test("the spent uses of an option stay when the player changes it and comes back, and a rest gives them back", () => {
	for (const form of FORMS) {
		const [shove, pull] = run(form, "bulwark").sheet.resources;
		const used = {resourcesUsed: {[shove.id]: 1, [pull.id]: 2}};
		const away = hero("shade", 5, used);
		assert.deepEqual(pruneState(away.state, away).resourcesUsed, used.resourcesUsed);
		setMode(away.state, ID, "bulwark");
		assert.deepEqual(away.state.resourcesUsed, used.resourcesUsed);
		for (const pick of ["shade", null]) {
			const char = hero(pick, 5, used);
			const {sheet} = evaluate(char, index[form]);
			assert.deepEqual(restState(char, sheet, "short").resourcesUsed, used.resourcesUsed, "these uses need a long rest");
			assert.deepEqual(Object.values(restState(char, sheet, "long").resourcesUsed), [0, 0], `${form} ${pick}`);
		}
	}
});

test("the play state keeps the pick: validation, the fields of a save, a level and a rest", () => {
	const char = hero("shade", 1);
	assert.deepEqual([char.state.modes, validateState(char.state).modes], [{[ID]: "shade"}, {[ID]: "shade"}]);
	assert.equal("modes" in validateState({modes: {}}), false);
	const bad = validateState({modes: JSON.parse(`{"__proto__": "a", "toString": "a", "ok": "a", "x": 5, "y": "<b>", "z": "", "${"k".repeat(201)}": "a"}`)}).modes;
	assert.deepEqual(bad, {ok: "a"});
	assert.throws(() => validateState({modes: Object.fromEntries(Array.from({length: 41}, (_, i) => [`m${i}`, "a"]))}), /too many modes/);

	const changed = structuredClone(char);
	setMode(changed.state, ID, "bulwark");
	const changes = diffFields(char, changed);
	assert.deepEqual(changes, [{field: `state.modes/${ID}`, old: "shade", value: "bulwark"}]);
	assert.deepEqual(applyFields(char, changes).state.modes, {[ID]: "bulwark"});
	const both = mergeChanges({data: {...char, state: {...char.state, inspiration: true}}}, changes.map(c => ({...c, age: 0})), {now: 1e6, sender: "a"});
	assert.deepEqual([both.data.state.modes, both.data.state.inspiration], [{[ID]: "bulwark"}, true]);
	setMode(changed.state, ID, null);
	assert.equal("modes" in changed.state, false);
	assert.equal("modes" in validateCharacter(applyFields(char, diffFields(char, changed))).state, false);

	const higher = validateCharacter({...char, levels: hero(null, 5).levels});
	assert.equal(evaluate(higher, index.refs).sheet.modes[0].value, "shade");
	assert.deepEqual(restState(char, evaluate(char, index.refs).sheet, "long").modes, {[ID]: "shade"});
});

test("the undo of a rest also takes away a field that the rest added, and a rest can take one away", () => {
	const before = validateState({});
	const after = validateState({modes: {[ID]: "shade"}});
	const state = structuredClone(after);
	replaceState(state, before);
	assert.ok(samePlayState(state, before));
	const points = validateState({spellPoints: {used: 5, high: []}});
	replaceState(points, before);
	assert.equal("spellPoints" in points, false);
});

test("a Foundry file of this app keeps the pick with the uses of its counters", () => {
	for (const form of FORMS) {
		const {sheet} = run(form, "bulwark");
		const resourcesUsed = Object.fromEntries(sheet.resources.map((r, i) => [r.id, i + 1]));
		const char = hero("bulwark", 5, {resourcesUsed});
		const actor = JSON.parse(JSON.stringify(exportFoundryActor(char, evaluate(char, index[form]), index[form])));
		const {state} = importFoundryActor(actor, index[form]).char;
		assert.deepEqual([state.modes, state.resourcesUsed], [{[ID]: "bulwark"}, resourcesUsed], form);
	}
});
