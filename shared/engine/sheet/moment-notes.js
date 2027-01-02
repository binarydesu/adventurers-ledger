// The bonuses that a feature gives for a moment, as notes of the sheet. moment-bonuses.js reads them from the texts. A
// value that the sheet has from the same feature already, as a number or as a switch, gets no note.
import {momentBonusesIn} from "../moment-bonuses.js";
import {momentValuesIn} from "../moment-values.js";
import {aboutFeature} from "../text-numbers.js";
import {textProficiencies} from "../text-proficiencies.js";
import {pickedWeaponBonus} from "../weapon-bonus.js";
import {AC_FORMULAS, CRITICAL_FEATURES, NATURAL_ARMOR_TRAITS} from "../curated.js";
import {lc} from "../../util.js";

/** A feature with more of them is a list for the player to pick from. */
const MAX_NOTES = 8;
const MODES = [["fly", /^a fl(?:y|ying) /i], ["climb", /^a climb(?:ing)? /i], ["swim", /^a swim(?:ming)? /i], ["burrow", /^a burrow(?:ing)? /i]];

/** What a field of a rule, a row of a switch or the target of a change is about: one of the groups of `groupOf`. */
const FIELDS = {
	ac: ["ac", "acBonus", "acAtLeast", "armorClass", "cover"],
	speed: ["speed", "speeds", "speedTimes", "walkAtLeast", "climb", "swim", "fly", "burrow"],
	reach: ["reach"],
	initiative: ["initiative"],
	save: ["save", "saves", "saveBonus"],
	check: ["check", "skill", "skills", "skillBonus", "halfProficiency", "jackOfAllTrades", "remarkableAthlete", "expertise"],
	resist: ["resist"],
	immune: ["immune", "conditionImmune"],
	sense: ["sense", "senses"],
	critical: ["critical", "criticalFrom", "criticalLess"],
	rolls: ["rolls"],
	attack: ["attack", "spellAttack", "rangedAttack", "strikeAttack", "naturalAttack"],
	hp: ["hp", "hpPerLevel", "hpPerClassLevel", "hpFlat"],
	proficiency: ["proficiency"],
	// Dueling and Two-Weapon Fighting count in the rows of the attacks.
	damage: ["note", "offhandAbility"],
};
const groupOf = word => Object.keys(FIELDS).find(group => FIELDS[group].includes(word.split(".")[0])) || (/damage|dice$/i.test(word) ? "damage" : null);

/** The data or another reader gives the proficiencies of such a feature. */
const PROFICIENCY_FIELDS = ["skillProficiencies", "toolProficiencies", "languageProficiencies", "weaponProficiencies", "armorProficiencies",
	"savingThrowProficiencies", "skillToolLanguageProficiencies", "expertise"];
function givesProficiency (feature) {
	if (PROFICIENCY_FIELDS.some(field => feature?.[field]?.length)) return true;
	const {grants, expertise, anyExpertise} = textProficiencies(feature || {});
	return Boolean(grants.length || expertise.length || anyExpertise);
}

/** "Shifting (Swiftstride)" is the state "Shifting". */
const plainName = name => lc(name).replace(/ \([^)]*\)$/, "");
/** The table of the class has the value, and the feature only explains it. */
const isInClassTable = name => /^unarmored movement/i.test(name);

/** The rules with a table in curated.js: their values count already, or the player can choose another one. */
const HAS_FORMULA = new Set([...AC_FORMULAS.map(({feature}) => lc(feature)), ...NATURAL_ARMOR_TRAITS]);
const knownByName = name => [...(HAS_FORMULA.has(name) ? ["ac"] : []), ...(CRITICAL_FEATURES[name] ? ["critical"] : [])];
/** "add the superiority die to the damage roll": the row of these dice says it. */
const namesDie = (value, {classDice}) => classDice.some(({name}) => / dice$/i.test(name) && lc(String(value)).includes(lc(name).replace(/dice$/, "die")));

/** The names of the features with the groups that the sheet has from them: name -> Set. */
function knownGroups (sheet, effects) {
	const known = new Map();
	const add = (name, words) => {
		const groups = known.get(plainName(name)) || new Set();
		for (const group of words.map(groupOf)) if (group) groups.add(group);
		// Such a rule changes the roll, the damage or the ability of an attack.
		if (words.includes("attackBoost")) ["attack", "damage"].forEach(group => groups.add(group));
		known.set(plainName(name), groups);
	};
	for (const {rule, named} of effects) add(named.name, Object.keys(rule).filter(field => rule[field]));
	for (const {name, gives, changes} of sheet.states || []) add(name, [...gives.map(({kind}) => kind), ...changes.map(({target}) => target)]);
	// "While you are in the form, you have resistance to fire damage" adds nothing to the same resistance from the same feature.
	const defenses = {resist: "resist", immune: "immune", conditionImmune: "immune"};
	for (const [kind, group] of Object.entries(defenses)) {
		for (const name of Object.values(sheet.defenseSources?.[kind] || {}).flat()) add(name, [group]);
	}
	// text-states.js and roll-hints.js read the advantage of most features.
	const hasMode = ({kind, mode, roll}) => /advantage/.test(roll || mode || kind || "");
	for (const {name, mode} of sheet.rollMods || []) if (mode) add(name, ["rolls"]);
	for (const {name, gives, changes} of sheet.states || []) if ([...gives, ...changes].some(hasMode)) add(name, ["rolls"]);
	for (const note of sheet.rollNotes || []) add(note.name, hasMode(note) ? ["rolls"] : note.targets);
	for (const {name} of [...sheet.hitDamage, ...sheet.classDice]) add(name, ["damage"]);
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
		if (knownByName(plainName(name)).includes(groupOf(targets[0])) || (kind === "gets" && namesDie(value, sheet))) return false;
		return !(mode && sheet.speed[mode]) && !(sheet.rollNotes || []).some(isSame) && !targets.every(target => groups?.has(groupOf(target)));
	};
	const knowsTwice = name => (sheet.rollNotes || []).some(note => note.name === name && ["twice", "doubled"].includes(note.kind));
	const notes = named.filter(({name}) => !withOptions.has(plainName(name)) && !isInClassTable(name)).flatMap(({name, entries, feature}) => {
		const own = momentBonusesIn(entries, aboutFeature(feature, sheet)).filter(note => isNew(name, note)).map(note => ({...note}));
		// One speed for a moment has one note.
		const isOther = ({targets: [target]}) => !own.some(note => groupOf(note.targets[0]) === target || note.targets[0] === target)
			&& !(target === "proficiency" && (givesProficiency(feature) || own.some(({kind}) => kind === "doubled") || knowsTwice(name)));
		// The player picks the weapon that has the bonus (collect/states.js).
		const isOfWeapon = ({targets: [target]}) => ["attack", "damage"].includes(target) && Boolean(pickedWeaponBonus({entries}));
		const values = momentValuesIn(entries).filter(note => isNew(name, note) && isOther(note) && !isOfWeapon(note));
		// Only the sentences around the bonus say when it counts.
		for (const note of own.filter(one => one.isOpen)) {
			const {condition} = momentValuesIn(entries).find(({targets: [target]}) => target === groupOf(note.targets[0])) || {};
			if (condition) Object.assign(note, {condition, isOpen: undefined});
		}
		own.push(...values);
		return own.length > MAX_NOTES ? [] : own.map(note => ({name, ...note}));
	});
	const all = [...new Map([...(sheet.rollNotes || []), ...notes].map(note => [JSON.stringify(note), note])).values()];
	if (all.length) sheet.rollNotes = all;
}
