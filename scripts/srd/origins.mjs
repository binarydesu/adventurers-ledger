// The backgrounds and the feats of the free rules in the 5etools format. The texts come from the source, and what they
// mean for the sheet is in the plans below.
import {entriesOf} from "./markdown.mjs";
import {equipmentOf} from "./starting-equipment.mjs";

const ABILITIES = {strength: "str", dexterity: "dex", constitution: "con", intelligence: "int", wisdom: "wis", charisma: "cha"};
const ALL = Object.values(ABILITIES);
const ANY_MIND = {choose: ["int", "wis", "cha"]};
const lower = text => text.toLowerCase();
const item = (name, entries) => ({type: "item", name: `${name}:`, entries});
const freeOf = ({year}) => ({[year === "2024" ? "srd52" : "srd"]: true});

// --- Backgrounds ----------------------------------------------------------------------------------------------------

const proficienciesIn = text => [Object.fromEntries(text.split(/, | and /).map(name => [lower(name), true]))];
/** "Magic Initiate (Cleric)" is the feat "Magic Initiate; Cleric" in the data. */
const featId = name => lower(name).replace(/ \((\w+)\)$/, "; $1");

/** A background of the 2024 rules: three abilities, a feat, two skills, a tool and the equipment. */
function newBackground (edition, mark, tools, {name, key}) {
	const texts = Object.fromEntries(edition.children("BackgroundBenefit", key).map(({type, desc}) => [type, desc]));
	const abilities = lower(texts.ability_score).split(", ").map(word => ABILITIES[word]);
	const weighted = weights => ({choose: {weighted: {from: abilities, weights}}});
	const feat = texts.feat;
	const uid = `${featId(feat)}|${lower(edition.player)}`;
	const {defaultData} = equipmentOf(texts.equipment, edition, tools);
	const isGame = /gaming set/i.test(texts.tool_proficiency);
	return {
		name, source: edition.player, ...freeOf(edition), edition: edition.edition,
		ability: [weighted([2, 1]), weighted([1, 1, 1])], feats: [{[uid]: true}], skillProficiencies: proficienciesIn(texts.skill_proficiency),
		toolProficiencies: isGame ? [{anyGamingSet: 1}] : proficienciesIn(texts.tool_proficiency), startingEquipment: defaultData,
		entries: [{type: "list", style: "list-hang-notitle", items: mark([
			item("Ability Scores", [texts.ability_score]), item("Feat", [`{@feat ${featId(feat)}|${edition.player}|${feat}}`]),
			item("Skill Proficiencies", [texts.skill_proficiency]), item("Tool Proficiency", [texts.tool_proficiency]),
			item("Equipment", [texts.equipment]),
		])}],
	};
}

/** The one background of the 2014 rules, the acolyte. */
const OLD_EQUIPMENT = [
	{_: [
		{item: "holy symbol|phb", displayName: "holy symbol (a gift to you when you entered the priesthood)"},
		{special: "sticks of incense", quantity: 5}, {special: "vestments"}, "common clothes|phb", {item: "pouch|phb", containsValue: 1500},
	]},
	{a: [{item: "book|phb", displayName: "prayer book"}], b: [{special: "prayer wheel"}]},
];
function oldBackground (edition, mark, {name, key, desc}) {
	const texts = Object.fromEntries(edition.children("BackgroundBenefit", key).map(row => [row.name, row.desc]));
	return {
		name, source: edition.player, ...freeOf(edition), edition: edition.edition,
		skillProficiencies: proficienciesIn(texts["Skill Proficiencies"]), languageProficiencies: [{anyStandard: 2}], startingEquipment: OLD_EQUIPMENT,
		entries: mark([
			...entriesOf(desc),
			{type: "list", style: "list-hang-notitle", items: ["Skill Proficiencies", "Languages", "Equipment"].map(title => item(title, [texts[title]]))},
			{type: "entries", name: "Feature: Shelter of the Faithful", entries: entriesOf(texts["Shelter of the Faithful"]), data: {isFeature: true}},
			{type: "entries", name: "Suggested Characteristics", entries: entriesOf(texts["Suggested Characteristics"])},
		]),
	};
}

export const backgroundsOf = (edition, mark, tools) => edition.rows("Background").map(row => (
	edition.year === "2024" ? newBackground(edition, mark, tools, row) : oldBackground(edition, mark, row)
));

