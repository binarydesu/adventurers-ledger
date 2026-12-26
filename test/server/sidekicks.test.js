// A sidekick that the DM shares: who gets it in an answer and in a live event, what stays hidden, and the hit points.
import {test, before, after, beforeEach} from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import {tempDir} from "../helpers.mjs";
import {writeFixtures} from "../fixtures/make-fixtures.mjs";
import {loadConfig} from "../../server/config.js";
import {createServer} from "../../server/index.js";
import {LiveHub} from "../../server/live.js";
import {Store, newId} from "../../server/store.js";
import {newCharacter} from "../../shared/character.js";

let app;
let base;
let storageDir;

class Client {
	constructor (name) {
		Object.assign(this, {name, cookie: null, id: null, hero: null, events: []});
	}

	async req (method, url, body) {
		const isFile = Buffer.isBuffer(body);
		const headers = {"X-Requested-With": "ledger", ...(body === undefined ? {} : {"Content-Type": isFile ? "application/gzip" : "application/json"}), ...(this.cookie ? {Cookie: this.cookie} : {})};
		const res = await fetch(base + url, {method, headers, body: isFile ? body : body === undefined ? undefined : JSON.stringify(body)});
		const set = res.headers.get("set-cookie");
		if (set) this.cookie = set.split(";")[0];
		return {status: res.status, data: await res.json().catch(() => null)};
	}

	/** The live events since the last call. */
	news (name = "sidekicks") {
		const out = this.events.filter(e => e[0] === name).map(e => e[1]);
		this.events = [];
		return out;
	}
}

