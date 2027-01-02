// Bonuses that a text always gives, as rules in the form of FLAT_EFFECTS: initiative, saving throws and armor class. The ones for
// jumps, falls and the like are in text-movement.js. Features,
// feats, traits and options use the same sentences, so all their readers ask this module. A sentence with another form
// gives nothing: a missing bonus is better than a wrong one.
import {criticalRangeOf} from "./text-critical-range.js";
import {CRITICAL_FORMS} from "./text-criticals.js";
import {MOVEMENT_FORMS} from "./text-movement.js";
import {weaponAbility} from "./weapon-ability.js";
import {ABILITIES, SKILLS, lc} from "../util.js";

const ABILITY = "(?:strength|dexterity|constitution|intelligence|wisdom|charisma)";
/** "your Charisma modifier (minimum of +1)" */
export const AMOUNT = `(?:your )?(proficiency(?: bonus)?|${ABILITY} modifier)( \\((?:a )?minimum (?:bonus )?of \\+?1\\))?`;
const INITIATIVE = "(?:your )?initiative(?: rolls?)?";
const SAVES = `(?:all (?:of )?your |all |your )?((?:${ABILITY}(?:,? and |, )?)*) ?saving throws`;
const ARMOR_CLASS = "(?:your )?(?:ac|armor class)";
const WEARING = "(?:while|when) (?:you are |you['’]re )?wearing (?:(light|medium|heavy) |any )?armor";
const TWO_WEAPONS = "(?:while|when) you(?: are|['’]re) wielding a separate melee weapon in each hand";
const ONE_WEAPON = "(?:while|when) you(?: are|['’]re) (?:holding|wielding) an? ([a-z' -]{3,40}) with two hands";

const BONUS_TO = "(?:you (?:gain|have) an? |an? )([+-]\\d+) bonus to ";
const ROLLS = "(?:made |you make )?";
const UNARMED = "(?:with|using|of) (?:your )?unarmed strikes?( and (?:your )?natural weapons)?";
/** "attack and damage rolls", "the attack rolls and the damage rolls" */
const ATTACK_AND_DAMAGE = "(?:the )?attack (?:rolls )?and (?:the )?damage rolls ";
const SPELL_ATTACK = "(?:your )?spell attack(?: rolls?| modifier| bonus|s)?";
const SPELL_DC = "(?:the |your )?(?:spell )?sav(?:e|ing throw) dcs?(?: of your spells)?";

const abilityOf = word => ABILITIES.find(ability => word.startsWith(ability));

/** What "your proficiency bonus" or "your Wisdom modifier" is for a character: a function for a rule. */
export function amountOf (words, minimum) {
	const least = minimum ? 1 : -Infinity;
	const ability = abilityOf(words);
	return ability ? c => Math.max(least, c.mod[ability]) : c => c.pb;
}

/** A bonus to all saving throws, or only to the ones that the text names. */
function saveRule (names, saveBonus) {
	const saves = (names || "").match(new RegExp(ABILITY, "g"))?.map(abilityOf);
	return {saveBonus, ...(saves ? {saves} : {})};
}

/** A bonus to the checks with a skill, or null for a word that is no skill. */
const skillRule = (skill, bonus) => (SKILLS[skill] ? {skillBonus: bonus, skills: [skill]} : null);
/** "Strength, Dexterity, or Constitution" as short names. */
const abilitiesIn = names => names.match(new RegExp(ABILITY, "g")).map(abilityOf);
const ONE_ROLL = new RegExp(`^(${ABILITY})(?: \\(([a-z ]{4,20})\\))? (checks|saving throws)$`);
/** A bonus to "Intelligence checks, Wisdom (Perception) checks, and Intelligence saving throws", or null for other words. */
function rollsRule (list, amount, isHalf) {
	const bonus = isHalf ? c => Math.floor(amount(c) / 2) : amount;
	const rolls = list.split(/,? and |, /).map(one => ONE_ROLL.exec(one.trim()));
	if (!rolls.every(roll => roll && (!roll[2] || (SKILLS[roll[2]] && roll[3] === "checks")))) return null;
	const of = (kind, isSkill) => rolls.filter(([, , skill, what]) => what === kind && Boolean(skill) === isSkill);
	const [checks, skills, saves] = [of("checks", false), of("checks", true), of("saving throws", false)];
	return {
		...(checks.length ? {checkBonus: bonus, checks: checks.map(([, name]) => abilityOf(name))} : {}),
		...(skills.length ? {skillBonus: bonus, skills: skills.map(([, , skill]) => skill)} : {}),
		...(saves.length ? {saveBonus: bonus, saves: saves.map(([, name]) => abilityOf(name))} : {}),
	};
}
/** More than any modifier, for medium armor with the whole Dexterity modifier. */
const NO_CAP = 99;
const spellRule = bonus => ({spellAttack: Number(bonus), spellDc: Number(bonus)});

