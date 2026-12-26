// Sweep checks against a real 5etools copy: places where raw ids or empty lists could reach the screen.
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
// Without FIVETOOLS_DIR every test is skipped. The data never becomes part of this repository.
import {test} from "node:test";
import assert from "node:assert/strict";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {classKey, createIndex, getAnyItem} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {equipmentLines, grantChoices, toolPicks} from "../../shared/engine/equipment.js";
import {randomCharacter} from "../../shared/engine/random-character.js";
import {fill} from "../../shared/engine/decisions.js";
import {newCharacter} from "../../shared/character.js";
import {entKey} from "../../shared/util.js";
import {availableOptions} from "../../shared/engine/randomize.js";
import {seededRand} from "../helpers.mjs";
import en from "../../client/src/i18n/en.js";

const dir = process.env.FIVETOOLS_DIR;
const opts = {skip: dir ? false : "FIVETOOLS_DIR is not set"};
const POLICY = {mode: "blacklist", list: ["WoW", "ICC", "UATheMysticClass"]};
const lc = s => String(s ?? "").toLowerCase();

let idx;
async function load () {
	if (!idx) {
		const c = await buildCompendium(new DataLoader({dir}), []);
		idx = createIndex(JSON.parse(c.json));
	}
	return idx;
}

/** The rulesets an entity belongs to: "one" is 2024, "classic" is 2014, unmarked works in both. */
const rulesetsOf = ent => (ent.edition === "one" ? ["2024"] : ent.edition === "classic" ? ["2014"] : ["2014", "2024"]);

test("starting equipment: every placeholder has at least one item, and every item reference resolves", opts, async () => {
	await load();
	const problems = [];
	for (const [kind, map] of [["class", idx.classes], ["background", idx.backgrounds]]) {
		for (const ent of map.values()) {
			for (const line of equipmentLines(ent.startingEquipment)) {
				for (const option of line.options) {
					for (const g of option.grants) {
						if (g.equipmentTypes) {
							for (const rs of rulesetsOf(ent)) {
								if (!grantChoices(idx, rs, g).length) problems.push(`${kind} ${ent.name} (${ent.source}), ${rs}: "${g.equipmentTypes}" has no items`);
							}
						} else if (g.ref && !getAnyItem(idx, g.ref) && !idx.itemGroups?.get(lc(g.ref))) {
							problems.push(`${kind} ${ent.name} (${ent.source}): item "${g.ref}" is not in the data`);
						}
					}
				}
			}
		}
	}
	assert.deepEqual(problems, [], `${problems.length} problems:\n${problems.slice(0, 60).join("\n")}`);
});

/** The things of one line in the data, as they stand there. */
const rawGrants = source => (Array.isArray(source) ? source : source?.defaultData || []).flatMap(line => Object.values(line).flat());

test("starting equipment: the app knows every form of the data and leaves nothing out", opts, async () => {
	await load();
	const lost = [];
	for (const map of [idx.classes, idx.backgrounds]) {
		for (const ent of map.values()) {
			for (const raw of rawGrants(ent.startingEquipment)) {
				if (!equipmentLines([{_: [raw]}])[0].options[0].grants.length) lost.push(`${ent.name} (${ent.source}): ${JSON.stringify(raw)}`);
			}
		}
	}
	assert.deepEqual(lost, []);
});

test("starting equipment: the 2024 rules ask for a tool once, as a decision and not again as an item", opts, async () => {
	await load();
	const twice = [];
	let checked = 0;
	const one = [...idx.classes.values()].filter(c => rulesetsOf(c).includes("2024"));
	const plain = {class: one.find(c => c.name === "Fighter"), background: [...idx.backgrounds.values()].find(b => b.name === "Sage" && b.edition === "one")};
	for (const [type, list] of [["class", one], ["background", [...idx.backgrounds.values()].filter(b => rulesetsOf(b).includes("2024"))]]) {
		for (const ent of list) {
			const {class: cls, background: bg} = {...plain, [type]: ent};
			const char = fill({...newCharacter({ruleset: "2024"}), background: {key: entKey(bg.name, bg.source)}, levels: [{class: classKey(cls), hp: null}]}, idx).char;
			const {choices} = evaluate(char, idx);
			const tools = new Set(choices.filter(c => c.labelKey === "choice.tool" && c.origin?.type === type).flatMap(c => c.options.map(o => o.value)));
			const picks = toolPicks(idx, "2024", ent.startingEquipment, choices, type);
			for (const line of equipmentLines(ent.startingEquipment)) {
				line.options.forEach((option, oi) => option.grants.forEach((g, gi) => {
					if (!grantChoices(idx, "2024", g).some(key => tools.has(lc(getAnyItem(idx, key).name)))) return;
					checked++;
					if (!picks[`${line.id}:${oi}:${gi}`]) twice.push(`${type} ${ent.name} (${ent.source})`);
				}));
			}
		}
	}
	assert.ok(checked > 5, `only ${checked} places`);
	assert.deepEqual(twice, []);
});

