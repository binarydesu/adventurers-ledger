// A sidekick that the DM shares, in the editions without a server: what goes over the direct connection to the players at
// the table, and what the page of a player takes from a DM whom nobody can check.
import {test} from "node:test";
import assert from "node:assert/strict";
import {create, fails, keyOf, rawClient, table, until} from "../helpers/table-pair.mjs";
import {readAnswer, readEvent} from "../../client/src/backend/static/answers.js";
import {STAT_LIMITS} from "../../shared/monster-stat.js";
import {addCombatants, newSidekick} from "../../shared/initiative.js";

const SECRETS = ["Mira", "MIRA", "Mole", "murderer", "Tunnel Rat", "secretbook", "lamp|key", "playersName", "sharedWith", "ownerId", "parties\":[{\"id"];
const npc = partyId => ({
	name: "Mira the Mole", playersName: "Hooded figure", note: "She is the murderer", from: {key: "tunnel rat|secretbook", name: "Tunnel Rat"}, token: "bestiary/tokens/T/Mira.webp",
	dex: 16, ac: [15], hp: {average: 20}, own: ["hp"],
	trait: [{name: "Mira's Luck", entries: ["Lucky.", {type: "list", items: [{type: "list", items: ["MIRA the mole again"]}]}, {type: "table", colLabels: ["Mole"], rows: [["The Tunnel Rat"]]}]}],
	action: [{name: "Mole Stab", attack: {kind: "mw", toHit: 5, reach: 5, target: "one enemy of Mira", damage: [{dice: "1d6 + 3", type: "piercing"}]}}],
	sidekick: {class: {key: "lamp|key", name: "Lamp Bearer"}, levels: [{hp: 4}], parties: [{id: partyId}]},
});

/** A table with two players and a sidekick of the DM. `events.<who>` has the live events of a player. */
async function withSidekick (t) {
	const all = await table(t);
	const {gm, player, net, party, invite, base, open} = all;
	const second = open();
	const hero = await create(second, "Sam");
	await second.api("POST", "/api/parties/join", {code: invite, characterId: hero.id, name: "Sean"});
	const events = {player: [], second: []};
	for (const [who, app] of [["player", player], ["second", second]]) t.after(app.events(party.id, (name, data) => name === "sidekicks" && events[who].push(data), () => {}));
	const made = (await gm.api("POST", "/api/npcs", {data: npc(party.id)})).npc;
	const url = `${base}/sidekicks/${made.id}`;
	let from = net.answered.length;
	return {
		...all, second, secondHero: hero, made, url, events,
		list: async app => (await app.api("GET", `${base}/sidekicks`)).sidekicks,
		share: sharedWith => gm.api("PUT", url, {sharedWith}),
		sent: () => {
			const text = net.answered.slice(from).join("\n");
			from = net.answered.length;
			return text;
		},
	};
}
const hides = (text, words = SECRETS) => {
	for (const word of words) assert.ok(!text.includes(word), word);
};

