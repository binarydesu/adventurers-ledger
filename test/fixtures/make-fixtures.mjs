// Synthetic 5etools-format test data. All names and texts are invented for testing; no book content.
// writeFixtures(dir) creates <dir>/data/... with the files the app reads.

import fs from "node:fs/promises";
import path from "node:path";
import {druid2014, druidFeatures, companionMonsters} from "./companion-fixtures.mjs";
import {priest, priestSubclass, priestFeatures, priestSubclassFeatures, priestSpells, spellItems, longSpell} from "./spell-fixtures.mjs";
import {scrollItems} from "./scroll-fixtures.mjs";

const FULL_SLOTS = [
	[2, 0, 0, 0, 0, 0, 0, 0, 0], [3, 0, 0, 0, 0, 0, 0, 0, 0], [4, 2, 0, 0, 0, 0, 0, 0, 0], [4, 3, 0, 0, 0, 0, 0, 0, 0],
	[4, 3, 2, 0, 0, 0, 0, 0, 0], [4, 3, 3, 0, 0, 0, 0, 0, 0], [4, 3, 3, 1, 0, 0, 0, 0, 0], [4, 3, 3, 2, 0, 0, 0, 0, 0],
	[4, 3, 3, 3, 1, 0, 0, 0, 0], [4, 3, 3, 3, 2, 0, 0, 0, 0], [4, 3, 3, 3, 2, 1, 0, 0, 0], [4, 3, 3, 3, 2, 1, 0, 0, 0],
	[4, 3, 3, 3, 2, 1, 1, 0, 0], [4, 3, 3, 3, 2, 1, 1, 0, 0], [4, 3, 3, 3, 2, 1, 1, 1, 0], [4, 3, 3, 3, 2, 1, 1, 1, 0],
	[4, 3, 3, 3, 2, 1, 1, 1, 1], [4, 3, 3, 3, 3, 1, 1, 1, 1], [4, 3, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 3, 2, 2, 1, 1],
];
const ALL = ["str", "dex", "con", "int", "wis", "cha"];
const feature = (name, cls, src, level, text, ...more) => ({name, source: src, className: cls, classSource: src, level, entries: [text || `Test feature ${name}.`, ...more]});
/** A roll table, and a table with a die that the app cannot read. */
const rollTable = {type: "table", caption: "Test Finds", colLabels: ["{@dice d4}", "Find"], rows: [["1-2", "A copper {@item test lantern|TST|lamp}"], [3, "A wet map"], [{type: "cell", roll: {exact: 4}}, "Nothing at all"]]};
const noRollTable = {type: "table", caption: "Test Gaps", colLabels: ["d4", "Gap"], rows: [["1", "One"], ["3-4", "Three"]]};

export const fighter = {
	name: "Fighter", source: "TST", edition: "one", hd: {number: 1, faces: 10}, proficiency: ["str", "con"],
	primaryAbility: [{str: true}, {dex: true}],
	startingProficiencies: {
		skills: [{choose: {from: ["acrobatics", "athletics", "history", "insight", "perception", "survival"], count: 2}}],
		weapons: ["simple", "martial"], armor: ["light", "medium", "heavy", "shield"],
		armorProficiencies: [{light: true, medium: true, heavy: true, shield: true}],
		weaponProficiencies: [{simple: true, martial: true}],
	},
	startingEquipment: {defaultData: [{A: [{item: "chain mail|tst"}, {item: "longsword|tst"}, {item: "shield|tst"}, {value: 500}], B: [{value: 15000}]}]},
	multiclassing: {requirements: {or: [{str: 13, dex: 13}]}, proficienciesGained: {armorProficiencies: [{light: true, medium: true, shield: true}], weaponProficiencies: [{martial: true}]}},
	featProgression: [{name: "Fighting Style", category: ["FS"], progression: {1: 1}}],
	itemMasteriesProgression: {1: 3, 4: 4},
	classTableGroups: [{colLabels: ["Second Wind"], rows: Array.from({length: 20}, (_, i) => [String(i < 3 ? 2 : i < 9 ? 3 : 4)])}],
	classFeatures: [
		"Second Wind|Fighter|TST|1", "Weapon Mastery|Fighter|TST|1", "Action Surge|Fighter|TST|2",
		{classFeature: "Fighter Subclass|Fighter|TST|3", gainSubclassFeature: true},
		"Ability Score Improvement|Fighter|TST|4", "Extra Attack|Fighter|TST|5",
	],
	subclassTitle: "Fighter Subclass",
};

