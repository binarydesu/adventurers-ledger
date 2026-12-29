// NPCs in the encounters and in the initiative: what the DM gets, and that no answer and no live event for a player has
// anything that the DM hides.
import {test, before, after} from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import {tempDir} from "../helpers/helpers.mjs";
import {writeFixtures} from "../fixtures/make-fixtures.mjs";
import {loadConfig} from "../../server/config.js";
import {createServer} from "../../server/index.js";
import {LiveHub} from "../../server/live.js";
import {newCharacter} from "../../shared/character.js";
import {newMonsters, npcFields} from "../../shared/initiative.js";

let app;
let base;

class Client {
	constructor () {
		this.cookie = null;
	}

	async req (method, url, body) {
		const headers = {"X-Requested-With": "ledger", ...(body === undefined ? {} : {"Content-Type": "application/json"}), ...(this.cookie ? {Cookie: this.cookie} : {})};
		const res = await fetch(base + url, {method, headers, body: body === undefined ? undefined : JSON.stringify(body)});
		const set = res.headers.get("set-cookie");
		if (set) this.cookie = set.split(";")[0];
		return {status: res.status, data: await res.json().catch(() => null)};
	}
}

const dm = new Client();
const bob = new Client();
const outsider = new Client();
let party;
let bobId;
let events; // what the live events of the party have for the player Bob
const {publish, publishEach} = LiveHub.prototype;
const P = part => `/api/parties/${party.id}${part}`;
const npc = (more = {}) => ({name: "Mira the Mole", note: "She is the murderer", cr: "2", dex: 16, ac: [15], hp: {average: 22}, action: [{name: "Secret stab", entries: ["{@damage 1d6}"]}], ...more});
const make = async more => (await dm.req("POST", "/api/npcs", {data: npc(more)})).data.npc;
const rowOf = async id => (await dm.req("GET", "/api/npcs")).data.npcs.find(x => x.id === id);
const encounter = async body => (await dm.req("POST", P("/encounters"), body)).data.encounters.at(-1);
let n = 0;
const add = (row, count = 1, more = {}) => newMonsters([], row.name, count, {...npcFields(row), ...more}, {group: false, roll: () => 12, newId: () => `combat${String(++n).padStart(8, "0")}`});
const save = async initiative => (await dm.req("PUT", P("/initiative"), {initiative})).data.initiative;
/** Everything that Bob can ask for, and all events since the last call, as one text. */
async function seenByBob () {
	const parts = [];
	for (const url of ["/api/parties", P(""), P("/log"), P("/notes"), P("/clocks"), P("/initiative"), P("/treasury"), "/api/npcs", "/api/characters"]) {
		const answer = await bob.req("GET", url);
		assert.equal(answer.status, 200, url);
		parts.push(JSON.stringify(answer.data));
	}
	parts.push(JSON.stringify(events));
	events = [];
	return parts.join("\n");
}

before(async () => {
	const fx = await writeFixtures(await tempDir("ledger-nf-fx-"));
	process.env.FIVETOOLS_DIR = fx;
	const cfg = {...loadConfig({}), storageDir: await tempDir("ledger-nf-st-"), staticDir: path.join(fx, "no-static"), port: 0, host: "127.0.0.1", logRequests: false};
	cfg.cacheDir = path.join(cfg.storageDir, "cache");
	app = await createServer(cfg, {log: () => {}});
	base = `http://127.0.0.1:${(await app.start()).port}`;
	assert.equal((await dm.req("POST", "/api/setup", {username: "gamemaster", password: "correct horse battery"})).status, 201);
	for (const [client, name] of [[bob, "bob"], [outsider, "dave"]]) {
		const {tempPassword, user} = (await dm.req("POST", "/api/admin/users", {username: name})).data;
		if (client === bob) bobId = user.id;
		await client.req("POST", "/api/login", {username: name, password: tempPassword});
		assert.equal((await client.req("POST", "/api/account/password", {current: tempPassword, next: `${name} has a long passphrase`})).status, 200);
	}
	party = (await dm.req("POST", "/api/parties", {name: "Planners", ruleset: "2024"})).data.party;
	const hero = (await bob.req("POST", "/api/characters", {data: newCharacter({name: "Bob's Hero"})})).data.character;
	assert.equal((await bob.req("POST", "/api/parties/join", {code: party.inviteCode, characterId: hero.id})).status, 200);
	events = [];
	LiveHub.prototype.publish = function (id, name, data) {
		events.push([name, data]);
		return publish.call(this, id, name, data);
	};
	LiveHub.prototype.publishEach = function (id, name, view) {
		events.push([name, view({userId: bobId}) ?? null]);
		return publishEach.call(this, id, name, view);
	};
});

