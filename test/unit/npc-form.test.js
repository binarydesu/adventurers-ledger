// The form of an NPC: the fields of a copy, a change of one field, and the errors at the fields.
import {test} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers.mjs";
import {crChoices, entryForm, isChanged, nextName, npcForm, npcOf, sizeChoices, skillBonus} from "../../client/src/lib/npc-form.js";
import {npcFromStat, parseNpc} from "../../shared/npc.js";

const {res} = await fixtureIndex();
const imp = npcFromStat(res.monsterStats.find(m => m.name === "Mock Imp"), {ruleset: "2014"});
/** The NPC after a change of its form. */
const edit = (npc, change) => {
	const start = npcForm(npc);
	return npcOf({...start, ...(typeof change === "function" ? change(start) : change)}, npc, start);
};

test("a form that nobody changes gives the same NPC", () => {
	for (const stat of res.monsterStats) {
		const npc = npcFromStat(stat, {ruleset: "2024"});
		const form = npcForm(npc);
		assert.deepEqual(npcOf(form, npc, form), {npc, errors: {}}, stat.name);
		assert.equal(isChanged(npcForm(npc), form), form.trait.length + form.action.length > 0, "each form has own ids for its entries");
	}
});

test("the fields show what the stat block shows", () => {
	const form = npcForm(imp);
	assert.deepEqual([form.kind, form.tags, form.size, form.cr, form.ac, form.hp, form.hpDice, form.walk, form.fly, form.swim, form.hover, form.dex, form.resist],
		["fiend", "devil", "T", "1", "13", "10", "3d4 + 3", "20", "40", "", true, "17", "cold, fire, from nonmagical attacks"]);
});

test("each field changes its value and nothing else", () => {
	const {npc, errors} = edit(imp, {
		name: " Snik ", size: "M,S", kind: "Humanoid", tags: "elf, wizard", cr: "1/2", ac: "15 (leather armor, shield)", hp: "27", hpDice: "6d8", walk: "30", fly: "", hover: false, str: "18",
		dexSave: "5", wisSave: "+2 plus PB", skills: [{key: "stealth", value: "7"}, {key: "arcana", value: "−1"}],
		senses: "darkvision 60 ft., blindsight 10 ft.", passive: "", languages: "Common, telepathy 1,000 ft.", resist: "Fire, damage at night",
	});
	assert.deepEqual(errors, {});
	assert.deepEqual(npc, parseNpc({
		...imp, name: "Snik", size: ["M", "S"], type: {type: "Humanoid", tags: ["elf", "wizard"]}, cr: "1/2", ac: [{ac: 15, from: ["leather armor", "shield"]}], hp: {average: 27, formula: "6d8"},
		speed: {walk: 30, fly: 0, swim: 0, climb: 0, burrow: 0}, str: 18, save: {dex: "+5", wis: "+2 plus PB"}, skill: {stealth: "+7", arcana: "-1"},
		senses: ["darkvision 60 ft.", "blindsight 10 ft."], passive: null, languages: ["Common", "telepathy 1,000 ft."], resist: ["fire", {special: "damage at night"}],
	}));
	assert.deepEqual(edit(imp, {hpDice: "as many as its owner"}).npc.hp, {average: 10, special: "as many as its owner"});
	assert.deepEqual([edit(imp, {cr: ""}).npc.cr, edit(imp, {ac: ""}).npc.ac], [null, []]);
});

test("a wrong field has a message, and the preview keeps the stored value", () => {
	const {npc, errors} = edit(imp, {name: "", str: "abc", dex: "", hp: "-3", fly: "fast", passive: "120", skills: [{key: "stealth", value: ""}], senses: "x".repeat(201), wisSave: "x".repeat(21), dexSave: "4"});
	assert.deepEqual(Object.keys(errors).sort(), ["dex", "dexSave", "fly", "hp", "name", "passive", "senses", "skills", "str"]);
	assert.match(errors.name, /name is missing/);
	assert.match(errors.str, /whole number from 0 to 99/);
	assert.deepEqual([npc.name, npc.str, npc.hp.average], [imp.name, 6, 10]);
});

test("entries come, change and go", () => {
	const {npc, errors} = edit(imp, f => ({
		trait: [], action: [{...f.action[0], text: f.action[0].text.replace("piercing", "cold")}, {...entryForm(), name: "Bite", text: "Deals [1d4] damage."}], reaction: [{...entryForm(), name: "Duck", text: "Down."}],
	}));
	assert.deepEqual(errors, {});
	assert.deepEqual([npc.trait, npc.reaction], [[], [{name: "Duck", entries: ["Down."]}]]);
	assert.equal(npc.action[0].entries[0], imp.action[0].entries[0].replace("piercing", "cold"), "the other tags stay");
	assert.deepEqual(npc.action[1], {name: "Bite", entries: ["Deals {@damage 1d4} damage."]});

	const bad = {...entryForm(), name: "Long", text: "x".repeat(3001)};
	const nameless = entryForm();
	const wrong = edit(imp, f => ({action: [...f.action, bad, nameless]}));
	assert.match(wrong.errors[bad.id], /at most 3000/);
	assert.match(wrong.errors[nameless.id], /missing/);
	assert.equal(wrong.npc.action.length, imp.action.length);
	const large = edit(imp, {trait: Array.from({length: 9}, (_, i) => ({...entryForm(), name: `T${i}`, text: "x".repeat(2900)}))});
	assert.match(large.errors.all, /characters together/);
});

test("the choices, the bonus of a new skill, and the name of a duplicate", () => {
	assert.deepEqual([sizeChoices("M,S").at(-1), sizeChoices("").length], [["M,S", "Medium / Small"], 6]);
	assert.deepEqual([crChoices("").length, crChoices("50").at(-1)], [34, "50"]);
	assert.deepEqual([skillBonus({dex: "17", cr: "5"}, "stealth"), skillBonus({dex: "x", cr: ""}, "stealth")], ["+6", "+2"]);
	assert.deepEqual([nextName("Mira", ["Mira"], 80), nextName("Mira (2)", ["Mira", "Mira (2)"], 80), nextName("x".repeat(80), [], 80).length], ["Mira (2)", "Mira (3)", 80]);
});
