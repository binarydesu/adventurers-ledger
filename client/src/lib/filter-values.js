// Filter values for spells, feats and items, read from 5etools entries. Plain functions without React code.
// The data is untrusted, so every field is checked and the results are always strings or lists of strings.

import {displayName} from "../../../shared/util.js";
import {damageTypeName} from "../../../shared/engine/items.js";

const ABILITY_NAMES = {str: "Strength", dex: "Dexterity", con: "Constitution", int: "Intelligence", wis: "Wisdom", cha: "Charisma"};

const ABILITY_BY_KEY = new Map(Object.entries(ABILITY_NAMES));

const unique = items => [...new Set(items.filter(Boolean))];
const filled = v => (Array.isArray(v) ? v.length > 0 : Boolean(v));
const cap = text => (text ? text[0].toUpperCase() + text.slice(1) : "");
const words = items => (Array.isArray(items) ? items : []).filter(x => typeof x === "string" && x).map(x => cap(x.toLowerCase().slice(0, 40)));

/** A name of the game, which the data stores in small letters: "Animal Handling". */
const nameOf = key => displayName(key.toLowerCase().slice(0, 40));

const list = v => (Array.isArray(v) ? v : []);
const isObj = v => Boolean(v) && typeof v === "object" && !Array.isArray(v);
/** The names for the short codes of the data. An unknown code has no name, so it is no value. */
const coded = (codes, names) => list(codes).map(c => (typeof c === "string" ? names.get(c) : null)).filter(Boolean);
const abilities = codes => unique(coded(codes, ABILITY_BY_KEY));
const damages = (entry, extra = []) => [["resist", "resistance"], ["immune", "immunity"], ["vulnerable", "vulnerability"], ...extra]
	.flatMap(([key, what]) => words(entry?.[key]).map(x => `${x} ${what}`));

const TIMES = new Map([
	["action", "Action"], ["bonus", "Bonus action"], ["reaction", "Reaction"], ["round", "Rounds"], ["minute", "Minutes"], ["hour", "Hours"],
	["day", "Hours"],
]);
export const TIME_ORDER = [...new Set(TIMES.values()), "Special"];

/** The steps of the duration, from short to long. The filter is a range over them, as on 5etools. */
export const DURATIONS = ["Instant", "1 Round", "1 Minute", "10 Minutes", "1 Hour", "8 Hours", "24+ Hours", "Permanent", "Special"];
const MINUTES = {minute: 1, hour: 60, day: 1440, week: 10080, month: 43200, year: 525600};

function durationStep (sp) {
	const d = list(sp?.duration)[0];
	const step = name => DURATIONS.indexOf(name);
	if (d?.type === "instant") return step("Instant");
	if (d?.type === "permanent") return step("Permanent");
	const {type, amount} = isObj(d?.duration) ? d.duration : {};
	if (d?.type !== "timed" || typeof type !== "string") return step("Special");
	if (type === "round" || type === "turn") return step("1 Round");
	if (!Object.hasOwn(MINUTES, type)) return step("Special");
	const minutes = MINUTES[type] * (Number(amount) || 1);
	return step(minutes <= 1 ? "1 Minute" : minutes <= 10 ? "10 Minutes" : minutes <= 60 ? "1 Hour" : minutes <= 480 ? "8 Hours" : "24+ Hours");
}

export const RANGE_ORDER = ["Self", "Touch", "Point", "Self (Area)", "Special"];
function rangeGroup (sp) {
	const type = sp?.range?.type;
	if (typeof type !== "string" || type === "special") return "Special";
	if (type !== "point") return "Self (Area)";
	const to = sp.range.distance?.type;
	return to === "self" ? "Self" : to === "touch" ? "Touch" : "Point";
}

const AREAS = new Map([
	["ST", "Single target"], ["MT", "Multiple targets"], ["R", "Circle"], ["N", "Cone"], ["C", "Cube"], ["Y", "Cylinder"], ["H", "Hemisphere"],
	["E", "Emanation"], ["L", "Line"], ["S", "Sphere"], ["Q", "Square"], ["W", "Wall"],
]);
export const AREA_ORDER = [...AREAS.values()];
const SPELL_TAGS = new Map([
	["HL", "Healing"], ["THP", "Grants temporary hit points"], ["SGT", "Requires sight"], ["PRM", "Permanent effects"],
	["SCL", "Scaling effects"], ["SCT", "Scaling targets"],
	["SMN", "Summons a creature"], ["MAC", "Modifies AC"], ["TP", "Teleportation"], ["FMV", "Forced movement"],
	["RO", "Rollable effects"], ["LGTS", "Creates sunlight"],
	["LGT", "Creates light"], ["UA", "Uses an action"], ["UBA", "Uses a bonus action"], ["PS", "Plane shifting"],
	["OBS", "Obscures vision"], ["DFT", "Difficult terrain"],
	["AAD", "Additional attack damage"], ["OBJ", "Affects objects"], ["ADV", "Grants advantage"], ["PIR", "Permanent if repeated"], ["BO", "Burns objects"],
	["WLT", "Targets willing creatures"], ["ALT", "Targets allies"],
]);
/** The first values of the group "Components & miscellaneous". The others follow by name. */
export const SPELL_MISC_ORDER = ["Concentration", "Ritual", "Verbal", "Somatic", "Material", "Material with cost", "Material is consumed"];

