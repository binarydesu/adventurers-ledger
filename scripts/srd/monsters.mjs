// The monsters of the free rules in the 5etools format.
import {entriesOf} from "./markdown.mjs";
import {ACTION_NAMES, ACTION_TYPES, MONSTER_CORRECTIONS, MONSTER_NAMES, TEXT_CORRECTIONS} from "./monster-corrections.mjs";

const SIZES = {tiny: "T", small: "S", medium: "M", large: "L", huge: "H", gargantuan: "G"};
const ABILITIES = {str: "strength", dex: "dexterity", con: "constitution", int: "intelligence", wis: "wisdom", cha: "charisma"};
const SKILLS = [
	"acrobatics", "animal_handling", "arcana", "athletics", "deception", "history", "insight", "intimidation", "investigation", "medicine", "nature",
	"perception", "performance", "persuasion", "religion", "sleight_of_hand", "stealth", "survival",
];
const DAMAGE = {
	acid: "A", bludgeoning: "B", cold: "C", fire: "F", force: "O", lightning: "L", necrotic: "N", piercing: "P", poison: "I", psychic: "Y",
	radiant: "R", slashing: "S", thunder: "T",
};
const CONDITIONS = [
	"blinded", "charmed", "deafened", "frightened", "grappled", "incapacitated", "invisible", "paralyzed", "petrified", "poisoned", "prone",
	"restrained", "stunned", "unconscious",
];
const LANGUAGES = {
	Abyssal: "AB", Aquan: "AQ", Auran: "AU", Celestial: "CE", Common: "C", "Deep Speech": "DS", Draconic: "DR", Druidic: "DU", Dwarvish: "D",
	Elvish: "E", Giant: "GI", Gnomish: "G", Goblin: "GO", Halfling: "H", Ignan: "IG", Infernal: "I", Orc: "O", Primordial: "P", Sylvan: "S",
	Terran: "T", "Thieves' Cant": "TC", Undercommon: "U", telepathy: "TP",
};
const ENVIRONMENTS = {
	arctic: "arctic", caves: "underdark", underworld: "underdark", coast: "coastal", desert: "desert", forest: "forest", grassland: "grassland",
	hills: "hill", mountain: "mountain", swamp: "swamp", ocean: "underwater", "srd_plane-of-water": "underwater", urban: "urban", sewer: "urban",
};
const LISTS = {ACTION: "action", BONUS_ACTION: "bonus", REACTION: "reaction", LEGENDARY_ACTION: "legendary"};
const NAMES_OF_ABILITY = Object.fromEntries(Object.entries(ABILITIES).map(([short, name]) => [name, short]));

const signed = n => (n < 0 ? String(n) : `+${n}`);
const modifier = score => Math.floor((score - 10) / 2);
const some = (key, value) => (value && (Array.isArray(value) ? value.length : Object.keys(value).length) ? {[key]: value} : {});
const unique = list => [...new Set(list)];
const crOf = text => ({0.125: "1/8", 0.25: "1/4", 0.5: "1/2"}[Number(text)] || String(Number(text)));
const bonusOfCr = cr => Math.max(2, 2 + Math.floor((Number(cr) - 1) / 4));

/** "any chaotic alignment" */
const ALIGNMENTS = {
	"unaligned": ["U"], "any alignment": ["A"], "any non-good alignment": ["L", "NX", "C", "NY", "E"],
	"any non-lawful alignment": ["NX", "C", "G", "NY", "E"], "any chaotic alignment": ["C", "G", "NY", "E"],
	"any evil alignment": ["L", "NX", "C", "E"],
	"neutral good (50%) or neutral evil (50%)": [{alignment: ["N", "G"], chance: 50}, {alignment: ["N", "E"], chance: 50}],
};
const alignmentOf = text => ALIGNMENTS[text] || text.split(" ").map(word => word[0].toUpperCase());

function armorClass ({armor_class: ac, armor_detail: detail}, edition) {
	if (edition.year === "2024" || !detail) return [ac];
	const other = detail.match(/^(\d+) with _(.+)_$/);
	if (other) return [ac, {ac: Number(other[1]), condition: `with {@spell ${other[2]}}`, braces: true}];
	if (!/^\d/.test(detail)) return [{ac, from: detail.split(", ")}];
	return detail.split(/, (?=\d)/).map(part => {
		const [, value, from, condition] = part.match(/^(\d+)(?: \((.+?)\))?,? ?(.*)$/);
		return {ac: Number(value), ...(from ? {from: [from]} : {}), ...(condition ? {condition} : {})};
	});
}

const hitPoints = ({hit_points: average, hit_dice: dice}) => (dice ? {average, formula: dice.replace(/\s*([+-])\s*/, " $1 ")} : {special: String(average)});

