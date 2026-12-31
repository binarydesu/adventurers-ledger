// Shared helpers used by the server, the rules engine and the client.
// Framework-free on purpose: this module runs in Node and in the browser.

export const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"];

const SMALL_WORDS = new Set(["of", "the", "and", "or", "a", "an", "in", "on", "to", "for", "with"]);

/** Lower case of any value. Names and sources do not look at capital letters, as everywhere in 5etools. */
export const lc = s => String(s ?? "").toLowerCase();

/** A name for a comparison. Homebrew uses other apostrophes and spaces than the books. */
export const plainName = s => String(s ?? "").toLowerCase().replace(/[\u2018\u2019\u0060\u00b4]/g, "'").replace(/\s+/g, " ").trim();

/** Title case for names that the data stores in lower case: "sleight of hand" -> "Sleight of Hand". */
export function displayName (value) {
	return String(value ?? "").split(/(\s+)/).map((w, i) => {
		if (!w.trim()) return w;
		if (i > 0 && SMALL_WORDS.has(w.toLowerCase())) return w.toLowerCase();
		return w.replace(/^([("'[]*)(\p{L})/u, (m, pre, c) => pre + c.toUpperCase());
	}).join("");
}

/** Standard array and point-buy costs (identical in the 2014 and 2024 rules). */
export const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8];
export const POINT_COST = {8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9};
export const POINT_BUY_BUDGET = 27;

// The keys of the tables below come from the data. `__proto__: null` keeps "constructor" and the like out.
export const SIZE_NAMES = {__proto__: null, T: "Tiny", S: "Small", M: "Medium", L: "Large", H: "Huge", G: "Gargantuan"};

// Skill names as used by 5etools (lower case) -> governing ability. `__proto__: null` keeps "constructor" and the like out.
export const SKILLS = {
	__proto__: null,
	"acrobatics": "dex",
	"animal handling": "wis",
	"arcana": "int",
	"athletics": "str",
	"deception": "cha",
	"history": "int",
	"insight": "wis",
	"intimidation": "cha",
	"investigation": "int",
	"medicine": "wis",
	"nature": "int",
	"perception": "wis",
	"performance": "cha",
	"persuasion": "cha",
	"religion": "int",
	"sleight of hand": "dex",
	"stealth": "dex",
	"survival": "wis",
};

/** The conditions of the rules. In the data, "disease" stands beside them for an immunity. */
export const CONDITIONS = [
	"blinded", "charmed", "deafened", "exhaustion", "frightened", "grappled", "incapacitated", "invisible", "paralyzed", "petrified",
	"poisoned", "prone", "restrained", "stunned", "unconscious",
];
export const DAMAGE_TYPES = [
	"acid", "bludgeoning", "cold", "fire", "force", "lightning", "necrotic", "piercing", "poison", "psychic", "radiant", "slashing",
	"thunder",
];

export const DMG_TYPE_CODES = {
	__proto__: null,
	A: "acid", B: "bludgeoning", C: "cold", F: "fire", O: "force", L: "lightning", N: "necrotic", P: "piercing", I: "poison",
	Y: "psychic", R: "radiant", S: "slashing", T: "thunder",
};

export function abilityMod (score) {
	return Math.floor((Number(score) - 10) / 2);
}

export function profBonus (totalLevel) {
	const lvl = Math.max(1, Math.min(30, Number(totalLevel) || 1));
	return 2 + Math.floor((lvl - 1) / 4);
}

/** "+3", and "+3+1d4" for a text with dice (see engine/proficiency.js). */
export function fmtMod (n) {
	if (typeof n === "string") return n.replace(/-/g, "−");
	const v = Number(n) || 0;
	return v >= 0 ? `+${v}` : `−${Math.abs(v)}`;
}

export function crToNumber (cr) {
	if (cr == null) return 0;
	const raw = typeof cr === "object" ? cr.cr : cr;
	if (raw == null) return 0;
	if (String(raw).includes("/")) {
		const [a, b] = String(raw).split("/").map(Number);
		return b ? a / b : 0;
	}
	return Number(raw) || 0;
}

export function crToPb (cr) {
	const n = crToNumber(cr);
	if (n < 5) return 2;
	return Math.ceil(n / 4) + 1;
}

/** Identity key for "name|source" style entities (5etools convention: case-insensitive). */
/** A name as a part of an id: "Second Wind" is "second-wind". */
export const slug = s => String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function entKey (name, source) {
	return `${String(name).toLowerCase()}|${String(source).toLowerCase()}`;
}

/**
 * Parse a 5etools style UID such as "fireball|xphb" or "Fireball|XPHB|display text".
 * A "#c"-style suffix (used in some data to mark cantrips etc.) is stripped.
 */
export function parseUid (uid, defaultSource = "PHB") {
	// "#c" (cantrip marker) can follow the name or the source: "thaumaturgy#c", "thaumaturgy|xphb#c".
	const [rawName, rawSource, display] = String(uid).split("|").map(s => s.trim());
	const name = rawName.split("#")[0].trim();
	const source = (rawSource || "").split("#")[0].trim() || defaultSource;
	return {name, source, display: display || null, key: entKey(name, source)};
}

export function deepClone (obj) {
	return obj == null ? obj : JSON.parse(JSON.stringify(obj));
}

export function uniq (arr) {
	return [...new Set(arr)];
}

/** Convert a progression given either as array (index = level-1) or object {level: value} to a value at `level` (cumulative). */
export function progressionAt (progression, level) {
	if (progression == null) return 0;
	if (Array.isArray(progression)) return Number(progression[Math.min(progression.length, level) - 1]) || 0;
	let best = 0;
	for (const [lvl, val] of Object.entries(progression)) {
		// "*" means "from the start" (feats such as Martial Adept use {"*": 2}).
		const at = lvl === "*" ? 1 : Number(lvl);
		if (at <= level) best = Math.max(best, Number(val) || 0);
	}
	return best;
}

/** Strip any 5etools {@tag ...} markup to plain text (display text of the tag). */
export function stripTags (str) {
	if (typeof str !== "string") return "";
	let out = str;
	// Repeat to handle nesting.
	for (let i = 0; i < 6 && out.includes("{@"); ++i) {
		// Some tags have no text of their own, for example {@h} for "Hit: ".
		out = out.replace(/\{@(\w+)(?:\s([^{}]*))?\}/g, (m, tag, body = "") => tagDisplayText(tag, body.trimStart()));
	}
	return out;
}

const ATTACK_RANGES = new Map([["m", "Melee"], ["r", "Ranged"]]);
const ATTACK_KINDS = new Map([["w", "Weapon"], ["s", "Spell"]]);
const SAVE_ABILITIES = new Map([
	["str", "Strength"], ["dex", "Dexterity"], ["con", "Constitution"], ["int", "Intelligence"], ["wis", "Wisdom"], ["cha", "Charisma"],
]);
const ORDINALS = new Map([["1", "First"], ["2", "Second"], ["3", "Third"], ["4", "Fourth"]]);

/** "{@atkr m,r}" is "Melee or Ranged Attack Roll:", and the 2014 form "{@atk mw}" is "Melee Weapon Attack:". */
function attackText (body, end) {
	const codes = body.split(",").map(c => c.trim().toLowerCase());
	const ranges = [...new Set(codes.map(c => ATTACK_RANGES.get(c[0])).filter(Boolean))].join(" or ");
	const kind = ATTACK_KINDS.get(codes[0]?.[1]);
	return [ranges, kind, end].filter(Boolean).join(" ");
}

/** The words of the tags that a stat block uses in place of fixed phrases. null for every other tag. */
function statBlockText (tag, body) {
	const arg = body.trim().toLowerCase();
	switch (tag) {
		case "atk": return attackText(body, "Attack:");
		case "atkr": return attackText(body, "Attack Roll:");
		case "h": return "Hit: ";
		case "hom": return "Hit or Miss: ";
		case "actSave": return `${SAVE_ABILITIES.get(arg) || ""} Saving Throw:`.trim();
		case "actSaveFail": return `${ORDINALS.has(arg) ? `${ORDINALS.get(arg)} ` : ""}Failure:`;
		case "actSaveFailBy": return `Failure by ${arg.replace(/\D/g, "")} or More:`;
		case "actSaveSuccess": return "Success:";
		case "actSaveSuccessOrFail": return "Failure or Success:";
		case "actTrigger": return "Trigger:";
		case "actResponse": return "Response:";
		case "dcYourSpellSave": return body.split("|")[0].trim() || "your spell save DC";
		case "hitYourSpellAttack": return body.split("|")[0].trim() || "your spell attack modifier";
		case "recharge": return `(Recharge ${/^[1-5]/.test(arg) ? `${arg[0]}–6` : 6})`;
		default: return null;
	}
}

/** The tags that only give their text a style. */
const STYLE_TAGS = new Set(["b", "bold", "i", "italic", "u", "s", "strike", "sup", "sub", "kbd", "code", "note", "tip"]);

/** Display text for a tag body, following the 5etools convention (third pipe part is display text). */
export function tagDisplayText (tag, body) {
	const words = statBlockText(tag, String(body));
	if (words !== null) return words;
	if (STYLE_TAGS.has(tag)) return body;
	const parts = String(body).split("|");
	switch (tag) {
		case "dice": case "damage": case "d20": case "hit": case "chance": case "autodice":
			return parts[1] || parts[0];
		case "dc":
			return `DC ${parts[1] || parts[0]}`;
		case "filter":
		case "link":
		case "book":
		case "adventure":
		case "5etools":
		case "footnote":
		case "homebrew":
			// {@book chapter 7|XPHB|7}: the first part is the display text.
			return parts[0];
		case "quickref":
			// {@quickref Vision and Light||2||dim light}
			return parts[4] || parts[0];
		case "classFeature":
			return parts[5] || parts[0];
		case "subclassFeature":
			return parts[7] || parts[0];
		case "deity": case "card":
			return parts[3] || parts[0];
		case "subclass":
			return parts[4] || parts[0];
		case "class":
			return parts[3] || parts[2] || parts[0];
		case "area": {
			// {@area 12|1a3|x}: the third part has flags. "x" is only the first part, and "u" starts with a capital letter.
			const flags = parts[2] || "";
			return flags.includes("x") ? parts[0] : `${flags.includes("u") ? "A" : "a"}rea ${parts[0]}`;
		}
		default:
			return parts[2] || parts[0];
	}
}

/** The kinds of entries that say nothing in a summary. */
const NOT_IN_SUMMARY = new Set(["table", "image", "gallery", "refClassFeature", "refSubclassFeature", "refOptionalfeature"]);

/**
 * A short plain-text summary of 5etools entries: the first paragraphs, tags as plain text, cut at a
 * sentence end near `max` characters. Used for "what does this do?" hints next to decisions.
 */
export function summarizeEntries (entries, max = 220) {
	const parts = [];
	let len = 0;
	const walk = node => {
		if (len >= max || node == null) return;
		if (typeof node === "string") {
			const txt = stripTags(node).replace(/\s+/g, " ").trim();
			if (txt) {
				parts.push(txt);
				len += txt.length + 1;
			}
			return;
		}
		if (Array.isArray(node)) return node.forEach(walk);
		if (typeof node !== "object") return;
		if (NOT_IN_SUMMARY.has(node.type)) return;
		if (node.type === "item" && node.name) {
			const body = [];
			const before = parts.length;
			walk(node.entry ?? node.entries);
			body.push(...parts.splice(before));
			if (body.length) {
				parts.push(`${stripTags(node.name).replace(/[.:]\s*$/, "")}: ${body.join(" ")}`);
			}
			return;
		}
		walk(node.entries ?? node.items ?? node.entry);
	};
	walk(entries);
	let text = parts.join(" ").trim();
	if (text.length <= max) return text;
	const cut = text.slice(0, max);
	const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
	return end > max * 0.4 ? cut.slice(0, end + 1) : `${cut.replace(/\s+\S*$/, "")}…`;
}


/** The text with a capital letter at its start. */
export const capital = text => text.charAt(0).toUpperCase() + text.slice(1);

/** The address of a picture of the data: a path inside the data, never a whole address. */
export const IMAGE_PATH_RE = /^(?!.*\.\.)(?!\/)[A-Za-z0-9 _\-.'(),&!+%;~@/]{1,300}\.(webp|png|jpe?g|gif)$/i;