const strikeRule = (bonus, andNatural) => ({
	strikeAttack: bonus,
	strikeDamage: bonus,
	...(andNatural ? {naturalAttack: bonus, naturalDamage: bonus} : {}),
});

/** One roll of a list: "ac", "wisdom checks", "performance checks", "wisdom (insight and perception) checks", "charisma". */
const ONE_OF_ROLLS = new RegExp("^(?:all |any |your |an? )?(?:(ac|armor class|initiative)|"
	+ `(?:(${ABILITY})|((?!saving|ability|skill|checks?\\b)[a-z ]{4,20}?))? ?(?:\\(([a-z ,]{4,60})\\) ?)?`
	+ "((?:ability |skill )?checks?|saving throws?)?)(?: you make)?$");
const LIST_BREAK = /,? (?:and|or) (?:to )?|, /;
/** The list without the breaks inside of brackets: "wisdom (insight and perception) checks" is one roll. */
const splitRolls = list => list.replace(/\([^)]*\)/g, all => all.replace(/,? (?:and|or) |, /g, "+")).split(LIST_BREAK).map(one => one.trim());

/** The parts of a list of rolls: [{whole, ability, skills, roll}], or null when one of them has other words. */
function rollsInList (list) {
	const parts = splitRolls(list).map(one => ONE_OF_ROLLS.exec(one.replace(/\+/g, ", ")));
	if (!parts.length || parts.length > 6 || parts.includes(null)) return null;
	return parts.map(([, whole, named, word, inBrackets, roll]) => (
		{whole, ability: named ? abilityOf(named) : null, skills: inBrackets ? inBrackets.split(/, /) : word ? [word] : [], roll}
	));
}
const FIELDS = {check: ["checkBonus", "checks"], save: ["saveBonus", "saves"], skill: ["skillBonus", "skills"]};

/**
 * "AC and Constitution saving throws", "Wisdom and Charisma saving throws", "Performance checks" as a rule, or null when a
 * part of the list has other words. A part without its roll has the one of the next part. "Charisma checks and saving
 * throws" names the ability once.
 */
