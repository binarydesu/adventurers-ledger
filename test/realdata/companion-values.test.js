// The formulas for the armor class and the hit points of the creatures that a class or a spell brings.
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
import {test} from "node:test";
import assert from "node:assert/strict";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {monsterAttacks} from "../../shared/engine/companions.js";
import {companionChoices, companionStat, companionValues} from "../../shared/engine/companion-values.js";

const dir = process.env.FIVETOOLS_DIR;
const opts = {skip: dir ? false : "FIVETOOLS_DIR is not set"};
const CLASSES = ["artificer", "bard", "cleric", "druid", "paladin", "ranger", "sorcerer", "warlock", "wizard"];
const OWNER = {
	pb: 3, mod: {str: 0, dex: 1, con: 2, int: 4, wis: 3, cha: 2}, level: 6, casting: 4, casters: [], saveDc: 15, spellAttack: 7, classes: CLASSES.map(name => ({name, level: 6})),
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

test("the attacks of creatures of both rules versions have the bonus and the damage of the character", opts, () => {
	for (const [k, picked, name, expected] of [
		["steel defender|tce", {}, /Rend/, "7 1d8+3"], ["steel defender|efa", {}, /Rend/, "7 1d8+6"],
		["beast of the land|tce", {}, /Maul/, "7 1d8+5"], ["beast of the land|xphb", {}, /Strike/, "7 1d8+5"],
		["bestial spirit|tce", {spellLevel: 4}, /Maul/, "7 1d8+8"], ["bestial spirit|xphb", {spellLevel: 4}, /Rend/, "7 1d8+8"],
		["reanimated companion|rhw", {}, /Swipe/, "7 1d4+4"],
	]) {
		const stat = stats.find(x => x.k === k);
		if (!stat) continue;
		const attack = monsterAttacks(companionStat(stat, OWNER, picked)).find(a => name.test(a.name));
		assert.equal(attack && `${attack.toHit} ${attack.damage[0].expr}`, expected, k);
	}
});

test("an attack of a creature of a class or a spell has all its numbers, or it stays a text", opts, () => {
	const summoned = stats.filter(stat => stat.summonedByClass || stat.summonedBySpellLevel);
	const attacks = summoned.flatMap(stat => monsterAttacks(companionStat(stat, OWNER)).map(a => ({k: stat.k, ...a})));
	assert.ok(attacks.length > 40);
	assert.deepEqual(attacks.filter(a => !a.damage.length || /PB|summonSpellLevel|\+ your|plus your/.test(a.text)).map(a => `${a.k}: ${a.text}`), []);
});
