// The static edition: the API that runs in the browser, and the reader for the data files.
import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {MAX_CHARACTERS} from "../../server/character-limit.js";
import {MemoryDb} from "../../client/src/backend/static/db.js";
import {FakeNet, makeApp} from "../helpers/table-pair.mjs";
import {BIG, FetchLoader, monsterSources} from "../../client/src/backend/static/fetch-loader.js";
import {ApiError} from "../../client/src/lib/api-error.js";
import {SaveQueue} from "../../client/src/lib/save-queue.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {PARTY_CONTENT} from "../../server/backup-party.js";
import {newCharacter} from "../../shared/character.js";
import {diffFields} from "../../shared/character-fields.js";
import {writeFixtures} from "../fixtures/make-fixtures.mjs";

function setup () {
	const db = new MemoryDb();
	const compendium = async () => ({monsterList: {json: JSON.stringify({monsters: [["Wolf", "TST"]]})}, monsterIndex: [], monsterStats: new Map([["wolf|tst", {name: "Wolf"}]])});
	const {api} = makeApp(new FakeNet(), {db, compendium});
	const count = () => [...db.rows.values()].filter(r => r.key.startsWith("characters/") && r.doc).length;
	return {api, db, count, create: async name => (await api("POST", "/api/characters", {data: newCharacter({name})})).character};
}
const fails = (promise, status) => assert.rejects(promise, e => e instanceof ApiError && e.status === status);

test("create, read, list, clone and delete a character", async () => {
	const {api, create} = setup();
	const {id} = await create("Ada");
	const {character} = await api("GET", `/api/characters/${id}`);
	assert.equal(character.data.name, "Ada");
	assert.equal(character.access, "owner");
	const copy = await api("POST", `/api/characters/${id}/clone`);
	assert.equal(copy.character.name, "Ada (copy)");
	assert.equal((await api("GET", "/api/characters")).characters.length, 2);
	await api("DELETE", `/api/characters/${id}`);
	await fails(api("GET", `/api/characters/${id}`), 404);
	await fails(api("DELETE", `/api/characters/${id}`), 404);
});

test("a file with a newer party brings each part that a backup has", async () => {
	const {api} = setup();
	const {party} = await api("POST", "/api/parties", {name: "Old", ruleset: "2024"});
	const at = "2026-11-25T10:00:00.000Z";
	const parts = {
		notes: [{id: "note00000001", date: "2026-11-25", title: "One", text: "Text", visible: false, createdAt: at, updatedAt: at}],
		clocks: [{id: "clock0000001", name: "Ritual", steps: 6, value: 4, visible: false, version: 5, createdAt: at}],
		treasury: {coins: {cp: 0, sp: 0, ep: 0, gp: 12, pp: 0}, items: [], history: []},
		loot: [{id: "loot00000001", version: 1, name: "Cave", coins: {cp: 0, sp: 0, ep: 0, gp: 7, pp: 0}, entries: []}],
		encounters: [{id: "enco00000001", version: 1, name: "Bridge", monsters: [], note: "", absent: [], guests: [], lootId: null}],
		sidekicks: [{npcId: "npc000000001", sharedWith: null, hp: 4, version: 1}],
		playersAddItems: false,
		leveling: {mode: "milestone", averageHp: true, multiclass: false, steps: null},
		variants: {honor: "on"},
	};
	assert.deepEqual(Object.keys(parts).sort(), [...PARTY_CONTENT].sort(), "this test has a value for each part");
	const file = await api("GET", "/api/local/backup");
	const updatedAt = new Date(Date.now() + 1000).toISOString();
	const {parties} = await api("POST", "/api/local/restore", {...file, parties: [{...file.parties[0], ...parts, updatedAt}]});
	assert.deepEqual(parties, {added: 0, updated: 1, kept: 0});
	const [saved] = (await api("GET", "/api/local/backup")).parties;
	assert.equal(saved.id, party.id);
	for (const key of PARTY_CONTENT) {
		const {version, ...rest} = key === "treasury" ? saved.treasury : {};
		assert.deepEqual(key === "treasury" ? rest : saved[key], parts[key], key);
	}
});

