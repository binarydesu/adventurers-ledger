#!/usr/bin/env node
// Writes the files that a released version saves, for the test test/server/old-files.test.js:
//
//   node test/old-files/make.mjs v0.10.0
//
// The script takes the code of the tag from git and runs it. So the files are the ones that this version really makes.
// All content is synthetic. Do this once for each new minor version (docs/MAINTENANCE.md, "Make a release"). Nobody
// changes the files later: they stand for the files that people have.
//
//   test/old-files/<version>/characters.json     the characters, as the version saves them, and the values of their sheets
//                            all-to-a-file.json  "Save all to a file" of the editions without a server
//                            backup.json.gz      the backup of the server, with the password hashes
//                            server-storage/      the storage folder of the server
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";
import {assertKept, sheetValues} from "./values.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const tag = process.argv[2];
if (!/^v\d+\.\d+\.\d+$/.test(tag || "")) {
	console.error("Usage: node test/old-files/make.mjs v<version>");
	process.exit(1);
}
const out = path.join(here, tag.slice(1));
if (await fs.stat(out).catch(() => null)) {
	console.error(`${path.relative(process.cwd(), out)} exists already. The files of a version never change.`);
	process.exit(1);
}

const temp = await fs.mkdtemp(path.join(os.tmpdir(), "ledger-old-files-"));
const code = path.join(temp, "code");
await fs.mkdir(code);
execFileSync("tar", ["-x", "-C", code], {input: execFileSync("git", ["archive", tag], {cwd: path.join(here, "../.."), maxBuffer: 1 << 28})});
const load = file => import(pathToFileURL(path.join(code, file)).href);
/** The helpers of the tests were beside their folder until 0.10.1. */
const loadHelper = async name => load(await fs.stat(path.join(code, "test/helpers")).catch(() => null) ? `test/helpers/${name}` : `test/${name}`);

const {fixtureIndex} = await loadHelper("helpers.mjs");
const {newCharacter, newState, validateCharacter} = await load("shared/character.js");
const {evaluate} = await load("shared/engine/evaluate.js");
const {computeSummary} = await load("client/src/lib/summary.js");
const {CREST_PARTS} = await load("shared/crest.js");
const {AVATAR_PARTS} = await load("shared/avatar.js");
const {PARTY_CONTENT} = await load("server/backup-party.js");
const {DM_DOCS} = await load("shared/dm-docs.js");
const {dir: fixtures, idx} = await fixtureIndex();

// -------------------------------------------------------------------------------------------------
// The characters. Together they use every field that the version can save. `checkFields` looks for that.

const second = parts => Object.fromEntries(Object.entries(parts).map(([part, values]) => [part, values[1]]));
const PIXEL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const all = value => ({str: value, dex: value, con: value, int: value, wis: value, cha: value});

