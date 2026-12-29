// Party treasury: permissions, claims, concurrency, validation, limits, history cap and live updates.
import {test, before, after} from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import {tempDir} from "../helpers/helpers.mjs";
import {writeFixtures} from "../fixtures/make-fixtures.mjs";
import {loadConfig} from "../../server/config.js";
import {createServer} from "../../server/index.js";
import {newCharacter} from "../../shared/character.js";

let app;
let base;

class Client {
	constructor () {
		this.cookie = null;
	}

	async req (method, url, {body, headers = {}} = {}) {
		const h = {"X-Requested-With": "ledger", ...headers};
		if (body !== undefined) h["Content-Type"] = "application/json";
		if (this.cookie) h.Cookie = this.cookie;
		const res = await fetch(base + url, {method, headers: h, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body), redirect: "manual"});
		const sc = res.headers.get("set-cookie");
		if (sc) this.cookie = sc.split(";")[0];
		let data = null;
		try {
			data = await res.json();
		} catch { /* not json */ }
		return {status: res.status, data};
	}
}

const admin = new Client();
const dm = new Client();
const bob = new Client();
const carol = new Client();
const dave = new Client(); // not in the party
let party;
let bobChar;
let carolChar;
const T = () => `/api/parties/${party.id}/treasury`;

before(async () => {
	const fx = await writeFixtures(await tempDir("ledger-tr-fx-"));
	process.env.FIVETOOLS_DIR = fx;
	const cfg = {...loadConfig({}), storageDir: await tempDir("ledger-tr-st-"), staticDir: path.join(fx, "no-static"), port: 0, host: "127.0.0.1", logRequests: false};
	cfg.cacheDir = path.join(cfg.storageDir, "cache");
	app = await createServer(cfg, {log: () => {}});
	const addr = await app.start();
	base = `http://127.0.0.1:${addr.port}`;
	assert.equal((await admin.req("POST", "/api/setup", {body: {username: "gamemaster", password: "correct horse battery"}})).status, 201);
	for (const [client, name] of [[dm, "dmuser"], [bob, "bob"], [carol, "carol"], [dave, "dave"]]) {
		const created = await admin.req("POST", "/api/admin/users", {body: {username: name}});
		await client.req("POST", "/api/login", {body: {username: name, password: created.data.tempPassword}});
		assert.equal((await client.req("POST", "/api/account/password", {body: {current: created.data.tempPassword, next: `${name} has a long passphrase`}})).status, 200);
	}
	party = (await dm.req("POST", "/api/parties", {body: {name: "Loot Table", ruleset: "2024"}})).data.party;
	for (const [client, name] of [[bob, "Bob's Hero"], [carol, "Carol's Hero"]]) {
		const ch = (await client.req("POST", "/api/characters", {body: {data: newCharacter({name})}})).data.character;
		assert.equal((await client.req("POST", "/api/parties/join", {body: {code: party.inviteCode, characterId: ch.id}})).status, 200);
		if (client === bob) bobChar = ch;
		else carolChar = ch;
	}
});

after(async () => {
	await app.stop();
	delete process.env.FIVETOOLS_DIR;
});

const charOf = async (client, id) => (await client.req("GET", `/api/characters/${id}`)).data.character;

test("permissions: the DM edits, members read and claim, outsiders and strangers see nothing", async () => {
	assert.equal((await new Client().req("GET", T())).status, 401);
	assert.equal((await dave.req("GET", T())).status, 404, "outsider reads nothing");
	for (const [method, suffix, body] of [["POST", "/coins", {delta: {gp: 1}}], ["POST", "/items", {name: "x"}], ["POST", "/split", {}], ["POST", "/claim", {characterId: bobChar.id, coins: {gp: 1}}]]) {
		assert.equal((await dave.req(method, T() + suffix, {body})).status, 404, `outsider ${suffix}`);
	}
	assert.equal((await dm.req("GET", T())).status, 200);
	assert.equal((await bob.req("GET", T())).status, 200);
	// Members cannot edit.
	assert.equal((await bob.req("POST", `${T()}/coins`, {body: {delta: {gp: 5}}})).status, 403);
	assert.equal((await bob.req("POST", `${T()}/items`, {body: {name: "Sword"}})).status, 403);
	assert.equal((await bob.req("POST", `${T()}/split`, {body: {}})).status, 403);
	assert.equal((await bob.req("PATCH", `${T()}/items/${"a".repeat(32)}`, {body: {qty: 2}})).status, 403);
	assert.equal((await bob.req("DELETE", `${T()}/items/${"a".repeat(32)}`)).status, 403);
	const empty = (await dm.req("GET", T())).data.treasury;
	assert.deepEqual(empty.coins, {cp: 0, sp: 0, ep: 0, gp: 0, pp: 0});
	assert.deepEqual(empty.items, []);
});