function speedOf (row) {
	const ways = ["walk", "burrow", "climb", "fly", "swim"].filter(way => row[way]);
	const speed = Object.fromEntries(ways.map(way => [way, row[way]]));
	return {walk: 0, ...speed, ...(row.hover && speed.fly ? {fly: {number: speed.fly, condition: "(hover)"}, canHover: true} : {})};
}

/**
 * The 2024 rules give each saving throw. The 5etools format has only those with a bonus of their own. The source has 0
 * instead of nothing in the rows of some animals.
 */
function savesOf (row) {
	const own = Object.entries(ABILITIES).filter(
		([, name]) => row[`saving_throw_${name}`] && row[`saving_throw_${name}`] !== modifier(row[`ability_score_${name}`])
	);
	return Object.fromEntries(own.map(([short, name]) => [short, signed(row[`saving_throw_${name}`])]));
}
/** The source has 0 instead of nothing in the rows of some animals. */
const skillsOf = row => Object.fromEntries(SKILLS.filter(name => row[`skill_bonus_${name}`]).map(
	name => [name.replace(/_/g, " "), signed(row[`skill_bonus_${name}`])]
));

function sensesOf (row, year) {
	const names = ["blindsight", "darkvision", "tremorsense", "truesight"].filter(name => row[`${name}_range`]);
	return names.map(name => `${year === "2024" ? name[0].toUpperCase() + name.slice(1) : name} ${row[`${name}_range`]} ft.`);
}

/** "Giant Elk, understands Common and Sylvan but can't speak": what follows "understands" stays one entry. */
function languagesOf (text) {
	const [, known, understood = ""] = (text || "").replace(/, And /, ", and ").match(/^(.*?)((?:^|[,;] )understands .*)?$/i);
	return [...known.split(/[,;] (?![^(]*\))/), ...understood.replace(/^[,;] /, "").split(/[,;] (?=telepathy)/)].filter(Boolean);
}

/** "cold; bludgeoning, piercing, and slashing from nonmagical attacks": the second part holds only sometimes. */
function defenses (text, key) {
	return text.split("; ").filter(Boolean).flatMap(part => {
		const types = part.match(/[a-z]+/g).filter(word => DAMAGE[word]);
		const [, note] = part.match(/ (from .+)$/) || [];
		if (!types.length || part.startsWith("damage")) return [{special: part}];
		return note ? [{[key]: types, note, cond: true}] : types;
	});
}

// ---------------------------------------------------------------- texts with the marks of the 5etools format
const letters = {"Melee": "m", "Ranged": "r", "Melee or Ranged": "m,r"};
const oldLetters = {"Melee": "m", "Ranged": "r"};

/** "Melee Weapon Attack: +4 to hit" */
const oldAttacks = text => text
	.replace(
		/\b(Melee|Ranged|Melee or Ranged) (Weapon|Spell) Attack: ?\+?(\d+) to hit/g,
		(_, ways, kind, bonus) => `{@atk ${ways.split(" or ").map(way => oldLetters[way] + kind[0].toLowerCase()).join(",")}} {@hit ${bonus}} to hit`
	)
	.replace(/\bHit: /g, "{@h}").replace(/\+(\d+) to hit with/g, "{@hit $1} to hit with");

/** "Melee Attack Roll: +4, reach 5 ft. 5 (1d6 + 2) Slashing damage." and "Dexterity Saving Throw: DC 18" */
const newAttacks = text => text
	.replace(/(?<!\w)_(Trigger|Response)(?:––([^_]*))?:_ /g, (_, word, save) => `${word}: ${save ? `${save}: ` : ""}`).replace(/(?<!\w)_([^_]*):_ /g, "$1: ")
	.replace(
		/\b(Melee or Ranged|Melee|Ranged) Attack Roll: ?\+?(\d+)(.*?(?:ft|feet)\.(?! or range))(?: \((?!\d+d)[^)]*\))? ?/g,
		(_, ways, bonus, reach) => `{@atkr ${letters[ways]}} {@hit ${bonus}}${reach} {@h}`
	)
	.replace(
		/\b(\w+) Saving Throw: DC (\d+)/g,
		(all, name, dc) => (NAMES_OF_ABILITY[name.toLowerCase()] ? `{@actSave ${NAMES_OF_ABILITY[name.toLowerCase()]}} {@dc ${dc}}` : all)
	)
	.replace(
		/\bFailure or Success:/g, "{@actSaveSuccessOrFail}"
	).replace(/\bFailure:/g, "{@actSaveFail}").replace(/\bFirst Failure:?/g, "{@actSaveFail 1}").replace(/\bSecond Failure:?/g, "{@actSaveFail 2}").replace(
		/\bFailure by (\d+) or More:/g, "{@actSaveFailBy $1}"
	)
	.replace(/\bHitom ?(?=[A-Z])/g, "Hit or Miss: ").replace(/\bSuccess:/g, "{@actSaveSuccess}")
	.replace(/\bTrigger ?:/g, "{@actTrigger}").replace(/\bResponse:/g, "{@actResponse}").replace(/\+(\d+) to hit with/g, "{@hit $1} to hit with");

