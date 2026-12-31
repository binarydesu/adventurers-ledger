// The table of a DM sends answers and live events to the players, and answers.js builds each of them again field by
// field. A field that it does not name never reaches the pages of the players. This test fills a party with everything
// that the table can tell, and compares what goes over the line with what the page gets from it.
import {test} from "node:test";
import assert from "node:assert/strict";
import {addCombatants, addWaiting, newSidekick, startFight} from "../../shared/initiative.js";
import {readAnswer, readCharacter, readEvent, readInvitedId, readInvitedParty, readSourceOffer} from "../../client/src/backend/static/answers.js";
import {fullCharacter, fullState} from "../helpers/full-character.mjs";
import {change, keyOf, rawClient, table, until} from "../helpers/table-pair.mjs";

const TOKEN = "bestiary/tokens/TST/Wolf.webp";
const mark = {id: "mark0001", mastery: "vex|tst", until: "end", by: "Boss", byId: "boss0001"};
const summary = {
	level: 5, classes: "Wizard 5", species: "Elf", hpMax: 30, ac: 14, passivePerception: 12, passiveInsight: 11, passiveInvestigation: 13,
	initiative: 2, initiativeDice: "1d8", speed: 30, spellDc: 15, more: {hon: 12}, pending: 1, slots: [4, 3, 2], pact: {level: 1, count: 1},
	resources: [{name: "Luck", max: 3, used: 1}],
};
const action = [{name: "Bite", entries: ["Teeth."]}];
const sharing = {
	kind: () => "url", offer: async () => ({kind: "url", url: "https://data.example/", images: "https://img.example/", brews: [{id: 1, name: "Brew", size: 10}]}),
	brew: async () => null,
};

/**
 * What the player does not get on purpose. A path has "*" in the place of an index. A new entry needs its reason here.
 */
const LEFT_OUT = [
	// Only the page of the DM compares a player with the DM, and no page shows when a party started.
	"answer.party.dmId", "answer.party.createdAt",
	// A line of the history shows the name of the character.
	"answer.treasury.history.*.characterId", "event.treasury.history.*.characterId",
	// The app of the player sets both itself: the party that it asked, and no free level for a character of another player.
	"character.partyId", "character.levelReady",
];

const EVENTS = ["party", "signal", "character", "treasury", "roll", "notes", "clocks", "sidekicks", "initiative"];

