// The attacks: one row for each weapon in hand, for each weapon that a feature creates and for each natural weapon, and
// the unarmed strike.
import {damageTypeInText} from "../item-text-fixes.js";
import {boostsOf} from "../attack-boosts.js";
import {betterStrikes, limitedStrikes} from "../better-strikes.js";
import {columnDie} from "../class-dice.js";
import {martialArtsDie} from "../class-table.js";
import {weaponAmmo} from "../consumables.js";
import {criticalExtras, criticalExtrasOf, criticalOf, criticalRanges} from "../critical-rolls.js";
import {STRIKE_COLUMNS} from "../curated.js";
import {averageOf, withMod} from "../damage-text.js";
import {getAnyItem} from "../data-index.js";
import {classKeyOf, featureWeapons, limitedCreations} from "../feature-weapons.js";
import {heavyMods} from "../gear-rules.js";
import {isArmor, isShield, isWeapon, itemBonus, itemLabel, itemTypeCode, propertyCodes, ruleNames} from "../items.js";
import {dieAtLevel} from "../level-dice.js";
import {limitedWeapons, naturalWeapons} from "../natural-weapons.js";
import {clampInt} from "../numbers.js";
import {named as part, proficiencyPart, shownParts, totalOf} from "../parts.js";
import {rollField} from "../proficiency.js";
import {itemValues, ownCriticalRanges} from "../item-values.js";
import {weaponAbilities} from "../weapon-abilities.js";
import {areMasteriesOff, masteryRules} from "../mastery-rules.js";
import {masteryNames} from "../weapon-mastery.js";
import {attackFacts} from "../turn-attacks.js";
import {isProficientWeapon} from "../weapon-proficiency.js";
import {abilityPart} from "./form.js";
import {entKey, lc} from "../../util.js";
import {ruleFor} from "../rule-differences.js";

const MELEE_REACH = 5;

/** The die of a class column for the unarmed strike. */
function strikeColumnDie (classes, equipped) {
	const isHindered = equipped.some(({item}) => isShield(item) || (isArmor(item) && itemTypeCode(item) !== "LA"));
	return isHindered ? null : STRIKE_COLUMNS.map(name => columnDie(classes, name)).find(Boolean) || null;
}

/** What the character has for all attacks: the features, and the numbers that add to each roll. */
function fightingStyle ({mod, effects, classes, inventory, ruleset, modifierParts, d20Parts}, boosts = new Map()) {
	const equipped = inventory.filter(i => i.entry.equipped);
	const isArmored = equipped.some(({item}) => isArmor(item) || isShield(item));
	const partsOf = field => shownParts(effects.map(({rule, named: {name}}) => part(name, rule[field] || 0)));
	const isLight = item => isWeapon(item) && propertyCodes(item).includes("L") && (ruleFor(ruleset, "lightRangedWeapons") || itemTypeCode(item) === "M");
	return {
		isArmored,
		hasEmptyHands: !equipped.some(({item}) => isWeapon(item) || isShield(item)),
		martialArts: isArmored ? null : classes.map(({cls, level}) => martialArtsDie(cls, level)).find(Boolean) || null,
		strikeColumn: strikeColumnDie(classes, equipped),
		lightWeapons: equipped.filter(({item}) => isLight(item)).map(i => i.entry),
		ranged: partsOf("rangedAttack"),
		rangedDamage: partsOf("rangedWeaponDamage"),
		hasDueling: effects.some(e => e.rule.note === "dueling"),
		hasTwoWeaponFighting: effects.some(e => e.rule.offhandAbility),
		thrown: partsOf("thrownDamage"),
		melee: shownParts(effects.filter(({rule}) => rule.meleeWeaponDamage).map(({rule, named: {name}}) => part(name, rule.meleeWeaponDamage({mod})))),
		reach: MELEE_REACH + totalOf(partsOf("reach")),
		strike: {attack: partsOf("strikeAttack"), damage: partsOf("strikeDamage")},
		natural: {attack: partsOf("naturalAttack"), damage: partsOf("naturalDamage")},
		toHit: [...modifierParts("attack"), ...d20Parts],
		damage: modifierParts("damage"),
		/** What the player switched on for this attack only, see attack-boosts.js. `kind` is "attack" or "damage". */
		boost: (id, kind) => (boosts.get(id) || []).map(one => part(one.name, one[kind])),
		/** The dice that it adds to a hit, each with its type and with the name of what gives it. */
		boostDice: id => (boosts.get(id) || []).filter(one => one.dice).map(({name, dice, type}) => ({dice, type, from: name})),
		/** The die that a spell such as Shillelagh gives the weapon, or undefined. */
		changedDie: id => (boosts.get(id) || []).find(one => one.die)?.die,
		/** What gives the weapon another ability or the proficiency: [{name, ability, canUse}]. */
		abilities: id => (boosts.get(id) || []).filter(one => one.ability),
		/** A bonus such as the one of a rage. */
		ofStrength: (ability, isRanged = false) => (ability === "str" && (!isRanged || ruleFor(ruleset, "rageDamageAtRange")) ? partsOf("strengthDamage") : []),
	};
}


