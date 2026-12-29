// The copy of the characters in the storage of the 5etools site (client/src/backend/static/state-copy.js).
import {test} from "node:test";
import assert from "node:assert/strict";
import {MemoryDb} from "../../client/src/backend/static/db.js";
import {COPY_KEY, StateCopy} from "../../client/src/backend/static/state-copy.js";
import {newCharacter} from "../../shared/character.js";
import {FakeNet, makeApp} from "../helpers/table-pair.mjs";

const PICTURE = "data:image/png;base64,iVBORw0KGgoA";
const json = value => structuredClone(value);

/** The storage of a site with room for `room` characters of text. */
function makeSite (room = Infinity) {
	const rows = new Map();
	return {rows, room, pGet: async key => json(rows.get(key) ?? null), async pSet (key, value) {
		if (JSON.stringify(value).length > this.room) throw new Error("QuotaExceededError");
		rows.set(key, json(value));
	}};
}
function makeBrowser (site = makeSite()) {
	const {api} = makeApp(new FakeNet(), {db: new MemoryDb()});
	let mark = null;
	const copy = new StateCopy({site: async () => site, request: (path, {method = "GET", body} = {}) => api(method, path, body), last: {get: () => mark, set: m => (mark = m)}});
	return {
		api, copy, site,
		create: async (name, more = {}) => (await api("POST", "/api/characters", {data: {...newCharacter({name}), ...more}})).character,
		names: async () => (await api("GET", "/api/characters")).characters.map(c => c.name).sort(),
		stored: () => site.rows.get(COPY_KEY),
	};
}
/** "Save State to File" in one browser and "Load State from File" in another one. */
const move = (from, to) => to.site.rows.set(COPY_KEY, json(from.stored()));

test("a state file brings the characters to an empty browser, after the question", async () => {
	const old = makeBrowser();
	await old.copy.sync();
	assert.equal(old.stored(), undefined, "no characters, no copy");
	const {id} = await old.create("Ada", {portrait: PICTURE});
	await old.api("POST", "/api/parties", {name: "Secret party", ruleset: "2024"});
	await old.copy.sync();
	assert.ok(!JSON.stringify(old.stored()).includes("Secret party"));

	const next = makeBrowser();
	move(old, next);
	await next.copy.sync();
	assert.deepEqual(await next.names(), []);
	assert.deepEqual(next.copy.state.offer.characters.map(c => [c.id, c.name, c.here]), [[id, "Ada", null]]);
	assert.equal(next.stored().mark, old.stored().mark, "the copy stays until the answer");
	await next.create("Bo");
	await next.copy.sync();
	assert.equal(next.stored().mark, old.stored().mark);
	assert.equal((await next.copy.take()).added, 1);
	assert.deepEqual(await next.names(), ["Ada", "Bo"]);
	assert.equal(next.copy.state.offer, null);
	assert.equal(next.stored().characters.length, 2);
	assert.equal(next.stored().characters.find(c => c.id === id).data.portrait, PICTURE);
});

test("a state file without the key changes nothing, and the copy comes back", async () => {
	const {copy, site, create, names, stored} = makeBrowser();
	await create("Ada");
	await copy.sync();
	site.rows.delete(COPY_KEY);
	await copy.sync();
	assert.equal(copy.state.offer, null);
	assert.deepEqual(await names(), ["Ada"]);
	assert.equal(stored().characters.length, 1);
});

test("a deleted character is no offer, but it is one again from an older file or after the loss of the database", async () => {
	const site = makeSite();
	const {api, copy, create, names, stored} = makeBrowser(site);
	const {id} = await create("Ada");
	await copy.sync();
	const older = json(stored());
	await api("DELETE", `/api/characters/${id}`);
	await copy.sync();
	assert.equal(copy.state.offer, null);
	assert.deepEqual(stored().characters, []);

	site.rows.set(COPY_KEY, older);
	await copy.sync();
	assert.equal(copy.state.offer.characters.length, 1);
	await copy.drop();
	assert.equal(copy.state.offer, null);
	assert.deepEqual(await names(), []);
	assert.deepEqual(stored().characters, []);

	const empty = makeBrowser(makeSite());
	empty.copy.last.set(older.mark);
	empty.site.rows.set(COPY_KEY, older);
	await empty.copy.sync();
	assert.equal(empty.copy.state.offer.characters.length, 1);
});

test("a damaged or changed copy replaces no character", async () => {
	const {copy, site, create, names, stored} = makeBrowser();
	const {id} = await create("Ada");
	await copy.sync();
	const good = json(stored());
	const [ada] = good.characters;
	for (const bad of ["text", 7, [], {}, {characters: "x"}, {characters: {length: 3}}, {...good, mark: "other", characters: [null, 5, {id}, {...ada, data: null}, {...ada, updatedAt: "never"}]}]) {
		site.rows.set(COPY_KEY, bad);
		await copy.sync();
		assert.deepEqual(copy.state.offer?.characters, [], JSON.stringify(bad));
		assert.ok(copy.state.offer.damaged > 0);
		await copy.drop();
		assert.equal(stored().characters.length, 1);
	}
	// A newer one and a damaged one: the newer one is the only offer.
	site.rows.set(COPY_KEY, {...good, mark: "other", characters: [{...ada, data: {...ada.data, name: "Eve"}, updatedAt: "2999-01-01T00:00:00.000Z"}, {id: "broken"}]});
	await copy.sync();
	assert.deepEqual([copy.state.offer.characters.map(c => c.name), copy.state.offer.damaged], [["Eve"], 1]);
	assert.deepEqual(await names(), ["Ada"]);
	assert.equal((await copy.take()).updated, 1);
	assert.deepEqual(await names(), ["Eve"]);
	assert.equal(copy.state.offer, null);
});

test("without room for the pictures, the copy has none, and the ones of this browser stay", async () => {
	const {api, copy, site, create, stored} = makeBrowser();
	const {id} = await create("Ada", {portrait: PICTURE + "A".repeat(20_000)});
	site.room = 15_000;
	await copy.sync();
	assert.equal(copy.state.trouble, "pictures");
	assert.equal(stored().characters[0].data.portrait, null);

	site.rows.set(COPY_KEY, {...stored(), mark: "other", characters: stored().characters.map(c => ({...c, updatedAt: "2999-01-01T00:00:00.000Z"}))});
	await copy.sync();
	assert.equal(copy.state.offer.pictures, false);
	await copy.take();
	const {characters} = await api("GET", "/api/local/backup");
	assert.ok(characters.find(c => c.id === id).data.portrait.startsWith(PICTURE));

	site.room = 10;
	await copy.sync();
	assert.equal(copy.state.trouble, "write");
	site.room = Infinity;
	await copy.sync();
	assert.equal(copy.state.trouble, null);
});

test("a site without the storage changes nothing", async () => {
	const {api} = makeApp(new FakeNet(), {db: new MemoryDb()});
	const copy = new StateCopy({site: async () => null, request: (path, {method = "GET", body} = {}) => api(method, path, body), last: {get: () => null, set: () => {}}});
	await copy.sync();
	assert.deepEqual(copy.state, {offer: null, trouble: null});
});
