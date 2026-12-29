// The filters that the 5etools data writes as text, such as "level=1|school=E;D" for spells or "type=martial
// weapon|property=finesse;!heavy" for weapons.

const lc = s => String(s ?? "").toLowerCase();

/** The parts of a filter: Map of each name to its values, in lower case. The names come from the data. */
export function readFilter (text) {
	const parts = new Map();
	for (const part of (typeof text === "string" ? text : "").split("|")) {
		const at = part.indexOf("=");
		if (at <= 0) continue;
		const values = part.slice(at + 1).split(";").map(x => lc(x).trim()).filter(Boolean);
		parts.set(lc(part.slice(0, at)).trim(), values);
	}
	return parts;
}
