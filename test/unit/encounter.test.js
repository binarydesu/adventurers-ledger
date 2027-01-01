// The encounter planner: difficulty, benchmark, hints, suggestions, the stored form and the combatants. All numbers are invented.
import {test} from "node:test";
import assert from "node:assert/strict";
import {decodeMonsterList} from "../../client/src/lib/monster-list.js";
import {withFacts} from "../../client/src/components/party/encounter-monsters.js";
import {assess, benchmark, budgets, carriesTreasure, coreMonsters, groupFactor, suggestEncounters, suggestionPool, xpTable} from "../../shared/engine/encounter.js";
import {ENCOUNTER_LIMITS, fighters, parseEncounter} from "../../shared/encounter-plan.js";
import {TreasuryError} from "../../shared/treasury.js";
import {monsterFields, newMonsters, newPlayer} from "../../shared/initiative.js";

const crs = ["0", "1/8", "1/4", "1/2", ...Array.from({length: 10}, (_, i) => String(i + 1))];
const perLevel = steps => Array.from({length: 20}, (_, i) => steps.map(n => n * (i + 1)));
const tables = {
	xp: crs.map((cr, i) => [cr, i * 20]), // CR 0 gives 0, CR 1 gives 80
	budget: {2024: perLevel([40, 80, 120]), 2014: perLevel([20, 40, 60, 80])},
	multipliers: [[1, 1], [2, 1.5], [3, 2], [7, 2.5]],
};
const m = (cr, count = 1, more = {}) => ({key: `m${cr}|t`, name: `M${cr}`, cr, count, ...more});
const rate = (levels, monsters, ruleset = "2024") => assess({levels, monsters, ruleset, tables});

test("2024: a budget is the most that a difficulty can have", () => {
	const levels = [1, 1, 1, 1]; // 160, 320, 480
	assert.deepEqual(budgets(tables, "2024", levels).map(b => b.xp), [160, 320, 480]);
	assert.equal(rate(levels, [m("1", 2)]).rating, "low", "160 XP is still low");
	assert.equal(rate(levels, [m("1", 2), m("1/8")]).rating, "moderate");
	assert.equal(rate(levels, [m("1", 6)]).rating, "high");
	assert.equal(rate(levels, [m("1", 7)]).rating, "over");
	assert.equal(rate(levels, []).rating, null);
	assert.equal(rate(levels, [m("1", 3)]).each, 60);
});

test("2014: a difficulty starts at its threshold, and many monsters count more", () => {
	const levels = [1, 1, 1, 1]; // 80, 160, 240, 320
	assert.equal(rate(levels, [m("1/2")], "2014").rating, "trivial");
	assert.equal(rate(levels, [m("1")], "2014").rating, "easy");
	const three = rate(levels, [m("1/2", 3)], "2014");
	assert.deepEqual([three.xp, three.factor, three.adjusted, three.rating], [180, 2, 360, "deadly"]);
	assert.equal(three.each, 45, "the characters get the experience points without the factor");
	// A small group counts one step up, a large group one step down.
	assert.deepEqual([2, 4, 6].map(n => groupFactor(tables, 3, n)), [2.5, 2, 1.5]);
	assert.deepEqual([2, 4, 6].map(n => groupFactor(tables, 1, n)), [1.5, 1, 0.5]);
	assert.equal(groupFactor(tables, 20, 2), 5);
	assert.equal(groupFactor(null, 5, 4), 1);
});

test("the benchmark compares the challenge ratings with the levels", () => {
	assert.deepEqual([benchmark([4, 4, 4, 4], [m("1", 4)]).limit, benchmark([4, 4, 4, 4], [m("1", 4)]).deadly], [4, false]);
	assert.equal(benchmark([4, 4, 4, 4], [m("1", 5)]).deadly, true);
	assert.equal(benchmark([5, 5, 5, 5], [m("2", 5)]).deadly, false, "half of the levels from level 5");
	assert.equal(benchmark([11, 11], [m("8", 2)]).limit, 16.5);
	assert.equal(benchmark([17, 17], [m("8", 2)]).limit, 34);
	const single = benchmark([6, 6, 6, 6, 6, 6], [m("10")]);
	assert.deepEqual([single.total <= single.limit, single.deadly], [true, true], "one monster far above the group");
	assert.equal(benchmark([], [m("1")]), null);
});

