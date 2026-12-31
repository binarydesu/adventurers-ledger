// The sync of a character with the table of the DM: what stays and what goes when both sides change it at the same time.
import test from "node:test";
import assert from "node:assert/strict";
import {KEEP_MS} from "../../shared/character-fields.js";
import {newCharacter} from "../../shared/character.js";
import {changesToSend, dataOfTable, joinCopies, newsFromTable, readNotices, shared} from "../../client/src/backend/static/table-sync.js";
import {change, load, table, until} from "../helpers/table-pair.mjs";

/** Runs `act` once, while the next sync of the player with a change of `field` is on its way to the DM. Settles after `act`. */
function duringSync (net, field, act) {
	const line = net.lines.at(-1);
	const {send} = line;
	return new Promise((resolve, reject) => {
		line.send = text => {
			if (!text.includes('"method":"PATCH"') || !text.includes(`"field":"${field}`)) return send.call(line, text);
			line.send = send;
			act().then(() => send.call(line, text)).then(resolve, reject);
		};
	});
}

const hp = n => d => ({...d, state: {...d.state, hp: {...d.state.hp, current: n}}});
const xp = n => d => ({...d, state: {...d.state, xp: n}});
const gold = n => d => ({...d, currency: {...d.currency, gp: n}});

/** Both copies, by a function that picks what to look at. */
const both = async ({gm, player, hero}, pick) => [pick((await load(player, hero.id)).data), pick((await load(gm, hero.id)).data)];
const agree = (place, pick, value) => until(async () => (await both(place, pick)).every(v => v === value), `both sides with ${value}`);

test("the player changes the same field while the sync runs: the later value stays and reaches the table", async t => {
	const place = await table(t);
	const {net, gm, player, hero} = place;
	await change(player, hero.id, hp(9));
	await agree(place, d => d.state.hp.current, 9);
	const acted = duringSync(net, "currency/", async () => {
		await change(gm, hero.id, hp(4));
		await change(player, hero.id, hp(7));
	});
	await change(player, hero.id, gold(6));
	await acted;
	await agree(place, d => d.state.hp.current, 7);
	await agree(place, d => d.currency.gp, 6);
});

test("the player changes another field while the sync runs: the change of the DM and both of the player stay", async t => {
	const place = await table(t);
	const {net, gm, player, hero} = place;
	const acted = duringSync(net, "currency/", async () => {
		await change(gm, hero.id, hp(4));
		await change(player, hero.id, xp(50));
	});
	await change(player, hero.id, gold(6));
	await acted;
	await agree(place, d => d.state.hp.current, 4);
	await agree(place, d => d.state.xp, 50);
	await agree(place, d => d.currency.gp, 6);
});

test("an answer of the table changes only the play state, the inventory and the coins of the player", async t => {
	const place = await table(t);
	const {gm, player, hero} = place;
	const {handle} = gm.ledger;
	gm.ledger.handle = async function (user, method, path, ...rest) {
		const answer = await handle.call(this, user, method, path, ...rest);
		if (method !== "PATCH") return answer;
		const {data} = await load(player, hero.id);
		return {...answer, data: {...gold(9)(hp(3)(data)), name: "Gollum"}};
	};
	await change(player, hero.id, xp(50));
	await until(async () => (await load(player, hero.id)).data.currency.gp === 9, "the answer of the table");
	const {data} = await load(player, hero.id);
	assert.deepEqual([data.name, data.state.hp.current, data.state.xp], ["Frodo", 3, 50]);
});