function bonusRule (list, bonus) {
	const parts = rollsInList(list);
	if (!parts) return null;
	const rule = {};
	for (const [i, {whole, ability, skills}] of parts.entries()) {
		if (whole) {
			Object.assign(rule, whole === "initiative" ? {initiative: () => bonus} : {ac: bonus});
			continue;
		}
		const roll = parts.slice(i).find(one => one.roll)?.roll;
		const isSave = /saving/.test(roll || "");
		if (!roll || !skills.every(skill => SKILLS[skill]) || (skills.length && isSave)) return null;
		const before = parts[i - 1];
		const isSameAbility = !ability && /^(?:checks?|saving throws?)$/.test(roll) && before?.ability && before.roll;
		const names = skills.length ? skills : [ability || (isSameAbility && before.ability)].filter(Boolean);
		const [field, scope] = FIELDS[skills.length ? "skill" : isSave ? "save" : "check"];
		// All checks and some checks in one list: one rule cannot say this.
		if (rule[field] && !(names.length && rule[scope])) return null;
		rule[field] = isSave ? () => bonus : bonus;
		if (names.length) rule[scope] = [...(rule[scope] || []), ...names];
	}
	return rule;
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
	[
		form("when you and any creatures of your choice within \\d+ feet of you roll initiative, you all gain a bonus to initiative equal to ", AMOUNT),
		([amount, minimum]) => ({initiative: amountOf(amount, minimum)}),
	],
	[form("you (?:gain|have) an? ([+-]\\d+) bonus to ", INITIATIVE), ([bonus]) => ({initiative: () => Number(bonus)})],
	[
		form("you (?:gain|have) a bonus to ((?:[a-z() ]+(?:checks|saving throws)(?:,? and |, )?){2,5}) equal to (half )?", AMOUNT),
		([list, half, amount, minimum]) => rollsRule(list, amountOf(amount, minimum), Boolean(half)),
	],
	[
		form("you (?:gain|have) a bonus to (?:your )?", ABILITY, " \\(([a-z ]{4,20}?)(?: or ([a-z ]{4,20}))?\\) checks equal to ", AMOUNT),
		([one, other, amount, minimum]) => {
			const skills = [one, other].filter(Boolean);
			return skills.every(skill => SKILLS[skill]) ? {skillBonus: amountOf(amount, minimum), skills} : null;
		},
	],
	[
		form("you (?:gain|have) a bonus to ", SAVES, " equal to ", AMOUNT),
		([names, amount, minimum]) => saveRule(names, amountOf(amount, minimum)),
	],
	[
		form("you (?:gain|have) an? ([+-]\\d+) bonus to ", SAVES, "( (?:per|for each) magic item (?:that )?you are (?:currently )?attuned to)?"),
		([bonus, names, ofItems]) => saveRule(names, c => Number(bonus) * (ofItems ? c.attuned : 1)),
	],
	[form("you (?:gain|have) an? ([+-]\\d+) bonus to (?:your )?death saving throws?"), ([bonus]) => ({deathSaveBonus: Number(bonus)})],
	[
		form("you (?:can )?add ", AMOUNT, " to (?:your |all )?death saving throws?"),
		([amount, minimum]) => ({deathSaveBonus: amountOf(amount, minimum)}),
	],
	[
		form("you (?:can )?add ", AMOUNT, " to (?:your )?", SAVES),
		([amount, minimum, names]) => saveRule(names, amountOf(amount, minimum)),
	],
	[
		form("you can (?:apply|add|use) your full dexterity modifier(?: \\([^)]{5,60}\\))? (?:when determining|to) your (?:ac|armor class)"),
		() => ({mediumArmorDexCap: NO_CAP}),
	],
	[form("you (?:gain|have) an? ([+-]\\d+) bonus to ", ARMOR_CLASS), ([bonus]) => ({ac: Number(bonus)})],
	// One sentence from two, see `inOneSentence` in state-sentence.js
	[
		form("you (?:gain|have) an? \\+(\\d+) bonus to ", ARMOR_CLASS, ", or \\+(\\d+) at ([a-z' -]{3,30}) level (\\d+)"),
		([bonus, more, className, level]) => ({acBonus: c => Number(c.levelOf(className) >= Number(level) ? more : bonus)}),
	],
	[
		form("you (?:gain|have) a bonus to ", ARMOR_CLASS, " equal to ", AMOUNT),
		([amount, minimum]) => ({acBonus: amountOf(amount, minimum)}),
	],
	[
		form("you (?:gain|have) a bonus to ", ARMOR_CLASS, " equal to ", AMOUNT, " \\((?:to a )?maximum (?:bonus )?(?:of )?\\+?(\\d)\\)"),
		([amount, minimum, most]) => ({acBonus: c => Math.min(Number(most), amountOf(amount, minimum)(c))}),
	],
	[
		form("while you are wearing no armor, you can add your (", ABILITY, ") (?:bonus|modifier) to ", ARMOR_CLASS),
		([ability]) => ({acBonus: c => c.mod[abilityOf(ability)], noArmor: true}),
	],
	[
		form(BONUS_TO, ARMOR_CLASS, " and (?:to )?(?:all |your )?saving throws"),
		([bonus]) => ({ac: Number(bonus), saveBonus: () => Number(bonus)}),
	],
	[form("your reach increases by (\\d+) feet"), ([feet]) => ({reach: Number(feet)})],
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
	[
		form(BONUS_TO, "(?:all |your )?(?:ability )?checks( and (?:all |your )?saving throws)?"),
		([bonus, andSaves]) => ({checkBonus: Number(bonus), ...(andSaves ? {saveBonus: () => Number(bonus)} : {})}),
	],
	[
		form(BONUS_TO, `(?:all )?ability checks and saving throws that use (${ABILITY})(?: (?:or|and) (${ABILITY}))?`),
		([bonus, ...names]) => {
			const abilities = names.filter(Boolean).map(abilityOf);
			return {checkBonus: Number(bonus), checks: abilities, saveBonus: () => Number(bonus), saves: abilities};
		},
	],
	[form(BONUS_TO, `(?:all |your )?(${ABILITY}) checks`), ([bonus, ability]) => ({checkBonus: Number(bonus), checks: [abilityOf(ability)]})],
	[form(BONUS_TO, `(?:all |any |your |an? )?${ABILITY} \\(([a-z ]{4,20})\\) checks?`), ([bonus, skill]) => skillRule(skill, Number(bonus))],
	[
		form(BONUS_TO, `(?:all |any |your )?${ABILITY} \\(([a-z ]{4,20})\\)(?: checks)?,? (?:and|or) ${ABILITY} \\(([a-z ]{4,20})\\) checks`),
		([bonus, ...skills]) => (skills.every(skill => SKILLS[skill]) ? {skillBonus: Number(bonus), skills} : null),
	],
	[
		form(BONUS_TO, `(?:all |any |your )?(${ABILITY}) checks? (?:and|or) (${ABILITY}) saving throws?`),
		([bonus, check, save]) => ({checkBonus: Number(bonus), checks: [abilityOf(check)], saveBonus: () => Number(bonus), saves: [abilityOf(save)]}),
	],
	[
		form(`(?:as a result, )?when(?:ever)? you make an? (${ABILITY}) (?:\\(([a-z ]{4,20})\\) )?check, `,
			"you (?:gain a bonus to the check equal to|(?:can )?add) ", AMOUNT, "(?: to the (?:check|roll))?"),
		([ability, skill, amount, minimum]) => {
			const bonus = amountOf(amount, minimum);
			return skill ? skillRule(skill, bonus) : {checkBonus: bonus, checks: [abilityOf(ability)]};
		},
	],
	[
		form(`you can add half your proficiency bonus,? (?:\\()?rounded (up|down)\\)?,? to any ((?:${ABILITY}(?:,? or |, )?)+) checks? (?:that )?you make that `
			+ "(?:doesn't|don't) already (?:include|use) your proficiency bonus"),
		([rounded, names]) => ({halfProficiency: rounded, checks: abilitiesIn(names)}),
	],
	[form(BONUS_TO, SPELL_ATTACK, " and (?:to )?", SPELL_DC), ([bonus]) => spellRule(bonus)],
	[form(BONUS_TO, SPELL_DC, " and (?:to )?", SPELL_ATTACK), ([bonus]) => spellRule(bonus)],
	[form(`your ${SPELL_DC} and ${SPELL_ATTACK} (?:each |both )?increase by (\\d+)`), ([bonus]) => spellRule(bonus)],
	[form(BONUS_TO, SPELL_ATTACK), ([bonus]) => ({spellAttack: Number(bonus)})],
	[form(BONUS_TO, SPELL_DC), ([bonus]) => ({spellDc: Number(bonus)})],
	// "The armor's gauntlets turn unarmed strikes with your hands into magic weapons that deal slashing damage, with a +1 bonus to ..."
	[
		form("(?:the|this|these|your) [^.,;:]{3,60} turns? (?:your )?unarmed strikes? [^.,;:]{3,100}, ",
			"with an? \\+(\\d+) bonus to ", ATTACK_AND_DAMAGE, "and [^.;]{3,60}"),
		([bonus]) => strikeRule(Number(bonus)),
	],
	[form(BONUS_TO, ATTACK_AND_DAMAGE, ROLLS, UNARMED), ([bonus, andNatural]) => strikeRule(Number(bonus), andNatural)],
	[
		form(BONUS_TO, "damage rolls (?:on ranged attacks )?", ROLLS, "with (?:the )?([a-z]+) and (?:the )?([a-z]+)"),
		([bonus, ...weapons]) => ({weaponDamage: Number(bonus), weapons: weapons.map(name => name.replace(/s$/, ""))}),
	],
	[
		form(BONUS_TO, "damage rolls ", ROLLS, "(?:(?:with|using) (melee|ranged) weapons|(?:for|of|with|on) (melee|ranged) (?:weapon )?attacks)"),
		([bonus, ofWeapon, ofAttack]) => ((ofWeapon || ofAttack) === "melee" ? {meleeWeaponDamage: () => Number(bonus)} : {rangedWeaponDamage: Number(bonus)}),
	],
	// After all other forms of a bonus: a list of rolls that none of them knows
	[form(BONUS_TO, "([^.;:]{2,120})"), ([bonus, list]) => bonusRule(list, Number(bonus))],
	[form("(?:all (?:of )?)?your speeds increase by (\\d+) feet"), ([feet]) => ({speeds: Number(feet)})],
	[
		form("your (?:base )?(?:walking )?speed (?:becomes|increases to) (\\d+) feet"
			+ "(?:,? unless your (?:walking )?speed is (?:already )?higher(?:, and your speed isn't reduced\\b.*)?)?"),
		([feet]) => ({walkAtLeast: Number(feet)}),
	],
	[form(`your (${ABILITY})(?: score)? is (\\d+)(?: unless [^.]*)?`), ([ability, score]) => ({score: Number(score), scoreOf: abilityOf(ability)})],
	...MOVEMENT_FORMS,
	...CRITICAL_FORMS,
];

