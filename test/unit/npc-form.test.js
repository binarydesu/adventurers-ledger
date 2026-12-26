// The form of an NPC: the fields of a copy, a change of one field, and the errors at the fields.
import {test} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers.mjs";
import {crChoices, entryForm, isChanged, nextName, npcForm, npcOf, sizeChoices, skillBonus, toAttack, toText} from "../../client/src/lib/npc-form.js";
import {npcFromStat, npcStat, parseNpc} from "../../shared/npc.js";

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
		trait: [], action: [f.action[0], {...entryForm(), name: "Bite", text: "Deals [1d4] damage."}], reaction: [{...entryForm(), name: "Duck", text: "Down."}],
	}));
	assert.deepEqual(errors, {});
	assert.deepEqual([npc.trait, npc.reaction], [[], [{name: "Duck", entries: ["Down."]}]]);
	assert.deepEqual(npc.action[1], {name: "Bite", entries: ["Deals {@damage 1d4} damage."]});

	const bad = {...entryForm(), name: "Long", text: "x".repeat(3001)};
	const nameless = entryForm();
	const wrong = edit(imp, f => ({action: [...f.action, bad, nameless]}));
	assert.match(wrong.errors[`${bad.id}-text`], /at most 3000/);
	assert.match(wrong.errors[nameless.id], /missing/);
	assert.equal(wrong.npc.action.length, imp.action.length);
	const large = edit(imp, {trait: Array.from({length: 9}, (_, i) => ({...entryForm(), name: `T${i}`, text: "x".repeat(2900)}))});
	assert.match(large.errors.all, /characters together/);
});

test("an attack has fields, and each wrong field has its own message", () => {
	const sting = {...imp, action: [{name: "Sting", attack: {kind: "mw", toHit: 5, reach: 5, range: null, target: "", damage: [{dice: "1d4 + 3", type: "piercing"}, {dice: "3d6", type: "poison"}], extra: [", and it is {@condition prone}."]}}]};
	const [e] = npcForm(sting).action;
	assert.deepEqual([e.attack.toHit, e.attack.reach, e.attack.range, e.attack.damage.length, e.text], ["+5", "5", "", 2, ", and it is [prone]."]);
	const change = part => edit(sting, f => ({action: [{...f.action[0], attack: {...f.action[0].attack, ...part}}]}));
	assert.deepEqual(change({toHit: "−1", reach: "", range: "20 / 60 ft.", kind: "rs", damage: [{dice: "2D8+1", type: ""}]}).npc.action[0].attack,
		{...sting.action[0].attack, kind: "rs", toHit: -1, reach: null, range: "20/60", damage: [{dice: "2d8 + 1", type: ""}]});
	const {errors, npc} = change({toHit: "many", reach: "-1", range: "far", damage: [{dice: "1d4 + 3", type: ""}, {dice: "2x6", type: ""}]});
	assert.deepEqual(Object.keys(errors).map(k => k.split("-")[1]).sort(), ["dice1", "range", "reach", "toHit"]);
	assert.match(Object.values(errors).join(), /The damage is dice such as 1d8 \+ 3/);
	assert.deepEqual(npc.action, []);

	// While the DM types, the stat block shows the last valid state of the attack.
	const start = npcForm(sting);
	const valid = new Map();
	npcOf(start, sting, start, valid);
	const typing = {...start, action: [{...start.action[0], attack: {...start.action[0].attack, damage: [{dice: "2d", type: "cold"}]}}]};
	assert.deepEqual(npcOf(typing, sting, start, valid).npc.action, sting.action);
});

test("an attack becomes free text with the same sentence, and free text becomes an attack", () => {
	const form = npcForm(imp);
	const attack = form.action.find(x => x.attack);
	assert.ok(attack, "the copy reads the sentence into fields");
	const start = npcForm(imp);
	const at = start.action.findIndex(x => x.attack);
	const asText = toText(start.action[at], "2014");
	assert.equal(asText.attack, null);
	assert.equal(asText.id, start.action[at].id);
	const {npc} = npcOf({...start, action: start.action.with(at, asText)}, imp, start);
	assert.deepEqual([npc.action[at].attack, npcStat(npc)], [undefined, npcStat(imp)], "the stat block does not change");
	assert.deepEqual(toAttack("action", asText, start).attack, attack.attack);
	// The stat block shows tidy dice, so the free text has them too.
	const typed = {...start.action[at], name: "", attack: {...start.action[at].attack, damage: [{dice: "2d6+3", type: "cold"}]}};
	assert.match(toText(typed, "2014").text, /10 \(\[2d6 \+ 3\]\) cold damage/);

	const other = toAttack("action", {...entryForm(), name: "Shove", text: "The target falls."}, {str: "18", cr: "5"});
	assert.deepEqual([other.attack, other.text], [{kind: "mw", toHit: "+7", reach: "5", range: "", target: "", damage: [{dice: "1d6 + 4", type: "slashing"}]}, "The target falls."], "the text is not lost");
	assert.equal(toAttack("action", entryForm(), {str: "8", cr: ""}).attack.damage[0].dice, "1d6 - 1");
});

test("the choices, the bonus of a new skill, and the name of a duplicate", () => {
	assert.deepEqual([sizeChoices("M,S").at(-1), sizeChoices("").length], [["M,S", "Medium / Small"], 6]);
	assert.deepEqual([crChoices("").length, crChoices("50").at(-1)], [34, "50"]);
	assert.deepEqual([skillBonus({dex: "17", cr: "5"}, "stealth"), skillBonus({dex: "x", cr: ""}, "stealth")], ["+6", "+2"]);
	assert.deepEqual([nextName("Mira", ["Mira"], 80), nextName("Mira (2)", ["Mira", "Mira (2)"], 80), nextName("x".repeat(80), [], 80).length], ["Mira (2)", "Mira (3)", 80]);
});
