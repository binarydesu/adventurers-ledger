// A new player takes over the rules data and the homebrew of the DM through the invite link.
import {test} from "node:test";
import assert from "node:assert/strict";
import {readSourceOffer} from "../../client/src/backend/static/answers.js";
import {fails, rawClient, table} from "../table-pair.mjs";

const LONG = `{"_meta": "${"\u{1f409}x".repeat(300_000)}"}`; // more than one part, and a part can end inside a character
const sharingOf = (over = {}) => {
	const texts = {1: LONG, 2: "{}"};
	return {
		kind: () => "url",
		offer: async () => ({kind: "url", url: "https://data.example/5e/", images: null, brews: [{id: 1, name: "Dragons", size: LONG.length}, {id: 2, name: "Small", size: 2}], ...over}),
		brew: async id => texts[id] ?? null,
	};
};
const ask = (app, what, code) => app.api("POST", `/api/local/invite/${what}`, {code});

test("a new player gets the address and the homebrew files of the DM with the invite", async t => {
	const {open, invite, gm, party} = await table(t, {sharing: sharingOf()});
	const fresh = open();
	const {source} = await ask(fresh, "source", `https://site.example/#/join/${invite}`);
	assert.deepEqual(source, {kind: "url", url: "https://data.example/5e/", images: null, brews: [{id: 1, name: "Dragons", size: LONG.length}, {id: 2, name: "Small", size: 2}]});
	const {files, missing} = await ask(fresh, "homebrew", invite);
	assert.deepEqual(files.map(f => [f.name, f.text === LONG || f.text]), [["Dragons", true], ["Small", "{}"]]);
	assert.deepEqual(missing, []);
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
	await fails(ask(fresh, "homebrew", invite), 404);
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

test("too much homebrew stays out and has its name in the answer", async t => {
	const {open, invite} = await table(t, {sharing: sharingOf({brews: [{id: 1, name: "Huge", size: 9e6}, {id: 2, name: "Small", size: 2}]})});
	assert.deepEqual(await ask(open(), "homebrew", invite), {files: [{name: "Small", text: "{}"}], missing: ["Huge"]});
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
	await fails(ask(open(), "homebrew", invite), 502);
});
