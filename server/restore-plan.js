// The plan of a restore: what the documents of a backup file become on this server, and what the admin has to know about
// it. It writes nothing and changes no document of the store. The accounts of this server always win.

import {sha256} from "./http.js";
import {bad, inviteCode} from "./backup-party.js";
import {readCharacters, readContentPolicy, readDmDocs, readHomebrew, readParties, readUsers} from "./restore-read.js";
import {HOMEBREW_MAX_FILES} from "./datasvc.js";
import {endShares, travels} from "./sidekicks.js";
import {turnWithout} from "../shared/initiative.js";
import {DM_DOCS} from "../shared/dm-docs.js";
import {EVERYBODY} from "../shared/npc/sidekick-share.js";

export const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/**
 * A character without the times of its last changes (shared/character-fields.js). A bundle does not have them: a
 * restored value is not a change that a player made.
 */
export const withoutTimes = ({times: _omit, ...doc}) => doc;
export const sameCharacter = (a, b) => same(withoutTimes(a), withoutTimes(b));
const withoutFlags = brew => ({...brew, verified: false, disabled: Boolean(brew.disabled)});
/** Two homebrew documents are the same when only the build flag "verified" and the shape of "disabled" differ. */
export const sameBrew = (a, b) => same(withoutFlags(a), withoutFlags(b));

const withoutVersion = ({version: _omit, ...part}) => part;
/** A part of a party from a file, with a version above the one of here. The same content stays as it is here. */
function afterLocal (part, local) {
	if (same(withoutVersion(part), withoutVersion(local))) return local;
	return {...part, version: Math.max(part.version || 0, local.version || 0) + 1};
}

// ---------------------------------------------------------------------------------------
// Accounts

/**
 * Finds the accounts of the file on this server, first by id and then by name. An account that is here stays as it is.
 * Returns {ids, added, mapped, unchanged, conflicts}. `ids` is a Map from the id in the file to the id here.
 */
function matchAccounts (fromFile, localUsers) {
	const localById = new Map(localUsers.map(u => [u.id, u]));
	const localByName = new Map(localUsers.map(u => [u.username.toLowerCase(), u]));
	const ids = new Map();
	const added = [];
	const mapped = [];
	const conflicts = [];
	let unchanged = 0;
	for (const user of fromFile) {
		const name = user.username.toLowerCase();
		const sameId = localById.get(user.id);
		const sameName = localByName.get(name);
		ids.set(user.id, !sameId && sameName ? sameName.id : user.id);
		if (sameId) {
			unchanged++;
			if (sameId.username.toLowerCase() === name) continue;
			conflicts.push({kind: "user-id", message: `The account id of "${user.username}" belongs to the local account "${sameId.username}"`});
		} else if (sameName) mapped.push({username: user.username, local: sameName.username});
		else added.push(user);
	}
	return {ids, added, mapped, unchanged, conflicts};
}

// ---------------------------------------------------------------------------------------
// Characters and parties. These documents are new, so the next functions change them in place.

/** Gives each party of the file the invite code that it has here, or a new one that no party has. */
function inviteCodes (localParties) {
	const local = new Map(localParties.map(p => [p.id, p.inviteCode]));
	const used = new Set(local.values());
	return partyId => {
		let code = local.get(partyId);
		if (code) return code;
		do code = inviteCode(); while (used.has(code));
		used.add(code);
		return code;
	};
}

/**
 * A character is in one party only. When it is in a party of this server that is not in the file, it stays there.
 * Returns the ones that the file has in another party: [{id, name, party}].
 */
function keepNewerParty (characters, parties, store) {
	const staying = [];
	for (const c of characters.values()) {
		const home = store.characters.get(c.id)?.partyId;
		if (!home || parties.has(home)) continue;
		const party = store.parties.get(home);
		if (!party?.members.some(m => m.characterId === c.id)) continue;
		if (c.partyId !== home) staying.push({id: c.id, name: c.data.name, party: party.name});
		c.partyId = home;
	}
	return staying;
}

