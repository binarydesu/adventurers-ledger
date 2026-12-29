// The trash in the editions without a server. The table of a DM has copies of the characters of the players: they never go
// into the trash of the DM, and no player sees the trash of somebody else.
import {test} from "node:test";
import assert from "node:assert/strict";
import {MemoryDb} from "../../client/src/backend/static/db.js";
import {FakeNet, create, fails, keyOf, load, makeApp, rawClient, table, until} from "../helpers/table-pair.mjs";

const names = async app => (await app.api("GET", "/api/trash")).characters.map(c => c.name);

test("a deleted character is in the trash of this browser, also for the next tab, and comes back", async () => {
	const db = new MemoryDb();
	const app = makeApp(new FakeNet(), {db});
	const {id, data} = await create(app, "Ada");
	await app.api("DELETE", `/api/characters/${id}`);
	await fails(app.api("GET", `/api/characters/${id}`), 404);
	const later = makeApp(new FakeNet(), {db});
	const [row] = (await later.api("GET", "/api/trash")).characters;
	assert.equal(row.name, "Ada");
	assert.deepEqual((await later.api("GET", "/api/characters")).characters, []);

	const file = await later.api("GET", "/api/local/backup");
	assert.doesNotMatch(JSON.stringify(file), /Ada/);
	await later.api("POST", "/api/local/restore", file);
	await later.api("POST", `/api/trash/${row.id}/restore`);
	assert.deepEqual((await load(app, id)).data, data);
	assert.deepEqual(await names(app), []);

	await app.api("DELETE", `/api/characters/${id}?final=1`);
	assert.deepEqual(await names(app), []);
	assert.doesNotMatch(JSON.stringify([...db.rows.values()]), /Ada/);
});

test("the start of the app deletes what is in the trash for more than 30 days", async () => {
	const db = new MemoryDb();
	const app = makeApp(new FakeNet(), {db});
	const {id} = await create(app, "Ada");
	await app.api("DELETE", `/api/characters/${id}`);
	await app.store.run(() => app.store.trash.put({...app.store.trash.all()[0], deletedAt: new Date(Date.now() - 31 * 86400e3).toISOString()}));
	const later = makeApp(new FakeNet(), {db});
	await later.start();
	assert.doesNotMatch(JSON.stringify([...db.rows.values()]), /Ada/);
});

test("the copy of a character of a player never lands in the trash of the DM", async t => {
	const {gm, player, base, hero} = await table(t);
	assert.equal((await gm.api("GET", base)).party.members.length, 1);
	await fails(gm.api("DELETE", `/api/characters/${hero.id}`), 403);
	await player.api("DELETE", `/api/characters/${hero.id}`);
	await until(async () => !(await gm.api("GET", base)).party.members.length, "the player left");
	assert.deepEqual(await names(gm), []);
	assert.doesNotMatch(JSON.stringify([...gm.db.rows.values()].filter(r => r.key.startsWith("trash/"))), /Frodo/);

	const [row] = (await player.api("GET", "/api/trash")).characters;
	assert.equal(row.name, "Frodo");
	await player.api("POST", `/api/trash/${row.id}/restore`);
	assert.equal((await load(player, hero.id)).partyId, null);
});

test("a restored character joins its party again", async t => {
	const {gm, player, base, hero, invite} = await table(t);
	await player.api("DELETE", `/api/characters/${hero.id}`);
	const [row] = (await player.api("GET", "/api/trash")).characters;
	await player.api("POST", `/api/trash/${row.id}/restore`);
	await player.api("POST", "/api/parties/join", {code: invite, characterId: hero.id});
	assert.deepEqual((await gm.api("GET", base)).party.members.map(m => m.name), ["Frodo"]);
});

test("a player at the table reaches no trash", async t => {
	const {net, gm, player} = await table(t);
	const own = await create(gm, "Secret Villain");
	await gm.api("DELETE", `/api/characters/${own.id}`);
	const [row] = (await gm.api("GET", "/api/trash")).characters;
	const {code, user, key} = keyOf(player);
	const client = await rawClient(net, code, {mode: "player", user, key});
	for (const [method, path] of [["GET", "/api/trash"], ["POST", `/api/trash/${row.id}/restore`], ["DELETE", `/api/trash/${row.id}`]]) assert.equal((await client.ask(method, path)).status, 404);
	client.channel.close();
	assert.deepEqual(await names(gm), ["Secret Villain"]);
});

test("a deleted party comes back without its players, and only the new invite link works", async t => {
	const {net, gm, player, party, invite, hero, base} = await table(t);
	await gm.api("POST", `${base}/notes`, {title: "Session 1", text: "They met.", visible: false});
	const {key} = keyOf(player);
	await gm.api("DELETE", base);
	await until(async () => !(await player.api("GET", "/api/parties")).parties.length, "the player sees the party no more");
	assert.equal((await load(player, hero.id)).partyId, null);
	assert.deepEqual((await player.api("GET", "/api/trash")).parties, []);
	const stored = JSON.stringify([...gm.db.rows.values()].map(r => r.doc).filter(Boolean));
	const [code, secret] = invite.split(".");
	for (const gone of [key, code, secret, hero.id]) assert.doesNotMatch(stored, new RegExp(gone));
	assert.deepEqual((await gm.api("GET", "/api/local/backup")).parties, []);

	const [row] = (await gm.api("GET", "/api/trash")).parties;
	await gm.api("POST", `/api/trash/${row.id}/restore`);
	const back = (await gm.api("GET", base)).party;
	assert.deepEqual([back.name, back.members], ["Fellowship", []]);
	assert.equal((await gm.api("GET", `${base}/notes`)).notes[0].title, "Session 1");
	assert.equal((await gm.api("GET", `/api/local/table/${party.id}`)).state, "off", "the table is closed until the DM opens it");
	const next = (await gm.api("POST", `/api/local/table/${party.id}`, {open: true})).invite;
	assert.notEqual(next.split(".")[0], code);
	await until(async () => (await gm.api("GET", `/api/local/table/${party.id}`)).state === "open", "the open table");
	await until(() => !net.places.has(code), "the end of the old address");
	await fails(player.api("POST", "/api/parties/join", {code: invite, characterId: hero.id}), 503);
	await player.api("POST", "/api/parties/join", {code: next, characterId: hero.id});
	assert.deepEqual((await gm.api("GET", base)).party.members.map(m => m.name), ["Frodo"]);
});

test("a player who was away during the deletion leaves the old party and joins with the new link", async t => {
	const {gm, player, party, hero, base} = await table(t);
	await player.close();
	await gm.api("DELETE", base);
	const [row] = (await gm.api("GET", "/api/trash")).parties;
	await gm.api("POST", `/api/trash/${row.id}/restore`);
	const {invite} = await gm.api("POST", `/api/local/table/${party.id}`, {open: true});
	await until(async () => (await gm.api("GET", `/api/local/table/${party.id}`)).state === "open", "the open table");
	await player.start();
	await fails(player.api("POST", "/api/parties/join", {code: invite, characterId: hero.id}), 400);
	await player.api("POST", `${base}/leave`, {characterId: hero.id});
	await player.api("POST", "/api/parties/join", {code: invite, characterId: hero.id});
	await player.tables.sync(party.id, hero.id);
	assert.deepEqual((await gm.api("GET", base)).party.members.map(m => m.name), ["Frodo"]);
});
