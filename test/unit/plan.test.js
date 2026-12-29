// The plan for later levels: the character always comes first, and planned answers go into it at the level-up.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex, seededRand} from "../helpers/helpers.mjs";
import {answer, fill, open} from "../../shared/engine/decisions.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {atLevel, broughtBy, hasPlan, planAnswers, planClass, plannedLevel, takePlan} from "../../shared/engine/plan.js";
import {newCharacter, validateCharacter} from "../../shared/character.js";

let idx;
before(async () => {
	({idx} = await fixtureIndex());
});

const FIGHTER = "fighter|tst";
const WIZARD = "wizard|tst";
/** A finished character. */
function hero (cls, level, seed = 1) {
	const {char, result} = fill({...newCharacter({ruleset: "2024", name: "Pia"}), species: {key: "testling|tst"}, background: {key: "sentinel|tst"}, levels: Array.from({length: level}, () => ({class: cls, hp: null}))}, idx, {rand: seededRand(seed)});
	assert.equal(open(result).length, 0);
	return char;
}
const now = char => evaluate(char, idx);
const view = (char, level) => atLevel(char, idx, level, now(char));
/** One answer of the player on the page of a planned level. */
const plan = (char, level, id, value) => {
	const shown = view(char, level);
	return planAnswers(char, shown, answer(shown.char, idx, id, value).char);
};
const gain = (char, cls) => ({...char, levels: [...char.levels, {class: cls, hp: null}]});

test("plan: a level more, the levels between and a level less", () => {
	const char = hero(FIGHTER, 1);
	assert.equal(hasPlan(char), false);
	const four = planClass(char, 4, FIGHTER);
	assert.equal(plannedLevel(four), 4);
	assert.equal(four.levels.length, 1, "the character stays");
	const mixed = planClass(four, 3, WIZARD);
	assert.deepEqual(mixed.plan.levels.map(l => l.class), [FIGHTER, FIGHTER, WIZARD, FIGHTER]);
	assert.equal(view(mixed, 4).result.sheet.totalLevel, 4);
	assert.equal(view(mixed, 3).result.sheet.classes.length, 2);
	assert.equal(plannedLevel(planClass(mixed, 3, null)), 2);
	assert.equal("plan" in planClass(mixed, 2, null), false, "an empty plan leaves nothing behind");
	assert.equal(planClass(char, 1, WIZARD), char, "a level that the character has");
	assert.deepEqual(validateCharacter(mixed).plan, mixed.plan);
});

test("plan: the page of a level has the decisions that the level brings", () => {
	const char = planClass(hero(FIGHTER, 2), 4, FIGHTER);
	const ids = level => [...broughtBy(view(char, level - 1).result, view(char, level).result)];
	assert.ok(ids(3).includes(`subclass:${FIGHTER}`), ids(3).join());
	assert.ok(ids(4).some(id => id.startsWith("L4:")), ids(4).join());
	assert.ok(!ids(4).includes(`subclass:${FIGHTER}`));
});

test("plan: planned answers show at their level and go into the character at the level-up", () => {
	let char = planClass(hero(FIGHTER, 2), 4, FIGHTER);
	char = plan(char, 3, `subclass:${FIGHTER}`, "fighter|tst|champion|tst");
	char = plan(char, 4, "L4:asi", "ability score improvement|tst");
	assert.deepEqual(char.subclasses, {});
	assert.equal(view(char, 3).result.sheet.classes[0].subclass.name, "Champion");
	const three = takePlan(gain(char, FIGHTER), idx, now(char));
	assert.deepEqual(three.taken, [`subclass:${FIGHTER}`]);
	assert.equal(three.char.subclasses[FIGHTER], "fighter|tst|champion|tst");
	assert.equal(plannedLevel(three.char), 4, "the rest of the plan stays");
	const four = takePlan(gain(three.char, FIGHTER), idx, now(three.char));
	assert.equal(four.char.choices["L4:asi"], "ability score improvement|tst");
	assert.equal("plan" in four.char, false);
	assert.deepEqual(four.lost, []);
});

