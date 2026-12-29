// A target challenge rating for ten monsters of the core books, against the averages of the new rating.
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
import {test} from "node:test";
import assert from "node:assert/strict";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {applyRating, averageAt, ratingChanges} from "../../shared/npc/npc-rating.js";
import {average} from "../../shared/npc/npc-attack.js";
import {saveDcs} from "../../shared/npc/npc-numbers.js";
import {npcFromStat, npcStat, statRuleset} from "../../shared/npc/npc.js";
import {crToPb} from "../../shared/util.js";
import {npcForm, npcOf} from "../../client/src/lib/npc-form.js";

const dir = process.env.FIVETOOLS_DIR;
const opts = {skip: dir ? false : "FIVETOOLS_DIR is not set"};
let averages;
let core;

test("load data", opts, async () => {
	const res = await buildCompendium(new DataLoader({dir}), []);
	averages = JSON.parse(res.gameTables.json).tables.monsterAverages;
	const books = new Set(res.sources.filter(s => s.group === "core").map(s => s.id));
	core = res.monsterStats.filter(stat => books.has(stat.source)).map(stat => npcFromStat(stat, {ruleset: statRuleset(stat) || "2014"})).filter(npc => npc.cr && npc.hp.average && !npc.own.length && npc.action.some(x => x.attack?.damage.length));
	for (const ruleset of ["2014", "2024"]) assert.ok(averageAt(averages[ruleset], "5", "hp").average > averageAt(averages[ruleset], "1", "hp").average);
});

const mean = list => list.reduce((sum, x) => sum + x, 0) / list.length;
/** The values of an NPC as the averages count them. */
function valuesOf (npc) {
	const attacks = npc.action.concat(npc.bonus, npc.reaction).filter(x => x.attack).map(x => x.attack);
	const dcs = saveDcs(Object.values(npcStat(npc)).filter(Array.isArray));
	return {
		hp: npc.hp.average, ac: npcStat(npc).ac, hit: mean(attacks.map(x => x.toHit)),
		damage: mean(attacks.filter(x => x.damage.length).map(x => x.damage.reduce((sum, d) => sum + average(d.dice), 0))),
		...(dcs.length ? {dc: mean(dcs)} : {}),
	};
}
const change = (npc, cr) => {
	const {rows} = ratingChanges(npc, cr, averages);
	return applyRating(npc, cr, rows, new Set(rows.filter(r => r.checked).map(r => r.id)));
};

test("ten monsters of the core books come to the averages of their new rating", opts, t => {
	// Two of each step, with the rating that they go to. The list is in the order of the data, so it is the same each time.
	const steps = [["1/4", "2"], ["2", "6"], ["5", "10"], ["10", "4"], ["8", "15"]];
	const picked = ["2014", "2024"].flatMap(ruleset => steps.map(([from, to]) => [core.filter(npc => npc.ruleset === ruleset && npc.cr === from)[3], to]));
	assert.equal(picked.length, 10);
	const all = {hp: [], ac: [], hit: [], damage: [], dc: []};
	for (const [npc, cr] of picked) {
		const next = change(npc, cr);
		const [old, now] = [valuesOf(npc), valuesOf(next)];
		assert.deepEqual([next.cr, next.pb, next.own], [cr, crToPb(cr), []], npc.name);
		for (const key of Object.keys(now)) {
			const [before, after] = [npc.cr, cr].map(x => averageAt(averages[npc.ruleset], x, key).average);
			// The NPC keeps its distance from the average. The rounding of the dice is less than 1 die for each part.
			const [is, should] = [now[key] / after, old[key] / before];
			const room = {hp: 6, ac: 1, hit: 0.6, damage: 3, dc: 0.6}[key] / after;
			assert.ok(Math.abs(is - should) <= room, `${npc.name} ${npc.cr} to ${cr}, ${key}: ${old[key]} to ${now[key]}, averages ${before} and ${after}`);
			all[key].push(is);
		}
	}
	for (const [key, list] of Object.entries(all)) {
		t.diagnostic(`${key}: ${(mean(list) * 100).toFixed(0)} % of the average of the new rating`);
		assert.ok(Math.abs(mean(list) - 1) < 0.25, `${key}: ${mean(list)}`);
	}
});

test("each monster of the core books goes to other ratings, and the form shows it", opts, () => {
	core.forEach((npc, i) => {
		for (const cr of ["0", "1/2", "7", "24", "29"].filter((_, j) => (i + j) % 5 === 0)) {
			const next = change(npc, cr);
			assert.deepEqual(npcOf(npcForm(next), npc, npcForm(npc)), {npc: next, errors: {}}, `${npc.name} to ${cr}`);
		}
	});
});
