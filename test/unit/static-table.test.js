// The direct connection of the static edition: a game master and players in one process.
import {test} from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import {newCharacter} from "../../shared/character.js";
import {HttpError} from "../../server/http.js";
import {Channel, fingerprintsOf, greetHost, randomCode} from "../../client/src/backend/static/channel.js";
import {hmac, sha256} from "../../client/src/backend/static/sha256.js";
import {parseInvite} from "../../client/src/backend/static/invite.js";
import {FakeNet, change, create, fails, load, makeApp, olderTable, table, until} from "../helpers/table-pair.mjs";

test("SHA-256 and HMAC agree with Node", () => {
	for (const text of ["", "abc", "ä€😀", "x".repeat(55), "x".repeat(56), "x".repeat(64), "x".repeat(1000)]) {
		assert.equal(sha256(text), crypto.createHash("sha256").update(text).digest("hex"));
		for (const key of ["", "key", "k".repeat(64), "k".repeat(65)]) assert.equal(hmac(key, text), crypto.createHmac("sha256", key).update(text).digest("hex"));
	}
});

test("an invite is a link or its last part", () => {
	const [code, secret] = [randomCode(), randomCode()];
	for (const text of [`${code}.${secret}`, ` https://a.example/x/ledger.html#/join/${code}.${secret} `, `${code}.${secret}`.toLowerCase()]) assert.deepEqual(parseInvite(text), {code, secret});
	for (const text of ["", null, "ABCD2345", code, `${code}.${secret}x`, `${code}${secret}`]) assert.equal(parseInvite(text), null);
});

test("a player joins: both sides see the party, and the journal stays at home", async t => {
	const {gm, player, party, base, hero} = await table(t);
	await change(player, hero.id, d => ({...d, journal: [{id: "entry001", title: "Secret", text: "I have the ring"}], plan: {levels: [{class: "planned|tst"}]}, name: "Frodo B."}));
	await until(async () => (await gm.api("GET", base)).party.members[0].name === "Frodo B.", "the new name at the table");
	const {party: seen} = await gm.api("GET", base);
	assert.deepEqual(seen.members.map(m => [m.name, m.player]), [["Frodo B.", "Elijah"]]);
	const copy = await load(gm, hero.id);
	assert.equal(copy.access, "dm");
	assert.doesNotMatch(JSON.stringify([...gm.db.rows.values()]), /I have the ring|planned/);
	assert.equal((await load(player, hero.id)).data.plan.levels.length, 1);
	assert.equal((await load(player, hero.id)).data.journal[0].text, "I have the ring");

	const {parties} = await player.api("GET", "/api/parties");
	assert.deepEqual(parties.map(p => [p.id, p.role, p.dm]), [[party.id, "member", "Gandalf"]]);
	const view = (await player.api("GET", base)).party;
	assert.deepEqual([view.role, view.myCharacters, view.inviteCode], ["member", [hero.id], undefined]);
	assert.deepEqual((await gm.api("GET", "/api/characters")).characters, [], "the copy is not a character of the game master");
	assert.equal((await load(player, hero.id)).shop, false);
});

test("a player sees the own character with its newest values, also while the table does not know them yet", async t => {
	const {gm, player, base, hero} = await table(t);
	const {version} = await load(player, hero.id);
	await player.api("PATCH", `/api/characters/${hero.id}`, {sender: "tab-of-the-test", version, changes: [], summary: {level: 1, hpMax: 7}});
	const mine = async () => (await player.api("GET", base)).party.members[0].summary.hpMax;
	assert.equal(await mine(), 7);
	await until(async () => (await gm.api("GET", base)).party.members[0].summary.hpMax === 7, "the new value at the table");
	await gm.api("POST", base.replace("/api/parties", "/api/local/table"), {open: false});
	await until(async () => (await player.api("GET", base.replace("/api/parties", "/api/local/table"))).state !== "online", "the closed table");
	assert.equal(await mine(), 7);
});

test("changes of the hit points go both ways, and the game master cannot change more", async t => {
	const {gm, player, hero} = await table(t);
	await change(gm, hero.id, d => ({...d, state: {...d.state, hp: {...d.state.hp, current: 3}}}));
	await until(async () => (await load(player, hero.id)).data.state.hp.current === 3, "the damage at the player");
	await change(player, hero.id, d => ({...d, state: {...d.state, hp: {...d.state.hp, current: 8}}}));
	await until(async () => (await load(gm, hero.id)).data.state.hp.current === 8, "the healing at the table");
	await fails(change(gm, hero.id, d => ({...d, name: "Gollum"})), 403);
});

test("a changed table cannot rewrite the character, only play state and treasury", async t => {
	const {gm, player, hero} = await table(t);
	// A game master who changes the own database, past every check of the API.
	await gm.store.run(async () => {
		const doc = gm.store.characters.get(hero.id);
		await gm.store.characters.put({...doc, version: doc.version + 1, data: {...doc.data, name: "Gollum", journal: [{id: "entry001", title: "x", text: "y"}], currency: {...doc.data.currency, gp: 77}}});
	});
	await player.tables.sync((await load(player, hero.id)).partyId, hero.id);
	const {data} = await load(player, hero.id);
	assert.equal(data.currency.gp, 77);
	assert.equal(data.name, "Frodo");
	assert.deepEqual(data.journal, []);
});