test("plan: an answer that the data lost is named, and its decision stays open", () => {
	let char = planClass(hero(FIGHTER, 2), 3, FIGHTER);
	char = plan(char, 3, `subclass:${FIGHTER}`, "fighter|tst|gone|tst");
	char = {...char, plan: {...char.plan, subclasses: {[FIGHTER]: "fighter|tst|gone|tst"}}};
	const res = takePlan(gain(char, FIGHTER), idx, now(char));
	assert.deepEqual(res.lost, [{id: `subclass:${FIGHTER}`, value: "fighter|tst|gone|tst"}]);
	assert.deepEqual(res.char.subclasses, {});
	assert.ok(open(res.result).some(d => d.id === `subclass:${FIGHTER}`));
});

test("plan: lists of spells keep what the character has, and each planned entry has its place", () => {
	const char = planClass(hero(WIZARD, 1), 3, WIZARD);
	const own = structuredClone(char.pools);
	const at = [1, 2, 3].map(level => view(char, level).result.pools);
	const pool = at[2].find(p => own[p.id]?.length && p.limit > at[0].find(q => q.id === p.id)?.limit);
	assert.ok(pool, "the fixtures have a list that grows");
	const limit = level => at[level - 1].find(p => p.id === pool.id).limit;
	const free = pool.options.map(o => o.value).filter(v => !own[pool.id].includes(v));
	const more = Math.min(free.length, limit(3) - own[pool.id].length);
	assert.ok(more > 0);
	const picked = free.slice(0, more);
	const planned = plan(char, 3, pool.id, [...own[pool.id], ...picked]);
	assert.deepEqual(planned.pools, own);
	assert.deepEqual(view(planned, 3).char.pools[pool.id], [...own[pool.id], ...picked]);
	const early = Math.min(more, limit(2) - own[pool.id].length);
	assert.deepEqual(view(planned, 2).char.pools[pool.id], [...own[pool.id], ...picked.slice(0, early)]);
	// The player takes the first one out again. The others keep their places.
	const less = plan(planned, 3, pool.id, [...own[pool.id], ...picked.slice(1)]);
	assert.deepEqual(view(less, 3).char.pools[pool.id], [...own[pool.id], ...picked.slice(1)]);
	assert.deepEqual(validateCharacter(less).plan.pools, less.plan?.pools ?? {});
	// An entry of the character itself cannot leave in the plan.
	const without = plan(planned, 3, pool.id, picked);
	assert.deepEqual(view(without, 3).char.pools[pool.id], [...own[pool.id], ...picked]);
	const two = takePlan(gain(planned, WIZARD), idx, now(planned));
	assert.deepEqual(two.char.pools[pool.id], [...own[pool.id], ...picked.slice(0, early)]);
	const three = takePlan(gain(two.char, WIZARD), idx, now(two.char));
	assert.deepEqual(three.char.pools[pool.id], [...own[pool.id], ...picked]);
});

test("plan: a spell that the data lost leaves only its own place open", () => {
	const char = planClass(hero(WIZARD, 1), 2, WIZARD);
	const before2 = view(char, 1).result.pools;
	const pool = view(char, 2).result.pools.find(p => char.pools[p.id]?.length && p.limit > before2.find(q => q.id === p.id)?.limit);
	const own = char.pools[pool.id];
	const good = pool.options.map(o => o.value).find(v => !own.includes(v));
	const places = [...own.map(() => null), "gone|tst", good].slice(0, pool.limit);
	const res = takePlan(gain({...char, plan: {...char.plan, choices: {}, subclasses: {}, pools: {[pool.id]: places}}}, WIZARD), idx, now(char));
	assert.deepEqual(res.lost.map(l => l.id), [pool.id]);
	assert.deepEqual(res.lost[0].value, ["gone|tst"]);
	assert.ok(!res.char.pools[pool.id].includes("gone|tst"));
	if (places.includes(good)) assert.ok(res.char.pools[pool.id].includes(good));
});

test("plan: an old answer of a lost level gives way to the plan", () => {
	let char = planClass({...hero(FIGHTER, 2), subclasses: {[FIGHTER]: "fighter|tst|spellblade|tst"}}, 3, FIGHTER);
	assert.equal(view(char, 3).result.sheet.classes[0].subclass.name, "Spellblade");
	char = plan(char, 3, `subclass:${FIGHTER}`, "fighter|tst|champion|tst");
	assert.equal(view(char, 3).result.sheet.classes[0].subclass.name, "Champion");
	assert.equal(takePlan(gain(char, FIGHTER), idx, now(char)).char.subclasses[FIGHTER], "fighter|tst|champion|tst");
});
