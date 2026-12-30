// The dice that grow with a class, such as Sneak Attack, for the sheet. The value comes from the class table at the
// level of that class. The data is untrusted, so every cell is checked.
import {lc, slug, stripTags} from "../util.js";
import {parseDice} from "../dice.js";

/** The table columns that the sheet shows. `damage` marks the rolls that are damage. */
const COLUMNS = new Map([
	["sneak attack", {damage: true}],
	["martial arts", {damage: true}],
	["rage damage", {damage: true}],
	["bardic die", {damage: false}],
]);

/** The 2014 bard has no column for its die. Its text gives these levels. */
const BARD_2014 = [[15, "1d12"], [10, "1d10"], [5, "1d8"], [1, "1d6"]];

function diceText (text) {
	const expr = stripTags(String(text)).replace(/\s+/g, "").toLowerCase();
	if (!/^\d*d\d+(\+\d*d\d+)*$/.test(expr)) return null;
	try {
		parseDice(expr);
		return expr.startsWith("d") ? `1${expr}` : expr;
	} catch {
		return null;
	}
}

/** The value of a cell: {value: "3d6", dice: true} or {value: "+2", dice: false}. null for an empty or unknown cell. */
export function cellValue (cell) {
	if (typeof cell === "string") {
		const expr = diceText(cell);
		return expr ? {value: expr, dice: true} : null;
	}
	if (cell?.type === "dice" && Array.isArray(cell.toRoll)) {
		const expr = diceText(cell.toRoll.slice(0, 4).map(d => `${d?.number || 1}d${d?.faces}`).join("+"));
		return expr ? {value: expr, dice: true} : null;
	}
	if (cell?.type === "bonus" && Number.isInteger(cell.value) && cell.value > 0) return {value: `+${cell.value}`, dice: false};
	return null;
}

/** The class dice of a character. `classes` are {key, cls, level} in the order of the classes. */
export function classDice (classes) {
	const out = [];
	for (const {key, cls, level} of classes) {
		const className = cls?.name;
		const shown = new Set();
		for (const group of cls?.classTableGroups || []) {
			(group.colLabels || []).forEach((raw, i) => {
				const name = stripTags(String(raw)).trim();
				const column = COLUMNS.get(name.toLowerCase());
				const found = column && !shown.has(name.toLowerCase()) ? cellValue(group.rows?.[level - 1]?.[i]) : null;
				if (!found) return;
				shown.add(name.toLowerCase());
				out.push({id: `${key}:${slug(name)}`, name, className, ...found, damage: column.damage});
			});
		}
		const isBard2014 = String(className).toLowerCase() === "bard" && cls?.source === "PHB";
		if (isBard2014 && level > 0 && !shown.has("bardic die")) {
			const [, value] = BARD_2014.find(([from]) => level >= from);
			out.push({id: `${key}:bardic-die`, name: "Bardic Die", className, value, dice: true, damage: false});
		}
	}
	return out;
}

/** The die in a column of the table of a class: "martial arts", or the "bardic die" for "bardic inspiration". */
export function columnDie (classes, name) {
	const labels = [lc(name), `${lc(name)} die`, `${lc(name)} dice`, lc(name).replace(/ inspiration$/, " die")];
	for (const {cls, level} of classes) {
		for (const group of cls?.classTableGroups || []) {
			const column = (group.colLabels || []).findIndex(label => labels.includes(stripTags(String(label)).toLowerCase().trim()));
			const cell = column >= 0 ? cellValue(group.rows?.[level - 1]?.[column]) : null;
			if (cell?.dice) return cell.value;
		}
	}
	return null;
}

/** Every die and every bonus in the tables of the classes and subclasses at their level: [{name, value, dice}]. */
export function tableValues (classes) {
	const out = [];
	for (const {cls, subclass, level} of classes) {
		for (const group of [...(cls?.classTableGroups || []), ...(subclass?.subclassTableGroups || [])]) {
			(group.colLabels || []).forEach((label, i) => {
				const cell = cellValue(group.rows?.[level - 1]?.[i]);
				if (cell) out.push({name: lc(stripTags(String(label))).trim(), ...cell});
			});
		}
	}
	return out;
}