const [dm, bob, carol, other] = ["gamemaster", "bob", "carol", "otherdm"].map(name => new Client(name));
const clients = [dm, bob, carol, other];
let party;
let fresh;
const {publish, publishEach} = LiveHub.prototype;
const P = (part = "") => `/api/parties/${party.id}${part}`;
const S = (id, part = "") => P(`/sidekicks/${id}${part}`);
const list = async client => (await client.req("GET", P("/sidekicks"))).data.sidekicks;
const ids = async client => (await list(client)).map(x => x.id);
const SECRETS = ["Mira", "MIRA", "Mole", "murderer", "Tunnel Rat", "tunnel rat", "secretbook", "lamp|key", "otherparty00", "playersName", "sharedWith", "ownerId"];
const NESTED = {type: "entries", name: "Mira in a name", entries: ["Then Mira laughs.", {type: "list", items: ["one", {type: "item", name: "The Mole's trick", entry: "MIRA THE MOLE hides."}, {type: "list", items: ["mira the mole again"]}]}, {type: "table", caption: "Mira's table", colLabels: ["Mole", "What"], rows: [["1", "The tunnel rat eats"], ["2", "Mira"]]}]};
const npc = (more = {}) => ({
	name: "Mira the Mole", playersName: "Hooded figure", note: "She is the murderer", from: {key: "tunnel rat|secretbook", name: "Tunnel Rat"}, token: "bestiary/tokens/T/Mira.webp",
	dex: 16, ac: [{ac: 15, from: ["Mira's coat"]}], hp: {average: 20, formula: "4d8 + 2"}, own: ["hp"], senses: ["smell of the Mole 60 ft."], languages: ["Common", "Mira's own"], resist: [{special: "cold from Mira"}],
	trait: [{name: "Mira's Luck", entries: ["The tunnel rat is lucky. {@hit 5} and {@creature Mira the Mole|openbook}.", NESTED]}],
	action: [{name: "Mole Stab", attack: {kind: "mw", toHit: 5, reach: 5, target: "one enemy of Mira", damage: [{dice: "1d6 + 3", type: "piercing"}], extra: ["and Mira the Mole smiles", NESTED]}}],
	sidekick: {class: {key: "lamp|key", name: "Lamp Bearer"}, levels: [{hp: 4, features: [{name: "Mole Lesson", entries: ["Mira learns."]}]}, {hp: 4}], parties: [{id: party.id}, {id: "otherparty00"}]},
	...more,
});
const make = async more => {
	const res = await dm.req("POST", "/api/npcs", {data: npc(more)});
	assert.equal(res.status, 201, JSON.stringify(res.data));
	return res.data.npc;
};
const save = async (made, more) => {
	const {data: {npc: now}} = await dm.req("GET", `/api/npcs/${made.id}`);
	const res = await dm.req("PUT", `/api/npcs/${made.id}`, {version: now.version, data: {...now.data, ...more}});
	assert.equal(res.status, 200, JSON.stringify(res.data));
	return res.data.npc;
};
const share = async (made, sharedWith) => {
	const res = await dm.req("PUT", S(made.id), {sharedWith});
	assert.equal(res.status, 200);
	return res.data.sidekick;
};
const hit = (client, made, kind, n) => client.req("POST", S(made.id, "/hp"), {kind, n});
const quiet = () => clients.forEach(c => (c.events = []));
const newHero = async client => {
	client.hero = (await client.req("POST", "/api/characters", {data: newCharacter({name: `Hero of ${client.name}`})})).data.character;
	// Not over the route for each test: it takes only a few codes in a quarter of an hour.
	const doc = app.store.parties.get(party.id);
	app.store.characters.get(client.hero.id).partyId = party.id;
	doc.members = [...doc.members, {userId: client.id, characterId: client.hero.id, joinedAt: new Date().toISOString()}];
};
const joinAgain = async client => {
	client.hero = (await client.req("POST", "/api/characters", {data: newCharacter({name: `Hero of ${client.name}`})})).data.character;
	assert.equal((await client.req("POST", "/api/parties/join", {code: party.inviteCode, characterId: client.hero.id})).status, 200);
};
/** Everything that a player can ask for in the party, as one text. */
async function answersFor (client) {
	const parts = [];
	for (const url of ["/api/parties", P(), ...["/log", "/notes", "/clocks", "/initiative", "/treasury", "/sidekicks"].map(P), "/api/npcs", "/api/characters", "/api/trash", `/api/characters/${dm.hero?.id || client.hero.id}`]) {
		const answer = await client.req("GET", url);
		assert.equal(answer.status, 200, url);
		parts.push(JSON.stringify(answer.data));
	}
	return parts.join("\n");
}
const hides = (text, words = SECRETS) => {
	for (const word of words) assert.ok(!text.includes(word), `${word} in ${text.slice(Math.max(0, text.indexOf(word) - 80), text.indexOf(word) + 80)}`);
};

before(async () => {
	const fx = await writeFixtures(await tempDir("ledger-sk-fx-"));
	process.env.FIVETOOLS_DIR = fx;
	storageDir = await tempDir("ledger-sk-st-");
	const cfg = {...loadConfig({}), storageDir, staticDir: path.join(fx, "no-static"), port: 0, host: "127.0.0.1", logRequests: false, backupRateFactor: 100};
	cfg.cacheDir = path.join(cfg.storageDir, "cache");
	app = await createServer(cfg, {log: () => {}});
	base = `http://127.0.0.1:${(await app.start()).port}`;
	dm.id = (await dm.req("POST", "/api/setup", {username: dm.name, password: "correct horse battery"})).data.user.id;
	for (const client of [bob, carol, other]) {
		const {tempPassword, user} = (await dm.req("POST", "/api/admin/users", {username: client.name})).data;
		client.id = user.id;
		await client.req("POST", "/api/login", {username: client.name, password: tempPassword});
		assert.equal((await client.req("POST", "/api/account/password", {current: tempPassword, next: `${client.name} has a long passphrase`})).status, 200);
	}
	const see = (id, name, view) => {
		for (const c of clients) {
			const data = view({userId: c.id, partyId: id});
			if (data !== undefined) c.events.push([name, structuredClone(data)]);
		}
	};
	LiveHub.prototype.publish = function (id, name, data) {
		see(id, name, () => data);
		return publish.call(this, id, name, data);
	};
	LiveHub.prototype.publishEach = function (id, name, view) {
		see(id, name, view);
		return publishEach.call(this, id, name, view);
	};
});

