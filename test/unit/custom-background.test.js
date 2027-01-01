// The custom background by the 2014 rules and by the 2024 rules.
import assert from "node:assert/strict";
import {test} from "node:test";
import {newCharacter} from "../../shared/character.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {fixtureIndex} from "../helpers/helpers.mjs";

/** The fixtures, with the entry that the data of 2014 has for its custom background. */
async function data () {
	const {dir} = await fixtureIndex();
	const bundle = JSON.parse((await buildCompendium(new DataLoader({dir}), [], () => {})).json);
	bundle.background.push({name: "Custom Background", source: "PHB", skillProficiencies: [{any: 2}], entries: ["Invented."]});
	return createIndex(bundle);
}

const hero = (ruleset, source) => ({...newCharacter({ruleset, name: "Own Past"}), background: {key: `custom background|${source}`}});
const counts = (res, part) => res.choices.filter(c => c.id.startsWith("bg:") && c.id.includes(part)).map(c => c.count ?? 1);

test("custom background: 2014 gives two skills and two tools or languages, and no ability increase", async () => {
	const res = evaluate(hero("2014", "phb"), await data());
	assert.deepEqual(counts(res, "skill"), [2]);
	assert.deepEqual(counts(res, "stl"), [2], "skills, tools or languages");
	assert.deepEqual(counts(res, "tool"), []);
	assert.ok(!res.choices.some(c => c.id.startsWith("bg:") && (c.type === "ability" || c.type === "asi" || c.id.includes("ability"))));
});

test("custom background: 2024 gives two skills, one tool, an ability increase and an origin feat", async () => {
	const res = evaluate(hero("2024", "xdmg"), await data());
	assert.deepEqual(counts(res, "skill"), [2]);
	assert.deepEqual(counts(res, "tool"), [1]);
	assert.ok(res.choices.some(c => c.id.startsWith("bg:") && c.id.includes("ability")), "an ability increase");
	assert.ok(res.choices.some(c => c.id.startsWith("bg:") && c.id.includes("feat")), "a feat");
});

test("a Choice between kinds names only the kinds that it offers", async () => {
	const idx = await data();
	const label = (ruleset, source) => evaluate(hero(ruleset, source), idx).choices.find(c => c.id === "bg:stl:0")?.labelKey;
	assert.equal(label("2014", "phb"), "choice.toolLanguage");
});