after(async () => {
	Object.assign(LiveHub.prototype, {publish, publishEach});
	await app.stop();
	delete process.env.FIVETOOLS_DIR;
});

test("the DM puts an NPC into an encounter and into the initiative, and the player gets only what a monster shows", async () => {
	assert.ok(bobId);
	const made = await make();
	const row = await rowOf(made.id);
	assert.deepEqual([row.init, row.ac, row.hp, row.cr], [3, 15, 22, "2"]);
	const plan = await encounter({name: "Ambush", monsters: [{npcId: made.id, name: row.name, cr: row.cr, count: 2}, {key: "test goblin|tst", name: "Test Goblin", cr: "1/4", count: 1}]});
	assert.deepEqual(plan.monsters[0], {npcId: made.id, name: "Mira the Mole", cr: "2", count: 2});

	await seenByBob();
	const [first, second] = add(row, 2);
	const [late] = add(row, 1);
	const [gone] = add(row, 1);
	const initiative = await save({started: true, round: 2, combatants: [first, {...second, hidden: true}], waiting: [{...late, name: "Mira of the reserve", arrives: 5}], removed: [{id: gone.id, name: "Mira who left", hidden: false, defeated: false}]});
	assert.deepEqual([initiative.combatants[0], initiative.waiting[0]].map(c => [c.npcId, c.monsterKey, c.hp, c.hpMax, c.ac, c.initBonus]), Array(2).fill([made.id, null, 22, 22, 15, 3]));
	assert.deepEqual((await dm.req("GET", P("/initiative"))).data.initiative, initiative);
	assert.ok(events.some(([name]) => name === "initiative"), "the test sees the live events");
	const seen = await seenByBob();
	assert.ok(seen.includes('"name":"Mira the Mole 1"'));
	for (const secret of [made.id, "npcId", "murderer", "Secret stab", "Mira the Mole 2", "reserve", "who left", "Ambush"]) assert.ok(!seen.includes(secret), secret);
	assert.deepEqual((await bob.req("GET", P("/initiative"))).data.initiative.combatants, [{id: first.id, kind: "npc", name: "Mira the Mole 1", init: 12, conditions: [], token: null, status: "healthy"}]);
	assert.equal((await bob.req("GET", `/api/npcs/${made.id}`)).status, 404);

	// A change of the NPC and its end change no value of the fight.
	await dm.req("PUT", `/api/npcs/${made.id}`, {version: 1, data: npc({name: "Mo", hp: {average: 99}})});
	await dm.req("DELETE", `/api/npcs/${made.id}`);
	const {version, ...after} = (await dm.req("GET", P("/initiative"))).data.initiative;
	assert.deepEqual({...after, version}, initiative);
	assert.ok(!(await seenByBob()).includes(made.id));
	await save({combatants: []});
});

test("the fight takes the initiative of the NPC, with a proficiency or with the value of the DM", async () => {
	const proficient = await make({prof: {initiative: 1}, own: []});
	assert.equal((await rowOf(proficient.id)).init, 5); // Dexterity +3, and +2 at challenge rating 2
	const own = await make({initiative: 9, own: ["initiative"]});
	const row = await rowOf(own.id);
	assert.deepEqual([row.init, add(row, 1)[0].initBonus], [9, 9]);
	for (const {id} of [proficient, own]) await dm.req("DELETE", `/api/npcs/${id}`);
});

