// What the demo of the hosted edition starts with: two finished characters and one party with a fight. The build of the
// app runs this file. It makes the documents with the code of the app, so they always fit its version.
import {buildCompendium} from "../../server/data/compendium.js";
import {newId} from "../../server/store.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {randomCharacter} from "../../shared/engine/random-character.js";
import {EMPTY_INITIATIVE, addCombatants, monsterFields, newMonsters, newPlayer, setInits, startFight} from "../../shared/initiative.js";
import {LedgerApp} from "../src/backend/static/app.js";
import {MemoryDb} from "../src/backend/static/db.js";
import {computeSummary} from "../src/lib/summary.js";
import {demoRules} from "./rules.mjs";

/** Always the same "random" numbers from 1 to n, so that each build makes the same choices. */
function sameNumbers (seed) {
	let x = seed;
	return n => {
		x = (x * 48271) % 2147483647;
		return 1 + (x % n);
	};
}

const HEROES = [
	{
		id: "demo-mara", seed: 11, name: "Mara Tidewell", speciesKey: "human|xphb", classKey: "fighter|xphb", backgroundKey: "soldier|xphb", hp: -13, magic: {ref: "cloak of protection|xdmg", attuned: true},
		details: {age: "34", appearance: "Broad shoulders, wet boots, and a scar from a rope across one hand.", personality: "Mara counts the people on each boat twice.", backstory: "The ferry at Lowbridge belonged to Mara's family for four generations. Then somebody put a chain across the river and asked for money."},
	},
	{
		id: "demo-wick", seed: 5, name: "Wick Halfcandle", speciesKey: "gnome; rock gnome lineage|xphb", classKey: "wizard|xphb", backgroundKey: "sage|xphb", hp: -4, slotsUsed: [2, 1, 0], magic: {ref: "wand of magic missiles|xdmg", attuned: false},
		details: {age: "27", appearance: "Small and quick, with soot on both sleeves.", personality: "Wick asks one more question than is polite.", backstory: "Wick bought an old map with a road that no other map has. Mara's ferry was the first step on it."},
	},
];

/** The rules data as the pages see it: {idx, monsterIndex, ...}. */
async function build (rules) {
	const loader = {
		loadJson: async file => (rules[file] ? structuredClone(rules[file]) : null),
		loadIndexed: async (dir, index = "index.json") => Object.values(rules[`${dir}/${index}`] || {}).map(file => structuredClone(rules[`${dir}/${file}`])),
		loadStyles: async () => null,
	};
	const built = await buildCompendium(loader);
	return {...built, idx: createIndex(built.bundle)};
}

function hero (idx, {seed, name, hp, slotsUsed = [], magic, details, id: _, ...keys}) {
	const char = randomCharacter(idx, {ruleset: "2024", level: 5, ...keys, rand: sameNumbers(seed)});
	char.name = name;
	Object.assign(char.details, details);
	char.currency.gp += 35;
	char.inventory.push({id: newId(), ...magic, qty: 1, equipped: true}, {id: newId(), ref: "potion of healing|xdmg", qty: 2, equipped: false});
	const result = evaluate(char, idx);
	char.state.hp.current = result.sheet.hp.max + hp;
	char.state.slotsUsed = char.state.slotsUsed.map((n, i) => slotsUsed[i] ?? n);
	return {data: char, summary: computeSummary(evaluate(char, idx), char)};
}

/** The rows of the database at the start of the demo: [{key, doc}]. The characters and the party have the same ids in each version, so that a link to them stays good. */
export async function demoStart (rules = demoRules()) {
	const {idx, monsterIndex, ...built} = await build(rules);
	const db = new MemoryDb();
	const app = new LedgerApp({db, transport: null, compendium: async () => ({...built, monsterIndex}), siteUrl: null});
	const send = (method, path, body) => app.request(method, path, structuredClone(body));
	await send("PUT", "/api/local/name", {name: "Visitor"});

	const {party: {id}} = await send("POST", "/api/parties", {name: "The Lowbridge Crossing", ruleset: "2024", sourcePolicy: {mode: "all", list: []}});
	const members = [];
	for (const plan of HEROES) {
		const {character} = await send("POST", "/api/characters", hero(idx, plan));
		await send("POST", "/api/parties/join", {partyId: id, characterId: character.id});
		members.push(character);
	}
	const add = (part, body) => send("POST", `/api/parties/${id}/${part}`, body);

	const monster = name => monsterIndex.find(m => m.name === name && m.source === "XMM");
	const row = (name, count, more = {}) => ({key: monster(name).k, name, cr: monster(name).cr, count, ...more});
	await add("encounters", {name: "The toll at the old bridge", monsters: [row("Bandit Captain", 1), row("Bandit", 3), row("Dire Wolf", 1, {arrives: 3})], note: "The captain talks first. For ten gold coins, everybody can pass. The wolf comes when it hears the fight."});
	await add("encounters", {name: "What rings under the water", monsters: [row("Merrow", 1), row("Giant Rat", 4)], note: "The bell hangs in the drowned chapel. The merrow rings it to call people into the water."});
	const {clock} = await add("clocks", {name: "The river rises", steps: 6, visible: true});
	for (let i = 0; i < 2; i++) await add(`clocks/${clock.id}/move`, {by: 1});
	await add("notes", {title: "The story so far", text: "The ferry at Lowbridge has stopped. Someone put a chain across the river, and at night a bell rings under the water.", visible: true});
	await add("notes", {title: "Only for the DM", text: "The bandit captain works for a night hag and does not know it.", visible: false});
	await add("treasury/coins", {delta: {gp: 42, sp: 15}});
	for (const item of ["Bag of Holding", "Boots of Elvenkind", "Rope of Climbing"]) await add("treasury/items", {name: item, key: `${item.toLowerCase()}|xdmg`, qty: 1});

	const roll = sameNumbers(7);
	let fight = {...EMPTY_INITIATIVE, combatants: []};
	fight = addCombatants(fight, members.map(m => newPlayer({name: m.data.name, characterId: m.id, initBonus: m.summary.initiative}, newId)));
	for (const [name, count] of [["Bandit Captain", 1], ["Bandit", 2]]) fight = addCombatants(fight, newMonsters(fight.combatants, name, count, monsterFields(monster(name)), {roll: bonus => roll(20) + bonus, newId}));
	fight = startFight(setInits(fight, {[fight.combatants[0].id]: 15, [fight.combatants[1].id]: 18}));
	await send("PUT", `/api/parties/${id}/initiative`, {initiative: fight});
	const text = JSON.stringify((await db.changes(0)).rows.map(({key, doc}) => ({key, doc})));
	return JSON.parse([[id, "demo-party"], ...members.map((m, i) => [m.id, HEROES[i].id])].reduce((t, [from, to]) => t.replaceAll(from, to), text));
}

/** The files of the demo, as {address from the folder of the page: text}. */
export async function demoFiles () {
	const rules = demoRules();
	const files = {"demo/start.json": await demoStart(rules), ...Object.fromEntries(Object.entries(rules).map(([name, data]) => [`demo/data/${name}`, data]))};
	return Object.fromEntries(Object.entries(files).map(([name, data]) => [name, JSON.stringify(data)]));
}