const fighterWizard = () => ({
	...newCharacter({ruleset: "2024", name: "Old Fig"}),
	sourcePolicy: {mode: "blacklist", list: ["UA2099"]},
	abilities: {method: "roll", base: {...all(12), str: 15, con: 14, int: 16}, rolled: [16, 15, 14, 12, 12, 12], rollFormula: "4d6dl1", more: {hon: 13, san: 11}, moreRolled: {hon: 13, san: 11}},
	species: {key: "testling|tst"},
	background: {key: "sentinel|tst", customName: "Lamp keeper"},
	levels: [...[null, 7, 6, 8, 5].map(hp => ({class: "fighter|tst", hp})), ...[4, null, 3].map(hp => ({class: "wizard|tst", hp}))],
	subclasses: {"fighter|tst": "fighter|tst|champion|tst"},
	choices: {"L1:class:skill:0": ["athletics", "survival"], "origin:languages": ["elvish", "dwarvish"], "species:size": ["M"], "species:skill:0": ["insight"]},
	pools: {"spells:wizard|tst:cantrips": ["spark|tst"], "spells:wizard|tst:book": ["bolt|tst", "veil|tst"], "spells:wizard|tst:prepared": ["bolt|tst"], "extra:feats": ["tough|tst"]},
	plan: {levels: [{class: "wizard|tst", hp: null}], subclasses: {}, choices: {"L9:class:note": ["later"]}, pools: {"spells:wizard|tst:book": ["leap|tst"]}},
	copiedSpells: {"wizard|tst": ["burst|tst"]},
	inventory: [
		{id: "mail0001", ref: "chain mail|tst", qty: 1, equipped: true},
		{id: "shield01", ref: "shield|tst", qty: 1, equipped: true, name: "Door of the mill", weight: 5.5},
		{id: "bow00001", ref: "longbow|tst", qty: 1, equipped: true, ammo: "arrows01"},
		{id: "arrows01", ref: "test arrow|tst", qty: 17},
		{id: "sword001", variant: "+1 weapon|tst", base: "longsword|tst", qty: 1, equipped: true},
		{id: "belt0001", ref: "belt of test strength|tst", qty: 1, equipped: false, attuned: true, notes: "From the giant"},
		{id: "pack0001", ref: "test backpack|tst", qty: 1, equipped: true},
		{id: "wand0001", ref: "wand of test sparks|tst", qty: 1, container: "pack0001"},
		{id: "scroll01", ref: "test scroll (level 1)|tst", qty: 2, spell: "bolt|tst", container: "pack0001"},
		{id: "own00001", custom: {name: "Box of buttons", description: "Ninety buttons", weight: 1.25}, qty: 1, bag: true},
	],
	currency: {cp: 1, sp: 2, ep: 3, gp: 40, pp: 5},
	startingGear: {ids: ["mail0001", "shield01"], cp: 500},
	customModifiers: [{id: "mod00001", target: "save.wis", value: 1, note: "A lucky stone"}],
	customDefenses: [{id: "def00001", kind: "resist", value: "fire", note: "The stone again"}],
	customResources: [{id: "luck0001", name: "Luck", max: 3, recharge: "long"}],
	favorites: ["skill:athletics", "resource:custom:luck0001"],
	effects: [{id: "eff00001", name: "Warm tea", until: "short", changes: [{target: "speed", value: 5}, {target: "attack", dice: "1d4"}, {target: "check", mode: "advantage"}]}],
	companions: [{id: "comp0001", monster: "test goblin|tst", name: "Gob", role: "animal", hpMax: 9, notes: "Likes cheese"}],
	actionList: {hidden: ["second wind|tst|fighter|tst||bonus"], added: [{feature: "weapon mastery|tst|fighter|tst", type: "action"}]},
	details: Object.fromEntries(["alignment", "age", "height", "weight", "eyes", "skin", "hair", "faith", "appearance", "personality", "ideals", "bonds", "flaws", "backstory", "allies", "notes", "player"].map(field => [field, `The ${field} of Fig`])),
	journal: [{id: "note0001", date: "Day 3", title: "The mill", text: "The mill is empty.\nWe go north."}],
	portrait: PIXEL, crest: second(CREST_PARTS), avatar: second(AVATAR_PARTS), picture: "avatar",
	state: {
		...newState(),
		hp: {current: 31, temp: 4}, deathSaves: {success: 2, fail: 1}, hitDiceUsed: {d10: 2, d6: 1}, slotsUsed: [2, 1, 0, 0, 0, 0, 0, 0, 0], pactUsed: 1,
		spellPoints: {used: 5, high: [6]}, resourcesUsed: {"res:fighter|tst:second-wind": 1, "custom:luck0001": 2, "item:wand0001": 3},
		modes: {"armor-model:fighter|tst": "bulwark"}, conditions: ["poisoned|tst"], exhaustion: 1, inspiration: true, xp: 35000, scoreChange: {hon: 1, san: -2},
		concentration: "bless|xphb", spellEffects: {"bless|xphb": {own: true}, "guidance|xphb": {choice: "skill.athletics"}}, activeEffects: ["eff00001"],
		companionHp: {comp0001: {current: 4, temp: 2}},
		wildShape: {form: "test goblin|tst", name: "Test Goblin", hp: 5, hpMax: 7, pool: true},
		concentrationChecks: [{id: "check001", spell: "bless|xphb", damage: 12, before: {hp: {current: 43, temp: 4}, wildShape: null}, after: {hp: {current: 31, temp: 4}, wildShape: null}}],
	},
});

