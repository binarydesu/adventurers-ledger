// Reads the lists of a backup file. Each function checks one list and builds its documents again field by field, in the
// form of the store. A wrong value is an error with a message for the admin, and the first one in the file counts.
// Nothing here looks at the documents of this server: restore-plan.js compares the two.
//
// `accounts` is a Map from the id of an account in the file to its id on this server.

import {isId} from "./store.js";
import {readInitiative} from "./initiative-state.js";
import {bad, date, dmDocs, int, isObj, partyContent, partyRules, str} from "./backup-party.js";
import {USERNAME_RE, PASSHASH_RE} from "./auth.js";
import {DataError} from "./data/sanitize.js";
import {OfficialSourceError} from "./homebrew-file.js";
import {validateCharacter, validateSummary, ValidationError} from "../shared/character.js";
import {POLICY_KINDS, SOURCE_ID_RE} from "../shared/engine/sources.js";
import {ROLL_TEXT_MAX} from "../shared/roll-table.js";
import {EVERYBODY} from "../shared/npc/sidekick-share.js";
import {readRollResult} from "../shared/dice.js";

const ROLL_KINDS = new Set(["attack", "damage", "check", "save", "initiative", "other"]);
const SIGNAL_KINDS = ["short", "long", "level"];

function accountOf (accounts, id, what) {
	const here = typeof id === "string" ? accounts.get(id) : undefined;
	if (!here) throw bad(`${what} refers to an unknown account`);
	return here;
}

/** The result of `check`. An error of the type `Known` becomes one of the backup, with `what` in front of its message. */
function checked (what, Known, check) {
	try {
		return check();
	} catch (e) {
		if (e instanceof Known) throw bad(`${what}: ${e.message}`);
		throw e;
	}
}

// ---------------------------------------------------------------------------------------
// Accounts and characters

function checkUser (u, what) {
	if (!isObj(u)) throw bad(`${what} is not an object`);
	if (!isId(u.id)) throw bad(`${what} has an invalid id`);
	if (typeof u.username !== "string" || !USERNAME_RE.test(u.username)) throw bad(`${what} has an invalid name`);
	if (!["admin", "user"].includes(u.role)) throw bad(`${what} has an invalid role`);
	if (u.passHash != null && (typeof u.passHash !== "string" || !PASSHASH_RE.test(u.passHash))) throw bad(`${what} has an invalid password hash`);
}

/** The accounts of the file. No id and no name is there twice. */
export function readUsers (list) {
	const ids = new Set();
	const names = new Set();
	return list.map((u, i) => {
		const what = `User #${i + 1}`;
		checkUser(u, what);
		const name = u.username.toLowerCase();
		if (ids.has(u.id) || names.has(name)) throw bad(`${what} is a duplicate`);
		ids.add(u.id);
		names.add(name);
		return {
			id: u.id,
			username: u.username,
			role: u.role,
			createdAt: date(u.createdAt, `${what} createdAt`),
			disabled: u.disabled === true,
			mustChangePassword: u.mustChangePassword === true,
			passHash: u.passHash || null,
		};
	});
}

/** The characters: Map id -> document. */
export function readCharacters (list, accounts, limits) {
	const characters = new Map();
	list.forEach((c, i) => {
		const what = `Character #${i + 1}`;
		if (!isObj(c)) throw bad(`${what} is not an object`);
		if (!isId(c.id)) throw bad(`${what} has an invalid id`);
		if (characters.has(c.id)) throw bad(`${what} is a duplicate`);
		if (c.partyId != null && !isId(c.partyId)) throw bad(`${what} has an invalid party`);
		const data = checked(what, ValidationError, () => validateCharacter(c.data));
		if (JSON.stringify(data).length > limits.characterBytes) throw bad(`${what} is too large`);
		const summary = checked(what, ValidationError, () => validateSummary(c.summary));
		characters.set(c.id, {
			id: c.id,
			ownerId: accountOf(accounts, c.ownerId, what),
			partyId: c.partyId || null,
			createdAt: date(c.createdAt, `${what} createdAt`),
			updatedAt: date(c.updatedAt, `${what} updatedAt`),
			version: int(c.version, 1, 1e9, `${what} version`),
			data,
			summary,
		});
	});
	return characters;
}

// ---------------------------------------------------------------------------------------
// Parties

function readMember (m, what, accounts) {
	if (!isObj(m) || !isId(m.characterId)) throw bad(`${what} has an invalid member`);
	const hasLevel = m.level != null;
	if (hasLevel && (!Number.isInteger(m.level) || m.level < 1 || m.level > 20)) throw bad(`${what} has a member with an invalid level`);
	return {
		userId: accountOf(accounts, m.userId, what),
		characterId: m.characterId,
		joinedAt: date(m.joinedAt, `${what} joinedAt`),
		...(hasLevel ? {level: m.level} : {}),
	};
}

