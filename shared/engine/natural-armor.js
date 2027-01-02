// The armor class that stands only in the text of a trait of a species. The data has no field for it. The text counts
// only with whole sentences of a fixed form, because a missing bonus is better than a wrong one.
import {stripTags, lc} from "../util.js";
import {NATURAL_ARMOR_TRAITS} from "./curated.js";
import {sentences} from "./feature-text.js";
import {fixedValues} from "./fixed-values.js";

/** The books write "AC" and "Armor Class" for the same thing, and some write "armour". */
const shortName = text => text.replace(/\barmour\b/gi, "armor").replace(/\barmor class\b/gi, "AC");

// -------------------------------------------------------------------------------------------------
// A shell: another way to compute the armor class

/** The words come from the data. `__proto__: null` keeps "constructor" and the like out. */
const ABILITY_WORDS = {__proto__: null, strength: "str", dexterity: "dex", constitution: "con", intelligence: "int", wisdom: "wis", charisma: "cha"};

/** The full sentence that lets natural armor count beside worn armor. Another form does not count. */
const OVER_ARMOR = /(?:"|[.!?]\s+)you can use your natural armor to determine your ac if the armor you wear would leave you with a lower ac\./i;
/** The full sentences that leave worn armor without a benefit, or that forbid it. A shield can follow, but no other condition. */
const USELESS_ARMOR = /(?:"|[.!?]\s+)you gain no benefit from wearing armor(?:\.|, but if you are using a shield\b)/i;
const NO_WORN_ARMOR = /(?:"|[.!?]\s+)you can['’]t wear (?:light, medium, or heavy )?armor(?:\.|, but if you are using a shield\b)/i;

const BASE_AND_ABILITY = /AC (?:of|(?:is )?equal to|equals|becomes|is)?\s*(\d+)\s*(?:\+|plus)\s*(?:your )?(\w+) modifier/i;
const BASE_ONLY = [/base AC of (\d+)/i, /AC (?:of|is|equals|becomes) (\d+)/i];

/** What the text says about worn armor: "useless", "forbidden" or null. */
function wornArmorRule (text) {
	if (NO_WORN_ARMOR.test(text)) return "forbidden";
	return USELESS_ARMOR.test(text) ? "useless" : null;
}

/** The text of a trait in one line, as the forms about worn armor need it. */
const oneLine = entries => shortName(stripTags(JSON.stringify(entries || [])));
const besideArmor = text => ({overArmor: OVER_ARMOR.test(text), wornArmor: wornArmorRule(text)});

/** The own way to an armor class in a text, or null. The order of the forms counts. */
function readShell (entries) {
	const text = oneLine(entries);
	const [, base, word] = BASE_AND_ABILITY.exec(text) || BASE_ONLY.map(form => form.exec(text)).find(Boolean) || [];
	if (!Number(base)) return null;
	const ability = ABILITY_WORDS[lc(word)];
	return {base: Number(base), abilities: ability ? [ability] : [], shield: true, ...besideArmor(text)};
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

/** The rule of a bonus to the armor class in a text, or null. */
function readBonus (entries) {
	if (!Array.isArray(entries) || !entries.every(e => typeof e === "string")) return null;
	const lines = entries.flatMap(sentences).filter(line => !LINEAGE_DC.test(line)).map(shortName);
	const withoutArmorPart = line => line.replace(NO_ARMOR, "");
	if (lines.some(line => CONDITION.test(withoutArmorPart(line)))) return null;
	for (const line of lines) {
		const found = AC_BONUS.exec(withoutArmorPart(line));
		if (!found) continue;
		const worn = NO_ARMOR.exec(line);
		return {ac: Number(found[1]), ...(worn && {[worn[1] ? "noHeavy" : "noArmor"]: true})};
	}
	return null;
}

/** "Variant Feature (Choose 1)": the player takes only one of the parts, and the data does not say which one. */
const IS_CHOICE = /\(choose \w+\)/i;

/**
 * The same for a trait with another name. Nobody knows whether such a trait is natural armor, so an armor class counts only
 * in the sentences that `fixedValues` knows, without an action, a time or a choice.
 */
function fromFixedValues (trait) {
	if (IS_CHOICE.test(trait.name)) return {rules: [], armorClass: null};
	const {rules, armorClass} = fixedValues(trait);
	const fixed = rules.filter(rule => rule.ac);
	const bonus = !fixed.length && readBonus(trait.entries);
	return {
		rules: bonus ? [bonus] : fixed,
		armorClass: armorClass && {...armorClass, ...besideArmor(oneLine(trait.entries))},
	};
}

/**
 * What a trait says about the armor class, in the form of `fixedValues`: {rules, armorClass}. `armorClass` can also have
 * `overArmor`: it counts beside worn armor too, and `wornArmor`: "useless", "forbidden" or null.
 */
export function naturalArmor (trait, isOption = false) {
	const {name, entries} = trait;
	if (!isOption && !NATURAL_ARMOR_TRAITS.includes(lc(name))) return fromFixedValues(trait);
	const bonus = readBonus(entries);
	return {rules: bonus ? [bonus] : [], armorClass: readShell(entries)};
}
