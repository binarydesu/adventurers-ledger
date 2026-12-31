// The reasons for the values and the rolls of the sheet in words.
import {displayName, fmtMod} from "@shared/util.js";

/** What changes a roll: "Plate Armor (no training)". `note` is from gear-rules.js. */
export const reasonName = (t, {name, note}) => (note ? `${name} (${t(`why.note.${note}`)})` : name);

/** The name of a part of a value, see shared/engine/parts.js. */
export function partName (t, {name, label, from}) {
	if (name) return name;
	const [kind, of] = label.split(".");
	const word = of ? t(`${kind}.${of}`) : t(`why.part.${kind}`);
	return from ? `${word} (${from})` : word;
}

/** The parts of a value: "Dexterity +3, Proficiency +2". The first part of a value like the armor class has no sign. */
export function partsText (t, parts, {isTotal = false} = {}) {
	return parts.map((part, i) => `${partName(t, part)} ${isTotal && !i ? part.value : fmtMod(part.value)}`).join(", ");
}

/**
 * The defenses of a kind with what gives them: "Cold, Fire (Ring of Resistance)". Values from the same source stand together.
 * One without a source is from the player.
 */
export function defenseText (t, sheet, kind) {
	const bySource = new Map();
	for (const value of sheet[kind]) {
		const from = sheet.defenseSources[kind][value].join(", ") || t("why.part.custom");
		bySource.set(from, [...(bySource.get(from) || []), displayName(value)]);
	}
	return [...bySource].map(([from, values]) => `${values.join(", ")} (${from})`).join(", ");
}