test("another tab of the same browser syncs in the meantime: both tabs and the table agree", async t => {
	const place = await table(t);
	const {net, gm, player, hero, party, open} = place;
	const tab = open({db: player.db});
	const acted = duringSync(net, "currency/", async () => {
		await change(gm, hero.id, hp(4));
		await tab.tables.start();
		await until(() => tab.tables.state(party.id) === "online", "the connection of the second tab");
		await tab.tables.sync(party.id, hero.id);
	});
	await change(player, hero.id, gold(6));
	await acted;
	await player.tables.sync(party.id, hero.id);
	await agree(place, d => d.state.hp.current, 4);
	await agree(place, d => d.currency.gp, 6);
	assert.equal((await load(tab, hero.id)).data.state.hp.current, 4);
});

test("a change of the player that lost against a newer one gives one notice, and the page reads it once", async t => {
	const place = await table(t);
	const {gm, player, hero, party} = place;
	const {version, data} = await load(player, hero.id);
	player.tables.retryAfter = [0.3];
	await gm.api("POST", `/api/local/table/${party.id}`, {open: false});
	await until(() => player.tables.state(party.id) !== "online", "the end of the connection");
	// The change of the player is a minute older than the one of the DM.
	const changes = [{field: "state.hp.current", old: data.state.hp.current, value: 8, age: 60_000}];
	await player.api("PATCH", `/api/characters/${hero.id}`, {sender: "senderofthetest", version, changes});
	await change(gm, hero.id, hp(2));
	await gm.api("POST", `/api/local/table/${party.id}`, {open: true});
	await agree(place, d => d.state.hp.current, 2);
	const {notices} = await player.api("POST", `/api/local/notices/${hero.id}`);
	assert.deepEqual(notices.map(n => [n.field, n.kept, n.lost, n.value]), [["state.hp.current", true, 8, 2]]);
	assert.deepEqual((await player.api("POST", `/api/local/notices/${hero.id}`)).notices, []);
});

// ----------------------------------------------------------------------------------------------------
// The functions of the sync alone (table-sync.js)

const NOW = Date.parse("2026-01-01T00:00:00Z");
const base = (more = {}) => ({...newCharacter({name: "Frodo"}), ...more});
const knownOf = (data, more = {}) => ({version: 3, theirs: shared(data), mine: shared(data), ...more});
const fieldsOf = list => list.map(c => c.field);
const levels = n => d => ({...d, levels: Array.from({length: n}, () => ({class: "fighter|tst", hp: null}))});

test("the changes for the table: with their age, without the private journal", () => {
	const data = base();
	const doc = {data: {...hp(4)(xp(50)(data)), journal: [{id: "journal1", title: "Secret"}]}, times: {"state.xp": [NOW - 2000, 1]}};
	const {changes, unknown} = changesToSend({known: knownOf(data), doc, now: NOW, older: false});
	assert.deepEqual(fieldsOf(changes).sort(), ["state.hp.current", "state.xp"]);
	assert.equal(changes.find(c => c.field === "state.xp").age, 2000);
	assert.ok(changes.find(c => c.field === "state.hp.current").age > KEEP_MS, "a change without a time is older than the history");
	assert.deepEqual(unknown, []);
});

test("the changes for an older table: the new fields wait", () => {
	const data = base();
	const doc = {data: hp(4)({...data, state: {...data.state, modes: {"armor model": "guardian"}}})};
	const {changes, unknown} = changesToSend({known: knownOf(data), doc, now: NOW, older: true});
	assert.deepEqual(fieldsOf(changes), ["state.hp.current"]);
	assert.deepEqual(fieldsOf(unknown), ["state.modes/armor model"]);
	const {entry} = syncOnce({known: knownOf(data), sent: doc.data, older: true});
	assert.equal(entry.mine.state.modes?.["armor model"], undefined, "the next sync tries it again");
	assert.equal(entry.mine.state.hp.current, 4);
});

