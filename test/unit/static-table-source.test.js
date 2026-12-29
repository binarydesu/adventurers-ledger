// A new player takes over the rules data and the homebrew of the DM through the invite link.
import {test} from "node:test";
import assert from "node:assert/strict";
import {readInvitedParty, readSourceOffer} from "../../client/src/backend/static/answers.js";
import {fails, rawClient, table} from "../helpers/table-pair.mjs";

const LONG = `{"_meta": "${"\u{1f409}x".repeat(300_000)}"}`; // more than one part, and a part can end inside a character
const sharingOf = (over = {}) => {
	const texts = {1: LONG, 2: "{}"};
	return {
		kind: () => "url",
		offer: async () => ({kind: "url", url: "https://data.example/5e/", images: null, brews: [{id: 1, name: "Dragons", size: LONG.length}, {id: 2, name: "Small", size: 2}], ...over}),
		brew: async id => texts[id] ?? null,
	};
};
const ask = (app, what, code, ids) => app.api("POST", `/api/local/invite/${what}`, {code, ids});

test("a new player gets the address and the homebrew files of the DM with the invite", async t => {
	const {open, invite, gm, party} = await table(t, {sharing: sharingOf()});
	const fresh = open();
	const {source} = await ask(fresh, "source", `https://site.example/#/join/${invite}`);
	assert.deepEqual(source, {kind: "url", url: "https://data.example/5e/", images: null, brews: [{id: 1, name: "Dragons", size: LONG.length}, {id: 2, name: "Small", size: 2}]});
	const {files} = await ask(fresh, "homebrew", invite, [1, 2]);
	assert.deepEqual(files.map(f => [f.id, f.name, f.text === LONG || f.text]), [[1, "Dragons", true], [2, "Small", "{}"]]);
	assert.deepEqual((await ask(fresh, "homebrew", invite, [2])).files.map(f => f.name), ["Small"]);
	assert.deepEqual((await ask(fresh, "homebrew", invite)).files, []);
	assert.equal((await gm.api("GET", `/api/parties/${party.id}`)).party.members.length, 1, "the question alone is no join");
	await fails(ask(fresh, "source", "nonsense"), 400);
});

test("a DM whose address has a login shares the address without the login", async t => {
	const {open, invite} = await table(t, {sharing: sharingOf({kind: "login", brews: [], login: {user: "me", pass: "secret"}})});
	assert.deepEqual((await ask(open(), "source", invite)).source, {kind: "login", url: "https://data.example/5e/", images: null, brews: []});
});

test("the DM can switch it off, and closing the table or a new link does not switch it on again", async t => {
	const {open, invite, gm, party, net} = await table(t, {sharing: sharingOf()});
	const path = `/api/local/table/${party.id}`;
	assert.deepEqual((await gm.api("GET", path)).sharing, {on: true, kind: "url"});
	assert.deepEqual((await gm.api("POST", path, {share: false})).sharing, {on: false, kind: "url"});
	const fresh = open();
	assert.equal((await ask(fresh, "source", invite)).source, null);
	await fails(ask(fresh, "homebrew", invite, [1]), 404);
	await gm.api("POST", path, {open: false});
	await gm.api("POST", path, {open: true});
	const renewed = await gm.api("POST", `${path}/renew`, {});
	assert.equal(renewed.sharing.on, false);
	await fails(ask(fresh, "source", invite), 404); // the old link

	// A line from before the new link gets nothing either.
	await gm.api("POST", path, {share: true});
	const [code, secret] = renewed.invite.split(".");
	const raw = await rawClient(net, code, {mode: "invite", key: secret});
	assert.equal((await raw.ask("POST", "/table/source")).status, undefined);
	assert.equal((await raw.ask("POST", "/table/homebrew", {id: "1"})).status, 404);
	assert.equal((await raw.ask("POST", "/table/homebrew", {id: 9})).status, 404);
	await gm.api("POST", `${path}/renew`, {});
	assert.equal((await raw.ask("POST", "/table/source")).status, 403);
	raw.channel.close();
});