function isMonkWeapon (item, properties, ruleset) {
	if (itemTypeCode(item) !== "M") return false;
	return ruleFor(ruleset, "isMonkWeapon")({
		isSimple: item.weaponCategory === "simple", isMartial: item.weaponCategory === "martial",
		isLight: properties.includes("L"), isHeavy: properties.includes("H"), isTwoHanded: properties.includes("2H"),
		isShortsword: ruleNames(item).includes("shortsword"),
	});
}

/**
 * The damage of a weapon with its bonus: {damage, versatile, thrownDamage, offhand}, each null when it does not apply. A
 * monk weapon uses the martial arts die (`monkDie`) when it is better, in one hand and in two hands.
 */
function weaponDamage ({entry, item}, {bonus, abilityBonus, monkDie, isRanged, isThrown}, style) {
	const betterDie = die => (monkDie && die && averageOf(monkDie) > averageOf(die) ? monkDie : die || null);
	const die = betterDie(item.dmg1);
	const twoHanded = betterDie(item.dmg2);
	const hasSecondWeapon = style.lightWeapons.length > 1 || clampInt(entry.qty, 0, 9999, 1) > 1;
	const isInOffhand = style.lightWeapons.includes(entry) && hasSecondWeapon;
	return {
		damage: die ? withMod(die, bonus) : null,
		versatile: twoHanded ? withMod(twoHanded, bonus) : null,
		// A melee weapon with the Thrown property gets Thrown Weapon Fighting only when thrown.
		thrownDamage: die && isThrown && !isRanged && style.thrown.length ? withMod(die, bonus + totalOf(style.thrown)) : null,
		// A second light weapon in the other hand: its damage gets no ability bonus without the fighting style.
		offhand: die && isInOffhand ? withMod(die, bonus - (style.hasTwoWeaponFighting ? 0 : Math.max(0, abilityBonus))) : null,
	};
}

const NO_MASTERY = {mastery: [], masteryRules: []};

/** The mastery properties of a weapon that the character can use: `mastery` has the names, `masteryRules` the values too. */
const usedMastery = (item, {idx, mod, pb}, ability) => ({
	mastery: masteryNames(item),
	masteryRules: masteryRules(idx, item, {abilityMod: mod[ability], pb}),
});

/** The chosen kind counts for each of its weapons, also for a magic weapon made from one of them. */
function hasChosenMastery (item, {idx, mastery}) {
	const base = item._baseKey ? idx.baseitems.get(item._baseKey) : null;
	return Boolean((!item.custom && mastery.has(item)) || (base && mastery.has(base)));
}

/** The ammunition for the row of its weapon. */
function ammoOfRow (ammo) {
	if (!ammo) return null;
	const {item: _item, ...row} = ammo;
	return row;
}