test("the notices of the table: only about own changes, and only plain values", () => {
	const changes = [{field: "state.xp"}, {field: "inventory/rope0001"}];
	const list = [
		{field: "state.xp", kept: "yes", rule: "nonsense", lost: "x".repeat(200), value: {evil: true}},
		{field: "inventory/rope0001", kept: true, rule: "locked", lost: {qty: 2, name: "Rope"}, value: 1},
		{field: "name", kept: true}, null,
	];
	assert.deepEqual(readNotices(list, changes), [
		{field: "state.xp", kept: false, lost: "x".repeat(100), value: null},
		{field: "inventory/rope0001", kept: true, lost: {qty: 2}, value: 1, rule: "locked"},
	]);
	assert.deepEqual(readNotices("nonsense", changes), []);
});

/** One sync without a table. `there`: the data that the table answers with. */
function syncOnce ({known, sent, latest = sent, there, notices = [], older = false, summary = {level: 1, hpMax: 10}, waiting = []}) {
	const [sentDoc, latestDoc] = [sent, latest].map(data => ({id: "hero0001", version: 7, summary: {level: 5, hpMax: 40}, data}));
	const {changes, unknown} = changesToSend({known, doc: sentDoc, now: NOW, older});
	const theirs = dataOfTable({known, changes, data: there});
	const found = newsFromTable({known, sent, latest, changes, theirs, notices});
	return {found, ...joinCopies({sent: sentDoc, latest: latestDoc, unknown, found, now: NOW, waiting, table: {version: 4, theirs, notices, summary}})};
}

test("nothing new at the table: the own document stays as it is, and the table has the own changes", () => {
	const data = base();
	const {found, saved, entry} = syncOnce({known: knownOf(data), sent: hp(4)(data)});
	assert.deepEqual(found, {news: [], unseen: [], refused: null});
	assert.equal(saved, null);
	assert.deepEqual([entry.version, entry.mine.state.hp.current, entry.theirs.state.hp.current], [4, 4, 4]);
	assert.equal("unseen" in entry, false);
});

test("a change of the table on a field that the player changed again waits for the next sync", () => {
	const data = hp(9)(base());
	const first = syncOnce({known: knownOf(data), sent: data, latest: hp(7)(data), there: xp(50)(hp(4)(data))});
	assert.deepEqual(fieldsOf(first.found.news), ["state.xp"]);
	assert.deepEqual(first.entry.unseen, [{field: "state.hp.current", value: 9}]);
	assert.deepEqual([first.saved.data.state.hp.current, first.saved.data.state.xp, first.saved.version], [7, 50, 8]);
	// The player takes the change back. The next sync brings the value of the table.
	const next = syncOnce({known: first.entry, sent: hp(9)(first.saved.data)});
	assert.equal(next.saved.data.state.hp.current, 4);
	assert.equal("unseen" in next.entry, false);
});

test("levels that the rule of the party refused go back, with the summary of the table", () => {
	const data = levels(1)(base());
	const notices = [{field: "levels", kept: true, rule: "locked", lost: null, value: null}];
	const {saved, entry} = syncOnce({known: knownOf(data), sent: levels(3)(data), there: data, notices});
	assert.deepEqual([saved.data.levels.length, saved.summary.level, entry.mine.levels.length], [1, 1, 1]);
	assert.deepEqual(entry.notices, notices);
	// The player changed the levels again in the meantime: they stay, and the next sync asks for them.
	const again = syncOnce({known: knownOf(data), sent: levels(3)(data), latest: levels(2)(data), there: data, notices});
	assert.deepEqual([again.saved.data.levels.length, again.saved.summary.level, again.entry.mine.levels.length], [2, 5, 1]);
});

test("the notices that no page read yet stay, up to 20", () => {
	const data = base();
	const waiting = Array.from({length: 20}, (_, i) => ({field: `old${i}`}));
	const notices = [{field: "state.hp.current", kept: true, lost: 4, value: 2}];
	const {entry} = syncOnce({known: knownOf(data), sent: hp(4)(data), there: hp(2)(data), notices, waiting});
	assert.deepEqual([entry.notices.length, entry.notices[0].field, entry.notices.at(-1)], [20, "old1", notices[0]]);
});
