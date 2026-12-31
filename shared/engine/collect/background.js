// The background of a character, and the languages that every new character of the 2024 rules chooses.
import {ABILITIES, entKey, lc} from "../../util.js";
import {backgroundSentences} from "../background-texts.js";
import {flexibleAbility} from "../data-index.js";
import {languageOptions} from "./language-options.js";
import {ruleFor} from "../rule-differences.js";

const isNamedFeature = ent => Boolean(ent?.name) && /^feature/i.test(ent.name);
const isFeature = ent => Boolean(ent?.data?.isFeature) || isNamedFeature(ent);

const featureName = ({name}) => String(name || "").replace(/^Feature:\s*/i, "");

/** The features in the text of a background: "Feature: Shelter of the Faithful". */
function addFeatures (ents, source, origin, features) {
	for (const ent of ents) features.add({name: featureName(ent), source, entries: ent.entries}, origin);
}

/** 2014 custom background: the feature of any background. */
function chooseFeature (idPrefix, origin, {rules, decisions, features}) {
	const {idx, allowsSource, fits} = rules;
	const backgrounds = [...idx.backgrounds.values()]
		.filter(bg => !bg._custom && allowsSource(bg.source) && fits(bg, "background") && (bg.entries || []).some(isFeature));
	const options = backgrounds.map(bg => {
		const key = entKey(bg.name, bg.source);
		const gives = {name: bg.entries.filter(isFeature).map(featureName).join(", "), source: bg.source};
		return {value: key, label: bg.name, source: bg.source, gives, entity: {kind: "background", key}};
	});
	options.sort((a, b) => a.label.localeCompare(b.label));
	const id = `${idPrefix}:featureFrom`;
	const key = decisions.choose({id, type: "entity", kind: "background", labelKey: "choice.backgroundFeature", origin, options});
	const picked = key ? idx.backgrounds.get(key) : null;
	if (picked) addFeatures((picked.entries || []).filter(isFeature), picked.source, origin, features);
}

/**
 * Adds the background with its Decisions, and returns its entry of the data. Without one, the step of the builder is open.
 * The arguments are the collectors that it fills, see collectors.js.
 */
export function addBackground ({rules, notes, decisions, features, increases, grants, spells, featQueue, optionPools}) {
	const {char: {background: own}, idx, ruleset, level} = rules;
	const bg = own?.key ? idx.backgrounds.get(lc(own.key)) : null;
	if (!bg) {
		decisions.addOpen("background");
		return null;
	}
	const customName = own.customName ? String(own.customName).slice(0, 80) : null;
	const origin = {type: "background", name: customName || bg.name};
	const idPrefix = "bg";
	// 2024 rules with a background from an older book: it gives the 2024 ability increases (any three
	// abilities) and an Origin feat (PHB 2024, "Backgrounds and Species from Older Books").
	const isOlder = ruleFor(ruleset, "abilityIncreasesFrom") === "background" && !bg.ability && !bg._custom;
	const originFeat = [{anyFromCategory: {category: ["O"], count: 1}}];
	increases.add(isOlder ? flexibleAbility(ABILITIES) : bg.ability, idPrefix, origin);
	notes.addChecked(bg);
	// "skillToolLanguageProficiencies" already contains the language and tool options where both exist.
	const hasMixed = Boolean(bg.skillToolLanguageProficiencies);
	grants.add(hasMixed ? {...bg, languageProficiencies: null, toolProficiencies: null} : bg, idPrefix, origin);
	if (!hasMixed) grants.addFromText({name: bg.name, entries: backgroundSentences(bg)}, idPrefix, origin);
	featQueue.addGranted(isOlder && !bg.feats ? originFeat : bg.feats, idPrefix, origin, 1);
	optionPools.open(bg, idPrefix, level, origin);
	if (bg._custom && ruleFor(ruleset, "customBackgroundHasFeature")) chooseFeature(idPrefix, origin, {rules, decisions, features});
	spells.add(bg.additionalSpells, idPrefix, origin, {level, entries: bg.entries});
	if (!bg._custom) addFeatures((bg.entries || []).filter(isNamedFeature), bg.source, origin, features);
	return bg;
}

/** The languages that every character has: with the 2024 rules Common and two standard languages (PHB 2024, step 2). */
export function addCreationLanguages ({rules, decisions, proficiencies}) {
	const languages = ruleFor(rules.ruleset, "creationLanguages");
	if (!languages) return;
	const {known, kind, count} = languages;
	proficiencies.grant("language", known, {origin: {type: "rules"}});
	const id = "origin:languages";
	const origin = {type: "background", name: "Languages"};
	const options = languageOptions(rules, kind);
	const given = options.filter(o => o.value === known).map(o => o.value);
	const picked = decisions.choose({id, type: "pick", count, params: {count}, labelKey: "choice.language", origin, options, given});
	for (const language of picked) proficiencies.grant("language", language, {id, origin});
}