test("DM changes coins; the result never goes below zero", async () => {
	const r = await dm.req("POST", `${T()}/coins`, {body: {delta: {gp: 120, sp: 35, pp: 2}}});
	assert.equal(r.status, 200);
	assert.deepEqual(r.data.treasury.coins, {cp: 0, sp: 35, ep: 0, gp: 120, pp: 2});
	assert.equal((await bob.req("GET", T())).data.treasury.coins.gp, 120, "members see it");
	const low = await dm.req("POST", `${T()}/coins`, {body: {delta: {gp: -121}}});
	assert.equal(low.status, 409);
	assert.equal((await dm.req("GET", T())).data.treasury.coins.gp, 120, "unchanged after the failure");
	assert.equal((await dm.req("POST", `${T()}/coins`, {body: {delta: {gp: -20}}})).data.treasury.coins.gp, 100);
});

test("validation: bad numbers, unknown coins, prototype keys and bad bodies", async () => {
	const before = JSON.stringify((await dm.req("GET", T())).data.treasury.coins);
	const bads = [
		{delta: {gp: 1.5}}, {delta: {gp: "5"}}, {delta: {gp: 1e9 + 1}}, {delta: {gp: 1e30}}, {delta: {gp: null, sp: null}}, {delta: {}}, {delta: {gp: 0}},
		{delta: {xp: 3}}, {delta: {toString: 3}}, {delta: [1]}, {delta: "gp"}, {delta: null}, {}, {gp: 5},
	];
	for (const body of bads) assert.equal((await dm.req("POST", `${T()}/coins`, {body})).status, 400, JSON.stringify(body));
	// Prototype keys: the body parser removes them, and nothing is left to apply.
	for (const raw of ['{"delta":{"__proto__":{"gp":5}}}', '{"delta":{"constructor":{"gp":5}}}', '{"__proto__":{"delta":{"gp":5}}}', '{"delta":{"prototype":5}}']) {
		assert.equal((await dm.req("POST", `${T()}/coins`, {body: raw})).status, 400, raw);
	}
	assert.equal(({}).gp, undefined, "Object.prototype is clean");
	assert.equal((await dm.req("POST", `${T()}/coins`, {body: "{not json"})).status, 400);
	assert.equal((await dm.req("POST", `${T()}/coins`, {body: "[1]"})).status, 400);
	assert.equal((await dm.req("POST", `${T()}/coins`, {body: JSON.stringify({delta: {gp: 1}, pad: "x".repeat(10000)})})).status, 413);
	// Too many coins in the treasury.
	assert.equal((await dm.req("POST", `${T()}/coins`, {body: {delta: {cp: 1e9}}})).status, 200);
	assert.equal((await dm.req("POST", `${T()}/coins`, {body: {delta: {cp: 1}}})).status, 400);
	assert.equal((await dm.req("POST", `${T()}/coins`, {body: {delta: {cp: -1e9}}})).status, 200);
	assert.equal(JSON.stringify((await dm.req("GET", T())).data.treasury.coins), before);

	const itemBads = [{name: ""}, {name: "   "}, {name: "x".repeat(81)}, {name: "a\u0007b"}, {name: 7}, {}, {name: "a", qty: 0}, {name: "a", qty: -3}, {name: "a", qty: 100000}, {name: "a", qty: 2.5}, {name: "a", qty: "2"},
		{name: "a", note: "n".repeat(501)}, {name: "a", note: 5}, {name: "a", key: "<b>"}, {name: "a", key: "k".repeat(201)}];
	for (const body of itemBads) assert.equal((await dm.req("POST", `${T()}/items`, {body})).status, 400, JSON.stringify(body));
	assert.equal((await dm.req("GET", T())).data.treasury.items.length, 0);
});

let ruby;
let rope;

test("DM adds, edits and removes items", async () => {
	const a = await dm.req("POST", `${T()}/items`, {body: {name: "Ruby", qty: 3, note: "from the crypt", key: "Ruby|TST"}});
	assert.equal(a.status, 201);
	ruby = a.data.item;
	assert.equal(ruby.key, "ruby|tst");
	rope = (await dm.req("POST", `${T()}/items`, {body: {name: "Silk rope", qty: 1}})).data.item;
	const edited = await dm.req("PATCH", `${T()}/items/${ruby.id}`, {body: {qty: 4, note: null}});
	assert.equal(edited.status, 200);
	assert.equal(edited.data.item.qty, 4);
	assert.equal(edited.data.item.note, null);
	assert.equal((await dm.req("PATCH", `${T()}/items/${ruby.id}`, {body: {qty: 0}})).status, 400);
	assert.equal((await dm.req("PATCH", `${T()}/items/nonexistent`, {body: {qty: 2}})).status, 404);
	assert.equal((await dm.req("PATCH", `${T()}/items/__proto__`, {body: {qty: 2}})).status, 404);
	const junk = await dm.req("POST", `${T()}/items`, {body: {name: "Junk"}});
	assert.equal((await dm.req("DELETE", `${T()}/items/${junk.data.item.id}`)).status, 200);
	assert.equal((await dm.req("DELETE", `${T()}/items/${junk.data.item.id}`)).status, 404);
	const view = (await bob.req("GET", T())).data.treasury;
	assert.deepEqual(view.items.map(i => i.name), ["Ruby", "Silk rope"]);
});

