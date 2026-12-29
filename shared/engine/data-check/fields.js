// The form of each field, for every kind of entry that the engine reads. Add a new field of 5etools here.
import {CONDITIONS, DAMAGE_TYPES} from "../../util.js";
import {readFormula} from "../item-formula.js";
import {ABILITY_BY_NAME} from "./abilities.js";
import {anything, fields, isObj, list, map, number, plain, progression, text, textOrMap} from "./forms.js";
import {abilityEntry, defense, grant} from "./grant-forms.js";
import {classFeatureRef, equipmentLine, featGrant, subclassFeatureRef} from "./reference-forms.js";
import {spellBlock} from "./spell-forms.js";

const lc = s => String(s ?? "").toLowerCase();
const words = lines => lines.join(" ").split(" ");

// --- Forms of single fields ----------------------------------------------------------------------------

const SPEEDS = ["walk", "fly", "swim", "climb", "burrow"];
const speed = (v, note) => {
	if (typeof v === "number" || v === null) return v;
	if (typeof v === "string" && Number(v) > 0) return Number(v);
	if (!isObj(v)) {
		note("shape");
		return undefined;
	}
	const out = [];
	for (const [k, x] of Object.entries(v)) {
		if (!SPEEDS.includes(k)) {
			if (!["canHover", "alternate"].includes(k)) note("value", k);
		} else if (typeof x === "number" || x === true || typeof x?.number === "number") out.push([k, x]);
		else if (typeof x === "string" && Number(x) > 0) out.push([k, Number(x)]);
		else note("shape", k);
	}
	return Object.fromEntries(out);
};

const senseEntry = (v, note) => {
	if (!isObj(v)) {
		note("shape");
		return undefined;
	}
	return Object.fromEntries(Object.entries(v).filter(([, n]) => typeof n === "number"));
};

/** A table of forms in a Map, so that an inherited name such as "constructor" is not in it. */
const tableOf = table => new Map(Object.entries(table));

const optionList = list(fields({featureType: list(text), category: list(text), progression}));

/** A prerequisite of any kind that the engine does not know passes. The known ones need their lists. */
const prerequisite = fields({
	ability: list(map),
	race: list(map),
	proficiency: list(map),
	feat: list(textOrMap),
	optionalfeature: list(textOrMap),
	feature: list(textOrMap),
	level: (v, note) => (isObj(v) ? v : number(v, note)),
});

const rows = list(list(anything));
const table = fields({colLabels: list(anything), rows, rowsSpellProgression: rows});

const proficiencyTexts = list(textOrMap);
const classProficiencies = fields({
	armor: proficiencyTexts, weapons: proficiencyTexts, tools: proficiencyTexts,
	skills: list(grant("skill")),
	armorProficiencies: list(grant("armor")), weaponProficiencies: list(grant("weapon")), toolProficiencies: list(grant("tool")),
});

/**
 * The ability that a class or subclass casts with. An unknown one gets an empty text: the sheet then has no save DC
 * and no spell attack. A missing field is something else, so the value does not go away.
 */
const castingAbility = (v, note) => {
	if (v == null) return v;
	const name = ABILITY_BY_NAME.get(lc(v));
	if (name) return name;
	note("value", typeof v === "object" ? JSON.stringify(v) : v);
	return "";
};

const DICE = [4, 6, 8, 10, 12, 20];
/** The hit die of a class. Without a real die, the class has the d8 that the engine takes for a missing one. */
const hitDie = (v, note) => {
	const hd = map(v, note);
	if (!hd) return undefined;
	const isText = typeof hd.faces === "string" && /^\s*d?\d+\s*$/i.test(hd.faces);
	const faces = isText ? Number(hd.faces.replace(/d/i, "")) : hd.faces;
	if (DICE.includes(faces)) return faces === hd.faces ? hd : {...hd, faces};
	note(...(hd.faces == null ? ["shape"] : ["value", hd.faces]));
	return undefined;
};

const saveName = (v, note) => {
	const name = ABILITY_BY_NAME.get(lc(v));
	if (!name) note("value", String(v));
	return name;
};

/** The spells of an item: a list, or an object with the uses. */
const attachedSpells = (v, note) => (Array.isArray(v) ? list(text)(v, note) : map(v, note));

