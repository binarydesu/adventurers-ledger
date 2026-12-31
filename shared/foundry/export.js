// Foundry VTT export: builds an actor document for the "dnd5e" game system from a character document.
// Pure functions. No server or client code. Game text comes only from the data index at run time.
// The mapping and its limits are in docs/FOUNDRY.md. The importer is in import.js.

import {SKILLS} from "../util.js";
import {abilitiesOf} from "../engine/more-abilities.js";
import {DEFENSE_KINDS} from "../engine/own-defenses.js";
import {spentUses} from "../engine/counters.js";
import {spentPoints} from "../engine/spell-points.js";
import {FOUNDRY_FLAG, FOUNDRY_FORMAT, FOUNDRY_TARGET, LANGUAGE_KEYS, SKILL_KEYS} from "./format.js";
import {addAttacks} from "./attack-items.js";
import {addInventory} from "./inventory-items.js";
import {ItemDocuments, slug} from "./item-documents.js";
import {addBackground, addClasses, addFeatures, addSpecies} from "./origin-items.js";
import {PICTURES, featurePicture} from "./pictures.js";
import {addSpells} from "./spell-items.js";
import {textToHtml} from "./text.js";
import {placeCounters, usesField} from "./uses.js";
import {exhaustionLoss} from "../engine/rule-differences.js";

// The keys of these tables come from the data. `__proto__: null` keeps "constructor" and the like out.
const ARMOR_PROF = Object.freeze({__proto__: null, light: "lgt", medium: "med", heavy: "hvy", shield: "shl"});
const WEAPON_PROF = Object.freeze({__proto__: null, simple: "sim", martial: "mar"});
const SIZES = Object.freeze({__proto__: null, T: "tiny", S: "sm", M: "med", L: "lg", H: "huge", G: "grg"});
/** The squares that a token of a size takes, as the dnd5e system has them. */
const TOKEN_SQUARES = Object.freeze({tiny: 0.5, sm: 1, med: 1, lg: 2, huge: 3, grg: 4});
const DAMAGE_TRAITS = new Set([
	"acid", "bludgeoning", "cold", "fire", "force", "lightning", "necrotic", "piercing", "poison", "psychic", "radiant", "slashing", "thunder",
]);
const CONDITION_TRAITS = new Set([
	"blinded", "charmed", "deafened", "diseased", "exhaustion", "frightened", "grappled", "incapacitated", "invisible", "paralyzed",
	"petrified", "poisoned", "prone", "restrained", "stunned", "unconscious",
]);
const SENSE_KEYS = new Set(["darkvision", "blindsight", "tremorsense", "truesight"]);

/** A count in the play state, which can be missing. */
const count = v => Math.max(0, Number(v) || 0);

/**
 * The token of an actor. It names its size: the file has no core version, so Foundry migrates it like old data, and
 * one migration computes the depth from the width and the height. Without them, Foundry 14 refuses the actor.
 */
function prototypeToken (name, size) {
	const squares = TOKEN_SQUARES[size];
	return {name, actorLink: true, disposition: 1, width: squares, height: squares, depth: squares};
}

// --- Items ---------------------------------------------------------------------------------------------------

/** Foundry has no spell points, so the pool of the variant is a feature with uses. The slots stay as they were. */
function addSpellPoints (documents, {points, slots}, state) {
	if (!points) return;
	const {used, high} = spentPoints(state, slots);
	documents.add({
		type: "feat",
		name: "Spell Points",
		img: featurePicture({name: "Spell Points"}, "class"),
		system: {
			identifier: "spell-points",
			description: {value: "", chat: ""},
			type: {value: "class", subtype: ""},
			uses: usesField({max: points.max, recharge: "long"}, used),
		},
		flags: {kind: "class", spellPoints: high},
	});
}