test("at the table, a player gets a sidekick only while the DM shares it, and without anything hidden", async t => {
	const {gm, player, second, made, url, events, list, share, sent, base, net} = await withSidekick(t);
	const {members} = (await gm.api("GET", base)).party;
	const elijah = members.find(m => m.name === "Frodo").userId;
	await gm.api("POST", `${url}/hp`, {kind: "damage", n: 1});
	assert.deepEqual([await list(player), await list(second)], [[], []]);
	for (const part of ["", "/log", "/notes", "/clocks", "/treasury", "/initiative"]) await player.api("GET", base + part);
	hides(sent(), [...SECRETS, made.id, "Hooded", "Lamp Bearer"]);
	await fails(player.api("POST", `${url}/hp`, {kind: "damage", n: 1}), 404);

	await share(elijah);
	await until(() => events.player.length, "the card");
	const [card] = await list(player);
	assert.deepEqual(events.player.at(-1), {op: "upsert", sidekick: card});
	assert.deepEqual([card.name, card.token, card.ac, card.hp, card.hpMax, card.sidekick], ["Hooded figure", null, 15, 19, 20, {name: "Lamp Bearer", level: 1}]);
	assert.deepEqual([card.stat.traits[0].name, card.stat.traits[0].entries[1].items[0].items[0], card.stat.traits[0].entries[2].rows[0][0], card.stat.actions[0].name], ["Hooded figure's Luck", "Hooded figure again", "The Hooded figure", "Hooded figure Stab"]);
	assert.deepEqual([await list(second), events.second], [[], []]);
	const text = sent();
	assert.ok(text.includes("Hooded figure Stab"), "the test sees what the table sends");
	hides(text);

	assert.equal((await player.api("POST", `${url}/hp`, {kind: "damage", n: 4})).sidekick.hp, 15);
	await until(() => events.player.at(-1).sidekick?.hp === 15, "the hit points");
	assert.deepEqual([(await list(gm))[0].hp, events.second], [15, []]);
	await fails(player.api("PUT", url, {sharedWith: "all"}), 403);
	// Requests that the page of a player never sends.
	const {code, user, key} = keyOf(second);
	const raw = await rawClient(net, code, {mode: "player", user, key});
	const ask = async (method, path, body) => {
		const {status, body: data} = await raw.ask(method, path, body);
		return [status, data];
	};
	for (const [method, id, body] of [["GET", id => `/api/npcs/${id}`], ["POST", id => `${base}/sidekicks/${id}/hp`, {kind: "set", n: 1}], ["POST", id => `${base}/sidekicks/${id}/hp`, {}], ["GET", id => `${base}/sidekicks/${id}`]]) {
		const missing = await ask(method, id("doesnotexist0"), body);
		assert.equal(missing[0], 404);
		assert.deepEqual(await ask(method, id(made.id), body), missing, "a hidden one is like one that does not exist");
	}
	assert.equal((await ask("GET", "/api/npcs"))[0], 404);
	assert.deepEqual((await ask("GET", `${base}/sidekicks`))[1], {sidekicks: []});
	assert.equal((await list(gm))[0].hp, 15);
});

test("at the table, the access ends at once, and the browser of the player keeps no copy", async t => {
	const {gm, player, second, made, url, events, list, share, base, party, hero} = await withSidekick(t);
	const save = async more => {
		const {npc: now} = await gm.api("GET", `/api/npcs/${made.id}`);
		return gm.api("PUT", `/api/npcs/${made.id}`, {version: now.version, data: {...now.data, ...more}});
	};
	const copy = () => JSON.stringify([...player.db.rows.values()]).includes("Hooded figure");
	for (const end of [() => share(null), () => save({sidekick: null}), () => share(null)]) {
		await save({sidekick: npc(party.id).sidekick});
		await share("all");
		await until(() => events.player.at(-1)?.op === "upsert" && events.second.at(-1)?.op === "upsert", "the card");
		assert.equal((await list(player)).length, 1);
		await until(copy, "the copy for the time without the table");
		await end();
		await until(() => events.player.at(-1).op === "delete" && events.second.at(-1).op === "delete", "the end");
		assert.deepEqual(events.player.at(-1), {op: "delete", id: made.id});
		await fails(player.api("POST", `${url}/hp`, {kind: "damage", n: 1}), 404);
		await until(() => !copy(), "no copy");
	}
	const {members} = (await gm.api("GET", base)).party;
	await share(members.find(m => m.name === "Frodo").userId);
	await until(() => events.player.at(-1).op === "upsert", "the card");
	const before = events.player.length;
	await gm.api("POST", `${base}/leave`, {characterId: hero.id});
	await gm.api("POST", `${url}/hp`, {kind: "damage", n: 1});
	assert.equal((await list(gm))[0].sharedWith, null);
	await assert.rejects(player.api("GET", `${base}/sidekicks`));
	assert.equal(events.player.slice(before).filter(e => e.op === "upsert").length, 0);
});

test("without the table, the player reads the last card and cannot change it", async t => {
	const {gm, player, url, list, share, party} = await withSidekick(t);
	await share("all");
	assert.equal((await list(player))[0].hp, 20);
	await gm.api("POST", `/api/local/table/${party.id}`, {open: false});
	await until(() => player.api("POST", `${url}/hp`, {kind: "heal", n: 0}).then(() => false, () => true), "the end of the table");
	const [card] = await list(player);
	assert.deepEqual([card.name, card.stat.actions[0].name], ["Hooded figure", "Hooded figure Stab"]);
});

