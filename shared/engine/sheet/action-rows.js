// The rows of the action list on the sheet, each with its counters and with the attack that it makes.
import {actionItems, actionList, rowResources, spellActions} from "../actions.js";
import {specialAttack} from "../natural-weapons.js";
import {attackFacts, rowAttack, turnAttacks} from "../turn-attacks.js";
import {lc} from "../../util.js";

/** Gives the names of the other rows that come from parts of the same feature. */
function partsBeside (rows) {
	const parts = rows.filter(row => row.from);
	return row => new Set(parts.filter(part => part.id !== row.id && part.featureId === row.featureId).map(part => lc(part.name)));
}

/** Gives the attack of a row, as {attack, attackWith}, or {} for a row that does not attack. */
function attackReader (rows, {attacks, inventory, idx, mod, ruleset, picked}) {
	const facts = attackFacts(attacks, inventory, idx, {mod, ruleset});
	const othersOf = partsBeside(rows);
	// The attacks that only this row makes, such as fangs that strike with a bonus action. The row can have the name of the weapon.
	const isOwn = (attack, row) => attack.action === row.type && [attack.feature, attack.name].some(name => lc(name) === lc(row.name));
	return row => {
		const own = attacks.filter(attack => isOwn(attack, row));
		const options = own.length ? own : turnAttacks(row, facts, othersOf(row));
		if (options.length) return rowAttack(row, options, picked?.[row.id]);
		const attack = specialAttack(row, attacks);
		return attack ? {attack} : {};
	};
}

/**
 * The action list: features and items by their texts, spells by their casting time. Each row names its counters. A row
 * that attacks has the values of this attack, and the weapons that the player can take for it.
 */
export function actionRows ({char, idx, mod, ruleset, actionSources, inventory: carried}, {inventory, spellcasting, pools, resources, attacks}) {
	const {features, expand} = actionSources;
	const spells = spellActions({sheet: {spellcasting}, pools}, idx);
	const {rows, more} = actionList([...features, ...actionItems(inventory, ruleset)], char.actionList, expand, spells);
	const attackOf = attackReader([...rows, ...more], {attacks, inventory: carried, idx, mod, ruleset, picked: char.actionList?.weapons});
	// The attack of a feature stands among the weapons, so the feature needs no second row in the same group.
	const isWeaponRow = row => row.type === "action" && !row.manual && attacks.some(a => a.ofFeature && a.isOption && a.feature === row.name);
	const complete = list => list
		.filter(row => !isWeaponRow(row))
		.map(row => ({...row, uses: rowResources(row, resources), ...attackOf(row)}));
	return {rows: complete(rows), more: complete(more)};
}

/** The attacks, with `inRow` for each one that the row of its feature shows. The box "Actions" then has no second row for it. */
export function markAttacksInRows (attacks, {rows, more}) {
	const weaponsOf = row => row.attackWith || (row.attack?.with ? [row.attack.with] : []);
	const inRows = new Set([...rows, ...more].flatMap(weaponsOf).map(weapon => weapon.id));
	return attacks.map(attack => (attack.action && inRows.has(attack.id) ? {...attack, inRow: true} : attack));
}
