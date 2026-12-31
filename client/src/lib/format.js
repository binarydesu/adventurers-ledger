// Formatting helpers for 5etools entities (spells, items, ...), returning plain strings.
import {stripTags, fmtMod} from "@shared/util.js";
import {DMG_TYPE_CODES} from "@shared/util.js";

export {fmtMod};
export {spellRange, spellRangeShort, spellDuration} from "@shared/spell-text.js";

const SCHOOLS = {
	__proto__: null, A: "Abjuration", C: "Conjuration", D: "Divination", E: "Enchantment", V: "Evocation", I: "Illusion", N: "Necromancy",
	T: "Transmutation", P: "Psionic",
};
const ORD = ["Cantrip", "1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th", "9th"];

export function spellLevelSchool (sp) {
	const school = SCHOOLS[sp.school] || sp.school || "";
	if (!sp.level) return `${school} cantrip`;
	return `${ORD[sp.level]}-level ${school.toLowerCase()}`;
}

export function spellLevelLabel (level) {
	return ORD[level] || String(level);
}

export function spellTime (sp) {
	const textOf = t => {
		const unit = t.unit === "bonus" ? "bonus action" : t.unit;
		const plural = t.number > 1 && !["bonus", "reaction", "action"].includes(t.unit) ? "s" : "";
		return `${t.number} ${unit}${plural}${t.condition ? `, ${stripTags(t.condition)}` : ""}`;
	};
	return (sp.time || []).map(textOf).join(" or ");
}

/** The material that a spell needs, for example "a bit of wool", or "" if the data does not say it. */
export function spellMaterial (sp) {
	const m = sp.components?.m;
	const text = typeof m === "string" ? m : m?.text;
	return typeof text === "string" ? stripTags(text) : "";
}

export function spellComponents (sp) {
	const c = sp.components || {};
	const parts = [];
	if (c.v) parts.push("V");
	if (c.s) parts.push("S");
	if (c.m) parts.push(spellMaterial(sp) ? `M (${spellMaterial(sp)})` : "M");
	if (c.r) parts.push("R");
	return parts.join(", ");
}

export function isConcentration (sp) {
	return (sp?.duration || []).some(d => d.concentration);
}

export function isRitual (sp) {
	return Boolean(sp?.meta?.ritual);
}

export const RARITY = r => (r && r !== "none" ? r : "");

export function itemTypeLine (item) {
	const parts = [];
	const t = String(item.type || "").split("|")[0];
	const TYPES = {
		__proto__: null, LA: "Light armor", MA: "Medium armor", HA: "Heavy armor", S: "Shield", M: "Melee weapon", R: "Ranged weapon",
		A: "Ammunition", AT: "Artisan's tools", INS: "Instrument", GS: "Gaming set", T: "Tool", SCF: "Spellcasting focus", G: "Adventuring gear",
		P: "Potion", RG: "Ring", RD: "Rod", WD: "Wand", SC: "Scroll", ST: "Staff", W: "Wondrous item", TAH: "Tack and harness",
		FD: "Food and drink", TG: "Trade good", MNT: "Mount", VEH: "Vehicle", SHP: "Ship", AF: "Ammunition", EXP: "Explosive", OTH: "Other",
	};
	if (item.wondrous) parts.push("Wondrous item");
	else if (item.staff && !item.weapon) parts.push("Staff");
	else if (TYPES[t]) {
		const type = `${item.weaponCategory ? `${item.weaponCategory} ` : ""}${TYPES[t].toLowerCase()}`;
		parts.push(type.replace(/^\w/, c => c.toUpperCase()));
	}
	if (RARITY(item.rarity)) parts.push(item.rarity);
	if (item.reqAttune) parts.push(`requires attunement${typeof item.reqAttune === "string" ? ` ${stripTags(item.reqAttune)}` : ""}`);
	return parts.join(", ");
}

export function damageType (code) {
	return DMG_TYPE_CODES[code] || code || "";
}

export function coinsText (c) {
	return ["pp", "gp", "ep", "sp", "cp"].filter(k => c?.[k]).map(k => `${c[k]} ${k}`).join(" ") || "0 gp";
}

/** The name of the list of all spells that a class can prepare. Only some classes, such as the wizard, have a book. */
export const bookTitle = ({fromBook, className}, t) => t(fromBook ? "sheet.spellbookTitle" : "sheet.spellListTitle", {cls: className});