/** What a weapon or its ammunition adds to the attack roll or the damage by its magic. */
const weaponBonus = (item, prop) => itemBonus(item, "bonusWeapon") + itemBonus(item, prop);

/** The ability of a weapon by its properties. The text of an item in use can allow a better one. */
function abilityOfWeapon ({mod}, {item, active}, {isRanged, canUseBoth}) {
	const usual = isRanged ? ["dex"] : ["str", ...(canUseBoth ? ["dex"] : [])];
	const all = active ? [...usual, ...weaponAbilities(itemValues(item).texts)] : usual;
	return all.reduce((best, next) => (mod[next] > mod[best] ? next : best));
}

/** `own` {ability, optional} is an ability that the weapon uses instead, or that it can use (`optional`). */
function weaponAttack (facts, style, {entry, item: usual, active, own = null, isKnown = false}) {
	const {mod, pb, prof, ruleset, inventory} = facts;
	const die = style.changedDie(entry.id);
	const item = die ? {...usual, dmg1: die, ...(usual.dmg2 ? {dmg2: die} : {})} : usual;
	const properties = propertyCodes(item);
	const isRanged = itemTypeCode(item) === "R";
	const isThrown = properties.includes("T");
	const isMonk = isMonkWeapon(item, properties, ruleset);
	const monkDie = isMonk ? style.martialArts : null;
	let ability = abilityOfWeapon(facts, {item, active}, {isRanged, canUseBoth: properties.includes("F") || monkDie});
	if (own && (!own.optional || mod[own.ability] > mod[ability])) ({ability} = own);
	const others = style.abilities(entry.id);
	const better = others.filter(one => mod[one.ability] > mod[ability]).sort((a, b) => mod[b.ability] - mod[a.ability])[0];
	if (better) ({ability} = better);
	const ofAbility = {...abilityPart(facts, ability), ...(better ? {from: better.name} : {})};

	const proficient = isKnown || others.some(one => one.canUse) || isProficientWeapon(prof, item) || (active && itemValues(item).canUse);
	const ammo = weaponAmmo(entry, item, inventory);
	const magicParts = prop => [
		part(itemLabel(item), active ? weaponBonus(item, prop) : 0), ...(ammo?.item ? [part(itemLabel(ammo.item), weaponBonus(ammo.item, prop))] : []),
	];
	const [magicAttack, magicDamage] = [magicParts("bonusWeaponAttack"), magicParts("bonusWeaponDamage")];
	const magic = {attack: totalOf(magicAttack), damage: totalOf(magicDamage)};
	const toHitParts = [
		ofAbility, proficiencyPart(proficient ? pb : 0), ...magicAttack, ...(isRanged ? style.ranged : []), ...style.toHit,
		...style.boost(entry.id, "attack"),
	];
	const toHit = totalOf(toHitParts);
	const ofTexts = facts.effects.filter(({rule}) => rule.weapons?.some(name => ruleNames(item).includes(name)))
		.map(({rule, named: {name}}) => part(name, rule.weaponDamage));
	const damageParts = [
		ofAbility, ...magicDamage, ...style.damage, ...style.ofStrength(ability, isRanged), ...ofTexts, ...(isRanged ? style.rangedDamage : style.melee),
		...(isThrown && isRanged ? style.thrown : []), ...style.boost(entry.id, "damage"),
	];
	const bonus = totalOf(damageParts);
	const mods = heavyMods(facts, item);
	return {
		id: entry.id,
		name: itemLabel(item),
		ability,
		proficient,
		toHit,
		toHitParts: shownParts(toHitParts),
		damageParts: shownParts(damageParts),
		...(mods.length ? {mods} : {}),
		...rollField(facts, "toHitDice", toHit, {bonus: proficient ? pb : 0, times: 1}),
		...weaponDamage({entry, item}, {bonus, abilityBonus: mod[ability], monkDie, isRanged, isThrown}, style),
		damageType: (active && !item.rules && damageTypeInText(item)) || item.dmgType || null,
		...(active && item.extraDamage ? {extra: item.extraDamage} : {}),
		range: item.range || null,
		reach: isRanged ? null : Math.max(style.reach + (properties.includes("R") ? 5 : 0), item.reach || 0),
		properties,
		...(isMonk && style.martialArts ? {monk: true} : {}),
		...(hasChosenMastery(item, facts) ? usedMastery(item, facts, ability) : NO_MASTERY),
		duelingApplies: style.hasDueling && !isRanged && !properties.includes("2H"),
		...(magic.attack || magic.damage ? {magic} : {}),
		// The item key, so the sheet can open the item details.
		ref: entry.ref || null,
		// An own item and a magic form have no key, so the item itself.
		...(entry.ref ? {} : {item: usual}),
		ammo: ammoOfRow(ammo),
	};
}

