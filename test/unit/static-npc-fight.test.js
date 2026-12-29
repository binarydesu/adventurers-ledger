// An NPC in a fight in the editions without a server: what goes over the direct connection to a player at the table.
import {test} from "node:test";
import assert from "node:assert/strict";
import {keyOf, rawClient, table, until} from "../helpers/table-pair.mjs";
import {newMonsters, npcFields} from "../../shared/initiative.js";

const npc = {name: "Mira the Mole", note: "She is the murderer", dex: 16, ac: [15], hp: {average: 22}, action: [{name: "Secret stab", entries: ["{@damage 1d6}"]}]};
let n = 0;
/** Combatants from a row in the list of the NPCs, as the pages of the DM make them. */
const add = (row, count = 1) => newMonsters([], row.name, count, npcFields(row), {group: false, roll: () => 12, newId: () => `combat${String(++n).padStart(8, "0")}`});

/** A table with one NPC of the DM. `sent()` is all that the DM sent to a player since the last call. */
async function withNpc (t, more = {}) {
	const all = await table(t);
	const {gm, player, net, base} = all;
	const made = (await gm.api("POST", "/api/npcs", {data: {...npc, ...more}})).npc;
	const [row] = (await gm.api("GET", "/api/npcs")).npcs;
	const events = [];
	t.after(player.events(base.split("/").pop(), (name, data) => name === "initiative" && events.push(data), () => {}));
	const {code, user, key} = keyOf(player);
	const raw = await rawClient(net, code, {mode: "player", user, key});
	let from = net.answered.length;
	const view = async (part = "/initiative") => (await player.api("GET", base + part));
	return {
		...all, made, row, raw, view,
		/** The DM saves a list, and the player gets the live event. */
		save: async initiative => {
			const before = events.length;
			const res = await gm.api("PUT", `${base}/initiative`, {initiative});
			await until(() => events.length > before, "the live update");
			return {saved: res.initiative, live: events.at(-1)};
		},
		sent: () => {
			const text = net.answered.slice(from).join("\n");
			from = net.answered.length;
			return text;
		},
	};
}

test("the player at the table gets no id, no stat block and no note of an NPC in the fight", async t => {
	const {gm, made, row, raw, view, save, sent, base} = await withNpc(t);
	await gm.api("POST", `${base}/encounters`, {name: "Ambush", monsters: [{npcId: made.id, name: row.name, cr: null, count: 1}]});
	const [first, second, third] = add(row, 3);
	const {saved, live} = await save({started: true, combatants: [first], waiting: [{...second, name: "Reserve", arrives: 5}], removed: [{id: third.id, name: "Gone"}], usedNames: ["Mira the Mole 3", "Left early"]});
	assert.deepEqual([saved.combatants[0].npcId, saved.waiting[0].npcId, saved.combatants[0].hp], [made.id, made.id, 22]);
	for (const list of [live, (await view()).initiative, (await raw.ask("GET", `${base}/initiative`)).body?.initiative].filter(Boolean)) assert.deepEqual(list.combatants.map(c => [c.name, "npcId" in c, "ac" in c]), [["Mira the Mole 1", false, false]]);
	for (const path of [`/api/npcs/${made.id}`, `/api/npcs/${made.id}/encounters`, `${base}/encounters`]) assert.ok((await raw.ask("GET", path)).status >= 400, path);
	for (const part of ["", "/log", "/notes", "/clocks", "/treasury"]) await view(part);
	const text = sent();
	assert.ok(text.includes("Mira the Mole 1"), "the test sees what the table sends");
	for (const secret of [made.id, "npcId", "murderer", "Secret stab", "Reserve", "Gone", "Ambush", "usedNames", "Mole 3", "Left early"]) assert.ok(!text.includes(secret), secret);
});

test("the player at the table gets the real name only after the click of the DM", async t => {
	const {row, view, save, sent, made} = await withNpc(t, {playersName: "Hooded figure", token: "bestiary/tokens/T/Mira.webp"});
	const [a, b] = add(row, 2);
	const names = list => list.combatants.map(c => [c.name, c.token]);
	const secret = [["Hooded figure 1", null], ["Hooded figure 2", null]];
	const hidden = () => {
		const text = sent();
		assert.ok(text.includes("Hooded figure 1"), "the test sees what the table sends");
		for (const word of [made.id, "npcId", "playersName", "revealed", "Mira", "Mole", "murderer"]) assert.ok(!text.includes(word), word);
	};
	assert.deepEqual(names((await save({started: true, combatants: [a, b]})).live), secret);
	assert.deepEqual(names((await view()).initiative), secret);
	hidden();
	const shown = [["Mira the Mole 1", "bestiary/tokens/T/Mira.webp"], ["Hooded figure 2", null]];
	assert.deepEqual(names((await save({started: true, combatants: [{...a, revealed: true}, b]})).live), shown);
	assert.deepEqual(names((await view()).initiative), shown);
	assert.ok(!/playersName|revealed|Mole 2/.test(sent()));
	assert.deepEqual(names((await save({started: true, combatants: [a, b]})).live), secret);
	await view();
	hidden();
});

test("the player at the table gets the picture of an NPC when its address does not tell the real name", async t => {
	const {row, save} = await withNpc(t, {playersName: "Hooded figure", token: "bestiary/tokens/T/Noble.webp"});
	assert.deepEqual((await save({combatants: add(row)})).live.combatants.map(c => [c.name, c.token]), [["Hooded figure", "bestiary/tokens/T/Noble.webp"]]);
});