/** All items of the actor. Returns the ones that the details name: {species, background, classes}. */
function addItems (documents, char, result, idx, walk) {
	const {sheet, features} = result;
	const from = {char, sheet, idx, features};
	const species = addSpecies(documents, from, walk);
	const background = addBackground(documents, from);
	const classes = addClasses(documents, from);
	const {addNamedOnes} = addFeatures(documents, from);
	addSpells(documents, result, idx);
	addNamedOnes();
	// The uses of features and free spells.
	for (const [counter, item] of placeCounters(sheet.resources, documents.items)) {
		item.system.uses = usesField(counter, spentUses(char.state, counter));
	}
	addSpellPoints(documents, sheet.spellcasting, char.state);
	addInventory(documents, from);
	addAttacks(documents, from);
	return {species, background, classes};
}

// --- Values of the sheet ---------------------------------------------------------------------------------------

/** What Foundry 6 takes off each roll by itself, for the exhaustion of the 2024 rules. */
const exhaustionPenalty = (sheet, ruleset) => exhaustionLoss(ruleset, sheet.exhaustion).d20;

/** What the total of the sheet has more than Foundry computes, such as half the proficiency bonus or an aura. */
function bonusBeyond (sheet, penalty, {total, ability, proficiency}) {
	return Number.isFinite(total) ? total + penalty - (sheet.mod[ability] || 0) - proficiency * sheet.pb : 0;
}

/** Foundry calls Honor and Sanity "hon" and "san" too. A world without its own setting for them leaves them out. */
function abilityFields (sheet, penalty) {
	return Object.fromEntries(abilitiesOf(sheet).map(ability => {
		const save = sheet.saves[ability];
		const proficient = save?.prof ? 1 : 0;
		const more = bonusBeyond(sheet, penalty, {total: save?.total, ability, proficiency: proficient});
		return [ability, {value: sheet.scores[ability], proficient, ...(more ? {bonuses: {save: String(more)}} : {})}];
	}));
}

/** Foundry has no place for the skills of homebrew. It takes Dexterity for a skill without an ability. */
function skillFields (sheet, penalty) {
	return Object.fromEntries(Object.entries(SKILLS).map(([name, usual]) => {
		const skill = sheet.skills[name];
		const value = Math.min(2, count(skill?.prof));
		const more = bonusBeyond(sheet, penalty, {total: skill?.total, ability: skill?.ability, proficiency: value});
		return [SKILL_KEYS[name], {value, ability: skill?.ability || usual, ...(more ? {bonuses: {check: String(more)}} : {})}];
	}));
}

/** `walk` is the walking speed, or null. */
function movementFields (speeds, walk) {
	const movement = {units: "ft", ...(walk === null ? {} : {walk})};
	for (const kind of ["burrow", "climb", "fly", "swim"]) if (Number(speeds[kind]) > 0) movement[kind] = Number(speeds[kind]);
	return movement;
}

function senseFields (senses) {
	const known = Object.entries(senses).filter(([kind, feet]) => SENSE_KEYS.has(kind) && Number(feet) > 0);
	return {units: "ft", special: "", ...Object.fromEntries(known.map(([kind, feet]) => [kind, Number(feet)]))};
}

/** "value" is what is left. "override" fixes the maximum, so that it needs no class advancement. */
function slotFields ({slots, pact}, state) {
	const fields = {};
	slots.slice(0, 9).forEach((max, i) => {
		const used = Math.min(max, count(state.slotsUsed?.[i]));
		fields[`spell${i + 1}`] = {value: max - used, override: max > 0 ? max : null};
	});
	fields.pact = pact?.count ? {value: Math.max(0, pact.count - (Number(state.pactUsed) || 0)), override: pact.count} : {value: 0, override: null};
	return fields;
}

/**
 * The defenses of the sheet without the ones that only a condition gives, such as Petrified. They end with the condition, and
 * the actor would keep them.
 */
function lastingDefenses (sheet, {char, idx}) {
	const conditions = new Set((char.state?.conditions || []).map(key => idx.conditions?.get(key)?.name));
	const isLasting = (kind, value) => {
		const names = sheet.defenseSources[kind][value];
		return !names.length || names.some(name => !conditions.has(name));
	};
	return Object.fromEntries(DEFENSE_KINDS.map(kind => [kind, sheet[kind].filter(value => isLasting(kind, value))]));
}