test("a claim moves an item into the inventory through the character document and its version", async () => {
	const before = await charOf(bob, bobChar.id);
	const claim = await bob.req("POST", `${T()}/claim`, {body: {characterId: bobChar.id, itemId: ruby.id, qty: 1}});
	assert.equal(claim.status, 200);
	assert.equal(claim.data.character.version, before.version + 1);
	const after = await charOf(bob, bobChar.id);
	assert.equal(after.version, before.version + 1, "the character version went up");
	assert.deepEqual(after.data.inventory.map(e => [e.ref, e.qty]), [["ruby|tst", 1]]);
	assert.equal(after.data.inventory[0].equipped, false);
	// An old copy of the sheet cannot overwrite the claim by accident.
	const stale = await bob.req("PUT", `/api/characters/${bobChar.id}`, {body: {data: before.data, version: before.version}});
	assert.equal(stale.status, 409);
	// A second claim of the same item joins the entry.
	assert.equal((await bob.req("POST", `${T()}/claim`, {body: {characterId: bobChar.id, itemId: ruby.id, qty: 2}})).status, 200);
	assert.deepEqual((await charOf(bob, bobChar.id)).data.inventory.map(e => [e.ref, e.qty]), [["ruby|tst", 3]]);
	assert.equal((await dm.req("GET", T())).data.treasury.items.find(i => i.id === ruby.id).qty, 1);
	// An item without a key becomes a custom item.
	assert.equal((await carol.req("POST", `${T()}/claim`, {body: {characterId: carolChar.id, itemId: rope.id, qty: 1}})).status, 200);
	const rc = await charOf(carol, carolChar.id);
	assert.equal(rc.data.inventory[0].custom.name, "Silk rope");
	assert.equal(rc.data.inventory[0].ref, undefined);
	assert.equal((await dm.req("GET", T())).data.treasury.items.some(i => i.id === rope.id), false, "a claimed last item leaves the list");
	// The DM sees the claim in the character too.
	assert.equal((await dm.req("GET", `/api/characters/${bobChar.id}`)).data.character.data.inventory.length, 1);
});

test("claim rules: own characters only, valid amounts, items that exist", async () => {
	assert.equal((await bob.req("POST", `${T()}/claim`, {body: {characterId: carolChar.id, coins: {gp: 1}}})).status, 403, "not someone else's character");
	assert.equal((await dm.req("POST", `${T()}/claim`, {body: {characterId: bobChar.id, coins: {gp: 1}}})).status, 403, "the DM does not claim for a player");
	assert.equal((await bob.req("POST", `${T()}/claim`, {body: {characterId: "nope", coins: {gp: 1}}})).status, 403);
	assert.equal((await bob.req("POST", `${T()}/claim`, {body: {characterId: bobChar.id}})).status, 400, "nothing to claim");
	assert.equal((await bob.req("POST", `${T()}/claim`, {body: {characterId: bobChar.id, coins: {gp: 1}, itemId: ruby.id, qty: 1}})).status, 400, "not both");
	for (const coins of [{gp: -1}, {gp: 1.5}, {gp: 1e12}, {gp: 0}, {zz: 1}, {toString: 1}, {}, [1], "gp"]) {
		assert.equal((await bob.req("POST", `${T()}/claim`, {body: {characterId: bobChar.id, coins}})).status, 400, JSON.stringify(coins));
	}
	assert.equal((await bob.req("POST", `${T()}/claim`, {body: {characterId: bobChar.id, coins: {gp: 101}}})).status, 409, "more than the treasury holds");
	for (const qty of [0, -1, 1.5, "1", null, undefined]) {
		assert.equal((await bob.req("POST", `${T()}/claim`, {body: {characterId: bobChar.id, itemId: ruby.id, qty}})).status, 400, `qty ${qty}`);
	}
	assert.equal((await bob.req("POST", `${T()}/claim`, {body: {characterId: bobChar.id, itemId: ruby.id, qty: 2}})).status, 409, "only 1 left");
	assert.equal((await bob.req("POST", `${T()}/claim`, {body: {characterId: bobChar.id, itemId: "zzzzzzzz", qty: 1}})).status, 409);
	assert.equal((await bob.req("POST", `${T()}/claim`, {body: {characterId: bobChar.id, itemId: "__proto__", qty: 1}})).status, 409);
	assert.equal((await bob.req("POST", `${T()}/claim`, {body: {characterId: bobChar.id, itemId: ["a"], qty: 1}})).status, 409);
	const c = await bob.req("POST", `${T()}/claim`, {body: {characterId: bobChar.id, coins: {gp: 30, sp: 5}}});
	assert.equal(c.status, 200);
	assert.deepEqual(c.data.treasury.coins, {cp: 0, sp: 30, ep: 0, gp: 70, pp: 2});
	assert.deepEqual((await charOf(bob, bobChar.id)).data.currency, {cp: 0, sp: 5, ep: 0, gp: 30, pp: 0});
});