test("the treasury: claim and give work with the character of the player", async t => {
	const {gm, player, base, hero} = await table(t);
	await gm.api("POST", `${base}/treasury/coins`, {delta: {gp: 10}});
	const claimed = await player.api("POST", `${base}/treasury/claim`, {characterId: hero.id, coins: {gp: 4}});
	assert.equal(claimed.treasury.coins.gp, 6);
	assert.equal((await load(player, hero.id)).data.currency.gp, 9);

	await change(player, hero.id, d => ({...d, inventory: [{id: "item0001", custom: {name: "Rope", weight: 5}, qty: 2}]}));
	const {version} = await load(player, hero.id);
	await fails(player.api("POST", `${base}/treasury/give`, {characterId: hero.id, entryId: "item0001", qty: 1, version: version - 1, names: {}}), 409);
	const given = await player.api("POST", `${base}/treasury/give`, {characterId: hero.id, entryId: "item0001", qty: 1, version, names: {}});
	assert.deepEqual(given.treasury.items.map(i => [i.name, i.qty]), [["Rope", 1]]);
	assert.equal((await load(player, hero.id)).data.inventory[0].qty, 1);
	await fails(player.api("POST", `${base}/treasury/coins`, {delta: {gp: 10}}), 403);
	await fails(player.api("GET", `${base}/encounters`), 403);
});

test("rolls and notes: a secret of the game master does not go to the player", async t => {
	const {gm, player, base, hero} = await table(t);
	const seen = [];
	t.after(player.events(base.split("/").pop(), (name, data) => seen.push([name, data]), () => {}));
	await gm.api("POST", `${base}/rolls`, {expression: "1d20", secret: true, label: "hidden"});
	await gm.api("POST", `${base}/notes`, {title: "Plan", text: "ambush", visible: false});
	const {roll} = await player.api("POST", `${base}/rolls`, {expression: "1d6", characterId: hero.id, label: "open"});
	await until(() => seen.some(([name, data]) => name === "roll" && data.id === roll.id), "the own roll");
	assert.deepEqual((await player.api("GET", `${base}/log`)).log.map(e => e.label), ["open"]);
	assert.deepEqual((await gm.api("GET", `${base}/log`)).log.map(e => e.label), ["hidden", "open"]);
	assert.doesNotMatch(JSON.stringify(seen), /hidden|ambush/);
	assert.doesNotMatch(JSON.stringify(await player.api("GET", `${base}/notes`)), /ambush/);
});

test("clocks: a hidden one does not go to the player, and a visible one moves live", async t => {
	const {gm, player, base} = await table(t);
	const seen = [];
	t.after(player.events(base.split("/").pop(), (name, data) => name === "clocks" && seen.push(data), () => {}));
	const {clock: plot} = await gm.api("POST", `${base}/clocks`, {name: "The coup", steps: 4});
	await gm.api("POST", `${base}/clocks/${plot.id}/move`, {by: 1});
	const {clock} = await gm.api("POST", `${base}/clocks`, {name: "The ritual", steps: 6, visible: true});
	await gm.api("POST", `${base}/clocks/${clock.id}/move`, {by: 1});
	await until(() => seen.length >= 2, "the live updates");
	assert.deepEqual(seen.map(e => [e.op, e.clock.name, e.clock.value]), [["upsert", "The ritual", 0], ["upsert", "The ritual", 1]]);
	assert.deepEqual((await player.api("GET", `${base}/clocks`)).clocks.map(c => [c.name, c.value, c.steps]), [["The ritual", 1, 6]]);
	assert.doesNotMatch(JSON.stringify([seen, await player.api("GET", base)]), /coup/);
	await fails(player.api("POST", `${base}/clocks/${clock.id}/move`, {by: 1}), 403);
	await gm.api("PUT", `${base}/clocks/${clock.id}`, {name: "The ritual", steps: 6, visible: false});
	await until(() => seen.length >= 3, "the end of the clock");
	assert.deepEqual(seen[2], {op: "delete", id: clock.id});
	assert.deepEqual((await player.api("GET", `${base}/clocks`)).clocks, []);
});

test("a table with an older app, which has no clocks, still connects", async t => {
	const all = await table(t);
	const {gm, player, party, base} = all;
	const {request} = gm.ledger;
	gm.ledger.request = function (user, method, path, body) {
		if (path.endsWith("/clocks")) return Promise.reject(new HttpError(404, "not_found", "Not found"));
		return request.call(this, user, method, path, body);
	};
	await gm.api("POST", `/api/local/table/${party.id}`, {open: false});
	await until(() => player.tables.state(party.id) === "offline", "the end of the connection");
	await gm.api("POST", `/api/local/table/${party.id}`, {open: true});
	await until(() => player.tables.state(party.id) === "online", "the connection", 9000);
	assert.ok((await player.api("GET", `${base}/notes`)).notes);
	await fails(player.api("GET", `${base}/clocks`), 404);
});