test("without tables, only the benchmark counts, and nothing breaks", () => {
	for (const none of [null, {}, {xp: null, budget: {2024: null, 2014: null}, multipliers: null}]) {
		const res = assess({levels: [3, 3], monsters: [m("1", 2)], ruleset: "2024", tables: none});
		assert.deepEqual([res.rating, res.budgets, res.count, res.benchmark.deadly], [null, null, 2, true]);
	}
	assert.equal(xpTable(tables)(null), null);
	assert.equal(rate([3, 3], [{key: "x|t", name: "X", cr: null, count: 2}]).unknown, 2);
});

test("a monster with its own experience points counts with them, in both rules versions", () => {
	const own = xp => ({...m("1", 2), xp});
	for (const ruleset of ["2014", "2024"]) {
		const of = monster => assess({levels: [3, 3], monsters: [monster], ruleset, tables}).xp;
		assert.deepEqual([of(own(0)), of(own(70)), of(own(undefined))], [0, 140, of(m("1", 2))]);
	}
	assert.equal(rate([3, 3], [{key: "x|t", name: "X", cr: null, xp: 0, count: 2}]).unknown, 0);
	const pool = suggestionPool([entry("Frog", "1", "beast", {xp: 0}), entry("Odd", "1", "beast", {xp: 77})], {ruleset: "2024", yearOf: () => "2024", xpOf: xpTable(tables)});
	assert.deepEqual(pool.map(x => [x.name, x.xp]), [["Odd", 77]]);
});

test("the planner takes the own experience points from the list of the monsters, also for a saved encounter", () => {
	const [listed] = decodeMonsterList({monsters: [["Frog", "T24", "0", "T", "beast", 1, "", null, [], [], "", 0]]});
	assert.equal(listed.xp, 0);
	assert.equal(withFacts({key: listed.k, name: "Frog", cr: "0", count: 1}, new Map([[listed.k, listed]])).xp, 0);
	assert.equal(decodeMonsterList({monsters: [["Frog", "T24", "0", "T", "beast", 1, "", null, [], [], "", "<b>"]]})[0].xp, undefined);
});

test("hints name what goes wrong at the table", () => {
	const has = (levels, monsters) => rate(levels, monsters).hints;
	assert.deepEqual(has([5, 5, 5, 5], [m("1", 4)]), []);
	assert.deepEqual(has([5, 5, 5, 5], [m("1", 9)]), ["many"]);
	assert.deepEqual(has([1, 1, 1, 1], [m("1/8", 5)]), ["fragile"]);
	assert.deepEqual(has([5, 5, 5, 5], [m("6")]), ["strong", "alone"]);
	assert.deepEqual(has([5, 5, 5, 5], [m("1/4"), m("6")]), ["strong"], "one strong monster in the group is enough");
	assert.deepEqual(has([5, 5, 5, 5], [m("4", 1, {legendary: true})]), ["aloneLegendary"]);
	assert.deepEqual(has([5, 5], [m("4")]), []);
	assert.deepEqual(has([5, 5, 5, 5], ["1", "2", "3", "4"].map(cr => m(cr))), ["kinds"]);
	assert.deepEqual(has([5, 5, 5, 5], [m("0", 3)]), ["tiny"]);
	assert.deepEqual(has([5, 5, 5, 1], [m("1", 2)]), ["spread"]);
	assert.deepEqual(has([], [m("1")]), []);
});

const entry = (name, cr, type, more = {}) => ({k: `${name}|t24`.toLowerCase(), name, source: "T24", cr, type, ...more});

test("the pool leaves out persons, CR 0 and old prints", () => {
	const yearOf = s => (s === "T24" ? "2024" : "2014");
	const entries = [entry("Wolf", "1/4", "beast"), {...entry("Wolf", "1/4", "beast"), k: "wolf|t14", source: "T14"}, entry("Sir Test", "3", "humanoid", {named: true}), entry("Rat", "0", "beast"), entry("Blob", null, "ooze"), {...entry("Old Bear", "2", "beast"), source: "T14"}];
	const names = ruleset => suggestionPool(entries, {ruleset, yearOf, xpOf: xpTable(tables)}).map(x => `${x.name} ${x.source}`);
	assert.deepEqual(names("2024"), ["Wolf T24", "Old Bear T14"]);
	assert.deepEqual(names("2014"), ["Wolf T14", "Old Bear T14"]);
});

