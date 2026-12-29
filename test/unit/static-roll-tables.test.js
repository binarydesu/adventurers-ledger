// The roll tables of a DM in the editions without a server: the browser keeps them, "Save all to a file" has them, and a
// player at the table gets nothing of them until the DM shows a result.
import {test} from "node:test";
import assert from "node:assert/strict";
import {FakeNet, fails, keyOf, makeApp, rawClient, table, until} from "../helpers/table-pair.mjs";
import {DM_TABLE_LIMITS} from "../../shared/dm-tables.js";

const URL = "/api/roll-tables";
const save = app => app.api("GET", "/api/local/backup");
const restore = (app, file) => app.api("POST", "/api/local/restore", file);
const rumors = {name: "Rumors", lines: [{min: 1, max: 3, text: "The baron is a vampire"}, {min: 4, max: 6, text: "The baron is a vampire hunter"}]};
const make = async (app, data = rumors) => (await app.api("POST", URL, data)).rollTables.find(x => x.name === data.name);
const names = async app => (await app.api("GET", URL)).rollTables.map(x => x.name);

test("a DM without a server makes, changes and deletes a table, and a second tab does not overwrite it", async () => {
	const app = makeApp(new FakeNet());
	const made = await make(app);
	assert.deepEqual(made, {id: made.id, version: 1, ...rumors});
	assert.deepEqual((await app.api("PUT", `${URL}/${made.id}`, {...rumors, name: "Gossip", version: 1})).rollTables.map(x => [x.name, x.version]), [["Gossip", 2]]);
	await fails(app.api("PUT", `${URL}/${made.id}`, {...rumors, version: 1}), 409);
	await fails(app.api("PUT", `${URL}/${made.id}`, {name: "x", lines: [], version: 2}), 400);
	assert.deepEqual(await names(app), ["Gossip"]);
	assert.deepEqual((await app.api("DELETE", `${URL}/${made.id}`)).rollTables, []);
	app.close();
});

test("a player at the table cannot call the routes, and sees only a result that the DM shows", async t => {
	const {net, gm, player, party, base} = await table(t);
	const made = await make(gm);
	const seen = [];
	t.after(player.events(party.id, (name, data) => seen.push([name, data]), () => {}));
	const before = net.sent.length;
	const {code, user, key} = keyOf(player);
	const evil = await rawClient(net, code, {mode: "player", user, key});
	const own = `${URL}/${made.id}`;
	const evilTable = {name: "Evil", lines: [{min: 1, max: 2, text: "Evil"}]};
	for (const [method, path, body] of [
		["GET", URL], ["POST", URL, evilTable], ["PUT", own, {...evilTable, version: 1}], ["DELETE", own], ["GET", `${base}/roll-tables`], ["GET", `${base}/../../roll-tables`], ["GET", "/api/characters/../roll-tables"], ["GET", `/${URL}`], ["GET", `${URL}?x=1`],
	]) {
		const answer = await evil.ask(method, path, body);
		assert.ok(answer.status >= 400 && answer.status < 500, `${method} ${path}: ${answer.status}`);
		assert.doesNotMatch(JSON.stringify(answer), /Rumors|vampire/, path);
	}
	const {roll} = await gm.api("POST", `${base}/rolls`, {expression: "1d6", label: made.name, lines: made.lines, secret: true});
	assert.match(roll.text, /vampire/);
	const {roll: open} = await player.api("POST", `${base}/rolls`, {expression: "1d6", label: "open"});
	await until(() => seen.some(([, data]) => data.id === open.id), "the own roll");
	for (const part of ["", "/notes", "/initiative", "/treasury", "/log"]) await player.api("GET", base + part);
	const sent = net.sent.slice(before).join("\n");
	assert.ok(sent.length > 0);
	assert.doesNotMatch(sent + JSON.stringify([seen, await player.api("GET", `${base}/log`)]), /Rumors|vampire/);
	assert.deepEqual((await gm.api("GET", URL)).rollTables, [made], "nothing changed");
	assert.deepEqual(await names(player), [], "the player has a list of their own");

	await gm.api("POST", `${base}/rolls/${roll.id}/show`);
	await until(() => seen.some(([name, data]) => name === "roll" && data.id === roll.id), "the shown roll");
	const shown = seen.find(([, data]) => data.id === roll.id)[1];
	assert.deepEqual([shown.label, shown.text], ["Rumors", roll.text]);
	assert.equal("lines" in shown, false, "only the result, not the table");
});

test("the file has the tables, and a new browser takes them", async () => {
	const net = new FakeNet();
	const app = makeApp(net);
	const made = await make(app);
	const file = await save(app);
	assert.deepEqual(file.rollTables.map(x => Object.keys(x)), [["id", "createdAt", "updatedAt", "data"]]);
	assert.deepEqual(file.rollTables[0].data, rumors);
	const other = makeApp(net);
	assert.deepEqual((await restore(other, file)).rollTables, {added: 1, updated: 0, kept: 0});
	assert.deepEqual((await save(other)).rollTables, file.rollTables, "nothing got lost, and the time stays");
	assert.deepEqual((await restore(other, file)).rollTables, {added: 0, updated: 0, kept: 1});
	const newer = {...file, rollTables: [{...file.rollTables[0], updatedAt: new Date(Date.now() + 60_000).toISOString(), data: {...rumors, name: "Newer"}}]};
	assert.deepEqual((await restore(other, newer)).rollTables, {added: 0, updated: 1, kept: 0});
	assert.deepEqual(await names(other), ["Newer"]);
	await fails(other.api("PUT", `${URL}/${made.id}`, {...rumors, version: 1}), 409);
	for (const x of [app, other]) x.close();
});

test("a file without tables still loads, and a bad one changes nothing", async () => {
	const app = makeApp(new FakeNet());
	await make(app);
	const file = await save(app);
	const {rollTables: _omit, ...old} = file;
	assert.equal("rollTables" in await restore(app, old), false);
	const [one] = file.rollTables;
	const extra = {...one, id: "second000000"};
	for (const bad of [{}, null, [5], [extra, extra], [extra, {...one, id: "../x"}], [extra, {...one, updatedAt: "never"}], [extra, {...one, data: {name: "x"}}], [extra, {...one, data: {...rumors, lines: rumors.lines.slice(1)}}],
		Array.from({length: DM_TABLE_LIMITS.tables}, (_, i) => ({...extra, id: `many${String(i).padStart(8, "0")}`}))]) await fails(restore(app, {...file, rollTables: bad}), 400);
	assert.deepEqual((await save(app)).rollTables, file.rollTables);
	app.close();
});