/** The members of a party of the file that count, and the local characters that the file does not have. */
function membersOf (party, {characters, store, isKnownUser, limits}) {
	const seen = new Set();
	const members = party.members.filter(m => {
		const c = characters.get(m.characterId) || store.characters.get(m.characterId);
		// A membership counts only if both sides say so.
		const isMember = c && c.partyId === party.id && c.ownerId === m.userId && isKnownUser(m.userId) && !seen.has(m.characterId);
		seen.add(m.characterId);
		return isMember;
	});
	const localMembers = store.parties.get(party.id)?.members || [];
	for (const c of store.characters.all()) {
		if (c.partyId !== party.id || characters.has(c.id) || members.length >= limits.partyMembers) continue;
		if (members.some(m => m.characterId === c.id)) continue;
		const here = localMembers.find(m => m.characterId === c.id);
		members.push(here ? {...here} : {userId: c.ownerId, characterId: c.id, joinedAt: c.createdAt});
	}
	return members;
}

/** The fight without the characters that are no members. */
function fightOf ({initiative, members}) {
	const isHere = c => c.kind !== "pc" || c.characterId == null || members.some(m => m.characterId === c.characterId);
	const places = initiative.combatants.map(c => (isHere(c) ? c : null));
	return {...initiative, turn: turnWithout(places, initiative.turn), combatants: places.filter(Boolean)};
}

/** A sidekick that travels with the party neither here nor in the file goes on as a monster in the fight. */
function releaseSidekicks (party, npcCollections) {
	for (const c of party.initiative.combatants) {
		if (c.sidekick && !npcCollections.some(npcs => travels(party, npcs.get(c.npcId)))) delete c.sidekick;
	}
}

/**
 * Makes the characters and the parties of the file agree with each other and with this server. Returns the number of
 * repairs. A character in `staying` leaves the party of the file, and this is no repair.
 */
function matchParties ({characters, parties, staying, npcCollections, store, isKnownUser, limits}) {
	let repairs = 0;
	const stays = new Set(staying.map(c => c.id));
	for (const party of parties.values()) {
		const local = store.parties.get(party.id);
		const listed = party.members;
		party.members = membersOf(party, {characters, store, isKnownUser, limits});
		repairs += listed.filter(m => !party.members.includes(m) && !stays.has(m.characterId)).length;
		for (const {sharedWith} of party.sidekicks || []) if (sharedWith && sharedWith !== EVERYBODY) endShares(party, sharedWith);
		party.initiative = fightOf(party);
		releaseSidekicks(party, npcCollections);
		// An open page takes only a newer list and a newer treasury.
		for (const key of ["initiative", "treasury"]) if (party[key] && local?.[key]) party[key] = afterLocal(party[key], local[key]);
		if (!isKnownUser(party.dmId)) throw bad("A party refers to an unknown Dungeon Master");
	}
	for (const c of characters.values()) {
		if (!isKnownUser(c.ownerId)) throw bad("A character refers to an unknown account");
		if (!c.partyId) continue;
		const party = parties.get(c.partyId) || store.parties.get(c.partyId);
		if (party?.members.some(m => m.characterId === c.id)) continue;
		repairs++;
		c.partyId = null;
	}
	for (const party of parties.values()) {
		const isThere = m => characters.has(m.characterId) || store.characters.get(m.characterId);
		if (!party.members.every(isThere)) throw bad("A party lists a character that does not exist");
	}
	return repairs;
}

// ---------------------------------------------------------------------------------------
// Homebrew

/** The local document stays when the file has the same one: it knows if a build with it was fine. */
function matchBrews (fromFile, homebrew) {
	return new Map([...fromFile].map(([id, doc]) => {
		const local = homebrew.get(id);
		return [id, local && sameBrew(local, doc) ? local : doc];
	}));
}

/** What the homebrew files of this server and of the plan together do not allow. */
function brewConflicts (brews, homebrew) {
	const conflicts = [];
	const all = new Map([...homebrew.all().map(b => [b.id, b]), ...brews]);
	if (all.size > HOMEBREW_MAX_FILES) {
		conflicts.push({kind: "homebrew-limit", message: `The restore would give ${all.size} homebrew files (maximum ${HOMEBREW_MAX_FILES})`});
	}
	const owners = new Map();
	for (const brew of all.values()) {
		for (const {json} of brew.sources || []) {
			const key = String(json).toLowerCase();
			const isTaken = owners.has(key) && owners.get(key) !== brew.id;
			if (isTaken) conflicts.push({kind: "homebrew-source", message: `The source "${json}" is in two homebrew files`});
			owners.set(key, brew.id);
		}
	}
	return conflicts;
}

// ---------------------------------------------------------------------------------------
// The plan and its summary

