// All readers of texts behind one table, for the comparison of two commits and for the check of slow patterns.
import fs from "node:fs";
import path from "node:path";

const LEVELS = [1, 5, 11, 20];

/** The attacks of a character for the rows of the action list. */
const ATTACKS = [
	["longsword", "1d8+3", {versatile: "1d10+3", properties: ["V"]}],
	["glaive", "1d10+3", {reach: 10, properties: ["H", "R", "2H"]}],
	["dagger", "1d4+3", {range: "20/60", properties: ["F", "L", "T"], monk: true}],
	["shortbow", "1d6+2", {reach: null, range: "80/320", properties: ["2H"]}],
	["bite", "1d6+3", {natural: true, asStrike: true}],
	["claws", "1d4+3", {natural: true, asStrike: true}],
	["unarmed strike", "4", {unarmed: true, bonus: 3}],
].map(([name, damage, more]) => ({id: name, name, damage, damageType: "slashing", ability: "str", reach: 5, properties: [], ...more}));
const WEAPONS = new Set(["longsword", "glaive", "dagger", "shortbow"]);
const FACTS = {
	known: ATTACKS,
	mod: {str: 3, dex: 2, con: 1, int: 0, wis: 0, cha: 0},
	namesOf: ({name}) => (WEAPONS.has(name) ? [name] : []),
	isSimple: ({name}) => name === "dagger",
	isWeaponName: word => WEAPONS.has(word),
};
const DEFAULT_ATTUNEMENT = 3;
const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"];
const SCHOOLS = [..."ACDEVINT"];
const STYLE = {isArmored: false, hasEmptyHands: true};

/** What a row of the action list allows, with the attacks for both rules versions. */
const rowValues = (m, row) => ({
	type: row.type, name: row.name, attacks: ["2014", "2024"].map(ruleset => m.turnAttacks(row, {...FACTS, ruleset})), special: m.specialAttack(row, ATTACKS),
});

/** The features that the sheet names, because their attack has no row. An older commit can have fewer of these functions. */
const notes = (m, named) => ["limitedWeapons", "limitedCreations", "limitedStrikes"].map(name => m[name]?.(named, 20) || []);

/** How many items more than usual the features let the character attune to. An older commit reads them with another function. */
function attunementOf (m, named) {
	if (m.attunementLimit) return m.attunementLimit(named) - DEFAULT_ATTUNEMENT;
	return Math.max(0, ...named.flatMap(({entries}) => m.gearRules(entries)).map(({attuneTo = 0}) => attuneTo - DEFAULT_ATTUNEMENT));
}

/** For each reader that takes all features of a character, what it gives. `m` has the modules of `loadReaders`. */
export const GROUP_READERS = {
	"natural-weapons": (m, named) => LEVELS.map(level => m.naturalWeapons(named, level)),
	"better-strikes": (m, named) => LEVELS.map(level => m.betterStrikes(named, named[0].classes(level), STYLE, level)),
	"feature-weapons": (m, named, findItem) => m.featureWeapons(named, findItem),
	"text-uses": (m, named) => [...m.textUses(named).values()],
	"attack-notes": notes,
	"attunement": attunementOf,
	"class-spells": (m, named) => {
		const rituals = m.ritualRule("2014", named.map(({feature}) => feature));
		const halved = SCHOOLS.filter(school => m.copyCost({level: 1, school}, named, named[0].classKey).gp < m.COPY_PER_LEVEL.gp);
		return [rituals, m.prepareRule({preparedSpellsChange: "restLong"}, named) === "one", halved];
	},
};

/** A class of one level that gives only the text, for the reader of the sidekicks. */
function sidekickLevel (m, {name, entries}) {
	const cls = {name: "Helper", source: "HB", classFeatures: ["Gift|Helper|HB|1"], cantripProgression: [2]};
	const {notes: hints, decisions} = m.levelPlan({classFeatures: {get: () => ({name, level: 1, entries})}}, cls, 1);
	return [hints, decisions];
}

/** The effects of one text in the form of `featureEffects`. */
function effectsOf (m, one) {
	const rules = one.origin === "item" ? m.itemValues(one.feature).rules : m.criticalRules(one.entries);
	return rules.map(rule => ({rule, named: one}));
}