test("the save queue of the app works with it, and two tabs do not lose changes", async () => {
	const {api, create} = setup();
	const {id, data} = await create("Ada");
	const tab = () => {
		const queue = new SaveQueue(body => api("PATCH", `/api/characters/${id}`, body), {setTimer: () => 0, clearTimer: () => {}});
		queue.loaded(1, 0);
		return queue;
	};
	const [a, b] = [tab(), tab()];
	a.add(diffFields(data, {...data, name: "Bea"}));
	b.add(diffFields(data, {...data, details: {...data.details, notes: "Hello"}}));
	let answer;
	b.listener.onAnswer = res => (answer = res);
	await a.flush();
	await b.flush();
	const {character} = await api("GET", `/api/characters/${id}`);
	assert.equal(character.name, "Bea");
	assert.equal(character.data.details.notes, "Hello");
	assert.equal(character.version, 3);
	assert.equal(answer.data.name, "Bea", "the second tab did not know the first change, so it gets the document");
});

test("bad input is refused, and the stored character stays", async () => {
	const {api, create} = setup();
	const {id, data} = await create("Ada");
	await fails(api("POST", "/api/characters", {data: {name: 5}}), 400);
	await fails(api("PATCH", `/api/characters/${id}`, {changes: "x"}), 400);
	await fails(api("PATCH", "/api/characters/unknown00", {changes: []}), 404);
	assert.deepEqual((await api("GET", `/api/characters/${id}`)).character.data, data);
	await fails(api("GET", "/api/admin/users"), 404);
});

test("a storage error has a status that makes the save queue try again", async () => {
	const {api, db, create} = setup();
	const {id, data} = await create("Ada");
	db.commit = async () => {
		throw new Error("QuotaExceededError");
	};
	await fails(api("PATCH", `/api/characters/${id}`, {version: 1, sender: "abcdefgh", changes: diffFields(data, {...data, name: "Bea"}).map(c => ({...c, age: 0}))}), 507);
});

test("a backup adds what is missing, takes newer characters and keeps the others", async () => {
	const {api, create} = setup();
	const {id} = await create("Ada");
	const file = await api("GET", "/api/local/backup");
	assert.deepEqual(await api("POST", "/api/local/restore", file), {added: 0, updated: 0, kept: 1});

	const newer = structuredClone(file);
	newer.characters[0].data.name = "Newer";
	newer.characters[0].updatedAt = new Date(Date.now() + 1000).toISOString();
	assert.deepEqual(await api("POST", "/api/local/restore", newer), {added: 0, updated: 1, kept: 0});
	assert.deepEqual(await api("POST", "/api/local/restore", file), {added: 0, updated: 0, kept: 1}, "an old file does not replace a newer character");
	const {character} = await api("GET", `/api/characters/${id}`);
	assert.equal(character.name, "Newer");
	assert.equal(character.version, 2);

	await api("DELETE", `/api/characters/${id}`);
	assert.deepEqual(await api("POST", "/api/local/restore", file), {added: 1, updated: 0, kept: 0});
});

test("a damaged backup changes nothing", async () => {
	const {api, create, count} = setup();
	await create("Ada");
	const file = await api("GET", "/api/local/backup");
	const extra = {...file.characters[0], id: "another00"};
	for (const bad of [{}, {...file, characters: 5}, {...file, characters: [extra, {...extra, id: "../x"}]}, {...file, characters: [extra, {...extra, id: "third0000", data: {name: 5}}]}, {...file, characters: [{...extra, updatedAt: "never"}]}]) await fails(api("POST", "/api/local/restore", bad), 400);
	assert.equal(count(), 1);
	const many = Array.from({length: MAX_CHARACTERS}, (_, i) => ({...extra, id: `many${String(i).padStart(4, "0")}`}));
	await fails(api("POST", "/api/local/restore", {...file, characters: many}), 400);
	assert.equal(count(), 1);
});

test("monsters answer in the form of the server", async () => {
	const {api} = setup();
	assert.deepEqual(await api("GET", "/api/data/monsters?list=1"), {monsters: [["Wolf", "TST"]]});
	assert.equal((await api("GET", "/api/data/monster?k=Wolf%7CTST")).monster.name, "Wolf");
	await fails(api("GET", "/api/data/monster?k=none"), 404);
});

