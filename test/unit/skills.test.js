// The skills of a character: the standard ones, the ones of a homebrew book, and a book that changes the standard list.
import {test} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers.mjs";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {variantsIn} from "../../shared/engine/skills.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {SKILLS} from "../../shared/util.js";
import {exportFoundryActor} from "../../shared/foundry.js";
import {newCharacter} from "../../shared/character.js";

async function withBrew (data, source) {
	const {dir} = await fixtureIndex();
	const res = await buildCompendium(new DataLoader({dir}), [{id: "b1", name: "Brew", data: {_meta: {sources: [{json: source}], edition: "one"}, ...data}}], () => {});
	return createIndex(JSON.parse(res.json));
}
const race = (source, skill) => ({name: "Walker", source, edition: "one", size: ["M"], speed: 30, skillProficiencies: [{[skill]: true}], entries: ["x"]});
const walker = (source, over = {}) => ({
	...newCharacter({name: "W"}), species: {key: `walker|${source.toLowerCase()}`}, levels: [{class: "fighter|tst", hp: 10}],
	abilities: {method: "manual", base: {str: 10, dex: 10, con: 10, int: 16, wis: 8, cha: 10}}, ...over,
});

const skillsOf = sheet => Object.keys(sheet.skills);

test("a skill of a homebrew book counts when the character has it, with the ability of the book", async () => {
	const idx = await withBrew({skill: [{name: "Star Charts", source: "SkBook", ability: "int", entries: ["x"]}], race: [race("SkBook", "star charts|skbook")]}, "SkBook");
	const {sheet, warnings} = evaluate(walker("SkBook"), idx);
	assert.deepEqual([sheet.skills["star charts"].ability, sheet.skills["star charts"].total], ["int", 5]);
	assert.equal(warnings.filter(w => w.key === "warn.data").length, 0);
	assert.ok(skillsOf(sheet).includes("history"));
	// Another character does not get it.
	assert.equal(evaluate(walker("nobody"), idx).sheet.skills["star charts"], undefined);
	// Foundry has no place for it.
	const char = walker("SkBook");
	const actor = exportFoundryActor(char, evaluate(char, idx), idx);
	assert.equal(JSON.stringify(actor.system.skills).includes("star"), false);
});

const LOTR = [["Old Lore", "int"], ["Riddle", "int"], ["Explore", "wis"], ["Hunting", "wis"], ["Travel", "wis"]].map(([name, ability]) => ({name, source: "TLotRR", ability, entries: ["x"]}));
const ringData = skillProficiencies => withBrew({skill: LOTR, race: [{...race("TLotRR", "x"), skillProficiencies}]}, "TLotRR");
const VARIANT = {sourcePolicy: {mode: "all", list: [], variants: {skills: "tlotrr"}}};
const proficient = ({sheet}) => Object.entries(sheet.skills).filter(([, v]) => v.prof).map(([k]) => k);

test("without the variant, the skills of the book count as the standard skills that they replace", async () => {
	const idx = await ringData([{"old lore|tlotrr": true, "travel|tlotrr": true, "riddle|tlotrr": true}]);
	const res = evaluate(walker("TLotRR", {levels: []}), idx);
	assert.deepEqual(proficient(res), ["history", "riddle", "survival"]);
	assert.equal(res.sheet.skills.medicine.ability, "wis");
	assert.deepEqual(skillsOf(res.sheet).filter(s => !SKILLS[s]), ["riddle"], "a new skill shows only with a proficiency");
	const options = evaluate(walker("TLotRR", {levels: []}), await ringData([{choose: {from: ["explore|tlotrr", "hunting|tlotrr", "stealth"], count: 1}}])).choices.find(c => c.labelKey === "choice.skills").options;
	assert.deepEqual(options.map(o => o.value), ["survival", "stealth"]);
	assert.deepEqual(variantsIn(idx.skills), ["tlotrr"]);
	assert.deepEqual(variantsIn((await fixtureIndex()).idx.skills), []);
});

test("the variant of the party counts for every character, also for one of another book", async () => {
	const idx = await ringData([{history: true, survival: true, arcana: true}]);
	const hero = walker("TLotRR");
	const {sheet, choices} = evaluate(hero, idx, VARIANT);
	const names = skillsOf(sheet);
	for (const gone of ["arcana", "history", "religion", "survival"]) assert.ok(!names.includes(gone), gone);
	for (const s of LOTR) assert.ok(names.includes(s.name.toLowerCase()), s.name);
	assert.equal(sheet.skills["old lore"].total, 5, "a grant of History gives Old Lore");
	assert.equal(sheet.skills.medicine.ability, "int");
	// Three skills replace Survival, and nothing replaces Arcana: the player chooses.
	const instead = choices.filter(c => c.id.includes(":instead:"));
	assert.deepEqual(instead.map(c => c.options.length), [3, names.length]);
	const chosen = evaluate({...hero, choices: {[instead[0].id]: ["hunting"]}}, idx, VARIANT);
	assert.equal(chosen.sheet.skills.hunting.prof, 1);
	const other = skillsOf(evaluate(walker("nobody"), idx, VARIANT).sheet);
	assert.deepEqual(other, names);
	// Without the book, the variant changes nothing.
	assert.deepEqual(skillsOf(evaluate(walker("nobody"), (await fixtureIndex()).idx, VARIANT).sheet), Object.keys(SKILLS));
});

test("an answer and a modifier stay when the DM changes the variant", async () => {
	const idx = await ringData([{choose: {from: ["old lore|tlotrr", "stealth"], count: 1}}]);
	const hero = walker("TLotRR", {levels: [], customModifiers: [{id: "m", target: "skill.history", value: 2}]});
	const {id} = evaluate(hero, idx).choices.find(c => c.labelKey === "choice.skills");
	const before = {...hero, choices: {[id]: ["history"]}};
	assert.deepEqual(proficient(evaluate(before, idx)), ["history"]);
	const on = evaluate(before, idx, VARIANT);
	assert.deepEqual(proficient(on), ["old lore"]);
	assert.equal(on.sheet.skills["old lore"].total, 7);
	assert.deepEqual(proficient(evaluate({...hero, choices: {[id]: ["old lore"]}}, idx)), ["history"]);
});

test("a name of the data that is no skill name does not become one", async () => {
	const idx = await withBrew({skill: [{name: "__proto__", source: "SkBook", ability: "int"}, {name: "constructor", source: "SkBook", ability: "nope"}, {name: 7, source: "SkBook"}], race: [race("SkBook", "stealth")]}, "SkBook");
	const {sheet} = evaluate(walker("SkBook"), idx);
	assert.deepEqual(skillsOf(sheet).filter(s => !(s in SKILLS)), []);
});
