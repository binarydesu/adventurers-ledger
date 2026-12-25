// The skills of a character: the standard ones, the ones of a homebrew book, and a book that changes the standard list.
import {test} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers.mjs";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex} from "../../shared/engine/data-index.js";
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

test("a book that replaces standard skills: Old Lore in the place of History, and Medicine with Intelligence", async () => {
	const skill = [["Old Lore", "int"], ["Riddle", "int"], ["Explore", "wis"], ["Hunting", "wis"], ["Travel", "wis"]].map(([name, ability]) => ({name, source: "TLotRR", ability, entries: ["x"]}));
	const idx = await withBrew({skill, race: [race("TLotRR", "history")]}, "TLotRR");
	const {sheet} = evaluate(walker("TLotRR", {levels: []}), idx);
	const names = skillsOf(sheet);
	for (const gone of ["arcana", "history", "religion", "survival"]) assert.ok(!names.includes(gone), gone);
	for (const s of skill) assert.ok(names.includes(s.name.toLowerCase()), s.name);
	assert.equal(sheet.skills["old lore"].total, 5, "a grant of History gives Old Lore");
	assert.equal(sheet.skills.medicine.ability, "int");
	// The class decides about the setting: a Fighter of the fixtures has the standard skills.
	const usual = skillsOf(evaluate(walker("nobody"), idx).sheet);
	assert.ok(usual.includes("history") && !usual.includes("riddle"));
});

test("a name of the data that is no skill name does not become one", async () => {
	const idx = await withBrew({skill: [{name: "__proto__", source: "SkBook", ability: "int"}, {name: "constructor", source: "SkBook", ability: "nope"}, {name: 7, source: "SkBook"}], race: [race("SkBook", "stealth")]}, "SkBook");
	const {sheet} = evaluate(walker("SkBook"), idx);
	assert.deepEqual(skillsOf(sheet).filter(s => !(s in SKILLS)), []);
});
