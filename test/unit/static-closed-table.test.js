// A player prepares a character with the invite link while the table of the DM is closed. The character joins later.
import {test} from "node:test";
import assert from "node:assert/strict";
import {FakeNet, change, create, fails, load, makeApp, table, until} from "../helpers/table-pair.mjs";

/** A DM with a party whose table was never open, the link to it, and a player. */
async function prepared (t, {party: more = {}, options = {}} = {}) {
	const net = new FakeNet();
	const open = opts => {
		const app = makeApp(net, opts);
		t.after(() => app.close());
		return app;
	};
	const gm = open({homebrew: async () => ["TST", "Other"], ...options});
	const player = open();
	await gm.api("PUT", "/api/local/name", {name: "Gandalf"});
	const {party} = await gm.api("POST", "/api/parties", {name: "Fellowship", ruleset: "2024", sourcePolicy: {mode: "whitelist", list: ["XPHB", "TST"]}, ...more});
	const base = `/api/parties/${party.id}`;
	if (more.settings) await gm.api("PUT", base, more.settings);
	const at = `/api/local/table/${party.id}`;
	const linkOf = async () => `https://site.example/ledger.html#/join/${(await gm.api("GET", at)).link}`;
	await gm.api("POST", at, {open: false});
	const join = (app, characterId, code, name = "Elijah") => app.api("POST", "/api/parties/join", {code, characterId, name});
	return {net, open, gm, player, party, base, at, linkOf, link: await linkOf(), join, openTable: () => gm.api("POST", at, {open: true})};
}
const membersOf = async (app, base) => (await app.api("GET", base)).party.members.map(m => m.name);
const stateOf = (app, at) => app.api("GET", at);

for (const ruleset of ["2014", "2024"]) test(`with the ${ruleset} rules, a character follows the party before the table opens, and joins it then`, async t => {
	const {gm, player, link, party, base, at, join, openTable} = await prepared(t, {party: {ruleset, settings: {variants: {rests: "gritty", critical: "double"}}}});
	const seen = (await player.api("POST", "/api/parties/look", {code: link})).party;
	assert.deepEqual([seen.name, seen.ruleset, seen.closed, seen.brews], ["Fellowship", ruleset, true, ["TST"]]);
	assert.deepEqual([seen.sourcePolicy, seen.variants], [{mode: "whitelist", list: ["XPHB", "TST"]}, {rests: "gritty", critical: "double"}]);

	const hero = await create(player, "Frodo", {ruleset});
	const joined = await join(player, hero.id, link);
	assert.deepEqual(joined.party.members.map(m => m.name), ["Frodo"]);
	assert.equal((await load(player, hero.id)).partyId, party.id);
	const view = (await player.api("GET", base)).party;
	assert.deepEqual([view.dm, view.role, view.myCharacters, view.sourcePolicy.list], ["Gandalf", "member", [hero.id], ["XPHB", "TST"]]);
	for (const part of ["log", "treasury", "initiative", "notes", "clocks", "sidekicks"]) await player.api("GET", `${base}/${part}`);
	assert.deepEqual((await player.api("GET", "/api/parties")).parties.map(p => [p.id, p.members]), [[party.id, 1]]);
	assert.equal((await stateOf(player, at)).waiting, true);
	assert.deepEqual(await membersOf(gm, base), []);

	await change(player, hero.id, d => ({...d, name: "Frodo B."}));
	await openTable();
	await until(async () => (await membersOf(gm, base))[0] === "Frodo B.", "the character at the table");
	await until(async () => (await stateOf(player, at)).state === "online", "the connection");
	assert.equal((await stateOf(player, at)).waiting, false);
	assert.deepEqual(await membersOf(player, base), ["Frodo B."]);
	await change(player, hero.id, d => ({...d, name: "Frodo C."}));
	await until(async () => (await membersOf(gm, base))[0] === "Frodo C.", "a later change");
});

test("the settings of the DM at the first connection count, not the ones of the link", async t => {
	const {gm, player, link, base, join, openTable} = await prepared(t);
	await join(player, (await create(player, "Frodo")).id, link);
	await gm.api("PUT", base, {name: "The Nine", sourcePolicy: {mode: "all", list: []}});
	await openTable();
	await until(async () => (await player.api("GET", base)).party.name === "The Nine", "the new name");
	assert.equal((await player.api("GET", base)).party.sourcePolicy.mode, "all");
});

test("a character that waits gains levels freely, and joins with its level", async t => {
	const {gm, player, link, base, join, openTable} = await prepared(t, {party: {settings: {leveling: {mode: "milestone"}}}});
	const hero = await create(player, "Frodo");
	await join(player, hero.id, link);
	const level = n => d => ({...d, levels: Array.from({length: n}, () => ({class: "fighter|xphb", hp: null}))});
	await change(player, hero.id, level(5));
	await openTable();
	await until(async () => (await membersOf(gm, base)).length === 1, "the join");
	assert.deepEqual((await gm.api("GET", base)).party.members.map(m => [m.level, m.granted]), [[5, 5]]);
	await until(async () => (await player.api("GET", base)).party.members[0].granted === 5, "the rule of the table");
	await change(player, hero.id, level(6));
	assert.equal((await load(player, hero.id)).data.levels.length, 5, "from now on, the DM releases the levels");
});