export const wizard = {
	name: "Wizard", source: "TST", edition: "one", hd: {number: 1, faces: 6}, proficiency: ["int", "wis"],
	primaryAbility: [{int: true}], spellcastingAbility: "int", casterProgression: "full",
	startingProficiencies: {skills: [{choose: {from: ["arcana", "history", "insight", "investigation"], count: 2}}], weaponProficiencies: [{simple: true}]},
	cantripProgression: [3, 3, 3, 4, 4, 4, 4, 4, 4, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5],
	preparedSpellsProgression: [4, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 18, 19, 21, 22, 23, 24, 25],
	spellsKnownProgressionFixed: [6, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2],
	classTableGroups: [{title: "Spell Slots per Spell Level", colLabels: ["1", "2", "3", "4", "5", "6", "7", "8", "9"], rowsSpellProgression: FULL_SLOTS}],
	classFeatures: ["Spellcasting|Wizard|TST|1", "Arcane Recovery|Wizard|TST|1", "Ability Score Improvement|Wizard|TST|4"],
	startingEquipment: {defaultData: [{A: [{item: "dagger|tst"}, {item: "arcane focus|tst"}, {value: 500}], B: [{value: 5500}]}]},
	multiclassing: {requirements: {int: 13}},
};

export const barbarian2014 = {
	name: "Barbarian", source: "TS1", edition: "classic", hd: {number: 1, faces: 12}, proficiency: ["str", "con"],
	startingProficiencies: {skills: [{choose: {from: ["athletics", "intimidation", "nature", "perception", "survival"], count: 2}}], armorProficiencies: [{light: true, medium: true, shield: true}], weaponProficiencies: [{simple: true, martial: true}]},
	classTableGroups: [{colLabels: ["Rages", "Rage Damage"], rows: Array.from({length: 20}, (_, i) => [String(i < 2 ? 2 : i < 5 ? 3 : 4), {type: "bonus", value: 2}])}],
	classFeatures: ["Rage|Barbarian|TS1|1", "Unarmored Defense|Barbarian|TS1|1", "Ability Score Improvement|Barbarian|TS1|4", "Extra Attack|Barbarian|TS1|5", "Fast Movement|Barbarian|TS1|5"],
	startingEquipment: {defaultData: [{a: [{item: "longsword|tst"}], b: [{equipmentType: "weaponSimple"}]}, {_: [{item: "shield|tst"}]}]},
	multiclassing: {requirements: {str: 13}},
};

