// The rules engine: evaluates a character (a list of decisions) against compendium data
// and returns every derived value plus the choices and selection pools the character still owes.
// Pure function of (character, data, options) - no I/O, no framework.
// This file has the order of the steps. The modules in `collect` collect what species, background, class levels, feats
// and items give, and `sheet/sheet.js` computes the values.

import {ABILITIES, abilityMod, lc} from "../util.js";
import {AbilityScores, checkBaseScores, customParts} from "./collect/ability-scores.js";
import {actionSources} from "./collect/action-sources.js";
import {addArmorDefenses} from "./collect/armor-defenses.js";
import {addBackground, addCreationLanguages} from "./collect/background.js";
import {ClassLevels} from "./collect/class-levels.js";
import {createCollectors} from "./collect/collectors.js";
import {readConditions} from "./collect/conditions.js";
import {addItemValues, itemsAsFeatures, readInventory} from "./collect/inventory.js";
import {enterForm, formTempHp} from "./collect/form.js";
import {featureEffects, featuresAtTable, idleParts, namedFeatures} from "./collect/named-features.js";
import {skillOption} from "./collect/proficiency-options.js";
import {addReplacements} from "./collect/replacements.js";
import {Qualification} from "./collect/qualify.js";
import {rulesOf} from "./collect/rules.js";
import {addSpecies} from "./collect/species.js";
import {addStates, giveValues} from "./collect/states.js";
import {findSpell} from "./collect/spell-search.js";
import {pickExpertise} from "./expertise.js";
import {armorMods} from "./gear-rules.js";
import {isArmor, itemParts} from "./items.js";
import {ownDefenses} from "./own-defenses.js";
import {named as part, shownParts, totalOf} from "./parts.js";
import {activeEffects, effectParts, exhaustionName, rollMods} from "./roll-mods.js";
import {buildSheet} from "./sheet/sheet.js";
import {activeSpellEffects} from "./spell-effects.js";
import {areMasteriesOff} from "./mastery-rules.js";
import {addFeatureDice} from "./sheet/feature-dice.js";
import {companionNotes} from "./companion-notes.js";
import {grownValue, laterDice, withLaterDice} from "./later-dice.js";
import {addAmountNotes} from "./sheet/amount-notes.js";
import {addMomentNotes} from "./sheet/moment-notes.js";
import {addSaveNotes} from "./sheet/save-notes.js";
import {addWordNotes} from "./sheet/word-notes.js";
import {textOwner} from "./text-numbers.js";
import {pickMasteries} from "./weapon-mastery.js";
import {exhaustionLoss} from "./rule-differences.js";

/** How many times the engine reads the Pools that late feats open. */
const LATE_ROUNDS = 20;

/** Reads the feats and the optional features. Each of them can give more of the other. */
function readFeatsAndOptions ({feats, options, optionPools}) {
	feats.readQueue();
	options.readPools();
	options.readExtras();
	feats.readQueue();
	// The feats of the last two steps can open Pools, and an option of such a Pool can give a feat again.
	for (let round = 0; round < LATE_ROUNDS && optionPools.hasUnread; ++round) {
		options.readPools();
		feats.readQueue();
	}
	options.hideTaken();
}

/** The effects that the player switched on in play, with the ones of spells. */
function readEffects ({char, idx}, stateEffects, later) {
	const own = activeEffects(char);
	const grown = (change, name) => ({...change, ...(change.dice ? {dice: grownValue(change.dice, [lc(name)], later)} : {})});
	const spellEffects = activeSpellEffects(char.state, idx, own.map(e => e.name))
		.map(effect => ({...effect, changes: effect.changes.map(change => grown(change, effect.name))}));
	return {spellEffects, activeEffects: [...own, ...spellEffects, ...stateEffects]};
}

/** What the effects of spells give besides numbers: proficiencies for a time, and notes for the rolls. */
function proficienciesAndNotes (spellEffects) {
	const all = spellEffects.flatMap(({name, values}) => values.map(more => ({name, ...more})));
	const listOf = field => all.flatMap(more => more[field] || []);
	return {
		skills: listOf("skills"),
		expertise: listOf("expertise"),
		saves: listOf("saves"),
		notes: all.flatMap(({name, notes = []}) => notes.map(note => ({name, ...note}))),
	};
}