function spellMisc (sp) {
	const c = isObj(sp?.components) ? sp.components : {};
	return [
		list(sp?.duration).some(d => d?.concentration) && "Concentration",
		sp?.meta?.ritual && "Ritual",
		c.v && "Verbal",
		c.s && "Somatic",
		c.m && "Material",
		c.m?.cost && "Material with cost",
		c.m?.consume && "Material is consumed",
		...coded(sp?.miscTags, SPELL_TAGS),
	].filter(Boolean);
}

/** Values of a spell for the filter groups that the list offers besides level, school and source. */
export function spellFilterValues (sp) {
	return {
		cls: unique(words(list(sp?._classes).map(x => String(x).split("|")[0]))),
		misc: spellMisc(sp),
		time: TIMES.get(list(sp?.time)[0]?.unit) || "Special",
		duration: durationStep(sp),
		range: rangeGroup(sp),
		area: unique([...coded(sp?.areaTags, AREAS), sp?.range?.type === "line" ? "Line" : sp?.range?.type === "emanation" ? "Emanation" : null]),
		damage: words(sp?.damageInflict),
		attack: coded(sp?.spellAttack, new Map([["M", "Melee"], ["R", "Ranged"]])),
		save: words(sp?.savingThrow),
		check: words(sp?.abilityCheck),
		condition: words(sp?.conditionInflict),
		creature: words(sp?.affectsCreatureType),
	};
}

/** What an entry asks for, by the fields of its prerequisites. A level has a group of its own. */
const PREREQUISITES = new Map([
	["ability", "Ability score"], ["race", "Species"], ["species", "Species"], ["spellcasting", "Spellcasting"],
	["spellcasting2020", "Spellcasting"], ["spellcastingFeature", "Spellcasting"],
	["spellcastingPrepared", "Spellcasting"], ["proficiency", "Proficiency"], ["feat", "Feat"], ["featCategory", "Feat"],
	["exclusiveFeatCategory", "Feat"], ["feature", "Feature"], ["optionalfeature", "Feature"],
	["background", "Background"], ["campaign", "Campaign"], ["spell", "Spell"], ["item", "Item"],
	["pact", "Pact boon"], ["patron", "Patron"], ["other", "Special"], ["otherSummary", "Special"],
]);
export const NO_PREREQUISITE = "None";
export function prerequisiteValues (entry) {
	const parts = list(entry?.prerequisite).filter(isObj);
	const kinds = unique(parts.flatMap(p => Object.keys(p).map(k => PREREQUISITES.get(k))));
	return kinds.length ? kinds : parts.some(p => p.level != null) ? [] : [NO_PREREQUISITE];
}

/** The names of the abilities that an entry can raise. */
function abilityBonuses (entry) {
	const keys = list(entry?.ability).filter(isObj).flatMap(a => {
		if (!isObj(a.choose)) return Object.keys(a).filter(k => !(a[k] < 0));
		return [...Object.keys(a), ...list(a.choose.from), ...list(a.choose.weighted?.from)];
	});
	return abilities(keys);
}

const BENEFITS = [
	["armorProficiencies", "Armor proficiency"], ["languageProficiencies", "Language proficiency"],
	["skillProficiencies", "Skill proficiency"], ["expertise", "Expertise"],
		["savingThrowProficiencies", "Saving throw proficiency"], ["additionalSpells", "Spellcasting"], ["toolProficiencies", "Tool proficiency"],
		["weaponProficiencies", "Weapon proficiency"], ["repeatable", "Repeatable"],
	];

/** Values of a feat: what it asks for and what it gives. */
export function featFilterValues (ft) {
	const prereqLevel = [];
	for (const p of Array.isArray(ft?.prerequisite) ? ft.prerequisite : []) {
		const raw = p && typeof p === "object" ? p.level : null;
		const n = Number(raw && typeof raw === "object" ? raw.level : raw);
		const label = Number.isInteger(n) && n >= 1 && n <= 30 ? `Level ${n}` : null;
		if (label && !prereqLevel.includes(label)) prereqLevel.push(label);
	}
	const benefit = BENEFITS.filter(([key]) => filled(ft?.[key])).map(([, name]) => name);
	const guard = damages(ft, [["conditionImmune", "immunity"]]);
	return {abilityBonus: abilityBonuses(ft), prereq: prerequisiteValues(ft), prereqLevel, benefit, guard};
}

