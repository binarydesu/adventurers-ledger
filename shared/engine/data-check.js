// Checks the entries of the rules data before the engine reads them. The 5etools format can change, and homebrew is
// often less exact than the books. A value with a clear meaning is repaired. A value that the engine cannot read is
// taken out, so that it never breaks a character, and the entry keeps a note about it in `_check`.
//
// A note is {code, field, value}. The codes:
//   shape  the field has a form that the app does not know
//   value  the app does not know this value ("skill: riding")
//   skills the entry gives expertise for a tool, but the app has it only for skills
//   ref    the entry names something that the data does not have
//   copy   the entry is a copy, and the app could not build it completely
//   time   the entry gives a resistance only for a time, so the sheet does not have it (from the engine)
// The report also has {code: "field"} for fields that the app does not know, {code: "list"} for empty lists,
// {code: "source"} for homebrew entries with the source of another file, and {code: "clash"} for homebrew that is not used.

import {ABILITIES, DAMAGE_TYPES, SKILLS, entKey, parseUid} from "../util.js";
import {classFeatureId, parseClassFeatureRef, parseSubclassFeatureRef, sourceOf, subclassFeatureId} from "./data-index.js";
import {readFormula} from "./item-formula.js";
import {addedSkills, skillOf} from "./skills.js";

const lc = s => String(s ?? "").toLowerCase();
const isObj = v => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const letters = s => lc(s).replace(/[^a-z]/g, "");
const MAX_NOTES = 12;
const MAX_ROWS = 300;
const MAX_NAMES = 5;

/** The entry kinds that the engine reads for a character. */
export const CHECKED_KINDS = ["class", "subclass", "classFeature", "subclassFeature", "race", "subrace", "background", "feat", "optionalfeature", "spell", "item", "baseitem", "magicvariant"];

/** A name for a comparison. Homebrew uses other apostrophes and spaces than the books. */
export const plainName = s => lc(s).replace(/[\u2018\u2019\u0060\u00b4]/g, "'").replace(/\s+/g, " ").trim();

const SKILL_BY_LETTERS = new Map(Object.keys(SKILLS).map(s => [letters(s), s]));
const ABILITY_BY_NAME = new Map(["strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"].flatMap((name, i) => [[name, ABILITIES[i]], [ABILITIES[i], ABILITIES[i]]]));
const CONDITIONS = new Set(["blinded", "charmed", "deafened", "exhaustion", "frightened", "grappled", "incapacitated", "invisible", "paralyzed", "petrified", "poisoned", "prone", "restrained", "stunned", "unconscious", "disease"]);
const ARMOR = new Map([["light", "light"], ["medium", "medium"], ["heavy", "heavy"], ["shield", "shield"], ["shields", "shield"]]);

/** The one-word grants ("any two skills") that the engine knows, per kind of proficiency. */
const ANY_KEYS = {
	skill: ["any", "anySkill"],
	language: ["any", "anyLanguage", "anyStandard", "anyExotic", "anyRare"],
	tool: ["any", "anyTool", "anyArtisansTool", "anyMusicalInstrument", "anyGamingSet"],
	save: ["any"],
	weapon: [],
	armor: [],
	expertise: ["anyProficientSkill"],
};

/** The known name for a name in the data, or null. Languages, tools and weapons have open lists: each name counts. */
function knownName (kind, name, ctx) {
	const word = String(name).split("|")[0].trim();
	switch (kind) {
		case "skill":
		case "expertise": return SKILL_BY_LETTERS.get(letters(word)) || skillOf(word, ctx?.skills);
		case "save": return ABILITY_BY_NAME.get(lc(word)) || null;
		case "armor": return ARMOR.get(lc(word)) || null;
		default: return word ? name : null;
	}
}

// --- Forms ------------------------------------------------------------------------------------------
// A form is a function (value, note, ctx) that returns the value for the engine, or undefined to leave it out.