test("the file of the DM has the shares with all players and the hit points, but no share with one player", async t => {
	const {gm, url, share, base} = await withSidekick(t);
	await gm.api("POST", `${url}/hp`, {kind: "damage", n: 3});
	await share("all");
	const shares = async () => (await gm.api("GET", "/api/local/backup")).parties.map(p => p.sidekicks.map(x => [x.sharedWith, x.hp]));
	assert.deepEqual(await shares(), [[["all", 17]]]);
	const {members} = (await gm.api("GET", base)).party;
	await share(members.find(m => m.name === "Frodo").userId);
	assert.deepEqual(await shares(), [[[null, 17]]]);
});

test("the page of a player builds each field of a card again", () => {
	const good = {
		id: "aaaaaaaaaaaa", version: 2, name: "Hooded figure", token: null, ac: 15, hp: 7, hpMax: 20, init: 3, sidekick: {name: "Lamp Bearer", level: 2},
		stat: {name: "Hooded figure", size: "Medium", type: "humanoid", abil: [10, 16, 10, 10, 10, 10], ac: 15, acText: "15", hp: 20, saves: [["dex", "+5"]], skills: [], senses: "", languages: "Common", speed: {walk: 30}, speedText: "30 ft.", traits: [{name: "Luck", entries: ["x"]}], actions: [], bonus: [], reactions: [], legendary: []},
	};
	const read = card => readAnswer({sidekicks: [card]}).sidekicks[0];
	const evil = {...good, note: "secret", __proto__x: 1, onclick: "x", version: "9", name: {toString: 1}, token: "javascript:alert(1)", ac: "15", hp: 1e9, init: NaN, sidekick: "x", stat: {
		...good.stat, evil: 1, type: {html: "<script>"}, abil: [1e9, "x", null], saves: [["a"], [{}, {}], 5, ["dex", "+5"]], hp: -4, cr: {}, crNum: "x", speed: "fast", source: "x", k: "goblin|x", sidekick: {name: [], level: 99},
		traits: [null, {name: 5}, {name: "T", evil: 1, entries: [{type: "script", name: "x"}, {type: "list", style: "x\" onload=", items: ["ok", {type: "item", name: "n", entry: "e", onclick: "x"}]}, 5, null]}],
	}};
	const seen = read(evil);
	assert.deepEqual(Object.keys(seen).sort(), Object.keys(good).sort());
	assert.deepEqual([seen.version, seen.token, seen.ac, seen.hp, seen.hpMax, seen.init, seen.sidekick], [0, null, null, 0, 20, 0, {name: "?", level: 1}]);
	assert.equal(typeof seen.name, "string");
	assert.deepEqual([seen.stat.type, seen.stat.abil, seen.stat.saves, seen.stat.cr, seen.stat.crNum, seen.stat.k, seen.stat.source, seen.stat.speed.walk], ["", [99, 10, 10, 10, 10, 10], [["dex", "+5"]], null, 0, null, "", 0]);
	assert.deepEqual(seen.stat.traits, [{name: "T", entries: [{type: "list", items: ["ok", {type: "item", name: "n", entry: "e"}]}, 5]}]);
	assert.ok(!/evil|onclick|onload|secret/.test(JSON.stringify(seen)));
	assert.deepEqual(readEvent("sidekicks", {op: "upsert", sidekick: evil}), {op: "upsert", sidekick: seen});
	assert.deepEqual(readEvent("sidekicks", {op: "delete", id: good.id, name: "x"}), {op: "delete", id: good.id});
	for (const bad of [{op: "delete", id: "../x"}, {op: "delete"}, {op: "upsert"}, {op: "upsert", sidekick: {...good, stat: null}}, {op: "upsert", sidekick: {...good, id: 5}}, {}]) assert.equal(readEvent("sidekicks", bad), null, JSON.stringify(bad));
	for (const bad of [null, 5, "x", {}, {...good, stat: {}}, {...good, stat: "x"}]) assert.deepEqual(readAnswer({sidekicks: [bad]}).sidekicks, []);
	assert.deepEqual(readAnswer({sidekicks: "x"}).sidekicks, []);
	const long = "x".repeat(STAT_LIMITS.string * 3);
	assert.ok(JSON.stringify(read({...good, name: long, stat: {...good.stat, languages: long.repeat(9), traits: Array.from({length: 500}, () => ({name: long, entries: Array.from({length: 500}, () => long)}))}})).length < 200_000);
});

