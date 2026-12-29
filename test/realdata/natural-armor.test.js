// The natural armor of every species, against a real 5etools copy.
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
import {test} from "node:test";
import assert from "node:assert/strict";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {NATURAL_ARMOR_TRAITS} from "../../shared/engine/curated.js";
import {traitOptions} from "../../shared/engine/species.js";
import {newCharacter} from "../../shared/character.js";
import {exportFoundryActor} from "../../shared/foundry/export.js";
import {stripTags} from "../../shared/util.js";

const lc = s => String(s ?? "").toLowerCase();

const dir = process.env.FIVETOOLS_DIR;
const opts = {skip: dir ? false : "FIVETOOLS_DIR is not set"};
let idx;

test("load data", opts, async () => {
	idx = createIndex(JSON.parse((await buildCompendium(new DataLoader({dir}), [])).json));
});

const hero = (species, ruleset = "2014") => ({
	...newCharacter({ruleset, name: "Shell"}), abilities: {method: "manual", base: {str: 10, dex: 14, con: 10, int: 10, wis: 10, cha: 10}},
	species: {key: species}, levels: [{class: ruleset === "2014" ? "fighter|phb" : "fighter|xphb", hp: null}],
});

test("each natural armor trait that names an armor class gives a formula", opts, () => {
	let checked = 0;
	for (const [key, race] of idx.races) {
		for (const trait of race.entries || []) {
			if (!NATURAL_ARMOR_TRAITS.includes(lc(trait?.name))) continue;
			// "+1 bonus to Armor Class" raises an armor class and names none.
			const text = stripTags(JSON.stringify(trait.entries)).replace(/\+\d+ bonus to (your )?(AC|Armor Class)/gi, "");
			if (!/\bAC\b|Armor Class/i.test(text)) continue;
			checked++;
			for (const ruleset of ["2014", "2024"]) {
				const labels = evaluate(hero(key, ruleset), idx).sheet.ac.candidates.map(c => c.label);
				assert.ok(labels.includes(trait.name), `${key} ${ruleset}: ${trait.name}`);
			}
		}
	}
	assert.ok(checked >= 8, String(checked));
});

test("the species with other words for their natural armor have the value of the text", opts, () => {
	const worn = [[], ["shield|phb"], ["leather armor|phb"], ["plate armor|phb"]];
	for (const [key, values] of [
		["lizardfolk|mpmm", [15, 17, 15, 18]], ["lizardfolk|dmg", [15, 17, 16, 21]], ["troglodyte|dmg", [13, 15, 14, 19]], ["goblin|psz", [13, 15, 13, 18]],
	]) {
		for (const ruleset of ["2014", "2024"]) {
			const got = worn.map(refs => evaluate({...hero(key, ruleset), inventory: refs.map((ref, i) => ({id: `i${i}`, ref, qty: 1, equipped: true}))}, idx).sheet.ac.value);
			assert.deepEqual(got, values, `${key} ${ruleset}`);
		}
	}
});

test("the two species that write the long words have 13 plus Dexterity, also in the Foundry export", opts, () => {
	for (const key of ["thri-kreen|aag", "autognome|aag"]) {
		for (const ruleset of ["2014", "2024"]) {
			const char = hero(key, ruleset);
			const result = evaluate(char, idx);
			assert.equal(result.sheet.ac.value, 15, `${key} ${ruleset}`);
			assert.deepEqual(exportFoundryActor(char, result, idx).system.attributes.ac, {calc: "flat", flat: 15});
		}
	}
});

test("a tortle has the armor class of its shell in any armor, and a shield counts", opts, () => {
	const worn = [[], ["leather armor|phb"], ["plate armor|phb"], ["shield|phb"], ["plate armor|phb", "shield|phb"]];
	for (const [key, warnings] of [["tortle|ttp", [0, 0, 0, 0, 0]], ["tortle|mpmm", [0, 1, 1, 0, 1]]]) {
		const got = worn.map(refs => evaluate({...hero(key), inventory: refs.map((ref, i) => ({id: `i${i}`, ref, qty: 1, equipped: true}))}, idx));
		assert.deepEqual(got.map(r => r.sheet.ac.value), [17, 17, 17, 19, 19], key);
		assert.deepEqual(got.map(r => r.warnings.filter(w => w.key === "warn.armorForbidden").length), warnings, key);
	}
});

test("a simic hybrid picks an enhancement at level 1 and at level 5, with the values of its text", opts, () => {
	const simic = (levels, choices, refs = []) => evaluate({...hero("simic hybrid|ggr"), levels: Array.from({length: levels}, () => ({class: "fighter|phb", hp: null})), choices, inventory: refs.map((ref, i) => ({id: `i${i}`, ref, qty: 1, equipped: true}))}, idx);
	const asked = simic(5, {}).choices.filter(c => c.id.startsWith("species:option:"));
	assert.deepEqual(asked.map(c => c.options.length), [3, 6]);
	assert.equal(simic(4, {}).choices.filter(c => c.id.startsWith("species:option:")).length, 1);
	const [one, five] = asked.map(c => c.id);
	assert.deepEqual(simic(5, {[one]: ["nimble-climber"], [five]: ["underwater-adaptation"]}).sheet.speed, {walk: 30, climb: 30, swim: 30});
	const gliding = refs => simic(5, {[one]: ["manta-glide"], [five]: ["carapace"]}, refs);
	assert.deepEqual([[], ["leather armor|phb"], ["plate armor|phb"]].map(refs => gliding(refs).sheet.ac.value), [13, 14, 18]);
	assert.deepEqual(gliding([]).features.filter(f => f.traitOption).map(f => f.name), ["Manta Glide", "Carapace"]);
	// No other species has a trait of this form.
	const others = [...idx.races.values(), ...idx.subraces.values(), ...[...idx.versionsByBase.values()].flat()].filter(r => (r.entries || []).some(e => traitOptions(e).length)).map(r => r.name);
	assert.deepEqual([...new Set(others)], ["Simic Hybrid"]);
});

test("the lineage with a bonus to the armor class has it, also in armor", opts, () => {
	const version = idx.versionsByBase.get("tauren|wow").find(v => /taunka/i.test(v.name));
	const tauren = (choices, refs = []) => evaluate({...hero("tauren|wow", "2024"), choices, inventory: refs.map((ref, i) => ({id: `i${i}`, ref, qty: 1, equipped: true}))}, idx).sheet.ac.value;
	const lineage = {"species:version": `${lc(version.name)}|wow`};
	assert.deepEqual([[], ["leather armor|phb"], ["plate armor|phb"]].map(refs => tauren(lineage, refs)), [13, 14, 19]);
	assert.equal(tauren({}), 12, "the lineage is open");
});