test("a combatant takes the id of an NPC only in a valid form, and a player never has one", async () => {
	const {combatants} = await save({combatants: [{kind: "npc", name: "A", npcId: "../x"}, {kind: "npc", name: "B", npcId: {}}, {kind: "pc", name: "C", npcId: "aaaaaaaaaaaaaaaa"}]});
	assert.deepEqual(combatants.map(c => "npcId" in c), [false, false, false]);
	await save({combatants: []});
	for (const npcId of ["../x", 5, {}, ""]) assert.equal((await dm.req("POST", P("/encounters"), {name: "x", monsters: [{npcId, name: "x", count: 1}]})).status, 400, String(npcId));
	const twice = {npcId: "aaaaaaaaaaaaaaaa", name: "x", count: 1};
	assert.equal((await dm.req("POST", P("/encounters"), {name: "x", monsters: [twice, twice]})).status, 400);
});

test("before an NPC goes, the DM gets its encounters in all parties, and they keep its last name and rating", async () => {
	const made = await make();
	const other = (await dm.req("POST", "/api/parties", {name: "Second table", ruleset: "2014"})).data.party;
	const monsters = [{npcId: made.id, name: made.data.name, cr: "2", count: 1}];
	const plan = await encounter({name: "Bridge", monsters});
	await encounter({name: "Without it", monsters: []});
	await dm.req("POST", `/api/parties/${other.id}/encounters`, {name: "Market", monsters: [{...monsters[0], arrives: 2}]});
	assert.deepEqual((await dm.req("GET", `/api/npcs/${made.id}/encounters`)).data, {encounters: [{name: "Bridge", party: "Planners"}, {name: "Market", party: "Second table"}]});
	for (const client of [bob, outsider]) assert.equal((await client.req("GET", `/api/npcs/${made.id}/encounters`)).status, 404);

	await dm.req("PUT", `/api/npcs/${made.id}`, {version: 1, data: npc({name: "Mira the Fallen", cr: "5"})});
	assert.equal((await outsider.req("DELETE", `/api/npcs/${made.id}`)).status, 404);
	await dm.req("DELETE", `/api/npcs/${made.id}`);
	const now = (await dm.req("GET", P("/encounters"))).data.encounters;
	assert.deepEqual(now.find(x => x.id === plan.id), {...plan, version: 2, monsters: [{npcId: made.id, name: "Mira the Fallen", cr: "5", count: 1}]});
	assert.equal(now.find(x => x.name === "Without it").version, 1, "the others stay as they are");
	assert.deepEqual((await dm.req("GET", `/api/parties/${other.id}/encounters`)).data.encounters[0].monsters, [{npcId: made.id, name: "Mira the Fallen", cr: "5", count: 1, arrives: 2}]);
	// The encounter stays usable: the DM can still save it with the deleted NPC.
	assert.equal((await dm.req("PUT", `${P("/encounters")}/${plan.id}`, {...plan, version: 2, note: "Fog"})).status, 200);
	assert.equal((await dm.req("GET", `/api/npcs/${made.id}/encounters`)).status, 404);
});

