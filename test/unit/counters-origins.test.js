// The free uses of granted spells: one counter for each origin of a spell, and one for a list that shares its uses.
import {before, test} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {buildCounters, freeUseCounters} from "../../shared/engine/counters.js";
import {applyCast, castChoices} from "../../shared/engine/casting.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {favoriteId, favoriteRows, FAVORITE_RE} from "../../shared/engine/favorites.js";
import {levelChanges} from "../../shared/engine/level-changes.js";
import {restState} from "../../shared/engine/rest.js";
import {spellBoxes} from "../../shared/engine/spell-list.js";
import {newCharacter, newState, validateState} from "../../shared/character.js";

let idx;
before(async () => {
	({idx} = await fixtureIndex());
});

/** An index where the species Testling and the feats "Gift" and "Boon" give these spells. */
function withSpells ({species, gift, boon}) {
	const innate = daily => [{innate: {1: {daily}}}];
	const races = new Map(idx.races);
	races.set("testling|tst", {...races.get("testling|tst"), additionalSpells: species && innate(species)});
	const feats = new Map(idx.feats);
	for (const [name, daily] of [["Gift", gift], ["Boon", boon]]) if (daily) feats.set(`${name.toLowerCase()}|tst`, {name, source: "TST", category: "G", entries: ["x"], additionalSpells: innate(daily)});
	return {...idx, races, feats};
}
const hero = (feats = [], state = newState()) => ({...newCharacter({ruleset: "2024"}), species: {key: "testling|tst"}, levels: [{class: "fighter|tst", hp: null}], pools: {"extra:feats": feats}, state});
const freeUses = result => result.sheet.resources.filter(r => r.origin?.spell).map(r => [r.id, r.name, r.max, r.origin.name]);
const rowsOf = (result, data) => {
	const {boxes, other} = spellBoxes(result, data);
	return [...boxes, ...(other ? [other] : [])].flatMap(b => b.groups).flatMap(g => g.rows);
};
/** The choices of a cast of this spell from this origin. */
const cast = (char, data, key, origin) => {
	const result = evaluate(char, data);
	const row = rowsOf(result, data).find(r => r.key === key && r.from.name === origin);
	return castChoices({spell: data.spells.get(key), row, sheet: result.sheet, state: char.state, ruleset: "2024"});
};

const EXAMPLE = {species: {1: ["bolt|tst", "veil|tst"]}, gift: {"1e": ["bolt|tst"]}};
const FIRST = "res:spell:bolt-tst";
const SECOND = "res:spell:bolt-tst:feat:gift";

test("a species with a shared list and a feat with the same spell have one counter each, and each names its origin", () => {
	const data = withSpells(EXAMPLE);
	assert.deepEqual(freeUses(evaluate(hero(["gift|tst"]), data)), [
		[FIRST, "Bolt / Veil (Testling)", 1, "Testling"],
		[SECOND, "Bolt (Gift)", 1, "Gift"],
	]);
});

test("an \"e\" gives each spell its own uses, and a list without it shares them", () => {
	const only = species => freeUses(evaluate(hero(), withSpells({species})));
	assert.deepEqual(only({"2e": ["bolt|tst", "veil|tst"]}), [[FIRST, "Bolt", 2, "Testling"], ["res:spell:veil-tst", "Veil", 2, "Testling"]]);
	assert.deepEqual(only({2: ["bolt|tst", "veil|tst"]}), [[FIRST, "Bolt / Veil", 2, "Testling"]]);
	assert.deepEqual(only({1: ["bolt|tst"]}), [[FIRST, "Bolt", 1, "Testling"]], "one spell keeps its id and its name");
	assert.deepEqual(only({1: ["bolt|tst"], "2e": ["bolt|tst"]}), [[FIRST, "Bolt", 1, "Testling"]], "one origin has one counter for a spell");
});

test("two counters of one name have the origin in the name", () => {
	const data = withSpells({species: {1: ["bolt|tst"]}, gift: {1: ["bolt|tst"]}, boon: {1: ["veil|tst"]}});
	assert.deepEqual(freeUses(evaluate(hero(["gift|tst", "boon|tst"]), data)).map(r => r[1]), ["Bolt (Testling)", "Bolt (Gift)", "Veil"]);
});

