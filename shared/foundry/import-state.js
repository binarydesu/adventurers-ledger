// The play state of an imported character: hit points, slots, uses and charges.

import {at, int} from "./actor-file.js";
import {entryCharges, placeCounters} from "./uses.js";
import {newState} from "../character.js";
import {evaluate} from "../engine/evaluate.js";
import {resolveItem} from "../engine/items.js";
import {MAX_XP} from "../leveling.js";

/** The state of a character has at most 200 counters. */
const MAX_COUNTERS = 200;

/** The used slots of each level. Foundry has the ones that are left. */
function slotsUsed (system, slots) {
	return slots.slice(0, 9).map((max, i) => {
		const left = at(system, "spells", `spell${i + 1}`, "value");
		return left == null ? 0 : Math.max(0, Math.min(20, max - int(left, 0, 99, max)));
	});
}

/** The used pact slots, or null. */
function pactUsed (system, pact) {
	const left = at(system, "spells", "pact", "value");
	if (left == null || !pact?.count) return null;
	return Math.max(0, Math.min(10, pact.count - int(left, 0, 99, pact.count)));
}

function hitDiceUsed (classItems, find, idx) {
	const used = {};
	for (const it of classItems) {
		const cls = find(idx.classes, it);
		const spent = int(at(it.system, "hd", "spent"), 0, 40, 0);
		if (!cls || !spent) continue;
		const die = `d${cls.hd?.faces || 8}`;
		used[die] = Math.min(40, (used[die] || 0) + spent);
	}
	return used;
}

const usesSpent = (item, max) => int(at(item.system, "uses", "spent"), 0, max, 0);

/** The spent uses of the counters and the spent charges of the items: id -> number. */
function resourcesUsed ({items, inventory, sources, counters, idx}) {
	const placed = placeCounters(counters, items).slice(0, MAX_COUNTERS).map(([counter, item]) => [counter.id, usesSpent(item, counter.max)]);
	const used = Object.fromEntries(placed.filter(([, spent]) => spent));
	const room = MAX_COUNTERS - Object.keys(used).length;
	// The charges of an item stay with its entry. `sources` has the item of the actor for each entry.
	const charges = inventory.map((entry, i) => {
		const charged = entryCharges(entry, resolveItem(idx, entry));
		return [charged?.id, charged ? usesSpent(sources[i], charged.max) : 0];
	});
	return {...used, ...Object.fromEntries(charges.filter(([, spent]) => spent).slice(0, room))};
}

/**
 * The state for `char`, which has everything else already. `hint` is the character from the flag of this app, or null.
 * `sources` are the items of the inventory (readInventory), and `find` finds an entry by its name.
 */
export function readState (system, char, {idx, items, sources, find, hint}) {
	// Exhaustion comes first, because it can lower the maximum of the hit points, the Modes, because they give
	// counters, and the active effects, because they can change the maximum of the hit points.
	const state = {
		...newState(),
		exhaustion: int(at(system, "attributes", "exhaustion"), 0, 10, 0),
		...(hint?.state.modes ? {modes: hint.state.modes} : {}),
		activeEffects: hint?.state.activeEffects || [],
	};
	const {sheet} = evaluate({...char, state}, idx);
	const {slots, pact} = sheet.spellcasting;

	const hitPoints = at(system, "attributes", "hp", "value");
	if (hitPoints != null) state.hp.current = int(hitPoints, 0, Math.max(0, sheet.hp.max), null);
	state.hp.temp = int(at(system, "attributes", "hp", "temp"), 0, 9999, 0);
	const death = at(system, "attributes", "death");
	state.deathSaves = {success: int(at(death, "success"), 0, 3, 0), fail: int(at(death, "failure"), 0, 3, 0)};
	const xp = int(at(system, "details", "xp", "value"), 0, MAX_XP, 0);
	if (xp) state.xp = xp; // Foundry has 0 also for a group that does not count them
	state.inspiration = at(system, "attributes", "inspiration") === true;
	state.slotsUsed = slotsUsed(system, slots);
	const pactSlots = pactUsed(system, pact);
	if (pactSlots !== null) state.pactUsed = pactSlots;
	state.hitDiceUsed = hitDiceUsed(items.filter(i => i.type === "class"), find, idx);

	// The pool of the variant "spell points", from an export of this app.
	const pool = items.find(i => i.type === "feat" && Array.isArray(i.flags.spellPoints));
	if (pool) {
		const high = pool.flags.spellPoints.filter(n => Number.isInteger(n) && n >= 6 && n <= 9);
		state.spellPoints = {used: usesSpent(pool, 9999), high};
	}
	const others = items.filter(i => i !== pool);
	state.resourcesUsed = resourcesUsed({items: others, inventory: char.inventory, sources, counters: sheet.resources, idx});
	if (hint?.state.scoreChange) state.scoreChange = hint.state.scoreChange;
	return state;
}
