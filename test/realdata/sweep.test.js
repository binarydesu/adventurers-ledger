// Sweep checks against a real 5etools copy: places where raw ids or empty lists could reach the screen.
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
// Without FIVETOOLS_DIR every test is skipped. The data never becomes part of this repository.
import {test} from "node:test";
import assert from "node:assert/strict";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex, getAnyItem} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {equipmentLines, equipmentTypeChoices} from "../../shared/engine/equipment.js";
import {randomCharacter} from "../../shared/engine/random-character.js";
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
						if (g.equipmentType) {
							for (const rs of rulesetsOf(ent)) {
								if (!equipmentTypeChoices(idx, rs, g.equipmentType).length) problems.push(`${kind} ${ent.name} (${ent.source}), ${rs}: "${g.equipmentType}" has no items`);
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
		let seen = 0;
		for (let i = 0; i < 60 && seen < 5; i++) {
			const c = randomCharacter(idx, {ruleset, level: 1, sourcePolicy: {mode: "all", list: []}, rand});
			const r = evaluate(c, idx, {sourcePolicy: {mode: "all", list: []}});
			for (const d of r.choices.filter(x => x.labelKey === "choice.language")) {
				seen++;
				assert.ok(d.options.length <= 24, `${ruleset} ${d.id} offers ${d.options.length} languages: ${d.options.map(o => o.label).join(", ")}`);
			}
		}
	}
});
