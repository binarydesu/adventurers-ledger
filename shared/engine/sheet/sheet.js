// The sheet: the values of a character, from what `evaluate.js` has collected from species, class levels, feats and items.
// Each module of this folder computes one part from the facts.
import {notesWithNumbers, stateRows} from "../state-values.js";
import {standardActions} from "../actions.js";
import {classDice} from "../class-dice.js";
import {buildCounters, withFeatureCounters} from "../counters.js";
import {stateCost} from "../state-cost.js";
import {criticalOf, criticalRanges} from "../critical-rolls.js";
import {EXTRA_ATTACK_FEATURES, PACT_ATTACK_FEATURES} from "../curated.js";
import {subclassKey} from "../data-index.js";
import {hitDice, hitPoints} from "../hit-points.js";
import {sum} from "../numbers.js";
import {proficiencyDie} from "../proficiency.js";
import {effectValues} from "../roll-mods.js";
import {describeWeaponFilter} from "../weapon-proficiency.js";
import {actionRows, markAttacksInRows} from "./action-rows.js";
import {armorClass} from "./armor-class.js";
import {attackRows, attacksWithLimit} from "./attacks.js";
import {deathSave, initiativeRoll, passiveValues, savingThrows, skillChecks} from "./checks.js";
import {coverOf} from "./cover.js";
import {givenFor} from "./given.js";
import {factsInForm, formFields} from "./form.js";
import {heldScrolls} from "./held-scrolls.js";
import {attunement, inventoryRows} from "./inventory.js";
import {carriedLoad, withEncumbrance} from "./load.js";
import {fallRules, jumps} from "./movement.js";
import {speeds} from "./speed.js";
import {toolChecks} from "./tools.js";
import {characterSpells} from "./spellcasting.js";

/**
 * The facts. No module changes them.
 * @typedef {object} Facts
 * @property {object} char the character document
 * @property {object} idx the index of the rules data
 * @property {"2014"|"2024"} ruleset
 * @property {object} variants the variants of the rules that the party plays, see shared/variants.js
 *
 * @property {number} totalLevel
 * @property {number} pb the proficiency bonus
 * @property {{key: string, level: number, cls: object, subclass?: object}[]} classes in the order of the levels
 * @property {object} [species] the entry of the data
 * @property {object} [background] the entry of the data
 * @property {string} size "M" and so on, or null
 * @property {{value: number, faces: number}[]} hpLevelRolls one for each level
 *
 * @property {string[]} abilities the six abilities, and Honor and Sanity with their variant
 * @property {object} scores the score of each ability
 * @property {object} mod the modifier of each ability
 * @property {object|null} form the Wild Shape form that the character has, see collect/form.js
 * @property {object} skills what `skillsOf` gives
 * @property {object} prof the proficiencies: `skills` is a Map to 1 or 2 (Expertise). `saves`, `armor`, `weapons`,
 *   `weaponNames`, `tools` and `languages` are Sets. `weaponFilters` comes from `readWeaponFilter`.
 * @property {{names: string[], has: function(object): boolean}} mastery the weapons with Weapon Mastery
 *
 * @property {object[]} features all features, as the result of `evaluate` has them
 * @property {{name: string, origin: string, cls: string, classKey: string, entries: Array, feature: object}[]} named the
 *   features with a lasting effect
 * @property {object[]} withUses the same, with the features that count only in a state
 * @property {object[]} atTable the same form, for features that count only while the player picks them at the table, or for a time
 * @property {object[]} idleParts the same form, for the options of a Mode that are not in use
 * @property {{features: object[], expand: function}} actionSources what the action list reads
 * @property {Map<string, object>} modes the Modes by their id, see modes.js
 * @property {{rule: object, named: object}[]} effects the rules of FLAT_EFFECTS and of texts that apply
 * @property {object[]} textEffects {name, armorClass?, unarmed?} that a feature has only in its text
 *
 * @property {object} baseSpeed the speeds of the species: feet, or "walk" for one as fast as walking
 * @property {{mode: string, feet: number|null}[]} textSpeeds from the text of features. null: as fast as walking
 * @property {Map<string, number>} senses
 * @property {Set<string>} resist
 * @property {Set<string>} immune
 * @property {Set<string>} vulnerable
 * @property {Set<string>} conditionImmune
 * @property {object} defenseSources the names of what gives them: {[kind]: {[value]: names}}
 *
 * @property {{entry: object, item: object, active: boolean, bag: boolean, container: string|null}[]} inventory
 * @property {object[]} scorePicks the ability scores that the player chooses for an item, see item-score-picks.js
 * @property {number} attunedCount
 * @property {object[]} itemSpells the spells of active items: {item, entryId, spells, ability, numbers}
 * @property {object[]} spellGrants the spells that features give
 * @property {Map<string, number>} knownReserved class key -> how many known spells the features of the class choose
 *
 * @property {number} exhaustion the level that counts. 0 with an immunity
 * @property {{name: string, value: number}[]} d20Parts what exhaustion takes from each d20 roll, as parts
 * @property {object[]} rollMods what changes the rolls: effects, conditions and gear, see roll-mods.js
 * @property {{name: string, note: string, by: string[]}[]} withoutEffect what a feature or an immunity takes away: a condition
 *   (`note` "immune") or the disadvantage of armor ("armorStealth")
 * @property {object[]} conditionRules what the conditions do, see roll-mods.js
 * @property {object[]} activeEffects the effects that are on, with the ones of spells
 * @property {object[]} spellEffects the ones of spells
 *
 * @property {object[]} states the switches for what a feature gives only for a time, see collect/states.js
 *
 * @property {function(string): object[]} modifierParts the custom modifiers and the active effects for a target, as parts
 * @property {function(string): object[]} effectParts the same without the custom modifiers
 * @property {function(string): number} modifier the sum of the custom modifiers and the active effects for a target such as "ac"
 * @property {function(object): boolean} isUsableSpell whether the sources and the rules year of the character allow a spell
 * @property {function(string): object} findSpell the spell that a reference of the data means
 */