/**
 * What an unarmed strike has from features: the ability for its rolls, and the best die, or undefined for no die.
 * `ownDice` are the dice that the strike has without a feature.
 */
function strikeValues ({mod, textEffects}, style, ownDice = []) {
	const fromText = textEffects.find(e => e.unarmed)?.unarmed || null;
	const ability = (style.martialArts || fromText?.dex) && mod.dex > mod.str ? "dex" : "str";
	const [die] = [...ownDice, style.martialArts, style.strikeColumn, fromText?.die].filter(Boolean).sort((a, b) => averageOf(b) - averageOf(a));
	return {ability, die};
}

/**
 * What the rows of the unarmed strike and of a natural weapon have in common. The character is always proficient.
 * `more` are the parts that texts add to the attack roll.
 */
function bodyAttack (facts, style, ability, more = []) {
	const {pb} = facts;
	const parts = [abilityPart(facts, ability), proficiencyPart(pb), ...style.toHit, ...more];
	const toHit = totalOf(parts);
	return {
		ability,
		proficient: true,
		toHit,
		toHitParts: shownParts(parts),
		...rollField(facts, "toHitDice", toHit, {bonus: pb, times: 1}),
		reach: style.reach,
		properties: [],
		...NO_MASTERY,
	};
}

/** A strike without a die deals 1 and the bonus. A penalty can take it to 0, but not below. */
const strikeDamage = (die, bonus) => (die ? withMod(die, bonus) : String(Math.max(0, 1 + bonus)));

/**
 * The ability and the die of a natural weapon. An unarmed strike with it can use what the character knows about unarmed
 * strikes, but not when the weapon has an ability of its own.
 */
function naturalValues (facts, style, {unarmed, ability, orAbility, die: oneHandDie, emptyHands}) {
	const {mod} = facts;
	const isLarger = style.hasEmptyHands && emptyHands && averageOf(emptyHands) > averageOf(oneHandDie || "1d1");
	const die = isLarger ? emptyHands : oneHandDie;
	const isLikeStrike = unarmed && ability === "str";
	const values = isLikeStrike ? strikeValues(facts, style, [die]) : {ability, die};
	return orAbility && mod[orAbility] > mod[values.ability] ? {...values, ability: orAbility} : values;
}

/** When a weapon of the body or of a feature exists, and the action that its attack takes. */
const timeAndAction = ({when, action}) => ({...(when ? {when} : {}), ...(action ? {action} : {})});

/** The ability of the attack roll, and `damageAbility` when the damage uses another one. */
function abilitiesOfRoll (facts, style, {ability, isForDamage}) {
	const forAttack = isForDamage ? strikeValues(facts, style).ability : ability;
	return {forAttack, ofDamage: forAttack === ability ? {} : {damageAbility: ability}};
}