test("rolls: the game master shows a secret roll later, with its real time", async t => {
	const {gm, player, base} = await table(t);
	const seen = [];
	t.after(player.events(base.split("/").pop(), (name, data) => name === "roll" && seen.push(data), () => {}));
	const {roll} = await gm.api("POST", `${base}/rolls`, {expression: "1d20", secret: true, label: "hidden"});
	const {roll: later} = await player.api("POST", `${base}/rolls`, {expression: "1d6", label: "open"});
	await until(() => seen.length, "the own roll");
	await fails(player.api("POST", `${base}/rolls/${roll.id}/show`), 403);
	assert.doesNotMatch(JSON.stringify([seen, await player.api("GET", `${base}/log`)]), /hidden/);
	assert.equal((await gm.api("POST", `${base}/rolls/${roll.id}/show`)).roll.secret, false);
	await until(() => seen.some(e => e.id === roll.id), "the shown roll");
	assert.deepEqual((await player.api("GET", `${base}/log`)).log.map(e => [e.label, e.at]), [["hidden", roll.at], ["open", later.at]]);
});

test("rolls: the text of a roll table comes to the player, also without the table", async t => {
	const {gm, player, party, base} = await table(t);
	const seen = [];
	t.after(player.events(party.id, (name, data) => name === "roll" && seen.push(data), () => {}));
	const lines = [{min: 1, max: 4, text: "A wet map"}];
	await gm.api("POST", `${base}/rolls`, {expression: "1d4", label: "Finds", lines});
	await until(() => seen.length, "the roll of the game master");
	assert.deepEqual([seen[0].label, seen[0].text], ["Finds", "A wet map"]);
	assert.equal((await player.api("POST", `${base}/rolls`, {expression: "1d4", lines})).roll.text, "A wet map");
	await gm.api("POST", `${base}/rolls`, {expression: "1d4", secret: true, lines: [{min: 1, max: 4, text: "hidden"}]});
	const {log} = await player.api("GET", `${base}/log`);
	assert.deepEqual(log.map(e => e.text), ["A wet map", "A wet map"]);
	assert.doesNotMatch(JSON.stringify([log, seen]), /hidden/);
	await gm.api("POST", `/api/local/table/${party.id}`, {open: false});
	await until(() => player.tables.state(party.id) === "offline", "the end of the connection");
	const {roll} = await player.api("POST", `${base}/rolls`, {expression: "1d4", lines});
	assert.deepEqual([roll.text, roll.local], ["A wet map", true]);
});

test("initiative: the key of a monster stays with the game master, also in a live update", async t => {
	const {gm, player, base} = await table(t);
	const seen = [];
	t.after(player.events(base.split("/").pop(), (name, data) => name === "initiative" && seen.push(data), () => {}));
	const {initiative} = await gm.api("PUT", `${base}/initiative`, {initiative: {combatants: [{kind: "npc", name: "Orc", init: 12, monsterKey: "orc|tst"}]}});
	assert.equal(initiative.combatants[0].monsterKey, "orc|tst");
	await until(() => seen.length, "the live update");
	for (const view of [seen.at(-1), (await player.api("GET", `${base}/initiative`)).initiative]) {
		assert.deepEqual(view.combatants.map(c => c.name), ["Orc"]);
		assert.doesNotMatch(JSON.stringify(view), /monsterKey|orc\|tst/);
	}
});

test("initiative: the conditions of a visible monster go to the player at once, those of a hidden one do not", async t => {
	const {gm, player, base} = await table(t);
	const seen = [];
	t.after(player.events(base.split("/").pop(), (name, data) => name === "initiative" && seen.push(data), () => {}));
	await gm.api("PUT", `${base}/initiative`, {initiative: {combatants: [{kind: "npc", name: "Orc", conditions: ["prone|tst"]}, {kind: "npc", name: "Lurker", hidden: true, conditions: ["unseen|tst"]}]}});
	await until(() => seen.length, "the live update");
	for (const view of [seen.at(-1), (await player.api("GET", `${base}/initiative`)).initiative]) {
		assert.deepEqual(view.combatants.map(c => [c.name, c.conditions]), [["Orc", ["prone|tst"]]]);
		assert.doesNotMatch(JSON.stringify(view), /unseen|Lurker/);
	}
});

test("initiative: a monster that arrives later or that the DM removed is not in an answer or a live update for the player", async t => {
	const {gm, player, base} = await table(t);
	const seen = [];
	t.after(player.events(base.split("/").pop(), (name, data) => name === "initiative" && seen.push(data), () => {}));
	const waiting = [{kind: "npc", name: "Reserve", arrives: 3}];
	const removed = [{id: "scout000001", name: "Scout"}];
	const {initiative} = await gm.api("PUT", `${base}/initiative`, {initiative: {round: 3, started: true, combatants: [{kind: "npc", name: "Orc"}], waiting, removed}});
	assert.equal(initiative.removed.length, 1);
	assert.deepEqual(initiative.waiting.map(c => [c.name, c.arrives]), [["Reserve", 3]]);
	await until(() => seen.length, "the live update");
	for (const view of [seen.at(-1), (await player.api("GET", `${base}/initiative`)).initiative]) {
		assert.deepEqual(view.combatants.map(c => c.name), ["Orc"]);
		assert.doesNotMatch(JSON.stringify(view), /Reserve|waiting|arrives|Scout|removed/);
	}
});

