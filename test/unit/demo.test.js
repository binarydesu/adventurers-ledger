// The invented data of the demo of the hosted edition (client/demo).
import test from "node:test";
import assert from "node:assert/strict";
import {demoRules} from "../../client/demo/rules.mjs";
import {demoFiles, demoStart} from "../../client/demo/start.mjs";
import {DemoDb} from "../../client/src/backend/static/db.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {validateCharacter} from "../../shared/character.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {randomCharacter} from "../../shared/engine/random-character.js";

const RULES = demoRules();
const loader = {
	loadJson: async file => (RULES[file] ? structuredClone(RULES[file]) : null),
	loadIndexed: async (dir, index = "index.json") => Object.values(RULES[`${dir}/${index}`] || {}).map(file => structuredClone(RULES[`${dir}/${file}`])),
};
const built = await buildCompendium(loader);
const idx = createIndex(built.bundle);
const START = await demoStart(RULES);
const docs = kind => START.filter(r => r.key.startsWith(`${kind}/`)).map(r => r.doc);

test("demo: the data build finds nothing wrong and nothing missing", () => {
	assert.deepEqual(built.warnings, []);
	assert.deepEqual(built.bundle.meta.missing, [], "no notice about the format of the data");
	assert.equal(built.report.official.total, 0);
	assert.ok(built.monsterIndex.length >= 6);
	const {tables} = JSON.parse(built.gameTables.json);
	for (const name of ["xp", "budget", "itemsByTier", "loot"]) assert.ok(tables[name], name);
});

test("demo: each reference leads to an entry", () => {
	const text = JSON.stringify(RULES);
	const known = new Set([...idx.items.keys(), ...idx.baseitems.keys(), ...idx.spells.keys(), ...idx.feats.keys()]);
	const refs = new Set([...text.matchAll(/"([a-z][a-z' -]*\|demo)(?:#c)?"/g)].map(m => m[1]));
	assert.ok(refs.size > 40);
	assert.deepEqual([...refs].filter(ref => !known.has(ref)), []);
	assert.deepEqual([...text.matchAll(/\{@(?:spell|item) ([^}]+)\}/g)].map(m => m[1].toLowerCase()).filter(ref => !known.has(ref)), []);
});

test("demo: every class gives a complete character in both rules versions", () => {
	for (const ruleset of ["2024", "2014"]) {
		const source = `demo${ruleset.slice(2)}`;
		for (const cls of [...idx.classes.values()].filter(c => c.source.toLowerCase() === source)) {
			for (const level of [1, 5, 20]) {
				const result = evaluate(randomCharacter(idx, {ruleset, level, classKey: `${cls.name}|${source}`}), idx);
				assert.deepEqual([result.pending, result.warnings], [0, []], `${cls.name} ${level} (${ruleset})`);
				assert.ok(result.sheet.attacks.length > 1);
			}
		}
	}
});

test("demo: it starts with two finished characters and one party with a fight", () => {
	const [party, ...others] = docs("parties");
	assert.equal(others.length, 0);
	const characters = docs("characters");
	assert.deepEqual(characters.map(c => c.id).sort(), ["demo-mara", "demo-wick"]);
	assert.deepEqual(party.members.map(m => m.characterId).sort(), ["demo-mara", "demo-wick"]);
	for (const {data, summary, partyId} of characters) {
		validateCharacter(structuredClone(data));
		const {sheet, pending, warnings} = evaluate(data, idx);
		assert.deepEqual([pending, warnings, partyId], [0, [], party.id], data.name);
		assert.equal(summary.hpMax, sheet.hp.max);
		assert.ok(data.state.hp.current > 0 && data.state.hp.current < sheet.hp.max);
	}
	const monsters = new Set(built.monsterIndex.map(m => m.k));
	assert.ok(party.initiative.started && party.initiative.combatants.filter(c => c.characterId).length === 2);
	for (const key of [...party.initiative.combatants.filter(c => c.kind === "npc").map(c => c.monsterKey), ...party.encounters.flatMap(e => e.monsters.map(m => m.key))]) assert.ok(monsters.has(key), key);
	assert.ok(party.notes.length && party.clocks.length && party.treasury.items.every(i => idx.items.has(i.key)));
});

test("demo: no address and no source of a real book", async () => {
	const files = await demoFiles();
	assert.ok(Object.keys(files).every(name => name.startsWith("demo/")));
	const text = Object.values(files).join("\n");
	assert.doesNotMatch(text, /https?:|5etools|dungeons|dragons|wizards of|beholder|mind flayer|githyanki|faer/i);
	// The app looks for the conditions, the actions and the tables under these ids. Nothing else has them.
	for (const [name, data] of Object.entries(RULES)) {
		if (["conditionsdiseases.json", "actions.json", "loot.json"].includes(name)) continue;
		assert.doesNotMatch(JSON.stringify(data), /"source":"(?!DEMO(?:14|24)?")/, name);
	}
});

test("demo: the documents wait for the start, and nothing is kept", async () => {
	const load = async () => structuredClone(START);
	const db = new DemoDb(load);
	const {rev, rows} = await db.changes(0);
	assert.equal(rows.length, START.length);
	assert.equal(await db.commit(rev, [{key: "characters/demo-mara"}]), rev + 1);
	assert.equal((await db.changes(rev)).rows.length, 1);
	assert.ok((await new DemoDb(load).changes(0)).rows.every(r => r.doc), "the next start has everything again");
	await assert.rejects(new DemoDb(async () => {
		throw new Error("no answer");
	}).changes(0), /no answer/);
});
