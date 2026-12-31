// No subclass gives a spell above the spell slots of its class: the rule of test/unit/spell-notations.test.js on real data.
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
//   HOMEBREW_DIR=/path/to/files also reads the homebrew files (.json) of that folder. With 1,000 files it takes minutes.
import {test} from "node:test";
import assert from "node:assert/strict";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter} from "../../shared/character.js";
import {readHomebrew} from "../helpers/homebrew.mjs";
import {spellsAboveSlots, unintendedSpells} from "../helpers/spell-slots.mjs";

const dir = process.env.FIVETOOLS_DIR;
const opts = {skip: dir ? false : "FIVETOOLS_DIR is not set"};

const read = async homebrew => createIndex(JSON.parse((await buildCompendium(new DataLoader({dir}), homebrew)).json));

let index;
const load = () => (index ||= readHomebrew(process.env.HOMEBREW_DIR).then(read));
/** The subclasses without homebrew. For them the rule has no exception. */
const officialSubclasses = async () => new Set((process.env.HOMEBREW_DIR ? await read([]) : await load()).subclasses.keys());

/** Homebrew whose data gives a spell at another level than its text, or that its text does not have. The app follows the data. */
const DATA_FAULTS = new Set([
	"bard|phb|deceit|abidalzims: modify memory", // The text gives it at level 14, not 5.
	"ranger|phb|dunestrider|llraa: wall of sand", // The text gives it at level 9, not 8.
	"paladin|phb|giving grave|dm12: blood armor", // The text does not name it. This is also so for the next two.
	"druid|edruid|land|edruid: acid rain",
	"alternate paladin|llapal|oathless|llapal: dominate monster",
]);
const isDataFault = (subclass, problem) => DATA_FAULTS.has(`${subclass}: ${problem.split(" (")[0]}`);

/**
 * The levels where a new spell or new slots can come: the levels that the data names, and the odd ones, where all
 * classes get their slots. The slots never go down, so a spell that is too high is so at the level where it comes.
 */
function levelsOf (additionalSpells) {
	const named = [...JSON.stringify(additionalSpells).matchAll(/"(\d+)":/g)].map(m => Number(m[1])).filter(n => n >= 1 && n <= 20);
	return [...new Set([1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 20, ...named])];
}

test("no subclass gives a spell above the slots of its class, at any level, unless the text of homebrew says so", opts, async () => {
	const idx = await load();
	const official = await officialSubclasses();
	const problems = [];
	let checked = 0;
	for (const [key, sc] of idx.subclasses) {
		if (!sc.additionalSpells) continue;
		const cls = key.split("|").slice(0, 2).join("|");
		if (!idx.classes.has(cls)) continue;
		checked++;
		// A block of its own choice, such as the land of a druid, is an answer.
		const alternatives = Array.isArray(sc.additionalSpells) ? sc.additionalSpells.length : 1;
		for (const level of levelsOf(sc.additionalSpells)) {
			for (let alt = 0; alt < alternatives; alt++) {
				const char = {...newCharacter({ruleset: idx.classes.get(cls).edition === "one" ? "2024" : "2014", name: "A"}), levels: Array(level).fill({class: cls, hp: null}), subclasses: {[cls]: key}};
				const open = alternatives > 1 && evaluate(char, idx).choices.find(c => c.id.startsWith("sub:") && c.id.endsWith(":spells:alt"));
				if (open) char.choices[open.id] = alt;
				const result = evaluate(char, idx);
				const found = official.has(key) ? spellsAboveSlots(result, idx) : unintendedSpells(result, sc, level, idx).filter(problem => !isDataFault(key, problem));
				for (const problem of found) problems.push(`${sc.name} (${sc.source}), level ${level}: ${problem}`);
			}
		}
	}
	assert.ok(checked > 0, "no subclass with spells");
	assert.deepEqual(problems, [], `${problems.length} problems:\n${problems.slice(0, 60).join("\n")}`);
});

test("a second class without slots at level 1 does not change the slots of the first class", opts, async () => {
	const idx = await load();
	const slots = (ruleset, ...keys) => evaluate({...newCharacter({ruleset, name: "A"}), levels: keys.map(cls => ({class: cls, hp: null}))}, idx).sheet.spellcasting.slots;
	const tables = [...idx.classes].map(([key, cls]) => ({key, ruleset: cls.edition === "one" ? "2024" : "2014", rows: (cls.classTableGroups || []).find(g => g.rowsSpellProgression)?.rowsSpellProgression})).filter(c => c.rows);
	const late = tables.filter(c => c.rows[0].every(n => !n));
	assert.ok(late.length > 0, "no class that gets its slots after level 1");
	const problems = [];
	for (const {key, ruleset} of tables) {
		for (const second of late) {
			if (second.key === key) continue;
			for (const level of [5, 11]) {
				const first = Array(level).fill(key);
				const [alone, both] = [slots(ruleset, ...first), slots(ruleset, ...first, second.key)];
				if (alone.join() !== both.join()) problems.push(`${key} ${level} and ${second.key} 1: ${both}, not ${alone}`);
			}
		}
	}
	assert.deepEqual(problems, []);
});