test("a claim that would break a character limit fails and changes nothing", async () => {
	// Carol already has 1 gp from nothing: raise it to the limit, then claim more.
	const doc = await charOf(carol, carolChar.id);
	const put = await carol.req("PUT", `/api/characters/${carolChar.id}`, {body: {data: {...doc.data, currency: {...doc.data.currency, gp: 1e9}}, version: doc.version}});
	assert.equal(put.status, 200);
	const t0 = (await dm.req("GET", T())).data.treasury;
	const r = await carol.req("POST", `${T()}/claim`, {body: {characterId: carolChar.id, coins: {gp: 1}}});
	assert.equal(r.status, 400);
	const t1 = (await dm.req("GET", T())).data.treasury;
	assert.equal(t1.coins.gp, t0.coins.gp, "the treasury keeps its coins");
	assert.equal(t1.version, t0.version);
	assert.equal((await charOf(carol, carolChar.id)).version, put.data.character.version);
	// Full inventory: 500 entries.
	const doc2 = await charOf(carol, carolChar.id);
	const inventory = Array.from({length: 500}, (_, i) => ({id: `x${i}`, custom: {name: "x"}, qty: 1, equipped: false, attuned: false, notes: null}));
	const put2 = await carol.req("PUT", `/api/characters/${carolChar.id}`, {body: {data: {...doc2.data, currency: {cp: 0, sp: 0, ep: 0, gp: 0, pp: 0}, inventory}, version: doc2.version}});
	assert.equal(put2.status, 200);
	const stone = (await dm.req("POST", `${T()}/items`, {body: {name: "Stone", qty: 2}})).data.item;
	assert.equal((await carol.req("POST", `${T()}/claim`, {body: {characterId: carolChar.id, itemId: stone.id, qty: 1}})).status, 400);
	assert.equal((await dm.req("GET", T())).data.treasury.items.find(i => i.id === stone.id).qty, 2, "the item stays");
	assert.equal((await dm.req("DELETE", `${T()}/items/${stone.id}`)).status, 200);
	// Back to an empty inventory for the next tests.
	const doc3 = await charOf(carol, carolChar.id);
	assert.equal((await carol.req("PUT", `/api/characters/${carolChar.id}`, {body: {data: {...doc3.data, inventory: []}, version: doc3.version}})).status, 200);
});

test("concurrency: two claims for the last item, exactly one wins", async () => {
	for (let round = 0; round < 8; round++) {
		const item = (await dm.req("POST", `${T()}/items`, {body: {name: `Last potion ${round}`, qty: 1, key: `potion ${round}|tst`}})).data.item;
		const results = await Promise.all([
			bob.req("POST", `${T()}/claim`, {body: {characterId: bobChar.id, itemId: item.id, qty: 1}}),
			carol.req("POST", `${T()}/claim`, {body: {characterId: carolChar.id, itemId: item.id, qty: 1}}),
		]);
		assert.deepEqual(results.map(r => r.status).sort(), [200, 409], `round ${round}`);
		const holders = [[bob, bobChar.id], [carol, carolChar.id]];
		let count = 0;
		for (const [client, id] of holders) count += (await charOf(client, id)).data.inventory.filter(e => e.ref === `potion ${round}|tst`).reduce((a, e) => a + e.qty, 0);
		assert.equal(count, 1, "the potion exists once in total");
		assert.equal((await dm.req("GET", T())).data.treasury.items.some(i => i.id === item.id), false);
	}
});

test("concurrency: ten claims of 1 from a stack of 4, four win; coin claims never overdraw", async () => {
	const stack = (await dm.req("POST", `${T()}/items`, {body: {name: "Arrow bundle", qty: 4}})).data.item;
	const rs = await Promise.all(Array.from({length: 10}, (_, i) => (i % 2 ? bob : carol).req("POST", `${T()}/claim`, {body: {characterId: i % 2 ? bobChar.id : carolChar.id, itemId: stack.id, qty: 1}})));
	assert.equal(rs.filter(r => r.status === 200).length, 4);
	assert.equal(rs.filter(r => r.status === 409).length, 6);
	let arrows = 0;
	for (const [client, id] of [[bob, bobChar.id], [carol, carolChar.id]]) arrows += (await charOf(client, id)).data.inventory.filter(e => e.custom?.name === "Arrow bundle").reduce((a, e) => a + e.qty, 0);
	assert.equal(arrows, 4);

	const before = (await dm.req("GET", T())).data.treasury.coins;
	const cs = await Promise.all(Array.from({length: 8}, (_, i) => (i % 2 ? bob : carol).req("POST", `${T()}/claim`, {body: {characterId: i % 2 ? bobChar.id : carolChar.id, coins: {gp: 20}}})));
	const won = cs.filter(r => r.status === 200).length;
	assert.equal(won, Math.floor(before.gp / 20));
	assert.ok(cs.every(r => [200, 409].includes(r.status)));
	assert.equal((await dm.req("GET", T())).data.treasury.coins.gp, before.gp - won * 20);
	// A DM change and a claim at the same time also keep the books balanced.
	const [a, b] = await Promise.all([
		dm.req("POST", `${T()}/coins`, {body: {delta: {sp: -30}}}),
		bob.req("POST", `${T()}/claim`, {body: {characterId: bobChar.id, coins: {sp: 30}}}),
	]);
	assert.deepEqual([a.status, b.status].sort(), [200, 409]);
	assert.equal((await dm.req("GET", T())).data.treasury.coins.sp, 0);
});

