// The encounter planner: how hard a fight is for a group, what to watch out for, and suggestions for monsters.
// The numbers of the books come from the server (server/data/game-tables.js). Without them, only the benchmark counts.
import {crToNumber} from "../util.js";
import {cryptoRandInt} from "../dice.js";
import {isNewerBook} from "./rules-version.js";
import {ruleFor} from "./rule-differences.js";

export const SHAPES = ["boss", "minions", "pair", "squad", "horde"];
/** What a group of monsters without a treasure entry in the data does not carry. */
const EMPTY_HANDED = new Set(["beast", "ooze", "plant"]);

const sum = numbers => numbers.reduce((a, b) => a + b, 0);
const typesOf = m => [m.type].flat().filter(Boolean);

/** A function that gives the experience points of a challenge rating, or null without a table or a rating. */
export function xpTable (tables) {
	const map = new Map(tables?.xp || []);
	return cr => (cr == null ? null : map.get(String(cr)) ?? null);
}

/** The experience points of one monster: its own ones when the data has them, else those of its challenge rating. */
export const monsterXp = (m, xpOf) => m.xp ?? xpOf(m.cr);

/** The factor of the 2014 rules for a number of monsters. A small group counts one step up, a large group one step down. */
export function groupFactor (tables, count, characters) {
	const table = tables?.multipliers;
	if (!table || !count) return 1;
	const steps = [0.5, ...table.map(([, factor]) => factor), 5];
	let at = 1 + table.findLastIndex(([from]) => count >= from);
	if (characters < 3) at++;
	else if (characters > 5) at--;
	return steps[at];
}

/** The experience points for each difficulty: the budgets of all characters together. null without the table. */
export function budgets (tables, ruleset, levels) {
	const table = tables?.budget?.[ruleset];
	if (!table || !levels.length) return null;
	return ruleFor(ruleset, "difficulties").map((id, i) => ({id, xp: sum(levels.map(level => table[Math.max(1, Math.min(20, level)) - 1][i]))}));
}

/** [average level of the group, share of the character levels], the highest level first. Below them, a quarter counts. */
const BENCHMARK_SHARES = [[17, 1], [11, 0.75], [5, 0.5]];

/**
 * The benchmark of Michael E. Shea (Sly Flourish, "The Lazy Encounter Benchmark"): a fight can be deadly when the
 * challenge ratings together are above a share of all character levels, or when one monster is far above the group.
 */
export function benchmark (levels, monsters) {
	if (!levels.length) return null;
	const average = sum(levels) / levels.length;
	const [, share] = BENCHMARK_SHARES.find(([level]) => average >= level) || [0, 0.25];
	const limit = sum(levels) * share;
	const single = average >= 5 ? average * 1.5 : average;
	const total = sum(monsters.map(m => crToNumber(m.cr) * m.count));
	const top = Math.max(0, ...monsters.map(m => crToNumber(m.cr)));
	return {total, limit, single, top, deadly: total > limit || top > single};
}

/**
 * How hard the fight is. `levels` are the levels of the characters, `monsters` are [{key, cr, count, legendary?, xp?}].
 * Returns {count, xp, each, adjusted, factor, budgets, rating, benchmark, unknown, hints}. `rating` is a difficulty,
 * "trivial" (2014, below the lowest), "over" (2024, above the highest) or null.
 */
