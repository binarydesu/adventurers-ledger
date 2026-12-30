// "Save all to a file" of the editions without a server also holds the running fight, so the DM can move to another
// browser in the middle of it.
import {test} from "node:test";
import assert from "node:assert/strict";
import {fails, keyOf, table, until} from "../helpers/table-pair.mjs";

const save = app => app.api("GET", "/api/local/backup");
const restore = (app, file) => app.api("POST", "/api/local/restore", file);
const fightOf = async (app, base) => (await app.api("GET", `${base}/initiative`)).initiative;
const setFight = async (app, base, initiative) => {
	const {version} = await fightOf(app, base);
	return (await app.api("PUT", `${base}/initiative`, {version, initiative})).initiative;
};
const later = (file, fields) => ({...file, parties: [{...file.parties[0], ...fields, updatedAt: new Date(Date.now() + 60_000).toISOString()}]});
const goblin = {id: "goblin000001", kind: "npc", name: "Goblin 1", init: 12, initBonus: 2, hp: 3, hpMax: 7, tempHp: 4, ac: 13, conditions: ["prone|tst"], monsterKey: "goblin|tst"};
const ogre = {id: "ogre00000001", kind: "npc", name: "Ogre", init: 8, initBonus: -1, hp: 50, hpMax: 59, ac: 11, conditions: [], hidden: true};

/** A fight in round 3. It is the turn of Frodo, and a wolf waits for round 5. */
async function startFight ({gm, base, hero}) {
	const frodo = {id: "frodo0000001", kind: "pc", characterId: hero.id, name: "Frodo", init: 10, initBonus: 1, conditions: []};
	return setFight(gm, base, {
		round: 3, turn: 1, started: true, combatants: [goblin, frodo, ogre], usedNames: ["Rat 1"],
		waiting: [{...ogre, id: "wolf00000001", name: "Wolf", arrives: 5}],
		removed: [{id: "rat000000001", name: "Rat 1", hidden: false, defeated: true}],
	});
}

/** The DM loads the file in another browser and opens the table there. Gives this browser and a function to join it. */
async function moveDm ({gm, open, player, party, base}, file) {
	gm.close();
	const next = open();
	await restore(next, file);
	const path = `/api/local/table/${party.id}`;
	const {invite} = await next.api("POST", path, {open: true});
	await until(async () => (await next.api("GET", path)).state === "open", "the open table");
	await until(async () => (await player.api("GET", path)).state !== "online", "the end of the old table");
	return {next, join: async characterId => {
		await player.api("POST", `${base}/leave`, {characterId});
		await player.api("POST", "/api/parties/join", {code: invite, characterId});
	}};
}

test("the file has the fight with all values, but nothing that points to the character of a player", async t => {
	const world = await table(t);
	const fight = await startFight(world);
	const file = await save(world.gm);
	const {initiative} = file.parties[0];
	assert.deepEqual([initiative.round, initiative.turn, initiative.started], [3, 1, true]);
	assert.deepEqual(initiative.combatants[0], fight.combatants[0]);
	assert.deepEqual([initiative.combatants[0].hp, initiative.combatants[0].tempHp, initiative.combatants[0].conditions], [3, 4, ["prone|tst"]]);
	assert.deepEqual([initiative.waiting[0].name, initiative.waiting[0].arrives, initiative.removed[0].name, initiative.usedNames], ["Wolf", 5, "Rat 1", ["Rat 1"]]);
	assert.deepEqual([initiative.combatants[1].name, initiative.combatants[1].init], ["Frodo", 10]);
	const {key, user} = keyOf(world.player);
	for (const secret of [key, user, world.hero.id]) assert.ok(!JSON.stringify(file).includes(secret), secret);
});

test("the fight goes on in another browser, and a player gets the own place back", async t => {
	const world = await table(t);
	const {player, hero, base} = world;
	await startFight(world);
	const file = await save(world.gm);
	const {next, join} = await moveDm(world, file);
	assert.deepEqual((await save(next)).parties, file.parties, "nothing got lost");

	await join(hero.id);
	const {combatants, round, turn} = await fightOf(next, base);
	assert.deepEqual([round, turn, combatants.map(c => c.name)], [3, 1, ["Goblin 1", "Frodo", "Ogre"]]);
	assert.equal(combatants[1].characterId, hero.id);
	const seen = await fightOf(player, base);
	assert.deepEqual([seen.currentId, seen.combatants.map(c => c.name)], ["frodo0000001", ["Goblin 1", "Frodo"]], "a hidden monster stays hidden");
	assert.equal(seen.combatants[0].tempHp, undefined);

	await player.api("POST", `${base}/initiative/submit`, {characterId: hero.id, value: 15});
	assert.deepEqual((await fightOf(next, base)).combatants.map(c => [c.name, c.init]), [["Frodo", 15], ["Goblin 1", 12], ["Ogre", 8]]);
});