const attacksOf = (text, year) => (year === "2024" ? newAttacks(text) : oldAttacks(text));

function nameOf ({name, uses_type: uses, uses_param: count, limited_to_form: form, legendary_action_cost: cost}) {
	const plain = name.replace(/ \(Recharge (\d)-6\)/, " {@recharge $1}").replace(/ \(Recharge 6\)/, " {@recharge}").replace(
		/ \((\d)\/Day\)$/, (_, n) => ` (${n}/Day)`
	);
	const parts = [plain];
	if (form) parts.push(`(${form})`);
	if (uses === "PER_DAY" && !/\/Day/.test(name)) parts.push(`(${count}/Day)`);
	if (uses?.startsWith("RECHARGE") && !/Recharge/.test(name)) parts.push(count === 6 ? "{@recharge}" : `{@recharge ${count}}`);
	if (cost > 1) parts.push(`(Costs ${cost} Actions)`);
	return parts.join(" ");
}

// ---------------------------------------------------------------- spells
const spellList = (text, names) => text.replace(/[*_]/g, "").split(/,(?![^(]*\))/).map(part => part.trim()).filter(Boolean).map(part => {
	const [, name, more = ""] = part.match(/^(.+?)( \(.*\))?$/);
	return names.has(name.toLowerCase()) ? `{@spell ${names.get(name.toLowerCase())}}${more}` : part;
});

