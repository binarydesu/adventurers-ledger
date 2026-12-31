// The files that an older version saved still load, in the server edition and in the editions without a server. The files
// are in test/old-files, one folder for each version, and make.mjs there writes them with the code of that version.
//
// A test fails here? Then the change breaks the files of the users. Keep the old field, or convert it in `migrate` of
// shared/character.js. Do not change the old files. A corrected rule can change a value of a sheet: then put the version,
// the character and the value into `CORRECTED`, with the reason.
import {test, before, after} from "node:test";
import assert from "node:assert/strict";
import {execFile} from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {promisify} from "node:util";
import {fixtureIndex, tempDir} from "../helpers/helpers.mjs";
import {FakeNet, makeApp} from "../helpers/table-pair.mjs";
import {assertKept, sheetValues} from "../old-files/values.mjs";
import {loadConfig} from "../../server/config.js";
import {createServer} from "../../server/index.js";
import {validateCharacter} from "../../shared/character.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {computeSummary} from "../../client/src/lib/summary.js";

const run = promisify(execFile);
const SCRIPT = fileURLToPath(new URL("../../scripts/backup.mjs", import.meta.url));
const DIR = fileURLToPath(new URL("../old-files/", import.meta.url));
const VERSIONS = (await fs.readdir(DIR, {withFileTypes: true})).filter(e => e.isDirectory()).map(e => e.name).sort();
const read = async (version, name) => fs.readFile(path.join(DIR, version, name));
const json = async (version, name) => JSON.parse(await read(version, name));

/** Values of a sheet that changed on purpose: {"0.9.0": {"Old Fig": {carry: {capacity: 1}}}} replaces `carry`. */
const CORRECTED = Object.fromEntries(["0.9.0", "0.10.0", "0.11.0"].map(version => [version, {
	// Coins have weight since the sheet names the load: 50 of them weigh 1 pound.
	"Old Fig": {carry: {capacity: 225, weight: 73.62}},
	"Old Barb": {carry: {capacity: 225, weight: 5.74}},
}]));

const USERS = {gamemaster: "gamemaster has a long passphrase", player: "player has a long passphrase"};
const started = [];
let index;

before(async () => {
	index = await fixtureIndex();
	process.env.FIVETOOLS_DIR = index.dir;
});

after(async () => {
	for (const app of started) await app.stop();
	delete process.env.FIVETOOLS_DIR;
});

/** A server with this storage folder. `as(name, password)` signs in and gives a function for the requests. */
async function serve (storageDir) {
	const cfg = {...loadConfig({}), storageDir, cacheDir: await tempDir("ledger-old-cache-"), staticDir: path.join(storageDir, "no-static"), port: 0, host: "127.0.0.1", logRequests: false};
	const app = await createServer(cfg, {log: () => {}});
	const base = `http://127.0.0.1:${(await app.start()).port}`;
	started.push(app);
	const client = () => {
		let cookie = "";
		return async (method, url, body) => {
			const type = Buffer.isBuffer(body) ? "application/gzip" : "application/json";
			const res = await fetch(base + url, {method, headers: {"X-Requested-With": "ledger", "Content-Type": type, ...(cookie ? {Cookie: cookie} : {})}, body: body === undefined || Buffer.isBuffer(body) ? body : JSON.stringify(body)});
			cookie = res.headers.get("set-cookie")?.split(";")[0] || cookie;
			const answer = await res.json();
			assert.ok(res.ok, `${method} ${url}: ${res.status} ${JSON.stringify(answer)}`);
			return answer;
		};
	};
	const as = async name => {
		const api = client();
		await api("POST", "/api/login", {username: name, password: USERS[name]});
		return api;
	};
	return {app, client, as};
}

/** All documents of a storage folder: {characters: Map(id, doc), ...}. */
async function documents (version) {
	const root = path.join(DIR, version, "server-storage");
	const all = {};
	for (const kind of await fs.readdir(root, {withFileTypes: true})) {
		if (!kind.isDirectory()) continue;
		const files = await fs.readdir(path.join(root, kind.name));
		all[kind.name] = await Promise.all(files.map(async file => JSON.parse(await fs.readFile(path.join(root, kind.name, file), "utf8"))));
	}
	return all;
}

