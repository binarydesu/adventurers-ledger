// What the plan of a restore says and holds, the exact message for each kind of broken file, and a restore that cannot
// store its files. The service runs without a server here.
import {before, test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {backupWorld, idOf, packBackup} from "../helpers/backup-world.mjs";
import {BackupService} from "../../server/backup.js";
import {DataService} from "../../server/datasvc.js";
import {writeRestore} from "../../server/restore-write.js";

let world;
let service;

before(async () => {
	world = await backupWorld();
	service = new BackupService({...world, data: new DataService(world)});
});

/** The plan for the file after a change of its data. */
const planOf = change => {
	const file = world.bundle();
	change?.(file.data, file);
	return service.plan(packBackup(file));
};
const DAY = "2026-11-25T10:00:00.000Z";

test("the summary names each kind of difference", async () => {
	const {summary} = await planOf();
	assert.deepEqual(summary, {
		bundle: {createdAt: "2026-11-26T10:00:00.000Z", appVersion: "1.2.3", passwordHashes: false},
		users: {
			inBundle: 5, unchanged: 2, mapped: [{username: "BOB", local: "bob"}],
			added: [{username: "carl", role: "user", hasPassword: false}, {username: "zoe", role: "admin", hasPassword: false}],
		},
		newAdmins: ["zoe"],
		characters: {inBundle: 4, added: 1, identical: 2, overwritten: [{id: idOf("hero-a"), name: "Hero A of the file"}]},
		parties: {inBundle: 2, added: 1, identical: 0, overwritten: [{id: idOf("party-main"), name: "Main of the file"}]},
		homebrew: {inBundle: 2, added: 1, identical: 1, overwritten: []},
		npcs: {inBundle: 1, added: 1, identical: 0, overwritten: []},
		rollTables: {inBundle: 1, added: 1, identical: 0, overwritten: []},
		contentPolicy: {changed: true},
		// A lost member, a member that is there twice, a character that its party does not name, and an unknown uploader.
		repairs: 4,
		leftOut: [{kind: "homebrew", name: "File PHB"}],
		stays: [{name: "Hero Moved", party: "Local"}],
		conflicts: [],
	});
});

test("the plan has the members, the fight and the shares that fit this server", async () => {
	const {plan} = await planOf();
	const main = plan.parties.get(idOf("party-main"));
	assert.equal(main.inviteCode, "AAAABBBB");
	assert.match(plan.parties.get(idOf("party-new")).inviteCode, /^[A-Z0-9]{8}$/);
	assert.deepEqual(main.members, [
		{userId: idOf("alice"), characterId: idOf("hero-a"), joinedAt: DAY},
		{userId: idOf("bob"), characterId: idOf("hero-b"), joinedAt: DAY},
		{userId: idOf("bob"), characterId: idOf("hero-local"), joinedAt: DAY, level: 5},
	]);
	assert.deepEqual([main.log[0].userId, main.log[0].characterId], [idOf("bob"), idOf("hero-b")]);
	assert.deepEqual([main.initiative.turn, main.initiative.version, main.treasury.version], [2, 10, 7]);
	assert.deepEqual(main.initiative.combatants.map(c => [c.id, c.sidekick]), [
		[idOf("fighter-a"), undefined], [idOf("fighter-kept"), true], [idOf("fighter-lost"), undefined], [idOf("fighter-here"), true],
	]);
	assert.deepEqual(main.sidekicks.map(x => [x.sharedWith, x.version]), [[idOf("bob"), 1], [null, 1], ["all", 1], [null, 2]]);
	assert.deepEqual([...plan.chars.values()].map(c => [c.id, c.ownerId, c.partyId, c.version]), [
		[idOf("hero-a"), idOf("alice"), idOf("party-main"), 2],
		[idOf("hero-b"), idOf("bob"), idOf("party-main"), 3],
		[idOf("hero-moved"), idOf("bob"), idOf("party-local"), 3],
		[idOf("hero-new"), idOf("carl"), null, 3],
	]);
	assert.equal(plan.brews.get(idOf("brew-same")), world.store.homebrew.get(idOf("brew-same")), "the local file stays, with its flag");
	const {uploadedBy, verified, disabled, leftOut, quarantined} = plan.brews.get(idOf("brew-new"));
	assert.deepEqual({uploadedBy, verified, disabled, leftOut, quarantined}, {
		uploadedBy: null, verified: false, disabled: true, leftOut: {n: 7, names: ["a", "b", "c", "d", "e"]}, quarantined: {at: DAY, reason: "Too slow"},
	});
	assert.deepEqual(plan.addedUsers.map(u => [u.username, u.role, u.disabled, u.passHash]), [["zoe", "admin", false, null], ["carl", "user", true, null]]);
	assert.deepEqual(plan.dm.map(x => [...x.docs.values()].map(d => [d.id, d.ownerId])), [[[idOf("npc-file"), idOf("alice")]], [[idOf("table-1"), idOf("bob")]]]);
	assert.deepEqual(plan.contentPolicy, {mode: "blacklist", sources: ["AAA"], entities: [{kind: "feat", name: "A feat", source: "AAA"}]});
});

test("a plan changes nothing on this server, and the same file gives the same confirmation", async () => {
	const state = () => JSON.stringify([world.auth.users, ...["characters", "parties", "homebrew", "npcs", "rollTables"].map(key => world.store[key].all())]);
	const local = state();
	const first = await planOf();
	assert.equal(state(), local);
	assert.equal((await planOf()).planDigest, first.planDigest, "the random invite code does not count");
	assert.notEqual((await planOf(d => (d.characters[1].data.name = "Other"))).planDigest, first.planDigest);
});

test("two homebrew files with one source, or too many files, are a conflict", async () => {
	const twice = await planOf(d => {
		d.homebrew[1].data._meta.sources[0].json = "localbrew";
		d.homebrew[1].data.feat[0].source = "localbrew";
	});
	assert.deepEqual(twice.summary.conflicts, [{kind: "homebrew-source", message: "The source \"localbrew\" is in two homebrew files"}]);
	const many = await planOf(d => {
		d.homebrew = Array.from({length: 100}, (_, i) => {
			const file = structuredClone(world.bundle().data.homebrew[0]);
			file.data._meta.sources[0].json = file.data.feat[0].source = `Many${i}`;
			return {...file, id: idOf(`many-${i}-`)};
		});
	});
	assert.deepEqual(many.summary.conflicts, [{kind: "homebrew-limit", message: "The restore would give 102 homebrew files (maximum 100)"}]);
});

/** Each change of the file with the message that the admin gets. */
const REFUSED = [
	["User #2 is not an object", d => (d.users[1] = "x")],
	["User #2 has an invalid id", d => (d.users[1].id = "x")],
	["User #2 has an invalid name", d => (d.users[1].username = "x")],
	["User #2 has an invalid role", d => (d.users[1].role = "root")],
	["User #2 has an invalid password hash", d => (d.users[1].passHash = "x")],
	["User #2 is a duplicate", d => (d.users[1].id = d.users[0].id)],
	["User #2 is a duplicate", d => (d.users[1].username = "KEEPER")],
	["User #2 createdAt is not a date", d => (d.users[1].createdAt = "soon")],
	["Character #2 is not an object", d => (d.characters[1] = null)],
	["Character #2 has an invalid id", d => (d.characters[1].id = "../x")],
	["Character #2 is a duplicate", d => (d.characters[1].id = d.characters[0].id)],
	["Character #2 has an invalid party", d => (d.characters[1].partyId = "x")],
	["Character #2: character must be an object", d => (d.characters[1].data = "x")],
	["Character #2: must be an array (levels)", d => (d.characters[1].data.levels = "many")],
	["Character #2: must be an integer (summary.level)", d => (d.characters[1].summary = {level: "x"})],
	["Character #2 refers to an unknown account", d => (d.characters[1].ownerId = idOf("nobody"))],
	["Character #2 createdAt is not a date", d => (d.characters[1].createdAt = null)],
	["Character #2 updatedAt is not a date", d => (d.characters[1].updatedAt = 5)],
	["Character #2 version is out of range", d => (d.characters[1].version = 0)],
	["Party #1 is not an object", d => (d.parties[0] = [])],
	["Party #1 has an invalid id", d => (d.parties[0].id = 1)],
	["Party #2 is a duplicate", d => (d.parties[1].id = d.parties[0].id)],
	["Party #1 has an invalid member list", d => (d.parties[0].members = {})],
	["Party #1 has an invalid log", d => (d.parties[0].log = null)],
	["Party #1 has an invalid log", d => (d.parties[0].log = Array(201).fill({}))],
	["Party #1 has an invalid source policy", d => (d.parties[0].sourcePolicy = {mode: "x", list: []})],
	["Party #1 name is required", d => (d.parties[0].name = "")],
	["Party #1 refers to an unknown account", d => (d.parties[0].dmId = idOf("nobody"))],
	["Party #1 has an invalid member", d => (d.parties[0].members[0].characterId = "x")],
	["Party #1 has a member with an invalid level", d => (d.parties[0].members[0].level = 21)],
	["Party #1 refers to an unknown account", d => (d.parties[0].members[0].userId = idOf("nobody"))],
	["Party #1 joinedAt is not a date", d => (d.parties[0].members[0].joinedAt = "")],
	["Party #1 has an invalid log entry", d => (d.parties[0].log[0].result = {})],
	["Party #1 has an invalid log entry", d => (d.parties[0].log[0].id = "x")],
	["Party #1 has an invalid log entry", d => (d.parties[0].log[0].characterId = "x")],
	["Party #1 log time is not a date", d => (d.parties[0].log[0].at = "x")],
	["Party #1 log entry 1 refers to an unknown account", d => (d.parties[0].log[0].userId = null)],
	["Party #1 log user is required", d => (d.parties[0].log[0].username = "")],
	["Party #1 log name is invalid", d => (d.parties[0].log[0].characterName = 5)],
	["Party #1 log label is invalid", d => (d.parties[0].log[0].label = "x".repeat(81))],
	["Party #1 log text is invalid", d => (d.parties[0].log[0].text = {})],
	["Party #1 createdAt is not a date", d => (d.parties[0].createdAt = "x")],
	["Party #1 has invalid notes", d => (d.parties[0].notes = "x")],
	["Party #1 has an invalid signal", d => (d.parties[0].signal.kind = "x")],
	["Party #1 signal time is not a date", d => (d.parties[0].signal.at = "x")],
	["Party #1: Invalid initiative state", d => (d.parties[0].initiative = null)],
	["Homebrew #1 is not an object", d => (d.homebrew[0] = 5)],
	["Homebrew #1 has an invalid id", d => (d.homebrew[0].id = null)],
	["Homebrew #2 is a duplicate", d => (d.homebrew[1].id = d.homebrew[0].id)],
	["Homebrew #1: Homebrew must be a JSON object", d => (d.homebrew[0].data = [])],
	["Homebrew #1 has an invalid quarantine", d => (d.homebrew[0].quarantined = "x")],
	["Homebrew #2 quarantine time is not a date", d => (d.homebrew[1].quarantined.at = "x")],
	["Homebrew #2 quarantine reason is invalid", d => (d.homebrew[1].quarantined.reason = 5)],
	["Homebrew #1 name is required", d => (d.homebrew[0].name = null)],
	["Homebrew #3 name is required", d => (d.homebrew[2].name = null)],
	["Homebrew #1 uploadedAt is not a date", d => (d.homebrew[0].uploadedAt = "x")],
	["Homebrew #2 has an invalid list of left out entries", d => (d.homebrew[1].leftOut.n = 0)],
	["Homebrew #2 entry name is invalid", d => (d.homebrew[1].leftOut.names[0] = 5)],
	["The backup has an invalid list of NPCs", d => (d.npcs = {})],
	["NPC #1 is invalid", d => (d.npcs[0].id = "x")],
	["NPC #1 refers to an unknown account", d => (d.npcs[0].ownerId = idOf("nobody"))],
	["NPC #1 version is out of range", d => (d.npcs[0].version = "x")],
	["roll table #1: a roll table needs a name", d => (d.rollTables[0].data.name = "")],
	["An account has too many roll tables in the backup (maximum 100)", d => (d.rollTables = Array.from({length: 101}, (_, i) => ({...d.rollTables[0], id: idOf(`many-${i}-`)})))],
	["Invalid settings", d => (d.settings = [])],
	["Unknown setting \"dataSource\"", d => (d.settings.dataSource = {})],
	["Invalid content policy", d => (d.settings.contentPolicy.mode = "x")],
	["Invalid content policy sources", d => (d.settings.contentPolicy.sources = Array(2001).fill("AAA"))],
	["Invalid content policy entries", d => (d.settings.contentPolicy.entities = null)],
	["policy source is required", d => (d.settings.contentPolicy.sources = [""])],
	["Invalid source id in the content policy", d => (d.settings.contentPolicy.sources = ["<b>"])],
	["Unknown entry kind in the content policy", d => (d.settings.contentPolicy.entities[0].kind = "x")],
	["policy entry is required", d => (d.settings.contentPolicy.entities[0].name = null)],
	["The backup has no list of users", d => delete d.users],
	["The backup has no data", (d, file) => (file.data = [])],
	["createdAt is not a date", (d, file) => (file.createdAt = "x")],
	["appVersion is invalid", (d, file) => (file.appVersion = 5)],
];

test("each broken part of a file has its own message", async () => {
	for (const [message, change] of REFUSED) await assert.rejects(planOf(change), {code: "invalid_backup", status: 400, message}, message);
});

test("a file with several errors names the first one, in the order of the lists", async () => {
	const first = async (message, ...changes) => assert.rejects(planOf(d => changes.forEach(change => change(d))), {message});
	const users = d => (d.users[4].role = "root");
	const characters = d => (d.characters[3].version = 0);
	const parties = d => (d.parties[1].createdAt = "x");
	const homebrew = d => (d.homebrew[2].id = "x");
	const npcs = d => (d.npcs[0].version = 0);
	const tables = d => (d.rollTables = 5);
	const settings = d => (d.settings = 5);
	await first("User #5 has an invalid role", settings, tables, npcs, homebrew, parties, characters, users);
	await first("Character #4 version is out of range", settings, tables, npcs, homebrew, parties, characters);
	await first("Party #2 createdAt is not a date", settings, tables, npcs, homebrew, parties);
	await first("Homebrew #3 has an invalid id", settings, tables, npcs, homebrew);
	await first("NPC #1 version is out of range", settings, tables, npcs);
	await first("The backup has an invalid list of roll tables", settings, tables);
	await first("Invalid settings", settings);
	// In one party: the members, then the log, then the notes, the signal and the fight.
	await first("Party #1 has an invalid member", d => (d.parties[0].log[0].at = "x"), d => (d.parties[0].members[4] = null));
	await first("Party #1 log time is not a date", d => (d.parties[0].createdAt = "x"), d => (d.parties[0].log[0].at = "x"));
	await first("Party #1 has invalid notes", d => (d.parties[0].signal = 5), d => (d.parties[0].notes = 5));
	await first("Party #1 has an invalid signal", d => (d.parties[0].initiative = 5), d => (d.parties[0].signal = 5));
});

test("a restore that cannot store its files changes nothing", async () => {
	const own = await backupWorld();
	const backup = new BackupService({...own, data: new DataService(own)});
	const file = packBackup(own.bundle());
	const state = () => JSON.stringify([own.auth.users, own.store.settings.data, ...["characters", "parties", "homebrew", "npcs", "rollTables"].map(key => own.store[key].all())]);
	const local = state();
	const {planDigest} = await backup.plan(file);
	await assert.rejects(backup.apply(file, "x"), {status: 409, code: "plan_changed"});
	// The last list of the restore has no folder, so the files of the other lists are there when it stops.
	await fs.rm(path.join(own.dir, "rollTables"), {recursive: true});
	await assert.rejects(backup.apply(file, planDigest), {
		status: 500, code: "restore_failed", message: "The restore failed before it changed anything. The data is unchanged.",
	});
	assert.equal(state(), local);
	for (const folder of ["characters", "parties", "homebrew", "npcs"]) assert.deepEqual(await fs.readdir(path.join(own.dir, folder)), [], folder);
	assert.deepEqual((await fs.readdir(own.dir)).filter(name => name.endsWith(".tmp") || name === "restore-pending.json"), []);
	assert.equal((await fs.readdir(path.join(own.dir, "pre-restore"))).length, 1);
	// With the folder, the same restore works: the memory and the disk have the same documents.
	await fs.mkdir(path.join(own.dir, "rollTables"));
	await backup.apply(file, planDigest);
	assert.equal(own.store.characters.get(idOf("hero-a")).data.name, "Hero A of the file");
	assert.deepEqual(own.auth.users.map(u => u.username), ["keeper", "alice", "bob", "zoe", "carl"], "the local accounts stay as they are");
	assert.deepEqual(own.auth.users.slice(3).map(u => [u.mustChangePassword, u.disabled]), [[true, undefined], [true, true]]);
	assert.deepEqual(JSON.parse(await fs.readFile(own.store.users.file, "utf8")).users, own.auth.users);
	assert.deepEqual(JSON.parse(await fs.readFile(own.store.settings.file, "utf8")), own.store.settings.data);
	// The restore writes only what is different.
	assert.deepEqual((await fs.readdir(path.join(own.dir, "characters"))).sort(), [`${idOf("hero-a")}.json`, `${idOf("hero-new")}.json`]);
	assert.deepEqual((await fs.readdir(path.join(own.dir, "homebrew"))), [`${idOf("brew-new")}.json`]);
	assert.deepEqual(JSON.parse(await fs.readFile(path.join(own.dir, "characters", `${idOf("hero-a")}.json`), "utf8")), own.store.characters.get(idOf("hero-a")));
	const again = await backup.plan(file);
	assert.deepEqual([again.summary.characters.identical, again.summary.users.added], [4, []]);
	assert.deepEqual(again.summary.parties, {inBundle: 2, added: 0, identical: 2, overwritten: []});
});

test("an account and a setting that change while a restore writes its files stay on the disk", async () => {
	for (const fails of [false, true]) {
		const own = await backupWorld();
		const {users, settings} = own.store;
		const {plan} = await new BackupService({...own, data: new DataService(own)}).plan(packBackup(own.bundle()));
		const nina = {id: idOf("nina"), username: "nina", role: "user", createdAt: DAY, passHash: null};
		const marker = path.join(own.dir, "restore-pending.json");
		// A folder at the place of a new file: the last step fails, and the restore goes back.
		if (fails) await fs.mkdir(path.join(own.dir, "characters", `${idOf("hero-new")}.json`));
		const restore = writeRestore(plan, {store: own.store, auth: own.auth, live: null, marker, preRestore: "x"});
		own.auth.users.push(nina);
		settings.data.registration = "code";
		await Promise.all([users.save(), settings.save()]);
		if (fails) await assert.rejects(restore, {code: "restore_failed"});
		else await restore;
		const onDisk = async single => JSON.parse(await fs.readFile(single.file, "utf8"));
		assert.deepEqual((await onDisk(users)).users, own.auth.users);
		assert.ok(own.auth.users.some(u => u.id === nina.id));
		assert.equal(own.auth.users.some(u => u.username === "zoe"), !fails);
		assert.deepEqual(await onDisk(settings), settings.data);
		assert.equal(settings.data.registration, "code");
	}
});

/** Starts a restore of the file, runs `meanwhile` while it writes its files, and returns the world and the promise. */
async function restoreWith (meanwhile, {fails = false} = {}) {
	const own = await backupWorld();
	const {plan} = await new BackupService({...own, data: new DataService(own)}).plan(packBackup(own.bundle()));
	if (fails) await fs.mkdir(path.join(own.dir, "characters", `${idOf("hero-new")}.json`));
	const restore = writeRestore(plan, {store: own.store, auth: own.auth, live: null, marker: path.join(own.dir, "restore-pending.json"), preRestore: "x"});
	meanwhile(own);
	return {own, restore};
}

test("a restore that goes back keeps the content rules that came while it wrote its files", async () => {
	const policy = {mode: "blacklist", sources: ["NEW"], entities: []};
	const {own, restore} = await restoreWith(({store}) => (store.settings.data.contentPolicy = policy), {fails: true});
	await assert.rejects(restore, {code: "restore_failed"});
	assert.deepEqual(own.store.settings.data.contentPolicy, policy);
	assert.deepEqual(JSON.parse(await fs.readFile(own.store.settings.file, "utf8")).contentPolicy, policy);
});

test("a restore stops when someone takes the name of a new account while it writes its files", async () => {
	const zoe = {id: idOf("other-zoe"), username: "Zoe", role: "user", createdAt: DAY, passHash: null};
	const {own, restore} = await restoreWith(({auth}) => auth.users.push(zoe));
	await assert.rejects(restore, {status: 409, code: "plan_changed"});
	assert.deepEqual(own.auth.users.map(u => u.username), ["keeper", "alice", "bob", "Zoe"]);
	assert.equal(own.store.characters.get(idOf("hero-a")).data.name, "Hero A");
	assert.deepEqual((await fs.readdir(own.dir)).filter(name => name.endsWith(".tmp") || name === "restore-pending.json"), []);
	assert.deepEqual(await fs.readdir(path.join(own.dir, "characters")), []);
});
