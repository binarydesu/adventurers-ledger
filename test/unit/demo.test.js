// The data of the demo of the hosted edition (client/demo): the free rules for both versions, and a start that somebody made up.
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

/** Always the same "random" numbers from 1 to n. */
function sameNumbers (seed) {
	let x = seed;
	return n => {
		x = (x * 48271) % 2147483647;
		return 1 + (x % n);
	};
}

const RULES = demoRules();
const loader = {
	loadJson: async file => (RULES[file] ? structuredClone(RULES[file]) : null),
	loadIndexed: async (dir, index = "index.json") => Object.values(RULES[`${dir}/${index}`] || {}).map(file => structuredClone(RULES[`${dir}/${file}`])),
	loadStyles: async () => null,
};
const built = await buildCompendium(loader);
const idx = createIndex(built.bundle);
const START = await demoStart(RULES);
const docs = kind => START.filter(r => r.key.startsWith(`${kind}/`)).map(r => r.doc);

test("demo: the data build finds nothing wrong and nothing missing", () => {
	assert.deepEqual(built.warnings, []);
	assert.deepEqual(built.bundle.meta.missing, [], "no notice about the format of the data");
	assert.equal(built.report.official.total, 0);
	assert.ok(built.monsterIndex.length > 600);
	const {tables} = JSON.parse(built.gameTables.json);
	for (const name of ["xp", "budget", "itemsByTier", "loot"]) assert.ok(tables[name], name);
});

test("demo: each reference leads to an entry", () => {
	const text = JSON.stringify(RULES);
	const known = {
		spell: idx.spells, feat: idx.feats, item: new Map([...idx.items, ...idx.baseitems]),
		condition: new Map(built.bundle.condition.map(c => [`${c.name}|${c.source}`.toLowerCase(), c])),
	};
	const missing = [];
	let count = 0;
	for (const [, tag, ref] of text.matchAll(/\{@(spell|feat|item|condition) ([^}]+)\}/g)) {
		const [name, source = tag === "item" ? "dmg" : "phb"] = ref.toLowerCase().split("|");
		count++;
		if (!known[tag].has(`${name}|${source || "phb"}`)) missing.push(`${tag} ${ref}`);
	}
	assert.ok(count > 2000);
	assert.deepEqual([...new Set(missing)], []);
});

test("demo: every class gives a complete character in both rules versions", () => {
	for (const [ruleset, source] of [["2024", "xphb"], ["2014", "phb"]]) {
		const classes = [...idx.classes.values()].filter(c => c.source.toLowerCase() === source);
		assert.equal(classes.length, 12);
		for (const cls of classes) {
			for (const level of [1, 5, 20]) {
				const result = evaluate(randomCharacter(idx, {ruleset, level, classKey: `${cls.name}|${source}`, rand: sameNumbers(level)}), idx);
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

/** The lists that are not entries of the free rules: tables, templates and codes, and the invented lists of client/demo/extras.mjs. */
const NO_ENTRIES = new Set(["data", "itemProperty", "itemType", "magicvariant", "book", "name", "lifeClass", "lifeBackground", "lifeTrinket", "individual", "hoard", "gems", "artObjects", "magicItems"]);

test("demo: only the free rules, with the sources of the books", async () => {
	const files = await demoFiles();
	assert.ok(Object.keys(files).every(name => name.startsWith("demo/")));
	for (const [file, data] of Object.entries(RULES)) {
		for (const [list, entries] of Object.entries(data)) {
			if (!Array.isArray(entries) || NO_ENTRIES.has(list)) continue;
			assert.deepEqual(entries.filter(e => !e.srd && !e.srd52).map(e => e.name), [], `${file}, ${list}`);
		}
	}
	const text = Object.values(files).join("\n");
	assert.doesNotMatch(text, /https?:|5etools|open5e/i);
	const sources = new Set([...text.matchAll(/"source":"([^"]+)"/g)].map(m => m[1]));
	assert.deepEqual([...sources].sort(), ["DMG", "MM", "PHB", "XDMG", "XMM", "XPHB"]);
	// Well known parts of the books that the free rules do not have.
	const names = new Set(Object.values(RULES).flatMap(d => Object.values(d)).filter(Array.isArray).flat().map(e => String(e.name).toLowerCase()));
	for (const name of ["beholder", "mind flayer", "displacer beast", "battle master", "hexblade's curse", "tasha's hideous laughter", "great weapon master", "sharpshooter", "folk hero"]) assert.ok(!names.has(name), name);
	assert.deepEqual([RULES["spells/spells-phb.json"].spell.length, RULES["spells/spells-xphb.json"].spell.length], [319, 339]);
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