beforeEach(async () => {
	for (const {id} of (await dm.req("GET", "/api/npcs")).data.npcs) await dm.req("DELETE", `/api/npcs/${id}`);
	// A user can have only so many parties and characters.
	for (const docs of [app.store.parties, app.store.characters]) for (const {id} of docs.all()) await docs.delete(id);
	// The first test makes the party over the route, and the next ones begin with a copy: a user can make only a few per hour.
	fresh ??= app.store.parties.get((await dm.req("POST", "/api/parties", {name: "Lamps", ruleset: "2024"})).data.party.id);
	party = await app.store.parties.put({...structuredClone(fresh), id: newId()});
	dm.hero = null;
	for (const client of [bob, carol]) await newHero(client);
	quiet();
});

after(async () => {
	Object.assign(LiveHub.prototype, {publish, publishEach});
	await app.stop();
	delete process.env.FIVETOOLS_DIR;
});

test("before the DM shares a sidekick, no player hears of it", async () => {
	const made = await make();
	const [mine] = await list(dm);
	assert.deepEqual([mine.id, mine.name, mine.playersName, mine.sharedWith, mine.hp, mine.hpMax, mine.sidekick], [made.id, "Mira the Mole", "Hooded figure", null, 20, 20, {name: "Lamp Bearer", level: 2}]);
	await hit(dm, made, "damage", 5);
	await save(made, {note: "She is still the murderer"});
	assert.equal((await list(dm))[0].hp, 15);
	assert.equal(dm.news().length, 2, "the pages of the DM hear of the new one and of the hit points, not of the note");
	for (const client of [bob, carol]) {
		assert.deepEqual(client.events, []);
		hides(await answersFor(client), [...SECRETS, made.id, "Hooded", "Lamp Bearer"]);
	}
});

test("a hidden sidekick gives the same answer as one that does not exist", async () => {
	const made = await make();
	const plain = await make({sidekick: null, name: "Plain"});
	await share(made, carol.id);
	const elsewhere = await make({name: "Far away", sidekick: {...npc().sidekick, parties: []}});
	const requests = [["GET", id => S(id)], ["PUT", id => S(id), {sharedWith: "all"}], ["DELETE", id => S(id)], ["POST", id => S(id, "/hp"), {kind: "damage", n: 1}], ["POST", id => S(id, "/hp"), {kind: "x"}], ["POST", id => S(id, "/hp"), {}], ["GET", id => S(id, "/hp")], ["GET", id => `/api/npcs/${id}`]];
	for (const [method, url, body] of requests) {
		const missing = await bob.req(method, url("doesnotexist0"), body);
		assert.ok(missing.status >= 400 && missing.status < 500);
		for (const {id} of [made, plain, elsewhere]) assert.deepEqual(await bob.req(method, url(id), body), missing, `${method} ${url(id)}`);
	}
	assert.equal((await other.req("POST", S(made.id, "/hp"), {kind: "damage", n: 1})).status, 404);
	assert.equal((await other.req("GET", P("/sidekicks"))).status, 404);
	assert.equal((await dm.req("POST", S(plain.id, "/hp"), {kind: "damage", n: 1})).status, 404, "an NPC is no sidekick");
	assert.equal((await list(dm)).find(x => x.id === made.id).hp, 20);
});

