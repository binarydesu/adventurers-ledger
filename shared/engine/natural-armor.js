// The armor class that stands only in the text of a trait of a species. The data has no field for it. The text counts
// only with whole sentences of a fixed form, because a missing bonus is better than a wrong one.
import {stripTags} from "../util.js";
import {sentences} from "./text-grants.js";

const lc = s => String(s ?? "").toLowerCase();
/** The books write "AC" and "Armor Class" for the same thing. */
const shortName = text => text.replace(/\barmor class\b/gi, "AC");

// -------------------------------------------------------------------------------------------------
// A shell: another way to compute the armor class

/** The words come from the data. `__proto__: null` keeps "constructor" and the like out. */
const ABILITY_WORDS = {__proto__: null, strength: "str", dexterity: "dex", constitution: "con", intelligence: "int", wisdom: "wis", charisma: "cha"};

/** The full sentence that lets natural armor count beside worn armor. Another form does not count. */
const OVER_ARMOR = /(?:"|[.!?]\s+)you can use your natural armor to determine your ac if the armor you wear would leave you with a lower ac\./i;
/** The full sentences that leave worn armor without a benefit, or that forbid it. A shield can follow, but no other condition. */
const USELESS_ARMOR = /(?:"|[.!?]\s+)you gain no benefit from wearing armor(?:\.|, but if you are using a shield\b)/i;
const NO_WORN_ARMOR = /(?:"|[.!?]\s+)you can['’]t wear (?:light, medium, or heavy )?armor(?:\.|, but if you are using a shield\b)/i;

const BASE_AND_ABILITY = /AC (?:of|(?:is )?equal to|is)?\s*(\d+)\s*\+\s*(?:your )?(\w+) modifier/i;
const BASE_ONLY = [/base AC of (\d+)/i, /AC (?:of|is) (\d+)/i];

/** What the text says about worn armor: "useless", "forbidden" or null. */
function wornArmorRule (text) {
	if (NO_WORN_ARMOR.test(text)) return "forbidden";
	return USELESS_ARMOR.test(text) ? "useless" : null;
}

/**
 * The armor class in the text of a natural armor: {base, ability, overArmor, wornArmor}, or null. `overArmor`: it also
 * counts beside worn armor. `wornArmor`: "useless", "forbidden" or null.
 */
export function parseNaturalArmor (entries) {
	const text = shortName(stripTags(JSON.stringify(entries || [])));
	const rules = {overArmor: OVER_ARMOR.test(text), wornArmor: wornArmorRule(text)};
	const withAbility = BASE_AND_ABILITY.exec(text);
	if (withAbility) return {base: Number(withAbility[1]), ability: ABILITY_WORDS[lc(withAbility[2])] || null, ...rules};
	const alone = BASE_ONLY[0].exec(text) || BASE_ONLY[1].exec(text);
	return alone ? {base: Number(alone[1]), ability: null, ...rules} : null;
}

// -------------------------------------------------------------------------------------------------
// A bonus to the armor class

/**
 * "Your hide grants you a +1 bonus to AC." No condition may stand in the trait, except that the character wears no armor,
 * or no heavy armor.
 */
const AC_BONUS = /\b(?:you (?:gain|have)|(?:grants?|granting|gives?|giving) you) an? \+(\d+) bonus to (?:your )?AC(?: and resistance to [a-z]+ damage)?\s*\.?$/i;
const NO_ARMOR = /(?:^|\s)(?:while|when|as long as) you(?:(?: are|['’]re) not| aren['’]t) wearing (?:any )?(heavy )?armor\b,?/i;
/** This sentence is about the other options of a lineage. It is no condition for a bonus. */
const LINEAGE_DC = /^if your lineage grants you an ability that allows a saving throw, the DC equals\b/i;
const CONDITION = /\b(?:while|when(?:ever)?|if|until|unless|during|once|as long as|(?:re)?actions?|(?:minute|hour|round|turn)s?|only|except|against|choose|one of)\b/i;

/** The bonus to the armor class in the text of a trait: {bonus, noArmor, noHeavy}, or null. */
export function naturalArmorBonus (entries) {
	if (!Array.isArray(entries) || !entries.every(e => typeof e === "string")) return null;
	const lines = entries.flatMap(sentences).filter(line => !LINEAGE_DC.test(line)).map(shortName);
	const withoutArmorPart = line => line.replace(NO_ARMOR, "");
	if (lines.some(line => CONDITION.test(withoutArmorPart(line)))) return null;
	for (const line of lines) {
		const found = AC_BONUS.exec(withoutArmorPart(line));
		if (!found) continue;
		const worn = NO_ARMOR.exec(line);
		return {bonus: Number(found[1]), noArmor: Boolean(worn && !worn[1]), noHeavy: Boolean(worn?.[1])};
	}
	return null;
}