const barbarian = () => ({
	...newCharacter({ruleset: "2014", name: "Old Barb", sourcePolicy: {mode: "whitelist", list: ["TS1", "TST"]}}),
	abilities: {method: "pointbuy", base: {...all(10), str: 15, dex: 14, con: 15}},
	species: {key: "oldling|ts1"},
	background: {key: "clerk|ts1"},
	levels: [12, 7, 9, 11, 6].map(hp => ({class: "barbarian|ts1", hp})),
	choices: {"L1:class:skill:0": ["athletics", "nature"], "species:subrace": "oldling|ts1|high|ts1"},
	inventory: [{id: "club0001", ref: "old club|ts1", qty: 2, equipped: true}, {id: "potion01", ref: "potion of test healing|tst", qty: 3}],
	currency: {cp: 0, sp: 0, ep: 0, gp: 12, pp: 0},
	crest: {figure: CREST_PARTS.figure[2]}, picture: "crest",
	state: {...newState(), hp: {current: 20, temp: 0}, resourcesUsed: {"res:barbarian|ts1:rages": 2}},
});

/** The document as the version saves it, with its sheet. `variants` are the rules of a party. */
function saved (doc, variants) {
	const data = validateCharacter(doc);
	assertKept(JSON.parse(JSON.stringify(doc)), data, doc.name); // the version drops nothing of it
	const result = evaluate(data, idx, {sourcePolicy: {...data.sourcePolicy, variants}});
	const summary = computeSummary(result, data);
	return {data, variants, summary, values: sheetValues(result, summary)};
}

/** A new version can save new fields. Then the characters above need them, or the files say nothing about them. */
async function checkFields (docs) {
	const text = await fs.readFile(path.join(code, "shared/character.js"), "utf8");
	const names = new Set();
	const collect = v => {
		if (v === null || typeof v !== "object") return;
		for (const [key, x] of Object.entries(v)) {
			if (!Array.isArray(v)) names.add(key);
			collect(x);
		}
	};
	docs.forEach(collect);
	const missing = [...new Set([...text.matchAll(/\b(?:out|item)\.([a-zA-Z]+)\b/g)].map(m => m[1]))].filter(name => !names.has(name) && !["length", "map"].includes(name));
	assert.deepEqual(missing, [], "the characters in make.mjs do not use these fields");
}

const characters = [saved(fighterWizard(), {honor: "on", sanity: "on", proficiency: "dice"}), saved(barbarian(), {rests: "gritty"})];
await checkFields(characters);

// -------------------------------------------------------------------------------------------------
// The party of the DM. `api(method, url, body)` sends a request as the DM.

const npc = {
	name: "Mira", playersName: "Hooded figure", note: "She has the key", from: {key: "test goblin|tst", name: "Test Goblin"}, ruleset: "2024", cr: "2", size: ["M"], type: "humanoid", dex: 16, ac: [{ac: 15, from: ["a coat"]}],
	hp: {average: 20, formula: "4d8 + 2"}, speed: {walk: 30, fly: 20, canHover: true}, save: {dex: "+5"}, skill: {stealth: "+7"}, senses: ["darkvision 60 ft."], languages: ["Common"], resist: ["cold"], immune: ["poison"], conditionImmune: ["poisoned"],
	trait: [{name: "Luck", entries: ["She is lucky."]}], action: [{name: "Stab", attack: {kind: "mw", toHit: 5, reach: 5, target: "one target", damage: [{dice: "1d6 + 3", type: "piercing"}], extra: ["The target smiles."]}}],
	reaction: [{name: "Duck", entries: ["She ducks."]}],
};
const body = ({data, summary}) => ({data, summary});
const ok = (answer, what) => {
	assert.ok(answer && !answer.error, `${what}: ${JSON.stringify(answer)}`);
	return answer;
};

