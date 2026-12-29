// "Show to players in initiative": puts the characters, the sidekicks and the monsters of an encounter on the list.
import {get, put, storage} from "../../lib/api.js";
import {kindsOf, withFacts} from "./encounter-monsters.js";
import {fighters, monsterId} from "@shared/encounter-plan.js";
import {addCombatants, addWaiting, numbersOf, waitingOf, MAX_COMBATANTS} from "@shared/initiative.js";
import {monsterFields, newMonsters, newPlayer, newSidekick, npcFields} from "@shared/initiative.js";
import {newItemId} from "@shared/engine/item-id.js";
import {rollDice, d20Expr} from "@shared/dice.js";

/** The monsters of the encounter with their data as it is now. Those of the start come first. */
async function currentMonsters (encounter) {
	const keys = encounter.monsters.filter(m => m.key).map(m => `k=${encodeURIComponent(m.key)}`).join("&");
	const found = new Map((await get(`/api/data/monsters?${keys}`)).results.map(m => [m.k, m]));
	const own = encounter.monsters.some(m => m.npcId) ? new Map((await get("/api/npcs")).npcs.map(x => [x.id, x])) : null;
	// The monsters of the start get the first numbers, so that the players do not see a gap for those that arrive later.
	return encounter.monsters.map(m => withFacts(m, found, own)).filter(m => !m.deleted).sort((a, b) => (a.arrives || 1) - (b.arrives || 1));
}

/** The combatants that this list still misses: those of the start, and those that arrive `later`. */
function newCombatants ({initiative, encounter, party, sidekicks, monsters, options}) {
	const have = new Set(initiative.combatants.map(c => c.characterId).filter(Boolean));
	const inList = new Set(initiative.combatants.filter(c => c.sidekick).map(c => c.npcId));
	const {present, helpers} = fighters(encounter, party.members, sidekicks);
	const characters = present.filter(m => !have.has(m.characterId))
		.map(m => newPlayer({name: m.name, characterId: m.characterId, initBonus: m.summary?.initiative || 0}, newItemId));
	const added = [...characters, ...helpers.filter(x => !inList.has(x.id)).map(x => newSidekick(x, newItemId))];
	const later = [];
	const kinds = kindsOf(monsters);
	for (const m of monsters) {
		const fields = m.npc ? npcFields(m.npc) : monsterFields(m.entry || {k: m.key});
		const more = kinds.get(monsterId(m)).count > 1;
		const made = newMonsters([...numbersOf(initiative), ...added, ...later], m.name, m.count, fields, {...options, newId: newItemId, more});
		if (m.arrives) later.push(...made.map(c => ({...c, arrives: m.arrives})));
		else added.push(...made);
	}
	return {added, later};
}

/**
 * Puts the encounter on the initiative list, next to what is there. Returns "sent", "full" when the list has no room, or
 * "busy" when the list changed with each try.
 */
export async function sendToInitiative ({party, sidekicks, encounter}) {
	const url = `/api/parties/${party.id}/initiative`;
	const group = storage.get("ledger.initGroup", true);
	const auto = storage.get("ledger.initAuto", false);
	const roll = bonus => (auto ? rollDice(d20Expr(bonus || 0)).total : null);
	const monsters = await currentMonsters(encounter);
	let {initiative} = await get(url);
	// A player can send a value at the same moment. Then the server refuses, and the next try starts from its list.
	for (let tries = 0; tries < 4; tries++) {
		const {added, later} = newCombatants({initiative, encounter, party, sidekicks, monsters, options: {group, roll}});
		if ([...initiative.combatants, ...waitingOf(initiative)].length + added.length + later.length > MAX_COMBATANTS) return "full";
		const res = await put(url, {initiative: addWaiting(addCombatants(initiative, added), later), version: initiative.version || 0});
		if (!res.stale) return "sent";
		initiative = res.initiative;
	}
	return "busy";
}