/** A formula that the app can read, with any values in the item. */
const formula = (v, note) => {
	if (v == null || readFormula(v, {weight: 1, value: 1}) !== null) return v;
	note("value", v);
	return undefined;
};

// --- The fields of each kind ----------------------------------------------------------------------------

/** What an entry gives to a character. The same fields stand on species, backgrounds, feats, options and features. */
const IMMUNITIES = new Set([...CONDITIONS, "disease"]);
const GRANTS = {
	ability: list(abilityEntry),
	skillProficiencies: list(grant("skill")),
	languageProficiencies: list(grant("language")),
	toolProficiencies: list(grant("tool")),
	weaponProficiencies: list(grant("weapon")),
	armorProficiencies: list(grant("armor")),
	savingThrowProficiencies: list(grant("save")),
	expertise: list(grant("expertise")),
	skillToolLanguageProficiencies: list(fields({choose: list(fields({from: list(text)}))})),
	resist: list(defense(new Set(DAMAGE_TYPES))),
	immune: list(defense(new Set(DAMAGE_TYPES))),
	vulnerable: list(textOrMap),
	conditionImmune: list(defense(IMMUNITIES)),
	senses: list(senseEntry),
	bonusSenses: list(senseEntry),
	darkvision: number,
	blindsight: number,
	feats: list(featGrant),
	additionalSpells: list(spellBlock),
	optionalfeatureProgression: optionList,
	featProgression: optionList,
	prerequisite: list(prerequisite),
};
const COMMON = {entries: list(anything), reprintedAs: list(textOrMap), edition: plain, alias: list(text), traitTags: list(text)};

/** What a class and a subclass have in common. */
const CLASS = {
	hd: hitDie,
	proficiency: list(saveName),
	spellcastingAbility: castingAbility, casterProgression: plain, preparedSpells: plain,
	cantripProgression: progression, preparedSpellsProgression: progression, itemMasteriesProgression: progression,
	spellsKnownProgression: progression, spellsKnownProgressionFixed: progression, spellsKnownProgressionFixedByLevel: map,
	additionalSpells: GRANTS.additionalSpells, optionalfeatureProgression: optionList, featProgression: optionList,
};
const ITEM = {
	type: plain, typeAlt: plain, rarity: plain, age: plain, baseItem: plain, reqAttune: plain,
	weight: number, value: number, containerCapacity: map, packContents: list(textOrMap), light: list(map),
	weaponCategory: plain, property: list(textOrMap), mastery: list(textOrMap), range: plain, ammoType: plain,
	dmg1: plain, dmg2: plain, dmgType: plain,
	ac: number, strength: plain,
	charges: plain, recharge: plain, rechargeAmount: plain, attachedSpells, spellScrollLevel: number,
	ability: map, modifySpeed: map,
	resist: GRANTS.resist, immune: GRANTS.immune, conditionImmune: GRANTS.conditionImmune, vulnerable: list(textOrMap),
	bonusAc: plain, bonusWeapon: plain, bonusWeaponAttack: plain, bonusWeaponDamage: plain,
	bonusSpellAttack: plain, bonusSpellSaveDc: plain, bonusSavingThrow: plain, bonusAbilityCheck: plain,
	miscTags: list(text), additionalEntries: list(anything),
};
/** How a magic variant changes the item that it is put on. */
const CHANGES = {
	namePrefix: plain, nameSuffix: plain, nameRemove: plain, source: plain,
	propertyAdd: list(textOrMap), propertyRemove: list(textOrMap),
	weightMult: number, valueMult: number, weightExpression: formula, valueExpression: formula,
};

