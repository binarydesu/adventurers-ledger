// Integration tests for the character journal, the party notes and the clocks: who can read and who can write.
import {test, before, after} from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import {tempDir} from "../helpers/helpers.mjs";
import {writeFixtures} from "../fixtures/make-fixtures.mjs";
import {loadConfig} from "../../server/config.js";
import {createServer} from "../../server/index.js";
import {newCharacter, LIMITS} from "../../shared/character.js";

let app;
let base;

class Client {
	constructor () {
		this.cookie = null;
	}

	async req (method, url, {body} = {}) {
		const h = {"X-Requested-With": "ledger"};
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

	/** Opens the live stream of a party and collects the events. */
	async stream (partyId) {
		const res = await fetch(`${base}/api/parties/${partyId}/events`, {headers: {Cookie: this.cookie}});
		assert.equal(res.status, 200);
		const reader = res.body.getReader();
		const events = [];
		let buf = "";
		const decoder = new TextDecoder();
		const pump = (async () => {
			for (;;) {
				const {done, value} = await reader.read().catch(() => ({done: true}));
				if (done) return;
				buf += decoder.decode(value, {stream: true});
				let i;
				while ((i = buf.indexOf("\n\n")) >= 0) {
					const block = buf.slice(0, i);
					buf = buf.slice(i + 2);
					const ev = /^event: (.+)$/m.exec(block)?.[1];
					const data = /^data: (.+)$/m.exec(block)?.[1];
					if (ev && data) events.push({event: ev, data: JSON.parse(data)});
				}
			}
		})();
		return {events, ended: pump, close: async () => { await reader.cancel().catch(() => {}); await pump; }};
	}
}

const sleep = ms => new Promise(res => setTimeout(res, ms));
const admin = new Client();
const alice = new Client(); // owner of a character and DM
const bob = new Client(); // player
const carol = new Client(); // second player
const dave = new Client(); // outsider

before(async () => {
	const fx = await writeFixtures(await tempDir("ledger-notes-fx-"));
	process.env.FIVETOOLS_DIR = fx;
	const cfg = {...loadConfig({}), storageDir: await tempDir("ledger-notes-st-"), staticDir: path.join(fx, "no-static"), port: 0, host: "127.0.0.1", logRequests: false};
	cfg.cacheDir = path.join(cfg.storageDir, "cache");
	app = await createServer(cfg, {log: () => {}});
	const addr = await app.start();
	base = `http://127.0.0.1:${addr.port}`;
	for (let i = 0; i < 600; i++) {
		if ((await admin.req("GET", "/api/session")).data?.data === "ready") break;
		await sleep(50);
	}
	assert.equal((await admin.req("POST", "/api/setup", {body: {username: "boss", password: "boss has a long passphrase"}})).status, 201);
	for (const [client, name] of [[alice, "alice"], [bob, "bob"], [carol, "carol"], [dave, "dave"]]) {
		const created = await admin.req("POST", "/api/admin/users", {body: {username: name}});
		await client.req("POST", "/api/login", {body: {username: name, password: created.data.tempPassword}});
		assert.equal((await client.req("POST", "/api/account/password", {body: {current: created.data.tempPassword, next: `${name} has a long passphrase`}})).status, 200);
	}
});

after(async () => {
	await app.stop();
	delete process.env.FIVETOOLS_DIR;
});

const entry = (over = {}) => ({id: "j1", date: "Day 3", title: "The bridge", text: "Secret: the baron is a vampire.", ...over});

let party;
let aliceChar; // Alice's own character, she is also the DM
let bobChar;
let carolChar;

test("the journal is stored with the character and stays private to its owner", async () => {
	const created = await bob.req("POST", "/api/characters", {body: {data: {...newCharacter({name: "Bob's Hero"}), journal: [entry()]}}});
	assert.equal(created.status, 201);
	bobChar = created.data.character;
	assert.deepEqual(bobChar.data.journal, [entry()]);
	const own = await bob.req("GET", `/api/characters/${bobChar.id}`);
	assert.deepEqual(own.data.character.data.journal, [entry()]);
	// Same document through an update, and through a clone.
	const next = {...newCharacter({name: "Bob's Hero"}), journal: [entry(), entry({id: "j2", title: "Second"})]};
	const upd = await bob.req("PUT", `/api/characters/${bobChar.id}`, {body: {data: next, version: 1}});
	assert.equal(upd.status, 200);
	assert.equal(upd.data.character.data.journal.length, 2);
	// Bad journals are refused.
	const bad = await bob.req("PUT", `/api/characters/${bobChar.id}`, {body: {data: {...next, journal: [entry({text: "x".repeat(LIMITS.noteText + 1)})]}, version: 2}});
	assert.equal(bad.status, 400);
	const dup = await bob.req("PUT", `/api/characters/${bobChar.id}`, {body: {data: {...next, journal: [entry(), entry()]}, version: 2}});
	assert.equal(dup.status, 400);
	assert.equal((await dave.req("GET", `/api/characters/${bobChar.id}`)).status, 404, "an outsider sees nothing");

	const a = await alice.req("POST", "/api/characters", {body: {data: newCharacter({name: "Alice's Hero"})}});
	aliceChar = a.data.character;
	const p = await alice.req("POST", "/api/parties", {body: {name: "Table", ruleset: "2024", sourcePolicy: {mode: "all", list: []}}});
	party = p.data.party;
	assert.equal((await bob.req("POST", "/api/parties/join", {body: {code: party.inviteCode, characterId: bobChar.id}})).status, 200);
	// The DM and a party member can read the sheet, but not the journal.
	const dmView = await alice.req("GET", `/api/characters/${bobChar.id}`);
	assert.equal(dmView.status, 200);
	assert.equal(dmView.data.character.access, "dm");
	assert.equal(dmView.data.character.data.name, "Bob's Hero");
	assert.equal(dmView.data.character.data.journal, undefined, "the DM does not get the journal");
	assert.doesNotMatch(JSON.stringify(dmView.data), /baron/);
	// A second player of the party does not get it either.
	const c = await carol.req("POST", "/api/characters", {body: {data: {...newCharacter({name: "Carol's Hero"}), journal: [entry({text: "carol only"})]}}});
	carolChar = c.data.character;
	assert.equal((await carol.req("POST", "/api/parties/join", {body: {code: party.inviteCode, characterId: carolChar.id}})).status, 200);
	const mate = await carol.req("GET", `/api/characters/${bobChar.id}`);
	assert.equal(mate.data.character.access, "partymember");
	assert.equal(mate.data.character.data.journal, undefined);
	assert.equal((await carol.req("GET", `/api/characters/${carolChar.id}`)).data.character.data.journal.length, 1, "the owner keeps it");
	// A write by a non-owner stays impossible.
	assert.equal((await alice.req("PUT", `/api/characters/${bobChar.id}`, {body: {data: newCharacter({name: "x"}), version: 3}})).status, 403);
});

test("an old character without a journal still loads and saves", async () => {
	const data = newCharacter({name: "Old one"});
	delete data.journal;
	const created = await dave.req("POST", "/api/characters", {body: {data}});
	assert.equal(created.status, 201);
	assert.deepEqual(created.data.character.data.journal, []);
});

test("party notes: only the DM writes, players read the visible ones", async () => {
	const url = `/api/parties/${party.id}/notes`;
	// Players cannot write.
	for (const [method, u] of [["POST", url], ["PUT", `${url}/0123456789abcdef`], ["DELETE", `${url}/0123456789abcdef`]]) {
		const r = await bob.req(method, u, {body: {title: "Mine now", text: "x", visible: true}});
		assert.equal(r.status, 403, `${method} by a player`);
	}
	// The DM writes one hidden and one visible note.
	const hidden = await alice.req("POST", url, {body: {title: "Plot: the baron", text: "He is a vampire.", visible: false, date: "Session 4"}});
	assert.equal(hidden.status, 201);
	const shown = await alice.req("POST", url, {body: {title: "Recap session 4", text: "You crossed the bridge.", visible: true}});
	assert.equal(shown.status, 201);
	assert.equal(shown.data.note.visible, true);
	assert.equal(hidden.data.note.visible, false);
	assert.equal(hidden.data.note.date, "Session 4");
	assert.match(shown.data.note.id, /^[0-9a-f]{32}$/);
	// DM sees both, the player sees only the visible one.
	const dmList = await alice.req("GET", url);
	assert.deepEqual(dmList.data.notes.map(n => n.title), ["Plot: the baron", "Recap session 4"]);
	const playerList = await bob.req("GET", url);
	assert.equal(playerList.status, 200);
	assert.deepEqual(playerList.data.notes.map(n => n.title), ["Recap session 4"]);
	assert.doesNotMatch(JSON.stringify(playerList.data), /vampire/);
	// A hidden note answers "not found" to a player who knows its id.
	assert.equal((await bob.req("PUT", `${url}/${hidden.data.note.id}`, {body: {title: "x", visible: true}})).status, 403);
	// Party data itself does not carry the notes.
	assert.doesNotMatch(JSON.stringify((await bob.req("GET", `/api/parties/${party.id}`)).data), /vampire|bridge/);
	// Outsiders and anonymous users see nothing.
	assert.equal((await dave.req("GET", url)).status, 404);
	assert.equal((await dave.req("POST", url, {body: {title: "x"}})).status, 404);
	// A second player reads the same list as the first.
	assert.deepEqual((await carol.req("GET", url)).data.notes, playerList.data.notes);
	assert.equal((await carol.req("POST", url, {body: {title: "x"}})).status, 403);
	assert.equal((await new Client().req("GET", url)).status, 401);
});

test("party notes: the DM edits, hides and deletes", async () => {
	const url = `/api/parties/${party.id}/notes`;
	const list = (await alice.req("GET", url)).data.notes;
	const [secret, recap] = list;
	// Hide the recap, show the secret.
	const up = await alice.req("PUT", `${url}/${recap.id}`, {body: {title: "Recap 4 (edited)", text: "New text", visible: false}});
	assert.equal(up.status, 200);
	assert.equal(up.data.note.title, "Recap 4 (edited)");
	assert.equal(up.data.note.createdAt, recap.createdAt, "the creation time stays");
	assert.deepEqual((await bob.req("GET", url)).data.notes, [], "a hidden note disappears for players");
	assert.equal((await alice.req("PUT", `${url}/${secret.id}`, {body: {title: secret.title, text: secret.text, visible: true}})).status, 200);
	assert.equal((await bob.req("GET", url)).data.notes.length, 1);
	// A missing or malformed id gives 404.
	assert.equal((await alice.req("PUT", `${url}/0123456789abcdef`, {body: {title: "x"}})).status, 404);
	assert.equal((await alice.req("DELETE", `${url}/not%20an%20id`)).status, 404);
	assert.equal((await alice.req("DELETE", `${url}/${secret.id}`)).status, 200);
	assert.deepEqual((await bob.req("GET", url)).data.notes, []);
	assert.equal((await alice.req("DELETE", `${url}/${secret.id}`)).status, 404);
});

test("party notes: input is validated and limited", async () => {
	const url = `/api/parties/${party.id}/notes`;
	const bad = [
		{title: "", text: "x"},
		{text: "no title"},
		{title: 5},
		{title: "x".repeat(LIMITS.noteTitle + 1)},
		{title: "x", text: "y".repeat(LIMITS.noteText + 1)},
		{title: "x", text: {a: 1}},
		{title: "x", visible: "yes"},
		{title: "x", date: "d".repeat(LIMITS.noteDate + 1)},
		{title: "line\nbreak"},
		{title: "x", text: "bell\u0007"},
	];
	for (const b of bad) assert.equal((await alice.req("POST", url, {body: b})).status, 400, JSON.stringify(b).slice(0, 60));
	assert.equal((await alice.req("POST", url, {body: "{broken"})).status, 400);
	assert.equal((await alice.req("POST", url, {body: JSON.stringify({title: "x", text: "y".repeat(200 * 1024)})})).status, 413);
	// Unknown fields are dropped. The server sets id, times and author.
	const dirty = '{"title":"Clean","text":"t","visible":true,"id":"mine","createdAt":"2000-01-01","authorId":"x","__proto__":{"polluted":1},"extra":1}';
	const r = await alice.req("POST", url, {body: dirty});
	assert.equal(r.status, 201);
	assert.deepEqual(Object.keys(r.data.note).sort(), ["createdAt", "date", "id", "text", "title", "updatedAt", "visible"]);
	assert.notEqual(r.data.note.id, "mine");
	assert.notEqual(r.data.note.createdAt, "2000-01-01");
	assert.equal({}.polluted, undefined);
	assert.equal((await alice.req("DELETE", `${url}/${r.data.note.id}`)).status, 200);
	// Markup is stored as text. The client shows it as text.
	const html = await alice.req("POST", url, {body: {title: "<img src=x onerror=alert(1)>", text: "<script>x</script>", visible: true}});
	assert.equal(html.status, 201);
	assert.equal(html.data.note.title, "<img src=x onerror=alert(1)>");
	assert.equal((await alice.req("DELETE", `${url}/${html.data.note.id}`)).status, 200);
});

test("party notes: the number and the total size of notes are limited", async () => {
	// A party of its own, so that the other tests keep their notes.
	const own = (await alice.req("POST", "/api/parties", {body: {name: "Big notes", ruleset: "2024"}})).data.party;
	const url = `/api/parties/${own.id}/notes`;
	const made = [];
	// 30 notes of 10000 characters are 300000 characters: more than a party may hold.
	let refused = null;
	for (let i = 0; i < 30 && !refused; i++) {
		const r = await alice.req("POST", url, {body: {title: `Big ${i}`, text: "t".repeat(LIMITS.noteText)}});
		if (r.status === 201) made.push(r.data.note.id);
		else refused = r;
	}
	assert.equal(refused?.status, 400, "the total size has a limit");
	assert.ok(made.length >= 10, "a reasonable number of large notes fits");
	assert.equal((await alice.req("DELETE", `${url}/${made[0]}`)).status, 200);
	assert.equal((await alice.req("POST", url, {body: {title: "Fits again", text: "t".repeat(LIMITS.noteText)}})).status, 201, "a deleted note frees its space");
	// Many small notes hit the count limit (again in a party of its own).
	const many = (await alice.req("POST", "/api/parties", {body: {name: "Many notes", ruleset: "2024"}})).data.party;
	const small = [];
	let last = null;
	for (let i = 0; i < 150 && !last; i++) {
		const r = await alice.req("POST", `/api/parties/${many.id}/notes`, {body: {title: `n${i}`}});
		if (r.status === 201) small.push(r.data.note.id);
		else last = r;
	}
	assert.equal(last?.status, 400, "the count has a limit");
	assert.equal(small.length, 100);
	assert.equal((await alice.req("GET", `/api/parties/${many.id}/notes`)).data.notes.length, 100);
});

test("party notes: live updates reach players only for visible notes", async () => {
	const url = `/api/parties/${party.id}/notes`;
	const dmStream = await alice.stream(party.id);
	const playerStream = await bob.stream(party.id);
	try {
		const notes = ev => ev.filter(e => e.event === "notes").map(e => e.data);
		const hidden = (await alice.req("POST", url, {body: {title: "Hidden plot", text: "vampire", visible: false}})).data.note;
		await alice.req("PUT", `${url}/${hidden.id}`, {body: {title: "Hidden plot 2", text: "vampire", visible: false}});
		const shown = (await alice.req("POST", url, {body: {title: "Recap", text: "bridge", visible: true}})).data.note;
		// The hidden note becomes visible, then hidden again, then the visible one goes away.
		await alice.req("PUT", `${url}/${hidden.id}`, {body: {title: "Revealed", text: "now known", visible: true}});
		await alice.req("PUT", `${url}/${hidden.id}`, {body: {title: "Revealed", text: "now known", visible: false}});
		await alice.req("DELETE", `${url}/${shown.id}`);
		for (let i = 0; i < 200 && (notes(dmStream.events).length < 6 || notes(playerStream.events).length < 4); i++) await sleep(10);
		await sleep(50); // one event too much would come now
		const dm = notes(dmStream.events);
		const pl = notes(playerStream.events);
		assert.deepEqual(dm.map(e => e.op), ["upsert", "upsert", "upsert", "upsert", "upsert", "delete"], "the DM gets every change");
		assert.deepEqual(pl.map(e => e.op), ["upsert", "upsert", "delete", "delete"], "the player gets only changes of notes that they can see");
		assert.deepEqual(pl.map(e => e.note?.title ?? e.id), ["Recap", "Revealed", hidden.id, shown.id]);
		assert.doesNotMatch(JSON.stringify(playerStream.events), /vampire|Hidden plot/);
	} finally {
		await dmStream.close();
		await playerStream.close();
	}
});

test("clocks: only the DM changes them, and players see the visible ones", async () => {
	const url = `/api/parties/${party.id}/clocks`;
	const post = async body => (await alice.req("POST", url, {body})).data.clock;
	const plot = await post({name: " The coup ", steps: 4});
	assert.deepEqual([plot.name, plot.steps, plot.value, plot.visible], ["The coup", 4, 0, false], "a new clock is empty and hidden");
	const ritual = await post({name: "The ritual", steps: 6, visible: true});
	const move = (by, id = ritual.id) => alice.req("POST", `${url}/${id}/move`, {body: {by}});
	assert.equal((await move(-1)).data.clock.value, 0, "not below nothing");
	await Promise.all([move(1), move(1), move(1)]);
	assert.equal((await move(1)).data.clock.value, 4, "each click counts");
	assert.deepEqual((await alice.req("GET", url)).data.clocks.map(c => c.name), ["The coup", "The ritual"]);
	const seen = (await bob.req("GET", url)).data.clocks;
	assert.deepEqual(seen.map(c => [c.name, c.value, c.steps]), [["The ritual", 4, 6]]);
	// Fewer steps: the clock is full, and goes no further.
	const edit = body => alice.req("PUT", `${url}/${ritual.id}`, {body: {name: "The ritual", steps: 6, visible: true, ...body}});
	const less = (await edit({steps: 3, value: 1})).data.clock;
	assert.deepEqual([less.steps, less.value, less.createdAt], [3, 3, ritual.createdAt]);
	assert.equal((await move(1)).data.clock.value, 3);

	for (const [method, path] of [["POST", url], ["PUT", `${url}/${ritual.id}`], ["DELETE", `${url}/${ritual.id}`], ["POST", `${url}/${ritual.id}/move`], ["POST", `${url}/${plot.id}/move`]]) {
		assert.equal((await bob.req(method, path, {body: {name: "x", steps: 4, by: 1}})).status, 403, `${method} by a player`);
	}
	assert.equal((await dave.req("GET", url)).status, 404);
	assert.equal((await new Client().req("GET", url)).status, 401);
	assert.doesNotMatch(JSON.stringify((await bob.req("GET", `/api/parties/${party.id}`)).data), /coup|ritual/);

	for (const body of [null, [], {}, {name: "x"}, {name: "  ", steps: 4}, {name: "x", steps: 1}, {name: "x", steps: 13}, {name: "x", steps: 2.5}, {name: "x", steps: "4"}, {name: "a\nb", steps: 4}, {name: "x".repeat(81), steps: 4}, {name: "x", steps: 4, visible: "yes"}]) {
		assert.equal((await alice.req("POST", url, {body})).status, 400, JSON.stringify(body));
	}
	for (const by of [0, 2, "1", null]) assert.equal((await move(by)).status, 400);
	assert.equal((await move(1, "0123456789abcdef")).status, 404);
	for (const id of [plot.id, ritual.id]) assert.equal((await alice.req("DELETE", `${url}/${id}`)).status, 200);
	assert.deepEqual((await alice.req("GET", url)).data.clocks, []);
});

test("clocks: a party has 20 at most", async () => {
	const own = (await alice.req("POST", "/api/parties", {body: {name: "Many clocks", ruleset: "2024"}})).data.party;
	const add = () => alice.req("POST", `/api/parties/${own.id}/clocks`, {body: {name: "Tick", steps: 12}});
	const results = await Promise.all(Array.from({length: 22}, add));
	assert.deepEqual([201, 400].map(status => results.filter(r => r.status === status).length), [20, 2]);
	assert.equal((await alice.req("GET", `/api/parties/${own.id}/clocks`)).data.clocks.length, 20);
});

test("clocks: a live update about a hidden clock goes only to the DM", async () => {
	const url = `/api/parties/${party.id}/clocks`;
	const [dmStream, playerStream] = [await alice.stream(party.id), await bob.stream(party.id)];
	try {
		const clocks = stream => stream.events.filter(e => e.event === "clocks").map(e => e.data);
		const {clock} = (await alice.req("POST", url, {body: {name: "Secret coup", steps: 4}})).data;
		await alice.req("POST", `${url}/${clock.id}/move`, {body: {by: 1}});
		await alice.req("PUT", `${url}/${clock.id}`, {body: {name: "Unrest", steps: 4, visible: true}});
		await alice.req("POST", `${url}/${clock.id}/move`, {body: {by: 1}});
		await alice.req("PUT", `${url}/${clock.id}`, {body: {name: "Secret coup", steps: 4, visible: false}});
		await alice.req("DELETE", `${url}/${clock.id}`);
		for (let i = 0; i < 200 && (clocks(dmStream).length < 6 || clocks(playerStream).length < 3); i++) await sleep(10);
		await sleep(50); // one event too much would come now
		assert.deepEqual(clocks(dmStream).map(e => e.op), ["upsert", "upsert", "upsert", "upsert", "upsert", "delete"]);
		assert.deepEqual(clocks(playerStream).map(e => [e.op, e.clock?.name ?? e.id, e.clock?.value]), [["upsert", "Unrest", 1], ["upsert", "Unrest", 2], ["delete", clock.id, undefined]]);
		assert.doesNotMatch(JSON.stringify(playerStream.events), /coup/);
	} finally {
		await dmStream.close();
		await playerStream.close();
	}
});

test("a player who left the party cannot read its notes", async () => {
	const url = `/api/parties/${party.id}/notes`;
	assert.equal((await bob.req("POST", `/api/parties/${party.id}/leave`, {body: {characterId: bobChar.id}})).status, 200);
	assert.equal((await bob.req("GET", url)).status, 404);
});

test("the live updates of a party end for a player with the last character, by \"Leave\" and by a delete", async () => {
	for (const [how, end] of [
		["leave", id => bob.req("POST", `/api/parties/${party.id}/leave`, {body: {characterId: id}})],
		["delete", id => bob.req("DELETE", `/api/characters/${id}`)],
	]) {
		const ids = [];
		for (const name of ["One", "Two"]) {
			const {data} = await bob.req("POST", "/api/characters", {body: {data: newCharacter({name})}});
			ids.push(data.character.id);
			assert.equal((await bob.req("POST", "/api/parties/join", {body: {code: party.inviteCode, characterId: data.character.id}})).status, 200);
		}
		const stream = await bob.stream(party.id);
		try {
			const ended = ms => Promise.race([stream.ended.then(() => true), sleep(ms).then(() => false)]);
			assert.equal((await end(ids[0])).status, 200);
			assert.equal(await ended(50), false, `${how}: the player still has a character in the party`);
			assert.equal((await end(ids[1])).status, 200);
			assert.equal(await ended(2000), true, `${how}: the player is not in the party any more`);
		} finally {
			await stream.close();
		}
	}
});