export function fixtureFiles () {
	const files = {};
	files["class/index.json"] = {fighter: "class-fighter.json", wizard: "class-wizard.json", barbarian: "class-barbarian.json", druid: "class-druid.json", priest: "class-priest.json"};
	files["class/class-fighter.json"] = {
		// "Brawler" reskins the Fighter for a setting book, like the World of Warcraft classes do.
		class: [fighter, {name: "Brawler", source: "TSW", reskinOf: ["Fighter|TST"], includeSubclassesFrom: ["Fighter|TST"], _copy: {name: "Fighter", source: "TST"}}],
		subclass: [{name: "Champion", shortName: "Champion", source: "TST", className: "Fighter", classSource: "TST", subclassFeatures: ["Champion|Fighter|TST|Champion|TST|3"]}, {name: "Spellblade", shortName: "Spellblade", source: "TST", className: "Fighter", classSource: "TST", subclassFeatures: [], additionalSpells: [{known: {3: [{choose: "level=1|class=Wizard"}]}, ability: "int"}]}],
		classFeature: ["Second Wind", "Weapon Mastery", "Action Surge", "Fighter Subclass", "Ability Score Improvement", "Extra Attack"].map((n, i) => feature(n, "Fighter", "TST", [1, 1, 2, 3, 4, 5][i],
			// One feature names its action, for the action list. Action Surge names none, so a player adds it by hand.
			n === "Second Wind" ? "Test feature Second Wind. As a {@variantrule Bonus Action|XPHB}, you catch your breath." : undefined, ...(n === "Extra Attack" ? [rollTable, noRollTable] : []))),
		subclassFeature: [{name: "Champion", source: "TST", className: "Fighter", classSource: "TST", subclassShortName: "Champion", subclassSource: "TST", level: 3, entries: ["Test subclass.", {type: "refSubclassFeature", subclassFeature: "Improved Critical|Fighter|TST|Champion|TST|3"}]}, {name: "Improved Critical", source: "TST", className: "Fighter", classSource: "TST", subclassShortName: "Champion", subclassSource: "TST", level: 3, entries: ["Crit on 19."]}],
	};
	files["class/class-wizard.json"] = {class: [wizard], classFeature: ["Spellcasting", "Arcane Recovery", "Ability Score Improvement"].map((n, i) => feature(n, "Wizard", "TST", [1, 1, 4][i]))};
	files["class/class-barbarian.json"] = {class: [barbarian2014], classFeature: ["Rage", "Unarmored Defense", "Ability Score Improvement", "Extra Attack", "Fast Movement"].map((n, i) => feature(n, "Barbarian", "TS1", [1, 1, 4, 5, 5][i]))};

	files["class/class-druid.json"] = {class: [druid2014], classFeature: druidFeatures};
	files["class/class-priest.json"] = {class: [priest], subclass: [priestSubclass], classFeature: priestFeatures, subclassFeature: priestSubclassFeatures};

	files["races.json"] = {
		race: [
			{name: "Testling", source: "TST", edition: "one", size: ["S", "M"], speed: 30, darkvision: 60, skillProficiencies: [{choose: {from: ["insight", "perception", "survival"]}}], feats: [{anyFromCategory: {category: ["O"], count: 1}}], entries: [{type: "entries", name: "Testling Grit", entries: ["You are hard to test."]}]},
			{name: "Oldling", source: "TS1", edition: "classic", size: ["M"], speed: 30, ability: [{dex: 2}], languageProficiencies: [{common: true, elvish: true}], entries: [{type: "entries", name: "Dwarven Toughness", entries: ["+1 HP per level."]}]},
			// A species that describes its variants twice: as versions, and as single options. An older book has it too.
			{name: "Forkling", source: "TST", edition: "one", size: ["M"], speed: 30, resist: [{choose: {from: ["fire", "cold"]}}],
				additionalSpells: [{name: "Ember", ability: "cha", known: {1: ["spark|tst#c"]}}, {name: "Frost", ability: "cha", known: {1: ["light|tst#c"]}}],
				entries: [{type: "entries", name: "Fork Legacy", entries: ["Choose a legacy."]}, {type: "entries", name: "Forked Tongue", entries: ["You speak twice."]}],
				_versions: [
					{name: "Forkling; Ember Legacy", source: "TST", resist: ["fire"], additionalSpells: [{ability: "cha", known: {1: ["spark|tst#c"]}}], _mod: {entries: {mode: "replaceArr", replace: "Fork Legacy", items: {type: "entries", name: "Fork Legacy (Ember)", entries: ["You resist fire."]}}}},
					{name: "Forkling; Frost Legacy", source: "TST", resist: ["cold"], additionalSpells: [{ability: "cha", known: {1: ["light|tst#c"]}}], _mod: {entries: {mode: "replaceArr", replace: "Fork Legacy", items: {type: "entries", name: "Fork Legacy (Frost)", entries: ["You resist cold."]}}}},
				]},
			{name: "Forkling", source: "TS1", reprintedAs: ["Forkling|TST"], size: ["M"], speed: 25, additionalSpells: [{innate: {_: {daily: {"1e": ["song of moss|zzz"]}}}}], entries: [{type: "entries", name: "Forked Tongue", entries: ["You speak twice."]}]},
		],
		subrace: [{name: "High", source: "TS1", raceName: "Oldling", raceSource: "TS1", ability: [{int: 1}], additionalSpells: [{known: {1: {_: [{choose: "level=0|class=Wizard"}]}}, ability: "int"}]}],
	};
	files["backgrounds.json"] = {background: [
		{name: "Sentinel", source: "TST", edition: "one", ability: [{choose: {weighted: {from: ["str", "con", "wis"], weights: [2, 1]}}}, {choose: {weighted: {from: ["str", "con", "wis"], weights: [1, 1, 1]}}}], feats: [{"alert|tst": true}], skillProficiencies: [{athletics: true, perception: true}], toolProficiencies: [{anyGamingSet: 1}], startingEquipment: [{A: [{item: "dagger|tst"}, {value: 1000}], B: [{value: 5000}]}], entries: ["A test background."]},
		{name: "Clerk", source: "TS1", edition: "classic", skillProficiencies: [{history: true, investigation: true}], languageProficiencies: [{anyStandard: 1}], entries: [{type: "entries", name: "Feature: Paperwork", entries: ["You know forms."]}]},
	]};
	files["feats.json"] = {feat: [
		{name: "Alert", source: "TST", category: "O", entries: ["Initiative bonus."]},
		{name: "Tough", source: "TST", category: "O", entries: ["More HP."]},
		{name: "Initiate", source: "TST", category: "O", optionalfeatureProgression: [{name: "Test Invocations", featureType: ["EI"], progression: {"*": 1}}], entries: ["Grants a Pool."]},
		{name: "Weapon Master", source: "TST", category: "O", entries: ["One more weapon mastery."]},
		{name: "Ability Score Improvement", source: "TST", category: "G", prerequisite: [{level: 4}], repeatable: true, ability: [{choose: {from: ALL, amount: 2}}, {choose: {from: ALL, count: 2}}], entries: ["Increase scores."]},
		{name: "Defense", source: "TST", category: "FS", prerequisite: [{other: "Fighting Style feature"}], entries: ["+1 AC in armor."]},
		{name: "Archery", source: "TST", category: "FS", entries: ["+2 ranged attack."]},
		{name: "Sturdy", source: "TS1", ability: [{con: 1}], entries: ["A 2014-style feat."]},
	]};
	files["optionalfeatures.json"] = {optionalfeature: [{name: "Test Invocation", source: "TST", featureType: ["EI"], entries: ["Test."]}]};
	files["spells/index.json"] = {tst: "spells-tst.json"};
	const spell = (name, level, school, extra = {}) => ({name, source: "TST", level, school, time: [{number: 1, unit: "action"}], range: {type: "point", distance: {type: "feet", amount: 60}}, components: {v: true, s: true}, duration: [{type: "instant"}], entries: [`Test spell ${name}.`], classes: {fromClassList: [{name: "Wizard", source: "TST"}]}, ...extra});
	files["spells/spells-tst.json"] = {spell: [
		spell("Spark", 0, "V", {spellAttack: ["R"], entries: ["Test spell Spark. It deals {@damage 1d10} fire damage."], scalingLevelDice: {label: "fire damage", scaling: {1: "1d10", 3: "2d10"}}}), spell("Glimmer", 0, "I"), spell("Chill", 0, "N"), spell("Mend Bit", 0, "T"),
		spell("Bolt", 1, "V"), spell("Shield Wall", 1, "A"), spell("Veil", 1, "I"), spell("Sleepiness", 1, "E"), spell("Leap", 1, "T", longSpell),
		spell("Burst", 2, "V", {savingThrow: ["dexterity"], entries: ["Test spell Burst. Each target takes {@damage 3d6} fire damage."], entriesHigherLevel: [{type: "entries", name: "Higher Test", entries: ["The damage increases by {@scaledamage 3d6|2-9|1d6}."]}]}), spell("Blur Test", 2, "I", {duration: [{type: "timed", duration: {type: "minute", amount: 1}, concentration: true}]}), spell("Fireflies", 3, "V"),
		// Enough first-level spells for the filter list (more than 12 options).
		...Array.from({length: 10}, (_, i) => spell(`Practice Spell ${String.fromCharCode(65 + i)}`, 1, "CDEAVITN"[i % 8], i % 3 === 0 ? {meta: {ritual: true}} : {})),
		...priestSpells.map(([name, level, school, extra]) => spell(name, level, school, {classes: {fromClassList: [{name: "Priest", source: "TST"}]}, ...extra})),
		// Names of the ready-made effects (SPELL_EFFECTS in curated.js), with made-up texts. No class has them.
		...["Bless", "Guidance", "Magic Weapon"].map((name, i) => spell(name, i ? 0 : 1, "A", {source: "XPHB", duration: [{type: "timed", duration: {type: "minute", amount: 1}, concentration: true}], classes: {}})),
	]};
	files["items-base.json"] = {
		baseitem: [
			{name: "Longsword", source: "TST", edition: "one", type: "M|TST", rarity: "none", weight: 3, value: 1500, weaponCategory: "martial", property: ["V|TST"], mastery: ["Sap|TST"], dmg1: "1d8", dmgType: "S", dmg2: "1d10", weapon: true},
			{name: "Dagger", source: "TST", edition: "one", type: "M|TST", rarity: "none", weight: 1, value: 200, weaponCategory: "simple", property: ["F|TST", "L|TST", "T|TST"], mastery: ["Nick|TST"], dmg1: "1d4", dmgType: "P", range: "20/60", weapon: true},
			{name: "Old Club", source: "TS1", edition: "classic", type: "M", rarity: "none", weight: 2, value: 10, weaponCategory: "simple", dmg1: "1d4", dmgType: "B", weapon: true},
			// One weapon that stands in the data once for each reload number.
			...[2, 3].map(reload => ({name: `Test Repeater (${reload})`, source: "TS1", edition: "classic", type: "R", rarity: "none", weight: 5, value: reload * 2500, weaponCategory: "simple", property: ["A", "2H"], range: "80/160", reload, dmg1: "1d8", dmgType: "P", weapon: true})),
			{name: "Longbow", source: "TST", edition: "one", type: "R|TST", rarity: "none", weight: 2, value: 5000, weaponCategory: "martial", property: ["A|TST", "H|TST", "2H|TST"], mastery: ["Slow|TST"], dmg1: "1d8", dmgType: "P", range: "150/600", weapon: true, ammoType: "test arrow|tst"},
			{name: "Test Arrow", source: "TST", edition: "one", type: "A|TST", rarity: "none", weight: 0.05, value: 5},
			{name: "Test Arrows (20)", source: "TST", edition: "one", type: "A|TST", rarity: "none", weight: 1, value: 100, packContents: [{item: "test arrow|tst", quantity: 20}]},
			{name: "Chain Mail", source: "TST", edition: "one", type: "HA|TST", rarity: "none", weight: 55, value: 7500, ac: 16, strength: "13", armor: true, stealth: true},
			{name: "Leather Armor", source: "TST", edition: "one", type: "LA|TST", rarity: "none", weight: 10, value: 1000, ac: 11, armor: true},
			{name: "Scale Mail", source: "TST", edition: "one", type: "MA|TST", rarity: "none", weight: 45, value: 5000, ac: 14, armor: true},
			{name: "Shield", source: "TST", edition: "one", type: "S|TST", rarity: "none", weight: 6, value: 1000, ac: 2},
			{name: "Dice Set", source: "TST", edition: "one", type: "GS|TST", rarity: "none", weight: 0, value: 10},
			{name: "Test Orb", source: "TST", edition: "one", type: "SCF|TST", scfType: "arcane", rarity: "none", weight: 3, value: 2000},
			{name: "Test Wand", source: "TST", edition: "one", type: "SCF|TST", scfType: "arcane", rarity: "none", weight: 1, value: 1000},
		],
		itemProperty: [{abbreviation: "V", source: "TST", entries: [{type: "entries", name: "Versatile", entries: ["Two hands."]}]}],
		itemMastery: [
			{name: "Sap", source: "TST", entries: ["Test mastery Sap. The target has Disadvantage on one attack before the start of your next turn."]},
			{name: "Slow", source: "TST", entries: ["Test mastery Slow. The target is slower until the start of your next turn."]},
			{name: "Test Mark", source: "XPHB", entries: ["Test mastery Mark. You have Advantage on one attack before the end of your next turn."]},
			{name: "Nick", source: "TST", entries: ["Test mastery Nick. The second attack belongs to the first one."]},
		],
		itemType: [{abbreviation: "M", source: "TST", name: "Melee Weapon"}],
	};
	files["items.json"] = {itemGroup: [{name: "Arcane Focus", source: "TST", type: "SCF|TST", rarity: "none", items: ["Test Orb|TST", "Test Wand|TST"], entries: ["A test focus."]}], item: [
		{name: "Test Dice Set", source: "TST", edition: "one", type: "GS|TST", rarity: "none", weight: 0, value: 100, entries: ["A set of dice for games of chance. You add your proficiency bonus when you play."]},
		{name: "Cloak of Testing", source: "TST", rarity: "uncommon", reqAttune: true, wondrous: true, bonusAc: "+1", bonusSavingThrow: "+1", entries: ["Test cloak."]},
		{name: "Potion of Test Healing", source: "TST", type: "P|TST", rarity: "common", weight: 0.5, entries: ["You regain {@dice 2d4 + 2} hit points when you drink this test potion."]},
		{name: "Belt of Test Strength", source: "TST", rarity: "rare", reqAttune: true, wondrous: true, ability: {static: {str: 21}}, entries: ["STR 21."]},
		// A pack, as the data lists what it holds.
		{name: "Test Pack", source: "TST", edition: "one", type: "G|TST", rarity: "none", weight: 12, value: 500, packContents: ["test backpack|tst", {item: "dagger|tst", quantity: 3}, {special: "ten feet of string"}], entries: ["A test pack."]},
		// Containers. The second one has contents without weight.
		{name: "Test Backpack", source: "TST", edition: "one", type: "G|TST", rarity: "none", weight: 5, value: 200, containerCapacity: {weight: [30]}},
		{name: "Test Sack of Holding", source: "TST", type: "G|TST", rarity: "rare", wondrous: true, weight: 15, containerCapacity: {weight: [500], weightless: true}, entries: ["A test sack."]},
		...spellItems,
		...scrollItems,
	]};
	files["magicvariants.json"] = {magicvariant: [{name: "+1 Weapon", type: "GV|TST", requires: [{weapon: true}], inherits: {namePrefix: "+1 ", source: "TST", rarity: "uncommon", bonusWeapon: "+1", entries: ["You have a {=bonusWeapon} bonus."]}}]};
	files["languages.json"] = {language: ["Common", "Elvish", "Dwarvish", "Halfling", "Orc"].map(n => ({name: n, source: "TST", type: "standard"})).concat([{name: "Draconic", source: "TST", type: "rare"}, {name: "Worldspeak", source: "TSW", type: "standard"}, {name: "Gelatinous", source: "TST"}, {name: "Hill Dialect", source: "TSW"}])};
	files["conditionsdiseases.json"] = {condition: [
		{name: "Poisoned", source: "TST", entries: ["Disadvantage."]},
		{name: "Test Wobble", source: "XPHB", entries: ["A test condition of the new rules."]},
		{name: "Old Test Wobble", source: "PHB", entries: ["A test condition of the old rules."]},
	], status: [], disease: []};
	files["skills.json"] = {skill: []};
	// The standard actions come from the core book of a ruleset, so these invented ones carry its id.
	files["actions.json"] = {action: [
		{name: "Test Sprint", source: "XPHB", time: [{number: 1, unit: "action"}], entries: ["A test action that everybody has."]},
		{name: "Test Swat", source: "XPHB", time: [{number: 1, unit: "reaction"}], entries: ["A test reaction that everybody has."]},
		{name: "Old Test Sprint", source: "PHB", time: [{number: 1, unit: "action"}], entries: ["A test action of the old rules."]},
		{name: "Test Wait", source: "XPHB", time: ["Free"], entries: ["No list has this one."]},
	]};
	files["senses.json"] = {sense: []};
	files["books.json"] = {book: [{id: "TST", name: "Test Rules (new)", group: "core", published: "2025-01-01"}, {id: "TS1", name: "Test Rules (old)", group: "core", published: "2015-01-01"}, {id: "TSW", name: "Test World", group: "setting", published: "2026-01-01"}]};
	files["adventures.json"] = {adventure: []};
	files["bestiary/index.json"] = {tst: "bestiary-tst.json"};
	files["bestiary/bestiary-tst.json"] = {monster: [
		{name: "Test Goblin", source: "TST", size: ["S"], type: "humanoid", ac: [15], hp: {average: 7, formula: "2d6"}, dex: 14, cr: "1/4", environment: ["forest", "hill"], treasure: ["any"], tokenHref: {type: "internal", path: "bestiary/tokens/TST/Test Goblin.png"},
			action: [{name: "Test Blade", entries: ["{@atk mw} {@hit 4} to hit, one target. {@h}5 ({@damage 1d6 + 2}) slashing damage."]}]},
		{name: "Test Dragon", source: "TST", size: ["H"], type: {type: "dragon"}, ac: [19], hp: {average: 256, formula: "19d12 + 133"}, dex: 10, cr: {cr: "17"}, initiative: {proficiency: 2}},
		...companionMonsters,
	]};
	// The tables of the encounter planner and the loot generator, with invented numbers. Only the captions and the ids of
	// the books are real, because the app finds the tables by them.
	const table = (caption, rows) => ({type: "table", caption, colLabels: [], rows});
	const levels = steps => Array.from({length: 20}, (_, i) => [String(i + 1), ...steps.map(n => (n * (i + 1)).toLocaleString("en-US"))]);
	const ratings = ["0", "1/8", "1/4", "1/2", ...Array.from({length: 20}, (_, i) => String(i + 1))];
	const bookOf = tables => ({data: [{type: "section", name: "Test chapter", entries: ["Text.", {type: "entries", entries: tables}]}]});
	files["book/book-xphb.json"] = bookOf([table("Character Advancement", Array.from({length: 20}, (_, i) => [String(i + 1), i ? (i * 1000).toLocaleString("en-US") : "0", `+${2 + Math.floor(i / 4)}`]))]);
	files["book/book-xdmg.json"] = bookOf([table("XP Budget per Character", levels([40, 80, 120])), table("Magic Items Awarded by Level", [["1\u20134", "4", "3", "2", "1", "0"], ["5\u201320", "5", "4", "3", "2", "1"]])]);
	files["book/book-dmg.json"] = bookOf([table("XP Thresholds by Character Level", levels([20, 40, 60, 80])), table("Encounter Multipliers", [["1", "\u00d71"], ["2", "\u00d71.5"], ["3-6", "\u00d72"], ["7 or more", "\u00d73"]])]);
	files["book/book-xmm.json"] = bookOf([table("Experience Points by Challenge Rating", ratings.map((cr, i) => [cr, i ? String(i * 20) : "0 or 5"]))]);
	const everyRoll = more => [{min: 1, max: 100, ...more}];
	files["loot.json"] = {
		individual: [{name: "Test pockets", source: "XDMG", crMin: 0, crMax: 4, table: everyRoll({coins: {sp: "1d2*7"}})}, {name: "Test pockets, high", source: "XDMG", crMin: 5, table: everyRoll({coins: {gp: "1d2*50"}})}],
		hoard: [{name: "Test hoard", source: "XDMG", crMin: 0, crMax: 4, coins: {gp: "1d2*100"}, table: everyRoll({magicItems: [{type: "randomByLevel", amount: "1d2+1"}]})}, {name: "Test hoard, high", source: "XDMG", crMin: 5, coins: {gp: "1d2*1000"}, table: everyRoll({magicItems: [{type: "randomByLevel", amount: "1d2"}]})}],
		gems: [{type: 10, source: "XDMG", table: ["{@item Test Gem|TST} (green)"]}],
		artObjects: [{type: 25, source: "XDMG", table: ["Test cup"]}],
		magicItems: [
			{type: "byLevel.1-4", source: "XDMG", table: everyRoll({choose: {fromMatching: {rarity: "rare"}}})},
			{type: "byLevel.5-10", source: "XDMG", table: everyRoll({choose: {fromMatching: {rarity: "uncommon"}}})},
			...["arcana", "implements", "relics"].map(theme => ({type: `${theme}.rare`, source: "XDMG", table: everyRoll({item: "{@item Test Sack of Holding|TST}"})})),
			{type: "armaments.rare", source: "XDMG", table: everyRoll({choose: {fromGeneric: ["+1 Weapon|TST"]}})},
			...["arcana", "armaments", "implements", "relics"].map(theme => ({type: `${theme}.uncommon`, source: "XDMG", table: everyRoll({item: "Test Lantern"})})),
		],
	};
	files["names.json"] = {name: [{name: "Testling", source: "TST", tables: [{option: "Female", table: [{min: 1, max: 1, result: "Ada"}, {min: 2, max: 2, result: "Bea"}]}, {option: "Male", table: [{min: 1, max: 2, result: "Cid"}]}, {option: "Family", table: [{min: 1, max: 2, result: "Testwood"}]}]}]};
	files["life.json"] = {lifeClass: [{name: "Fighter", source: "TST", reasons: ["I wanted to test things."]}], lifeBackground: [], lifeTrinket: ["a test trinket"]};
	files["fluff-races.json"] = {raceFluff: [
		{name: "Testling", source: "TST", images: [{type: "image", href: {type: "internal", path: "races/TST/Testling.png"}}]},
		{name: "Oldling", source: "TS1", images: [{type: "image", href: {type: "internal", path: "races/TS1/Oldling.png"}}]},
		{name: "Forkling", source: "TST", images: [{type: "image", href: {type: "internal", path: "races/TST/Forkling.png"}}, {type: "image", href: {type: "internal", path: "races/TST/Forkling2.png"}}]},
	]};
	return files;
}

// An 8×8 PNG. "Unused.png" exists on disk, but no data entry refers to it.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGM4YaOBFTEMLQkAdntLARs7+acAAAAASUVORK5CYII=", "base64");
export const FIXTURE_IMAGES = ["races/TST/Testling.png", "races/TST/Forkling.png", "races/TST/Forkling2.png", "races/TS1/Oldling.png", "races/TST/Unused.png", "bestiary/tokens/TST/Test Goblin.png"];

export async function writeFixtures (dir) {
	for (const [rel, data] of Object.entries(fixtureFiles())) {
		const full = path.join(dir, "data", rel);
		await fs.mkdir(path.dirname(full), {recursive: true});
		await fs.writeFile(full, JSON.stringify(data));
	}
	for (const rel of FIXTURE_IMAGES) {
		const full = path.join(dir, "img", rel);
		await fs.mkdir(path.dirname(full), {recursive: true});
		await fs.writeFile(full, PNG);
	}
	return dir;
}