test("split: coins go evenly to all characters, the rest stays", async () => {
	// Clear the stage: coins of the characters to zero, treasury to a known amount.
	for (const [client, id] of [[bob, bobChar.id], [carol, carolChar.id]]) {
		const d = await charOf(client, id);
		assert.equal((await client.req("PUT", `/api/characters/${id}`, {body: {data: {...d.data, currency: {cp: 0, sp: 0, ep: 0, gp: 0, pp: 0}}, version: d.version}})).status, 200);
	}
	const now = (await dm.req("GET", T())).data.treasury.coins;
	const delta = {cp: 7 - now.cp, sp: 0 - now.sp, ep: 1 - now.ep, gp: 11 - now.gp, pp: 5 - now.pp};
	assert.equal((await dm.req("POST", `${T()}/coins`, {body: {delta}})).status, 200);
	const v0 = [(await charOf(bob, bobChar.id)).version, (await charOf(carol, carolChar.id)).version];
	assert.equal((await bob.req("POST", `${T()}/split`, {body: {}})).status, 403);
	assert.equal((await dave.req("POST", `${T()}/split`, {body: {}})).status, 404);
	const r = await dm.req("POST", `${T()}/split`, {body: {}});
	assert.equal(r.status, 200);
	assert.deepEqual(r.data.share, {cp: 3, sp: 0, ep: 0, gp: 5, pp: 2});
	assert.deepEqual(r.data.treasury.coins, {cp: 1, sp: 0, ep: 1, gp: 1, pp: 1});
	for (const [client, id, v] of [[bob, bobChar.id, v0[0]], [carol, carolChar.id, v0[1]]]) {
		const d = await charOf(client, id);
		assert.deepEqual(d.data.currency, {cp: 3, sp: 0, ep: 0, gp: 5, pp: 2});
		assert.equal(d.version, v + 1);
	}
	// Not enough for one coin each: refused.
	assert.equal((await dm.req("POST", `${T()}/split`, {body: {}})).status, 400);
});

test("split is all or nothing when one character would exceed the limit", async () => {
	const d = await charOf(carol, carolChar.id);
	assert.equal((await carol.req("PUT", `/api/characters/${carolChar.id}`, {body: {data: {...d.data, currency: {...d.data.currency, gp: 1e9}}, version: d.version}})).status, 200);
	assert.equal((await dm.req("POST", `${T()}/coins`, {body: {delta: {gp: 9}}})).status, 200);
	const t0 = (await dm.req("GET", T())).data.treasury;
	const bobBefore = await charOf(bob, bobChar.id);
	assert.equal((await dm.req("POST", `${T()}/split`, {body: {}})).status, 400);
	const t1 = (await dm.req("GET", T())).data.treasury;
	assert.deepEqual(t1.coins, t0.coins);
	assert.equal(t1.version, t0.version);
	const bobAfter = await charOf(bob, bobChar.id);
	assert.equal(bobAfter.version, bobBefore.version, "no character changed");
	assert.deepEqual(bobAfter.data.currency, bobBefore.data.currency);
	const c = await charOf(carol, carolChar.id);
	assert.equal((await carol.req("PUT", `/api/characters/${carolChar.id}`, {body: {data: {...c.data, currency: {...c.data.currency, gp: 0}}, version: c.version}})).status, 200);
});

test("history shows who took what and keeps the last 100 changes", async () => {
	const h = (await bob.req("GET", T())).data.treasury.history;
	assert.ok(h.length > 5);
	const claim = h.find(e => e.kind === "claim.item" && e.item.name === "Ruby");
	assert.equal(claim.by, "bob");
	assert.equal(claim.characterName, "Bob's Hero");
	assert.ok(Date.parse(claim.at) > 0);
	assert.ok(h.some(e => e.kind === "split" && e.count === 2));
	assert.ok(h.some(e => e.kind === "coins" && e.coins.gp === 120));
	assert.ok(h.every(e => !("userId" in e)), "no internal ids in the history");

	const stored = app.store.parties.get(party.id);
	const t = stored.treasury;
	t.history = Array.from({length: 99}, (_, i) => ({id: `seed${i}`, at: new Date().toISOString(), by: "dmuser", kind: "coins", coins: {cp: 1, sp: 0, ep: 0, gp: 0, pp: 0}}));
	for (let i = 0; i < 4; i++) assert.equal((await dm.req("POST", `${T()}/coins`, {body: {delta: {cp: 1}}})).status, 200);
	const after = (await dm.req("GET", T())).data.treasury.history;
	assert.equal(after.length, 100);
	assert.equal(after[0].id, "seed3", "the oldest entries went first");
	assert.equal(after[99].kind, "coins");
	assert.equal(app.store.parties.get(party.id).treasury.history.length, 100, "the stored document is capped too");
});