test("a player with access gets the card and the stat block, without anything that the DM hides", async () => {
	const made = await make();
	quiet();
	await share(made, "all");
	await save(made, {ac: [{ac: 16, from: ["the coat of MIRA"]}]});
	await hit(carol, made, "damage", 3);
	const events = bob.news();
	assert.deepEqual(events.map(e => [e.op, e.sidekick.ac, e.sidekick.hp]), [["upsert", 15, 20], ["upsert", 16, 20], ["upsert", 16, 17]]);
	const [card] = await list(bob);
	assert.deepEqual(card, events.at(-1).sidekick);
	assert.deepEqual(Object.keys(card).sort(), ["ac", "hp", "hpMax", "id", "init", "name", "sidekick", "stat", "token", "version"]);
	assert.deepEqual([card.name, card.token, card.hp, card.hpMax, card.init, card.sidekick], ["Hooded figure", null, 17, 20, 3, {name: "Lamp Bearer", level: 2}]);
	assert.deepEqual(Object.keys(card.stat).sort(), ["abil", "ac", "acText", "actions", "bonus", "conditionImmune", "cr", "crNum", "hp", "hpFormula", "hpSpecial", "immune", "initiative", "k", "languages", "legendary", "name", "passive", "reactions", "resist", "saves", "senses", "sidekick", "size", "skills", "source", "speed", "speedText", "traits", "type", "vulnerable"]);
	assert.deepEqual([card.stat.k, card.stat.source, card.stat.name], [null, "", "Hooded figure"]);
	const text = JSON.stringify([events, card]);
	hides(text);
	assert.ok(!/mira|\bmole\b|tunnel rat/i.test(text), "not in lower case either");
	const [luck, lesson] = card.stat.traits;
	assert.equal(luck.name, "Hooded figure's Luck");
	assert.equal(luck.entries[0], "The Hooded figure is lucky. {@hit 5} and {@creature Hooded figure|openbook}.");
	assert.deepEqual(luck.entries[1].entries[1].items[1], {type: "item", name: "The Hooded figure's trick", entry: "Hooded figure hides."});
	assert.deepEqual(luck.entries[1].entries[2], {type: "table", caption: "Hooded figure's table", colLabels: ["Hooded figure", "What"], rows: [["1", "The Hooded figure eats"], ["2", "Hooded figure"]]});
	assert.equal(lesson.name, "Hooded figure Lesson");
	assert.equal(card.stat.actions[0].name, "Hooded figure Stab");
	assert.ok(JSON.stringify(card.stat.actions[0].entries).includes("one enemy of Hooded figure"));
	for (const client of [bob, carol]) hides(await answersFor(client));
});

test("a sidekick without a name for the players has its real one, and the note stays private", async () => {
	const made = await make({playersName: "", from: null});
	await share(made, "all");
	const [card] = await list(bob);
	assert.deepEqual([card.name, card.token, card.stat.actions[0].name], ["Mira the Mole", "bestiary/tokens/T/Mira.webp", "Mole Stab"]);
	hides(JSON.stringify([bob.news(), card]), ["murderer", "lamp|key", "otherparty00", "sharedWith"]);
	quiet();
	await save(made, {playersName: "Hooded figure", from: npc().from});
	hides(JSON.stringify(bob.news()));
	hides(await answersFor(bob));
});

test("the picture stays away when its address tells the real name or the name of the monster", async () => {
	const token = file => `bestiary/tokens/T/${file}.webp`;
	for (const [file, more, shown] of [["Mira", {}, false], ["Tunnel%20Rat", {}, false], ["Tunnel Rat", {}, false], ["Noble", {}, true], ["Tunnel Rat", {playersName: ""}, true], ["Hooded Figure", {}, true]]) {
		const made = await make({token: token(file), ...more});
		await share(made, "all");
		assert.equal((await list(bob)).find(x => x.id === made.id).token, shown ? token(file) : null, file);
	}
});

