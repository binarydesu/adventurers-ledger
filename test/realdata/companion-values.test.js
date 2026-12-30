// The formulas for the armor class and the hit points of the creatures that a class or a spell brings.
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
import {test} from "node:test";
import assert from "node:assert/strict";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {companionChoices, companionValues} from "../../shared/engine/companion-values.js";

const dir = process.env.FIVETOOLS_DIR;
const opts = {skip: dir ? false : "FIVETOOLS_DIR is not set"};
const CLASSES = ["artificer", "bard", "cleric", "druid", "paladin", "ranger", "sorcerer", "warlock", "wizard"];
const OWNER = {
	pb: 3, mod: {str: 0, dex: 1, con: 2, int: 4, wis: 3, cha: 2}, level: 6, castingMod: 4, saveDc: 15, classes: CLASSES.map(name => ({name, level: 6})),
};
let stats;

test("load data", opts, async () => {
	stats = (await buildCompendium(new DataLoader({dir}), [])).monsterStats;
});

test("each creature of a class or a spell has an armor class and hit points for each of its variants", opts, () => {
	const summoned = stats.filter(stat => stat.summonedByClass || stat.summonedBySpellLevel);
	assert.ok(summoned.length > 40);
	const open = summoned.filter(stat => {
		const {kinds} = companionChoices(stat);
		return (kinds.length ? kinds : [null]).some(kind => {
			const {ac, hp} = companionValues(stat, OWNER, {kind});
			return ac === null || hp === null;
		});
	});
	assert.deepEqual(open.map(stat => `${stat.k}: ${stat.acText} / ${stat.hpSpecial}`), []);
});

test("creatures of both rules versions have the values of their books", opts, () => {
	const values = (k, picked) => {
		const stat = stats.find(x => x.k === k);
		return stat && Object.values(companionValues(stat, OWNER, picked));
	};
	for (const [k, picked, expected] of [
		["steel defender|tce", {}, [15, 36]], ["steel defender|efa", {}, [16, 35]],
		["beast of the land|tce", {}, [16, 35]], ["beast of the land|xphb", {}, [16, 35]],
		["bestial spirit|tce", {kind: "air", spellLevel: 4}, [15, 30]], ["bestial spirit|xphb", {kind: "land", spellLevel: 4}, [15, 40]],
		["reanimated companion|rhw", {}, [14, 35]],
	]) if (stats.some(x => x.k === k)) assert.deepEqual(values(k, picked), expected, k);
});