function naturalAttack (facts, style, weapon) {
	const {ability, die} = naturalValues(facts, style, weapon);
	const {forAttack, ofDamage} = abilitiesOfRoll(facts, style, {ability, isForDamage: weapon.isForDamage});
	const more = weapon.unarmed ? style.strike : style.natural;
	const id = `natural:${lc(weapon.name)}`;
	const damageParts = [abilityPart(facts, ability), ...style.damage, ...style.ofStrength(ability), ...more.damage, ...style.boost(id, "damage")];
	return {
		...bodyAttack(facts, style, forAttack, [...more.attack, ...style.boost(id, "attack")]),
		...ofDamage,
		id,
		name: weapon.name,
		damage: strikeDamage(die, totalOf(damageParts)),
		damageParts: shownParts(damageParts),
		damageType: weapon.type,
		...(weapon.reach ? {reach: Math.max(weapon.reach, style.reach)} : {}),
		...(weapon.extra ? {extra: weapon.extra} : {}),
		natural: true,
		...(weapon.unarmed ? {asStrike: true} : {}),
		feature: weapon.feature,
		...timeAndAction(weapon),
	};
}

/** The named features, each with the level of the class that gives it. A die grows with this level, and not with the one of the character. */
function withLevels ({classes}, named) {
	return named.map(one => {
		const level = classes.find(({key}) => key === classKeyOf(one))?.level;
		return level ? {...one, level} : one;
	});
}

/** The items in use, each with its texts in the words of a feature. */
const itemTexts = ({inventory}) => inventory.filter(row => row.active).map(({item}) => ({name: item.name, entries: itemValues(item).texts}));

/** The unarmed strike with the highest damage. A feature can give a die that goes with its own ability only. */
function bestStrike (facts, style) {
	const {mod, pb, named, withUses, classes} = facts;
	const valueOf = ({ability, die, hasProficiency}) => (die ? averageOf(die) : 1) + mod[ability] + (hasProficiency ? pb : 0);
	// The text of a natural weapon is about the row of this weapon.
	const withWeapon = new Set(naturalWeapons(withLevels(facts, named), facts.totalLevel).map(weapon => weapon.feature));
	const texts = withUses.filter(n => !withWeapon.has(n.name));
	const better = betterStrikes([...withLevels(facts, texts), ...itemTexts(facts)], classes, style, facts.totalLevel)
		.flatMap(({abilities, ...strike}) => abilities.map(ability => ({...strike, ability})));
	return [strikeValues(facts, style), ...better].reduce((best, next) => (valueOf(next) > valueOf(best) ? next : best));
}

function unarmedStrike (facts, style) {
	const strike = bestStrike(facts, style);
	const {ability, die, type, reach = 0, hasProficiency} = strike;
	const damageParts = [
		abilityPart(facts, ability), ...style.damage, ...style.ofStrength(ability), ...style.strike.damage, proficiencyPart(hasProficiency ? facts.pb : 0),
		...style.boost("unarmed", "damage"),
	];
	const bonus = totalOf(damageParts);
	const {forAttack, ofDamage} = abilitiesOfRoll(facts, style, strike);
	return {
		...bodyAttack(facts, style, forAttack, [...style.strike.attack, ...style.boost("unarmed", "attack")]),
		...ofDamage,
		id: "unarmed",
		name: "Unarmed Strike",
		damage: strikeDamage(die, bonus),
		damageParts: shownParts(damageParts),
		reach: Math.max(reach, style.reach),
		damageType: type && type !== "bludgeoning" ? type : "B",
		// What the damage adds to a die, for a feature that gives this strike another die.
		bonus,
		unarmed: true,
	};
}

/** The ability for the spell attacks of a class or its subclass, or undefined. */
const castingAbility = ({cls, subclass} = {}) => subclass?.spellcastingAbility || cls?.spellcastingAbility;

/** The ability of the only class that casts spells, for an option that no class gives. Undefined with more than one ability. */
function onlyCastingAbility (classes) {
	const abilities = new Set(classes.map(castingAbility).filter(Boolean));
	return abilities.size === 1 ? [...abilities][0] : undefined;
}

/** The class whose text gives an attack, or undefined for a species, a feat or an option that no class gives. */
const classOf = ({classes}, {classKey, optionOf}) => classes.find(({key}) => key === (classKey || optionOf));

