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
	const copy = new StateCopy({site: async () => site, request: (path, {method = "GET", body} = {}) => api(method, path, body), lastMark: {get: () => mark, set: m => (mark = m)}});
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
	await old.copy.sync();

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
	empty.copy.lastMark.set(older.mark);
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
	const copy = new StateCopy({site: async () => null, request: (path, {method = "GET", body} = {}) => api(method, path, body), lastMark: {get: () => null, set: () => {}}});
	await copy.sync();
	assert.deepEqual(copy.state, {offer: null, trouble: null});
});

const npcData = {name: "Old Ferryman", action: [{name: "Oar", entries: ["{@damage 1d6}"]}]};
const tableData = {name: "Weather", lines: [{min: 1, max: 3, text: "Rain"}, {min: 4, max: 6, text: "Sun"}]};
const LATER = "2999-01-01T00:00:00.000Z";

test("after the loss of the database, the offer stays while the user makes new characters", async () => {
	const site = makeSite();
	const old = makeBrowser(site);
	await old.create("Ada");
	await old.copy.sync();
	const next = makeBrowser(site);
	next.copy.lastMark.set(old.stored().mark);
	await next.copy.sync();
	await next.create("Bo");
	await next.copy.sync();
	await next.copy.sync();
	assert.deepEqual(next.copy.state.offer.characters.map(c => c.name), ["Ada"]);
	await next.copy.take();
	assert.deepEqual(await next.names(), ["Ada", "Bo"]);
});

test("a second state file before the answer is the next offer", async () => {
	const file = async name => {
		const other = makeBrowser();
		await other.create(name);
		await other.copy.sync();
		return other;
	};
	const [one, two] = [await file("One"), await file("Two")];
	for (const answer of ["take", "drop"]) {
		const next = makeBrowser();
		move(one, next);
		await next.copy.sync();
		move(two, next);
		await next.copy[answer]();
		assert.deepEqual(next.copy.state.offer.characters.map(c => c.name), ["Two"]);
		await next.copy.take();
		assert.deepEqual(await next.names(), answer === "take" ? ["One", "Two"] : ["Two"]);
	}
});

test("a character twice in the file: the user gets the one that the question names", async () => {
	const {copy, site, create, names, stored} = makeBrowser();
	await create("Ada");
	await copy.sync();
	const [ada] = stored().characters;
	const as = (name, updatedAt) => ({...ada, id: "zzzzzzzzzzzz", data: {...ada.data, name}, updatedAt});
	site.rows.set(COPY_KEY, {...stored(), mark: "other", characters: [as("New", LATER), as("Old", "2998-01-01T00:00:00.000Z"), {...as("Bad", LATER), data: null}]});
	await copy.sync();
	assert.deepEqual([copy.state.offer.characters.map(c => c.name), copy.state.offer.damaged], [["New"], 1]);
	await copy.take();
	assert.deepEqual(await names(), ["Ada", "New"]);
});

test("a file with more characters than the browser can hold: the newest ones fit, and the rest is counted", async () => {
	const {copy, site, create, names, stored} = makeBrowser();
	await create("Ada");
	await copy.sync();
	const [ada] = stored().characters;
	const many = Array.from({length: 205}, (_, i) => ({...ada, id: `many00000${String(i).padStart(3, "0")}`, data: {...ada.data, name: `C${i}`}, updatedAt: new Date(Date.UTC(2020, 0, 1 + i)).toISOString()}));
	site.rows.set(COPY_KEY, {...stored(), mark: "other", characters: many});
	await copy.sync();
	assert.deepEqual([copy.state.offer.characters.length, copy.state.offer.noRoom, copy.state.offer.characters[0].name], [199, 6, "C204"]);
	await copy.take();
	assert.equal((await names()).length, 200);
	assert.equal(copy.state.offer, null);
});

test("the parties, the NPCs and the roll tables come along, without the keys of the table", async () => {
	const old = makeBrowser();
	const {party} = await old.api("POST", "/api/parties", {name: "Harbor", ruleset: "2024"});
	await old.api("POST", `/api/parties/${party.id}/treasury/coins`, {delta: {gp: 30}});
	await old.api("POST", "/api/npcs", {data: npcData});
	await old.api("POST", "/api/roll-tables", tableData);
	await old.copy.sync();
	const text = JSON.stringify(old.stored());
	assert.ok(!text.includes((await old.api("GET", `/api/parties/${party.id}`)).party.inviteCode), "no invite");

	const next = makeBrowser();
	move(old, next);
	await next.copy.sync();
	const {offer} = next.copy.state;
	assert.deepEqual([offer.characters, offer.parties, offer.npcs, offer.rollTables].map(list => list.map(x => x.name)), [[], ["Harbor"], ["Old Ferryman"], ["Weather"]]);
	const result = await next.copy.take();
	assert.deepEqual([result.parties.added, result.npcs.added, result.rollTables.added], [1, 1, 1]);
	const {treasury} = await next.api("GET", `/api/parties/${party.id}/treasury`);
	assert.equal(treasury.coins.gp, 30);
	assert.equal(next.copy.state.offer, null);

	// The same file again has nothing new. A damaged part does not stop the rest, and nothing replaces a newer party.
	const file = json(old.stored());
	next.site.rows.set(COPY_KEY, file);
	await next.copy.sync();
	assert.equal(next.copy.state.offer, null);
	next.site.rows.set(COPY_KEY, {...file, mark: "x", rollTables: "no", npcs: [{id: 1}], parties: [{...file.parties[0], name: "Newer", updatedAt: LATER}, {...file.parties[0], name: "Older", updatedAt: "2000-01-01T00:00:00.000Z"}, null]});
	await next.copy.sync();
	assert.deepEqual([next.copy.state.offer.parties.map(p => [p.name, Boolean(p.here)]), next.copy.state.offer.damaged], [[["Newer", true]], 3]);
	assert.equal((await next.api("GET", `/api/parties/${party.id}`)).party.name, "Harbor");
	await next.copy.drop();
	assert.equal((await next.api("GET", `/api/parties/${party.id}`)).party.name, "Harbor");
	assert.equal(next.stored().parties.length, 1);
});

test("the settings go along with the characters, after the same question", async () => {
	const withSettings = start => {
		const browser = makeBrowser();
		browser.settings = start;
		browser.copy.settings = {read: async () => browser.settings, take: async settings => void Object.assign(browser.settings, settings)};
		return browser;
	};
	const old = withSettings({night: true});
	await old.create("Ada");
	await old.copy.sync();
	const next = withSettings({});
	move(old, next);
	await next.copy.sync();
	assert.deepEqual(next.settings, {}, "nothing before the answer");
	await next.copy.take();
	assert.deepEqual(next.settings, {night: true});
	assert.deepEqual(next.stored().settings, {night: true});
});
