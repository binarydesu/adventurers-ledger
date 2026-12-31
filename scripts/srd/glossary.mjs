// The general rules that the sheet explains, in the 5etools format: conditions, states, diseases, actions, senses, skills
// and languages, and what the properties and the types of the gear mean.
import {entriesOf} from "./markdown.mjs";
import {GLOSSARY_2024} from "./glossary-texts.mjs";

const byName = (a, b) => a.name.localeCompare(b.name, "en");
const titleOf = key => key.split("-").map(word => (word === "of" ? word : word[0].toUpperCase() + word.slice(1))).join(" ");
const freeOf = ({year}) => ({[year === "2024" ? "srd52" : "srd"]: true});

// --- Texts of the 2014 rules ---------------------------------------------------------------------------------------

/** The rule of the source with this key, without its links ("srd:magic-missile"). */
function ruleOf (edition, key) {
	const {desc} = edition.rows("Rule").find(row => row.key === `${edition.prefix}${key}`);
	return desc.replace(/\bsrd:([a-z-]+)/g, (_, name) => name.replace(/-/g, " "));
}
/** One part of a rule: the text below a heading, or the paragraph that starts with a name, or what matches. */
function partOf (text, name) {
	if (name instanceof RegExp) return text.match(name)[0];
	const heading = text.match(new RegExp(`^#+ ${name}\\s*\\n([\\s\\S]*?)(?=^#|(?![\\s\\S]))`, "m"));
	return (heading || text.match(new RegExp(`\\*\\*${name}\\.?\\*\\*\\s*([^*]+)`)))[1];
}

/** [name, key of the rule, part of the rule]. */
const ACTIONS_2014 = [
	["Activate an Item", "magic-items_activating-an-item"], ["Attack", "actions-in-combat_attack"],
	["Cast a Spell", "actions-in-combat_cast-a-spell"], ["Dash", "actions-in-combat_dash"], ["Disengage", "actions-in-combat_disengage"],
	["Dodge", "actions-in-combat_dodge"], ["End Concentration", "spellcasting_duration", /You can end concentration at any time.*/],
	["Escape a Grapple", "attacking_grappling", "Escaping a Grapple"], ["Grapple", "attacking_grappling"], ["Help", "actions-in-combat_help"],
	["Hide", "actions-in-combat_hide"],
	["Opportunity Attack", "attacking_opportunity-attacks"], ["Other Activity", "combat-sequence_other-activities-on-your-turn"],
	["Ready", "actions-in-combat_ready"], ["Search", "actions-in-combat_search"], ["Shove", "attacking_shoving"],
	["Stabilize a Creature", "damage-and-healing_dropping-to-0-hit-points", "Stabilizing a Creature"],
	["Two-Weapon Fighting", "attacking_two-weapon-fighting"], ["Use an Object", "actions-in-combat_use-an-object"],
];
const ACTIONS_2024 = [
	"Attack", "Dash", "Disengage", "Dodge", "Help", "Hide", "Influence", "Magic", "Opportunity Attack", "Ready", "Search", "Study", "Utilize",
];
const OTHER_TIMES = {
	"Cast a Spell": "Varies", "End Concentration": "Free", "Other Activity": "Varies", "Opportunity Attack": {number: 1, unit: "reaction"},
	"Two-Weapon Fighting": {number: 1, unit: "bonus"},
};

function actionsOf (edition) {
	const texts = edition.year === "2024" ? ACTIONS_2024.map(name => [name, GLOSSARY_2024[name]]) : ACTIONS_2014.map(([name, key, part]) => [
		name, part ? partOf(ruleOf(edition, key), part) : ruleOf(edition, key),
	]);
	return texts.map(([name, text]) => ({name, time: [OTHER_TIMES[name] || {number: 1, unit: "action"}], text}));
}

function sensesOf (edition) {
	const names = ["Blindsight", "Darkvision", "Tremorsense", "Truesight"];
	const text = name => (name === "Tremorsense" ? partOf(ruleOf(edition, "monsters_senses"), name) : ruleOf(edition, `environment_${name.toLowerCase()}`));
	return names.map(name => ({name, text: edition.year === "2024" ? GLOSSARY_2024[name] : text(name)}));
}

function statesOf (edition) {
	if (edition.year === "2024") return ["Bloodied", "Concentration", "Surprised"].map(name => ({name, text: GLOSSARY_2024[name]}));
	return [{name: "Concentration", text: partOf(ruleOf(edition, "spellcasting_duration"), "Concentration")}];
}

/** In the 2024 rules, each effect of a condition has a name: "* Can't See. You can't see". */
const withNames = text => text.replace(/^\s*\*\s*([A-Z][^.]*)\. /gm, "\n**$1.** ").replace(/ (Unaware)\. /, "\n\n**$1.** ");
const conditionsOf = edition => edition.rows("ConditionDescription").map(({describes, desc}) => ({
	name: titleOf(describes), text: edition.year === "2024" ? withNames(desc) : desc,
}));

