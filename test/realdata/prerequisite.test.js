// Every kind of prerequisite and every feat category of the 5etools data has a text in the app.
// The engine warns about a feat or an option whose prerequisites are missing, and never when the character has them.
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
// With HOMEBREW_DIR, the homebrew files of this folder count too.
import {test} from "node:test";
import assert from "node:assert/strict";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {newCharacter} from "../../shared/character.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {randomCharacter} from "../../shared/engine/random-character.js";
import {entKey, parseUid} from "../../shared/util.js";
import {seededRand} from "../helpers/helpers.mjs";
import {readHomebrew} from "../helpers/homebrew.mjs";
import {PREREQUISITE_KINDS, featCategoryName, pactName, prerequisiteText} from "../../shared/prerequisite.js";

const dir = process.env.FIVETOOLS_DIR;

test("prerequisites and feat categories", {skip: dir ? false : "FIVETOOLS_DIR is not set"}, async () => {
	const {feat, optionalfeature} = JSON.parse((await buildCompendium(new DataLoader({dir}), [])).json);
	const all = [...feat, ...optionalfeature].filter(e => e.prerequisite);
	assert.ok(all.length > 100);
	const kinds = new Set(all.flatMap(e => e.prerequisite.flatMap(p => Object.keys(p))));
	assert.deepEqual([...kinds].filter(k => !PREREQUISITE_KINDS.includes(k)), []);
	assert.deepEqual(all.filter(e => !prerequisiteText(e.prerequisite) || /undefined|\[object|\{@|\|/.test(prerequisiteText(e.prerequisite))).map(e => e.name), []);
	const categories = [...new Set(feat.map(f => f.category).filter(Boolean))];
	assert.deepEqual(categories.filter(c => featCategoryName(c) === c), []);
});

const opts = {skip: dir ? false : "FIVETOOLS_DIR is not set"};
let idx;
async function load () {
	idx ||= createIndex(JSON.parse((await buildCompendium(new DataLoader({dir}), await readHomebrew(process.env.HOMEBREW_DIR))).json));
	return idx;
}
const prerequisiteWarnings = char => evaluate(char, idx).warnings.filter(w => /^warn\.(feat|option)Prereq$/.test(w.key)).map(w => w.params);

test("a random character has no feat and no option that it does not qualify for", opts, async () => {
	await load();
	const problems = [];
	const withPact = new Set(); // the rules versions in which somebody has an option that needs a pact
	const check = (ruleset, seed, more = {}) => {
		const char = randomCharacter(idx, {ruleset, level: 1 + (seed * 7) % 20, rand: seededRand(seed), ...more});
		for (const params of prerequisiteWarnings(char)) problems.push(`${ruleset}, seed ${seed}: ${JSON.stringify(params)}`);
		const picked = Object.values(char.pools).flat().map(key => idx.optionalfeatures.get(key)).filter(Boolean);
		if (picked.some(option => option.prerequisite?.some(p => namedBy(p).options.length))) withPact.add(ruleset);
	};
	for (const ruleset of ["2014", "2024"]) {
		const warlock = {classKey: ruleset === "2014" ? "warlock|phb" : "warlock|xphb"};
		for (let seed = 1; seed <= 60; ++seed) check(ruleset, seed);
		for (let seed = 1; seed <= 40; ++seed) check(ruleset, seed, warlock);
	}
	assert.deepEqual([...withPact], ["2014", "2024"], "a random warlock also takes options that need a pact");
	assert.deepEqual(problems, []);
});

/** The pools of a character who also has the spells that a prerequisite names, such as "eldritch blast#c". */
function poolsWithSpells (char, {spell = []}) {
	const names = [spell].flat().filter(wanted => typeof wanted === "string").map(uid => parseUid(uid.split("#")[0]).key.split("|")[0]);
	const pools = evaluate(char, idx).pools.filter(p => p.kind === "spell");
	return Object.fromEntries(pools.map(p => [p.id, p.options.filter(o => names.includes(o.value.split("|")[0])).map(o => o.value).slice(0, 1)]).filter(([, keys]) => keys.length));
}

/** Whether a character of this rules version can get one of these entries at all. Some exist only for the other version. */
const canGet = (char, pool, map, keys) => {
	const {features} = evaluate({...char, pools: {[pool]: keys}}, idx);
	return keys.some(key => features.some(f => f.name === map.get(key).name));
};

/** The feats and options that a prerequisite names, as the DM can give them: {feats, options}. Only what the data has. */
function namedBy (prerequisite) {
	const list = value => (value == null ? [] : [value].flat());
	// A pact has a print for each rules version.
	const pactsOf = name => [...idx.optionalfeatures.values()].filter(o => o.name.toLowerCase() === pactName(name).toLowerCase());
	const feats = list(prerequisite.feat).map(uid => parseUid(uid).key).filter(key => idx.feats.has(key));
	const pacts = list(prerequisite.pact).flatMap(pactsOf).map(o => entKey(o.name, o.source));
	const options = list(prerequisite.optionalfeature).map(uid => parseUid(uid).key).filter(key => idx.optionalfeatures.has(key));
	return {feats, options: [...options, ...pacts]};
}

test("each feat that needs another feat has a warning without it, and none with it", opts, async () => {
	await load();
	const strong = {method: "manual", base: Object.fromEntries(["str", "dex", "con", "int", "wis", "cha"].map(ability => [ability, 20]))};
	const problems = [];
	let checked = 0;
	for (const [key, feat] of idx.feats) {
		const [only, ...others] = feat.prerequisite || [];
		const named = only && namedBy(only);
		if (!named?.feats.length || others.length) continue;
		const ruleset = feat.edition === "one" || feat.category ? "2024" : "2014";
		const char = {...newCharacter({ruleset, name: "P"}), abilities: strong, levels: Array.from({length: 20}, () => ({class: ruleset === "2014" ? "wizard|phb" : "wizard|xphb", hp: null}))};
		const warned = feats => prerequisiteWarnings({...char, pools: {"extra:feats": feats}}).some(w => w.feat === feat.name);
		if (!evaluate({...char, pools: {"extra:feats": [key]}}, idx).features.some(f => f.name === feat.name)) continue;
		checked++;
		if (!canGet(char, "extra:feats", idx.feats, named.feats)) {
			if (warned([key])) problems.push(`${key}: a warning, but nobody can get ${named.feats}`);
			continue;
		}
		if (!warned([key])) problems.push(`${key}: no warning without ${named.feats}`);
		if (!only.race && !only.proficiency && !only.background && typeof only.level !== "object" && warned([key, named.feats[0]])) problems.push(`${key}: a warning with ${named.feats[0]}`);
	}
	assert.ok(checked > 20, String(checked));
	assert.deepEqual(problems, []);
});

test("each option that needs a pact or another option has a warning without it, and none with it", opts, async () => {
	await load();
	const problems = [];
	let checked = 0;
	for (const [ruleset, cls] of [["2014", "warlock|phb"], ["2024", "warlock|xphb"]]) {
		const char = {...newCharacter({ruleset, name: "P"}), levels: Array.from({length: 20}, () => ({class: cls, hp: null}))};
		const pool = evaluate(char, idx).pools.find(p => p.types?.includes("EI"));
		for (const {value: key, label} of pool.options) {
			const [only, ...others] = idx.optionalfeatures.get(key).prerequisite || [];
			const named = only && namedBy(only);
			if (!named?.options.length || others.length) continue;
			const withSpells = poolsWithSpells(char, only);
			const warned = (extra, spells = withSpells) => prerequisiteWarnings({...char, pools: {...spells, [pool.id]: [key], "extra:options": extra}}).some(w => w.option === label);
			checked++;
			if (!canGet(char, "extra:options", idx.optionalfeatures, named.options)) {
				if (warned([])) problems.push(`${ruleset} ${key}: a warning, but nobody can get ${named.options}`);
				continue;
			}
			if (!warned([])) problems.push(`${ruleset} ${key}: no warning without ${named.options}`);
			if (warned(named.options)) problems.push(`${ruleset} ${key}: a warning with ${named.options}`);
			// An option that gives the spell itself has it as soon as it is chosen, so it cannot lack it.
			const givesSpells = Boolean(idx.optionalfeatures.get(key).additionalSpells);
			if (Object.keys(withSpells).length && !givesSpells && !warned(named.options, {})) problems.push(`${ruleset} ${key}: no warning without ${only.spell}`);
		}
	}
	assert.ok(checked > 20, String(checked));
	assert.deepEqual(problems, []);
});