/** The dice of critical hits and the death save. In an older commit, these functions read the texts of the features themselves. */
function criticalValues (m, one) {
	if (!m.criticalExtras) return null;
	const given = m.criticalDiceOf ? [one] : effectsOf(m, one);
	const deathSave = m.deathSaveCritical(given);
	return [m.criticalExtras(given), deathSave.name && deathSave];
}

/** The armor class in a text. An older commit has two functions for it, and their results have other names. */
function armorInText (m, entries) {
	if (m.naturalArmor) return m.naturalArmor({entries}, true);
	const {ability, ...shell} = m.parseNaturalArmor(entries) || {};
	const {bonus, ...worn} = m.naturalArmorBonus(entries) || {};
	return {
		rules: bonus ? [{ac: bonus, ...worn}] : [],
		armorClass: shell.base ? {...shell, abilities: ability ? [ability] : [], shield: true} : null,
	};
}

/** A character with an armor and a heavy weapon that both give a disadvantage. */
const HARD_GEAR = ["LA", "MA", "HA"].map(type => ({entry: {equipped: true}, item: {name: "Armor", type, stealth: true, entries: []}}));
const HARD_WEAPON = {name: "Maul", type: "M", property: ["2H", "H"]};
/** Whether a text takes the disadvantage of each kind of armor and of a heavy weapon away. */
function gearValues (m, one) {
	const facts = {ruleset: "2014", size: "S", named: [one], effects: (m.gearRules?.(one.entries) || []).map(rule => ({rule, named: one}))};
	const prof = {armor: new Set(["light", "medium", "heavy"])};
	return [HARD_GEAR.map(row => m.armorMods({...facts, inventory: [row], prof}).ignored), !m.heavyMods(facts, HARD_WEAPON).length];
}

/** What a text gives in a Wild Shape form. An older commit has the armor class in a list of its own. */
function inForm (m, {entries}) {
	const {values = [], armorClasses = [], tempHp} = m.formValues({entries}) || {};
	const ways = armorClasses.map(({base, ability}) => ({armorClass: {base, abilities: [ability], shield: true}}));
	return [values.filter(one => !one.armorClass), [...ways, ...values.filter(one => one.armorClass)], tempHp];
}

const SOME_WEAPONS = {
	sourceById: new Map(),
	baseitems: new Map(["Dagger", "Longsword", "Quarterstaff"].map(name => [name, {name, source: "PHB", weaponCategory: "simple", dmg1: "1d4"}])),
};
const NO_BOOKS = {items: new Map(), sourceById: new Map()};

/** A character for the formulas in a text. */
const ABOUT = {classKey: null, feat: null, owner: {
	level: 11, pb: 4, hpMax: 80, scores: {str: 16}, mod: Object.fromEntries(ABILITIES.map(ability => [ability, 3])), classes: [], dice: [], raised: [], saveDcs: [], bonuses: [],
	casters: [],
}};