const SKILL_ABILITIES = {
	acrobatics: "dex", "animal-handling": "wis", arcana: "int", athletics: "str", deception: "cha", history: "int", insight: "wis",
	intimidation: "cha", investigation: "int", medicine: "wis", nature: "int", perception: "wis",
	performance: "cha", persuasion: "cha", religion: "int", "sleight-of-hand": "dex", stealth: "dex", survival: "wis",
};
const skillsOf = edition => edition.rows("SkillDescription").map(({describes, desc}) => ({
	name: titleOf(describes), ability: SKILL_ABILITIES[describes], text: desc,
}));

// --- Languages ------------------------------------------------------------------------------------------------------

/** The tables of the free rules. Druidic and Thieves' Cant are secret: only a class gives them. */
const LANGUAGES = {
	2014: {
		standard: ["Common", "Dwarvish", "Elvish", "Giant", "Gnomish", "Goblin", "Halfling", "Orc"],
		exotic: ["Abyssal", "Celestial", "Deep Speech", "Draconic", "Infernal", "Primordial", "Sylvan", "Undercommon"],
		secret: ["Druidic", "Thieves' Cant"],
	},
	2024: {
		standard: ["Common", "Common Sign Language", "Draconic", "Dwarvish", "Elvish", "Giant", "Gnomish", "Goblin", "Halfling", "Orc"],
		rare: ["Abyssal", "Celestial", "Deep Speech", "Druidic", "Infernal", "Primordial", "Sylvan", "Thieves' Cant", "Undercommon"],
	},
};
const languagesOf = edition => Object.entries(LANGUAGES[edition.year]).flatMap(([type, names]) => names.map(name => ({name, type})));

// --- Gear -----------------------------------------------------------------------------------------------------------

const PROPERTY_CODES = {
	ammunition: "A", finesse: "F", heavy: "H", light: "L", loading: "LD", reach: "R", special: "S", thrown: "T", "two-handed": "2H", versatile: "V",
};
const TYPE_NAMES = {
	player: {
		$C: "Treasure (Coinage)", A: "Ammunition", AT: "Artisan's Tools", FD: "Food and Drink", G: "Adventuring Gear", GS: "Gaming Set",
		HA: "Heavy Armor", INS: "Instrument", LA: "Light Armor", M: "Melee Weapon", MA: "Medium Armor", MNT: "Mount", OTH: "Other", P: "Potion",
		R: "Ranged Weapon", S: "Shield", SCF: "Spellcasting Focus", T: "Tool", TAH: "Tack and Harness", VEH: "Vehicle (Land)",
	},
	dm: {$: "Treasure", $A: "Treasure (Art Object)", $G: "Treasure (Gemstone)", GV: "Generic Variant", RD: "Rod", RG: "Ring", TG: "Trade Good", WD: "Wand"},
};
/** Types that one version has in the book of the players and the other one in the book of the DM. */
const MOVED_TYPES = {
	2014: {player: {TG: "Trade Good"}, dm: {SC: "Scroll", SHP: "Vehicle (Water)", AIR: "Vehicle (Air)"}},
	2024: {player: {SC: "Scroll", SHP: "Vehicle (Water)", AIR: "Vehicle (Air)"}, dm: {TB: "Trade Bar"}},
};

function typesOf (edition) {
	return ["player", "dm"].flatMap(book => Object.entries({...TYPE_NAMES[book], ...MOVED_TYPES[edition.year][book]}).map(
		([abbreviation, name]) => ({name, abbreviation, source: edition[book]})
	));
}
function propertiesOf (edition, mark) {
	return edition.rows("WeaponProperty").filter(row => row.type !== "Mastery" && PROPERTY_CODES[row.name.toLowerCase()]).map(({name, desc}) => ({
		abbreviation: PROPERTY_CODES[name.toLowerCase()], source: edition.player, entries: [{type: "entries", name, entries: mark(entriesOf(desc))}],
	}));
}
const masteriesOf = edition => edition.rows("WeaponProperty").filter(row => row.type === "Mastery").map(({name, desc}) => ({name, text: desc}));

// --- All of them ----------------------------------------------------------------------------------------------------

/** Entries that stand in another book of the 2014 rules. */
const OTHER_BOOKS = {"Activate an Item": "dm", Tremorsense: "monsters"};

/** The files of one version: {condition, status, disease, action, sense, skill, language, itemProperty, itemType, itemMastery}. */
export function glossaryOf (edition, mark) {
	const finish = source => ({text, ...entry}) => ({
		...entry, source: edition.year === "2014" && OTHER_BOOKS[entry.name] ? edition[OTHER_BOOKS[entry.name]] : source, ...freeOf(edition),
		...(text ? {entries: mark(entriesOf(text))} : {}),
	});
	const all = (list, source = edition.player) => list.map(finish(source)).sort(byName);
	const diseases = edition.year === "2024" ? [] : ["Cackle Fever", "Sewer Plague", "Sight Rot"].map(name => ({
		name, text: ruleOf(edition, `diseases_${name.toLowerCase().replace(" ", "-")}`),
	}));
	return {
		condition: all(conditionsOf(edition)), status: all(statesOf(edition)), disease: all(diseases, edition.dm), action: all(actionsOf(edition)),
		sense: all(sensesOf(edition)), skill: all(skillsOf(edition)), language: all(languagesOf(edition)),
		itemProperty: propertiesOf(edition, mark), itemType: typesOf(edition), itemMastery: all(masteriesOf(edition)),
	};
}
