import {test} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers.mjs";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";

const brew = (id, source, feats) => ({id, name: `Brew ${id}`, data: {_meta: {sources: [{json: source, full: source}]}, feat: feats}});

test("homebrew that claims an official source is ignored at build time", async () => {
	const {dir} = await fixtureIndex();
	const evil = brew("b1", "PHB", [{name: "Tough", source: "PHB", entries: ["replaced"]}]);
	const evil2 = brew("b2", "TST", [{name: "Tough", source: "TST", entries: ["replaced"]}]);
	const good = brew("b3", "MyBrew", [{name: "Lucky Charm", source: "MyBrew", entries: ["ok"]}, {name: "Sneaky", source: "TST", entries: ["foreign source"]}]);
	const res = await buildCompendium(new DataLoader({dir}), [evil, evil2, good], () => {});
	const bundle = JSON.parse(res.json);
	const feats = bundle.feat.map(f => `${f.name}|${f.source}`.toLowerCase());
	assert.ok(feats.includes("lucky charm|mybrew"), "own-source brew entity is kept");
	assert.ok(!feats.includes("sneaky|tst"), "brew entity with a foreign source is dropped");
	const tough = bundle.feat.filter(f => f.name === "Tough");
	assert.ok(tough.every(f => !f._brew), "official Tough is never replaced by a brew");
	assert.ok(res.warnings.some(w => /b1|Brew b1/.test(w) || /PHB/i.test(w)));
	assert.ok(res.warnings.some(w => /tst/i.test(w)), "fixture source TST counts as official because it is in the loaded data");
});

const monster = (name, source, hp = 11) => ({name, source, size: ["M"], type: "beast", cr: "1", ac: [12], hp: {average: hp}, str: 10, dex: 10, con: 10, int: 2, wis: 10, cha: 5});

test("homebrew monsters follow the same source rule as other homebrew entries", async () => {
	const {dir} = await fixtureIndex();
	const own = {id: "b4", name: "Brew b4", data: {_meta: {sources: [{json: "MonBrew", full: "Monster Brew", abbreviation: "MB"}]}, monster: [monster("Moss Toad", "MonBrew"), monster("Mock Wolf", "TST", 99)]}};
	const res = await buildCompendium(new DataLoader({dir}), [own], () => {});
	const stats = new Map(res.monsterStats.map(m => [m.k, m]));
	assert.ok(stats.has("moss toad|monbrew"), "an own monster is served");
	assert.notEqual(stats.get("mock wolf|tst").hp, 99, "the official monster stays as it is");
	assert.equal(res.monsterIndex.filter(m => m.k === "mock wolf|tst").length, 1);
});

test("a source with monsters only is in the source list, so that it can be blocked", async () => {
	const {dir} = await fixtureIndex();
	const only = {id: "b5", name: "Brew b5", data: {_meta: {sources: [{json: "MonBrew", full: "Monster Brew", abbreviation: "MB"}]}, monster: [monster("Moss Toad", "MonBrew")]}};
	const open = await buildCompendium(new DataLoader({dir}), [only], () => {});
	const entry = JSON.parse(open.json).sources.find(s => s.id === "MonBrew");
	assert.deepEqual([entry?.name, entry?.group, entry?.monstersOnly, entry?.counts.monster], ["Monster Brew", "homebrew", true, 1]);
	assert.equal(JSON.parse(open.json).sources.find(s => s.id === "TST").monstersOnly, false);
	// A block hides its monsters and keeps the source in the list, so that it can be allowed again.
	const closed = await buildCompendium(new DataLoader({dir}), [only], () => {}, {contentPolicy: {mode: "blacklist", sources: ["monbrew"], entities: []}});
	assert.equal(closed.sources.find(s => s.id === "MonBrew")?.blocked, true);
	assert.ok(!closed.monsterIndex.some(m => m.k === "moss toad|monbrew"));
});

test("a source has a short name only where it is not the id", async () => {
	const {dir} = await fixtureIndex();
	const brew = {id: "b7", name: "Brew b7", data: {_meta: {sources: [{json: "MonBrew", full: "Monster Brew", abbreviation: "MB"}, {json: "PlainBrew", full: "Plain Brew"}]},
		feat: ["MonBrew", "PlainBrew"].map(source => ({name: "Test Leap", source, entries: ["x"]}))}};
	const {sources} = await buildCompendium(new DataLoader({dir}), [brew], () => {});
	const short = new Map(sources.map(s => [s.id, s.abbreviation]));
	assert.deepEqual(["MonBrew", "PlainBrew", "TST"].map(id => short.get(id)), ["MB", null, null]);
});

test("the age of a weapon stays in the data, the age of a species does not", async () => {
	const {dir} = await fixtureIndex();
	const gear = {id: "b6", name: "Brew b6", data: {_meta: {sources: [{json: "AgeBrew", full: "Age Brew"}]},
		baseitem: [{name: "Zap Rifle", source: "AgeBrew", type: "R", weapon: true, age: "futuristic"}],
		race: [{name: "Elder Folk", source: "AgeBrew", speed: 30, size: ["M"], age: {mature: 20, max: 700}}]}};
	const bundle = JSON.parse((await buildCompendium(new DataLoader({dir}), [gear], () => {})).json);
	assert.equal(bundle.baseitem.find(i => i.name === "Zap Rifle").age, "futuristic");
	assert.equal("age" in bundle.race.find(r => r.name === "Elder Folk"), false);
});