/** For each reader, what it gives for one text of `featureTexts`. */
export const READERS = {
	...Object.fromEntries(Object.entries(GROUP_READERS).map(([name, read]) => [name, (m, one, findItem) => read(m, [one], findItem)])),
	"weapon-options": (m, one) => m.weaponOptions(one),
	"text-grants": (m, one) => {
		const {times, ...grants} = m.textGrants(one.feature);
		return [grants, times > 1 ? times : null, m.fixedValues(one.feature)];
	},
	"states": (m, one) => m.readLasting(one, {names: ["Rage"], isClass: true}),
	"class-values": (m, {entries}) => [
		m.defensesInArmor({entries}), m.resistanceByKind({entries}), m.scoreIncreases({level: 20, entries}), m.maximumOverFixed(entries),
	],
	// An older commit can lack this module.
	"text-proficiencies": (m, one) => m.textProficiencies?.({...one.feature, className: one.classes(1)[0]?.cls.name}) ?? null,
	"critical-dice": criticalValues,
	"item-values": (m, one) => m.itemValues?.(one) ?? null,
	"roll-notes": (m, one) => (m.rollsOf ? m.allTexts(one.entries || []).flatMap(m.sentences).map(m.rollsOf).filter(Boolean) : null),
	"moment-values": (m, one) => m.momentValuesIn?.(one.entries) ?? null,
	"moment-amounts": (m, one) => m.momentAmountsIn?.(one.entries, ABOUT) ?? null,
	"moment-saves": (m, one) => (m.momentSavesIn ? [m.momentSavesIn(one.entries, ABOUT, "15"), m.usualDcIn(one.entries, ABOUT)] : null),
	"infused-items": (m, one) => m.infusedEntries?.(one.entries || [], 10) ?? null,
	"free-book-spells": (m, one) => m.freeBookSpells?.(one.entries) ?? null,
	"word-values": (m, one) => m.wordValuesIn?.(one.entries) ?? null,
	"roll-extras": (m, one) => m.rollExtrasIn?.(one.entries, ABOUT) ?? null,
	"later-dice": (m, one) => m.laterDice?.([one]) ?? null,
	"cast-levels": (m, one) => (m.castLevels ? [...m.castLevels(one.entries || [])] : null),
	"item-uses": (m, one) => m.itemUses?.(one.entries || []) ?? null,
	"item-scores": (m, one) => (m.scoresInText ? [m.scoresInText(one), m.chosenIncrease(one)] : null),
	"spell-list-picks": (m, one) => (m.traitSpellBlock ? [m.spellListPicks(one.entries || [], {slotLevel: 3}), m.traitSpellBlock(one.entries || [])] : null),
	"spell-holders": (m, one) => m.spellHolder?.(one) ?? null,
	"item-weapon-text": (m, one) => m.weaponInText?.(SOME_WEAPONS, one)?.base.name ?? null,
	"item-spell-numbers": (m, one) => m.itemSpellNumbers?.(one.entries || []) ?? null,
	"roll-hints": (m, one) => (m.rollHint ? m.allTexts(one.entries || []).flatMap(m.sentences).map(m.rollHint).filter(Boolean) : null),
	"armor-and-slots": (m, {feature: {entries = []}}) => [armorInText(m, entries), m.allowsSlots(entries) || null],
	"gear": gearValues,
	"wild-shape-values": inForm,
	"ability-maximum": (m, one) => ABILITIES.map(ability => m.abilityMaximum(one.entries, ability, 2)).map(max => (Number.isFinite(max) ? max : null)),
	"scrolls": (m, one) => Object.values(m.scrollNumbers(NO_BOOKS, "2014", one)),
	"sidekicks": (m, one) => sidekickLevel(m, one),
	"wild-shape": (m, one) => m.parseWildShapeTable(one.entries),
	"melee-mastery": (m, one) => m.meleeOnlyMastery(one),
	"mastery-rules": (m, one) => {
		const idx = {itemMasteries: new Map([["gift|xphb", one]])};
		const [{missDamage, save}] = m.masteryRules(idx, {mastery: ["Gift|XPHB"]}, {abilityMod: 3, pb: 2});
		return [missDamage, save, m.masteryEnd(one)];
	},
	"actions": (m, one) => m.featureActions([one.feature]).map(row => rowValues(m, row)),
};

/** For each reader of the text of a spell, what it gives. */
export const SPELL_READERS = {
	"spell-rolls": (m, spell) => [0, 2].map(higher => m.spellRolls(spell, {slotLevel: spell.level + higher, characterLevel: 11, abilityMod: 3, hitDice: {d8: 3}}).rolls),
};

const MODULES = [
	"natural-weapons", "better-strikes", "feature-weapons", "weapon-options", "text-uses", "text-grants", "mastery-rules", "actions", "turn-attacks",
	"natural-armor", "fixed-values", "moment-values", "moment-amounts", "moment-saves", "word-values", "roll-extras", "later-dice", "cast-levels", "item-uses", "item-score-picks", "spell-list-picks", "spell-holders", "infused-items", "free-book-spells", "roll-hints", "score-texts", "text-states", "spell-list", "scrolls", "items", "companions", "casting", "text-proficiencies", "critical-rolls", "text-criticals", "text-gear", "gear-rules", "form-values", "item-values", "item-weapon-text", "text-rolls", "feature-text",
].map(name => `shared/engine/${name}.js`);

/** The functions of the readers in the working copy or the older commit below `root`. */
export async function loadReaders (root) {
	// An older commit can lack a module.
	const files = [...MODULES, "shared/npc/sidekick.js"].map(file => path.join(root, file)).filter(file => fs.existsSync(file));
	return Object.assign({}, ...await Promise.all(files.map(file => import(file))));
}
