// The range and the duration of a spell in words. The app and both PDF files use the same functions. The data is
// untrusted, so each part can be missing or have another type.
import {isObj} from "./monster-stat.js";

/** The units of a range, for the number 1. */
const ONE_UNIT = {__proto__: null, feet: "foot", miles: "mile"};
/** The ranges that are not a number. */
const PLAIN = {__proto__: null, touch: "Touch", sight: "Sight", unlimited: "Unlimited"};

/** "60 feet", "Touch" or, for an area that starts at the caster, "Self (15-foot cone)". */
export function spellRange (sp) {
	const r = sp?.range;
	if (!isObj(r)) return "";
	if (r.type === "special") return "Special";
	const {type, amount} = isObj(r.distance) ? r.distance : {};
	if (PLAIN[type]) return PLAIN[type];
	const shape = r.type === "point" ? "" : r.type || "";
	if (type === "self") return shape ? `Self (${amount ? `${amount}-foot ` : ""}${shape})` : "Self";
	if (amount == null) return "";
	return shape ? `Self (${amount}-${ONE_UNIT[type] || type || ""} ${shape})` : `${amount} ${(Number(amount) === 1 && ONE_UNIT[type]) || type || ""}`.trim();
}

/** The same in the short form of a table: "60 ft." or "Self, 15 ft. cone". */
export const spellRangeShort = sp => spellRange(sp)
	.replace(/ (feet|foot)$/, " ft.")
	.replace(/ miles?$/, " mi.")
	.replace(/^Self \((\d+)-(?:foot|(mile)) (.*)\)$/, (_, n, mile, shape) => `Self, ${n} ${mile ? "mi." : "ft."} ${shape}`);

function oneDuration (d) {
	if (!isObj(d)) return "";
	if (d.type === "instant") return "Instantaneous";
	if (d.type === "permanent") return `Until dispelled${Array.isArray(d.ends) && d.ends.includes("trigger") ? " or triggered" : ""}`;
	if (d.type === "special") return "Special";
	if (d.type !== "timed") return typeof d.type === "string" ? d.type : "";
	const {amount, type, upTo} = isObj(d.duration) ? d.duration : {};
	const time = `${amount ?? ""} ${type ?? ""}${amount > 1 ? "s" : ""}`.trim();
	if (d.concentration) return `Concentration, ${upTo ? "up to " : ""}${time}`;
	return `${upTo ? "Up to " : ""}${time}`;
}

/** "Instantaneous", "8 hours" or "Concentration, up to 1 minute". */
export const spellDuration = sp => (Array.isArray(sp?.duration) ? sp.duration : []).map(oneDuration).filter(Boolean).join(" or ");