const text = (v, note) => {
	if (typeof v === "string") return v;
	if (typeof v === "number") return String(v);
	note("shape");
	return undefined;
};
const map = (v, note) => {
	if (isObj(v)) return v;
	note("shape");
	return undefined;
};
const textOrMap = (v, note) => (isObj(v) ? v : text(v, note));
/** A text, a number or a yes/no. `null` clears a value of the entry that this one copies. */
const plain = (v, note) => {
	if (v === null || typeof v !== "object") return v;
	note("shape");
	return undefined;
};
const number = (v, note) => {
	if (v === null || (typeof v === "number" && Number.isFinite(v))) return v;
	if (typeof v === "string" && /^\s*\d+(\.\d+)?/.test(v)) return parseFloat(v);
	note("shape");
	return undefined;
};
const anything = v => v ?? undefined;

/** A list. One member without its list is a list with one member. */
const list = member => (v, note, ctx) => {
	if (v == null) return undefined;
	const arr = Array.isArray(v) ? v : typeof v === "object" || typeof v === "string" ? [v] : null;
	if (!arr) {
		note("shape");
		return undefined;
	}
	const out = arr.map(x => (x == null ? undefined : member(x, note, ctx))).filter(x => x !== undefined);
	return arr === v && out.length === v.length && out.every((x, i) => x === v[i]) ? v : out;
};

/** An object with a form for some of its fields. The other fields stay as they are. */
const fields = forms => (v, note, ctx) => {
	if (!isObj(v)) {
		note("shape");
		return undefined;
	}
	return withForms(v, forms, note, ctx);
};

/** A copy of `obj` in which each form was applied to its field. Returns `obj` itself when nothing changes. */
function withForms (obj, forms, note, ctx) {
	let changed = false;
	const out = [];
	for (const [k, v] of Object.entries(obj)) {
		const form = forms.get(k);
		const next = form ? form(v, note, ctx) : v;
		if (next !== v) changed = true;
		if (next !== undefined) out.push([k, next]);
	}
	return changed ? Object.fromEntries(out) : obj;
}

const forms = table => new Map(Object.entries(table));

const count = v => (Number(v) >= 1 && Number(v) <= 30 ? Math.floor(Number(v)) : 1);

/** One entry of a proficiency list, such as {arcana: true, choose: {from: ["history"], count: 1}}. */
const grant = kind => (obj, note, ctx) => {
	if (!isObj(obj)) {
		// "arcana" instead of {arcana: true}
		const name = typeof obj === "string" ? knownName(kind, obj, ctx) : null;
		if (name) return Object.fromEntries([[name, true]]);
		note(typeof obj === "string" ? "value" : "shape", obj);
		return undefined;
	}
	const out = [];
	for (const [k, v] of Object.entries(obj)) {
		if (v == null || v === false) continue;
		if (k === "choose" || (k === "all" && kind === "weapon")) {
			const chosen = grantChoice(kind, v, note, ctx);
			if (chosen) out.push([k, chosen]);
		} else if (ANY_KEYS[kind].includes(k)) out.push([k, count(v)]);
		else if (kind === "expertise" && !knownName(kind, k, ctx)) note("skills", k === "anyProficientTool" ? "" : k.split("|")[0]);
		else if (k === "other" && kind === "language") out.push([k, v]);
		else if (/^any([A-Z]|$)/.test(k)) note("value", k);
		else if (v !== true && typeof v !== "number") note("shape", k);
		else {
			const name = knownName(kind, k, ctx);
			if (name) out.push([name, true]);
			else note("value", k.split("|")[0]);
		}
	}
	// An entry that lost all of its content gives nothing. An entry that was empty before is a real option.
	return out.length || !Object.keys(obj).length ? Object.fromEntries(out) : undefined;
};

function grantChoice (kind, v, note, ctx) {
	if (isObj(v) && kind === "weapon" && typeof v.fromFilter === "string") return {...v, count: count(v.count)};
	const from = isObj(v) ? v.from : v;
	if (!Array.isArray(from)) {
		note("shape", "choose");
		return null;
	}
	const names = [];
	for (const x of from) {
		if (typeof x !== "string") continue;
		const name = kind === "skill" && lc(x) === "anyskill" ? x : knownName(kind, x, ctx);
		if (name) names.push(name);
		else note("value", x.split("|")[0]);
	}
	return names.length ? {...(isObj(v) ? v : {}), from: names, count: count(v.count)} : null;
}