async function fillParty (api, id, memberOfOthers = null) {
	const base = `/api/parties/${id}`;
	const send = async (method, url, body) => ok(await api(method, url, body), `${method} ${url}`);
	await send("PUT", base, {playersAddItems: false, sourcePolicy: {mode: "whitelist", list: ["TST", "XPHB"]}, leveling: {mode: "milestone"}, variants: {spells: "points", rests: "gritty", honor: "on", sanity: "on"}});
	await send("POST", `${base}/notes`, {date: "Day 2", title: "The key", text: "Mira has it.", visible: false});
	await send("POST", `${base}/notes`, {title: "The inn", text: "It is warm.", visible: true});
	await send("POST", `${base}/clocks`, {name: "The ritual", steps: 6, visible: true});
	await send("POST", `${base}/treasury/coins`, {delta: {gp: 70, sp: 3}});
	await send("POST", `${base}/treasury/items`, {name: "Old rope", qty: 2, note: "A little wet", weight: 5});
	await send("POST", `${base}/treasury/items`, {name: "Longsword", key: "longsword|tst", qty: 1});
	const {drops} = await send("POST", `${base}/loot`, {name: "Chest", coins: {gp: 5}, entries: [{name: "Bag", qty: 1, contents: [{name: "Pearl", qty: 3}]}, {name: "Scroll", key: "test scroll (level 1)|tst", spell: "bolt|tst", qty: 1}]});
	const {npc: mira} = await send("POST", "/api/npcs", {data: npc});
	const {npc: help} = await send("POST", "/api/npcs", {data: {...npc, name: "Pip", playersName: "", sidekick: {class: {key: "helper|tst", name: "Helper"}, levels: [{hp: 4, features: [{name: "Lesson", entries: ["Pip learns."]}]}, {hp: 5}], parties: [{id}]}}});
	await send("PUT", `${base}/sidekicks/${help.id}`, {sharedWith: "all"});
	await send("POST", `${base}/sidekicks/${help.id}/hp`, {kind: "damage", n: 3});
	await send("POST", "/api/roll-tables", {name: "Rumors", lines: [{min: 1, max: 3, text: "The well is dry"}, {min: 4, max: 6, text: "The mill is loud"}]});
	await send("POST", `${base}/encounters`, {name: "Bridge", note: "At night", guests: [3], lootId: drops[0].id, absent: memberOfOthers ? [memberOfOthers] : [], monsters: [{key: "test goblin|tst", name: "Test Goblin", cr: "1/4", count: 3}, {npcId: mira.id, name: "Mira", cr: "2", count: 1, arrives: 2}]});
	return {mira, help, base, send};
}

// -------------------------------------------------------------------------------------------------
// The editions without a server

async function allToAFile () {
	const {FakeNet, makeApp} = await loadHelper("table-pair.mjs");
	const app = makeApp(new FakeNet());
	await app.api("PUT", "/api/local/name", {name: "The old DM"});
	for (const character of characters) await app.api("POST", "/api/characters", body(character));
	const {party} = await app.api("POST", "/api/parties", {name: "Old party", ruleset: "2024"});
	await fillParty(app.api, party.id);
	const file = await app.api("GET", "/api/local/backup");
	app.close();
	return file;
}

// -------------------------------------------------------------------------------------------------
// The server