/** Counters, and the Modes with the counters of the options that are not in use. */
function countersAndModes (facts, {grants, spellcasting: {itemSpells}}) {
	const {char, ruleset, mod, pb, totalLevel, classes, withUses, idleParts, inventory, raised} = facts;
	const ofClasses = {ruleset, mod, pb, totalLevel, classes, raised};
	const resources = buildCounters({...ofClasses, features: withUses, granted: grants, inventory, itemSpells, own: char.customResources || []});
	const ofItems = facts.scorePicks.map(({id, name, value, options, item}) => ({
		id, name, value, options, rests: [],
		origin: {type: "item", name: item.name},
		feature: {name: item.name, source: item.source, entries: item.entries},
	}));
	// Only a character with a Mode has the other two fields.
	if (!facts.modes.size) return ofItems.length ? {resources, modes: ofItems} : {resources};
	const ofClass = [...facts.modes.values()].map(({id, name, rule, classKey, options, value, feature}) => ({
		id,
		name,
		value,
		options,
		rests: rule.rests,
		origin: {type: "subclass", name: classes.find(c => c.key === classKey)?.subclass?.name},
		feature: {name: feature.name, source: feature.source, entries: feature.entries},
	}));
	const all = buildCounters({...ofClasses, features: [...withUses, ...idleParts]});
	return {resources, modes: [...ofClass, ...ofItems], idleCounters: all.filter(c => !resources.some(r => r.id === c.id))};
}

function originFields ({char, species, background, size}) {
	const customName = char.background?.customName && String(char.background.customName).slice(0, 80);
	const kinds = [species?.creatureTypeTags].flat().filter(x => typeof x === "string");
	return {
		species: species ? {name: species.name, source: species.source, size, countsAs: kinds} : null,
		background: background ? {name: customName || background.name, source: background.source, custom: Boolean(background._custom)} : null,
	};
}

const classRow = ({key, level, cls, subclass}) => ({
	key,
	name: cls?.name,
	source: cls?.source,
	level,
	subclass: subclass ? {key: subclassKey(subclass), name: subclass.name, shortName: subclass.shortName} : null,
	hitDie: cls?.hd?.faces || 8,
});

function proficiencyLists ({prof}) {
	const sorted = set => [...set].sort();
	return {
		armor: sorted(prof.armor),
		weapons: sorted(prof.weapons),
		weaponNames: [...new Set([...sorted(prof.weaponNames), ...prof.weaponFilters.map(describeWeaponFilter)])],
		tools: sorted(prof.tools),
		languages: sorted(prof.languages),
	};
}

/** The targets of an effect that the attacks of a form need, because the stat block has their numbers. */
const FORM_TARGETS = ["attack"];

function effectFields (facts) {
	const {char, activeEffects, spellEffects, rollMods, withoutEffect, rollNotes} = facts;
	const given = givenFor(facts);
	const notes = notesWithNumbers(rollNotes, given);
	const own = Array.isArray(char.effects) ? char.effects : [];
	return {
		effects: own.map(e => ({...e, on: activeEffects.includes(e)})),
		spellEffects: spellEffects.map(({values, ...one}) => ({...one, gives: stateRows(values, given)})),
		// The own values have these numbers already.
		effectBonus: Object.fromEntries(FORM_TARGETS.map(target => [target, sum(effectValues(activeEffects, target))])),
		rollMods,
		// Only a character with such a condition or such armor has the field.
		...(withoutEffect.length ? {withoutEffect} : {}),
		// Only a character with such a feature has the field.
		...(notes.length ? {rollNotes: notes} : {}),
	};
}

/** The switches for the states of the character. Only a character with one has the field. */
function stateFields (facts, resources) {
	const {states} = facts;
	if (!states.length) return {};
	const given = givenFor(facts);
	return {states: states.map(({values, options, ...one}) => ({
		...one,
		options: options.map(({value, label}) => ({value, label})),
		gives: stateRows(values, given),
		changes: values.flatMap(more => more.changes || []),
		cost: stateCost(one, resources),
	}))};
}