export function assess ({levels, monsters, ruleset, tables}) {
	const xpOf = xpTable(tables);
	const count = sum(monsters.map(m => m.count));
	const xp = sum(monsters.map(m => (monsterXp(m, xpOf) ?? 0) * m.count));
	const factor = ruleFor(ruleset, "crowdsCountMore") ? groupFactor(tables, count, levels.length) : 1;
	const adjusted = Math.round(xp * factor);
	const limits = tables?.xp ? budgets(tables, ruleset, levels) : null;
	let rating = null;
	if (limits && count) {
		if (ruleFor(ruleset, "budgetIs") === "end") rating = limits.find(b => adjusted <= b.xp)?.id ?? "over";
		else rating = limits.findLast(b => adjusted >= b.xp)?.id ?? "trivial";
	}
	return {
		count, xp, adjusted, factor, budgets: limits, rating,
		each: levels.length ? Math.floor(xp / levels.length) : 0,
		benchmark: benchmark(levels, monsters),
		unknown: sum(monsters.filter(m => m.cr == null && m.xp == null).map(m => m.count)),
		hints: hintsFor(levels, monsters, count),
	};
}

/** What experienced DMs and the books warn about, as ids. The texts are in the client. */
function hintsFor (levels, monsters, count) {
	if (!levels.length || !count) return [];
	const out = [];
	const lowest = Math.min(...levels);
	const average = sum(levels) / levels.length;
	const top = Math.max(...monsters.map(m => crToNumber(m.cr)));
	if (top > lowest) out.push("strong");
	if (count > levels.length * 2) out.push("many");
	else if (average < 3 && count > levels.length) out.push("fragile");
	if (count === 1 && levels.length > 2) out.push(monsters.some(m => m.count && m.legendary) ? "aloneLegendary" : "alone");
	// The same monster can have a row for each round.
	if (new Set(monsters.filter(m => m.count).map(m => m.npcId || m.key || m.k)).size > 3) out.push("kinds");
	if (sum(monsters.filter(m => m.cr === "0").map(m => m.count)) > 2) out.push("tiny");
	if (Math.max(...levels) - lowest > 2) out.push("spread");
	return out;
}

// ----- Suggestions -----

/** Does the monster live there? "any" in the data fits every place. */
export const livesIn = (m, place) => !place || (m.places || []).some(p => p === place || p === "any" || p.startsWith(`${place},`));

/**
 * The monsters of the core books that fit the rules version. The 2024 rules can use the older monsters, but a group of the
 * 2014 rules does not have the ones that stand only in a newer book. `bookOf(source)` gives {group, edition}.
 */
export const coreMonsters = (entries, {ruleset, bookOf}) => entries.filter(m => {
	const book = bookOf(m.source);
	return book?.group === "core" && !isNewerBook(book.edition, ruleset);
});

/** Monsters that a suggestion can use: with a rating above 0, no single persons, and no old print when a new one is there. */
export function suggestionPool (entries, {ruleset, yearOf, xpOf}) {
	const best = new Map();
	for (const m of entries) {
		const xp = monsterXp(m, xpOf);
		if (!xp || m.cr === "0" || m.named) continue;
		const name = m.name.toLowerCase();
		const have = best.get(name);
		const fits = yearOf(m.source) === ruleset;
		if (!have || (fits && !have.fits)) best.set(name, {...m, xp, fits});
	}
	return [...best.values()].sort((a, b) => a.xp - b.xp);
}

/** Two groups that share the experience points almost equally, or one group of all. */
function squadGroups (size, rand) {
	if (size > 2 && rand(2) === 1) return [{count: Math.ceil(size / 2), share: 0.55}, {count: Math.floor(size / 2), share: 0.45}];
	return [{count: Math.max(2, size), share: 1}];
}

/** Whether two monsters fit together: they share a type or a place. */
function fitTogether (a, b) {
	const places = (a.places || []).filter(p => p !== "any");
	return typesOf(b).some(type => typesOf(a).includes(type)) || places.some(p => (b.places || []).includes(p));
}

/** The groups of a shape: a number of monsters and their share of the experience points. */
function groupsOf (shape, size, rand) {
	const between = (a, b) => a + rand(Math.max(1, b - a + 1)) - 1;
	switch (shape) {
		case "boss": return [{count: 1, share: 1}];
		case "minions": return [{count: 1, share: 0.6}, {count: between(size, size + 2), share: 0.4}];
		case "pair": return [{count: 1, share: 0.55}, {count: 1, share: 0.45}];
		case "squad": return squadGroups(size, rand);
		default: return [{count: 1, share: 0.25}, {count: between(size * 2 - 1, size * 2 + 2), share: 0.75}];
	}
}