test("the data build gives the same rules data through the reader of the browser", async t => {
	const root = await fs.mkdtemp(path.join(os.tmpdir(), "ledger-static-"));
	t.after(() => fs.rm(root, {recursive: true, force: true}));
	const dir = await writeFixtures(path.join(root, "5etools"));
	const seen = [];
	const fetchFile = async url => {
		const rel = decodeURIComponent(new URL(url).pathname.replace("/sub/data/", ""));
		seen.push(rel);
		const text = await fs.readFile(path.join(dir, "data", rel), "utf8").catch(() => null);
		return {ok: text != null, status: text == null ? 404 : 200, text: async () => text};
	};
	const {DataLoader} = await import("../../server/data/loader.js");
	const viaServer = await buildCompendium(new DataLoader({dir}), []);
	const full = await buildCompendium(new FetchLoader("https://site.example/sub/data/", {fetchFile}), []);
	// DataLoader gives the files in the order in which they arrive, so the order of a list says nothing.
	const sorted = list => list.map(x => JSON.stringify(x)).sort();
	const plain = ({bundle: {meta, ...rest}}) => Object.fromEntries(Object.entries(JSON.parse(JSON.stringify(rest))).map(([k, v]) => [k, Array.isArray(v) ? sorted(v) : v]));
	assert.deepEqual(plain(full), plain(viaServer));
	assert.deepEqual(sorted(full.monsterStats), sorted(viaServer.monsterStats));

	seen.length = 0;
	const loader = new FetchLoader("https://site.example/sub/data/", {fetchFile, skip: BIG});
	const small = await buildCompendium(loader, [], () => {}, {monsterSources: await monsterSources(loader)});
	assert.deepEqual(seen.filter(f => f.startsWith("bestiary")), ["bestiary/index.json"]);
	assert.deepEqual(small.warnings, viaServer.warnings);
	assert.deepEqual(plain(small).class, plain(viaServer).class);
});

test("a book that has only monsters is in the source list, also before the monsters load", async t => {
	const root = await fs.mkdtemp(path.join(os.tmpdir(), "ledger-static-"));
	t.after(() => fs.rm(root, {recursive: true, force: true}));
	const data = path.join(await writeFixtures(path.join(root, "5etools")), "data");
	const edit = async (rel, fn) => fs.writeFile(path.join(data, rel), JSON.stringify(fn(JSON.parse(await fs.readFile(path.join(data, rel), "utf8")))));
	await edit("books.json", b => ({book: [...b.book, {id: "TMM", name: "Test Monster Book", group: "core", published: "2025-02-01"}]}));
	await edit("bestiary/index.json", i => ({...i, TMM: "bestiary-tmm.json"}));
	await fs.writeFile(path.join(data, "bestiary/bestiary-tmm.json"), JSON.stringify({monster: [{name: "Book Goblin", source: "TMM", size: ["S"], type: "humanoid", ac: [12], hp: {average: 7}, cr: "1/4"}]}));
	const fetchFile = async url => {
		const text = await fs.readFile(path.join(data, new URL(url).pathname.replace("/data/", "")), "utf8").catch(() => null);
		return {ok: text != null, status: text == null ? 404 : 200, text: async () => text};
	};
	const listOf = async skip => {
		const loader = new FetchLoader("https://site.example/data/", {fetchFile, skip});
		const {sources} = (await buildCompendium(loader, [], () => {}, {monsterSources: await monsterSources(loader)})).bundle;
		return sources.map(({id, name, group, edition}) => ({id, name, group, edition}));
	};
	const list = await listOf(BIG);
	assert.deepEqual(list.find(s => s.id === "TMM"), {id: "TMM", name: "Test Monster Book", group: "core", edition: "2024"});
	assert.deepEqual(list, await listOf([]), "the same books as with the monsters");
});

test("a missing file fails with its name, and only an optional one is null", async () => {
	const loader = new FetchLoader("https://site.example/data/", {fetchFile: async () => ({ok: false, status: 404})});
	await assert.rejects(loader.loadJson("races.json"), /races\.json: HTTP 404/);
	assert.equal(await loader.loadJson("races.json", {optional: true}), null);
	for (const fetchFile of [async () => ({ok: false, status: 503}), async () => {
		throw new Error("no connection");
	}]) await assert.rejects(new FetchLoader("https://site.example/data/", {fetchFile}).loadJson("class/class-a.json", {optional: true}), /class-a\.json: (HTTP 503|no connection)/);
	const evil = new FetchLoader("https://site.example/data/", {fetchFile: async () => ({ok: true, text: async () => "{\"__proto__\": {\"x\": 1}, \"a\": 2}"})});
	const parsed = await evil.loadJson("a.json");
	assert.deepEqual(Object.keys(parsed), ["a"]);
	assert.equal(parsed.x, undefined);
});