function traitFields (sheet, size, defenses) {
	const {languages, weapons, weaponNames, armor} = sheet.proficiencies;
	const isLanguage = l => Object.hasOwn(LANGUAGE_KEYS, l);
	const customWeapons = new Set([...weapons.filter(w => !(w in WEAPON_PROF)), ...weaponNames]);
	const trait = (list, allowed) => ({
		value: [...new Set(list.filter(v => allowed.has(v)))],
		custom: list.filter(v => !allowed.has(v)).join(";").slice(0, 200),
	});
	// The data calls it "disease", Foundry calls it "diseased".
	const conditions = defenses.conditionImmune.map(v => (v === "disease" ? "diseased" : v));
	return {
		size,
		languages: {
			value: languages.filter(isLanguage).map(l => LANGUAGE_KEYS[l]),
			custom: languages.filter(l => !isLanguage(l)).join(";").slice(0, 200),
		},
		weaponProf: {
			value: weapons.filter(w => w in WEAPON_PROF).map(w => WEAPON_PROF[w]),
			custom: [...customWeapons].join(";").slice(0, 400),
			mastery: {value: sheet.masteries.map(slug), bonus: []},
		},
		armorProf: {value: armor.map(a => ARMOR_PROF[a]).filter(Boolean), custom: ""},
		dr: trait(defenses.resist, DAMAGE_TRAITS),
		di: trait(defenses.immune, DAMAGE_TRAITS),
		dv: trait(defenses.vulnerable, DAMAGE_TRAITS),
		ci: trait(conditions, CONDITION_TRAITS),
	};
}

function attributeFields (sheet, state, {penalty, walk}) {
	const firstCaster = sheet.spellcasting.classes.find(b => b.ability);
	const hitPoints = Math.min(state.hp?.current ?? sheet.hp.max, sheet.hp.max);
	// Foundry adds the Dexterity modifier. The bonus has all the rest.
	const initiative = sheet.initiative - sheet.mod.dex + penalty;
	return {
		ac: {calc: "flat", flat: sheet.ac.value},
		hp: {value: Math.max(0, hitPoints), max: sheet.hp.whole, temp: count(state.hp?.temp), tempmax: 0},
		death: {success: Number(state.deathSaves?.success) || 0, failure: Number(state.deathSaves?.fail) || 0},
		inspiration: Boolean(state.inspiration),
		exhaustion: count(state.exhaustion),
		...(initiative ? {init: {bonus: String(initiative)}} : {}),
		movement: movementFields(sheet.speedWhole, walk),
		senses: senseFields(sheet.senses),
		spellcasting: firstCaster?.ability || "",
		attunement: {max: sheet.attunement.max},
	};
}

/** Field of the actor -> field of the character. */
const DETAILS = Object.entries({
	alignment: "alignment", ideal: "ideals", bond: "bonds", flaw: "flaws", trait: "personality", appearance: "appearance",
	age: "age", height: "height", weight: "weight", eyes: "eyes", skin: "skin", hair: "hair", faith: "faith",
});

function detailFields (details, {species, background, classes}, xp) {
	return {
		biography: {value: textToHtml(details.backstory || ""), public: ""},
		...Object.fromEntries(DETAILS.map(([field, own]) => [field, details[own] || ""])),
		race: species?._id ?? null,
		background: background?._id ?? null,
		originalClass: classes[0]?._id ?? "",
		xp: {value: xp || 0},
	};
}

function currencyFields (currency) {
	return Object.fromEntries(["pp", "gp", "ep", "sp", "cp"].map(coin => [coin, currency?.[coin] || 0]));
}

// --- The flags -------------------------------------------------------------------------------------------------

/** The fields that have a value. An empty list has none. */
const filled = fields => Object.fromEntries(Object.entries(fields).filter(([, v]) => (Array.isArray(v) ? v.length : v)));

