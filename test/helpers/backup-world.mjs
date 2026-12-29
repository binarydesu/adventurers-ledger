// A server with some data, and a backup file for it in which each kind of difference is there once. The names are invented.
import crypto from "node:crypto";
import path from "node:path";
import zlib from "node:zlib";
import {tempDir} from "./helpers.mjs";
import {Store} from "../../server/store.js";
import {newCharacter} from "../../shared/character.js";

const DAY = "2026-11-25T10:00:00.000Z";
const LATER = "2026-11-26T10:00:00.000Z";
/** An id that a reader knows again: "party-new" becomes "party-new000". */
export const idOf = name => name.padEnd(12, "0");

export const packBackup = bundle => {
	const text = JSON.stringify({...bundle, sha256: crypto.createHash("sha256").update(JSON.stringify(bundle.data)).digest("hex")});
	return zlib.gzipSync(Buffer.from(text));
};

const user = (id, username, more = {}) => ({id: idOf(id), username, role: "user", createdAt: DAY, disabled: false, mustChangePassword: false, ...more});
const character = (id, name, owner, party) => ({
	id: idOf(id), ownerId: idOf(owner), partyId: party && idOf(party), createdAt: DAY, updatedAt: DAY, version: 3,
	data: newCharacter({name}), summary: null,
});
const member = (owner, id) => ({userId: idOf(owner), characterId: idOf(id), joinedAt: DAY});
const party = (id, name, dm, members, more = {}) => ({
	id: idOf(id), name, ruleset: "2024", sourcePolicy: {mode: "all", list: []}, dmId: idOf(dm), members, log: [],
	initiative: {round: 1, turn: 0, started: false, combatants: []}, createdAt: DAY, ...more,
});
const brew = (id, source, more = {}) => ({
	id: idOf(id), name: `File ${source}`, uploadedBy: idOf("alice"), uploadedAt: DAY, count: 1,
	sources: [{json: source, full: source, abbreviation: source, authors: [], version: ""}],
	data: {_meta: {sources: [{json: source, full: source, abbreviation: source, authors: [], version: ""}]}, feat: [{name: "A feat", source}]},
	verified: false, quarantined: null, ...more,
});
const dmDoc = (id, owner, data) => ({id: idOf(id), ownerId: idOf(owner), version: 1, createdAt: DAY, updatedAt: DAY, data});
const npc = (id, name, parties) => dmDoc(id, "alice", {name, hp: {average: 20}, sidekick: {class: {key: "lamp|key", name: "Lamp"}, levels: [{hp: 4}], parties: parties.map(x => ({id: idOf(x)}))}});
const fighter = (id, kind, more) => ({id: idOf(id), kind, name: id, init: 10, initBonus: 0, conditions: [], hidden: false, note: null, ...more});

/** What the server has. */
async function localStore () {
	const root = await tempDir("ledger-world-");
	const store = new Store(root);
	await store.init();
	store.users.data.users.push(user("admin", "keeper", {role: "admin"}), user("alice", "alice"), user("bob", "bob"));
	const put = (coll, docs) => docs.forEach(doc => coll.docs.set(doc.id, structuredClone(doc)));
	put(store.characters, [
		character("hero-a", "Hero A", "alice", "party-main"),
		character("hero-b", "Hero B", "bob", "party-main"),
		character("hero-moved", "Hero Moved", "bob", "party-local"),
		character("hero-local", "Hero Local", "bob", "party-main"),
	]);
	put(store.parties, [
		party("party-main", "Main", "alice", [member("alice", "hero-a"), member("bob", "hero-b"), {...member("bob", "hero-local"), level: 5}], {
			inviteCode: "AAAABBBB",
			initiative: {round: 1, turn: 0, started: false, combatants: [], version: 9},
			treasury: {coins: {cp: 0, sp: 0, ep: 0, gp: 1, pp: 0}, items: [], history: [], version: 6},
		}),
		party("party-local", "Local", "bob", [member("bob", "hero-moved")], {inviteCode: "CCCCDDDD"}),
	]);
	put(store.homebrew, [brew("brew-same", "SameBrew", {verified: true}), brew("brew-local", "LocalBrew")]);
	put(store.npcs, [npc("npc-local", "Local sidekick", ["party-main"])]);
	return store;
}