const SPECIES = {
	...GRANTS, size: list(text), speed, startingEquipment: list(equipmentLine), creatureTypes: list(textOrMap), lineage: plain,
};
const FORMS_OF_KIND = {
	race: SPECIES,
	subrace: SPECIES,
	background: {...GRANTS, startingEquipment: list(equipmentLine)},
	feat: {...GRANTS, category: plain, repeatable: plain},
	optionalfeature: {...GRANTS, featureType: list(text), consumes: map},
	class: {
		...CLASS,
		classFeatures: list(classFeatureRef),
		classTableGroups: list(table),
		multiclassing: fields({proficienciesGained: classProficiencies, requirements: map}),
		startingProficiencies: classProficiencies,
		startingEquipment: fields({defaultData: list(equipmentLine), default: list(text)}),
		reskinOf: list(text), includeSubclassesFrom: list(text), primaryAbility: list(map), subclassTitle: plain,
	},
	subclass: {
		...CLASS,
		subclassFeatures: list(subclassFeatureRef),
		subclassTableGroups: list(table),
		className: plain, classSource: plain, shortName: plain,
	},
	classFeature: {...GRANTS, level: number, consumes: map},
	subclassFeature: {...GRANTS, level: number, consumes: map},
	spell: {
		level: number, school: plain, time: list(map), duration: list(map), range: map, components: map, meta: map,
		savingThrow: list(text), damageInflict: list(text), spellAttack: list(text), conditionInflict: list(text),
		miscTags: list(text), areaTags: list(text),
		entriesHigherLevel: list(anything), scalingLevelDice: list(map),
		_classes: list(text), _classVariants: list(text), _subclasses: list(text),
	},
	item: ITEM,
	baseitem: ITEM,
	magicvariant: {
		type: plain, requires: list(map), excludes: map,
		// A magic variant gives these fields to an item, so they have the same rules.
		inherits: tableOf({...COMMON, ...ITEM, ...CHANGES}),
	},
};

/** The forms of each kind: kind -> Map of the field to its form, or to a Map for the fields of the object there. */
export const FORMS = Object.fromEntries(Object.entries(FORMS_OF_KIND).map(([kind, table]) => [kind, tableOf({...COMMON, ...table})]));

// --- The known fields -----------------------------------------------------------------------------------

/** Fields without a form that the app reads, or that carry nothing for a character. */
const OTHER_FIELDS = words([
	"name source page srd srd52 basicRules basicRules2024 otherSources referenceSources additionalSources hasFluff hasFluffImages",
	"fluff group",
	// species, classes and subclasses
	"creatureTypeTags sizeEntry speedEntry fromFeature repeatableHidden isClassFeatureVariant classSpells subclassSpells",
	"subSubclassSpells isHero isSidekick itemMasteries preparedSpellsChange spellsKnownProgressionFixedAllowLowerLevel header",
	"subclassShortName subclassSource",
	// spells
	"abilityCheck affectsCreatureType classes conditionImmune damageImmune damageResist damageVulnerable feats races backgrounds",
	"optionalfeatures subschools subclasses",
	// items
	"atomicPackContents barDimensions bonusProficiencyBonus bonusSavingThrowConcentration bonusSpellDamage capCargo capPassenger",
	"carryingCapacity classFeatures crew crewMax crewMin critThreshold curse customProperties detail1 detail2 dexterityMax firearm",
	"focus grantsLanguage grantsProficiency hasRefs poison poisonTypes reach reqAttuneAlt reqAttuneTags scfType seeAlsoDeck",
	"seeAlsoVehicle sentient shippingCost staff stealth tattoo tier travelCost valueRarity vehAc vehDmgThresh vehHp vehSpeed",
	"weightNote wondrous",
	// kinds of weapons and ammunition
	"armor arrow axe bolt bow bulletFirearm bulletSling cellEnergy club crossbow currencyConversion dagger hammer lance mace",
	"needleBlowgun net polearm rapier reload spear sword weapon",
]);
/** The fields of a magic variant itself, and those with which it changes an item. */
const VARIANT_FIELDS = new Set(words([
	"ammo barding excludes inherits lootTables namePrefix nameRemove nameSuffix propertyAdd propertyRemove requires valueExpression",
	"valueMult weightExpression weightMult",
]));
const KNOWN_FIELDS = new Set([
	...Object.entries(FORMS).filter(([kind]) => kind !== "magicvariant").flatMap(([, table]) => [...table.keys()]),
	...OTHER_FIELDS,
]);

/** Whether the app knows a field. Every other field is new, or a typing error. */
export function isKnownField (field, kind) {
	if (KNOWN_FIELDS.has(field) || field.startsWith("_") || field.startsWith("foundry")) return true;
	return kind === "magicvariant" && VARIANT_FIELDS.has(field);
}