test("without the table the player goes on, and both copies meet again later", async t => {
	const {gm, player, base, party, hero} = await table(t);
	await gm.api("POST", `/api/local/table/${party.id}`, {open: false});
	await until(() => player.tables.state(party.id) === "offline", "the end of the connection");
	assert.equal((await player.api("GET", base)).party.name, "Fellowship");
	assert.equal((await player.api("POST", `${base}/rolls`, {expression: "1d4"})).roll.local, true);
	const {roll} = await player.api("POST", `${base}/rolls`, {expression: "1d4", label: "Luck", kind: "check", characterId: hero.id});
	assert.deepEqual([roll.label, roll.kind, roll.characterId], ["Luck", "check", hero.id], "a roll without the table keeps what it was for");
	for (const [view, key] of [["treasury", "treasury"], ["log", "log"], ["notes", "notes"], ["clocks", "clocks"], ["initiative", "initiative"]]) assert.ok((await player.api("GET", `${base}/${view}`))[key], view);
	await fails(player.api("POST", `${base}/treasury/claim`, {characterId: hero.id, coins: {gp: 1}}), 503);
	await change(player, hero.id, d => ({...d, name: "Frodo offline"}));
	await change(gm, hero.id, d => ({...d, state: {...d.state, hp: {...d.state.hp, current: 1}}}));
	await gm.api("POST", `/api/local/table/${party.id}`, {open: true});
	await until(async () => (await load(gm, hero.id)).data.name === "Frodo offline", "the name at the table", 9000);
	await until(async () => (await load(player, hero.id)).data.state.hp.current === 1, "the damage at the player");
});

test("the browser of the DM goes away while a page of the player loads: the page gets the last known state", async t => {
	const {net, player, base} = await table(t);
	const line = net.lines.at(-1);
	line.send = () => {}; // nothing arrives any more, and nobody has said so yet
	const pages = ["", "/treasury", "/initiative"].map(part => player.api("GET", base + part));
	const claim = player.api("POST", `${base}/treasury/coins`, {delta: {gp: 1}});
	setTimeout(() => line.close(), 20);
	await fails(claim, 503);
	const [{party}, {treasury}, {initiative}] = await Promise.all(pages);
	assert.equal(party.name, "Fellowship");
	assert.ok(treasury && initiative);
});

test("leave, removal and the end of the party free the character", async t => {
	const {gm, player, base, invite, hero} = await table(t);
	const inParty = async () => (await load(player, hero.id)).partyId;
	const join = () => player.api("POST", "/api/parties/join", {code: invite, characterId: hero.id});
	const copies = () => [...gm.db.rows.values()].filter(r => r.key.startsWith("characters/") && r.doc).length;
	await player.api("POST", `${base}/leave`, {characterId: hero.id});
	assert.equal(await inParty(), null);
	assert.deepEqual((await gm.api("GET", base)).party.members, []);
	assert.equal(copies(), 0, "the copy of the character is gone");
	await join();
	await gm.api("POST", `${base}/leave`, {characterId: hero.id});
	await until(async () => await inParty() === null, "the removal at the player");
	assert.deepEqual((await player.api("GET", "/api/parties")).parties, []);
	await join();
	await gm.api("DELETE", base);
	await until(async () => await inParty() === null, "the end of the party at the player");
	assert.equal(copies(), 0);
	assert.equal((await load(player, hero.id)).data.name, "Frodo");
});

test("a deleted character leaves the table first", async t => {
	const {gm, player, base, hero} = await table(t);
	await player.api("DELETE", `/api/characters/${hero.id}`);
	assert.deepEqual((await gm.api("GET", base)).party.members, []);
});

test("the levels of a party: the browser of the player follows the rule too", async t => {
	const {gm, player, hero, base} = await table(t);
	const up = n => change(player, hero.id, d => ({...d, levels: Array.from({length: n}, () => ({class: "fighter|tst", hp: null}))}));
	const levels = async app => (await load(app, hero.id)).data.levels.length;
	await up(1);
	await until(async () => await levels(gm) === 1, "level 1 at the table");
	await gm.api("PUT", base, {leveling: {mode: "milestone"}});
	await until(async () => (await player.api("GET", base)).party.leveling?.mode === "milestone", "the rule");
	assert.deepEqual((await up(2)).notices.map(n => n.rule), ["locked"]);
	assert.deepEqual([await levels(player), await levels(gm)], [1, 1]);
	await gm.api("POST", `${base}/levels`, {levels: {[hero.id]: 2}});
	await until(async () => (await player.api("GET", "/api/characters")).characters[0].levelReady, "the open level");
	await up(2);
	await until(async () => await levels(gm) === 2, "level 2 at the table");

	await gm.api("POST", `${base}/xp`, {awards: {[hero.id]: 300}});
	await until(async () => (await load(player, hero.id)).data.state.xp === 300, "the points");
	await fails(player.tables.ask(base.split("/").pop(), "POST", `${base}/xp`, {awards: {[hero.id]: 300}}), 403);
	await fails(player.tables.ask(base.split("/").pop(), "POST", `${base}/levels`, {levels: {[hero.id]: 9}}), 403);
});

