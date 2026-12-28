// Formatting helpers for 5etools entities (spells, items, ...), returning plain strings.
import {stripTags, fmtMod} from "@shared/util.js";
import {DMG_TYPE_CODES} from "@shared/util.js";

export {fmtMod};

const SCHOOLS = {__proto__: null, A: "Abjuration", C: "Conjuration", D: "Divination", E: "Enchantment", V: "Evocation", I: "Illusion", N: "Necromancy", T: "Transmutation", P: "Psionic"};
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
	return (sp.time || []).map(t => `${t.number} ${t.unit === "bonus" ? "bonus action" : t.unit}${t.number > 1 && !["bonus", "reaction", "action"].includes(t.unit) ? "s" : ""}${t.condition ? `, ${stripTags(t.condition)}` : ""}`).join(" or ");
}

/** The units of a range, for the number 1. */
const ONE_UNIT = {__proto__: null, feet: "foot", miles: "mile"};

export function spellRange (sp) {
	const r = sp.range;
	if (!r) return "";
	if (r.type === "special") return "Special";
	const d = r.distance || {};
	if (d.type === "self") return r.type === "point" ? "Self" : `Self (${d.amount ?? ""}${d.amount ? "-foot " : ""}${r.type})`;
	if (d.type === "touch") return "Touch";
	if (d.type === "sight") return "Sight";
	if (d.type === "unlimited") return "Unlimited";
	if (["radius", "sphere", "cone", "line", "cube", "emanation", "hemisphere", "cylinder"].includes(r.type)) return `Self (${d.amount}-${d.type === "feet" ? "foot" : d.type === "miles" ? "mile" : d.type} ${r.type})`;
	return `${d.amount} ${(Number(d.amount) === 1 && ONE_UNIT[d.type]) || d.type}`;
}

/** The range of a spell in the short form of a table: "60 ft." or "Self, 15 ft. cone". */
export function spellRangeShort (sp) {
	return spellRange(sp).replace(/ (feet|foot)$/, " ft.").replace(/ miles?$/, " mi.").replace(/^Self \((\d+)-foot (.*)\)$/, "Self, $1 ft. $2") || "—";
}

export function spellComponents (sp) {
	const c = sp.components || {};
	const parts = [];
	if (c.v) parts.push("V");
	if (c.s) parts.push("S");
	if (c.m) parts.push(`M (${stripTags(typeof c.m === "string" ? c.m : c.m.text || "")})`);
	if (c.r) parts.push("R");
	return parts.join(", ");
}

export function spellDuration (sp) {
	return (sp.duration || []).map(d => {
		if (d.type === "instant") return "Instantaneous";
		if (d.type === "permanent") return `Until dispelled${d.ends?.includes("trigger") ? " or triggered" : ""}`;
		if (d.type === "special") return "Special";
		if (d.type === "timed") {
			const dd = d.duration || {};
			const s = `${dd.upTo ? "Up to " : ""}${dd.amount} ${dd.type}${dd.amount > 1 ? "s" : ""}`;
			return d.concentration ? `Concentration, ${s.charAt(0).toLowerCase()}${s.slice(1)}` : s;
		}
		return d.type;
	}).join(" or ");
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
	const TYPES = {__proto__: null, LA: "Light armor", MA: "Medium armor", HA: "Heavy armor", S: "Shield", M: "Melee weapon", R: "Ranged weapon", A: "Ammunition", AT: "Artisan's tools", INS: "Instrument", GS: "Gaming set", T: "Tool", SCF: "Spellcasting focus", G: "Adventuring gear", P: "Potion", RG: "Ring", RD: "Rod", WD: "Wand", SC: "Scroll", ST: "Staff", W: "Wondrous item", TAH: "Tack and harness", FD: "Food and drink", TG: "Trade good", MNT: "Mount", VEH: "Vehicle", SHP: "Ship", AF: "Ammunition", EXP: "Explosive", OTH: "Other"};
	if (item.wondrous) parts.push("Wondrous item");
	else if (TYPES[t]) parts.push(`${item.weaponCategory ? `${item.weaponCategory[0].toUpperCase()}${item.weaponCategory.slice(1)} ` : ""}${TYPES[t].toLowerCase()}`.replace(/^\w/, c => c.toUpperCase()));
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