test("suggestions keep the difficulty, the theme and the size of the group", () => {
	const kinds = [["fiend", ["swamp"]], ["beast", ["forest"]], ["undead", ["any"]]];
	const entries = kinds.flatMap(([type, places]) => crs.slice(1).flatMap(cr => [1, 2].map(n => entry(`${type} ${cr} ${n}`, cr, type, {places}))));
	const pool = suggestionPool(entries, {ruleset: "2024", yearOf: () => "2024", xpOf: xpTable(tables)});
	let seed = 7;
	const rand = n => 1 + ((seed = (seed * 48271) % 2147483647) % n);
	let total = 0;
	for (const [ruleset, difficulties] of [["2024", ["low", "moderate", "high"]], ["2014", ["easy", "medium", "hard", "deadly"]]]) {
		for (const levels of [[1, 1, 1, 1], [3, 3, 3], [5, 5, 5, 5, 5], [8, 8, 8, 8, 8, 8]]) {
			for (const difficulty of difficulties) {
				const found = suggestEncounters({pool, levels, tables, ruleset, difficulty, rand});
				total += found.length;
				for (const s of found) {
					assert.equal(s.result.rating, difficulty, `${ruleset} ${levels} ${difficulty}`);
					assert.ok(s.result.count <= levels.length * (s.shape === "horde" ? 3 : 2), `${s.shape} with ${s.result.count} monsters`);
					assert.ok(s.result.benchmark.top <= Math.max(1, s.result.benchmark.single));
					assert.ok(s.monsters.every(x => x.count >= 1));
				}
				assert.equal(new Set(found.map(s => s.monsters.map(x => x.count + x.k).join())).size, found.length, "no suggestion twice");
			}
		}
	}
	assert.ok(total > 60, `only ${total} suggestions`);
	const only = suggestEncounters({pool, levels: [1, 1, 1, 1], tables, ruleset: "2024", difficulty: "moderate", type: "beast", shape: "squad", rand});
	assert.ok(only.length && only.every(s => s.shape === "squad" && s.monsters.every(x => x.type === "beast")));
	const swamp = suggestEncounters({pool, levels: [1, 1, 1, 1], tables, ruleset: "2024", difficulty: "moderate", place: "swamp", rand});
	assert.ok(swamp.length && swamp.every(s => s.monsters.every(x => x.type !== "beast")), "a monster of any place fits the swamp");
	assert.deepEqual(suggestEncounters({pool, levels: [5], tables: {}, ruleset: "2024", difficulty: "low"}), []);
	assert.deepEqual(suggestEncounters({pool: [], levels: [5], tables, ruleset: "2024", difficulty: "low"}), []);
	assert.deepEqual(suggestEncounters({pool, levels: [], tables, ruleset: "2024", difficulty: "low"}), []);
});

test("who carries coins", () => {
	assert.equal(carriesTreasure({type: "beast"}, "2014"), false);
	assert.equal(carriesTreasure({type: ["humanoid"]}, "2014"), true);
	assert.equal(carriesTreasure({type: "humanoid"}, "2024"), false);
	assert.equal(carriesTreasure({type: "beast", treasure: ["any"]}, "2024"), true);
});

const isId = v => typeof v === "string" && /^[a-z0-9]{12}$/.test(v);
const parse = input => parseEncounter(input, {id: "enc000000001", version: 1, isId});