/** The parts of the character that Foundry has no place for. An import of this app reads them (`readHint` in import.js). */
function hintOf (char, ruleset, state, details) {
	const {method, base, rolled, more, moreRolled} = char.abilities || {};
	return {
		format: FOUNDRY_FORMAT,
		app: "adventurers-ledger",
		ruleset,
		abilities: {method, base, ...(Array.isArray(rolled) ? {rolled} : {}), ...filled({more, moreRolled})},
		...filled({scoreChange: state.scoreChange, modes: state.modes}),
		species: char.species?.key ?? null,
		background: char.background?.key ?? null,
		backgroundCustomName: char.background?.customName ?? null,
		levels: char.levels,
		subclasses: char.subclasses,
		choices: char.choices,
		pools: char.pools,
		customModifiers: char.customModifiers,
		...filled({customDefenses: char.customDefenses, effects: char.effects, activeEffects: state.activeEffects}),
		customResources: char.customResources,
		...(char.copiedSpells ? {copiedSpells: char.copiedSpells} : {}),
		details: {allies: details.allies ?? null, notes: details.notes ?? null, player: details.player ?? null},
	};
}

/**
 * Foundry 6 takes 10 feet off for worn armor that needs more Strength. The speeds of the sheet have this already, or a
 * rule of the character says that it does not count, so Foundry must not do it.
 */
function wearsHeavyArmor (items, strength) {
	const isArmor = ({type, system}) => type === "equipment" && system.armor && system.type.value !== "shield";
	return items.some(i => isArmor(i) && i.system.equipped && i.system.strength > strength);
}

// --- Main ------------------------------------------------------------------------------------------------------

/**
 * Build a Foundry actor (type "character") for the dnd5e system.
 * @param {object} char  A valid character document.
 * @param {object} result  `evaluate(char, idx)` for that document.
 * @param {object} idx  The data index. All game text comes from it.
 * @param {object} [options]
 * @param {string|null} [options.website]  The address of the user's own 5etools website, for the links in the texts.
 * @returns {object} A plain JSON object. Foundry reads it with "Import Data" on an actor.
 */
export function exportFoundryActor (char, result, idx, {website = null} = {}) {
	const {sheet} = result;
	const ruleset = char.ruleset === "2014" ? "2014" : "2024";
	const name = String(char.name || "Unnamed").slice(0, 200);
	const size = SIZES[sheet.species?.size] || "med";
	const state = char.state || {};
	const details = char.details || {};
	const penalty = exhaustionPenalty(sheet, ruleset);
	// Foundry lowers the speeds and the hit points for the exhaustion by itself, so the file has them without it. It takes
	// the speed of the species item when the actor has none, so a walking speed of 0 stands in both.
	const walk = Number.isFinite(sheet.speedWhole.walk) ? Math.max(0, sheet.speedWhole.walk) : null;

	const documents = new ItemDocuments({idx, ruleset, website});
	const origin = addItems(documents, char, result, idx, walk);
	const {items} = documents;
	const ignoresArmor = wearsHeavyArmor(items, sheet.scores.str);
	return {
		_id: documents.makeId(`actor|${char.name}`),
		name,
		type: "character",
		img: PICTURES.actor,
		system: {
			abilities: abilityFields(sheet, penalty),
			skills: skillFields(sheet, penalty),
			attributes: attributeFields(sheet, state, {penalty, walk}),
			details: detailFields(details, origin, state.xp),
			traits: traitFields(sheet, size, lastingDefenses(sheet, {char, idx})),
			currency: currencyFields(char.currency),
			spells: slotFields(sheet.spellcasting, state),
		},
		prototypeToken: prototypeToken(name, size),
		items,
		effects: [],
		folder: null,
		sort: 0,
		ownership: {default: 0},
		flags: {[FOUNDRY_FLAG]: hintOf(char, ruleset, state, details), ...(ignoresArmor ? {dnd5e: {ignoreArmorSpeedReduction: true}} : {})},
		_stats: {systemId: FOUNDRY_TARGET.system},
	};
}

/** The file name for an exported actor. */
export function foundryFileName (name) {
	return `${String(name || "character").replace(/[^\w\- ]+/g, "_").trim() || "character"}.foundry-actor.json`;
}