test("a second player sees the first one, but cannot change or remove the character", async t => {
	const {gm, open, invite, base, hero} = await table(t);
	const second = open();
	const sam = await create(second, "Sam");
	await second.api("POST", "/api/parties/join", {code: invite, characterId: sam.id});
	assert.deepEqual((await second.api("GET", base)).party.members.map(m => m.name), ["Frodo", "Sam"]);
	assert.equal((await load(second, hero.id)).access, "partymember");
	await fails(second.api("POST", `${base}/leave`, {characterId: hero.id}), 403);
	const line = second.tables;
	const ask = (method, path, body) => line.ask(base.split("/").pop(), method, path, body);
	await fails(ask("PATCH", `/api/characters/${hero.id}`, {sender: "senderofthetest", version: 1, changes: []}), 403);
	await fails(ask("POST", `${base}/leave`, {characterId: hero.id}), 403);
	await fails(ask("POST", `${base}/invite`), 403);
	await fails(ask("DELETE", base), 403);
	for (const [method, path] of [["GET", "/api/characters"], ["GET", "/api/parties"], ["POST", "/api/characters"], ["DELETE", `/api/characters/${sam.id}`], ["GET", "/api/admin/users"], ["GET", "/api/local/backup"], ["GET", `${base}/../../characters`], ["GET", "//evil.example/api/characters"]]) await fails(ask(method, path, {}), 404);
	// The id of the character of somebody else.
	await fails(ask("POST", "/table/join", {name: "x", character: {id: hero.id, data: newCharacter({name: "Fake"})}}), 409);
	assert.equal((await load(gm, hero.id)).data.name, "Frodo");
	assert.doesNotMatch(JSON.stringify((await second.api("GET", base)).party), new RegExp(invite.split(".")[1]));
});

test("a game master cannot get the own character of a player through a foreign id", async t => {
	const {gm, open, invite} = await table(t);
	const own = await create(gm, "Bilbo");
	const other = open();
	const thief = await create(other, "Thief");
	await other.api("POST", "/api/parties/join", {code: invite, characterId: thief.id});
	await fails(other.tables.ask((await load(other, thief.id)).partyId, "POST", "/table/join", {character: {id: own.id, data: newCharacter({name: "Fake"})}}), 409);
	await fails(other.api("GET", `/api/characters/${own.id}`), 404);
	assert.equal((await load(gm, own.id)).data.name, "Bilbo");
});

test("a path with dots does not get past the store", async t => {
	const {gm, player, party} = await table(t);
	const before = gm.db.rev;
	await player.tables.ask(party.id, "POST", `/api/data/../parties/${party.id}/rolls`, {expression: "1d4", label: "Dots"});
	assert.equal(gm.db.rev, before + 1, "the answer came after the change was saved");
	assert.deepEqual(gm.db.rows.get(`parties/${party.id}`).doc.log.map(r => r.label), ["Dots"]);
});

test("an invite of somebody else cannot take over a table that the player knows", async t => {
	const {player, base, open} = await table(t);
	const partyId = base.split("/").pop();
	const thief = open();
	// The thief makes a party with the id of the other one.
	await thief.ledger.step(() => thief.store.parties.put({id: partyId, name: "Trap", ruleset: "2024", dmId: "localuser", inviteCode: "AAAABBBB", members: [], sourcePolicy: {mode: "all", list: []}, createdAt: new Date().toISOString()}));
	const {invite} = await thief.api("POST", `/api/local/table/${partyId}`, {open: true});
	await until(async () => (await thief.api("GET", `/api/local/table/${partyId}`)).state === "open", "the open table");
	const {id} = await create(player, "Pippin");
	await fails(player.api("POST", "/api/parties/join", {code: invite, characterId: id}), 400);
	assert.equal((await player.api("GET", base)).party.name, "Fellowship");
	assert.equal((await load(player, id)).partyId, null);
});

test("what a table says about its members is checked before the pages read it", async t => {
	const {gm, player, base} = await table(t);
	const good = (await player.api("GET", base)).party.members[0];
	const real = gm.ledger.handle.bind(gm.ledger);
	const answer = change => {
		gm.ledger.handle = async (...args) => {
			const res = await real(...args);
			if (args[2] === base && args[1] === "GET") Object.assign(res.party.members[0], change);
			return res;
		};
	};
	answer({avatar: {hat: {}}, crest: 5, picture: {}, portrait: "https://evil.example/x.png", extra: "x"});
	const got = (await player.api("GET", base)).party.members[0];
	assert.deepEqual([got.avatar, got.crest, got.picture, got.portrait, got.extra], [null, null, null, false, undefined]);
	assert.equal(got.name, good.name);
	for (const change of [{summary: {classes: 7}}, {state: {hp: {current: "x"}}}]) {
		answer(change);
		assert.deepEqual((await player.api("GET", base)).party.members, [], "a member that this app does not understand stays out");
	}
	gm.ledger.handle = real;
	assert.equal((await player.api("GET", base)).party.members[0].summary.hpMax, 10);
});