test("parseEncounter checks each field and keeps nothing else", () => {
	const full = parse({name: " Bridge ", monsters: [{key: "Wolf|TST", name: "Wolf", cr: "1/4", count: 3, extra: 1}], absent: ["char00000001", "char00000001"], guests: [3, 20], note: "Fog.\nCold.", lootId: "drop00000001", extra: true});
	assert.deepEqual(full, {id: "enc000000001", version: 1, name: "Bridge", monsters: [{key: "wolf|tst", name: "Wolf", cr: "1/4", count: 3}], absent: ["char00000001"], guests: [3, 20], note: "Fog.\nCold.", lootId: "drop00000001"});
	assert.deepEqual(parse({name: "x"}), {id: "enc000000001", version: 1, name: "x", monsters: [], absent: [], guests: [], note: "", lootId: null});
	const wolf = {key: "wolf|tst", name: "Wolf", cr: "1", count: 1};
	for (const input of [null, [], {}, {name: ""}, {name: "x", monsters: {}}, {name: "x", monsters: [wolf, wolf]}, {name: "x", monsters: [null]},
		...[{key: ""}, {key: "<b>"}, {key: 5}, {key: "k".repeat(201)}, {name: ""}, {cr: 1}, {cr: "1/3"}, {cr: "x"}, {count: 0}, {count: 31}, {count: 1.5}, {count: "2"}].map(bad => ({name: "x", monsters: [{...wolf, ...bad}]})),
		{name: "x", monsters: Array.from({length: ENCOUNTER_LIMITS.monsters + 1}, (_, i) => ({...wolf, key: `m${i}|t`}))},
		{name: "x", guests: [0]}, {name: "x", guests: [21]}, {name: "x", guests: Array(11).fill(1)}, {name: "x", absent: ["../x"]}, {name: "x", absent: "abc"},
		{name: "x", note: 5}, {name: "x", note: "n".repeat(2001)}, {name: "x", note: "a\u0000b"}, {name: "x", lootId: "no"}]) {
		assert.throws(() => parse(input), TreasuryError, JSON.stringify(input)?.slice(0, 80));
	}
});

test("fighters are the members that take part and the guests", () => {
	const members = [{characterId: "a", summary: {level: 4}}, {characterId: "b", summary: {level: 5}}, {characterId: "c"}];
	const {present, levels} = fighters({absent: ["b"], guests: [2]}, members);
	assert.deepEqual([present.map(p => p.characterId), levels], [["a", "c"], [4, 1, 2]]);
});

test("a sidekick counts as a character of its level, until the DM leaves it out", () => {
	const members = [{characterId: "a", summary: {level: 4}}];
	const sidekicks = [{id: "n1", sidekick: {name: "x", level: 3}}, {id: "n2", sidekick: {name: "x", level: 6}}];
	const of = absent => {
		const {helpers, levels} = fighters({absent, guests: [2]}, members, sidekicks);
		return [helpers.map(x => x.id), levels];
	};
	assert.deepEqual([of([]), of(["n1"]), of(["a", "n1", "n2"])], [[["n1", "n2"], [4, 3, 6, 2]], [["n2"], [4, 6, 2]], [[], [2]]]);
});

test("new combatants: numbers go on, and a group shares one value", () => {
	let n = 0;
	const newId = () => `id${++n}`;
	let value = 10;
	const list = [newPlayer({name: "Ann"}, newId), {id: "z", name: "Wolf 1"}];
	const fields = monsterFields({k: "wolf|t", init: 2, hp: 11, ac: 13});
	const pack = newMonsters(list, "Wolf", 2, fields, {group: true, roll: () => value++, newId});
	assert.deepEqual(pack.map(c => [c.name, c.init, c.hp, c.monsterKey]), [["Wolf 2", 10, 11, "wolf|t"], ["Wolf 3", 10, 11, "wolf|t"]]);
	assert.equal(new Set(pack.map(c => c.group)).size, 1);
	assert.equal(new Set(pack.map(c => c.id)).size, 2);
	assert.deepEqual(newMonsters([], "Wolf", 2, fields, {group: false, roll: () => value++, newId}).map(c => [c.init, c.group]), [[11, undefined], [12, undefined]]);
	assert.deepEqual(newMonsters([], "Bear", 1, fields, {group: true, roll: () => null, newId}).map(c => [c.name, c.init, c.group]), [["Bear", null, undefined]]);
	assert.equal(newMonsters([], "Bear", 1, {...fields, init: 0}, {group: true, roll: () => 9, newId})[0].init, 0);
});

test("suggestions: the core books of a 2014 group leave out what stands only in a newer book, and 2024 keeps the older ones", () => {
	const books = {OLD: {group: "core", edition: "2014"}, NEW: {group: "core", edition: "2024"}, ADV: {group: "adventure", edition: "2014"}};
	const entries = Object.keys(books).map(source => ({name: `Beast of ${source}`, source}));
	const names = ruleset => coreMonsters(entries, {ruleset, bookOf: source => books[source]}).map(m => m.source);
	assert.deepEqual(names("2014"), ["OLD"]);
	assert.deepEqual(names("2024"), ["OLD", "NEW"]);
});