/** The cover of the character: its kind, and the feature that gives it. Only a character in cover has the field. */
function coverField (facts) {
	const cover = coverOf(facts);
	return cover ? {cover: {kind: cover.kind, value: cover.value, by: cover.part.name || null}} : {};
}

const valuesOf = (table, named) => named.map(n => table[String(n.name ?? "").toLowerCase()]).filter(Boolean);

/**
 * The sheet of a character. The spells of the classes open the last Decisions, and a value can need a note for the
 * player. So the caller gives these functions:
 * - `choose(def)`: registers a Choice and returns the value that counts
 * - `addPool(def)`: registers a Pool and returns the values that count
 * - `warn(key, params)`: adds a note
 * - `noteMissing(spells)`: adds a note for each spell that the data does not have, and returns the rows of all of them
 * @param {Facts} given  before the load slows the character down (`withEncumbrance`)
 */
export function buildSheet (given, {choose, addPool, warn, noteMissing}) {
	const facts = withEncumbrance(given);
	const {ruleset, variants, pb, classes, named} = facts;
	const now = factsInForm(facts);
	const skills = skillChecks(now);
	const {ac, warnings} = armorClass(now);
	for (const {key, params} of warnings) warn(key, params);

	const spells = characterSpells(facts, {choose, addPool});
	const spellcasting = {...spells.spellcasting, missing: noteMissing(spells.missing)};
	const {total, dice} = skills.arcana || {total: facts.mod.int};
	const scrolls = heldScrolls(facts, spellcasting.classes, {bonus: total, ...(dice ? {dice} : {})});

	const counters = countersAndModes(facts, spells);
	const {resources} = counters;
	spellcasting.other = withFeatureCounters(spellcasting.other, resources);
	const attuned = attunement(facts);
	if (attuned.count > attuned.max) warn("warn.attunement", {...attuned});
	const inventory = inventoryRows(facts, {counters: resources, scrolls});

	const attacks = attackRows(now);
	const attacksPerAction = Math.max(1, ...valuesOf(EXTRA_ATTACK_FEATURES, named));
	const attacksWithPact = Math.max(0, ...valuesOf(PACT_ATTACK_FEATURES, named));
	for (const name of attacksWithLimit(facts)) warn("warn.data", {name, code: "limit", field: "attacks", value: ""});
	const ranges = criticalRanges(facts);
	const spellCritical = criticalOf(ranges, {isSpell: true}, {ruleset});
	const formCritical = facts.form ? criticalOf(ranges, {isForm: true, reach: 5}, {ruleset}) : null;
	const actions = actionRows(facts, {inventory, spellcasting, pools: spells.pools, resources, attacks});
	return {
		name: facts.char.name || "",
		ruleset,
		totalLevel: facts.totalLevel,
		pb,
		...(variants.proficiency === "dice" ? {pbDie: proficiencyDie(pb)} : {}),
		...originFields(facts),
		classes: classes.map(classRow),
		scores: now.scores,
		mod: now.mod,
		saves: savingThrows(now),
		skills,
		passives: passiveValues(now, skills),
		ac,
		...initiativeRoll(now),
		deathSave: deathSave(now),
		hp: hitPoints(facts),
		hitDice: hitDice(facts.hpLevelRolls, facts.effects),
		...speeds(now),
		...formFields(facts),
		...effectFields(facts),
		...stateFields(facts, resources),
		...coverField(now),
		// The lowest number of all attacks. Each attack has its own in `critical`.
		criticalFrom: Math.min(20, ...[...attacks, {critical: spellCritical}].map(({critical}) => critical?.from || 20)),
		...(spellCritical ? {spellCritical} : {}),
		...(formCritical ? {formCritical} : {}),
		criticalRule: variants.critical || null, // see criticalDice in shared/dice.js
		senses: Object.fromEntries(facts.senses),
		resist: [...facts.resist].sort(),
		immune: [...facts.immune].sort(),
		vulnerable: [...facts.vulnerable].sort(),
		conditionImmune: [...facts.conditionImmune].sort(),
		defenseSources: facts.defenseSources,
		proficiencies: proficiencyLists(facts),
		attacks: markAttacksInRows(attacks, actions),
		attacksPerAction,
		// Only a character with more attacks for the weapon of its pact has this field.
		...(attacksWithPact > attacksPerAction ? {attacksWithPact} : {}),
		spellcasting,
		...counters,
		classDice: classDice(classes),
		actions,
		standardActions: standardActions(facts.idx.actions, ruleset),
		inventory,
		attunement: attuned,
		// The body of the form carries the things that the character has in it.
		carry: carriedLoad({...now, inventory: facts.inventory, size: facts.form?.size || facts.size}),
		tools: toolChecks(now),
		jumps: jumps(now),
		falls: fallRules(now),
		exhaustion: facts.exhaustion,
		masteries: facts.mastery.names,
	};
}
