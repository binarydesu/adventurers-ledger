// The form of an NPC: the fields of a copy, a change of one field, and the errors at the fields.
import {test} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {computedTexts, crChoices, entryForm, isChanged, nextName, npcForm, npcOf, overwrite, ownCount, sizeChoices, takeBack, toAttack, toText} from "../../client/src/lib/npc-form.js";
import {emptyNpc, npcFromStat, npcStat, parseNpc} from "../../shared/npc/npc.js";
import {takeSteps} from "../../shared/npc/sidekick.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {sidekickData, sidekickKey} from "../fixtures/sidekick-fixtures.mjs";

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
	assert.deepEqual([form.kind, form.tags, form.size, form.cr, form.ac, form.dice, form.own, form.walk, form.fly, form.swim, form.hover, form.dex, form.resist],
		["fiend", "devil", "T", "1", "13", "3", {}, "20", "40", "", true, "17", "cold; fire from nonmagical attacks"]);
});

test("each field changes its value and nothing else", () => {
	const {npc, errors} = edit(imp, {
		name: " Snik ", size: "M,S", kind: "Humanoid", tags: "elf, wizard", cr: "1/2", ac: "15 (leather armor, shield)", walk: "30", fly: "", hover: false, str: "18",
		own: {hp: "27", hpDice: "6d8", "save.dex": "5", "save.wis": "+2 plus PB", "skill.stealth": "7", "skill.arcana": "−1", passive: "", initiative: "−2", pb: "3"},
		skills: [{key: "stealth", level: 2}, {key: "arcana", level: 1}], ruleset: "2024",
		senses: "darkvision 60 ft., blindsight 10 ft.", languages: "Common, telepathy 1,000 ft.", resist: "Fire; damage at night",
	});
	assert.deepEqual(errors, {});
	assert.deepEqual(npc, parseNpc({
		...imp, name: "Snik", size: ["M", "S"], type: {type: "Humanoid", tags: ["elf", "wizard"]}, cr: "1/2", ac: [{ac: 15, from: ["leather armor", "shield"]}], hp: {average: 27, formula: "6d8"},
		speed: {walk: 30, fly: 0, swim: 0, climb: 0, burrow: 0}, str: 18, save: {dex: "+5", wis: "+2 plus PB"}, skill: {stealth: "+7", arcana: "-1"}, ruleset: "2024", pb: 3, initiative: -2,
		prof: {save: {}, skill: {stealth: 2, arcana: 1}, initiative: 0}, own: ["hp", "hpDice", "save.dex", "save.wis", "skill.stealth", "skill.arcana", "passive", "initiative", "pb"],
		senses: ["darkvision 60 ft.", "blindsight 10 ft."], passive: null, languages: ["Common", "telepathy 1,000 ft."], resist: ["fire", {special: "damage at night"}],
	}));
	assert.deepEqual(edit(imp, {own: {hp: "10", hpDice: "as many as its owner"}}).npc.hp, {average: 10, special: "as many as its owner"});
	assert.deepEqual([edit(imp, {cr: ""}).npc.cr, edit(imp, {ac: ""}).npc.ac], [null, []]);
});

test("a wrong field has a message, and the preview keeps the stored value", () => {
	const {npc, errors} = edit(imp, {name: "", str: "abc", dex: "", fly: "fast", dice: "0", skills: [{key: "stealth", level: 1}], senses: "x".repeat(201), own: {hp: "-3", passive: "120", "skill.stealth": "", "save.wis": "x".repeat(21), "save.dex": "4", pb: "x"}});
	assert.deepEqual(Object.keys(errors).sort(), ["dex", "dice", "fly", "hp", "name", "passive", "pb", "save.wis", "senses", "skill.stealth", "str"]);
	assert.match(errors.name, /name is missing/);
	assert.match(errors.str, /whole number from 0 to 99/);
	assert.match(errors.dice, /number of hit dice must be/);
	assert.deepEqual([npc.name, npc.str, npc.hp, npc.save, npc.own], [imp.name, 6, imp.hp, {dex: "+4"}, ["save.dex"]]);
});

