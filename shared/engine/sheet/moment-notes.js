// The bonuses that a feature gives for a moment, as notes of the sheet. moment-bonuses.js reads them from the texts. A
// value that the sheet has from the same feature already, as a number or as a switch, gets no note.
import {momentBonusesIn} from "../moment-bonuses.js";
import {aboutFeature} from "../text-numbers.js";
import {lc} from "../../util.js";

/** A feature with more of them is a list for the player to pick from. */
const MAX_NOTES = 6;
const MODES = [["fly", /^a fl(?:y|ying) /i], ["climb", /^a climb(?:ing)? /i], ["swim", /^a swim(?:ming)? /i], ["burrow", /^a burrow(?:ing)? /i]];

/** What a field of a rule, a row of a switch or the target of a change is about: one of the groups of `groupOf`. */
const FIELDS = {
	ac: ["ac", "acBonus", "acAtLeast", "armorClass", "cover"],
	speed: ["speed", "speeds", "speedTimes", "walkAtLeast", "climb", "swim", "fly", "burrow"],
	reach: ["reach"],
	initiative: ["initiative"],
	save: ["save", "saves", "saveBonus"],
	check: ["check", "skill", "skills", "skillBonus", "halfProficiency", "jackOfAllTrades", "remarkableAthlete", "expertise"],
	attack: ["attack", "spellAttack", "rangedAttack", "attackBoost", "strikeAttack", "naturalAttack"],
};
const groupOf = word => Object.keys(FIELDS).find(group => FIELDS[group].includes(word.split(".")[0])) || null;

/** "Shifting (Swiftstride)" is the state "Shifting". */
const plainName = name => lc(name).replace(/ \([^)]*\)$/, "");
/** The table of the class has the value, and the feature only explains it. */
const isInClassTable = name => /^unarmored movement/i.test(name);

/** The names of the features with the groups that the sheet has from them: name -> Set. */
function knownGroups (sheet, effects) {
	const known = new Map();
	const add = (name, words) => {
		const groups = known.get(plainName(name)) || new Set();
		for (const group of words.map(groupOf)) if (group) groups.add(group);
		known.set(plainName(name), groups);
	};
	for (const {rule, named} of effects) add(named.name, Object.keys(rule).filter(field => rule[field]));
	for (const {name, gives, changes} of sheet.states || []) add(name, [...gives.map(({kind}) => kind), ...changes.map(({target}) => target)]);
	return known;
}

/**
 * Sets `rollNotes` of a sheet. `named` are the features of named-features.js, `effects` are the rules that count already, and
 * `onlyInState` has the ones that a feature gives to a state of another name, such as the rage.
 */
export function addMomentNotes (sheet, named, effects, onlyInState = new Map()) {
	const inStates = [...onlyInState].flatMap(([feature, rules]) => rules.map(rule => ({rule, named: feature})));
	const known = knownGroups(sheet, [...effects, ...inStates]);
	const withOptions = new Set((sheet.states || []).filter(({options}) => options.length).map(({name}) => plainName(name)));
	const isNew = (name, {targets, kind, value}) => {
		const mode = kind === "gets" && MODES.find(([, form]) => form.test(value))?.[0];
		const groups = known.get(plainName(name));
		const isSame = note => note.name === name && note.kind === kind && String(note.value) === value && note.targets.join() === targets.join();
		return !(mode && sheet.speed[mode]) && !(sheet.rollNotes || []).some(isSame) && !targets.every(target => groups?.has(groupOf(target)));
	};
	const notes = named.filter(({name}) => !withOptions.has(plainName(name)) && !isInClassTable(name)).flatMap(({name, entries, feature}) => {
		const own = momentBonusesIn(entries, aboutFeature(feature, sheet)).filter(note => isNew(name, note));
		return own.length > MAX_NOTES ? [] : own.map(note => ({name, ...note}));
	});
	const all = [...new Map([...(sheet.rollNotes || []), ...notes].map(note => [JSON.stringify(note), note])).values()];
	if (all.length) sheet.rollNotes = all;
}