test("a sidekick for one player is not there for the others, also not as an id", async () => {
	const made = await make();
	quiet();
	assert.equal((await share(made, bob.id)).sharedWith, bob.id);
	await hit(bob, made, "damage", 4);
	await save(made, {dex: 18});
	assert.deepEqual([await ids(bob), await ids(carol), await ids(other).catch(() => null)], [[made.id], [], null]);
	assert.equal(bob.news().length, 3);
	assert.deepEqual(carol.events, []);
	hides(await answersFor(carol), [...SECRETS, made.id, "Hooded", "Lamp Bearer"]);
	// The DM gives it to somebody else: one page drops the card, the other one gets it.
	await share(made, carol.id);
	assert.deepEqual(bob.news(), [{op: "delete", id: made.id}]);
	assert.deepEqual(carol.news().map(e => [e.op, e.sidekick.hp]), [["upsert", 16]]);
	assert.equal((await hit(bob, made, "heal", 1)).status, 404);
	await share(made, null);
	assert.deepEqual([bob.events, carol.news()], [[], [{op: "delete", id: made.id}]], "who had no access hears nothing");
});

test("only the DM shares, and only with nobody, all players or a player of the party", async () => {
	const made = await make();
	for (const sharedWith of [undefined, "", "everybody", 1, {}, ["all"], other.id, dm.id, "__proto__"]) assert.equal((await dm.req("PUT", S(made.id), {sharedWith})).status, 400, JSON.stringify(sharedWith));
	await share(made, "all");
	assert.equal((await bob.req("PUT", S(made.id), {sharedWith: bob.id})).status, 403);
	assert.equal((await list(dm))[0].sharedWith, "all");
});

test("the hit points stay from 0 to the maximum, and two changes at the same time both count", async () => {
	const made = await make();
	await share(made, "all");
	const hp = async (client, kind, n) => (await hit(client, made, kind, n)).data.sidekick?.hp;
	await Promise.all([...Array.from({length: 6}, () => hit(bob, made, "damage", 1)), ...Array.from({length: 6}, () => hit(carol, made, "damage", 2)), hit(dm, made, "heal", 0)]);
	assert.deepEqual([(await list(dm))[0].hp, (await list(bob))[0].hp], [2, 2]);
	assert.deepEqual([await hp(bob, "damage", 9999), await hp(bob, "heal", 7), await hp(carol, "set", 12), await hp(bob, "set", 500), await hp(bob, "set", 0), await hp(bob, "heal", 9999)], [0, 7, 12, 20, 0, 20]);
	const version = (await dm.req("GET", `/api/npcs/${made.id}`)).data.npc.version;
	assert.equal(version, 1, "the form of the DM gets no conflict");
	quiet();
	for (const body of [{}, {kind: "set"}, {kind: "damage", n: -5}, {kind: "damage", n: 1.5}, {kind: "damage", n: "5"}, {kind: "set", n: 10000}, {kind: "toString", n: 1}, {kind: "temp", n: 5}, {n: 5}, {kind: "set", n: null}]) assert.equal((await bob.req("POST", S(made.id, "/hp"), body)).status, 400, JSON.stringify(body));
	assert.equal((await bob.req("POST", S(made.id, "/hp"), {kind: "damage", n: 1, sharedWith: null, name: "Evil", npcId: "x"})).data.sidekick.name, "Hooded figure");
	assert.deepEqual([(await list(dm))[0].hp, (await list(dm))[0].name], [19, "Mira the Mole"]);
	assert.equal(bob.news().length, 1, "a refused change sends nothing");
});

test("a new maximum keeps a full sidekick full and the damage of another one", async () => {
	const [full, hurt] = [await make(), await make({name: "Second"})];
	await hit(dm, hurt, "damage", 5);
	const of = async made => {
		const x = (await list(dm)).find(c => c.id === made.id);
		return [x.hp, x.hpMax];
	};
	for (const made of [full, hurt]) await save(made, {hp: {average: 30, formula: "4d8 + 2"}, own: ["hp"]});
	assert.deepEqual([await of(full), await of(hurt)], [[30, 30], [15, 30]]);
	await save(hurt, {hp: {average: 10, formula: "4d8 + 2"}, own: ["hp"]});
	assert.deepEqual(await of(hurt), [10, 10]);
	await save(hurt, {hp: {special: "as many as the lamps"}, own: ["hp"]});
	assert.deepEqual(await of(hurt), [null, null]);
	assert.equal((await hit(dm, hurt, "damage", 1)).status, 400);
});