test("the treasury holds at most 200 items", async () => {
	const t = app.store.parties.get(party.id).treasury;
	t.items = Array.from({length: 199}, (_, i) => ({id: `seeditem${i}`.padEnd(12, "0"), name: `Item ${i}`, qty: 1, note: null, key: null}));
	assert.equal((await dm.req("POST", `${T()}/items`, {body: {name: "Number 200"}})).status, 201);
	assert.equal((await dm.req("POST", `${T()}/items`, {body: {name: "Number 201"}})).status, 400);
	assert.equal((await bob.req("GET", T())).data.treasury.items.length, 200);
});

test("members see changes live", async () => {
	const res = await fetch(`${base}/api/parties/${party.id}/events`, {headers: {Cookie: bob.cookie}});
	assert.equal(res.status, 200);
	const reader = res.body.getReader();
	const decoder = new TextDecoder();
	try {
		await dm.req("POST", `${T()}/coins`, {body: {delta: {pp: 3}}});
		let text = "";
		const deadline = Date.now() + 3000;
		while (Date.now() < deadline && !/event: treasury\ndata: .*\n\n/.test(text)) {
			const chunk = await Promise.race([reader.read(), new Promise(resolve => setTimeout(() => resolve(null), 500))]);
			if (chunk?.value) text += decoder.decode(chunk.value);
			if (chunk?.done) break;
		}
		const m = /event: treasury\ndata: (.*)\n\n/.exec(text);
		assert.ok(m, "a treasury event arrived");
		const view = JSON.parse(m[1]);
		assert.equal(view.coins.pp, (await dm.req("GET", T())).data.treasury.coins.pp);
		assert.ok(view.version > 1);
	} finally {
		await reader.cancel().catch(() => {});
	}
});

test("a party without a treasury (older data) starts with an empty one; removed members lose access", async () => {
	const other = (await dm.req("POST", "/api/parties", {body: {name: "Old Party", ruleset: "2024"}})).data.party;
	delete app.store.parties.get(other.id).treasury;
	const r = await dm.req("GET", `/api/parties/${other.id}/treasury`);
	assert.equal(r.status, 200);
	assert.equal(r.data.treasury.items.length, 0);
	// Bob leaves: he sees nothing any more.
	assert.equal((await bob.req("POST", `/api/parties/${party.id}/leave`, {body: {characterId: bobChar.id}})).status, 200);
	assert.equal((await bob.req("GET", T())).status, 404);
	assert.equal((await bob.req("POST", `${T()}/claim`, {body: {characterId: bobChar.id, coins: {gp: 1}}})).status, 404);
	// The deleted party answers 404 too.
	assert.equal((await dm.req("DELETE", `/api/parties/${other.id}`)).status, 200);
	assert.equal((await dm.req("GET", `/api/parties/${other.id}/treasury`)).status, 404);
});

// --- A player gives an own item to the party, and another player takes it
const saveInventory = async (client, id, inventory) => {
	const doc = await charOf(client, id);
	const res = await client.req("PUT", `/api/characters/${id}`, {body: {data: {...doc.data, inventory}, version: doc.version}});
	assert.equal(res.status, 200, JSON.stringify(res.data));
	return res.data.character.version;
};
const entryOf = (id, extra) => ({id, qty: 1, equipped: false, attuned: false, notes: null, ...extra});