/** The backup file, as an object. Bob has another id in it. */
function bundle () {
	const main = party("party-main", "Main of the file", "alice", [
		member("alice", "hero-a"), member("bob-file", "hero-b"), member("bob-file", "hero-moved"), member("alice", "hero-lost"), member("alice", "hero-a"),
	], {
		log: [{
			id: idOf("roll-1"), at: DAY, userId: idOf("bob-file"), username: "bob", characterId: idOf("hero-b"), characterName: "Hero B", label: "Test",
			kind: "check", secret: false, result: {total: 5, parts: []},
		}],
		initiative: {round: 2, turn: 3, started: true, version: 2, combatants: [
			fighter("fighter-gone", "pc", {characterId: idOf("hero-moved")}),
			fighter("fighter-a", "pc", {characterId: idOf("hero-a")}),
			fighter("fighter-kept", "npc", {npcId: idOf("npc-file"), sidekick: true, hp: 5, hpMax: 9}),
			fighter("fighter-lost", "npc", {npcId: idOf("npc-lost"), sidekick: true, hp: 5, hpMax: 9}),
			fighter("fighter-here", "npc", {npcId: idOf("npc-local"), sidekick: true, hp: 5, hpMax: 9}),
		]},
		treasury: {coins: {cp: 0, sp: 0, ep: 0, gp: 7, pp: 0}, items: [], history: [], version: 2},
		sidekicks: [
			{npcId: idOf("npc-file"), sharedWith: idOf("bob-file"), hp: 5, version: 1},
			{npcId: idOf("npc-other"), sharedWith: idOf("nobody"), hp: null, version: 1},
			{npcId: idOf("npc-all"), sharedWith: "all", hp: null, version: 1},
			{npcId: idOf("npc-admin"), sharedWith: idOf("admin"), hp: null, version: 1},
		],
		signal: {id: idOf("signal-1"), kind: "long", at: LATER},
	});
	return {
		format: "adventurers-ledger-backup", version: 1, createdAt: LATER, appVersion: "1.2.3", passwordHashes: false, counts: {},
		data: {
			users: [
				user("admin", "keeper", {role: "admin"}), user("alice", "Alice"), user("bob-file", "BOB"),
				user("zoe", "zoe", {role: "admin"}), user("carl", "carl", {disabled: true}),
			],
			characters: [
				{...character("hero-a", "Hero A of the file", "alice", "party-main"), version: 2},
				character("hero-b", "Hero B", "bob-file", "party-main"),
				character("hero-moved", "Hero Moved", "bob-file", "party-main"),
				character("hero-new", "Hero New", "carl", "party-main"),
			],
			parties: [main, party("party-new", "New", "zoe", [])],
			homebrew: [brew("brew-same", "SameBrew"), brew("brew-new", "NewBrew", {
				uploadedBy: idOf("nobody"), disabled: true, leftOut: {n: 7, names: ["a", "b", "c", "d", "e", "f"]}, quarantined: {at: DAY, reason: "Too slow"},
			}), brew("brew-official", "PHB")],
			npcs: [npc("npc-file", "Sidekick of the file", ["party-main"])],
			rollTables: [dmDoc("table-1", "bob-file", {name: "Weather", lines: [{min: 1, max: 6, text: "Rain"}]})],
			settings: {contentPolicy: {mode: "blacklist", sources: ["AAA", "AAA"], entities: [{kind: "feat", name: "A feat", source: "AAA"}]}},
		},
	};
}

/** The parts for a BackupService, and a function that makes a new copy of the file. */
export async function backupWorld () {
	const store = await localStore();
	return {cfg: {storageDir: store.root, maxHomebrewMb: 1, backupMaxUnpackedMb: 4}, store, auth: {users: store.users.data.users}, dir: path.resolve(store.root), bundle};
}