test("the access ends at once: in each way that ends it, the page of the player drops the card and the server refuses", async () => {
	const level = {hp: null};
	for (const [what, end] of [
		["nobody", made => share(made, null)],
		["out of the party", made => save(made, {sidekick: {...npc().sidekick, parties: [{id: "otherparty00"}]}})],
		["no sidekick any more", made => save(made, {sidekick: null})],
		["deleted", made => dm.req("DELETE", `/api/npcs/${made.id}`)],
	]) for (const who of ["all", bob.id]) {
		const made = await make({sidekick: {...npc().sidekick, levels: [level]}});
		await share(made, who);
		await hit(bob, made, "damage", 5);
		quiet();
		await end(made);
		assert.deepEqual(bob.news(), [{op: "delete", id: made.id}], what);
		assert.deepEqual(carol.news(), who === "all" ? [{op: "delete", id: made.id}] : [], what);
		assert.deepEqual(await ids(bob), [], what);
		assert.equal((await hit(bob, made, "damage", 1)).status, 404, what);
		if (!["no sidekick any more", "out of the party"].includes(what)) continue;
		// Back in the party, the sidekick is a new one there: nobody has it, and it is not hurt.
		quiet();
		await save(made, {sidekick: npc().sidekick});
		assert.deepEqual([await ids(bob), bob.events, (await list(dm)).find(x => x.id === made.id).hp], [[], [], 20], what);
	}
});

test("a player who leaves, or whose character goes, has no access any more, and also not after a new start", async () => {
	for (const [what, leave] of [
		["leaves", () => bob.req("POST", P("/leave"), {characterId: bob.hero.id})],
		["is removed", () => dm.req("POST", P("/leave"), {characterId: bob.hero.id})],
		["deletes the character", () => bob.req("DELETE", `/api/characters/${bob.hero.id}`)],
	]) {
		const made = await make();
		await share(made, bob.id);
		quiet();
		assert.equal((await leave()).status, 200, what);
		quiet();
		assert.equal((await bob.req("GET", P("/sidekicks"))).status, 404, what);
		assert.equal((await hit(bob, made, "damage", 1)).status, 404, what);
		await hit(dm, made, "damage", 1);
		assert.deepEqual([bob.news(), carol.news()], [[], []], what);
		assert.equal((await list(dm))[0].sharedWith, null, what);
		await joinAgain(bob);
		assert.deepEqual(await ids(bob), [], what);
		await dm.req("DELETE", `/api/npcs/${made.id}`);
	}
});

test("a player with two characters keeps the access until the last one leaves", async () => {
	const made = await make();
	const first = bob.hero;
	await newHero(bob);
	await share(made, bob.id);
	await bob.req("POST", P("/leave"), {characterId: first.id});
	assert.deepEqual(await ids(bob), [made.id]);
	await bob.req("POST", P("/leave"), {characterId: bob.hero.id});
	assert.equal((await list(dm))[0].sharedWith, null);
});

test("a DM with a character in the party stays the DM", async () => {
	const made = await make();
	await newHero(dm);
	await share(made, "all");
	const [mine] = await list(dm);
	assert.deepEqual([mine.name, mine.sharedWith, "stat" in mine], ["Mira the Mole", "all", false]);
	quiet();
	await hit(bob, made, "damage", 1);
	assert.deepEqual([dm.news()[0].sidekick.name, carol.news()[0].sidekick.name], ["Mira the Mole", "Hooded figure"]);
	assert.equal((await dm.req("PUT", S(made.id), {sharedWith: dm.id})).status, 400);
});

test("when the party has another DM, the sidekick of the old one is gone for everybody", async () => {
	const made = await make();
	await share(made, "all");
	const doc = app.store.parties.get(party.id);
	for (const dmId of [other.id, null, undefined]) {
		doc.dmId = dmId;
		assert.deepEqual(await ids(bob), []);
		assert.equal((await hit(bob, made, "damage", 1)).status, 404);
	}
	doc.dmId = dm.id;
	assert.deepEqual(await ids(bob), [made.id]);
});

