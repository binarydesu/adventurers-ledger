// REST API. Every handler checks authentication and object-level authorization explicitly.
import fs from "node:fs/promises";
import path from "node:path";
import {registerAccounts} from "./accounts.js";
import {registerAdmin, registerContentPolicy} from "./admin.js";
import {apiHelpers} from "./api-helpers.js";
import {registerBackupApi} from "./backup-api.js";
import {checkCharacterRoom} from "./character-limit.js";
import {registerCharacters, registerSaves} from "./characters.js";
import {registerClocks} from "./clocks.js";
import {registerDiceLog} from "./dice-log.js";
import {registerEncounters} from "./encounters.js";
import {registerHomebrew} from "./homebrew-api.js";
import {HttpError, randomToken, sendJson} from "./http.js";
import {registerInitiative} from "./initiative-api.js";
import {registerLoot} from "./loot.js";
import {registerNotes} from "./notes.js";
import {registerNpcs} from "./npcs.js";
import {registerMembers, registerParties, registerSignals} from "./parties.js";
import {registerRollTables} from "./roll-tables.js";
import {registerRulesData} from "./rules-data.js";
import {registerSidekicks} from "./sidekicks.js";
import {newId} from "./store.js";
import {registerTrash} from "./trash.js";
import {registerTreasury} from "./treasury.js";
import {ValidationError} from "../shared/character.js";

export function registerApi (router, deps) {
	const {store, live} = deps;
	const helpers = apiHelpers(deps);
	const {requireUser, limit, getParty, publishCharacter, setData, sidekicks, charListItem, emptyParty, partyView} = helpers;

	registerAccounts(router, deps, helpers);
	registerAdmin(router, deps, helpers);
	registerContentPolicy(router, deps, helpers);
	registerRulesData(router, deps, helpers);
	registerCharacters(router, deps, helpers);
	registerSaves(router, deps, helpers);
	registerParties(router, deps, helpers);
	registerMembers(router, deps, helpers);
	registerSignals(router, deps, helpers);
	registerDiceLog(router, deps, helpers);
	registerInitiative(router, deps, helpers);
	registerHomebrew(router, deps, helpers);

	registerNotes(router, {store, live, getParty, limit});
	registerClocks(router, {store, live, getParty, limit});
	registerRollTables(router, deps, {requireUser, limit});
	// Party treasury (server/treasury.js)
	registerTreasury(router, deps, {requireUser, getParty, limit, publishCharacter, setData});
	registerLoot(router, deps, {requireUser, getParty, limit});
	registerEncounters(router, deps, {requireUser, getParty, limit});
	const follow = registerSidekicks(router, deps, {getParty, limit, sidekicks});
	registerNpcs(router, deps, {requireUser, limit, follow});
	registerBackupApi(router, deps);
	registerTrash(router, deps, {requireUser, limit, kinds: new Map([
		["character", {
			list: "characters",
			row: ({data, summary}) => ({name: data.name, ruleset: data.ruleset, summary: summary || null}),
			restore: async (ctx, old, done) => {
				checkCharacterRoom(store, ctx.user.id);
				// A backup can have brought the same character back in the meantime. Then this one is a second one.
				const doc = {...old, id: store.characters.get(old.id) ? newId() : old.id, version: old.version + 1};
				await done(store.characters.put(doc));
				sendJson(ctx.res, 200, {character: charListItem(doc)});
			},
		}],
		["party", {
			list: "parties",
			row: ({name, ruleset}) => ({name, ruleset}),
			restore: async (ctx, old, done) => {
				const taken = store.parties.get(old.id) || deps.awayParty?.(old.id);
				const party = {...emptyParty(ctx.user), ...old, id: taken ? newId() : old.id};
				await done(store.parties.put(party));
				sendJson(ctx.res, 200, {party: partyView(party, "dm", ctx.user)});
			},
		}],
	])});

	// Validation errors from shared/character.js map to 400.
	return {
		mapError (e) {
			if (e instanceof ValidationError) return new HttpError(400, "validation", e.message);
			return e;
		},
	};
}

export async function readSetupToken (storageDir) {
	const file = path.join(storageDir, "setup-token.txt");
	try {
		return (await fs.readFile(file, "utf8")).trim();
	} catch {
		const token = randomToken(18);
		await fs.writeFile(file, `${token}\n`, {mode: 0o600});
		return token;
	}
}