test("a cast takes the use from the counter of the chosen origin, and a rest gives it back", () => {
	const data = withSpells(EXAMPLE);
	const char = hero(["gift|tst"]);
	const [own, gift] = ["Testling", "Gift"].map(origin => cast(char, data, "bolt|tst", origin).choices);
	assert.deepEqual([own.map(c => c.id), gift.map(c => c.id)], [[`use:${FIRST}`], [`use:${SECOND}`]]);
	applyCast(char.state, gift[0], {key: "bolt|tst"});
	assert.deepEqual(char.state.resourcesUsed, {[SECOND]: 1});
	assert.equal(cast(char, data, "bolt|tst", "Gift").spent, "Bolt (Gift)");
	// The other spell of a shared list takes the same use.
	applyCast(char.state, cast(char, data, "veil|tst", "Testling").choices[0], {key: "veil|tst"});
	assert.deepEqual(char.state.resourcesUsed, {[FIRST]: 1, [SECOND]: 1});
	assert.deepEqual(cast(char, data, "bolt|tst", "Testling").choices.map(c => c.id), ["dice"]);
	const {sheet} = evaluate(char, data);
	assert.deepEqual(restState(char, sheet, "short").resourcesUsed, {[FIRST]: 1, [SECOND]: 1});
	assert.deepEqual(restState(char, sheet, "long").resourcesUsed, {[FIRST]: 0, [SECOND]: 0});
});

test("the spent uses and the favorites stay valid, and the next origin takes over the first counter", () => {
	const data = withSpells(EXAMPLE);
	const state = {...newState(), resourcesUsed: {[FIRST]: 1, [SECOND]: 1}};
	assert.deepEqual(validateState(state).resourcesUsed, state.resourcesUsed);
	const favorites = [FIRST, SECOND].map(id => favoriteId("resource", id));
	assert.equal(favorites.every(f => FAVORITE_RE.test(f)), true);
	const {sheet} = evaluate(hero(["gift|tst"], state), data);
	assert.deepEqual(favoriteRows({favorites}, sheet, new Map()).resource.map(r => r.name), ["Bolt / Veil (Testling)", "Bolt (Gift)"]);
	assert.deepEqual(freeUses(evaluate(hero(["gift|tst"]), withSpells({gift: EXAMPLE.gift}))), [[FIRST, "Bolt", 1, "Gift"]]);
});

test("a new origin is one new counter in the changes of a level", () => {
	const data = withSpells(EXAMPLE);
	const changes = levelChanges(evaluate(hero(), data), evaluate(hero(["gift|tst"]), data)).filter(c => c.kind === "resource");
	assert.deepEqual(changes, [{kind: "resource", from: 0, to: 1, name: "Bolt (Gift)"}]);
});

test("the counters have different ids whatever the origins are called", () => {
	const grant = (key, origin, extra = {}) => ({key, name: "Bolt", kind: "innate", uses: {per: "daily", count: 1}, origin, ...extra});
	const granted = [
		grant("bolt|tst", {type: "species", name: "Sprite"}), grant("bolt|tst", {type: "feat", name: "Ж"}), grant("bolt|tst", {type: "feat", name: "Ю"}),
		grant("bolt|tst", {type: "feat", name: "long ".repeat(80)}), grant("bolt|tst"), grant("bolt|tst", {type: 7, name: {a: 1}}),
	];
	const ids = buildCounters({ruleset: "2024", granted}).map(c => c.id);
	assert.equal(new Set(ids).size, granted.length);
	assert.equal(ids.every(id => id.length <= 200), true);
	assert.deepEqual([...freeUseCounters(granted).values()], ids);
});

test("a long list names the first spells only", () => {
	const granted = Array.from({length: 30}, (_, i) => ({key: `s${i}|tst`, name: `S${i}`, kind: "innate", uses: {per: "daily", count: 1}, origin: {type: "feat", name: "Gift"}, useList: "one"}));
	assert.deepEqual(buildCounters({ruleset: "2024", granted}).map(c => c.name), ["S0 / S1 / S2 / S3 / …"]);
});
