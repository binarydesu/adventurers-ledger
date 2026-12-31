// The sync of a character with the table of the DM: what stays and what goes when both sides change it at the same time.
import test from "node:test";
import assert from "node:assert/strict";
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
