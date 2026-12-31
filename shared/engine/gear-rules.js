// What worn armor and heavy weapons do to the rolls of a character: the disadvantages of the rules, in the form of
// `rollMods`. A text can take such a disadvantage away. Then the sheet names the feature that does it.
import {sentenceReader} from "./feature-text.js";
import {isArmor, isShield, itemLabel, itemTypeCode, propertyCodes} from "./items.js";
import {itemValues} from "./item-values.js";
import {ruleFor} from "./rule-differences.js";

export const ARMOR_KINDS = {__proto__: null, LA: "light", MA: "medium", HA: "heavy"};
/** The score that a heavy weapon needs in the 2024 rules. */
const HEAVY_SCORE = 13;
const SMALL_SIZES = ["S", "T"];
const NO_DISADVANTAGE = "\\b(?:(?:doesn't|does not|don't|do not|never|no longer) (?:impose|have|suffer|gain|cause)|ignores?)\\b[^.]*\\bdisadvantage\\b[^.]*";
const QUIET_ARMOR = new RegExp(`${NO_DISADVANTAGE}\\bstealth\\b`, "i");
const HEAVY_WEAPONS = new RegExp(`${NO_DISADVANTAGE}\\bheavy\\b[^.]*\\bweapons?\\b|\\bheavy\\b[^.]*\\bweapons?\\b[^.]*${NO_DISADVANTAGE}`, "i");

const quietLines = sentenceReader(line => QUIET_ARMOR.test(line) && line);
const heavyLines = sentenceReader(line => HEAVY_WEAPONS.test(line));

/** The feature whose text takes the disadvantage of this kind of armor on Stealth away. A text without a kind means all armor. */
function quietFeature (named, kind) {
	const isFor = line => {
		const kinds = line.match(/\b(?:light|medium|heavy)\b/gi)?.map(word => word.toLowerCase());
		return !kinds || kinds.includes(kind);
	};
	return named.find(({entries}) => quietLines(entries).some(isFor));
}

/** The worn armor and the shield without training: {armor, shield}, each true or false. */
export function lacksTraining ({armor, shield}, {armor: known}) {
	const canUse = item => item.grantsProficiency || itemValues(item).canUse || known.has(ARMOR_KINDS[itemTypeCode(item)]);
	return {armor: Boolean(armor) && !canUse(armor.item), shield: Boolean(shield) && !known.has("shield")};
}

/** The roll of each attack that uses the ability, each check and each save with it. */
const withAbility = ability => [`check.${ability}`, `save.${ability}`, `attack.${ability}`];

/**
 * The disadvantages of the worn armor and the shield: {mods, ignored}. `mods` are in the form of `rollMods` with the source
 * "gear" and a `note`, the reason for the player: "untrained" or "armorStealth". `ignored` are the ones that a feature takes
 * away: {name, note, by}. In the 2024 rules, a shield without training gives no disadvantage.
 */
export function armorMods ({inventory, prof, ruleset, named}) {
	const worn = inventory.filter(({entry}) => entry.equipped);
	const armor = worn.find(({item}) => isArmor(item));
	const shield = worn.find(({item}) => isShield(item));
	const lacks = lacksTraining({armor, shield}, prof);
	const mods = [];
	const ignored = [];
	const add = ({item}, note, targets) => mods.push({name: itemLabel(item), source: "gear", note, targets, mode: "disadvantage"});
	if (lacks.armor) add(armor, "untrained", ["str", "dex"].flatMap(withAbility));
	if (lacks.shield && ruleFor(ruleset, "untrainedShield").givesDisadvantage) add(shield, "untrained", ["str", "dex"].flatMap(withAbility));
	if (armor?.item.stealth === true && !quietLines(armor.item.entries).length) {
		const by = quietFeature(named, ARMOR_KINDS[itemTypeCode(armor.item)]);
		if (by) ignored.push({name: itemLabel(armor.item), note: "armorStealth", by: [by.name]});
		else add(armor, "armorStealth", ["skill.stealth"]);
	}
	return {mods, ignored};
}

/** Why a character is not fit for a heavy weapon: "heavySize", "heavyStr" or "heavyDex", or null. */
function heavyReason ({ruleset, size, scores}, isRanged) {
	if (ruleFor(ruleset, "heavyWeaponsNeed") === "size") return SMALL_SIZES.includes(size) ? "heavySize" : null;
	const [ability, note] = isRanged ? ["dex", "heavyDex"] : ["str", "heavyStr"];
	return (scores[ability] || 0) < HEAVY_SCORE ? note : null;
}

/** The disadvantage of a heavy weapon for its own attack, as a list in the form of `rollMods`. */
export function heavyMods (facts, item) {
	if (!propertyCodes(item).includes("H")) return [];
	const note = heavyReason(facts, itemTypeCode(item) === "R");
	if (!note || facts.named.some(({entries}) => heavyLines(entries).length)) return [];
	return [{name: itemLabel(item), source: "gear", note, targets: ["attack"], mode: "disadvantage"}];
}
