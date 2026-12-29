// The averages of the monsters at each challenge rating, for the NPCs of the DM (shared/npc/npc-rating.js). They come from the
// monsters in the 5etools data of the operator, separately for the 2014 and the 2024 rules. The build computes them once.
import {ATTACK_LISTS, NPC_LISTS, statRuleset} from "../../shared/npc/npc.js";
import {readAttack} from "../../shared/npc/npc-attack.js";
import {parseDice} from "../../shared/dice.js";
import {saveDcs} from "../../shared/npc/npc-numbers.js";

const CR_RE = /^(\d{1,2}|1\/[248])$/;
const mean = list => (list.length ? list.reduce((sum, x) => sum + x, 0) / list.length : null);
const averageOf = dice => parseDice(dice).reduce((sum, x) => sum + x.sign * (x.type === "dice" ? x.count * (x.faces + 1) / 2 : x.value), 0);

/** The values of one monster. A monster with many attacks counts as much as one with a single attack. */
function valuesOf (stat) {
	const attacks = ATTACK_LISTS.flatMap(key => stat[NPC_LISTS[key]]).map(x => readAttack(x.entries)).filter(Boolean);
	return {
		hp: stat.hp || null, ac: stat.ac || null,
		hit: mean(attacks.map(x => x.toHit)),
		damage: mean(attacks.filter(x => x.damage.length).map(x => x.damage.reduce((sum, d) => sum + averageOf(d.dice), 0))),
		dc: mean(saveDcs(Object.values(NPC_LISTS).map(key => stat[key].map(x => x.entries)))),
	};
}

/** {hp: [6, 7, 8]} as {hp: [3, 7]}: the number of values and their average with two decimals. */
function averageRow (row) {
	const filled = Object.entries(row).filter(([, all]) => all.length);
	return Object.fromEntries(filled.map(([key, all]) => [key, [all.length, Math.round(mean(all) * 100) / 100]]));
}

/**
 * {2014: {"1/2": {hp: [number of monsters, average], ac, hit, damage, dc}}, 2024: ...}. `sources` is the source list of
 * the build. Homebrew does not count, or an upload could change what every DM gets.
 */
export function monsterAverages (stats, sources) {
	const bySource = new Map(sources.map(s => [s.id.toLowerCase(), s]));
	const lists = {2014: new Map(), 2024: new Map()};
	for (const stat of stats) {
		const source = bySource.get(stat.source.toLowerCase());
		const byCr = lists[statRuleset(stat) || source?.edition];
		if (!byCr || source?.homebrew || !CR_RE.test(stat.cr)) continue;
		if (!byCr.has(stat.cr)) byCr.set(stat.cr, {hp: [], ac: [], hit: [], damage: [], dc: []});
		const row = byCr.get(stat.cr);
		for (const [key, value] of Object.entries(valuesOf(stat))) if (value !== null) row[key].push(value);
	}
	const averages = byCr => Object.fromEntries([...byCr].map(([cr, row]) => [cr, averageRow(row)]));
	return {2014: averages(lists[2014]), 2024: averages(lists[2024])};
}
