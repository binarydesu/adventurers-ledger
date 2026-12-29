// What the export and the import have to agree about: the flags of this app, the limits, and the keys of the dnd5e system.

/** The Foundry dnd5e release that the field names follow (Foundry v14). The importer also reads 5.x (Foundry v13) files. */
export const FOUNDRY_TARGET = Object.freeze({system: "dnd5e", systemVersion: "6.1.1", foundry: "14"});
/** The module id that holds the flags of this app. Foundry ignores flags of unknown modules. */
export const FOUNDRY_FLAG = "adventurers-ledger";
export const FOUNDRY_FORMAT = 1;

export const FOUNDRY_LIMITS = Object.freeze({fileBytes: 8 * 1024 * 1024, items: 800, descriptionChars: 8000, featureChars: 12000, features: 300});

export const SKILL_KEYS = Object.freeze({
	"acrobatics": "acr", "animal handling": "ani", "arcana": "arc", "athletics": "ath", "deception": "dec", "history": "his",
	"insight": "ins", "intimidation": "itm", "investigation": "inv", "medicine": "med", "nature": "nat", "perception": "prc",
	"performance": "prf", "persuasion": "per", "religion": "rel", "sleight of hand": "slt", "stealth": "ste", "survival": "sur",
});

/** Languages with a key in dnd5e. The data uses other names for a few of them. */
export const LANGUAGE_KEYS = Object.freeze({
	"common": "common", "draconic": "draconic", "dwarvish": "dwarvish", "elvish": "elvish", "giant": "giant", "gnomish": "gnomish",
	"goblin": "goblin", "halfling": "halfling", "orc": "orc", "common sign language": "sign", "abyssal": "abyssal", "celestial": "celestial",
	"deep speech": "deep", "druidic": "druidic", "infernal": "infernal", "sylvan": "sylvan", "undercommon": "undercommon", "thieves' cant": "cant",
	"aarakocra": "aarakocra", "gith": "gith", "gnoll": "gnoll",
});

/** True for the JSON of a Foundry actor, false for a character file of this app. */
export function isFoundryActor (raw) {
	if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return false;
	if (Object.hasOwn(raw, "app") || Object.hasOwn(raw, "schema")) return false;
	const system = Object.hasOwn(raw, "system") ? raw.system : null;
	return typeof raw.type === "string" && system !== null && typeof system === "object" && !Array.isArray(system) && Array.isArray(raw.items);
}
