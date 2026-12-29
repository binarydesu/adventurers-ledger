// The NPCs of a DM in the editions without a server: the browser keeps them, "Save all to a file" has them, and a player
// at the table gets nothing of them.
import {test} from "node:test";
import assert from "node:assert/strict";
import {FakeNet, fails, keyOf, makeApp, rawClient, table} from "../helpers/table-pair.mjs";
import {NPC_LIMITS} from "../../shared/npc/npc.js";

const save = app => app.api("GET", "/api/local/backup");
const restore = (app, file) => app.api("POST", "/api/local/restore", file);
const npc = (name = "Mira the Mole") => ({name, note: "She is the murderer", action: [{name: "Stab", entries: ["{@damage 1d6}"]}]});
const make = async (app, name) => (await app.api("POST", "/api/npcs", {data: npc(name)})).npc;
const names = async app => (await app.api("GET", "/api/npcs")).npcs.map(x => x.name);

test("a DM without a server makes, changes and deletes an NPC, and a second tab does not overwrite it", async () => {
	const app = makeApp(new FakeNet());
	const made = await make(app);
	assert.equal((await app.api("PUT", `/api/npcs/${made.id}`, {version: 1, data: {...made.data, name: "Mo"}})).npc.version, 2);
	await fails(app.api("PUT", `/api/npcs/${made.id}`, {version: 1, data: made.data}), 409);
	await fails(app.api("PUT", `/api/npcs/${made.id}`, {version: 2, data: {}}), 400);
	assert.deepEqual(await names(app), ["Mo"]);
	assert.deepEqual((await app.api("DELETE", `/api/npcs/${made.id}`)).npcs, []);
	app.close();
});

test("a player at the table cannot call the routes of the NPCs", async t => {
	const {net, gm, player, party, base} = await table(t);
	const made = await make(gm);
	const before = net.answered.length;
	const {code, user, key} = keyOf(player);
	const evil = await rawClient(net, code, {mode: "player", user, key});
	const own = `/api/npcs/${made.id}`;
	for (const [method, path, body] of [
		["GET", "/api/npcs"], ["GET", own], ["POST", "/api/npcs", {data: {name: "Evil"}}], ["PUT", own, {version: 1, data: {name: "Evil"}}], ["DELETE", own],
		["GET", `${base}/npcs`], ["GET", `${base}/../../npcs`], ["GET", `/api/parties/${party.id}/../../npcs`], ["GET", `/api/characters/../npcs/${made.id}`], ["GET", "//api/npcs"], ["GET", "/api/npcs/"], ["GET", "/api/npcs?x=1"],
	]) {
		const answer = await evil.ask(method, path, body);
		assert.ok(answer.status >= 400 && answer.status < 500, `${method} ${path}: ${answer.status}`);
		assert.ok(!JSON.stringify(answer).includes("Mira"), path);
	}
	for (const part of ["", "/notes", "/initiative", "/treasury", "/log"]) await player.api("GET", base + part);
	assert.deepEqual((await gm.api("GET", own)).npc, made, "nothing changed");
	assert.deepEqual(await names(gm), ["Mira the Mole"]);
	const sent = net.answered.slice(before).join("\n");
	assert.ok(sent.length > 0);
	for (const secret of ["Mira", "murderer"]) assert.ok(!sent.includes(secret), secret);
	assert.deepEqual(await names(player), [], "the player has a list of their own");
});

test("the file has the NPCs, and a new browser takes them", async () => {
	const net = new FakeNet();
	const app = makeApp(net);
	const made = await make(app);
	const file = await save(app);
	assert.deepEqual(file.npcs.map(x => Object.keys(x)), [["id", "createdAt", "updatedAt", "data"]]);
	assert.deepEqual(file.npcs[0].data, made.data);

	const other = makeApp(net);
	assert.deepEqual((await restore(other, file)).npcs, {added: 1, updated: 0, kept: 0});
	assert.deepEqual((await save(other)).npcs, file.npcs, "nothing got lost, and the time stays");
	assert.deepEqual((await restore(other, file)).npcs, {added: 0, updated: 0, kept: 1});

	const newer = {...file, npcs: [{...file.npcs[0], updatedAt: new Date(Date.now() + 60_000).toISOString(), data: {...made.data, name: "Newer"}}]};
	assert.deepEqual((await restore(other, newer)).npcs, {added: 0, updated: 1, kept: 0});
	assert.deepEqual(await names(other), ["Newer"]);
	await fails(other.api("PUT", `/api/npcs/${made.id}`, {version: 1, data: made.data}), 409);
	assert.deepEqual((await restore(other, file)).npcs, {added: 0, updated: 0, kept: 1}, "an older file does not overwrite");
	for (const x of [app, other]) x.close();
});

test("a file without NPCs still loads, and a bad one changes nothing", async () => {
	const app = makeApp(new FakeNet());
	const made = await make(app);
	const file = await save(app);
	const {npcs: _npcs, ...old} = file;
	assert.equal("npcs" in await restore(app, old), false);
	assert.deepEqual(await names(app), ["Mira the Mole"]);
	const [one] = file.npcs;
	const extra = {...one, id: "second000000"};
	for (const bad of [{}, null, [5], [extra, extra], [extra, {...one, id: "../x"}], [extra, {...one, updatedAt: "never"}], [extra, {...one, data: {name: ""}}], [extra, {...one, data: {...one.data, str: "x"}}],
		Array.from({length: NPC_LIMITS.npcs}, (_, i) => ({...extra, id: `many${String(i).padStart(8, "0")}`}))]) await fails(restore(app, {...file, npcs: bad}), 400);
	assert.deepEqual((await save(app)).npcs, file.npcs);
	assert.equal((await app.api("GET", `/api/npcs/${made.id}`)).npc.version, 1);
	app.close();
});