test("a newer file brings its fight to the browser that has the party, and the players see it at once", async t => {
	const world = await table(t);
	const {gm, player, hero, base} = world;
	await startFight(world);
	const file = await save(gm);
	const {version} = await setFight(gm, base, {round: 1, turn: 0, started: false, combatants: []});
	const {initiative} = file.parties[0];
	assert.deepEqual((await restore(gm, later(file, {initiative: {...initiative, round: 4}}))).parties, {added: 0, updated: 1, kept: 0});
	const fight = await fightOf(gm, base);
	assert.deepEqual([fight.round, fight.combatants[0].tempHp, fight.combatants[1].characterId], [4, 4, hero.id]);
	assert.ok(fight.version > version, "an open page takes the new fight");
	await until(async () => (await fightOf(player, base)).round === 4, "the fight at the player");

	// The fight of the file is over: it is over here too.
	await new Promise(resolve => setTimeout(resolve, 5));
	const ended = later(file, {initiative: {round: 1, turn: 0, started: false, combatants: []}});
	ended.parties[0].updatedAt = new Date(Date.now() + 120_000).toISOString();
	await restore(gm, ended);
	assert.deepEqual((await fightOf(gm, base)).combatants, []);
});

test("a file from before keeps the fight that is here, and a new party from it has an empty list", async t => {
	const world = await table(t);
	const {gm, open, base} = world;
	const {version: _v, ...fight} = await startFight(world);
	const file = later(await save(gm), {name: "Nine"});
	delete file.parties[0].initiative;
	assert.deepEqual((await restore(gm, file)).parties, {added: 0, updated: 1, kept: 0});
	const {version: _w, ...here} = await fightOf(gm, base);
	assert.deepEqual(here, fight);

	const other = open();
	await restore(other, file);
	assert.deepEqual((await fightOf(other, base)).combatants, []);
});

test("a damaged fight changes nothing, and a forged character does not come in", async t => {
	const world = await table(t);
	const {gm, open, base} = world;
	await startFight(world);
	const file = await save(gm);
	const {initiative} = file.parties[0];
	const other = open();
	for (const bad of [5, [], {}, {combatants: {}}, {...initiative, combatants: Array(61).fill(goblin)}, {...initiative, combatants: [{...goblin, name: ""}]}]) {
		await fails(restore(other, later(file, {initiative: bad})), 400);
	}
	assert.deepEqual((await other.api("GET", "/api/parties")).parties, []);
	await restore(other, later(file, {initiative: {...initiative, combatants: [goblin, {kind: "pc", name: "X", characterId: "someone00001"}], evil: 1}}));
	const fight = await fightOf(other, base);
	assert.deepEqual([fight.combatants.map(c => c.characterId), fight.evil], [[undefined, undefined], undefined]);
});

test("the sidekick in the file has the values of its card, and goes on with them in the other browser", async t => {
	const world = await table(t);
	const {gm, party, base} = world;
	const {npc} = await gm.api("POST", "/api/npcs", {data: {name: "Rex", dex: 16, ac: [15], hp: {average: 20}, own: ["hp"], sidekick: {class: {key: "lamp|key", name: "Lamp Bearer"}, levels: [{hp: 4}], parties: [{id: party.id}]}}});
	await setFight(gm, base, {round: 2, turn: 0, started: true, combatants: [{id: "rex000000001", kind: "npc", sidekick: true, npcId: npc.id, name: "Rex", init: 9, conditions: []}, goblin]});
	await gm.api("POST", `${base}/sidekicks/${npc.id}/hp`, {kind: "damage", n: 5});
	await gm.api("POST", `${base}/sidekicks/${npc.id}/hp`, {kind: "temp", n: 3});
	const before = await fightOf(gm, base);
	const rex = ({combatants}) => combatants.find(c => c.name === "Rex");
	const file = await save(gm);
	assert.deepEqual(rex(file.parties[0].initiative), rex(before));
	const {next} = await moveDm(world, file);
	assert.deepEqual(rex(await fightOf(next, base)), rex(before));
	assert.equal(rex(before).sidekick, true);
	assert.ok(rex(before).hp < rex(before).hpMax && rex(before).tempHp === 3, JSON.stringify(rex(before)));
});