/** A party with at least one of everything, and a line to the table as the player. */
async function filled (t) {
	const all = await table(t, {sharing});
	const {gm, player, net, party, base, hero} = all;
	const must = (method, path, body) => gm.api(method, path, body);
	const look = {picture: "crest", crest: {figure: "owl"}, avatar: {hat: "crown"}};
	const data = {...fullCharacter, name: "Hired Hand", ruleset: "2024", state: fullState, ...look};
	const other = (await must("POST", "/api/characters", {data, summary})).character;
	await must("POST", "/api/parties/join", {partyId: party.id, characterId: other.id});
	await must("PUT", base, {
		variants: {spells: "points", honor: "on"}, playersAddItems: false, leveling: {mode: "xp", averageHp: true, steps: Array.from({length: 20}, (_, i) => i * 100)},
		sourcePolicy: {mode: "whitelist", list: ["TST"]},
	});
	await must("POST", `${base}/levels`, {levels: {[hero.id]: 3}});

	const {code, user, key} = keyOf(player);
	const raw = await rawClient(net, code, {mode: "player", user, key});

	await change(player, hero.id, d => ({...d, state: fullState, companions: fullCharacter.companions, effects: fullCharacter.effects,
		inventory: fullCharacter.inventory, customResources: fullCharacter.customResources}));
	await until(async () => (await must("GET", base)).party.members.some(m => m.characterId === hero.id && m.state.wildShape), "the state at the table");

	// Each of these also sends a live event.
	await must("POST", `${base}/signal`, {kind: "short"});
	await must("POST", `${base}/xp`, {awards: {[hero.id]: 50}});
	await must("POST", `${base}/treasury/coins`, {delta: {cp: 9, sp: 9, ep: 9, gp: 90, pp: 9}});
	const item = async body => (await must("POST", `${base}/treasury/items`, body)).item;
	const scroll = await item({name: "Scroll", qty: 2, note: "old", key: "scroll|tst", spell: "bolt|tst", renamed: true, ownWeight: 2, used: 1});
	await item({name: "Blade", variant: "+1|tst", base: "sword|tst"});
	await item({name: "Wand", weight: 3, used: 1, rules: {attack: 1, attune: true, charges: 5, recharge: "dawn", regain: "1d4", extra: [{dice: "1d6", type: "fire"}], resist: ["fire"], abilities: {str: {set: 19}}}});
	await must("PATCH", `${base}/treasury/items/${scroll.id}`, {note: "new"});
	const gone = await item({name: "Junk"});
	await must("DELETE", `${base}/treasury/items/${gone.id}`);
	await must("POST", `${base}/treasury/claim`, {characterId: other.id, itemId: scroll.id, qty: 1});
	await must("POST", `${base}/treasury/claim`, {characterId: other.id, coins: {gp: 1}});
	await must("POST", `${base}/treasury/split`);
	const loot = (await must("POST", `${base}/loot`, {name: "Hoard", coins: {gp: 3}, entries: [{name: "Sack", contents: [{name: "Coin"}]}]})).drops[0];
	await must("POST", `${base}/loot/${loot.id}/release`, {version: loot.version, coins: true});
	const ring = (await must("GET", `${base}/loot`)).drops[0];
	await must("POST", `${base}/loot/${ring.id}/release`, {version: ring.version});
	await player.api("POST", `${base}/rolls`, {expression: "1d20", label: "Save", kind: "save", characterId: hero.id, lines: [{min: 1, max: 20, text: "A line"}]});

	const roll = (await must("POST", `${base}/rolls`, {expression: "2d20kh1+3", label: "Stealth", kind: "check", characterId: other.id, mode: "advantage", lines: []})).roll;
	await must("POST", `${base}/rolls`, {expression: "1d6", asName: "Somebody", kind: "other", lines: [{min: 1, max: 6, text: "A line"}]});

	await must("POST", `${base}/notes`, {date: "Day 1", title: "Note", text: "Text", visible: true});
	await must("POST", `${base}/clocks`, {name: "Doom", steps: 6, visible: true});
	await player.api("GET", base);

	const made = (await must("POST", "/api/npcs", {data: {
		name: "Kick", playersName: "Stranger", token: TOKEN, ac: [13], hp: {average: 20, formula: "3d8 + 6"}, own: ["hp"], dex: 14, cr: "2", trait: action, action, bonus: action, reaction: action, legendary: action,
		sidekick: {class: {key: "helper|tst", name: "Helper"}, levels: [{hp: 4}], parties: [{id: party.id}]},
	}})).npc;
	await must("PUT", `${base}/sidekicks/${made.id}`, {sharedWith: "all"});
	await must("POST", `${base}/sidekicks/${made.id}/hp`, {kind: "damage", n: 6});
	await must("POST", `${base}/sidekicks/${made.id}/hp`, {kind: "temp", n: 4});
	const card = (await must("GET", `${base}/sidekicks`)).sidekicks[0];
	const figure = (id, more) => ({id, kind: "npc", name: id, init: 10, initBonus: 1, conditions: ["prone|tst"], hidden: false, hpMax: 20, hp: 8, tempHp: 2, ac: 12, token: TOKEN, ...more});
	const list = startFight({round: 1, turn: 0, started: false, combatants: []});
	await must("PUT", `${base}/initiative`, {initiative: addWaiting(addCombatants(list, [
		figure("boss0001", {group: "group001"}), figure("wolf0001", {masteryMarks: [mark], playersName: "Beast", revealed: true}),
		{...newSidekick(card, () => "kick0001"), init: 15},
		{id: "hero0001", kind: "pc", name: "Frodo", init: 5, initBonus: 2, conditions: [], hidden: false, note: "n", characterId: hero.id},
		{id: "guest001", kind: "pc", name: "Guest", init: 3, initBonus: 0, conditions: ["prone|tst"], hidden: false, masteryMarks: [mark]},
	]), [])});
	await must("PUT", base, {name: "Fellowship"});
	await until(() => EVENTS.every(name => raw.events.some(e => e.event === name)), "one live event of each kind");
	return {...all, raw, other, roll, card: made};
}

/** Everything that the table sends to the player, with what the app reads it with: [{name, sent, read}]. */
async function samples (t) {
	const {raw, base, other, card} = await filled(t);
	const ask = async (method, path) => {
		const {status, body} = await raw.ask(method, path);
		assert.equal(status, undefined, `${method} ${path}`);
		return body;
	};
	const out = [];
	const add = (name, sent, read) => out.push({name, sent, read});
	for (const path of ["", "/treasury", "/log", "/notes", "/clocks", "/sidekicks", "/initiative"]) add("answer", await ask("GET", base + path), readAnswer);
	add("answer", await raw.ask("POST", `${base}/sidekicks/${card.id}/hp`, {kind: "heal", n: 1}).then(a => a.body), readAnswer);
	add("answer", await raw.ask("POST", `${base}/rolls`, {expression: "1d20", kind: "save", lines: []}).then(a => a.body), readAnswer);
	add("character", (await ask("GET", `/api/characters/${other.id}`)).character, c => readCharacter(c, other.id, "party001"));
	const {party} = await ask("POST", "/table/party");
	add("invited", party, p => ({...readInvitedParty(p), id: readInvitedId(p)}));
	add("source", (await ask("POST", "/table/source")).source, readSourceOffer);
	for (const {event, data} of raw.events) add(`event.${event}`, data, d => readEvent(event, d));
	return out;
}

/** Every path of `sent` whose value `got` does not have. */
function lost (sent, got, path, out) {
	if (sent !== null && typeof sent === "object") {
		if (got === null || typeof got !== "object") out.add(path);
		else for (const [k, v] of Object.entries(sent)) lost(v, got[k], `${path}.${Array.isArray(sent) ? "*" : k}`, out);
	} else if (sent !== got) out.add(path);
	return out;
}

test("at the table, every field that the DM's side sends reaches the pages of a player", async t => {
	const out = new Set();
	for (const {name, sent, read} of await samples(t)) lost(sent, read(sent), name, out);
	assert.deepEqual([...out].filter(path => !LEFT_OUT.includes(path)).sort(), [], "answers.js does not pass these on to the player");
	assert.deepEqual(LEFT_OUT.filter(path => !out.has(path)), [], "these are not lost any more, so take them out of LEFT_OUT");
});