const RECHARGE_NAMES = new Map([
	["restShort", "Short rest"], ["restLong", "Long rest"], ["dawn", "Dawn"], ["dusk", "Dusk"], ["midnight", "Midnight"], ["round", "Round"],
	["special", "Special"],
]);
const FOCUS_KINDS = new Map([["arcane", "Arcane focus"], ["druid", "Druidic focus"], ["holy", "Holy symbol"]]);
/** The bonuses that the filter knows: a field of the item, and what the number counts for. */
const BONUSES = [
	["bonusWeapon", "Weapon"], ["bonusWeaponAttack", "Weapon"], ["bonusAc", "Armor Class"], ["bonusSpellAttack", "Spell attacks"],
	["bonusSpellSaveDc", "Spell save DC"], ["bonusSavingThrow", "Saving throws"], ["bonusAbilityCheck", "Ability checks"],
];

const typeCode = item => String(item?.type || "").split("|")[0];
const positive = v => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);

/** The normal and the long range of a weapon in feet, from "80/320". */
function weaponRange (item) {
	const [, normal, long] = /^(\d{1,5})(?:\/(\d{1,5}))?$/.exec(typeof item.range === "string" ? item.range : "") || [];
	return {rangeNormal: normal ? Number(normal) : null, rangeLong: long ? Number(long) : null};
}

/** The yes-or-no traits of an item, as one group. */
function itemTraits (item) {
	const magic = Boolean(item.rarity) && item.rarity !== "none";
	return [
		magic ? "Magic" : "Mundane",
		item.ability && "Changes an ability score",
		(typeof item.charges === "number" || typeof item.charges === "string") && "Has charges",
		filled(item.attachedSpells) || (item.attachedSpells && typeof item.attachedSpells === "object" && Object.keys(item.attachedSpells).length)
			? "Casts spells"
			: null,
		item.curse && "Cursed",
		item.sentient && "Sentient",
		(["P", "SC"].includes(typeCode(item)) || list(item.miscTags).includes("CNS")) && "Consumable",
		item.containerCapacity && "Container",
		filled(item.packContents) && "Pack of items",
		filled(item.light) && "Gives light",
		item.modifySpeed && "Changes the speed",
		item.grantsProficiency && "Gives a proficiency",
		item.grantsLanguage && "Gives a language",
		item.stealth && "Stealth disadvantage",
		item.strength && "Needs Strength",
		positive(item.value) == null && "No price",
	].filter(Boolean);
}

/** The weapon values of an item: its category, how it fights and "Firearm". */
function weaponKinds (it, code) {
	let reach = null;
	if (code === "R") reach = "Ranged";
	else if (code === "M") reach = "Melee";
	let category = null;
	if (it.weaponCategory === "simple") category = "Simple";
	else if (it.weaponCategory === "martial") category = "Martial";
	return unique([category, reach, it.firearm === true ? "Firearm" : null]);
}

/**
 * Values of an item for the filter groups besides type, rarity and source. `names` turns the short codes of the
 * data into names: {property(uid), mastery(uid)}.
 */
export function itemFilterValues (item, names = {}) {
	const it = item && typeof item === "object" ? item : {};
	const code = typeCode(it);
	const named = (uids, name) => unique(list(uids).map(x => (typeof x === "string" ? x : x?.uid)).filter(x => typeof x === "string" && x)
		.map(uid => cap(String(name?.(uid) || uid.split("|")[0]).slice(0, 40))));
	const weapon = Boolean(it.weapon || it.weaponCategory || code === "M" || code === "R");
	return {
		weapon: weapon ? weaponKinds(it, code) : [],
		property: named(it.property, names.property),
		mastery: named(it.mastery, names.mastery),
		damage: words([typeof it.dmgType === "string" ? damageTypeName(it.dmgType) : null]),
		dice: unique([it.dmg1, it.dmg2].map(x => (typeof x === "string" && /^\d{1,3}(d\d{1,3})?$/.test(x) ? x : null))),
		// Numbers for the ranges: the price in gp, the weight in pounds.
		cost: positive(it.value) == null ? null : it.value / 100,
		weight: positive(it.weight),
		ac: positive(it.ac),
		...weaponRange(it),
		tier: typeof it.tier === "string" ? cap(it.tier.slice(0, 20)) : null,
		attuneBy: unique(words(list(it.reqAttuneTags).map(x => x?.class).filter(x => typeof x === "string").map(x => x.split("|")[0]))),
		bonus: unique(BONUSES.map(([key, label]) => (/^\+?\d{1,2}$/.test(String(it[key] ?? "")) ? `${label} +${Number(it[key])}` : null))),
		guard: damages(it, [["conditionImmune", "immunity"]]),
		recharge: typeof it.recharge === "string" ? RECHARGE_NAMES.get(it.recharge) || "Special" : null,
		focus: unique([FOCUS_KINDS.get(it.scfType), ...words(it.focus)]),
		poison: words(it.poisonTypes),
		age: typeof it.age === "string" ? cap(it.age.slice(0, 20)) : null,
		trait: itemTraits(it),
	};
}