test("a new link locks the old one out, and the players at the table stay", async t => {
	const {gm, player, open, party, invite, base} = await table(t);
	const {invite: next} = await gm.api("POST", `/api/local/table/${party.id}/renew`);
	assert.notEqual(next, invite);
	const late = open();
	const {id} = await create(late, "Late");
	await fails(late.api("POST", "/api/parties/join", {code: invite, characterId: id}), 404);
	await late.api("POST", "/api/parties/join", {code: next, characterId: id});
	assert.equal((await player.api("GET", `${base}/log`)).log.length, 0);
});

test("the secret never goes over the line, and a third party in between fails", async t => {
	const {net, open, invite} = await table(t);
	const [, secret] = invite.split(".");
	assert.equal(net.sent.some(text => text.includes(secret)), false);
	const [code] = invite.split(".");

	// The broker sends the player to somebody else, who passes every message on. The fingerprints differ.
	const toHost = net.places.get(code);
	net.places.set(code, line => {
		const [a, b] = net.pair();
		toHost(b);
		line.onText = text => a.send(text);
		a.onText = text => line.send(text);
		a.onClose = () => line.close();
		line.onClose = () => a.close();
	});
	const victim = open();
	const {id} = await create(victim, "Victim");
	const before = net.sent.length;
	await fails(victim.api("POST", "/api/parties/join", {code: invite, characterId: id}), 404);
	assert.equal(net.sent.slice(before).some(text => text.includes("Victim")), false, "the character did not leave the browser");
});

test("a stranger gets nothing without a proof", async t => {
	const {net, invite} = await table(t);
	const toHost = net.places.get(invite.split(".")[0]);
	const talk = async run => {
		const [mine, theirs] = net.pair();
		toHost(theirs);
		const got = [];
		mine.onText = text => got.push(text);
		await run(mine);
		await until(() => theirs.closed, "the end of the line");
		return got.join("");
	};
	assert.equal(await talk(line => line.send(`1${JSON.stringify({t: "request", n: 1, method: "GET", path: "/api/characters"})}`)), "");
	assert.equal(await talk(line => line.send(`0${"x".repeat(5000)}`)), "");
	assert.equal(await talk(line => line.send("1{broken")), "");
	assert.match(await talk(line => line.send(`1${JSON.stringify({t: "hello", v: "ledger-table-1", mode: "player", user: "nobody", nonce: "0".repeat(32)})}`)), /refused/);
	const guess = await talk(async line => {
		line.send(`1${JSON.stringify({t: "hello", v: "ledger-table-1", mode: "invite", user: "", nonce: "0".repeat(32)})}`);
		await new Promise(resolve => setTimeout(resolve, 30));
		line.send(`1${JSON.stringify({t: "proof", proof: "0".repeat(64)})}`);
	});
	assert.match(guess, /challenge.*refused/);
	// The proof of the host is no proof of a player.
	const [mine, theirs] = net.pair();
	toHost(theirs);
	const channel = new Channel(mine);
	channel.send({t: "hello", v: "ledger-table-1", mode: "invite", user: "", nonce: "0".repeat(32)});
	const {proof} = await channel.next("challenge");
	channel.send({t: "proof", proof});
	await assert.rejects(channel.next("ready"), e => e.refused === true);
});

test("a line without fingerprints does not work", async () => {
	const net = new FakeNet();
	const [a, b] = net.pair(["", ""]);
	const channel = new Channel(a);
	b.onText = () => b.send(`1${JSON.stringify({t: "challenge", nonce: "0".repeat(32), proof: "0".repeat(64)})}`);
	await assert.rejects(greetHost(channel, {mode: "invite", key: randomCode()}), /fingerprint/);
	assert.equal(fingerprintsOf("v=0\r\na=fingerprint:SHA-256 AA:BB\r\nm=x\r\na=fingerprint:sha-256 aa:bb\r\n"), "sha-256 aa:bb");
	assert.equal(fingerprintsOf(null), "");
	assert.equal(fingerprintsOf("a=fingerprint:sha-256 aa:bb\r\na=fingerprint:sha-256 cc:dd more\r\n"), "", "a line that this code cannot read");
});

test("a picture comes to the others on its own way, and only the right one", async t => {
	const {gm, open, player, base, invite, hero} = await table(t);
	const portrait = `data:image/png;base64,${"QUJD".repeat(100)}`;
	await change(player, hero.id, d => ({...d, portrait, picture: "portrait"}));
	const mark = sha256(portrait).slice(0, 32);
	await until(async () => (await gm.api("GET", base)).party.members[0].portrait === mark, "the mark");
	assert.equal(gm.picture(mark), portrait);
	const second = open();
	const {id} = await create(second, "Sam");
	await second.api("POST", "/api/parties/join", {code: invite, characterId: id});
	assert.equal(JSON.stringify(await second.api("GET", base)).includes(portrait), false);
	await until(() => second.picture(mark), "the picture");
	assert.equal(second.picture(mark), portrait);

	const next = portrait.replace("QUJD", "QUJE");
	await change(player, hero.id, d => ({...d, portrait: next}));
	await until(async () => (await gm.api("GET", base)).party.members[0].portrait === sha256(next).slice(0, 32), "the next mark");
	assert.equal(gm.picture(mark), null, "the old picture does not stay in memory");
});