/** One entry of `ability`: {str: 2} or {choose: {from, amount, count}} or {choose: {weighted: {from, weights}}}. */
const abilityEntry = (obj, note) => {
	if (!isObj(obj)) {
		note("shape");
		return undefined;
	}
	/** A number from 1 to 30. Any other one would give a choice that nobody can make, or stop the page. */
	const small = (v, field) => {
		if (v[field] == null) return {};
		const n = count(v[field]);
		if (n !== Number(v[field])) note("value", v[field]);
		return {[field]: n};
	};
	const abilities = v => (Array.isArray(v) ? v.map(a => ABILITY_BY_NAME.get(lc(a))).filter(Boolean) : []);
	const out = [];
	for (const [k, v] of Object.entries(obj)) {
		if (v == null) continue;
		if (["max", "hidden"].includes(k)) out.push([k, v]);
		else if (k === "choose") {
			const weighted = isObj(v) && isObj(v.weighted) ? v.weighted : null;
			const from = abilities(weighted ? weighted.from : isObj(v) ? v.from : null);
			const weights = weighted && Array.isArray(weighted.weights) ? weighted.weights.filter(Number.isFinite).slice(0, 30) : [];
			if (!from.length || (weighted && !weights.length)) note("shape", "choose");
			else out.push([k, weighted ? {...v, weighted: {...weighted, from, weights}} : {...v, from, ...small(v, "count"), ...small(v, "amount")}]);
		} else {
			const name = ABILITY_BY_NAME.get(lc(k));
			if (!name) note("value", k);
			else if (!Number.isFinite(Number(v))) note("shape", k);
			else out.push([name, Number(v)]);
		}
	}
	return out.length ? Object.fromEntries(out) : undefined;
};

/** Resistances and immunities: a name, or {choose: {from: [names]}}. */
const defense = known => (v, note) => {
	if (typeof v === "string") {
		if (known.has(lc(v).trim())) return lc(v).trim();
		note("value", v);
		return undefined;
	}
	const from = isObj(v) && isObj(v.choose) && Array.isArray(v.choose.from) ? v.choose.from.filter(x => typeof x === "string" && known.has(lc(x))) : [];
	if (from.length) return {...v, choose: {...v.choose, from, count: count(v.choose.count)}};
	note("shape");
	return undefined;
};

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

/** A level table: a list with one number per level, or {level: value}. */
const progression = (v, note) => {
	if (Array.isArray(v) || isObj(v)) return v;
	note("shape");
	return undefined;
};

const optionList = list(fields(forms({featureType: list(text), category: list(text), progression})));

// --- Spells that an entry gives ------------------------------------------------------------------------

function spellMember (sp, note, ctx) {
	if (typeof sp === "string") {
		const {name} = parseUid(sp);
		if (ctx && !ctx.spells.has(plainName(name))) note("ref", name);
		return sp;
	}
	if (isObj(sp)) {
		if (typeof sp.choose === "string" || typeof sp.all === "string") return sp;
		if (isObj(sp.choose) && Array.isArray(sp.choose.from)) return sp;
		if (isObj(sp.choose) && typeof sp.choose.fromFilter === "string") return {...sp, count: sp.count ?? sp.choose.count, choose: sp.choose.fromFilter};
	}
	note("shape");
	return undefined;
}

/** The lists below one level: [spells], or {"_": [spells], daily: {"1": [spells]}}. `depth` ends the walk. */
/** What the number of uses in the data is for. Its keys are numbers, the proficiency bonus or an ability. */
const USE_PERIODS = new Set(["daily", "rest", "resource"]);

function spellLists (v, note, ctx, depth = 0, period = null) {
	if (Array.isArray(v) || typeof v === "string") return list(spellMember)(v, note, ctx);
	if (isObj(v) && depth < 3) {
		if (isObj(v) && USE_PERIODS.has(period)) for (const k of Object.keys(v)) if (!/^(\d+|pb|str|dex|con|int|wis|cha)e?$/i.test(k)) note("value", k);
		const out = Object.entries(v).map(([k, x]) => [k, x == null ? undefined : spellLists(x, note, ctx, depth + 1, k)]).filter(([, x]) => x !== undefined);
		return Object.fromEntries(out);
	}
	note("shape");
	return undefined;
}

