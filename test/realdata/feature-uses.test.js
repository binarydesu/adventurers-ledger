// The counters of class features on real data, compared with the uses in the Foundry files of the same 5etools copy.
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
//   LIST=1 prints each difference.
import fs from "node:fs/promises";
import path from "node:path";
import {test} from "node:test";
import assert from "node:assert/strict";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter} from "../../shared/character.js";
import {SCORES, comparison, foundryUses} from "../helpers/foundry-uses.mjs";

const dir = process.env.FIVETOOLS_DIR;
const opts = {skip: dir ? false : "FIVETOOLS_DIR is not set"};
const lc = s => String(s ?? "").toLowerCase();

test("the counters from the text agree with the Foundry files", opts, async () => {
	const idx = createIndex(JSON.parse((await buildCompendium(new DataLoader({dir}), [])).json));
	const foundry = JSON.parse(await fs.readFile(path.join(dir, "data", "class", "foundry.json"), "utf8"));
	const {seen, add} = comparison();
	for (const entry of [...foundry.classFeature, ...foundry.subclassFeature]) {
		const cls = `${entry.className}|${entry.classSource || "PHB"}`.toLowerCase();
		if (!idx.classes.has(cls) || !foundryUses(entry, 2)) continue;
		const sub = entry.subclassShortName ? [...idx.subclasses.keys()].find(k => k === `${cls}|${lc(entry.subclassShortName)}|${lc(entry.subclassSource)}`) : null;
		if (entry.subclassShortName && !sub) continue;
		const char = {...newCharacter({ruleset: idx.classes.get(cls).edition === "one" ? "2024" : "2014"}), abilities: {method: "manual", base: SCORES}, levels: Array.from({length: entry.level}, () => ({class: cls, hp: null})), subclasses: sub ? {[cls]: sub} : {}};
		for (const c of evaluate(char, idx).choices.filter(c => c.id.includes(":ocf:"))) char.choices[c.id] = 1;
		const {sheet} = evaluate(char, idx);
		const want = foundryUses(entry, sheet.pb);
		const label = `${entry.name} (${entry.source}), level ${entry.level}`;
		const found = sheet.resources.find(r => r.origin.name === entry.name || r.name === entry.name);
		const isSpell = r => r.origin.spell && lc(JSON.stringify(idx.bundle[entry.subclassShortName ? "subclassFeature" : "classFeature"].find(f => f.name === entry.name && f.source === entry.source && f.level === entry.level)?.entries)).includes(`{@spell ${lc(r.name)}`);
		const hit = found || sheet.resources.find(isSpell);
		add(label, want, hit);
	}
	if (process.env.LIST) console.log(seen);
	assert.deepEqual(seen.different, []);
	assert.ok(seen.same > seen.none.length, `${seen.same} counters agree, ${seen.none.length} are missing:\n${seen.none.join("\n")}`);
});

test("the Psionic Energy Dice are the numbers of the text, in both rules", opts, async () => {
	const idx = createIndex(JSON.parse((await buildCompendium(new DataLoader({dir}), [])).json));
	const counters = (ruleset, cls, sub, level) => evaluate({...newCharacter({ruleset}), levels: Array.from({length: level}, () => ({class: cls, hp: null})), subclasses: {[cls]: `${cls}|${sub}`}}, idx).sheet.resources;
	for (const [cls, sub] of [["fighter|xphb", "psi warrior|xphb"], ["rogue|xphb", "soulknife|xphb"]]) {
		const feature = idx.bundle.subclassFeature.find(f => f.name === "Psionic Power" && `${f.className}|${f.classSource}|${f.subclassShortName}|${f.subclassSource}`.toLowerCase() === `${cls}|${sub}`);
		const {rows} = feature.entries.find(e => e?.type === "table");
		assert.ok(rows.length >= 6);
		for (let level = 3; level <= 20; level++) {
			const want = Number(rows.filter(r => Number(r[0]) <= level).at(-1)[2]);
			assert.deepEqual(counters("2024", cls, sub, level).filter(c => /psionic energy/i.test(c.name)).map(c => [c.id, c.max, c.recharge]), [[`res:psionic-energy-dice:${cls}`, want, "short1"]], `${cls} ${level}`);
		}
	}
	assert.deepEqual(counters("2014", "fighter|phb", "psi warrior|tce", 7).map(c => c.id), ["second-wind", "action-surge", "psionic-energy-dice", "telekinetic-movement", "psi-powered-leap"].map(id => `res:${id}:fighter|phb`));
	assert.deepEqual(counters("2014", "rogue|phb", "soulknife|tce", 13).map(c => c.id), ["res:psionic-energy-dice:rogue|phb", "res:psychic-veil:rogue|phb"]);
	// The text of 2014 says twice the proficiency bonus, and a long rest.
	for (const [cls, sub] of [["fighter|phb", "psi warrior|tce"], ["rogue|phb", "soulknife|tce"]]) {
		const dice = level => counters("2014", cls, sub, level).filter(c => c.name === "Psionic Energy Dice").map(c => [c.max, c.recharge]);
		assert.deepEqual([3, 5, 9, 13, 17].map(dice), [4, 6, 8, 10, 12].map(max => [[max, "long"]]), cls);
	}
});
