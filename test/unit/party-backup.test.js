// "Save all to a file" of the editions without a server also holds the parties of the DM.
import {test} from "node:test";
import assert from "node:assert/strict";
import {MAX_PARTIES} from "../../client/src/backend/static/ledger.js";
import {FakeNet, create, fails, keyOf, load, makeApp, table, until} from "../helpers/table-pair.mjs";

const save = app => app.api("GET", "/api/local/backup");
const restore = (app, file) => app.api("POST", "/api/local/restore", file);
const later = (party, ms = 60_000) => ({...party, updatedAt: new Date(Date.now() + ms).toISOString()});
const docOf = (app, id) => app.db.rows.get(`parties/${id}`).doc;

/** A party with something in each part of it. */
async function fill (gm, base) {
	await gm.api("PUT", base, {sourcePolicy: {mode: "whitelist", list: ["TST"]}, playersAddItems: false, variants: {skills: "tlotrr"}, leveling: {mode: "milestone"}});
	await gm.api("POST", `${base}/notes`, {title: "The mole", text: "Hidden note", visible: false});
	await gm.api("POST", `${base}/clocks`, {name: "The ritual", steps: 6});
	await gm.api("POST", `${base}/treasury/coins`, {delta: {gp: 70}});
	await gm.api("POST", `${base}/loot`, {name: "Chest", coins: {gp: 5}, items: []});
	await gm.api("POST", `${base}/encounters`, {name: "Bridge", monsters: []});
}

test("the file has the party, but no key, no invite and no character of a player", async t => {
	const {gm, player, party, invite, hero, base} = await table(t);
	await fill(gm, base);
	const file = await save(gm);
	const [saved] = file.parties;
	assert.deepEqual([saved.id, saved.name, saved.leveling.mode, saved.playersAddItems, saved.variants, saved.treasury.coins.gp], [party.id, "Fellowship", "milestone", false, {skills: "tlotrr"}, 70]);
	assert.deepEqual([saved.notes.length, saved.clocks.length, saved.loot.length, saved.encounters.length, file.characters.length], [1, 1, 1, 1, 0]);
	const {key, user} = keyOf(player);
	const text = JSON.stringify(file);
	for (const secret of [key, user, ...invite.split("."), docOf(gm, party.id).inviteCode, hero.id]) assert.ok(!text.includes(secret), secret);
	assert.deepEqual((await save(player)).parties, [], "a player does not save the party of the DM");
});

test("a new browser takes the party, and a player joins again with the new link", async t => {
	const {gm, player, open, party, hero, base} = await table(t);
	await fill(gm, base);
	const file = await save(gm);
	gm.close();
	const table1 = `/api/local/table/${party.id}`;
	const gm2 = open();
	assert.deepEqual((await restore(gm2, file)).parties, {added: 1, updated: 0, kept: 0});
	assert.deepEqual((await save(gm2)).parties, file.parties, "nothing got lost, and the time stays");
	const {party: back} = await gm2.api("GET", base);
	assert.deepEqual([back.role, back.members, back.ruleset], ["dm", [], "2024"]);

	const {invite} = await gm2.api("POST", table1, {open: true});
	await until(async () => (await gm2.api("GET", table1)).state === "open", "the open table");
	await until(async () => (await player.api("GET", table1)).state !== "online", "the end of the old table");
	const join = () => player.api("POST", "/api/parties/join", {code: invite, characterId: hero.id});
	await fails(join(), 400); // another host must not take the place of the DM, so the player leaves first
	await player.api("POST", `${base}/leave`, {characterId: hero.id});
	await join();
	assert.deepEqual((await gm2.api("GET", base)).party.members.map(m => m.name), ["Frodo"]);
	assert.equal((await player.api("GET", `${base}/treasury`)).treasury.coins.gp, 70);
	assert.deepEqual((await player.api("GET", `${base}/notes`)).notes, [], "a hidden note stays hidden");
	assert.deepEqual((await player.api("GET", `${base}/clocks`)).clocks, [], "a hidden clock stays hidden");
});