test("at the table, the fight has the hit points of a shared sidekick, and the player sends its initiative", async t => {
	const {gm, player, second, made, url, list, share, sent, base} = await withSidekick(t);
	const {members} = (await gm.api("GET", base)).party;
	await share(members.find(m => m.name === "Frodo").userId);
	const [card] = await list(gm);
	await gm.api("PUT", `${base}/initiative`, {initiative: addCombatants({round: 1, turn: 0, started: false, combatants: []}, [newSidekick(card, () => "combat000001")])});
	const row = async app => (await app.api("GET", `${base}/initiative`)).initiative.combatants[0];
	await player.api("POST", `${url}/hp`, {kind: "damage", n: 13});
	assert.deepEqual(await row(player), {id: "combat000001", kind: "npc", name: "Hooded figure", init: null, conditions: [], hidden: false, token: null, status: "bloodied", sidekickId: made.id, hp: 7, hpMax: 20});
	hides(sent());
	assert.deepEqual(await row(second), {id: "combat000001", kind: "npc", name: "Hooded figure", init: null, conditions: [], hidden: false, token: null, status: "bloodied"});
	await fails(second.api("POST", `${base}/initiative/submit`, {sidekickId: made.id, value: 3}), 404);
	await player.api("POST", `${base}/initiative/submit`, {sidekickId: made.id, value: 14});
	assert.equal((await row(gm)).init, 14);
});

test("the page of a player checks the hit points in a list from a DM whom nobody can check", () => {
	const read = c => readAnswer({initiative: {combatants: [{id: "combat000001", kind: "npc", name: "x", ...c}]}}).initiative.combatants[0];
	assert.deepEqual(["sidekickId", "hp", "hpMax"].filter(k => k in read({hp: 5, hpMax: 9, npcId: "aaaaaaaaaaaa", sidekick: true})), []);
	const seen = read({sidekickId: "aaaaaaaaaaaa", hp: 900, hpMax: 9, npcId: "aaaaaaaaaaaa"});
	assert.deepEqual([seen.sidekickId, seen.hp, seen.hpMax, "npcId" in seen], ["aaaaaaaaaaaa", 0, 9, false]);
	assert.equal(read({sidekickId: "../x", hp: 1, hpMax: 2}).sidekickId, undefined);
	assert.deepEqual([read({sidekickId: "aaaaaaaaaaaa", hp: "<b>", hpMax: {}}).hp, read({sidekickId: "aaaaaaaaaaaa"}).hpMax], [null, null]);
});

test("a file that takes the sidekick from the party ends the share, and the fight keeps the last hit points", async t => {
	const {gm, player, made, url, list, share, sent, base, events} = await withSidekick(t);
	await share("all");
	const [card] = await list(gm);
	await gm.api("PUT", `${base}/initiative`, {initiative: addCombatants({round: 1, turn: 0, started: false, combatants: []}, [newSidekick(card, () => "combat000001")])});
	await player.api("POST", `${url}/hp`, {kind: "damage", n: 13});
	const file = structuredClone(await gm.api("GET", "/api/local/backup"));
	delete file.parties;
	file.npcs[0].updatedAt = new Date(Date.now() + 86400e3).toISOString();
	file.npcs[0].data.sidekick = null;
	sent();
	assert.equal((await gm.api("POST", "/api/local/restore", file)).npcs.updated, 1);
	await until(() => events.player.at(-1).op === "delete", "the end of the share");
	const [c] = (await gm.api("GET", `${base}/initiative`)).initiative.combatants;
	assert.deepEqual([c.sidekick, c.hp, c.hpMax, c.token], [undefined, 7, 20, null]);
	await player.api("GET", `${base}/initiative`);
	hides(sent());
	// When it travels again, the players do not have it back.
	const {npc: now} = await gm.api("GET", `/api/npcs/${made.id}`);
	await gm.api("PUT", `/api/npcs/${made.id}`, {version: now.version, data: {...now.data, sidekick: made.data.sidekick}});
	assert.deepEqual(await list(player), []);
});