test("the player gets the real name of an NPC only after the DM shows it, and no longer after the DM takes it back", async () => {
	const made = await make({name: "Mira the Mole", playersName: "Hooded figure"});
	const row = await rowOf(made.id);
	assert.equal(row.playersName, "Hooded figure");
	const secrets = [made.id, "npcId", "playersName", "revealed", "Mira", "Mole", "murderer"];
	await seenByBob();
	const fight = (combatants, more = {}) => save({started: true, combatants, ...more});
	const [first, second, gone] = add(row, 3).map(c => ({...c, token: "bestiary/tokens/T/Mira.webp"}));
	const saved = await fight([first, second], {waiting: [{...add(row)[0], arrives: 4}], removed: [{id: gone.id, name: gone.name, hidden: false, defeated: true}]});
	assert.deepEqual([saved.combatants[0].name, saved.combatants[0].playersName, saved.waiting[0].playersName, "revealed" in saved.combatants[0]], ["Mira the Mole 1", "Hooded figure 1", "Hooded figure", false]);
	// A roll of the DM for this NPC, first secret and then shown, has the texts of the page of the DM (unit test of maskName).
	let seen = await seenByBob();
	assert.ok(seen.includes('"name":"Hooded figure 1"') && seen.includes('"name":"Hooded figure 2"'));
	for (const secret of secrets) assert.ok(!seen.includes(secret), secret);

	// The click: one of the two shows its name and its picture at once.
	events = [];
	await fight([{...first, revealed: true}, second]);
	assert.deepEqual(events.map(([name, data]) => [name, data.combatants.map(c => [c.name, c.token])]), [["initiative", [["Mira the Mole 1", "bestiary/tokens/T/Mira.webp"], ["Hooded figure 2", null]]]]);
	seen = await seenByBob();
	for (const secret of ["playersName", "revealed", "Mira the Mole 2"]) assert.ok(!seen.includes(secret), secret);

	// The DM takes it back.
	await fight([{...first, revealed: false}, second]);
	seen = await seenByBob();
	for (const secret of secrets) assert.ok(!seen.includes(secret), secret);

	// A player who sends a value at that time gets the list with the name for the players, too.
	const {characterId} = (await bob.req("GET", P(""))).data.party.members[0];
	assert.equal((await bob.req("POST", P("/initiative/submit"), {characterId, value: 7})).status, 200);
	assert.ok(events.length > 0);
	seen = await seenByBob();
	for (const secret of secrets) assert.ok(!seen.includes(secret), secret);

	// A new name in the list changes nothing in the fight.
	await dm.req("PUT", `/api/npcs/${made.id}`, {version: 1, data: npc({playersName: "Somebody else"})});
	assert.equal((await dm.req("GET", P("/initiative"))).data.initiative.combatants.find(c => c.id === first.id).playersName, "Hooded figure 1");
	await save({combatants: []});
});

test("the server refuses a wrong name for the players, and drops a click without such a name", async () => {
	const one = {kind: "npc", name: "Mira"};
	for (const playersName of [5, {}, "x".repeat(81)]) assert.equal((await dm.req("PUT", P("/initiative"), {initiative: {combatants: [{...one, playersName}]}})).status, 400);
	const {combatants} = await save({combatants: [{...one, revealed: true}, {...one, playersName: "", revealed: true}, {...one, playersName: "X", revealed: "yes"}]});
	assert.deepEqual(combatants.map(c => [c.playersName, c.revealed]), [[undefined, undefined], [undefined, undefined], ["X", undefined]]);
	await save({combatants: []});
});

test("the picture of an NPC is in its row and in the fight, also for the player, and the server refuses an address", async () => {
	const [{token}] = (await dm.req("GET", `/api/data/monsters?k=${encodeURIComponent("test goblin|tst")}`)).data.results;
	assert.equal(token, "bestiary/tokens/TST/Test Goblin.png");
	const made = await make({token});
	const row = await rowOf(made.id);
	assert.equal(row.token, token);
	await save({combatants: add(row)});
	assert.deepEqual((await bob.req("GET", P("/initiative"))).data.initiative.combatants.map(c => [c.name, c.token]), [["Mira the Mole", token]]);
	assert.equal((await bob.req("GET", `/api/img/${encodeURIComponent(token)}`)).status, 200);
	for (const bad of ["https://evil.example/x.png", "../x.png", 5]) assert.equal((await dm.req("POST", "/api/npcs", {data: npc({token: bad})})).status, 400, String(bad));
	await save({combatants: []});
});
