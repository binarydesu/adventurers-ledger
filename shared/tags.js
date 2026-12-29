// The markup of 5etools text ("{@spell fireball|phb}") and the links to a 5etools website. The app and the Foundry export share it.
import {parseUid} from "./util.js";

/** The source of a tag that names none, as in 5etools. All other tags mean the PHB. */
const DEFAULT_SOURCE = {__proto__: null, item: "DMG", variantrule: "DMG", disease: "DMG", creature: "MM"};
/** The page of a 5etools website for each tag. Skills, senses and mastery properties have no page there. */
export const FIVETOOLS_PAGES = {__proto__: null, spell: "spells.html", item: "items.html", creature: "bestiary.html", condition: "conditionsdiseases.html", status: "conditionsdiseases.html", disease: "conditionsdiseases.html", feat: "feats.html", race: "races.html", background: "backgrounds.html", class: "classes.html", optfeature: "optionalfeatures.html", variantrule: "variantrules.html", action: "actions.html", deity: "deities.html", language: "languages.html"};

/** Split a string into text and tag tokens, handling nested tags. */
export function tokenize (str) {
	const out = [];
	let depth = 0;
	let cur = "";
	for (let i = 0; i < str.length; ++i) {
		const ch = str[i];
		if (ch === "{" && str[i + 1] === "@") {
			if (depth === 0 && cur) {
				out.push(cur);
				cur = "";
			}
			depth++;
			cur += ch;
		} else if (ch === "}" && depth > 0) {
			cur += ch;
			depth--;
			if (depth === 0) {
				out.push(cur);
				cur = "";
			}
		} else cur += ch;
	}
	if (cur) out.push(cur);
	return out;
}

/** The address as text, or null when it is no web address. */
export function safeHttpUrl (u) {
	try {
		const url = new URL(u);
		return ["http:", "https:"].includes(url.protocol) ? url.toString() : null;
	} catch {
		return null;
	}
}

/** The entry that a tag names: {name, source, key}. A deity has its pantheon too: name, pantheon, source. */
export function tagEntry (tag, body) {
	if (tag !== "deity") return parseUid(body, DEFAULT_SOURCE[tag]);
	const [name, pantheon, ...rest] = String(body).split("|");
	return {...parseUid([name, ...rest].join("|")), pantheon: pantheon?.trim() || "Forgotten Realms"};
}

/** The address of an entry on a 5etools website, or null. `base`: the address of the website. */
export function siteLink (base, page, {name, pantheon, source}) {
	const parts = [name, ...(page === FIVETOOLS_PAGES.deity ? [pantheon] : []), source];
	return safeHttpUrl(`${String(base).replace(/\/?$/, "/")}${page}#${encodeURIComponent(parts.join("_").toLowerCase()).toLowerCase()}`);
}

/** The dice of a tag without spaces, or null when it is no plain roll. */
export function diceExpr (s) {
	const cleaned = String(s).replace(/\s+/g, "").replace(/−/g, "-").replace(/×/g, "*");
	return /^[0-9d+\-]+$/.test(cleaned) && /d/.test(cleaned) ? cleaned : null;
}