/** A label that is a raw id: a tag, a key with a bar, or a camelCase word. */
const rawLike = text => /[|]|\{@/.test(text) || /^[a-z]+[A-Z][A-Za-z]*$/.test(text);

test("choices and pools: no label is a raw id, and every label key exists", opts, async () => {
	await load();
	const bad = new Set();
	for (const ruleset of ["2014", "2024"]) {
		const rand = seededRand(ruleset === "2024" ? 7 : 11);
		for (let i = 0; i < 120; i++) {
			const c = randomCharacter(idx, {ruleset, level: 1 + (i % 20), sourcePolicy: POLICY, rand});
			const r = evaluate(c, idx, {sourcePolicy: POLICY});
			for (const d of [...r.choices, ...r.pools]) {
				if (d.labelKey && !(d.labelKey in en)) bad.add(`${ruleset} ${d.id}: label key "${d.labelKey}" is missing`);
				for (const o of d.options || []) {
					if (o.labelKey && !(o.labelKey in en)) continue; // the label is the fallback
					const label = String(o.label ?? "");
					if (!label.trim()) bad.add(`${ruleset} ${d.id}: an option without a label (${o.value})`);
					else if (rawLike(label)) bad.add(`${ruleset} ${d.id}: raw label "${label}"`);
				}
			}
		}
	}
	assert.deepEqual([...bad], [], `${bad.size} problems:\n${[...bad].slice(0, 60).join("\n")}`);
});

test("choices: no decision is left without any option, and the warnings carry known keys", opts, async () => {
	await load();
	const bad = new Set();
	for (const ruleset of ["2014", "2024"]) {
		const rand = seededRand(ruleset === "2024" ? 21 : 22);
		for (let i = 0; i < 120; i++) {
			const c = randomCharacter(idx, {ruleset, level: 1 + (i % 20), sourcePolicy: POLICY, rand});
			const r = evaluate(c, idx, {sourcePolicy: POLICY});
			for (const w of r.warnings) {
				if (w.key === "warn.noOptions") bad.add(`${ruleset} ${w.params?.id}: no option at all`);
				else if (!(w.key in en)) bad.add(`${ruleset}: warning key "${w.key}" is missing in en.js`);
			}
		}
	}
	assert.deepEqual([...bad], [], `${bad.size} problems:\n${[...bad].slice(0, 60).join("\n")}`);
});

test("language choices: a character without a source list sees a short list", opts, async () => {
	await load();
	for (const ruleset of ["2014", "2024"]) {
		const rand = seededRand(3);
		for (let i = 0; i < 60; i++) {
			const c = randomCharacter(idx, {ruleset, level: 1, sourcePolicy: {mode: "all", list: []}, rand});
			const r = evaluate(c, idx, {sourcePolicy: {mode: "all", list: []}});
			for (const d of r.choices.filter(x => x.labelKey === "choice.language")) {
				assert.ok(d.options.length <= 24, `${ruleset} ${d.id} offers ${d.options.length} languages: ${d.options.map(o => o.label).join(", ")}`);
			}
		}
	}
});

test("species variants: one decision each, and the variant gives what the single options gave", opts, async () => {
	await load();
	const problems = [];
	let required = 0;
	for (const [key, versions] of idx.versionsByBase) {
		const base = idx.races.get(key);
		if (!base || versions.length < 2) continue;
		const ruleset = base.edition === "one" ? "2024" : "2014";
		const run = (choices, level = 5) => evaluate({...newCharacter({ruleset, name: "A"}), species: {key}, levels: Array.from({length: level}, () => ({class: ruleset === "2024" ? "fighter|xphb" : "fighter|phb", hp: 5})), choices}, idx);
		const open = run({});
		const decision = open.choices.find(c => c.id === "species:version");
		if (!decision?.missing) problems.push(`${key}: the variant is not required`);
		required++;
		for (const id of ["species:spells:alt", "species:resist:0"]) if (open.choices.some(c => c.id === id)) problems.push(`${key}: ${id} asks a second time`);
		if (new Set(decision?.options.map(o => o.label.toLowerCase())).size !== versions.length) problems.push(`${key}: two variants have one label`);
		for (const o of decision?.options || []) {
			const done = run({"species:version": o.value});
			for (const c of done.choices) if (c.id === "species:spells:alt" || c.id === "species:resist:0") problems.push(`${o.value}: ${c.id} asks a second time`);
			if (/\||;/.test(o.label)) problems.push(`${o.value}: label "${o.label}"`);
		}
	}
	assert.ok(required >= 15, `${required} species with variants`);
	assert.deepEqual(problems, []);
});

test("species list: one entry for each species of a book line, the rest is marked as an older print", opts, async () => {
	await load();
	for (const ruleset of ["2014", "2024"]) {
		const {species, olderSpecies} = availableOptions(idx, ruleset, POLICY);
		assert.ok(ruleset === "2024" || olderSpecies.size > 10, `${ruleset}: ${olderSpecies.size} older prints`);
		const shown = species.filter(r => !olderSpecies.has(r));
		for (const r of olderSpecies) assert.ok(shown.some(x => lc(x.name) === lc(r.name)) || r.reprintedAs.some(u => shown.some(x => lc(`${x.name}|${x.source}`) === lc(u.uid || u))), `${r.name} (${r.source}) has a newer print in the list`);
		for (const name of ["elf", "goblin", "tiefling", "kobold", "tabaxi"]) {
			const same = shown.filter(r => lc(r.name) === name && !["psz", "lfl"].includes(lc(r.source)));
			assert.equal(same.length, 1, `${ruleset} ${name}: ${same.map(r => r.source)}`);
		}
	}
});