/** A spell attack from the text of a feature, with its abilities. Null when nothing says which ability it uses. */
function spellAttack (facts, style, weapon) {
	const {special, classKey} = weapon;
	const {classes, totalLevel} = facts;
	const ofClass = classOf(facts, weapon);
	const ability = castingAbility(ofClass) || special.ability || (ofClass ? undefined : onlyCastingAbility(classes));
	if (!ability) return null;
	const level = ofClass?.level || totalLevel;
	const added = special.damageAbility === "spellcasting" ? ability : special.damageAbility;
	const damageParts = [...(added ? [abilityPart(facts, added)] : []), ...style.damage];
	return {
		...attackWithoutWeapon(facts, style, {special: {...special, ability}, classKey}),
		...(added === ability ? {} : {damageAbility: added}),
		damage: withMod(dieAtLevel(special.later, level) || special.die, totalOf(damageParts)),
		damageParts: shownParts(damageParts),
	};
}

/** An attack of a feature that is no weapon. An attack with a spell has the bonuses of spell attacks. */
function attackWithoutWeapon (facts, style, {special, classKey}) {
	const {pb, classes, modifierParts, d20Parts} = facts;
	const {ability, isSpell, isRanged, feet, isFromElsewhere} = special;
	const toHitParts = [abilityPart(facts, ability), proficiencyPart(pb), ...(isSpell ? [...modifierParts("spellAttack"), ...d20Parts] : style.toHit)];
	const toHit = totalOf(toHitParts);
	const damageParts = [abilityPart(facts, ability), ...style.damage];
	const column = special.column && columnDie(classes.filter(c => c.key === classKey), special.column);
	const grown = dieAtLevel(special.later || [], classOf(facts, {classKey})?.level || facts.totalLevel);
	return {
		...bodyAttack(facts, style, ability),
		toHit,
		toHitParts: shownParts(toHitParts),
		...rollField(facts, "toHitDice", toHit, {bonus: pb, times: 1}),
		damage: withMod(column || grown || special.die, totalOf(damageParts)),
		damageParts: shownParts(damageParts),
		damageType: special.type,
		...(isSpell ? {isSpell} : {}),
		...(isFromElsewhere ? {isFromElsewhere} : {}),
		range: isRanged ? String(feet) : null,
		reach: isRanged ? null : feet,
	};
}

/** Unarmed strikes in another form, such as the ones with spectral arms. */
function limbAttack (facts, style, {limbs}) {
	const {mod} = facts;
	const strike = bestStrike(facts, style);
	const ability = mod[limbs.ability] > mod[strike.ability] ? limbs.ability : strike.ability;
	const damageParts = [abilityPart(facts, ability), ...style.damage, ...style.ofStrength(ability), ...style.strike.damage];
	return {
		...bodyAttack(facts, style, ability, style.strike.attack),
		damage: strikeDamage(strike.die, totalOf(damageParts)),
		damageParts: shownParts(damageParts),
		damageType: limbs.type,
		reach: style.reach + limbs.reach,
		asStrike: true,
	};
}

/** The attack that a feature creates, or null when its text is not clear. `ofFeature`: the row shows where the weapon comes from. */
function createdAttack (facts, style, weapon) {
	const {item, own, proficient, known, later = []} = weapon;
	const id = `feature:${lc(weapon.name)}`;
	const common = {
		id,
		name: weapon.name,
		feature: weapon.feature,
		ofFeature: true,
		...(weapon.special && !weapon.special.isFromText ? {isOption: true} : {}),
		...timeAndAction(weapon),
	};
	if (weapon.special?.isFromText) {
		const attack = spellAttack(facts, style, weapon);
		return attack && {...attack, ...common};
	}
	if (weapon.special) return {...attackWithoutWeapon(facts, style, weapon), ...common};
	if (weapon.limbs) return {...limbAttack(facts, style, weapon), ...common};
	const entry = {id, ref: known ? entKey(item.name, item.source) : null};
	const die = dieAtLevel(later, classOf(facts, weapon)?.level || facts.totalLevel);
	const grown = die ? {...item, dmg1: die} : item;
	const {item: _built, ...attack} = weaponAttack(facts, style, {entry, item: grown, active: true, own, isKnown: proficient});
	// The text of such an entry gives its mastery property to every owner.
	const isOwnMastery = known && (item.mastery || []).some(m => m?.note) && !areMasteriesOff(facts.ruleset, facts.variants);
	return {...attack, ...(isOwnMastery ? usedMastery(item, facts, attack.ability) : {}), ...common};
}

