// The forms of a familiar that the list of companions starts with, on real data.
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
import {test} from "node:test";
import assert from "node:assert/strict";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {newCharacter} from "../../shared/character.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {rowMatches} from "../../client/src/lib/filter-logic.js";
import {decodeMonsterList, familiarForms, familiarPreset, monsterRow} from "../../client/src/lib/monster-list.js";

const dir = process.env.FIVETOOLS_DIR;
const opts = {skip: dir ? false : "FIVETOOLS_DIR is not set"};
let idx, monsters;

test("load data", opts, async () => {
	const res = await buildCompendium(new DataLoader({dir}), []);
	idx = createIndex(JSON.parse(res.json));
	monsters = decodeMonsterList(JSON.parse(res.monsterList.json));
});

for (const [ruleset, book] of [["2014", "phb"], ["2024", "xphb"]]) test(`${ruleset}: every form that the spell and Pact of the Chain name is in the list`, opts, () => {
	const linked = entity => [...JSON.stringify(entity.entries).matchAll(/\{@creature ([^}|]+)(?:\|([^}|]*))?/g)].map(([, name, source]) => `${name}|${source || "mm"}`.toLowerCase());
	const formsOf = pools => {
		const warlock = {...newCharacter({ruleset}), levels: Array.from({length: 3}, () => ({class: `warlock|${book}`, hp: null})), pools};
		const forms = familiarForms(evaluate(warlock, idx).features);
		const preset = familiarPreset(ruleset, forms);
		return new Set(monsters.filter(m => rowMatches(monsterRow(m, forms), preset, {}, "and")).map(m => m.k));
	};
	const spell = linked(idx.spells.get(`find familiar|${book}`));
	const pact = linked(idx.optionalfeatures.get(`pact of the chain|${book}`));
	assert.ok(spell.length > 5 && pact.length > 3);
	const plain = formsOf({});
	assert.deepEqual(spell.filter(key => !plain.has(key)), []);
	assert.ok(!plain.has(`adult red dragon|${ruleset === "2024" ? "xmm" : "mm"}`));
	const chain = formsOf({"extra:options": [`pact of the chain|${book}`]});
	assert.deepEqual([...spell, ...pact].filter(key => !chain.has(key)), []);
});
