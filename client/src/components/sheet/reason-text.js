// The reasons for the values and the rolls of the sheet in words.
import {displayName, fmtMod} from "@shared/util.js";

/** What changes a roll: "Plate Armor (no training)". `note` is from gear-rules.js. */
export const reasonName = (t, {name, note}) => (note ? `${name} (${t(`why.note.${note}`)})` : name);

/** The name of a part of a value, see shared/engine/parts.js. */
export function partName (t, {name, label, of: owner}) {
	if (name) return name;
	const [kind, of] = label.split(".");
	const word = of ? t(`${kind}.${of}`) : t(`why.part.${kind}`);
	return owner ? `${word} (${owner})` : word;
}

/** The parts of a value: "Dexterity +3, Proficiency +2". The first part of a value like the armor class has no sign. */
export function partsText (t, parts, {isTotal = false} = {}) {
	return parts.map((part, i) => `${partName(t, part)} ${isTotal && !i ? part.value : fmtMod(part.value)}`).join(", ");
}

/** Where the capacity comes from: "Strength 16 × 15, size Large × 2, Powerful Build × 2". See shared/engine/sheet/load.js. */
export function loadReasons (t, {strength, reasons}) {
	const word = ({size, name}) => name || t("movement.size", {size: t(`size.${size}`)});
	return [`${t("ability.str")} ${strength} × 15`, ...reasons.map(reason => `${word(reason)} × ${reason.times}`)].join(", ");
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

/** What a form says about spells, or null when the character can cast them all. */
export function castingText (form, t) {
	if (!form || form.casts === "all") return null;
	return form.casts.length ? t("comp.ws.castOnly", {names: form.casts.join(", ")}) : t("comp.ws.noCast", {name: form.name});
}