const spellsByLevel = (v, note, ctx) => {
	// A list without levels counts from the start.
	const byLevel = Array.isArray(v) ? {_: v} : v;
	if (!isObj(byLevel)) {
		note("shape");
		return undefined;
	}
	const out = [];
	for (const [k, x] of Object.entries(byLevel)) {
		if (x == null) continue;
		if (k !== "_" && !/^s?\d{1,2}$/.test(k)) {
			note("value", k);
			continue;
		}
		const lists = spellLists(x, note, ctx);
		if (lists !== undefined) out.push([k, lists]);
	}
	return Object.fromEntries(out);
};

const spellAbility = (v, note) => {
	if (typeof v === "string") return ABILITY_BY_NAME.get(lc(v)) || lc(v);
	const from = isObj(v) && Array.isArray(v.choose) ? v.choose.map(a => ABILITY_BY_NAME.get(lc(a))).filter(Boolean) : [];
	if (from.length) return {choose: from};
	note("shape", "ability");
	return undefined;
};

const spellBlock = fields(forms({known: spellsByLevel, prepared: spellsByLevel, expanded: spellsByLevel, innate: spellsByLevel, ability: spellAbility, name: plain}));

// --- Names of other entries ----------------------------------------------------------------------------

/** One entry of `feats`: {"alert|xphb": true, any: 1, anyFromCategory: {category: ["O"]}}. */
const featGrant = (v, note, ctx) => {
	const obj = typeof v === "string" ? Object.fromEntries([[v, true]]) : v;
	if (!isObj(obj)) {
		note("shape");
		return undefined;
	}
	const out = [];
	for (const [k, x] of Object.entries(obj)) {
		if (x == null || x === false) continue;
		if (k === "any") out.push([k, count(x)]);
		else if (k === "anyFromCategory") {
			const category = list(text)(isObj(x) ? x.category : x, () => {}) || [];
			if (category.length) out.push([k, {category, count: count(x.count)}]);
			else note("shape", k);
		} else if (/^any[A-Z]/.test(k)) note("value", k);
		else if (x !== true) note("shape", k);
		else {
			const key = ctx ? ctx.find("feat", k) : k;
			if (key) out.push([key, true]);
			else note("ref", parseUid(k).name);
		}
	}
	return Object.fromEntries(out);
};

const classFeatureRef = (v, note, ctx) => {
	const uid = typeof v === "string" ? v : isObj(v) && typeof v.classFeature === "string" ? v.classFeature : null;
	if (!uid) {
		note("shape");
		return undefined;
	}
	const found = ctx ? ctx.findFeature("classFeature", uid) : uid;
	if (!found) {
		note("ref", uid.split("|")[0]);
		return undefined;
	}
	return typeof v === "string" ? found : {...v, classFeature: found};
};
const subclassFeatureRef = (v, note, ctx) => {
	const uid = typeof v === "string" ? v : isObj(v) && typeof v.subclassFeature === "string" ? v.subclassFeature : null;
	if (!uid) {
		note("shape");
		return undefined;
	}
	const found = ctx ? ctx.findFeature("subclassFeature", uid) : uid;
	if (!found) note("ref", uid.split("|")[0]);
	return found || undefined;
};

/** One thing of the starting equipment: an item name, or {item, quantity}, {value}, {equipmentType}, {equipmentTypes}, {special}. */
const EQUIPMENT_KEYS = ["equipmentType", "equipmentTypes", "value", "special"];
const equipmentGrant = (v, note, ctx) => {
	const ref = typeof v === "string" ? v : isObj(v) ? v.item : null;
	if (ref == null) {
		// A form that the app does not know would vanish without a word, so it is a finding.
		if (isObj(v) && !EQUIPMENT_KEYS.some(k => v[k] != null)) note("shape");
		return isObj(v) ? v : undefined;
	}
	if (typeof ref !== "string") {
		note("shape");
		return undefined;
	}
	const key = ctx ? ctx.find("item", ref) : ref;
	if (!key) {
		note("ref", parseUid(ref).name);
		return v;
	}
	return typeof v === "string" ? key : {...v, item: key};
};
const equipmentLine = (v, note, ctx) => {
	if (!isObj(v)) {
		note("shape");
		return undefined;
	}
	return Object.fromEntries(Object.entries(v).filter(([, x]) => x != null).map(([k, x]) => [k, list(equipmentGrant)(x, note, ctx)]).filter(([, x]) => x !== undefined));
};