/** An entry of the roll log. */
function readRoll (e, what, number, accounts) {
	const result = isObj(e) ? readRollResult(e.result) : null;
	if (!result || !isId(e.id)) throw bad(`${what} has an invalid log entry`);
	const entry = {
		id: e.id,
		at: date(e.at, `${what} log time`),
		userId: accountOf(accounts, e.userId, `${what} log entry ${number}`),
		username: str(e.username, 64, `${what} log user`, {required: true}),
		characterId: e.characterId ?? null,
		characterName: str(e.characterName, 80, `${what} log name`),
		label: str(e.label, 80, `${what} log label`),
		// An entry from before the roll tables has no text.
		...(e.text === undefined ? {} : {text: str(e.text, ROLL_TEXT_MAX, `${what} log text`)}),
		kind: ROLL_KINDS.has(e.kind) ? e.kind : "other",
		secret: e.secret === true,
		result,
	};
	if (entry.characterId !== null && !isId(entry.characterId)) throw bad(`${what} has an invalid log entry`);
	return entry;
}

/** The fight of a party, with the same checks as one from the API. The version stays. */
function readFight (init, what) {
	const fight = readInitiative(init, {
		fail: message => bad(`${what}: ${message}`),
		isMember: () => true, // the plan looks at the members later, when it knows them all
		isSidekick: () => true, // the same
	});
	// A list from an older version has no such field, and it stays as it is.
	for (const key of ["waiting", "removed", "usedNames"]) if (!Array.isArray(init[key])) delete fight[key];
	if (Number.isSafeInteger(init.version) && init.version > 0) fight.version = init.version;
	return fight;
}

function readSignal (signal, what) {
	if (!isObj(signal) || !isId(signal.id) || !SIGNAL_KINDS.includes(signal.kind)) throw bad(`${what} has an invalid signal`);
	return {id: signal.id, kind: signal.kind, at: date(signal.at, `${what} signal time`)};
}

/** A share with one player goes to the account that this user has here. */
function shareHere (sidekick, accounts) {
	const {sharedWith} = sidekick;
	return sharedWith && sharedWith !== EVERYBODY ? {...sidekick, sharedWith: accounts.get(sharedWith) ?? null} : sidekick;
}

function readParty (p, what, {accounts, inviteCodeOf}) {
	const party = {
		id: p.id,
		...partyRules(p, what),
		dmId: accountOf(accounts, p.dmId, what),
		inviteCode: inviteCodeOf(p.id),
		members: p.members.map(m => readMember(m, what, accounts)),
		log: p.log.map((e, i) => readRoll(e, what, i + 1, accounts)),
		initiative: null, // the last check, but its place is here
		createdAt: date(p.createdAt, `${what} createdAt`),
		...partyContent(p, what),
	};
	if (party.sidekicks) party.sidekicks = party.sidekicks.map(x => shareHere(x, accounts));
	if (p.signal != null) party.signal = readSignal(p.signal, what);
	party.initiative = readFight(p.initiative, what);
	return party;
}

/**
 * The parties: {parties: Map id -> document, leftOut}. `leftOut` has the rolls that are longer than any roll of the API.
 * A file has no invite codes. `inviteCodeOf(partyId)` gives one.
 */
export function readParties (list, {accounts, inviteCodeOf, limits}) {
	const parties = new Map();
	const leftOut = [];
	const fits = roll => JSON.stringify(roll).length <= limits.partyLogEntryBytes;
	list.forEach((p, i) => {
		const what = `Party #${i + 1}`;
		if (!isObj(p)) throw bad(`${what} is not an object`);
		if (!isId(p.id)) throw bad(`${what} has an invalid id`);
		if (parties.has(p.id)) throw bad(`${what} is a duplicate`);
		if (!Array.isArray(p.members) || p.members.length > limits.partyMembers) throw bad(`${what} has an invalid member list`);
		if (!Array.isArray(p.log) || p.log.length > limits.partyLog) throw bad(`${what} has an invalid log`);
		const party = readParty(p, what, {accounts, inviteCodeOf});
		for (const roll of party.log) if (!fits(roll)) leftOut.push({kind: "roll", name: `${p.name}: ${roll.username}`});
		parties.set(party.id, {...party, log: party.log.filter(fits)});
	});
	return {parties, leftOut};
}

// ---------------------------------------------------------------------------------------
// Homebrew, the documents of the DMs, and the settings

function readQuarantine (quarantined, what) {
	if (quarantined == null) return null;
	if (!isObj(quarantined)) throw bad(`${what} has an invalid quarantine`);
	return {
		at: date(quarantined.at, `${what} quarantine time`),
		reason: str(quarantined.reason, 500, `${what} quarantine reason`) || "",
	};
}