/** The span of adjusted experience points that a difficulty covers, and the point to aim for. */
function spanOf (limits, difficulty, ruleset) {
	const at = limits.findIndex(b => b.id === difficulty);
	if (at < 0) return null;
	if (ruleFor(ruleset, "budgetIs") === "end") return {min: at ? limits[at - 1].xp + 1 : 1, max: limits[at].xp, aim: limits[at].xp};
	const max = limits[at + 1] ? limits[at + 1].xp - 1 : Math.round(limits[at].xp * 1.3);
	return {min: limits[at].xp, max, aim: Math.round((limits[at].xp + max) / 2)};
}

/**
 * Up to `n` different fights of a difficulty: [{shape, monsters: [{...entry, count}], result}]. `pool` comes from
 * suggestionPool. The monsters of one fight share a type or a place, so that they fit together.
 */
export function suggestEncounters ({pool, levels, tables, ruleset, difficulty, shape = null, type = null, place = null, n = 4, rand = cryptoRandInt}) {
	const limits = budgets(tables, ruleset, levels);
	const span = limits && spanOf(limits, difficulty, ruleset);
	if (!span) return [];
	const average = sum(levels) / levels.length;
	const maxCr = Math.max(1, average >= 5 ? average * 1.5 : average);
	const fits = pool.filter(m => crToNumber(m.cr) <= maxCr && (!type || typesOf(m).includes(type)) && livesIn(m, place));
	const pick = list => list[rand(list.length) - 1];
	const near = (list, xp) => {
		const close = list.filter(m => m.xp <= xp * 1.1 && m.xp >= xp * 0.6);
		return close.length ? pick(close) : null;
	};
	const out = [];
	const seen = new Set();
	for (let tries = 0; tries < 150 && out.length < n; tries++) {
		const form = shape || pick(SHAPES);
		const groups = groupsOf(form, levels.length, rand);
		const factor = ruleFor(ruleset, "crowdsCountMore") ? groupFactor(tables, sum(groups.map(g => g.count)), levels.length) : 1;
		const monsters = [];
		for (const g of groups) {
			const lead = monsters[0];
			const others = lead ? fits.filter(m => m.k !== lead.k && fitTogether(lead, m)) : fits;
			const found = near(others, (span.aim * g.share) / factor / g.count);
			if (!found) break;
			monsters.push({...found, count: g.count});
		}
		if (monsters.length < groups.length) continue;
		// The last group fills what is left of the budget, or gives back what is too much.
		const last = monsters.at(-1);
		const rate = () => assess({levels, monsters, ruleset, tables});
		const most = (form === "horde" ? levels.length * 3 : levels.length * 2) - sum(monsters.slice(0, -1).map(m => m.count));
		let result = rate();
		if (last.count > 1) {
			while ((result.adjusted > span.max || last.count > most) && last.count > 2) {
				last.count--;
				result = rate();
			}
			while (last.count < most) {
				last.count++;
				const next = rate();
				if (next.adjusted > span.max) {
					last.count--;
					break;
				}
				result = next;
			}
		}
		const id = monsters.map(m => `${m.count}${m.k}`).join();
		if (result.adjusted < span.min || result.adjusted > span.max || seen.has(id)) continue;
		seen.add(id);
		out.push({shape: form, monsters, result});
	}
	return out;
}

/** Does the monster carry coins? The 2024 data says so for each monster. Older monsters do it unless they are animals or alike. */
export const carriesTreasure = (m, year) => (year === "2024" ? (m.treasure || []).length > 0 : !typesOf(m).some(x => EMPTY_HANDED.has(x)));
