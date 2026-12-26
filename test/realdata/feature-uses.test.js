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

const dir = process.env.FIVETOOLS_DIR;
const opts = {skip: dir ? false : "FIVETOOLS_DIR is not set"};
const lc = s => String(s ?? "").toLowerCase();

/** Each modifier is different from the others and from most proficiency bonuses. */
const SCORES = {str: 24, dex: 26, con: 28, int: 30, wis: 22, cha: 12};
const modOf = ab => Math.floor((SCORES[ab] - 10) / 2);

/** The number of a Foundry formula, or null for a form that this test does not read, such as a scale. */
function maxOf (formula, pb) {
	const text = String(formula ?? "").replace(/\s+/g, "").replace(/^\((.*)\)$/, "$1").replace(/@prof\b/g, pb).replace(/@abilities\.(\w{3})\.mod/g, (m, ab) => modOf(ab));
	const m = /^max\((-?\d+),(-?\d+)\)$/.exec(text);
	return m ? Math.max(m[1], m[2]) : /^-?\d+$/.test(text) ? Number(text) : null;
}

const RECHARGES = {lr: "long", sr: "short", "lr+sr": "short", "lr+one": "short1", day: "day"};
function rechargeOf (recovery) {
	const parts = (Array.isArray(recovery) ? recovery : []).filter(r => ["lr", "sr", "day"].includes(r?.period)).map(r => (r.type === "formula" ? "one" : r.period)).sort();
	return RECHARGES[parts.join("+")] || null;
}

/** {max, recharge} of a Foundry entry: of the feature, or of its only activity with uses. */
function foundryUses (entry, pb) {
	const sys = entry.system || {};
	const own = {max: sys["uses.max"] ?? sys.uses?.max, recovery: sys["uses.recovery"] ?? sys.uses?.recovery};
	const activities = (Array.isArray(entry.activities) ? entry.activities : []).map(a => a?.uses).filter(u => u?.max);
	const uses = own.max ? own : activities.length === 1 ? activities[0] : null;
	return uses ? {max: maxOf(uses.max, pb), recharge: rechargeOf(uses.recovery)} : null;
}

test("the counters from the text agree with the Foundry files", opts, async () => {
	const idx = createIndex(JSON.parse((await buildCompendium(new DataLoader({dir}), [])).json));
	const foundry = JSON.parse(await fs.readFile(path.join(dir, "data", "class", "foundry.json"), "utf8"));
	// `same` agrees, `unread` has a formula that maxOf does not read, `none` has no counter, `different` is a wrong one.
	const seen = {same: 0, unread: 0, none: [], different: []};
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
		if (!hit) seen.none.push(`${label}: ${want.max}/${want.recharge}`);
		else if ((want.max !== null && want.max !== hit.max) || (want.recharge && want.recharge !== hit.recharge)) seen.different.push(`${label}: ${hit.max}/${hit.recharge}, not ${want.max}/${want.recharge}`);
		else if (want.max === null) seen.unread++;
		else seen.same++;
	}
	if (process.env.LIST) console.log(seen);
	assert.deepEqual(seen.different, []);
	assert.ok(seen.same > seen.none.length, `${seen.same} counters agree, ${seen.none.length} are missing:\n${seen.none.join("\n")}`);
});

test("the Psionic Energy Dice of the 2024 rules are the numbers of the table in the text", opts, async () => {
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
	assert.deepEqual(counters("2014", "fighter|phb", "psi warrior|tce", 7).map(c => c.id), ["second-wind", "action-surge", "telekinetic-movement", "psi-powered-leap"].map(id => `res:${id}:fighter|phb`));
	assert.deepEqual(counters("2014", "rogue|phb", "soulknife|tce", 13).map(c => c.id), ["res:psychic-veil:rogue|phb"]);
});