test("a table without this function answers like one that shares nothing", async t => {
	const {open, invite, gm, party} = await table(t);
	assert.equal((await gm.api("GET", `/api/local/table/${party.id}`)).sharing, null);
	assert.equal((await ask(open(), "source", invite)).source, null);
});

test("much homebrew comes in more than one answer, and a file that is too large never comes", async t => {
	const text = `{"a": "${"x".repeat(3e6)}"}`;
	const brews = [1, 2, 3, 4].map(id => ({id, name: `Book ${id}`, size: text.length}));
	const {open, invite} = await table(t, {sharing: {...sharingOf({brews: [...brews, {id: 5, name: "Huge", size: 9e6}]}), brew: async () => text}});
	const player = open();
	const first = (await ask(player, "homebrew", invite, [1, 2, 3, 4, 5])).files.map(f => f.id);
	assert.deepEqual(first, [1, 2]);
	assert.deepEqual((await ask(player, "homebrew", invite, [3, 4, 5])).files.map(f => f.id), [3, 4]);
	assert.deepEqual((await ask(player, "homebrew", invite, [5])).files, []);
});

test("an invite tells the name, the rules and the books of its party, and nothing else", async t => {
	const {open, invite, gm, party} = await table(t);
	const player = open();
	const {party: seen} = await player.api("POST", "/api/parties/look", {code: invite});
	assert.deepEqual(seen, {name: party.name, ruleset: party.ruleset, sourcePolicy: party.sourcePolicy, variants: null});
	await gm.api("PUT", `/api/parties/${party.id}`, {variants: {skills: "tlotrr"}});
	assert.equal((await player.api("POST", "/api/parties/look", {code: invite})).party.variants.skills, "tlotrr");
	assert.equal((await gm.api("GET", `/api/parties/${party.id}`)).party.members.length, 1, "the question alone is no join");
	await gm.api("POST", `/api/local/table/${party.id}/renew`, {});
	await fails(player.api("POST", "/api/parties/look", {code: invite}), 404);
	for (const bad of [null, {}, {name: "x", ruleset: "2030", sourcePolicy: {mode: "all", list: []}}, {name: "x", ruleset: "2024"}]) assert.throws(() => readInvitedParty(bad));
});

test("the answer of a hostile table has only known fields", async t => {
	const offer = readSourceOffer({kind: "url", url: "https://a.example/", images: "javascript:alert(1)", html: "<b>", brews: [{id: 1, name: "x".repeat(500), size: -5, text: "no"}, {id: "2"}, null, ...Array.from({length: 300}, (_, id) => ({id, name: "a", size: 1}))]});
	assert.deepEqual(Object.keys(offer), ["kind", "url", "images", "brews"]);
	assert.equal(offer.images, null);
	assert.deepEqual([offer.brews[0].name.length, offer.brews[0].size], [120, 0]);
	assert.ok(offer.brews.length <= 100);
	for (const bad of [null, {}, {kind: "url"}, {kind: "url", url: "file:///etc"}, {kind: "url", url: "javascript:1"}, {kind: "other"}]) assert.throws(() => readSourceOffer(bad));

	// A table that sends other parts than it names.
	const {open, invite} = await table(t, {sharing: {...sharingOf({brews: [{id: 2, name: "Small", size: 1}]})}});
	await fails(ask(open(), "homebrew", invite, [2]), 502);
});

test("a homebrew file that the DM deleted in the meantime does not stop the others", async t => {
	const text = {2: "two", 4: "four"};
	const {open, invite} = await table(t, {sharing: {...sharingOf({brews: [2, 3, 4].map(id => ({id, name: `Brew ${id}`, size: text[id]?.length || 5}))}), brew: async id => text[id] ?? null}});
	const {files} = await ask(open(), "homebrew", invite, [2, 3, 4]);
	assert.deepEqual(files.map(f => [f.id, f.text]), [[2, "two"], [4, "four"]]);
});
