// What the tests of the old files compare. The script that makes the files (make.mjs) and the test use both functions.
import assert from "node:assert/strict";

const isObj = v => v !== null && typeof v === "object";

/** Everything in `old` is also in `now`, with the same value. `now` can have more, for example a new field. */
export function assertKept (old, now, where = "") {
	if (!isObj(old)) return assert.deepEqual(now, old, where);
	assert.ok(isObj(now), `${where} is missing`);
	if (Array.isArray(old)) assert.equal(now.length, old.length, `${where} has another length`);
	for (const [key, value] of Object.entries(old)) {
		assert.ok(Object.hasOwn(now, key) || value === undefined, `${where}.${key} is missing`);
		assertKept(value, now[key], `${where}.${key}`);
	}
}

/** The most important values of a sheet, as plain JSON. `summary` is the result of computeSummary. */
export function sheetValues ({sheet, pending}, summary) {
	const totals = list => Object.fromEntries(Object.entries(list).map(([key, v]) => [key, v.total]));
	return JSON.parse(JSON.stringify({
		summary, pending,
		scores: sheet.scores, saves: totals(sheet.saves), skills: totals(sheet.skills), senses: sheet.senses, speed: sheet.speed, hitDice: sheet.hitDice,
		proficiencies: sheet.proficiencies, resist: sheet.resist, immune: sheet.immune, conditionImmune: sheet.conditionImmune,
		attacks: sheet.attacks.map(a => [a.name, a.toHit, a.damage]),
		effects: sheet.effects.map(e => e.name), spellEffects: sheet.spellEffects.map(e => e.key),
		spellcasting: sheet.spellcasting.classes.map(c => [c.classKey, c.dc, c.attack, c.cantrips, c.prepared, c.spellbook]),
		inventory: sheet.inventory.map(i => [i.name, i.qty, i.weight]), carry: sheet.carry,
		counters: sheet.resources.map(r => [r.id, r.max]),
	}));
}
