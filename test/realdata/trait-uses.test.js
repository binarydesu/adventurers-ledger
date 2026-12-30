// The counters of species traits, feats and optional features on real data, compared with the uses in the Foundry files of
// the same 5etools copy.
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
const LEVEL = 9;

let idx;
test("load data", opts, async () => {
	idx = createIndex(JSON.parse((await buildCompendium(new DataLoader({dir}), [])).json));
});

const read = async (file, key) => JSON.parse(await fs.readFile(path.join(dir, "data", file), "utf8"))[key];
const isNew = source => idx.sourceById.get(lc(source))?.edition === "2024";

/** The result for a character of level 9 of the rules version of `source`. `part` has the species or the pools. */
function characterOf (source, part) {
	const [ruleset, cls] = isNew(source) ? ["2024", "fighter|xphb"] : ["2014", "fighter|phb"];
	return evaluate({...newCharacter({ruleset}), abilities: {method: "manual", base: SCORES}, levels: Array.from({length: LEVEL}, () => ({class: cls, hp: null})), ...part}, idx);
}

/**
 * The counter of a feature: its own, or the one of a free spell that the feature gives. The counter of one free cast is
 * not the counter of another benefit with "a number of times", so such a feature has no counter here.
 */
function counterOf ({sheet, features}, type, name) {
	const own = sheet.resources.filter(r => r.origin.type === type && !r.origin.spell);
	const text = lc(JSON.stringify(features.find(f => f.name === name && f.origin?.type === type)?.entries));
	const spell = sheet.resources.find(r => r.origin.type === type && r.origin.spell && text.includes(`{@spell ${lc(r.name)}`));
	const isOther = spell?.max === 1 && text.includes("a number of times equal to");
	return own.find(r => r.origin.name === name) || (isOther ? null : spell);
}

/** The species that have a trait. The files name "Dragonborn (Black)", where the app has one species for all colors. */
function speciesWith ({name, raceName, raceSource}) {
	const all = [...idx.races].filter(([, race]) => race.source === raceSource && (race.entries || []).some(e => e?.name === name));
	const exact = all.filter(([, race]) => race.name === raceName);
	const [base] = raceName.split(" (");
	return (exact.length ? exact : all.filter(([, race]) => race.name.split(" (")[0] === base)).map(([key]) => key);
}

function check (seen) {
	if (process.env.LIST) console.log(seen);
	assert.deepEqual(seen.different, []);
	assert.ok(seen.same > seen.none.length, `${seen.same} counters agree, ${seen.none.length} are missing:\n${seen.none.join("\n")}`);
}

test("the counters of species traits agree with the Foundry files", opts, async () => {
	const {seen, add} = comparison();
	for (const entry of await read("foundry-races.json", "raceFeature")) {
		if (!foundryUses(entry, 2)) continue;
		for (const key of speciesWith(entry)) {
			const result = characterOf(entry.source, {species: {key}});
			add(`${entry.name} of ${key}`, foundryUses(entry, result.sheet.pb), counterOf(result, "species", entry.name));
		}
	}
	check(seen);
});

test("the counters of feats and optional features agree with the Foundry files", opts, async () => {
	const {seen, add} = comparison();
	for (const [type, file, pool] of [["feat", "foundry-feats.json", "extra:feats"], ["optionalfeature", "foundry-optionalfeatures.json", "extra:options"]]) {
		for (const entry of await read(file, type)) {
			if (!foundryUses(entry, 2)) continue;
			const key = lc(`${entry.name}|${entry.source}`);
			const result = characterOf(entry.source, {pools: {[pool]: [key]}});
			// The other rules version has the feat, or the data has it no more.
			if (!result.features.some(f => f.name === entry.name && f.origin?.type === type)) continue;
			add(key, foundryUses(entry, result.sheet.pb), counterOf(result, type, entry.name));
		}
	}
	check(seen);
});