const SIZES = new Map([["T", "Tiny"], ["S", "Small"], ["M", "Medium"], ["L", "Large"], ["H", "Huge"], ["G", "Gargantuan"], ["V", "Varies"]]);
export const SIZE_ORDER = [...SIZES.values()];
export const SPEED_ORDER = ["Walk (slow)", "Walk", "Walk (fast)", "Burrow", "Climb", "Fly", "Swim"];
export const ABILITY_ORDER = Object.values(ABILITY_NAMES);

const ANY_OF = new Map([["anyartisanstool", "Any artisan's tool"], ["anygamingset", "Any gaming set"], ["anymusicalinstrument", "Any musical instrument"]]);
/** The keys of a list such as [{"insight": true, "choose": {"from": ["history"]}}], with the ones to choose from. */
const proficiencies = entries => unique(list(entries).filter(isObj)
	.flatMap(o => [...Object.keys(o).filter(k => o[k] && k !== "choose"), ...list(o.choose?.from)]
		.map(k => String(k).split("|")[0])
		.map(k => ANY_OF.get(k.toLowerCase()) || (/^any/i.test(k) ? null : nameOf(k)))));

const SPECIES_PROFICIENCIES = ["armorProficiencies", "skillProficiencies", "toolProficiencies", "weaponProficiencies"];

/** How fast a species walks, compared with 30 feet. */
function walkText (walk) {
	if (typeof walk !== "number") return null;
	if (walk < 30) return "Walk (slow)";
	return walk > 30 ? "Walk (fast)" : "Walk";
}

/** Values of a species for the filter groups besides the source. */
export function speciesFilterValues (race) {
	const r = isObj(race) ? race : {};
	const walk = typeof r.speed === "number" ? r.speed : r.speed?.walk;
	let darkvision = null;
	if (r.darkvision > 60) darkvision = "Superior darkvision";
	else if (r.darkvision) darkvision = "Darkvision";
	return {
		size: unique(coded(r.size, SIZES)),
		speed: unique([walkText(walk), ...["burrow", "climb", "fly", "swim"].map(k => (isObj(r.speed) && r.speed[k] ? cap(k) : null))]),
		abilityBonus: abilityBonuses(r),
		trait: unique([
			darkvision, r.blindsight && "Blindsight", filled(r.additionalSpells) && "Spellcasting", filled(r.feats) && "Feat",
			...BENEFITS.filter(([key]) => SPECIES_PROFICIENCIES.includes(key) && filled(r[key])).map(([, name]) => name),
			...words(r.traitTags).map(x => x.replace(/^Npc\b/, "NPC")),
		]),
		language: proficiencies(r.languageProficiencies),
		creature: r.creatureTypes == null ? ["Humanoid"] : words(r.creatureTypes),
		guard: damages({...r, resist: list(r.resist).flatMap(x => (isObj(x) ? list(x.choose?.from) : [x]))}, [["conditionImmune", "immunity"]]),
	};
}

/** Values of a background for the filter groups besides the source. */
export function backgroundFilterValues (background) {
	const b = isObj(background) ? background : {};
	return {
		abilityBonus: abilityBonuses(b),
		skill: proficiencies(b.skillProficiencies),
		tool: proficiencies(b.toolProficiencies),
		feat: unique(list(b.feats).filter(isObj).flatMap(Object.keys).filter(k => k !== "anyFromCategory").map(k => nameOf(k.split("|")[0].split(";")[0]))),
	};
}

const CASTERS = new Map([["full", "Full caster"], ["1/2", "Half caster"], ["artificer", "Half caster"], ["1/3", "Third caster"], ["pact", "Pact magic"]]);
export const CASTER_ORDER = [...new Set(CASTERS.values()), "No spells"];

/** Values of a class for the filter groups besides the source. */
export function classFilterValues (cls) {
	const c = isObj(cls) ? cls : {};
	return {
		primary: abilities(list(c.primaryAbility).filter(isObj).flatMap(Object.keys)),
		die: Number.isInteger(c.hd?.faces) ? `d${c.hd.faces}` : null,
		save: abilities(c.proficiency),
		caster: CASTERS.get(c.casterProgression) || "No spells",
	};
}
