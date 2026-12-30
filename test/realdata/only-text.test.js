// How many values of the features are on the sheet, on real data. Each feature promises values in its text, and the test
// counts those that change nothing on the sheet. A change of the readers or of the data format that loses values makes
// the share smaller. The numbers have room for another version of the data.
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
//   LIST=1 prints each value that is only text.
import {test} from "node:test";
import assert from "node:assert/strict";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {createTextCheck} from "../../shared/engine/only-text.js";
import {promisesIn} from "../../shared/engine/promises.js";
import {newCharacter} from "../../shared/character.js";

const dir = process.env.FIVETOOLS_DIR;
const opts = {skip: dir ? false : "FIVETOOLS_DIR is not set"};
const lc = s => String(s ?? "").toLowerCase();
const RULESETS = ["2014", "2024"];
const BASE = {str: 16, dex: 16, con: 16, int: 16, wis: 16, cha: 16};
/** Values that a feature can give for good. The other kinds, such as advantage, are always only text. */
const FIXED = new Set(["ac", "hp", "speed", "initiative", "save", "resist", "immune", "sense", "critical", "proficiency"]);
/** Such a sentence counts only for a time or in a state. The sheet has no switch for most of them. */
const FOR_A_TIME = /\b(?:while|when|whenever|if|until|during|for (?:the|1|one|10) |as an? |once |you can use|instead)\b/i;

let idx;
test("load data", opts, async () => {
	idx = createIndex(JSON.parse((await buildCompendium(new DataLoader({dir}), [])).json));
});

const rulesetOf = ent => ({one: "2024", classic: "2014"}[ent.edition] || (idx.sourceById.get(lc(ent.source))?.edition === "2024" ? "2024" : "2014"));
const isOf = ruleset => ([, ent]) => rulesetOf(ent) === ruleset;

function characterOf (ruleset, cls, level, part) {
	const key = cls.includes("|") ? cls : `${cls}|${ruleset === "2024" ? "xphb" : "phb"}`;
	return {...newCharacter({ruleset}), abilities: {method: "manual", base: BASE}, levels: Array.from({length: level}, () => ({class: key, hp: null})), ...part};
}

/**
 * Counts the promises of the features that `isWanted` takes, of all characters: {total, open}. `open` has the text of each
 * value that the sheet does not have. A feature of several characters counts once.
 */
function count (characters, isWanted) {
	const seen = new Set();
	const found = {total: 0, open: []};
	for (const char of characters) {
		const check = createTextCheck(char, idx);
		for (const feature of evaluate(char, idx).features.filter(isWanted)) {
			const id = JSON.stringify([feature.name, feature.source, feature.ref]);
			const promises = promisesIn(feature.entries).filter(p => FIXED.has(p.kind) && !FOR_A_TIME.test(p.sentence));
			if (seen.has(id) || !promises.length) continue;
			seen.add(id);
			const missing = check.kindsOf(feature);
			const kinds = new Set(promises.map(p => p.kind));
			found.total += kinds.size;
			for (const kind of kinds) if (missing.includes(kind)) found.open.push(`${feature.name}|${feature.source}: ${kind}`);
		}
	}
	return found;
}

/**
 * Most of what is open counts only in a form or a Mode, which the text says in the sentence before.
 * `least` is the smallest share on the sheet, in percent, and `atLeast` the smallest number of promises that the test must find.
 */
function check (name, ruleset, {total, open}, {least, atLeast}) {
	const share = 100 * (1 - open.length / total);
	console.log(`${name}, ${ruleset}: ${total} values in texts, ${share.toFixed(1)} % on the sheet`);
	if (process.env.LIST) console.log(open.sort().join("\n"));
	assert.ok(total >= atLeast, `${total} values in texts, the test expects ${atLeast} or more`);
	assert.ok(share >= least, `only ${share.toFixed(1)} % of the values are on the sheet, LIST=1 names the others`);
}

const LEAST = {
	classes: {2014: {least: 75, atLeast: 60}, 2024: {least: 70, atLeast: 60}},
	others: {2014: {least: 95, atLeast: 100}, 2024: {least: 95, atLeast: 60}},
};

for (const ruleset of RULESETS) {
	test(`the sheet has the fixed values of classes and subclasses, ${ruleset}`, opts, () => {
		const classKey = sc => lc(`${sc.className}|${sc.classSource || "PHB"}`);
		const subclasses = [...idx.subclasses].filter(([, sc]) => {
			const cls = idx.classes.get(classKey(sc));
			return cls && !cls.isSidekick && rulesetOf(cls) === ruleset;
		});
		const characters = subclasses.map(([key, sc]) => characterOf(ruleset, classKey(sc), 20, {subclasses: {[classKey(sc)]: key}}));
		check("classes", ruleset, count(characters, f => f.ref && !f.speciesTrait), LEAST.classes[ruleset]);
	});

	test(`the sheet has the fixed values of species, feats and options, ${ruleset}`, opts, () => {
		const species = [...idx.races].filter(isOf(ruleset)).map(([key]) => characterOf(ruleset, "fighter", 12, {species: {key}}));
		const feats = [...idx.feats].filter(isOf(ruleset)).map(([key]) => characterOf(ruleset, "wizard", 12, {pools: {"extra:feats": [key]}}));
		const options = [...idx.optionalfeatures].filter(isOf(ruleset)).map(([key]) => characterOf(ruleset, "warlock", 12, {pools: {"extra:options": [key]}}));
		check("species, feats and options", ruleset, count([...species, ...feats, ...options], f => !f.ref || f.speciesTrait), LEAST.others[ruleset]);
	});
}