/** A prerequisite of any kind that the engine does not know passes. The known ones need their lists. */
const prerequisite = fields(forms({ability: list(map), race: list(map), proficiency: list(map), feat: list(textOrMap), optionalfeature: list(textOrMap), feature: list(textOrMap), level: (v, note) => (isObj(v) ? v : number(v, note))}));

const table = fields(forms({colLabels: list(anything), rows: list(list(v => v ?? undefined)), rowsSpellProgression: list(list(v => v ?? undefined))}));

const proficiencyTexts = list(textOrMap);
const classProficiencies = {
	armor: proficiencyTexts, weapons: proficiencyTexts, tools: proficiencyTexts,
	skills: list(grant("skill")), armorProficiencies: list(grant("armor")), weaponProficiencies: list(grant("weapon")), toolProficiencies: list(grant("tool")),
};

// --- The fields of each kind ----------------------------------------------------------------------------

/** What an entry gives to a character. The same fields stand on species, backgrounds, feats, options and features. */
const GRANTS = {
	ability: list(abilityEntry),
	skillProficiencies: list(grant("skill")),
	languageProficiencies: list(grant("language")),
	toolProficiencies: list(grant("tool")),
	weaponProficiencies: list(grant("weapon")),
	armorProficiencies: list(grant("armor")),
	savingThrowProficiencies: list(grant("save")),
	expertise: list(grant("expertise")),
	skillToolLanguageProficiencies: list(fields(forms({choose: list(fields(forms({from: list(text)})))}))),
	resist: list(defense(new Set(DAMAGE_TYPES))),
	immune: list(defense(new Set(DAMAGE_TYPES))),
	vulnerable: list(textOrMap),
	conditionImmune: list(defense(CONDITIONS)),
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
	const faces = typeof hd.faces === "string" && /^\s*d?\d+\s*$/i.test(hd.faces) ? Number(hd.faces.replace(/d/i, "")) : hd.faces;
	if (DICE.includes(faces)) return faces === hd.faces ? hd : {...hd, faces};
	note(...(hd.faces == null ? ["shape"] : ["value", hd.faces]));
	return undefined;
};

const CLASS = {
	hd: hitDie,
	proficiency: list((v, note) => {
		const name = ABILITY_BY_NAME.get(lc(v));
		if (!name) note("value", String(v));
		return name;
	}),
	spellcastingAbility: castingAbility, casterProgression: plain, preparedSpells: plain,
	cantripProgression: progression, preparedSpellsProgression: progression, spellsKnownProgression: progression, spellsKnownProgressionFixed: progression,
	spellsKnownProgressionFixedByLevel: map, itemMasteriesProgression: progression,
	additionalSpells: GRANTS.additionalSpells, optionalfeatureProgression: optionList, featProgression: optionList,
};
const ITEM = {
	property: list(textOrMap), mastery: list(textOrMap), type: plain, typeAlt: plain, rarity: plain, ac: number, weight: number, value: number, range: plain,
	dmg1: plain, dmg2: plain, dmgType: plain, charges: plain, recharge: plain, rechargeAmount: plain, reqAttune: plain, baseItem: plain, strength: plain, spellScrollLevel: number,
	resist: GRANTS.resist, immune: GRANTS.immune, conditionImmune: GRANTS.conditionImmune, vulnerable: list(textOrMap), ability: map, modifySpeed: map,
	attachedSpells: (v, note) => (Array.isArray(v) ? list(text)(v, note) : map(v, note)), packContents: list(textOrMap), containerCapacity: map, light: list(map),
	miscTags: list(text), additionalEntries: list(anything), bonusAc: plain, bonusWeapon: plain, bonusWeaponAttack: plain, bonusWeaponDamage: plain, bonusSavingThrow: plain,
	bonusSpellAttack: plain, bonusSpellSaveDc: plain, bonusAbilityCheck: plain, weaponCategory: plain, ammoType: plain, age: plain,
};

