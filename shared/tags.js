// The markup of 5etools text ("{@spell fireball|phb}") and the links to a 5etools website. The app and the Foundry export share it.

/** The source of a tag that names none. */
export const DEFAULT_SOURCE = {__proto__: null, spell: "PHB", item: "PHB", feat: "PHB", condition: "PHB", status: "PHB", race: "PHB", background: "PHB", optfeature: "PHB", class: "PHB", creature: "MM"};
/** The page of a 5etools website for each tag. */
export const FIVETOOLS_PAGES = {__proto__: null, spell: "spells.html", item: "items.html", creature: "bestiary.html", condition: "conditionsdiseases.html", status: "conditionsdiseases.html", disease: "conditionsdiseases.html", feat: "feats.html", race: "races.html", background: "backgrounds.html", class: "classes.html", optfeature: "optionalfeatures.html", variantrule: "variantrules.html", action: "actions.html", deity: "deities.html", language: "languages.html", sense: "senses.html", skill: "skills.html", itemMastery: "itemmastery.html"};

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

/** The address of an entry on a 5etools website, or null. `base`: the address of the website. */
export function siteLink (base, page, name, source) {
	return safeHttpUrl(`${String(base).replace(/\/?$/, "/")}${page}#${encodeURIComponent(`${name}_${source}`.toLowerCase())}`);
}

/** The dice of a tag without spaces, or null when it is no plain roll. */
export function diceExpr (s) {
	const cleaned = String(s).replace(/\s+/g, "").replace(/−/g, "-").replace(/×/g, "*");
	return /^[0-9d+\-]+$/.test(cleaned) && /d/.test(cleaned) ? cleaned : null;
}