test("the same sidekick has its own hit points and its own share in each party", async () => {
	const second = (await dm.req("POST", "/api/parties", {name: "Second", ruleset: "2024"})).data.party;
	const made = await make({sidekick: {...npc().sidekick, parties: [{id: party.id}, {id: second.id}]}});
	await share(made, "all");
	await hit(bob, made, "damage", 5);
	const [there] = (await dm.req("GET", `/api/parties/${second.id}/sidekicks`)).data.sidekicks;
	assert.deepEqual([there.hp, there.sharedWith], [20, null]);
	assert.equal((await dm.req("POST", `/api/parties/${second.id}/sidekicks/${made.id}/hp`, {kind: "damage", n: 9})).data.sidekick.hp, 11);
	assert.equal((await list(bob))[0].hp, 15);
	await save(made, {sidekick: {...npc().sidekick, parties: [{id: party.id}]}});
	assert.deepEqual([(await dm.req("GET", `/api/parties/${second.id}/sidekicks`)).data.sidekicks, (await list(bob))[0].hp], [[], 15]);
});

test("the share and the hit points are on the disk, in the backup and in the trash, and a share with one player ends with the party", async () => {
	const [one, all] = [await make(), await make({name: "Second"})];
	await share(one, bob.id);
	await share(all, "all");
	await hit(bob, one, "damage", 5);
	const again = new Store(storageDir);
	await again.init();
	assert.deepEqual(again.parties.get(party.id).sidekicks, [{npcId: all.id, sharedWith: "all", hp: null, version: 1}, {npcId: one.id, sharedWith: bob.id, hp: 15, version: 2}]);

	const file = Buffer.from(await (await fetch(`${base}/api/admin/backup`, {headers: {Cookie: dm.cookie}})).arrayBuffer());
	await share(one, null);
	await hit(dm, one, "heal", 2);
	const seen = await dm.req("POST", "/api/admin/restore/preview", file);
	assert.equal(seen.status, 200, JSON.stringify(seen.data));
	const {confirm} = seen.data;
	quiet();
	assert.equal((await dm.req("POST", `/api/admin/restore/apply?confirm=${confirm}`, file)).status, 200);
	assert.deepEqual((await list(dm)).map(x => [x.id === one.id, x.sharedWith, x.hp]), [[true, bob.id, 15], [false, "all", 20]]);
	assert.ok(bob.news("party").length, "the open pages load again");

	assert.equal((await dm.req("DELETE", P())).status, 200);
	const {parties} = (await dm.req("GET", "/api/trash")).data;
	const back = (await dm.req("POST", `/api/trash/${parties[0].id}/restore`)).data.party;
	assert.equal(back.id, party.id);
	assert.deepEqual((await list(dm)).map(x => [x.sharedWith, x.hp]), [[null, 15], ["all", 20]]);
	assert.equal((await bob.req("GET", P("/sidekicks"))).status, 404);
});

test("a backup with a wrong list of sidekicks is refused", async () => {
	const {partyContent} = await import("../../server/backup-party.js");
	const good = {npcId: "aaaaaaaaaaaa", sharedWith: "all", hp: 3, version: 1};
	assert.deepEqual(partyContent({sidekicks: [good]}, "x").sidekicks, [good]);
	assert.equal("sidekicks" in partyContent({}, "x"), false);
	for (const bad of [{}, "x", [null], [good, good], [{...good, npcId: "../x"}], [{...good, sharedWith: "nobody"}], [{...good, sharedWith: {}}], [{...good, hp: -1}], [{...good, hp: "x"}], [{...good, version: null, hp: {}}]]) assert.throws(() => partyContent({sidekicks: bad}, "x"), {status: 400}, JSON.stringify(bad));
});
