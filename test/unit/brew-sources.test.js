// Every entry of a homebrew file stands under a source of this file, whatever its fields say.
import test from "node:test";
import assert from "node:assert/strict";
import {tempDir} from "../helpers/helpers.mjs";
import {writeFixtures} from "../fixtures/make-fixtures.mjs";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter} from "../../shared/character.js";
import {nextTrail} from "../../client/src/lib/ref-trail.js";

const dir = await writeFixtures(await tempDir("ledger-brew-sources-"));
const build = async (data, contentPolicy = null) => JSON.parse((await buildCompendium(new DataLoader({dir}), [{id: "b1", name: "Own Book", data: {_meta: {sources: [{json: "OWN", full: "Own Book"}, {json: "OWN2", full: "Second Own Book"}]}, ...data}}], () => {}, {contentPolicy})).json);
const mod = {source: {mode: "replaceTxt", replace: "OWN", with: "TST"}, _: {mode: "setProp", prop: "source", value: "TST"}};
const copied = (name, extra = {}) => ({name, source: "OWN", _copy: {name: "Riderfolk", source: "OWN", _mod: mod}, ...extra});

const data = {
	feat: [
		{name: "Riderfolk", source: "OWN", entries: ["x"]}, copied("Copied Feat"), {...copied("Marked Feat"), _copy: {name: "Riderfolk", source: "OWN", _mod: {_: {mode: "setProp", prop: "_brew", value: ""}}}},
		{name: "Many", source: "OWN", entries: ["x"], _versions: [{name: "Many; One", source: "TST"}, {name: "Many; Two", source: "OWN2"}, {name: "Many; Three", source: "OWN", _brew: null}]},
	],
	race: [{name: "Riderfolk", source: "OWN", size: ["M"], speed: 30, entries: [], subraces: [{name: "Hill", source: "TST"}, {name: "Dale", source: "OWN2"}, {name: "Lake"}], _versions: [{name: "Riderfolk; Old", source: "TST"}]}],
	magicvariant: [{name: "Own Form", source: "OWN", type: "GV|DMG", requires: [{weapon: true}], inherits: {namePrefix: "Own ", source: "OWN"}}, {name: "Second Form", source: "OWN", _copy: {name: "Own Form", source: "OWN", _mod: mod}}, {name: "+1 Weapon", source: "OWN", type: "GV|DMG", requires: [{weapon: true}], inherits: {namePrefix: "False ", source: "TST"}}],
};
const names = ["Copied Feat", "Marked Feat", "Many; One", "Many; Two", "Many; Three", "Riderfolk (Hill)", "Riderfolk (Dale)", "Riderfolk (Lake)", "Riderfolk; Old", "Own Form", "Second Form"];
const found = bundle => Object.fromEntries(["feat", "race", "subrace", "magicvariant"].flatMap(kind => bundle[kind]).filter(e => names.includes(e.name)).map(e => [e.name, e]));

test("a copy, a version and a subrace of homebrew keep a source of their file", async () => {
	const all = found(await build(data));
	assert.deepEqual(Object.keys(all).sort(), [...names].sort());
	for (const [name, e] of Object.entries(all)) {
		assert.equal(e._brew, "b1", name);
		assert.match(e.source, /^OWN2?$/, name);
	}
	assert.equal(all["Many; Two"].source, "OWN2", "a second source of the file stays");
	assert.equal(all["Riderfolk (Dale)"].source, "OWN2");
	assert.equal(all["Own Form"].inherits.source, "OWN");
	assert.equal(all["Second Form"].inherits.source, "OWN");
});

test("a magic variant of homebrew never replaces an official one", async () => {
	assert.equal(createIndex(await build(data)).magicvariants.get("+1 weapon|tst")._brew, undefined);
});

test("the block of the sources of a file reaches all its entries", async () => {
	const bundle = await build(data, {mode: "blacklist", sources: ["OWN", "OWN2"], entities: []});
	assert.deepEqual(found(bundle), {});
	assert.ok(bundle.feat.length > 0, "the official feats stay");
});

test("an entry gives only a sensible number of feats", async () => {
	const bundle = await build({
		background: [{name: "Greedy", source: "OWN", entries: [], feats: [{any: 1e9}]}],
		optionalfeature: [{name: "Greedy Option", source: "OWN", featureType: ["EI"], entries: [], featProgression: [{name: "Feat", category: ["O"], progression: {"*": 1e9}}]}],
	});
	const char = {...newCharacter({name: "A"}), ruleset: "2024", background: {key: "greedy|own"}, levels: [{class: "fighter|tst", hp: null}], pools: {"extra:options": ["greedy option|own"]}};
	const feats = evaluate(char, createIndex(bundle)).choices.filter(c => c.kind === "feat").map(c => c.id);
	assert.equal(feats.filter(id => id.startsWith("extra:greedy-option")).length, 20);
	assert.ok(feats.filter(id => id.startsWith("bg:")).length <= 20);
});

test("the text of a feature that names itself ends", () => {
	const [a, b] = [{name: "A"}, {name: "B"}];
	assert.deepEqual(nextTrail([], a), [a]);
	assert.deepEqual(nextTrail([a], b), [a, b]);
	assert.equal(nextTrail([a, b], a), null);
	let trail = [];
	for (let n = 0; trail && n < 50; n++) trail = nextTrail(trail, {name: String(n)});
	assert.equal(trail, null);
});