test("the newer party wins, and the players at the table stay", async t => {
	const {gm, player, party, hero, base} = await table(t);
	await fill(gm, base);
	const file = await save(gm);
	assert.deepEqual((await restore(gm, file)).parties, {added: 0, updated: 0, kept: 1});
	const {key} = keyOf(player);
	const {version} = docOf(gm, party.id).treasury;

	const saved = file.parties[0];
	const {encounters: _omit, clocks: _clocks, ...newer} = later({...saved, name: "Nine", ruleset: "2014", leveling: undefined, treasury: {...saved.treasury, coins: {gp: 9}}});
	assert.deepEqual((await restore(gm, {...file, parties: [newer]})).parties, {added: 0, updated: 1, kept: 0});
	const doc = docOf(gm, party.id);
	assert.deepEqual([doc.name, doc.ruleset, doc.leveling, doc.encounters, doc.clocks, doc.treasury.coins.gp, doc.updatedAt], ["Nine", "2024", undefined, undefined, undefined, 9, newer.updatedAt]);
	assert.ok(doc.treasury.version > version, "an open page takes the new treasury");
	assert.deepEqual([doc.players[0].key, doc.members[0].characterId, doc.members[0].level], [key, hero.id, undefined]);
	await until(async () => (await player.api("GET", base)).party.name === "Nine", "the new name at the player");
	assert.equal((await load(player, hero.id)).partyId, party.id);

	assert.deepEqual((await restore(gm, file)).parties, {added: 0, updated: 0, kept: 1}, "an old file does not replace a newer party");
	assert.equal(docOf(gm, party.id).name, "Nine");
});

test("to open the table makes a party no newer, and a change does", async t => {
	const {gm, party, base} = await table(t);
	const before = docOf(gm, party.id).updatedAt;
	await new Promise(resolve => setTimeout(resolve, 5));
	await gm.api("POST", `/api/local/table/${party.id}`, {open: false});
	await gm.api("POST", `/api/local/table/${party.id}/renew`, {address: true});
	assert.equal(docOf(gm, party.id).updatedAt, before);
	await gm.api("PUT", base, {name: "Ten"});
	assert.ok(docOf(gm, party.id).updatedAt > before);
});

test("the browser of a player keeps its place in a party that is also in the file", async t => {
	const {gm, player, party, hero} = await table(t);
	const file = await save(gm);
	assert.deepEqual((await restore(player, {...file, parties: [later(file.parties[0])]})).parties, {added: 0, updated: 0, kept: 1});
	assert.equal(player.db.rows.has(`parties/${party.id}`), false);
	assert.equal((await load(player, hero.id)).partyId, party.id);
});

test("a party without a time of its last change, and a file without parties", async () => {
	const app = makeApp(new FakeNet());
	const {party} = await app.api("POST", "/api/parties", {name: "Old", ruleset: "2014"});
	delete docOf(app, party.id).updatedAt;
	const again = makeApp(new FakeNet(), {db: app.db});
	const file = await save(again);
	assert.equal(file.parties[0].updatedAt, file.parties[0].createdAt);
	assert.deepEqual((await restore(again, file)).parties, {added: 0, updated: 0, kept: 1});
	const {parties: _omit, ...old} = file;
	assert.deepEqual(await restore(again, old), {added: 0, updated: 0, kept: 0});
});

test("a damaged or forged party changes nothing", async () => {
	const app = makeApp(new FakeNet());
	const {party} = await app.api("POST", "/api/parties", {name: "Good", ruleset: "2024"});
	await create(app, "Ada");
	const file = await save(app);
	const extra = {...file.parties[0], id: "another00"};
	const hero = {...file.characters[0], id: "newhero00"};
	const bad = [5, {...extra, id: "../x"}, {...extra, updatedAt: "never"}, {...extra, name: ""}, {...extra, sourcePolicy: {mode: "x"}}, {...extra, leveling: {mode: "xp"}}, {...extra, notes: [{id: "x"}]}, {...extra, clocks: [{id: "clock0001"}]}, {...extra, treasury: {coins: {gp: -1}, items: [], history: []}}, {...extra, loot: {}}, {...extra, encounters: [{}]}];
	for (const p of bad) await fails(restore(app, {...file, characters: [hero], parties: [extra, p]}), 400);
	await fails(restore(app, {...file, parties: {}}), 400);
	await fails(restore(app, {...file, parties: Array.from({length: MAX_PARTIES}, (_, i) => ({...extra, id: `many${String(i).padStart(4, "0")}`}))}), 400);
	assert.deepEqual((await app.api("GET", "/api/parties")).parties.map(p => p.id), [party.id]);
	assert.equal((await app.api("GET", "/api/characters")).characters.length, 1);

	// Fields that a file must not set do not come in.
	await restore(app, {...file, parties: [{...extra, dmId: "someone00", members: [{userId: "x", characterId: "y"}], players: [{id: "evilevil0", key: "k"}], table: {code: "A", secret: "B", open: true}, inviteCode: "AAAAAAAA"}]});
	const doc = docOf(app, "another00");
	assert.deepEqual([doc.dmId, doc.members, doc.players, doc.table], ["localuser", [], undefined, undefined]);
	assert.notEqual(doc.inviteCode, "AAAAAAAA");
});
