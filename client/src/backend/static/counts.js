// Coins and quantities of a character that has two copies. The newest value cannot win here: when the game master gives
// 10 gp while the player spends 1 gp, both changes count. So the table adds what the player changed to its own number.
import {parseChanges, parseField} from "../../../../shared/character-fields.js";

const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);

/** The number that a value stands for. NaN when it is none. */
function amount (group, value) {
	const n = group === "currency" ? value ?? 0 : value === null ? 0 : isObj(value) ? value.qty ?? 1 : NaN;
	return Number.isSafeInteger(n) ? n : NaN;
}

function read (data, {group, key}) {
	return (group === "currency" ? data.currency?.[key] : (data.inventory || []).find(e => e.id === key)) ?? null;
}

/** The new value at the table, or undefined when the change has no number to add. */
function add (group, have, before, value) {
	const [now, old, next] = [have, before, value].map(v => amount(group, v));
	if (Number.isNaN(now + old + next) || (next === old && now === old)) return undefined;
	const sum = Math.max(0, now + next - old);
	if (group === "currency") return sum;
	// A new item, or one that is gone at the table.
	if (have === null) return before === null || next > old ? value && {...value, qty: next - old} : null;
	if (value === null) return sum ? {...have, qty: sum} : null;
	return {...value, qty: sum};
}

/**
 * The save of a player for the copy at the table. `synced` is {base, told} of the last save: `base` is the version that
 * the player started from, and `told` has the first and the last value of each field. When the answer to that save got
 * lost, the player starts from the same version again, and the part that the table has already does not count twice.
 * Returns {changes, synced, moved}. With `moved`, the table has other values now than the player.
 */
export function addCounts (data, {version, changes}, synced) {
	const told = new Map(synced && synced.base !== null && synced.base === version ? Object.entries(synced.told) : []);
	const list = parseChanges(changes);
	// Told before, and the player took it back since.
	for (const [field, t] of told) if (!list.some(c => c.field === field)) list.push({field, old: t.value, value: t.old, age: 0});
	let moved = false;
	const out = list.map(c => {
		const f = parseField(c.field);
		if (!["currency", "inventory"].includes(f.group)) return c;
		const before = told.has(c.field) ? told.get(c.field).value : c.old;
		told.set(c.field, {old: told.has(c.field) ? told.get(c.field).old : c.old, value: c.value});
		const have = read(data, f);
		const value = add(f.group, have, before, c.value);
		if (value === undefined) return c;
		moved ||= JSON.stringify(value) !== JSON.stringify(c.value);
		return {...c, old: have, value, age: 0};
	});
	return {changes: out, synced: {base: Number.isSafeInteger(version) ? version : null, told: Object.fromEntries(told)}, moved};
}
