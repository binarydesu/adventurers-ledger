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