async function serverFiles (storage) {
	const {loadConfig} = await load("server/config.js");
	const {createServer} = await load("server/index.js");
	process.env.FIVETOOLS_DIR = fixtures;
	const cfg = {...loadConfig({}), storageDir: storage, cacheDir: path.join(temp, "cache"), staticDir: path.join(temp, "no-static"), port: 0, host: "127.0.0.1", logRequests: false};
	const app = await createServer(cfg, {log: () => {}});
	const url = `http://127.0.0.1:${(await app.start()).port}`;
	const client = () => {
		let cookie = "";
		return async (method, where, data) => {
			const res = await fetch(url + where, {method, headers: {"X-Requested-With": "ledger", ...(cookie ? {Cookie: cookie} : {}), ...(data === undefined ? {} : {"Content-Type": "application/json"})}, body: data === undefined ? undefined : JSON.stringify(data)});
			cookie = res.headers.get("set-cookie")?.split(";")[0] || cookie;
			const bytes = Buffer.from(await res.arrayBuffer());
			assert.ok(res.ok, `${method} ${where}: ${res.status} ${bytes.toString("utf8").slice(0, 300)}`);
			return res.headers.get("content-type")?.includes("json") ? JSON.parse(bytes) : bytes;
		};
	};
	const [dm, player] = [client(), client()];
	for (let i = 0; i < 200 && !app.data.compendium; i++) await new Promise(resolve => setTimeout(resolve, 50));
	// The test signs in with these names and passwords.
	await dm("POST", "/api/setup", {username: "gamemaster", password: "gamemaster has a long passphrase"});
	const {tempPassword} = await dm("POST", "/api/admin/users", {username: "player"});
	await player("POST", "/api/login", {username: "player", password: tempPassword});
	await player("POST", "/api/account/password", {current: tempPassword, next: "player has a long passphrase"});
	await dm("POST", "/api/homebrew", {json: JSON.stringify({_meta: {sources: [{json: "OldBrew", full: "Old Brew"}]}, feat: [{name: "Old Feat", source: "OldBrew", entries: ["An invented feat."]}]}), name: "Old Brew"});
	await dm("PUT", "/api/admin/content", {mode: "blacklist", sources: ["UA2099"], entities: []});

	const {character: fig} = await player("POST", "/api/characters", body(characters[0]));
	await dm("POST", "/api/characters", body(characters[1]));
	const {party} = await dm("POST", "/api/parties", {name: "Old party", ruleset: "2024"});
	await player("POST", "/api/parties/join", {code: party.inviteCode, characterId: fig.id});
	const {mira, help, base, send} = await fillParty(dm, party.id, fig.id);
	await send("POST", `${base}/levels`, {levels: {[fig.id]: 9}});
	await player("POST", `${base}/rolls`, {expression: "1d20+3", characterId: fig.id, label: "Athletics", kind: "check"});
	await dm("POST", `${base}/rolls`, {expression: "2d6", label: "Rumors", secret: true});
	// A fight that runs.
	const goblin = (id, more = {}) => ({id, kind: "npc", name: "Test Goblin 1", init: 12, initBonus: 2, hp: 5, hpMax: 7, ac: 13, monsterKey: "test goblin|tst", conditions: ["poisoned|tst"], ...more});
	await send("PUT", `${base}/initiative`, {initiative: {
		started: true, round: 3, turn: 1,
		combatants: [{id: "combat000001", kind: "pc", name: "Old Fig", characterId: fig.id, init: 17, initBonus: 1}, goblin("combat000002", {group: "group0000001", note: "Has the map"}), {id: "combat000003", kind: "npc", name: "Mira", npcId: mira.id, playersName: "Hooded figure", revealed: true, init: 9, initBonus: 3, hp: 20, hpMax: 20, ac: 15, hidden: true}, {id: "combat000004", kind: "npc", name: "Pip", npcId: help.id, sidekick: true, init: 4, initBonus: 3}],
		waiting: [goblin("combat000005", {name: "Test Goblin 2", arrives: 5, told: true})], removed: [{id: "combat000006", name: "Test Goblin 3", hidden: false, defeated: true}], usedNames: ["Test Goblin 4"],
	}});
	// The trash
	const {character: gone} = await player("POST", "/api/characters", {...body(characters[1]), data: {...characters[1].data, name: "Old and deleted"}});
	await player("DELETE", `/api/characters/${gone.id}`);
	const {party: lost} = await dm("POST", "/api/parties", {name: "Deleted party", ruleset: "2014"});
	await dm("DELETE", `/api/parties/${lost.id}`);

	// The homebrew and the content list start the data build again.
	for (let i = 0; i < 200 && app.data.status.state !== "ready"; i++) await new Promise(resolve => setTimeout(resolve, 50));
	const doc = app.store.parties.get(party.id);
	for (const part of PARTY_CONTENT) assert.ok(doc[part] !== undefined, `the party has no ${part}`);
	for (const {key} of DM_DOCS) assert.ok(app.store[key].all().length, `no ${key}`);
	const backup = await dm("GET", "/api/admin/backup?passwords=1");
	await app.stop();
	return backup;
}

const storage = path.join(temp, "storage");
const file = await allToAFile();
const backup = await serverFiles(storage);
await fs.mkdir(out);
const write = (name, value) => fs.writeFile(path.join(out, name), Buffer.isBuffer(value) ? value : `${JSON.stringify(value, null, "\t")}\n`);
await write("characters.json", characters);
await write("all-to-a-file.json", file);
await write("backup.json.gz", backup);
// Sessions, the setup token and the cache are not part of what people keep.
await fs.cp(storage, path.join(out, "server-storage"), {recursive: true, filter: from => !/(sessions\.json|setup-token\.txt|cache|\.tmp)$/.test(from)});
await fs.rm(temp, {recursive: true, force: true});
console.log(`Written: ${path.relative(process.cwd(), out)}`);
process.exit(0);