// --- Feats ----------------------------------------------------------------------------------------------------------

const CATEGORIES = {Origin: "O", General: "G", "Fighting Style": "FS", "Epic Boon": "EB"};
const boon = (...from) => ({ability: [{choose: {from: from.length ? from : ALL}, max: 30}]});
const spellsOfList = name => ({
	name: `${name} Spells`, ability: ANY_MIND, innate: {_: {daily: {1: [{choose: `level=1|class=${name}`}]}}},
	known: {_: [{choose: `level=0|class=${name}`, count: 2}]},
});
const SPELL_LISTS = ["Cleric", "Druid", "Wizard"];
const REPEATABLE = {repeatable: true, repeatableHidden: true};

const PLANS = {
	2014: {Grappler: {prerequisite: [{ability: [{str: 13}]}]}},
	2024: {
		"Ability Score Improvement": {
			prerequisite: [{level: 4}], ...REPEATABLE,
			ability: [{choose: {from: ALL, amount: 2}, hidden: true}, {choose: {from: ALL, count: 2}, hidden: true}],
		},
		Grappler: {prerequisite: [{level: 4, ability: [{str: 13}]}, {level: 4, ability: [{dex: 13}]}], ability: [{choose: {from: ["str", "dex"]}}]},
		"Magic Initiate": {...REPEATABLE, additionalSpells: SPELL_LISTS.map(spellsOfList)},
		Skilled: {...REPEATABLE, skillToolLanguageProficiencies: [{choose: [{from: ["anySkill", "anyTool"], count: 3}]}]},
		"Boon of Combat Prowess": boon(), "Boon of Dimensional Travel": boon(), "Boon of Fate": boon(),
		"Boon of Irresistible Offense": boon("str", "dex"), "Boon of Spell Recall": boon("int", "wis", "cha"),
		"Boon of the Night Spirit": boon(), "Boon of Truesight": {...boon(), senses: [{truesight: 60}]},
	},
};
const PREREQUISITES = {FS: [{feature: ["Fighting Style"]}], EB: [{level: 19}]};

/** The benefits of a feat. One with a name is a part, and the increase of an ability is in the field `ability`. */
function benefitsOf (edition, {key}) {
	return edition.children("FeatBenefit", key).filter(row => row.name !== "Ability Score Increase").flatMap(row => (
		row.name ? [{type: "entries", name: row.name.replace("Level One", "Level 1"), entries: entriesOf(row.desc)}] : entriesOf(row.desc)
	));
}

/** "Magic Initiate" has a version for each list of spells. A background gives one of them. */
function versionsOf (feat, mark) {
	return SPELL_LISTS.map(list => {
		const swap = (title, from, to) => ({
			mode: "replaceArr", replace: title,
			items: mark({type: "entries", name: title, entries: feat.entries.find(entry => entry.name === title).entries.map(text => text.replace(from, to))}),
		});
		return {
			name: `${feat.name}; ${list}`, source: feat.source,
			_mod: {entries: [
				swap("Two Cantrips", "Cleric, Druid, or Wizard spell list", `${list} spell list`),
				swap("Level 1 Spell", "the same list you selected for this feat's cantrips", `the ${list} spell list`),
			]},
			additionalSpells: [spellsOfList(list)],
		};
	});
}

function featOf (edition, mark, row) {
	const isNew = edition.year === "2024";
	const category = CATEGORIES[row.type];
	const benefits = benefitsOf(edition, row);
	const plan = {...(isNew && PREREQUISITES[category] ? {prerequisite: PREREQUISITES[category]} : {}), ...PLANS[edition.year][row.name]};
	const intro = row.desc ? [row.desc.trim()] : [];
	const entries = isNew ? [...intro, ...benefits] : [...intro, {type: "list", items: benefits}];
	const feat = {
		name: row.name, source: edition.player, ...freeOf(edition), edition: edition.edition, ...(isNew ? {category} : {}), ...plan,
		entries: mark(entries),
	};
	if (row.name === "Boon of Spell Recall") feat.prerequisite = [{level: 19, spellcasting2020: true}];
	return row.name === "Magic Initiate" ? {...feat, _versions: versionsOf({...feat, entries}, mark)} : feat;
}

export const featsOf = (edition, mark) => edition.rows("Feat").map(row => featOf(edition, mark, row));
