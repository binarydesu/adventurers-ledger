// The casting time, the range and the duration of a spell in words. The app and the PDF files use the same functions. The
// data is untrusted, so each part can be missing or have another type.
import {bookVersion} from "./engine/rules-version.js";
import {isObj} from "./monster-stat.js";
import {stripTags} from "./util.js";

/** The casting times that are a kind of action, in the words of the 2014 and the 2024 books. */
const ACTION_TIMES = {
	__proto__: null,
	action: {2014: "1 action", 2024: "Action"},
	bonus: {2014: "1 bonus action", 2024: "Bonus Action"},
	reaction: {2014: "1 reaction", 2024: "Reaction"},
};

function oneTime (time, version) {
	if (!isObj(time)) return "";
	const number = time.number ?? 1;
	const plain = `${number} ${time.unit ?? ""}${number > 1 ? "s" : ""}`.trim();
	const text = (number === 1 && ACTION_TIMES[time.unit]?.[version]) || plain;
	return time.condition ? `${text}, ${stripTags(String(time.condition))}` : text;
}

/** "Action" for a spell of a 2024 book, "1 action" for each other one. `idx` is the data, which knows the books. */
export function spellTime (sp, idx) {
	const version = idx && bookVersion(idx, sp?.source) === "2024" ? "2024" : "2014";
	return (Array.isArray(sp?.time) ? sp.time : []).map(time => oneTime(time, version)).filter(Boolean).join(" or ");
}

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
