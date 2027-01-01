// The lists of the Bestiary of the 5etools site (static/site-encounters.js) and the encounters from them.
import test from "node:test";
import assert from "node:assert/strict";
import {readSiteEncounters} from "../../client/src/backend/static/site-encounters.js";
import {planFrom} from "../../client/src/lib/bestiary-list.js";
import {parseEncounter} from "../../shared/encounter-plan.js";

const storage = values => ({pGet: async key => values[key] ?? null});
const saved = (...entities) => ({state: {saves: entities.map((entity, i) => ({id: String(i), entity}))}});
const OPEN = "sublist_bestiary.html";
const SAVED = "listSaveManager_bestiary.html";

test("the open list and the saved lists come with their monsters", async () => {
	const lists = await readSiteEncounters(storage({
		[OPEN]: {items: [{h: "test%20wolf_tst", c: "2"}, {h: "d%27ogre_hb_tst", c: 1, customHashId: "x__5"}]},
		[SAVED]: saved({name: "Bridge", saveId: "a", manager_isSaved: true, items: [{h: "test%20wolf_tst", c: 1}]}, {saveId: "b", items: [{h: "x_y", c: 1}]}),
	}));
	assert.deepEqual(lists, [
		{name: null, monsters: [{key: "test wolf|tst", count: 2, changed: false}, {key: "d'ogre_hb|tst", count: 1, changed: true}]},
		{name: "Bridge", monsters: [{key: "test wolf|tst", count: 1, changed: false}]},
	]);
});

test("a saved list that is open comes once, as the open one", async () => {
	const bridge = {name: "Bridge", saveId: "a", manager_isSaved: true};
	const lists = await readSiteEncounters(storage({
		[OPEN]: {name: "Bridge", saveId: "a", items: [{h: "wolf_tst", c: 3}]},
		[SAVED]: saved({...bridge, items: [{h: "wolf_tst", c: 1}]}),
	}));
	assert.deepEqual(lists, [{name: "Bridge", monsters: [{key: "wolf|tst", count: 3, changed: false}]}]);
});

test("broken entries and empty lists stay out", async () => {
	const lists = await readSiteEncounters(storage({
		[OPEN]: {items: [null, {h: 5}, {h: "%E0%A4%A_tst", c: 1}, {h: "nosource", c: 1}]},
		[SAVED]: {state: {saves: [null, {}, {entity: {name: "No items", manager_isSaved: true}}]}},
	}));
	assert.deepEqual(lists, []);
	assert.deepEqual(await readSiteEncounters(storage({[OPEN]: "text", [SAVED]: 7})), []);
	assert.equal((await readSiteEncounters(storage({[OPEN]: {items: [{h: "wolf_tst", c: "many"}]}})))[0].monsters[0].count, 1);
});

const byKey = new Map([["wolf|ts1", {k: "wolf|ts1", name: "Wolf", cr: "1/4"}], ["wolf|tst", {k: "wolf|tst", name: "Wolf", cr: "1"}]]);
const monster = (key, count = 1, changed = false) => ({key, count, changed});

test("an encounter keeps the monsters of both rules versions apart and names what it cannot take", () => {
	const plan = planFrom([monster("wolf|ts1", 2), monster("wolf|tst"), monster("wolf|ts1", 1, true), monster("ghost|xyz")], byKey);
	assert.deepEqual(plan.monsters, [{key: "wolf|ts1", name: "Wolf", cr: "1/4", count: 3}, {key: "wolf|tst", name: "Wolf", cr: "1", count: 1}]);
	assert.deepEqual([plan.missing, plan.changed, plan.tooMany], [["ghost (XYZ)"], ["Wolf"], false]);
});

test("an encounter never has more than the planner can store", () => {
	const many = new Map(Array.from({length: 20}, (_, i) => [`m${i}|tst`, {k: `m${i}|tst`, name: `M${i}`, cr: null}]));
	const plan = planFrom([...many.keys()].map(key => monster(key, 50)), many);
	assert.equal(plan.tooMany, true);
	const made = parseEncounter({name: "Big", monsters: plan.monsters}, {id: "1", version: 1, isId: () => true});
	assert.deepEqual([made.monsters.length, made.monsters[0].count], [15, 30]);
});