test("give: an own item or a full bag moves into the treasury, and another player claims it", async () => {
	// A party of its own: the tests above remove members from the first one.
	party = (await dm.req("POST", "/api/parties", {body: {name: "Gifts", ruleset: "2024"}})).data.party;
	for (const [client, name] of [[bob, "Bob's Hero"], [carol, "Carol's Hero"]]) {
		const ch = (await client.req("POST", "/api/characters", {body: {data: newCharacter({name})}})).data.character;
		assert.equal((await client.req("POST", "/api/parties/join", {body: {code: party.inviteCode, characterId: ch.id}})).status, 200);
		if (client === bob) bobChar = ch;
		else carolChar = ch;
	}
	const version = await saveInventory(bob, bobChar.id, [
		entryOf("bag", {ref: "backpack|tst"}),
		entryOf("inside", {ref: "ruby|tst", qty: 4, container: "bag"}),
		entryOf("torches", {ref: "torch|tst", qty: 5, equipped: true}),
	]);
	const send = (client, body) => client.req("POST", `${T()}/give`, {body});
	const body = {characterId: bobChar.id, entryId: "torches", qty: 2, version};
	assert.equal((await send(carol, body)).status, 403, "not her character");
	assert.equal((await send(dave, body)).status, 404, "an outsider");
	assert.equal((await send(bob, {...body, version: version - 1})).status, 409, "an old version");
	assert.equal((await send(bob, {...body, qty: 6})).status, 409, "more than the character has");

	// A full treasury takes nothing more, and the item stays with the character.
	const treasury = app.store.parties.get(party.id).treasury;
	const {items} = treasury;
	treasury.items = Array.from({length: 200}, (_, i) => ({id: `fullitem${i}`.padEnd(12, "0"), name: `Item ${i}`, qty: 1, note: null, key: null}));
	const full = await send(bob, body);
	treasury.items = items;
	assert.ok(full.status >= 400 && /full/.test(JSON.stringify(full.data)), JSON.stringify(full.data));
	assert.equal((await charOf(bob, bobChar.id)).data.inventory.find(e => e.id === "torches").qty, 5);

	// A name from the client counts only when it names the same item.
	const given = await send(bob, {...body, names: {torches: "Vorpal Sword"}});
	assert.equal(given.status, 200, JSON.stringify(given.data));
	assert.equal(given.data.character.version, version + 1);
	const torch = given.data.treasury.items.find(i => i.key === "torch|tst");
	assert.deepEqual([torch.name, torch.qty], ["Torch", 2]);
	const line = given.data.treasury.history.at(-1);
	assert.deepEqual([line.kind, line.characterName, line.item.name, line.item.qty], ["give.item", "Bob's Hero", "Torch", 2]);

	const bag = await send(bob, {characterId: bobChar.id, entryId: "bag", qty: 1, version: version + 1, names: {bag: "BackPack", inside: "Ruby"}});
	assert.equal(bag.status, 200, JSON.stringify(bag.data));
	const stored = bag.data.treasury.items.find(i => i.key === "backpack|tst");
	assert.equal(stored.name, "BackPack");
	assert.deepEqual(stored.contents.map(c => [c.name, c.qty]), [["Ruby", 4]]);
	assert.deepEqual((await charOf(bob, bobChar.id)).data.inventory.map(e => [e.id, e.qty]), [["torches", 3]]);

	assert.equal((await carol.req("POST", `${T()}/claim`, {body: {characterId: carolChar.id, itemId: stored.id, qty: 1}})).status, 200);
	const inv = (await charOf(carol, carolChar.id)).data.inventory;
	const claimedBag = inv.find(e => e.ref === "backpack|tst");
	assert.equal(claimedBag.bag, true);
	assert.deepEqual(inv.filter(e => e.container === claimedBag.id).map(e => [e.ref, e.qty]), [["ruby|tst", 4]]);
});

test("party switch: only the DM turns off that players add items, and the sheet says who may", async () => {
	const may = async (client, id) => (await charOf(client, id)).addItems;
	assert.equal((await dm.req("GET", `/api/parties/${party.id}`)).data.party.playersAddItems, true);
	assert.equal(await may(bob, bobChar.id), true);
	assert.equal((await bob.req("PUT", `/api/parties/${party.id}`, {body: {playersAddItems: false}})).status, 403);
	assert.equal((await dm.req("PUT", `/api/parties/${party.id}`, {body: {playersAddItems: "no"}})).status, 400);
	const off = await dm.req("PUT", `/api/parties/${party.id}`, {body: {playersAddItems: false}});
	assert.equal(off.data.party.playersAddItems, false);
	assert.equal(await may(bob, bobChar.id), false);
	const dmChar = (await dm.req("POST", "/api/characters", {body: {data: newCharacter({name: "DM's Own"})}})).data.character;
	assert.equal(await may(dm, dmChar.id), true, "outside every party");
	assert.equal((await dm.req("POST", "/api/parties/join", {body: {code: party.inviteCode, characterId: dmChar.id}})).status, 200);
	assert.equal(await may(dm, dmChar.id), true, "the DM in the own party");
	assert.equal((await dm.req("PUT", `/api/parties/${party.id}`, {body: {playersAddItems: true}})).status, 200);
	assert.equal(await may(bob, bobChar.id), true);
});

