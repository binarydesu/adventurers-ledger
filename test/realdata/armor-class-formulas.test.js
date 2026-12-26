// Every class feature of the official books that has its own armor class without armor has a row in AC_FORMULAS.
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
import {test} from "node:test";
import assert from "node:assert/strict";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {AC_FORMULAS, matchesRule} from "../../shared/engine/curated.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter} from "../../shared/character.js";

const dir = process.env.FIVETOOLS_DIR;
const opts = {skip: dir ? false : "FIVETOOLS_DIR is not set"};
let idx;

test("load data", opts, async () => {
	idx = createIndex(JSON.parse((await buildCompendium(new DataLoader({dir}), [])).json));
});

const ABILITIES = {dexterity: "dex", constitution: "con", wisdom: "wis", charisma: "cha", strength: "str", intelligence: "int"};
/**
 * The sentence "your AC equals 10 plus ..." of a feature: its base and its abilities. A form says "if that total is higher".
 * `shield` is null when the text has no condition for armor. Then the condition is in the feature above, as for the bard.
 */
function formula (entries) {
	const text = JSON.stringify(entries).replace(/\{@\w+ ([^|}]+)[^}]*\}/g, "$1");
	const m = /your (?:base )?(?:AC|Armor Class) (?:equals|is|is equal to|becomes) (\d+) (?:\+|plus) (your [^."]*modifiers?)([^."]*)/i.exec(text);
	if (!m || /if that total/i.test(m[3])) return null;
	return {base: Number(m[1]), abilities: Object.keys(ABILITIES).filter(a => m[2].toLowerCase().includes(a)).map(a => ABILITIES[a]).sort(), shield: /wearing (?:any |no )?armor|no armor/i.test(text) ? !/wielding a shield/i.test(text) : null};
}

test("each formula in the text of a class feature is in the table, with the same numbers", opts, () => {
	const found = [];
	for (const map of [idx.classFeatures, idx.subclassFeatures]) {
		for (const f of map.values()) {
			const want = formula(f.entries || []);
			if (!want) continue;
			const id = `${f.className}|${f.classSource}|${f.subclassShortName || ""}|${f.name}`;
			found.push(id);
			const rule = AC_FORMULAS.find(r => matchesRule(r, {name: f.name, cls: f.className.toLowerCase(), ruleset: f.classSource === "XPHB" ? "2024" : "2014", origin: "class"}));
			assert.ok(rule, `${id} has no row`);
			assert.deepEqual({base: rule.base, abilities: [...rule.abilities].sort(), shield: want.shield === null ? null : rule.shield}, want, id);
		}
	}
	for (const name of ["Genie's Splendor", "Immortal Durability", "Draconic Resilience", "Unarmored Defense"]) assert.ok(found.some(id => id.endsWith(`|${name}`)), `${name} was found: ${found}`);
	assert.ok(found.length >= 9, `${found.length} formulas: ${found}`);
});

test("the Noble Genies paladin and the immortal mystic have their armor class", opts, () => {
	const ac = (cls, sub, ruleset) => evaluate({
		...newCharacter({ruleset, name: "Ac"}), levels: Array.from({length: 3}, () => ({class: cls, hp: null})), subclasses: {[cls]: `${cls}|${sub}`},
		abilities: {method: "manual", base: {str: 10, dex: 14, con: 14, int: 10, wis: 10, cha: 16}, rolled: null},
	}, idx).sheet.ac;
	const paladin = ac("paladin|xphb", "noble genies|frhof", "2024");
	assert.deepEqual([paladin.value, paladin.label], [15, "Genie's Splendor"]);
	const mystic = ac("mystic|uathemysticclass", "immortal|uathemysticclass", "2014");
	assert.deepEqual([mystic.value, mystic.label], [14, "Immortal Durability"]);
});