const FORMS = Object.fromEntries(Object.entries({
	race: {...GRANTS, size: list(text), speed, startingEquipment: list(equipmentLine), creatureTypes: list(textOrMap), lineage: plain},
	background: {...GRANTS, startingEquipment: list(equipmentLine)},
	feat: {...GRANTS, category: plain, repeatable: plain},
	optionalfeature: {...GRANTS, featureType: list(text), consumes: map},
	class: {
		...CLASS, classFeatures: list(classFeatureRef), classTableGroups: list(table), multiclassing: fields(forms({proficienciesGained: fields(forms(classProficiencies)), requirements: map})),
		startingProficiencies: fields(forms(classProficiencies)), startingEquipment: fields(forms({defaultData: list(equipmentLine), default: list(text)})),
		reskinOf: list(text), includeSubclassesFrom: list(text), primaryAbility: list(map), subclassTitle: plain,
	},
	subclass: {...CLASS, subclassFeatures: list(subclassFeatureRef), subclassTableGroups: list(table), className: plain, classSource: plain, shortName: plain},
	classFeature: {...GRANTS, level: number, consumes: map},
	subclassFeature: {...GRANTS, level: number, consumes: map},
	spell: {
		level: number, school: plain, time: list(map), duration: list(map), range: map, components: map, meta: map, savingThrow: list(text), damageInflict: list(text), spellAttack: list(text),
		miscTags: list(text), entriesHigherLevel: list(anything), _classes: list(text), _classVariants: list(text), _subclasses: list(text), scalingLevelDice: list(map), conditionInflict: list(text), areaTags: list(text),
	},
	item: ITEM,
	baseitem: ITEM,
}).map(([kind, table]) => [kind, forms({...COMMON, ...table})]));
FORMS.subrace = FORMS.race;

/** Fields that the app reads, or that carry nothing for a character. Every other field is new, or a typing error. */
const KNOWN_FIELDS = new Set([
	...Object.values(FORMS).flatMap(f => [...f.keys()]),
	..."name source page srd srd52 basicRules basicRules2024 otherSources referenceSources additionalSources hasFluff hasFluffImages fluff group".split(" "),
	..."creatureTypeTags sizeEntry speedEntry fromFeature repeatableHidden isClassFeatureVariant classSpells subclassSpells subSubclassSpells isHero isSidekick itemMasteries preparedSpellsChange spellsKnownProgressionFixedAllowLowerLevel header subclassShortName subclassSource".split(" "),
	..."abilityCheck affectsCreatureType classes conditionImmune damageImmune damageResist damageVulnerable feats races backgrounds optionalfeatures subschools subclasses".split(" "),
	..."atomicPackContents barDimensions bonusProficiencyBonus bonusSavingThrowConcentration bonusSpellDamage capCargo capPassenger carryingCapacity classFeatures crew crewMax crewMin critThreshold curse customProperties detail1 detail2 dexterityMax firearm focus grantsLanguage grantsProficiency hasRefs poison poisonTypes reach reqAttuneAlt reqAttuneTags scfType seeAlsoDeck seeAlsoVehicle sentient shippingCost staff stealth tattoo tier travelCost valueRarity vehAc vehDmgThresh vehHp vehSpeed weightNote wondrous".split(" "),
	..."armor arrow axe bolt bow bulletFirearm bulletSling cellEnergy club crossbow currencyConversion dagger hammer lance mace needleBlowgun net polearm rapier reload spear sword weapon".split(" "),
]);
/** A formula that the app can read, with any values in the item. */
const formula = (v, note) => {
	if (v == null || readFormula(v, {weight: 1, value: 1}) !== null) return v;
	note("value", v);
	return undefined;
};
const CHANGES = {nameRemove: plain, propertyAdd: list(textOrMap), propertyRemove: list(textOrMap), weightMult: number, valueMult: number, weightExpression: formula, valueExpression: formula};
/** A magic variant gives the fields of `inherits` to an item, so they have the same rules. */
FORMS.magicvariant = forms({...COMMON, type: plain, requires: list(map), excludes: map, inherits: forms({...COMMON, ...ITEM, ...CHANGES, namePrefix: plain, nameSuffix: plain, source: plain})});
const VARIANT_FIELDS = new Set("ammo barding excludes inherits lootTables namePrefix nameRemove nameSuffix propertyAdd propertyRemove requires valueExpression valueMult weightExpression weightMult".split(" "));
const isKnownField = (k, kind) => KNOWN_FIELDS.has(k) || k.startsWith("_") || k.startsWith("foundry") || (kind === "magicvariant" && VARIANT_FIELDS.has(k));