test("the DM removes a single item from a bag, and an unknown item or bag changes nothing", async () => {
	const treasury = app.store.parties.get(party.id).treasury;
	const {items} = treasury;
	const item = (id, more = {}) => ({id, name: `Name ${id}`, qty: 1, note: null, key: null, ...more});
	treasury.items = [item("bagbagbagbag", {contents: [item("firstinside1", {qty: 3}), item("secondinside")]}), item("besideabag12")];
	const {version} = treasury;
	const remove = (client, path) => client.req("DELETE", `${T()}/items/${path}`);
	assert.equal((await remove(bob, "bagbagbagbag/contents/firstinside1")).status, 403);
	for (const path of ["bagbagbagbag/contents/nothingthere", "bagbagbagbag/contents/x", "x/contents/firstinside1", "besideabag12/contents/firstinside1", "bagbagbagbag/contents/besideabag12", "firstinside1", "x"]) {
		const res = await remove(dm, path);
		assert.deepEqual([res.status, res.data.error, res.data.message], [404, "not_found", "Item not found"], path);
	}
	assert.equal(treasury.version, version);

	const res = await remove(dm, "bagbagbagbag/contents/firstinside1");
	assert.equal(res.status, 200, JSON.stringify(res.data));
	assert.deepEqual(res.data.treasury.items.map(i => [i.id, i.contents?.map(c => c.id)]), [["bagbagbagbag", ["secondinside"]], ["besideabag12", undefined]]);
	assert.equal(res.data.treasury.version, version + 1);
	const line = res.data.treasury.history.at(-1);
	assert.deepEqual([line.kind, line.by, line.item], ["item.remove", "dmuser", {name: "Name firstinside1", qty: 3}], "the whole stack goes");
	app.store.parties.get(party.id).treasury.items = items;
});

test("the first problem of a treasury request decides the answer, and nothing changes", async () => {
	const treasury = app.store.parties.get(party.id).treasury;
	const {items} = treasury;
	const {version} = await charOf(bob, bobChar.id);
	const said = async (client, route, body) => {
		const before = JSON.stringify([app.store.parties.get(party.id), app.store.characters.get(bobChar.id)]);
		const res = await client.req("POST", `${T()}/${route}`, {body});
		assert.equal(JSON.stringify([app.store.parties.get(party.id), app.store.characters.get(bobChar.id)]), before, route);
		return `${res.status} ${res.data.error}: ${res.data.message}`;
	};
	const other = {characterId: carolChar.id, version: 0};
	const own = {characterId: bobChar.id, version};
	assert.equal(await said(dm, "coins", []), "400 bad_json: Expected a JSON object");
	assert.equal(await said(bob, "coins", []), "403 forbidden: Only the DM can do that");
	assert.equal(await said(bob, "claim", other), "400 invalid: claim either an item or coins");
	assert.equal(await said(bob, "claim", {...other, itemId: "x", coins: {}}), "400 invalid: claim either an item or coins");
	assert.equal(await said(bob, "claim", {...other, itemId: "x"}), "403 forbidden: Not your character");
	assert.equal(await said(bob, "claim", {...own, itemId: "x"}), "409 conflict: This item is no longer in the treasury");
	assert.equal(await said(bob, "claim", {...own, coins: {xp: 1}}), "400 invalid: unknown coin type");
	assert.equal(await said(bob, "claim", {...own, coins: {gp: 1e6}}), "409 conflict: not enough gp");
	assert.equal(await said(bob, "give", other), "403 forbidden: Not your character");
	assert.equal(await said(bob, "give", {characterId: 7}), "403 forbidden: Not your character");
	assert.equal(await said(bob, "give", {characterId: bobChar.id, entryId: "gone"}), "409 conflict: The character has changed in the meantime. Try again.");
	assert.equal(await said(bob, "give", {...own, entryId: "gone", names: []}), "409 conflict: The character does not have this item any more");

	// The contents of bags count for the second limit, also where the list itself has room.
	const inner = Array.from({length: 49}, (_, i) => ({id: `inner${i}`.padEnd(12, "0"), name: "In", qty: 1, note: null, key: null}));
	treasury.items = Array.from({length: 8}, (_, i) => ({id: `fullbag${i}`.padEnd(12, "0"), name: "Bag", qty: 1, note: null, key: null, contents: inner}));
	const entryId = (await charOf(bob, bobChar.id)).data.inventory[0].id;
	assert.equal(await said(dm, "items", {name: "One more"}), "400 invalid: the treasury holds at most 400 items with the contents of bags");
	assert.equal(await said(dm, "items", {name: ""}), "400 invalid: name must have 1 to 80 characters");
	assert.equal(await said(bob, "give", {...own, entryId, qty: 1}), "400 invalid: the treasury is full");
	treasury.items = items;
});

test("a split needs a character in the party and enough coins", async () => {
	const empty = (await dm.req("POST", "/api/parties", {body: {name: "Nobody", ruleset: "2024"}})).data.party;
	const none = await dm.req("POST", `/api/parties/${empty.id}/treasury/split`, {body: {}});
	assert.deepEqual([none.status, none.data.error, none.data.message], [400, "invalid", "The party has no characters"]);
	const treasury = app.store.parties.get(party.id).treasury;
	const {coins} = treasury;
	treasury.coins = {cp: 0, sp: 0, ep: 0, gp: 1, pp: 0};
	const few = await dm.req("POST", `${T()}/split`, {body: {}});
	assert.deepEqual([few.status, few.data.error, few.data.message], [400, "invalid", "There are not enough coins to give each character one"]);
	treasury.coins = coins;
});