test("two characters of one player wait and join", async t => {
	const {gm, player, link, base, join, openTable} = await prepared(t);
	const [a, b] = [await create(player, "Merry"), await create(player, "Pippin")];
	await join(player, a.id, link);
	await join(player, b.id, link);
	await openTable();
	await until(async () => (await membersOf(gm, base)).length === 2, "both characters");
	const {members} = (await gm.api("GET", base)).party;
	assert.equal(new Set(members.map(m => m.userId)).size, 1);
});

test("a player of the party adds a character while the table is closed", async t => {
	const {gm, player, party, base} = await table(t);
	const at = `/api/local/table/${party.id}`;
	await gm.api("POST", at, {open: false});
	await until(async () => (await stateOf(player, at)).state !== "online", "the closed table");
	const second = await create(player, "Sam");
	await player.api("POST", "/api/parties/join", {partyId: party.id, characterId: second.id});
	assert.deepEqual(await membersOf(player, base), ["Frodo", "Sam"]);
	assert.equal((await stateOf(player, at)).waiting, false);
	await gm.api("POST", at, {open: true});
	await until(async () => (await membersOf(gm, base)).length === 2, "the second character");
	assert.deepEqual(await membersOf(player, base), ["Frodo", "Sam"]);
});

test("after a new link, the old one does not count, and the new one takes the place", async t => {
	const {open, gm, player, link, base, at, party, join, openTable, linkOf} = await prepared(t);
	const hero = await create(player, "Frodo");
	await join(player, hero.id, link);
	await gm.api("POST", `${at}/renew`, {address: true});
	await openTable();
	assert.deepEqual(await membersOf(gm, base), []);
	assert.deepEqual(await player.api("POST", "/api/local/invite", {code: await linkOf()}), {partyId: party.id});
	await until(async () => (await membersOf(gm, base)).length === 1, "the character with the new link");

	await gm.api("POST", `${at}/renew`, {});
	const other = open();
	const late = await create(other, "Sam");
	await join(other, late.id, link); // the address is gone too, so the character waits
	assert.deepEqual(await membersOf(gm, base), ["Frodo"]);
	await other.api("POST", "/api/local/invite", {code: await linkOf()});
	await until(async () => (await membersOf(gm, base)).length === 2, "the other player with the new link");
});

test("an invite that is not valid any more shows, and the character stays", async t => {
	const {gm, player, link, base, at, join, openTable} = await prepared(t);
	const hero = await create(player, "Frodo");
	await join(player, hero.id, link);
	await gm.api("POST", `${at}/renew`, {});
	await openTable();
	await until(async () => (await stateOf(player, at)).state === "refused", "the refused invite");
	assert.deepEqual(await membersOf(gm, base), []);
	assert.deepEqual(await membersOf(player, base), ["Frodo"]);
});

test("the player reads why the table refuses the character, and can leave", async t => {
	const {gm, player, link, base, at, join, openTable} = await prepared(t);
	const hero = await create(player, "Frodo");
	await join(player, hero.id, link);
	await gm.api("PUT", base, {ruleset: "2014"});
	await openTable();
	await until(async () => /2014 rules/.test((await stateOf(player, at)).trouble || ""), "the reason");
	assert.deepEqual(await membersOf(gm, base), []);
	await player.api("POST", `${base}/leave`, {characterId: hero.id});
	assert.equal((await load(player, hero.id)).partyId, null);
	assert.deepEqual((await player.api("GET", "/api/parties")).parties, []);
});

test("a character of the wrong rules version or of another party does not wait", async t => {
	const {gm, player, link, join} = await prepared(t);
	const old = await create(player, "Old", {ruleset: "2014"});
	await fails(join(player, old.id, link), 400);
	await fails(join(gm, (await create(gm, "Mine")).id, link), 400);
	const hero = await create(player, "Frodo");
	const {party} = await player.api("POST", "/api/parties", {name: "Own", ruleset: "2024"});
	await player.api("POST", "/api/parties/join", {partyId: party.id, characterId: hero.id});
	await fails(join(player, hero.id, link), 400);
	assert.deepEqual((await player.api("GET", "/api/parties")).parties.map(p => p.name), ["Own"]);
	await fails(player.api("POST", "/api/parties/join", {code: link.replace(/\?.*/, ""), characterId: hero.id}), 503);
});

test("a link to a party that the player knows from another address changes nothing", async t => {
	const {gm, player, party, hero} = await table(t);
	const {link} = await gm.api("GET", `/api/local/table/${party.id}`);
	await gm.api("POST", `/api/local/table/${party.id}`, {open: false});
	const foreign = link.replace(/^[A-Z2-7]{26}/, "C".repeat(26));
	const second = await create(player, "Sam");
	await fails(player.api("POST", "/api/parties/join", {code: foreign, characterId: second.id}), 400);
	assert.equal((await load(player, second.id)).partyId, null);
	assert.equal((await load(player, hero.id)).partyId, party.id);
});

test("with the hosted edition, the link says where the rules data is, unless the DM switched it off", async t => {
	const sharing = {kind: () => "login", offer: async () => ({kind: "login", url: "https://data.example/5e/", images: null, brews: [{id: 1, name: "Secret file", size: 2}], login: {user: "me", pass: "secret"}})};
	const {gm, player, link, at, linkOf} = await prepared(t, {options: {sharing}});
	const ask = code => player.api("POST", "/api/local/invite/source", {code});
	assert.deepEqual((await ask(link)).source, {kind: "login", url: "https://data.example/5e/", images: null, brews: []});
	await gm.api("POST", at, {share: false});
	await fails(ask(await linkOf()), 503);
});