// --- The check ------------------------------------------------------------------------------------------

/**
 * Check one entry. Returns the entry for the engine: the same object when it is fine, else a repaired copy.
 * `ctx` finds the entries that it names (see `referenceIndex`). Without it, no name is checked.
 */
export function checkEntry (kind, ent, ctx = null) {
	const notes = new Map();
	let field = "";
	const note = (code, value) => {
		const row = {code, field, ...(value == null ? {} : {value: String(typeof value === "object" ? JSON.stringify(value) : value).slice(0, 80)})};
		if (notes.size < MAX_NOTES) notes.set(`${code}|${field}|${row.value || ""}`, row);
	};
	if (ent._copyIssue) {
		field = "_copy";
		note("copy", ent._copyIssue);
	}
	/** Apply a table of forms. A table in it is for the fields of the object there, and a note names the inner field. */
	const apply = (obj, table) => {
		let changed = false;
		const out = [];
		for (const [k, v] of Object.entries(obj)) {
			const form = table.get(k);
			field = k;
			let next = v;
			// Only the check writes notes. Homebrew cannot bring its own.
			if (k === "_check") next = undefined;
			else if (form instanceof Map) next = isObj(v) ? apply(v, form) : map(v, note);
			else if (form) next = form(v, note, ctx?.for(ent));
			if (next !== v) changed = true;
			if (next !== undefined) out.push([k, next]);
		}
		return changed ? Object.fromEntries(out) : obj;
	};
	const out = apply(ent, FORMS[kind]);
	// A sidekick has the hit dice of its monster.
	if (kind === "class" && ent.hd === undefined && !ent.isSidekick) {
		field = "hd";
		note("shape");
	}
	return notes.size ? {...out, _check: [...notes.values()]} : out;
}