/** Expertise and Weapon Mastery. Their Pools come last, because they offer what the character is proficient in. */
function openProficiencyPools ({rules, notes, decisions, proficiencies, feats}, classMasteries, named) {
	const {idx, ruleset, variants, allowsSource} = rules;
	const addPool = def => decisions.addPool(def);
	const expertise = pickExpertise({
		named,
		grants: proficiencies.expertise,
		proficient: [...proficiencies.skills.keys()],
		tools: proficiencies.tools,
		ruleset,
		optionOf: skill => skillOption(rules, skill),
	}, addPool);
	for (const name of expertise) proficiencies.addExpertise(name);
	return pickMasteries({
		idx,
		ruleset,
		isOff: areMasteriesOff(ruleset, variants),
		prof: proficiencies,
		shares: [...classMasteries.values()],
		named,
		more: feats.masteries,
		stored: decisions.storedPool("mastery"),
		allowSource: allowsSource,
	}, {addPool, warn: (key, params) => notes.add(key, params)});
}

const wearsArmor = ({rows}) => rows.some(({entry, item}) => entry.equipped && isArmor(item));

/** What changes the rolls and the numbers of a character, each with the name of what does it. */
function rollFacts ({char, ruleset, inventory, proficiencies, state: {activeEffects, conditionRules, exhaustion, immuneTo}, effects}) {
	// A form does not wear the armor.
	const gear = armorMods({inventory: char.state?.wildShape ? [] : inventory.rows, prof: proficiencies, ruleset, effects});
	const modifierParts = target => [...customParts(char, target), ...effectParts(activeEffects, target)];
	return {
		rollMods: [...rollMods(activeEffects, conditionRules), ...gear.mods],
		withoutEffect: [...immuneTo, ...gear.ignored],
		d20Parts: shownParts([part(exhaustionName(exhaustion), 0 - exhaustionLoss(ruleset, exhaustion).d20)]),
		modifierParts,
		effectParts: target => effectParts(activeEffects, target),
		modifier: target => totalOf(modifierParts(target)),
	};
}

/**
 * What the modules of the sheet read, see `Facts` in sheet/sheet.js. `found` has the values that the last steps gave:
 * {species, background, size, hpLevelRolls, scores, mod, named, withUses, effects, mastery}.
 */
function sheetFacts ({rules, classes, features, modes, values, proficiencies, increases, spells}, inventory, state, found) {
	const {char, idx, ruleset} = rules;
	return {
		...found,
		char,
		idx,
		ruleset,
		variants: rules.variants,
		totalLevel: rules.totalLevel,
		pb: rules.pb,
		classes: classes.keys.map(key => classes.of(key)),
		abilities: rules.abilities,
		skills: rules.skills,
		raised: increases.all.filter(({origin}) => origin?.type === "feat").map(({ability, origin}) => ({feat: origin.name, ability})),
		prof: proficiencies,
		features: features.all,
		atTable: featuresAtTable(features.all, classes),
		idleParts: idleParts(features.all, modes, classes),
		actionSources: actionSources({rules, features, classes, modes}),
		modes: modes.byId,
		textEffects: values.textEffects,
		baseSpeed: values.speed,
		textSpeeds: values.textSpeeds.filter(speed => !speed.noArmor || !wearsArmor(inventory)),
		senses: values.senses,
		resist: values.resist,
		immune: values.immune,
		vulnerable: values.vulnerable,
		conditionImmune: values.conditionImmune,
		defenseSources: values.allSources(),
		inventory: inventory.rows,
		scorePicks: inventory.scorePicks,
		attunedCount: inventory.attunedCount,
		itemSpells: inventory.spells,
		spellGrants: spells.list,
		knownReserved: spells.reserved,
		...state,
		...rollFacts({char, ruleset, inventory, proficiencies, state, effects: found.effects}),
		isUsableSpell: rules.allowsSpell,
		findSpell: ref => findSpell(rules, ref),
	};
}

/**
 * The whole result for a character: the sheet, the Decisions, the features and the notes.
 * The order of the steps counts: a step can offer only what the steps before it have given.
 */
