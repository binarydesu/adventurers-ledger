// The filter values of the lists, against a real 5etools copy.
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
import {test} from "node:test";
import assert from "node:assert/strict";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {spellFilterValues, itemFilterValues, featFilterValues, speciesFilterValues, backgroundFilterValues, classFilterValues, DURATIONS} from "../../client/src/lib/filter-values.js";

const dir = process.env.FIVETOOLS_DIR;
const opts = {skip: dir ? false : "FIVETOOLS_DIR is not set"};
let raw;
let idx;

test("load data", opts, async () => {
	raw = JSON.parse((await buildCompendium(new DataLoader({dir}), [])).json);
	idx = createIndex(raw);
});

test("known entries have the filter values of their pages", opts, () => {
	const fireball = spellFilterValues(idx.spells.get("fireball|xphb"));
	assert.deepEqual([fireball.time, DURATIONS[fireball.duration], fireball.range, fireball.area, fireball.damage, fireball.save], ["Action", "Instant", "Point", ["Sphere"], ["Fire"], ["Dexterity"]]);
	assert.ok(fireball.cls.includes("Wizard") && !fireball.cls.includes("Cleric"));
	const detect = spellFilterValues(idx.spells.get("detect magic|xphb"));
	assert.deepEqual([detect.misc.slice(0, 2), DURATIONS[detect.duration]], [["Concentration", "Ritual"], "10 Minutes"]);
	assert.ok(spellFilterValues(idx.spells.get("revivify|xphb")).misc.includes("Material is consumed"));
	const crossbow = itemFilterValues(raw.baseitem.find(i => i.name === "Light Crossbow" && i.source === "XPHB"));
	assert.deepEqual([crossbow.cost, crossbow.weight, crossbow.rangeNormal, crossbow.rangeLong, crossbow.dice], [25, 5, 80, 320, ["1d8"]]);
	assert.deepEqual([featFilterValues(idx.feats.get("grappler|xphb")).abilityBonus, featFilterValues(idx.feats.get("alert|xphb")).prereq], [["Strength", "Dexterity"], ["None"]]);
});

test("nearly every entry has a value in the main groups, and every code of the data has a name", opts, () => {
	const {spell, race, background, class: classes} = raw;
	const share = (rows, values, id) => rows.filter(r => [values(r)[id]].flat().some(v => v != null)).length / rows.length;
	for (const [name, rows, values, groups] of [
		["spell", spell, spellFilterValues, {cls: 0.8, misc: 0.95, area: 0.5}],
		["species", race, speciesFilterValues, {size: 0.9, speed: 0.9, trait: 0.7, creature: 1}],
		["background", background, backgroundFilterValues, {skill: 0.9, tool: 0.4, feat: 0.4}],
		["class", classes, classFilterValues, {die: 0.9, save: 0.9}],
	]) for (const [id, least] of Object.entries(groups)) assert.ok(share(rows, values, id) >= least, `${name}: ${id} only ${share(rows, values, id)}`);
	// A new code of the data needs a name in filter-values.js. Without one, the filter does not offer it.
	for (const [field, id] of [["miscTags", "misc"], ["areaTags", "area"]]) {
		const codes = new Set(spell.flatMap(sp => (Array.isArray(sp[field]) ? sp[field] : [])));
		assert.deepEqual([...codes].filter(code => !spellFilterValues({[field]: [code]})[id].length), [], field);
	}
});