/** Finds the entry that a name in the data means. `lists` has the entries by kind, before any content is blocked. */
export function referenceIndex (lists) {
	const byName = (...kinds) => {
		const exact = new Set();
		const named = new Map();
		for (const e of kinds.flatMap(k => lists[k] || [])) {
			if (typeof e?.name !== "string" || typeof e.source !== "string") continue;
			exact.add(entKey(e.name, e.source));
			const n = plainName(e.name);
			if (!named.has(n)) named.set(n, []);
			named.get(n).push(e);
		}
		return {exact, named};
	};
	const index = {feat: byName("feat"), item: byName("item", "baseitem", "itemGroup")};
	const features = {classFeature: new Map(), subclassFeature: new Map()};
	const looseId = {
		classFeature: f => [plainName(f.name), lc(f.className), f.level].join("|"),
		subclassFeature: f => [plainName(f.name), lc(f.className), lc(f.subclassShortName), f.level].join("|"),
	};
	const exactId = {classFeature: classFeatureId, subclassFeature: subclassFeatureId};
	const parse = {classFeature: parseClassFeatureRef, subclassFeature: parseSubclassFeatureRef};
	const exactFeatures = {classFeature: new Set(), subclassFeature: new Set()};
	for (const kind of ["classFeature", "subclassFeature"]) {
		for (const f of lists[kind] || []) {
			exactFeatures[kind].add(exactId[kind](f));
			const id = looseId[kind](f);
			if (!features[kind].has(id)) features[kind].set(id, []);
			features[kind].get(id).push(f);
		}
	}
	const skills = addedSkills(lists.skill);
	const spells = new Set((lists.spell || []).map(s => plainName(s.name)));
	const uidOf = {
		classFeature: f => [f.name, f.className, f.classSource, f.level, f.source].join("|"),
		subclassFeature: f => [f.name, f.className, f.classSource, f.subclassShortName, f.subclassSource, f.level, f.source].join("|"),
	};
	// The entry of the same book comes first, then the core book of the rules year of the entry that names it.
	const best = (found, ent) => {
		const order = [lc(ent.source), ...(ent.edition === "classic" ? ["phb", "dmg", "xphb", "xdmg"] : ["xphb", "xdmg", "phb", "dmg"])];
		const rank = e => (order.includes(lc(e.source)) ? order.indexOf(lc(e.source)) : order.length);
		return [...found].sort((a, b) => rank(a) - rank(b))[0];
	};
	return {
		for: ent => ({
			spells, skills,
			/** The reference itself when it is exact, else the reference to the entry with the same name, or null. */
			find (kind, uid) {
				const {name, key} = parseUid(uid, "PHB");
				if (index[kind].exact.has(key)) return uid;
				const found = index[kind].named.get(plainName(name));
				if (!found) return null;
				const e = best(found, ent);
				return `${e.name}|${e.source}`;
			},
			findFeature (kind, uid) {
				const ref = parse[kind](uid);
				if (exactFeatures[kind].has(exactId[kind](ref))) return uid;
				const found = features[kind].get(looseId[kind](ref));
				return found ? uidOf[kind](best(found, ent)) : null;
			},
		}),
	};
}

/**
 * Check all lists of the data. Returns {lists, report}. `lists` has the checked entries. The report counts equal
 * notes once: {official: {total, rows}, brews: {[brewId]: {total, rows}}} with rows {code, kind, field, value, n, names}.
 */
export function checkData (lists) {
	const ctx = referenceIndex(lists);
	const groups = new Map();
	const add = (ent, kind, row) => {
		const id = ent?._brew || "";
		if (!groups.has(id)) groups.set(id, new Map());
		const rows = groups.get(id);
		const key = [row.code, kind, row.field, lc(row.value)].join("|");
		const known = rows.get(key);
		const name = typeof ent?.name === "string" ? ent.name.slice(0, 120) : "";
		if (!known) rows.set(key, {...row, kind, n: 1, names: name ? [name] : []});
		else {
			known.n++;
			if (name && known.names.length < MAX_NAMES && !known.names.includes(name)) known.names.push(name);
		}
	};
	const out = {};
	for (const kind of CHECKED_KINDS) {
		out[kind] = [];
		for (const ent of lists[kind] || []) {
			// Without a name and a source nothing can refer to the entry.
			if (!isObj(ent) || typeof ent.name !== "string" || !ent.name || typeof sourceOf(kind, ent) !== "string" || !sourceOf(kind, ent)) {
				add(ent, kind, {code: "shape", field: "name"});
				continue;
			}
			const checked = checkEntry(kind, ent, ctx);
			for (const row of checked._check || []) add(ent, kind, row);
			const names = new Set([...Object.keys(ent), ...(kind === "magicvariant" && isObj(ent.inherits) ? Object.keys(ent.inherits) : [])]);
			for (const k of names) if (!isKnownField(k, kind)) add(ent, kind, {code: "field", field: k.slice(0, 80)});
			out[kind].push(checked);
		}
	}
	const report = {official: {total: 0, rows: []}, brews: {}};
	const ids = [...groups.keys()];
	report.brews = Object.fromEntries(ids.filter(Boolean).map(id => [id, summary(groups.get(id))]));
	if (groups.has("")) report.official = summary(groups.get(""));
	return {lists: out, report};
}

const CODE_ORDER = ["list", "copy", "shape", "field", "ref", "value", "skills"];
function summary (rows) {
	const all = [...rows.values()].sort((a, b) => CODE_ORDER.indexOf(a.code) - CODE_ORDER.indexOf(b.code) || b.n - a.n);
	return {total: all.length, rows: all.slice(0, MAX_ROWS)};
}