const SPELL_ROW = /^\s*(?:[*-] )?(cantrips \(at will\)|at will|\d\/day(?: each)?|\d\w\w level \([^)]*\)):\s*(.*)$/i;
/** The spells of a stat block: "Cantrips (at will)", "1st level (4 slots)", "3/day each". */
function spellRows (lines, names) {
	const out = {};
	for (const line of lines) {
		const [, head, list] = line.replace(/\*\*/g, "").match(SPELL_ROW) || [];
		if (!list) continue;
		const spells = spellList(list, names);
		const [, level, slots] = head.match(/^(\d)\w* level \((\d) .*slot/) || [];
		const [, uses] = head.match(/^(\d)\/day/i) || [];
		if (/^cantrips/i.test(head)) out.spells = {...out.spells, 0: {spells}};
		else if (level) out.spells = {...out.spells, [level]: {slots: Number(slots), spells}};
		else if (uses) out.daily = {...out.daily, [`${uses}${/each/i.test(head) || spells.length > 1 ? "e" : ""}`]: spells};
		else if (/^at will/i.test(head)) out.will = spells;
	}
	return out;
}

/** A trait or an action with a list of spells, in the form that the sheet of a monster needs. */
function castingOf (entry, names, mark, edition) {
	const lines = entry.desc.split("\n");
	const isRow = line => SPELL_ROW.test(line.replace(/\*\*/g, ""));
	const rows = spellRows(lines.filter(isRow), names);
	if (!Object.keys(rows).length) return null;
	const [, ability] = entry.desc.match(/(?:ability is|using) (\w+)/) || [];
	const before = lines.slice(0, lines.findIndex(isRow)).filter(Boolean);
	const after = lines.slice(lines.findLastIndex(isRow) + 1).filter(Boolean);
	return {
		name: nameOf(entry), type: "spellcasting", headerEntries: mark(before.map(line => attacksOf(line, edition.year))), ...rows,
		...some("footerEntries", mark(after)),
		...(NAMES_OF_ABILITY[ability?.toLowerCase()] ? {ability: NAMES_OF_ABILITY[ability.toLowerCase()]} : {}),
		...(LISTS[entry.action_type] ? {displayAs: LISTS[entry.action_type]} : {}),
	};
}

// ---------------------------------------------------------------- words for the filters
function filterWords (texts, senses, languages) {
	const all = texts.join(" ");
	const attacks = all.match(/\{@(?:atkr?|h)[^.]*\.[^{]*(?:\{@h\}[^.]*)?/g) || [];
	const hits = texts.filter(text => /\{@h\}|damage/.test(text)).join(" ");
	return {
		...some("damageTags", Object.keys(DAMAGE).filter(type => new RegExp(`\\)?\\}?\\)? ${type} damage`, "i").test(hits)).map(type => DAMAGE[type]).sort()),
		...some(
			"conditionInflict",
			CONDITIONS.filter(name => new RegExp(`(?:be|is|become|becomes|and|or|knocked|falls?|have the|has the) \\{@condition ${name}`, "i").test(all))
		),
		...some("senseTags", senses.map(sense => ({b: "B", d: "D", t: /^tru/i.test(sense) ? "U" : "T"})[sense[0].toLowerCase()])),
		...some("languageTags", Object.entries(LANGUAGES).filter(([name]) => languages.some(text => text.includes(name))).map(([, tag]) => tag)),
		...some("miscTags", [attacks.length && /@atkr? m/.test(all) && "MA", /@atkr? (?:m,)?r|,r/.test(all) && "RA"].filter(Boolean)),
	};
}

/** Puts right the numbers that the source has wrong: [[wrong, right]]. */
const corrected = (text, pairs = []) => pairs.reduce((out, [wrong, right]) => out.replace(wrong, right), text);

function monsterOf (row, edition, mark, names, older) {
	const {year} = edition;
	const {key} = row;
	const name = MONSTER_NAMES[year][row.name] || row.name;
	const rows = [
		...edition.children("CreatureTrait", key),
		...edition.children("CreatureAction", key).sort((a, b) => a.order_in_statblock - b.order_in_statblock),
	];
	const entries = rows.filter(entry => !/^Variant: /.test(entry.name)).map(entry => ({
		...entry, name: ACTION_NAMES[year][`${name}/${entry.name}`] || entry.name, desc: corrected(entry.desc, TEXT_CORRECTIONS[year][name]),
	}));
	const lists = {trait: [], action: [], bonus: [], reaction: [], legendary: []};
	const spellcasting = [];
	for (const entry of entries) {
		const casting = /spell/i.test(entry.name + entry.desc) && castingOf(entry, names, mark, edition);
		if (casting) {
			spellcasting.push(casting);
			continue;
		}
		const list = LISTS[ACTION_TYPES[`${name}/${entry.name}`] || entry.action_type] || "trait";
		lists[list].push({name: nameOf(entry), entries: mark(entriesOf(attacksOf(entry.desc, year)))});
	}
	const senses = sensesOf(row, year);
	const languages = languagesOf(row.languages_desc);
	const cr = crOf(row.challenge_rating);
	const dex = modifier(row.ability_score_dexterity);
	const initiative = Math.round((row.initiative_bonus - dex) / bonusOfCr(row.challenge_rating));
	const texts = Object.values(lists).flat().map(entry => JSON.stringify(entry.entries));
	const environments = row.environments.length ? row.environments : older?.environments || [];
	const made = {
		name, source: edition.monsters, [year === "2024" ? "srd52" : "srd"]: true,
		size: [SIZES[row.size]], type: row.type, alignment: alignmentOf(row.alignment),
		ac: armorClass(row, edition), hp: hitPoints(row), speed: speedOf(row),
		...(year === "2024" && initiative > 0 ? {initiative: {proficiency: initiative}} : {}),
		...Object.fromEntries(Object.entries(ABILITIES).map(([short, long]) => [short, row[`ability_score_${long}`]])),
		...some("save", savesOf(row)), ...some("skill", skillsOf(row)), ...some("senses", senses), passive: row.passive_perception,
		...some("vulnerable", defenses(row.damage_vulnerabilities_display, "vulnerable")),
		...some("resist", defenses(row.damage_resistances_display, "resist")),
		...some("immune", defenses(row.damage_immunities_display, "immune")),
		...some("conditionImmune", row.condition_immunities), ...some("languages", languages), cr,
		...some("spellcasting", spellcasting), ...Object.fromEntries(Object.entries(lists).filter(([, list]) => list.length)),
		...some("environment", unique(environments.map(place => ENVIRONMENTS[place]).filter(Boolean)).sort()), ...filterWords(texts, senses, languages),
		...MONSTER_CORRECTIONS[year][name],
	};
	return Object.fromEntries(Object.entries(made).filter(([, value]) => value !== null));
}

/** These rows are a second, incomplete copy of "Drow" and "Deep Gnome (Svirfneblin)". */
const DOUBLE_ROWS = new Set(["srd_elf-drow", "srd_gnome-deep-svirfneblin"]);
/** "Succubus/Incubus" is one stat block for two monsters. */
const twoOf = monster => monster.name.split("/").map(name => ({...monster, name}));

/** All monsters of one version. `before` is the older version, which says where a monster lives. */
export function monstersOf (edition, mark, before) {
	const tagOf = name => (edition.year === "2024" ? `${name}|${edition.player}` : name.toLowerCase());
	const names = new Map(edition.rows("Spell").map(({name}) => [name.toLowerCase(), tagOf(name)]));
	const old = new Map((before?.rows("Creature") || []).map(row => [row.name, row]));
	const rows = edition.rows("Creature").filter(row => !DOUBLE_ROWS.has(row.key));
	return rows.flatMap(row => twoOf(monsterOf(row, edition, mark, names, old.get(row.name)))).sort((a, b) => a.name.localeCompare(b.name, "en"));
}