test("two tabs of one browser: one has the table, both save", async t => {
	const net = new FakeNet();
	const first = makeApp(net);
	const second = makeApp(net, {db: first.db});
	t.after(() => [first, second].forEach(a => a.close()));
	const {party} = await first.api("POST", "/api/parties", {name: "One", ruleset: "2024"});
	await first.api("POST", `/api/local/table/${party.id}`, {open: true});
	await second.start();
	await until(() => second.host.state(party.id).state === "elsewhere", "the second tab");
	assert.equal(first.host.state(party.id).state, "open");
	await Promise.all(Array.from({length: 20}, (_, i) => (i % 2 ? first : second).api("POST", `/api/parties/${party.id}/rolls`, {expression: "1d6", label: String(i)})));
	assert.equal((await first.api("GET", `/api/parties/${party.id}/log`)).log.length, 20);
});

test("the table of a DM with an older version takes everything that it knows, and the rest after its update", async t => {
	const {gm, player, party, hero, invite} = await table(t);
	const update = olderTable(gm);
	const mode = d => ({...d, state: {...d.state, modes: {"armor model": "guardian"}}});
	const hp = n => d => ({...d, state: {...d.state, hp: {...d.state.hp, current: n}}});
	const there = async (id, what, check) => until(async () => check((await load(gm, id)).data.state), what);
	await change(player, hero.id, mode);
	await change(player, hero.id, hp(5));
	await there(hero.id, "the hit points beside the new field", s => s.hp.current === 5);
	assert.equal(player.tables.trouble(party.id), null);

	// A character that has such a field already when it joins, and the DM changes it.
	const other = await create(player, "Sam");
	await change(player, other.id, mode);
	await player.api("POST", "/api/parties/join", {code: invite, characterId: other.id});
	await change(gm, other.id, hp(3));
	await until(async () => (await load(player, other.id)).data.state.hp.current === 3, "the change of the DM");
	assert.deepEqual((await load(player, other.id)).data.state.modes, {"armor model": "guardian"}, "the player keeps it");
	assert.equal((await load(gm, other.id)).data.state.modes, undefined);

	update();
	await gm.api("POST", `/api/local/table/${party.id}`, {open: false});
	await until(() => player.tables.state(party.id) === "offline", "the end of the connection");
	await gm.api("POST", `/api/local/table/${party.id}`, {open: true});
	await until(() => player.tables.state(party.id) === "online", "the connection", 9000);
	for (const [id, n] of [[hero.id, 6], [other.id, 4]]) {
		await change(player, id, hp(n));
		await there(id, "the field that the table knows now", s => s.modes?.["armor model"] === "guardian");
	}
});

/** Requests of a table that match `isIt` fail as long as `on.fails` is more than 0. */
function failsAt (app, isIt) {
	const on = {fails: 0};
	const {handle} = app.ledger;
	app.ledger.handle = function (user, method, path, ...rest) {
		if (on.fails > 0 && isIt(method, path)) {
			on.fails--;
			throw new HttpError(500, "test", "The test says no");
		}
		return handle.call(this, user, method, path, ...rest);
	};
	return on;
}

test("after two errors at the start of a connection, an event comes once", async t => {
	const {net, gm, player, party, base} = await table(t);
	const events = [];
	player.events(party.id, (event, data) => event === "roll" && events.push(data), () => {});
	const on = failsAt(gm, (method, path) => method === "GET" && path === base);
	const before = net.count;
	on.fails = 2;
	for (const line of [...net.lines].slice(-1)) line.close();
	await until(() => net.count >= before + 3 && player.tables.state(party.id) === "online", "the third connection");
	await until(() => net.lines.filter(l => !l.closed).length === 1, "one connection in the end");
	await gm.api("POST", `${base}/rolls`, {expression: "1d6", label: "Once"});
	await until(() => events.length, "the roll");
	await new Promise(resolve => setTimeout(resolve, 60));
	assert.deepEqual(events.map(e => e.label), ["Once"]);
});

test("a connection that ends just before a sync asks the table does not hold the next damage up", async t => {
	const {net, gm, player, party, hero} = await table(t);
	const {step} = player.ledger;
	// The first step of the sync is over, and the connection ends before the question goes out.
	player.ledger.step = async function (fn) {
		delete player.ledger.step;
		const result = await step.call(this, fn);
		net.lines.at(-1).close();
		await new Promise(resolve => setTimeout(resolve, 20));
		return result;
	};
	player.tables.sync(party.id, hero.id).catch(() => {});
	await until(() => net.lines.at(-1).closed, "the end of the connection");
	await until(() => !net.lines.at(-1).closed && player.tables.state(party.id) === "online", "the next connection");
	await change(gm, hero.id, d => ({...d, state: {...d.state, hp: {...d.state.hp, current: 3}}}));
	await until(async () => (await load(player, hero.id)).data.state.hp.current === 3, "the damage at the player");
});

