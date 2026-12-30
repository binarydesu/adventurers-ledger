// Bonuses that a text always gives, as rules in the form of FLAT_EFFECTS: initiative, saving throws and armor class. Features,
// feats, traits and options use the same sentences, so all their readers ask this module. A sentence with another form
// gives nothing: a missing bonus is better than a wrong one.
import {ABILITIES, lc} from "../util.js";

const ABILITY = "(?:strength|dexterity|constitution|intelligence|wisdom|charisma)";
/** "your Charisma modifier (minimum of +1)" */
const AMOUNT = `(?:your )?(proficiency(?: bonus)?|${ABILITY} modifier)( \\((?:a )?minimum (?:bonus )?of \\+?1\\))?`;
const INITIATIVE = "(?:your )?initiative(?: rolls?)?";
const SAVES = `(?:all (?:of )?your |all |your )?((?:${ABILITY}(?:,? and |, )?)*) ?saving throws`;
const ARMOR_CLASS = "(?:your )?(?:ac|armor class)";
const WEARING = "(?:while|when) (?:you are |you['’]re )?wearing (?:(light|medium|heavy) |any )?armor";
const TWO_WEAPONS = "(?:while|when) you(?: are|['’]re) wielding a separate melee weapon in each hand";
const ONE_WEAPON = "(?:while|when) you(?: are|['’]re) (?:holding|wielding) an? ([a-z' -]{3,40}) with two hands";

const abilityOf = word => ABILITIES.find(ability => word.startsWith(ability));

/** What "your proficiency bonus" or "your Wisdom modifier" is for a character: a function for a rule. */
function amountOf (words, minimum) {
	const least = minimum ? 1 : -Infinity;
	const ability = abilityOf(words);
	return ability ? c => Math.max(least, c.mod[ability]) : c => c.pb;
}

/** A bonus to all saving throws, or only to the ones that the text names. */
function saveRule (names, saveBonus) {
	const saves = (names || "").match(new RegExp(ABILITY, "g"))?.map(abilityOf);
	return {saveBonus, ...(saves ? {saves} : {})};
}

const form = (...parts) => new RegExp(`^${parts.join("")}$`, "i");
/** [form of a sentence, match => rule]. The groups are in lower case. */
const FORMS = [
	[form("you (?:can )?add ", AMOUNT, " to ", INITIATIVE), ([amount, minimum]) => ({initiative: amountOf(amount, minimum)})],
	[
		form("you (?:can give yourself|gain|have) a bonus to ", INITIATIVE, " equal to ", AMOUNT),
		([amount, minimum]) => ({initiative: amountOf(amount, minimum)}),
	],
	[
		form("when(?:ever)? you roll (?:for )?initiative, you (?:can )?(?:give yourself a bonus to the roll equal to|add) ", AMOUNT, "(?: to the roll)?"),
		([amount, minimum]) => ({initiative: amountOf(amount, minimum)}),
	],
	[form("you (?:gain|have) an? \\+(\\d+) bonus to ", INITIATIVE), ([bonus]) => ({initiative: () => Number(bonus)})],
	[
		form("you (?:gain|have) a bonus to ", SAVES, " equal to ", AMOUNT),
		([names, amount, minimum]) => saveRule(names, amountOf(amount, minimum)),
	],
	[
		form("you (?:gain|have) an? \\+(\\d+) bonus to ", SAVES, "( (?:per|for each) magic item (?:that )?you are (?:currently )?attuned to)?"),
		([bonus, names, ofItems]) => saveRule(names, c => Number(bonus) * (ofItems ? c.attuned : 1)),
	],
	[form("you (?:gain|have) an? \\+(\\d+) bonus to ", ARMOR_CLASS), ([bonus]) => ({ac: Number(bonus)})],
	[
		form(WEARING, ", you (?:gain|have) an? \\+(\\d+) bonus to ", ARMOR_CLASS),
		([kind, bonus]) => ({ac: Number(bonus), requiresArmor: kind || true}),
	],
	[
		form("you (?:gain|have) an? \\+(\\d+) bonus to ", ARMOR_CLASS, " ", WEARING),
		([bonus, kind]) => ({ac: Number(bonus), requiresArmor: kind || true}),
	],
	[form("you (?:gain|have) an? \\+(\\d+) bonus to ", ARMOR_CLASS, " ", TWO_WEAPONS), ([bonus]) => ({ac: Number(bonus), requiresWeapon: "two"})],
	[form(TWO_WEAPONS, ", you (?:gain|have) an? \\+(\\d+) bonus to ", ARMOR_CLASS), ([bonus]) => ({ac: Number(bonus), requiresWeapon: "two"})],
	[
		form(ONE_WEAPON, ", you (?:gain|have) an? \\+(\\d+) bonus to ", ARMOR_CLASS),
		([weapon, bonus]) => ({ac: Number(bonus), requiresWeapon: weapon}),
	],
];

/**
 * The rule that a sentence gives, or null. The sentence has no point at its end. `requiresArmor` is true, or the only kind
 * of armor that counts. `requiresWeapon` is "two" for a melee weapon in each hand, or the name of a weapon. `saves` are
 * the abilities of the saving throws, and without it all of them count.
 */
export function effectOf (sentence) {
	for (const [expr, read] of FORMS) {
		const match = expr.exec(sentence);
		if (match) return read(match.slice(1).map(group => group && lc(group)));
	}
	return null;
}