/** The entries that the first upload left out: their names stay for the data check. */
function readLeftOut (leftOut, what) {
	const isValid = isObj(leftOut) && Number.isInteger(leftOut.n) && leftOut.n >= 1 && Array.isArray(leftOut.names);
	if (!isValid) throw bad(`${what} has an invalid list of left out entries`);
	return {n: leftOut.n, names: leftOut.names.slice(0, 5).map(name => str(name, 120, `${what} entry name`) || "")};
}

function readBrew (h, what, content, accounts) {
	const quarantined = readQuarantine(h.quarantined, what);
	const doc = {
		id: h.id,
		name: str(h.name, 120, `${what} name`, {required: true}),
		uploadedBy: typeof h.uploadedBy === "string" ? accounts.get(h.uploadedBy) ?? null : null,
		uploadedAt: date(h.uploadedAt, `${what} uploadedAt`),
		count: content.count,
		sources: content.sources,
		data: content.data,
		verified: false, // a file never says that a build with it was fine
		quarantined,
	};
	if (h.leftOut != null) doc.leftOut = readLeftOut(h.leftOut, what);
	if (h.disabled === true) doc.disabled = true;
	return doc;
}

/** What a homebrew file holds after its check, or null for a file with a source that is official now. */
function contentOf (h, validateHomebrew) {
	try {
		return validateHomebrew(JSON.stringify(h.data));
	} catch (e) {
		if (e instanceof OfficialSourceError) return null;
		throw e;
	}
}

/** The homebrew files: {brews: Map id -> document, leftOut}. `leftOut` has the ones with a source that is official now. */
export function readHomebrew (list, accounts, validateHomebrew) {
	const brews = new Map();
	const leftOut = [];
	list.forEach((h, i) => {
		const what = `Homebrew #${i + 1}`;
		if (!isObj(h)) throw bad(`${what} is not an object`);
		if (!isId(h.id)) throw bad(`${what} has an invalid id`);
		if (brews.has(h.id)) throw bad(`${what} is a duplicate`);
		const content = checked(what, DataError, () => contentOf(h, validateHomebrew));
		if (content) brews.set(h.id, readBrew(h, what, content, accounts));
		else leftOut.push({kind: "homebrew", name: str(h.name, 120, `${what} name`, {required: true})});
	});
	return {brews, leftOut};
}

/** The documents of one kind that belong to a DM (shared/dm-docs.js): Map id -> document. */
export function readDmDocs (kind, list, accounts, limits) {
	const docs = new Map();
	const perAccount = new Map();
	for (const {raw, what, id, createdAt, updatedAt, data} of dmDocs(kind, list, limits.dmDocs)) {
		const ownerId = accountOf(accounts, raw.ownerId, what);
		const count = (perAccount.get(ownerId) || 0) + 1;
		if (count > kind.max) throw bad(`An account has too many ${kind.word}s in the backup (maximum ${kind.max})`);
		perAccount.set(ownerId, count);
		docs.set(id, {id, ownerId, version: int(raw.version, 1, 1e9, `${what} version`), createdAt, updatedAt, data});
	}
	return docs;
}

function readPolicy (policy, limits) {
	if (!isObj(policy) || !["whitelist", "blacklist"].includes(policy.mode)) throw bad("Invalid content policy");
	if (!Array.isArray(policy.sources) || policy.sources.length > limits.policySources) throw bad("Invalid content policy sources");
	if (!Array.isArray(policy.entities) || policy.entities.length > limits.policyEntities) throw bad("Invalid content policy entries");
	const sourceId = value => {
		const id = str(value, 80, "policy source", {required: true});
		if (!SOURCE_ID_RE.test(id)) throw bad("Invalid source id in the content policy");
		return id;
	};
	return {
		mode: policy.mode,
		sources: [...new Set(policy.sources.map(sourceId))],
		entities: policy.entities.map(e => {
			if (!isObj(e) || !POLICY_KINDS.includes(e.kind)) throw bad("Unknown entry kind in the content policy");
			return {kind: e.kind, name: str(e.name, 200, "policy entry", {required: true}), source: sourceId(e.source)};
		}),
	};
}

/** The content policy of the settings, or undefined. A file with any other setting is refused. */
export function readContentPolicy (settings, limits) {
	if (settings === undefined) return undefined;
	if (!isObj(settings)) throw bad("Invalid settings");
	for (const key of Object.keys(settings)) if (key !== "contentPolicy") throw bad(`Unknown setting "${key}"`);
	return settings.contentPolicy == null ? undefined : readPolicy(settings.contentPolicy, limits);
}