test("a line that the stat block cuts is too long for the form", () => {
	const line = (part, n) => Array.from({length: n}, (_, i) => `${part} ${i}`).join("; ");
	const {npc, errors} = edit(imp, {ac: `15 (${Array(9).fill("a long name of an armor").join(", ")})`, resist: line("damage from a very long list of things", 12)});
	assert.deepEqual(Object.keys(errors).sort(), ["ac", "resist"]);
	assert.match(errors.ac, /at most 200 characters/);
	assert.match(errors.resist, /at most 400 characters/);
	assert.deepEqual([npc.ac, npc.resist], [imp.ac, imp.resist]);
	const most = edit(imp, {resist: line("damage from a very long list of things", 9)});
	assert.deepEqual([most.errors, npcForm(most.npc).resist], [{}, npcForm(most.npc).resist]);
	assert.equal(npcStat(most.npc).resist.length < 400, true);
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

	const other = toAttack("action", {...entryForm(), name: "Shove", text: "The target falls."}, {str: 18, pb: 3});
	assert.deepEqual([other.attack, other.text], [{kind: "mw", toHit: "+7", reach: "5", range: "", target: "", damage: [{dice: "1d6 + 4", type: "slashing"}]}, "The target falls."], "the text is not lost");
	assert.equal(toAttack("action", entryForm(), {str: 8, pb: 2}).attack.damage[0].dice, "1d6 - 1");
});

test("a change of a score changes each computed value, and an overwritten one goes back", () => {
	const base = emptyNpc("2014");
	const start = npcForm(base);
	assert.deepEqual(start.own, {});
	const texts = form => {
		const {npc, errors} = npcOf(form, base, start);
		assert.deepEqual(errors, form.name ? {} : {name: "The name is missing"});
		return computedTexts(npc);
	};
	assert.deepEqual([texts(start)["save.str"], texts(start).passive], ["+0", "10"]);
	let form = {...start, name: "Mira", cr: "5", dex: "8", wis: "14", con: "12", dice: "4", saves: ["dex"], skills: [{key: "perception", level: 2}, {key: "stealth", level: 1}]};
	const all = {pb: "+3", "save.str": "+0", "save.dex": "+2", "save.con": "+1", "save.int": "+0", "save.wis": "+2", "save.cha": "+0", "skill.perception": "+8", "skill.stealth": "+2", initiative: "−1", passive: "18", hpDice: "4d8 + 4", hp: "22"};
	assert.deepEqual(texts(form), all);
	form = {...form, ...overwrite(form, "save.dex", "9")};
	form = {...form, ...overwrite(form, "hpDice", "6d10")};
	assert.deepEqual([form.dice, ownCount(form)], ["6", 2]);
	form = {...form, dex: "20", con: "20"};
	assert.deepEqual([texts(form)["save.dex"], texts(form)["skill.stealth"], texts(form).hp], ["+9", "+8", "33"]);
	form = {...form, ...takeBack(form, "save.dex")};
	form = {...form, ...takeBack(form, "hpDice")};
	assert.deepEqual([texts(form)["save.dex"], texts(form).hpDice, form.own], ["+8", "6d8 + 30", {}]);
	const twice = {...form, ...overwrite({...form, ...overwrite(form, "pb", "4")}, "hp", "1")};
	assert.equal(isChanged(twice, {...form, ...overwrite({...form, ...overwrite(form, "hp", "1")}, "pb", "4")}), false, "the order of the changes does not count");
});

test("the choices, and the name of a duplicate", () => {
	assert.deepEqual([sizeChoices("M,S").at(-1), sizeChoices("").length], [["M,S", "Medium / Small"], 6]);
	assert.deepEqual([crChoices("").length, crChoices("50").at(-1)], [34, "50"]);
	assert.deepEqual([nextName("Mira", ["Mira"], 80), nextName("Mira (2)", ["Mira", "Mira (2)"], 80), nextName("x".repeat(80), [], 80).length], ["Mira (2)", "Mira (3)", 80]);
});

test("the levels of a sidekick go into the form as a change that is not stored yet", async () => {
	const {res} = await fixtureIndex();
	const idx = createIndex(sidekickData("TSK"));
	const cls = idx.classes.get(sidekickKey("TSK"));
	const goblin = npcFromStat(res.monsterStats.find(s => s.k === "test goblin|tst"), {ruleset: "2014"});
	const attack = {kind: "mw", toHit: 4, reach: 5, damage: [{dice: "1d4 + 2", type: "piercing"}], extra: []};
	for (const npc of [goblin, parseNpc({...emptyNpc("2024"), name: "Tib", dex: 14, action: [{name: "Knife", attack}]}), parseNpc({name: "Odd", own: ["hp", "hpDice", "save.dex"], hp: {average: 9, special: "half of its master"}, save: {dex: "+2 plus PB"}})]) {
		const start = npcForm(npc);
		const next = takeSteps(npc, {idx, cls, to: 5, answers: {levels: {4: {"0-0": ["dex", "con"]}}, attacks: {"action.0": "none"}}}).npc;
		const form = npcForm(next);
		assert.deepEqual(npcOf(form, npc, start), {npc: next, errors: {}}, npc.name);
		assert.ok(isChanged(form, start));
		// The computed values follow the level, and not the challenge rating.
		const stronger = npcOf({...form, cr: "20", con: "20"}, npc, start).npc;
		assert.equal(stronger.pb, 3);
	}
});
