// The options for the skills, tools, languages, weapons and saving throws that the player chooses. `rules` is what
// `rulesOf` gives.
import {SKILLS, displayName, entKey, summarizeEntries, lc} from "../../util.js";
import {isWeapon, toolOptionItems} from "../items.js";
import {withFreeAbilities} from "../more-abilities.js";
import {bookVersion, isNewerBook} from "../rules-version.js";
import {fitsWeaponFilter, readWeaponFilter} from "../weapon-proficiency.js";
import {languageOptions} from "./language-options.js";

export function skillOption ({skills}, skill) {
	const was = skills.was(skill);
	return {value: skill, label: displayName(skill), labelKey: `skill.${skill}`, ...(was.length ? {was} : {})};
}

/** `from` are names of the data. Without it, all skills are options. */
export function skillOptions (rules, from = null) {
	const list = from ? [...new Set(from.flatMap(name => rules.skills.all(name)))] : rules.skills.list;
	return list.map(skill => skillOption(rules, skill));
}

/** Each tool has a short text of what it does and the key of its item, so the builder can open the full entry. */
function toolOptions ({idx, ruleset}, category) {
	return toolOptionItems(idx, ruleset, category).map(({name, item}) => {
		const summary = summarizeEntries(item.entries, 320);
		return {value: name, label: displayName(name), ...(summary ? {summary} : {}), itemKey: entKey(item.name, item.source)};
	});
}

/**
 * Base weapons matching a 5etools filter such as "type=martial weapon;mundane weapon|miscellaneous=mundane".
 * `chosen` is the stored Answer: a weapon that the player chose there before the app read the properties stays.
 */
function weaponOptions ({idx, ruleset, allowsSource}, filterText, chosen) {
	const filter = readWeaponFilter(filterText);
	const before = new Set([].concat(chosen ?? []));
	const byName = new Map();
	for (const weapon of idx.baseitems.values()) {
		if (!isWeapon(weapon) || !weapon.weaponCategory || !allowsSource(weapon.source)) continue;
		if (filter.categories.length && !filter.categories.includes(lc(weapon.weaponCategory))) continue;
		const version = bookVersion(idx, weapon.source);
		if (isNewerBook(version, ruleset)) continue;
		const name = lc(weapon.name);
		if (!byName.has(name) || version === "2024") byName.set(name, weapon);
	}
	const names = [...byName.keys()].filter(name => before.has(name) || fitsWeaponFilter(byName.get(name), filter));
	return names.sort().map(name => ({value: name, label: byName.get(name).name || displayName(name)}));
}

const languages = kind => ({labelKey: "choice.language", optionsOf: rules => languageOptions(rules, kind)});
const tools = category => ({labelKey: "choice.tool", optionsOf: rules => toolOptions(rules, category)});

/** The keys "any" and "anySkill" of a grant, by the kind of the grant. */
const ANY_OF_KIND = new Map([
	["skill", {labelKey: "choice.skills", optionsOf: rules => skillOptions(rules)}],
	["language", languages()],
	["tool", tools("any")],
	["save", {labelKey: "choice.save", optionsOf: ({freeAbilities}) => freeAbilities.map(a => ({value: a, label: a}))}],
]);
/** The other keys of a grant that stand for a group. They come from the data. */
const ANY_OF_GROUP = new Map([
	["anyLanguage", languages()], ["anyStandard", languages("standard")], ["anyExotic", languages("exotic")], ["anyRare", languages("exotic")],
	["anyTool", tools("any")], ["anyArtisansTool", tools("artisan")], ["anyMusicalInstrument", tools("instrument")], ["anyGamingSet", tools("gaming")],
]);

const TOOL_GROUPS = ["anyArtisansTool", "anyMusicalInstrument", "anyGamingSet"];

/** The options of `{choose: {from}}` or, for weapons, `{choose: {fromFilter}}`. */
function namedChoice (rules, kind, {from, fromFilter, count}, {added, chosen}) {
	const names = (from || []).map(x => lc(String(x).split("|")[0]));
	const choice = {labelKey: `choice.${kind}`, count: count || 1};
	if (kind === "skill") {
		return {...choice, labelKey: "choice.skills", options: skillOptions(rules, names.includes("anyskill") ? null : [...names, ...added])};
	}
	if (kind === "weapon" && fromFilter) return {...choice, options: weaponOptions(rules, fromFilter, chosen)};
	const values = kind === "save" ? withFreeAbilities(names, rules.freeAbilities) : names;
	return {...choice, options: values.map(x => ({value: x, label: displayName(x)}))};
}

/**
 * What the player chooses for one key of a proficiency grant, such as "choose" or "anyTool": {labelKey, count, options}.
 * null for a key that is no Choice. `added` are skills that count besides the ones of the data. `chosen` is the stored
 * Answer.
 */
export function grantChoice (rules, kind, [key, value], {added = [], chosen = null} = {}) {
	if (key === "choose") return namedChoice(rules, kind, value, {added, chosen});
	const any = key === "any" || key === "anySkill" ? ANY_OF_KIND.get(kind) : ANY_OF_GROUP.get(key);
	return any ? {labelKey: any.labelKey, count: Number(value) || 1, options: any.optionsOf(rules)} : null;
}

/** The options of a Choice between skills, tools and languages, such as the one of a feat. Each value names its kind. */
export function mixedOptions (rules, from) {
	const options = [];
	for (const group of from || []) {
		if (group === "anySkill") {
			for (const {was, ...option} of skillOptions(rules)) {
				const names = was ? {was: was.map(name => `skill:${name}`)} : {};
				options.push({...option, ...names, group: "skill", value: `skill:${option.value}`});
			}
		} else if (group === "anyTool") {
			options.push(...toolOptions(rules, "any").map(o => ({...o, value: `tool:${o.value}`, group: "tool"})));
		} else if (TOOL_GROUPS.includes(group)) {
			options.push(...ANY_OF_GROUP.get(group).optionsOf(rules).map(o => ({...o, value: `tool:${o.value}`, group: "tool"})));
		} else if (Object.hasOwn(SKILLS, group)) {
			options.push(...skillOptions(rules, [group]).map(o => ({...o, group: "skill", value: `skill:${o.value}`})));
		} else if (group === "anyLanguage") options.push(...languageOptions(rules).map(o => ({...o, value: `language:${o.value}`})));
	}
	return options;
}