/** What a list of the plan changes in a collection. `overwritten` has the ids, in their order. */
function compare (docs, collection, isSame = same) {
	const result = {inBundle: docs.size, added: 0, identical: 0, overwritten: []};
	for (const [id, doc] of docs) {
		const local = collection.get(id);
		if (!local) result.added++;
		else if (isSame(local, doc)) result.identical++;
		else result.overwritten.push(id);
	}
	result.overwritten.sort();
	return result;
}

/** `compare` with the names of the documents that the restore overwrites. */
function compareWithNames (docs, collection, nameOf, isSame) {
	const result = compare(docs, collection, isSame);
	return {...result, overwritten: result.overwritten.map(id => ({id, name: nameOf(docs.get(id)) || "?"}))};
}

const byUsername = (a, b) => a.username.localeCompare(b.username);

function accountSummary ({added, mapped, unchanged}, inBundle) {
	return {
		inBundle,
		unchanged,
		mapped: mapped.toSorted(byUsername),
		added: added.map(u => ({username: u.username, role: u.role, hasPassword: Boolean(u.passHash)})).sort(byUsername),
	};
}

/** The admin sees how many documents of the DMs there are. Their names are for the DM only. */
function dmSummary (dm, store) {
	return Object.fromEntries(dm.map(({kind, docs}) => {
		const result = compare(docs, store[kind.key]);
		return [kind.key, {...result, overwritten: result.overwritten.map(id => ({id}))}];
	}));
}

/**
 * The plan for an open backup file (backup-file.js): {summary, planDigest, plan}. `plan` has the final documents. The
 * summary has only counts, names and conflicts. The digest names exactly this plan on exactly this server.
 */
export function planRestore (file, {store, users, validateHomebrew, limits}) {
	const raw = file.data;
	const accounts = matchAccounts(readUsers(raw.users), users);
	const knownUsers = new Set([...users, ...accounts.added].map(u => u.id));

	const characters = readCharacters(raw.characters, accounts.ids, limits);
	const inviteCodeOf = inviteCodes(store.parties.all());
	const {parties, leftOut: rolls} = readParties(raw.parties, {accounts: accounts.ids, inviteCodeOf, limits});
	const staying = keepNewerParty(characters, parties, store);

	const {brews: fileBrews, leftOut: officialBrews} = readHomebrew(raw.homebrew, accounts.ids, validateHomebrew);
	const brews = matchBrews(fileBrews, store.homebrew);
	const lostUploaders = [...fileBrews.values()].filter(b => b.uploadedBy === null).length;

	const dm = DM_DOCS.map(kind => ({kind, docs: readDmDocs(kind, raw[kind.key], accounts.ids, limits)}));
	const npcCollections = [dm.find(x => x.kind.key === "npcs").docs, store.npcs];
	const partyRepairs = matchParties({characters, parties, staying, npcCollections, store, isKnownUser: id => knownUsers.has(id), limits});

	const contentPolicy = readContentPolicy(raw.settings, limits);
	const policyChanged = contentPolicy !== undefined && !same(contentPolicy, store.settings.data.contentPolicy || null);

	const summary = {
		bundle: {createdAt: file.createdAt, appVersion: file.appVersion, passwordHashes: file.passwordHashes},
		users: accountSummary(accounts, raw.users.length),
		newAdmins: accounts.added.filter(u => u.role === "admin").map(u => u.username).sort(),
		characters: compareWithNames(characters, store.characters, c => c.data.name, sameCharacter),
		parties: compareWithNames(parties, store.parties, p => p.name),
		homebrew: compareWithNames(brews, store.homebrew, b => b.name, sameBrew),
		...dmSummary(dm, store),
		contentPolicy: {changed: policyChanged},
		repairs: partyRepairs + lostUploaders,
		leftOut: [...rolls, ...officialBrews], // what does not fit any more: {kind, name}
		stays: staying.map(({name, party}) => ({name, party})),
		conflicts: [...accounts.conflicts, ...brewConflicts(brews, store.homebrew)],
	};
	// The invite code of a new party is random, so the digest leaves it out. It covers the rest of the plan.
	const memberIds = [...parties.values()].map(p => [p.id, p.members.map(m => m.characterId)]);
	return {
		summary,
		planDigest: sha256(`${file.digest}|${JSON.stringify(summary)}|${JSON.stringify(memberIds)}`),
		plan: {addedUsers: accounts.added, chars: characters, parties, brews, dm, contentPolicy: policyChanged ? contentPolicy : undefined},
	};
}