/** "while you aren't wearing heavy armor", "when you are not wearing armor or wielding a shield", "while not wearing any armor" */
const UNWORN = "(?:while|when|if|as long as) (?:(?:you(?: are|['’]re)? ?(?:not|n['’]t) |not )wearing (any |heavy |medium or heavy )?armou?r"
	+ "|(?:you(?: are|['’]re) )?(?:wearing no armou?r|unarmou?red))"
	+ "( or (?:(?:wielding|using|carrying|holding) )?a shield)?";
/** Such words behind the condition are about something else. */
const TERRAIN = "(?:,? and (?:moving through )?(?:nonmagical )?difficult terrain [^.]*)?";
const UNWORN_FORMS = [
	[form(UNWORN, ", (you (?:gain|have) an? .+|your .+)"), ([kind, shield, value]) => ({kind, shield, value})],
	[form("(you (?:gain|have) an? .+?|your .+?),? ", UNWORN, TERRAIN), ([value, kind, shield]) => ({kind, shield, value})],
];
const WALK = form("your (?:walking )?speed (?:increases|is increased) by (\\d+) feet");

/** A bonus to the armor class or the speed that counts only without some armor: `notIn` has its kinds. */
function unwornRule (sentence) {
	for (const [expr, read] of UNWORN_FORMS) {
		const match = expr.exec(sentence);
		if (!match) continue;
		const {kind, shield, value} = read(match.slice(1));
		const [, feet] = WALK.exec(value) || [];
		const rule = feet ? {speed: Number(feet)} : effectOf(value);
		if (!rule?.ac && !rule?.speed) return null;
		const kinds = lc(kind || "").match(/medium|heavy/g) || ["light", "medium", "heavy"];
		return {...rule, notIn: kinds, ...(shield ? {noShield: true} : {})};
	}
	return null;
}

/**
 * The rule that a sentence gives, or null. The sentence has no point at its end. `notIn` are the kinds of armor in which
 * the bonus does not count, and `noShield` says the same of a shield. `requiresArmor` is true, or the only kind
 * of armor that counts. `requiresWeapon` is "two" for a melee weapon in each hand, or the name of a weapon. `saves` are
 * the abilities of the saving throws, and without it all of them count. `checks` does the same for ability checks.
 */
export function effectOf (sentence) {
	for (const [expr, read] of FORMS) {
		const match = expr.exec(sentence);
		const rule = match && read(match.slice(1).map(group => group && lc(group)));
		// A form that knows only a part of the words gives nothing, and a later one can know them all.
		if (rule) return rule;
	}
	const boost = weaponAbility(sentence);
	return boost ? {attackBoost: boost} : criticalRangeOf(sentence) || unwornRule(sentence);
}