/**
 * What features give that the player picks at the table, such as one of several forms. Only an attack that is clearly there
 * for a time counts, because the other options are not in use.
 */
function weaponsAtTable (atTable, named, findItem) {
	return featureWeapons(atTable, findItem, named)
		.filter(({when, special}) => when || special?.isFromText)
		.map(weapon => ({when: {feature: weapon.feature}, ...weapon}));
}

/** The attacks that the texts of features and traits give: created weapons, and then natural weapons. */
function attacksOfFeatures (facts, style) {
	const {named, atTable, idx, totalLevel} = facts;
	const naturals = naturalWeapons(withLevels(facts, named), totalLevel);
	// One text can have the words of both. Then it is a natural weapon.
	const isNatural = ({name, feature}) => naturals.some(n => lc(n.name) === lc(name) || n.feature === feature);
	const findItem = (name, source) => getAnyItem(idx, entKey(name, source));
	const created = [...featureWeapons(named, findItem), ...weaponsAtTable(atTable, named, findItem)].filter(weapon => !isNatural(weapon));
	return [
		...created.map(weapon => createdAttack(facts, style, weapon)).filter(Boolean),
		...naturals.map(weapon => naturalAttack(facts, style, weapon)),
	];
}

/** The names of the features whose attack has no row, because its damage counts only under a condition. */
export function attacksWithLimit (facts) {
	const named = withLevels(facts, facts.named);
	return [...new Set([...limitedWeapons(named, facts.totalLevel), ...limitedCreations(named), ...limitedStrikes(withLevels(facts, facts.withUses))])];
}

/** The number for a critical hit that a weapon has itself, by the id of its row: [{name, from, less}]. */
function ownRanges ({inventory}, id) {
	const {item, active} = inventory.find(({entry}) => entry.id === id) || {};
	return active ? ownCriticalRanges(item).map(rule => ({name: itemLabel(item), from: rule.criticalFrom || 20, less: rule.criticalLess || 0})) : [];
}

function rowsOf (facts, style) {
	const weapons = facts.inventory.filter(i => isWeapon(i.item));
	const inHand = weapons.filter(i => i.entry.equipped);
	const ofItems = (inHand.length ? inHand : weapons).map(weapon => weaponAttack(facts, style, weapon));
	const ofFeatures = attacksOfFeatures(facts, style);
	const extras = criticalExtras(facts.effects);
	const ranges = criticalRanges(facts);
	const withExtras = row => {
		const critical = criticalOf(ranges, row, {ruleset: facts.ruleset, own: ownRanges(facts, row.id)});
		const criticalDice = criticalExtrasOf(extras, row);
		const extra = [...(row.extra || []), ...style.boostDice(row.id)];
		return {...row, ...(extra.length ? {extra} : {}), ...(criticalDice.length ? {criticalDice} : {}), ...(critical ? {critical} : {})};
	};
	return [...ofItems, ...ofFeatures.filter(a => !a.when), unarmedStrike(facts, style), ...ofFeatures.filter(a => a.when)].map(withExtras);
}

/**
 * The rows of all attacks: weapons, weapons of features, natural weapons, unarmed strike, and last what exists only for
 * a time. Without a weapon in hand, each weapon of the inventory has a row.
 */
export function attackRows (facts) {
	const rows = rowsOf(facts, fightingStyle(facts));
	const boosts = boostsOf(facts.effects, attackFacts(rows, facts.inventory, facts.idx, facts), facts);
	return boosts.size ? rowsOf(facts, fightingStyle(facts, boosts)) : rows;
}