test("a picture whose request fails comes with the next look at the party, and a new one with its event", async t => {
	const {gm, open, player, party, base, invite, hero} = await table(t);
	const portraits = ["QUJD", "QUJE"].map(part => `data:image/png;base64,${part.repeat(100)}`);
	const [first, second] = portraits.map(text => sha256(text).slice(0, 32));
	await change(player, hero.id, d => ({...d, portrait: portraits[0], picture: "portrait"}));
	await until(async () => (await gm.api("GET", base)).party.members[0].portrait === first, "the mark");
	const on = failsAt(gm, (method, path) => path.endsWith("/portrait"));
	on.fails = 1;
	const guest = open();
	const {id} = await create(guest, "Sam");
	await guest.api("POST", "/api/parties/join", {code: invite, characterId: id});
	await until(async () => {
		await guest.api("GET", base);
		return guest.picture(first);
	}, "the picture after an error");
	assert.equal(on.fails, 0);

	// Only the event names the new picture: this page does not load the party again.
	const stop = guest.events(party.id, () => {}, () => {});
	await change(player, hero.id, d => ({...d, portrait: portraits[1]}));
	await until(() => guest.picture(second), "the picture after an event");
	stop();
});

test("a backup of the DM with a newer character brings its picture and its level to the players", async t => {
	const {gm, player, party, base} = await table(t);
	const npc = await create(gm, "Guide", {levels: [{class: "fighter|tst", hp: null}, {class: "fighter|tst", hp: null}], crest: {figure: "owl"}, picture: "crest"});
	await gm.api("POST", "/api/parties/join", {partyId: party.id, characterId: npc.id});
	const file = await gm.api("GET", "/api/local/backup");
	const events = [];
	player.events(party.id, (event, data) => event === "character" && data.id === npc.id && events.push(data), () => {});
	const newer = {...file, characters: file.characters.map(c => ({...c, updatedAt: new Date(Date.now() + 60e3).toISOString(), data: {...c.data, name: `${c.data.name} II`}}))};
	await gm.api("POST", "/api/local/restore", newer);
	await until(() => events.length, "the event");
	const {name, level, look} = events.at(-1);
	assert.deepEqual([name, level, look.picture, look.crest.figure], ["Guide II", 2, "crest", "owl"]);
	assert.equal((await player.api("GET", base)).party.members.find(m => m.characterId === npc.id).level, 2);
});

/** The DM saves all to a file, loads it in another browser and opens the table there, which has a new address. */
async function moveDm ({gm, open, party}) {
	const file = await gm.api("GET", "/api/local/backup");
	gm.close();
	const next = open();
	await next.api("PUT", "/api/local/name", {name: "Gandalf"});
	await next.api("POST", "/api/local/restore", file);
	const {invite} = await next.api("POST", `/api/local/table/${party.id}`, {open: true});
	await until(async () => (await next.api("GET", `/api/local/table/${party.id}`)).state === "open", "the new table");
	return {gm: next, invite};
}

test("the DM moved to another browser: the player hears what to do, and the new table gets no member", async t => {
	const world = await table(t);
	const {player, party, base, hero} = world;
	const {gm, invite} = await moveDm(world);
	const {id} = await create(player, "Sam");
	for (const characterId of [hero.id, id]) {
		await assert.rejects(player.api("POST", "/api/parties/join", {code: invite, characterId}), e => e.status === 400 && /Leave party/.test(e.message), characterId);
	}
	assert.deepEqual((await gm.api("GET", base)).party.members, []);
	assert.deepEqual(await player.api("POST", "/api/local/invite", {code: invite}), {partyId: null, olderLink: {id: party.id, name: "Fellowship"}});

	// Nobody could ask the table: that is no "no", so the page asks again.
	const {connect} = player.tables.transport;
	player.tables.transport.connect = async () => {
		throw new Error("no way");
	};
	assert.deepEqual(await player.api("POST", "/api/local/invite", {code: invite}), {partyId: null, askAgain: true});
	player.tables.transport.connect = connect;

	// What the message says, works.
	await player.api("POST", `${base}/leave`, {characterId: hero.id});
	await player.api("POST", "/api/parties/join", {code: invite, characterId: hero.id});
	assert.deepEqual((await gm.api("GET", base)).party.members.map(m => m.characterId), [hero.id]);
});

test("a try to connect failed: the state says whether the network, the broker or the table is the reason", async t => {
	const {gm, player, party} = await table(t);
	const {connect} = player.tables.transport;
	const state = async () => (await player.api("GET", `/api/local/table/${party.id}`)).state;
	for (const [reason, expected] of [["blocked", "blocked"], ["broker", "error"], [undefined, "offline"]]) {
		player.tables.transport.connect = async () => {
			throw Object.assign(new Error("no way"), {reason});
		};
		await gm.api("POST", `/api/local/table/${party.id}`, {open: false});
		await until(async () => await state() === expected, `the state ${expected}`);
		player.tables.transport.connect = connect;
		await gm.api("POST", `/api/local/table/${party.id}`, {open: true});
		await until(async () => await state() === "online", "the next connection");
	}
});