/** The pages of both users: the characters, the party with everything in it, and what belongs to the DM. */
async function checkPages ({as}, docs) {
	const [dm, player] = [await as("gamemaster"), await as("player")];
	const users = new Map([[docs.parties[0].dmId, dm]]);
	for (const {id, ownerId, data, summary} of docs.characters) {
		const api = users.get(ownerId) || player;
		const {character} = await api("GET", `/api/characters/${id}`);
		assertKept(data, character.data, data.name);
		assertKept(summary, character.summary, `the summary of ${data.name}`);
		// The app saves the character again, and nothing gets lost.
		await api("PUT", `/api/characters/${id}`, {data: character.data, summary, version: character.version});
		assertKept(data, (await api("GET", `/api/characters/${id}`)).character.data, data.name);
	}
	const [party] = docs.parties;
	const base = `/api/parties/${party.id}`;
	const get = async part => dm("GET", `${base}${part}`);
	const seen = (await get("")).party;
	assertKept({name: party.name, ruleset: party.ruleset, sourcePolicy: party.sourcePolicy, leveling: party.leveling, variants: party.variants, playersAddItems: party.playersAddItems}, seen, "the party");
	assert.deepEqual(seen.members.map(m => m.characterId), party.members.map(m => m.characterId));
	assertKept(party.notes.map(({id, title, text, visible}) => ({id, title, text, visible})), (await get("/notes")).notes, "notes");
	assertKept(party.clocks, (await get("/clocks")).clocks, "clocks");
	const {version: _version, ...treasury} = party.treasury;
	assertKept(treasury, (await get("/treasury")).treasury, "treasury");
	assertKept(party.loot, (await get("/loot")).drops, "loot");
	assertKept(party.encounters, (await get("/encounters")).encounters, "encounters");
	const shared = (await player("GET", `${base}/sidekicks`)).sidekicks;
	assert.deepEqual(shared.map(s => s.id), party.sidekicks.filter(s => s.sharedWith === "all").map(s => s.npcId), "the player still has the shared sidekick");
	assert.deepEqual(shared.map(s => s.hp), party.sidekicks.map(s => s.hp));
	for (const {id, data} of docs.npcs) assertKept(data, (await dm("GET", `/api/npcs/${id}`)).npc.data, `NPC ${data.name}`);
	assertKept(docs.rollTables.map(({id, data}) => ({id, ...data})), (await dm("GET", "/api/roll-tables")).rollTables, "roll tables");
	assertKept(docs.homebrew.map(({id, name}) => ({id, name})), (await dm("GET", "/api/homebrew")).homebrew, "homebrew");
	return {dm, player, base, party};
}

assert.ok(VERSIONS.includes("0.9.0"), "the first version with files");

for (const version of VERSIONS) {
	test(`${version}: the characters keep all fields, and their sheets have the same values`, async () => {
		for (const {data, variants, summary, values} of await json(version, "characters.json")) {
			const now = validateCharacter(data);
			assertKept(data, now, data.name);
			const result = evaluate(now, index.idx, {sourcePolicy: {...now.sourcePolicy, variants}});
			const found = sheetValues(result, computeSummary(result, now));
			assertKept({...values, ...CORRECTED[version]?.[data.name]}, found, data.name);
			assertKept(summary, values.summary, `the summary of ${data.name}`);
		}
	});

	test(`${version}: the server starts with the old storage folder, and the users sign in`, async () => {
		const storage = await tempDir("ledger-old-st-");
		await fs.cp(path.join(DIR, version, "server-storage"), storage, {recursive: true});
		// The trash keeps a document for 30 days, so the old ones are from today.
		for (const file of await fs.readdir(path.join(storage, "trash"))) {
			const full = path.join(storage, "trash", file);
			await fs.writeFile(full, JSON.stringify({...JSON.parse(await fs.readFile(full, "utf8")), deletedAt: new Date().toISOString()}));
		}
		const docs = await documents(version);
		const {dm, player, base, party} = await checkPages(await serve(storage), docs);
		assertKept({round: party.initiative.round, turn: party.initiative.turn, combatants: party.initiative.combatants, waiting: party.initiative.waiting, removed: party.initiative.removed}, (await dm("GET", `${base}/initiative`)).initiative, "the fight");
		assertKept(party.log.map(({id, label, result}) => ({id, label, result})).sort((a, b) => (a.id < b.id ? -1 : 1)), (await dm("GET", `${base}/log`)).log.sort((a, b) => (a.id < b.id ? -1 : 1)), "the log");
		for (const {id, kind} of docs.trash) await (kind === "party" ? dm : player)("POST", `/api/trash/${id}/restore`);
		const names = [...(await player("GET", "/api/characters")).characters, ...(await dm("GET", "/api/parties")).parties].map(x => x.name);
		for (const {doc} of docs.trash) assert.ok(names.includes(doc.data?.name ?? doc.name), "back from the trash");
	});

	test(`${version}: a new server takes the backup of the old one`, async () => {
		const server = await serve(await tempDir("ledger-old-new-"));
		const admin = server.client();
		await admin("POST", "/api/setup", {username: "operator", password: "operator has a long passphrase"});
		const file = await read(version, "backup.json.gz");
		const {summary, confirm} = await admin("POST", "/api/admin/restore/preview", file);
		assert.deepEqual([summary.users.added.length, summary.conflicts], [2, []]);
		await admin("POST", `/api/admin/restore/apply?confirm=${confirm}`, file);
		await checkPages(server, await documents(version));
	});

	test(`${version}: scripts/backup.mjs copies the old storage folder, and an empty installation starts with the copy`, async () => {
		const out = await tempDir("ledger-old-bk-");
		await run(process.execPath, [SCRIPT, "--storage", path.join(DIR, version, "server-storage"), "--out", out]);
		const [folder] = await fs.readdir(out);
		await checkPages(await serve(path.join(out, folder)), await documents(version));
	});

	test(`${version}: the editions without a server take the file with everything`, async () => {
		const file = await json(version, "all-to-a-file.json");
		const app = makeApp(new FakeNet());
		started.push({stop: async () => app.close()});
		await app.api("POST", "/api/local/restore", file);
		assertKept(file, await app.api("GET", "/api/local/backup"), "the file");
	});
}