export function evaluate (char, idx, opts = {}) {
	const rules = rulesOf(char || {}, idx, opts);
	const {ruleset} = rules;
	const collectors = createCollectors(rules);
	const {notes, decisions, classes, features, modes, values, proficiencies, increases, spells, favored} = collectors;

	const {species, size} = addSpecies(collectors);
	values.closeSpecies();
	const background = addBackground(collectors);
	addCreationLanguages(collectors);
	const levels = new ClassLevels(collectors);
	levels.addAll();
	addReplacements(collectors);
	levels.addByFinalLevel();
	readFeatsAndOptions(collectors);
	spells.addFromTexts(features.all);

	const inventory = readInventory(rules, notes);
	rules.pb += totalOf(itemParts(inventory.rows, "bonusProficiencyBonus"));
	const form = enterForm(collectors, inventory);
	// The items merge with the form.
	if (!form) {
		addItemValues(collectors, inventory, species);
		addArmorDefenses(collectors, inventory);
	}
	for (const {kind, value} of ownDefenses(rules.char)) values.addDefense(kind, value);
	values.raiseDefenses();
	const states = addStates(collectors, inventory);
	const later = laterDice(features.all);
	const switchedOn = readEffects(rules, [...states.effects, ...(form?.effects || [])], later);
	for (const {name, values: given} of switchedOn.spellEffects) giveValues(values, name, given);
	const ofSpells = proficienciesAndNotes(switchedOn.spellEffects);
	const rollNotes = favored.withNotes([...states.notes, ...ofSpells.notes]);
	const state = {...switchedOn, ...readConditions(rules, values), states: states.switches, rollNotes};
	const scores = new AbilityScores({rules, increases: increases.all, items: inventory.active, effects: state.activeEffects});
	const mod = Object.fromEntries(rules.abilities.map(ability => [ability, abilityMod(scores.current[ability])]));
	spells.setUses({pb: rules.pb, mod});
	checkBaseScores(collectors);

	const withUses = namedFeatures(features.all, modes, classes);
	const named = withUses.filter(n => !n.feature.state);
	const effects = featureEffects(named, values.textEffects, {classes, ruleset, onlyInState: states.onlyInState});
	const mastery = openProficiencyPools(collectors, levels.masteries, named);

	for (const ability of [...states.saves, ...ofSpells.saves]) proficiencies.saves.add(ability);
	for (const ability of form?.saves.keys() || []) if (ABILITIES.includes(ability)) proficiencies.saves.add(ability);
	const ofForm = [...(form?.skills.keys() || [])].map(skill => rules.skills.find(skill)).filter(Boolean);
	for (const skill of [...states.skills, ...ofSpells.skills, ...ofForm]) if (!proficiencies.has("skill", skill)) proficiencies.addSkill(skill);
	// Such a spell needs a skill that the character is proficient in.
	for (const skill of ofSpells.expertise) if (proficiencies.has("skill", skill)) proficiencies.addSkill(skill, 2);

	const found = {
		species, background, size, hpLevelRolls: levels.hitPoints, scores: scores.current, mod, named, withUses, effects, mastery, form,
	};
	// The spells of the classes open the last Decisions.
	const sheet = buildSheet(sheetFacts(collectors, inventory, state, found), {
		choose: def => decisions.choose(def),
		addPool: def => decisions.addPool(def),
		warn: (key, params) => notes.add(key, params),
		noteMissing: missing => spells.addMissing(missing),
	});
	const tempHp = form ? null : formTempHp(collectors, inventory);
	if (tempHp) sheet.formTempHp = tempHp;
	const ownerOf = () => textOwner(sheet, {features: features.all, increases: increases.all, classes: classes.keys.map(key => classes.of(key))});
	const withText = [...withUses, ...featuresAtTable(features.all, classes, idleParts(features.all, modes, classes))];
	const ofItems = form ? [] : itemsAsFeatures(inventory.active);
	addFeatureDice(sheet, [...withText, ...ofItems], ownerOf);
	addMomentNotes(sheet, [...withText, ...ofItems], effects, states.onlyInState);
	addAmountNotes(sheet, [...withText, ...ofItems]);
	addWordNotes(sheet, [...withText, ...ofItems], effects);
	addSaveNotes(sheet, [...withText, ...ofItems]);
	if (sheet.rollNotes) sheet.rollNotes = withLaterDice(sheet.rollNotes, withText, later);
	const forCompanions = companionNotes(withText);
	if (forCompanions.length) sheet.companionNotes = forCompanions;
	proficiencies.markKnown(decisions.choices);
	levels.checkMulticlass(scores.current);
	new Qualification(collectors, {background, sheet, scores}).check();
	return {
		ruleset,
		sheet,
		choices: decisions.choices,
		pools: decisions.pools,
		features: features.all,
		warnings: notes.list,
		...decisions.countOpen(),
	};
}
