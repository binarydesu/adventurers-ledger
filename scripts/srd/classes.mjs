// The classes of the free rules in the 5etools format, each with one subclass and all features up to level 20.
// class-plans.mjs has what the texts of the source do not say in a form that a program can read.
import {CLASS_PLANS, FEATURE_NAMES, LATER_TEXTS} from "./class-plans.mjs";
import {CLASS_TEXTS} from "./class-texts.mjs";
import {equipmentOf} from "./starting-equipment.mjs";
import {withHeadings} from "./feature-texts.mjs";
import {entriesOf} from "./markdown.mjs";

const LEVELS = Array.from({length: 20}, (_, i) => i + 1);
const ABILITIES = {strength: "str", dexterity: "dex", constitution: "con", intelligence: "int", wisdom: "wis", charisma: "cha"};
const SKILLS = [
	"athletics", "acrobatics", "sleight of hand", "stealth", "arcana", "history", "investigation", "nature", "religion", "animal handling", "insight",
	"medicine", "perception", "survival", "deception", "intimidation", "performance", "persuasion",
];
const NUMBERS = {one: 1, two: 2, three: 3, four: 4};

/** The spell slots of a class with all spell levels, by class level. */
const FULL_SLOTS = [
	[2], [3], [4, 2], [4, 3], [4, 3, 2], [4, 3, 3], [4, 3, 3, 1], [4, 3, 3, 2], [4, 3, 3, 3, 1], [4, 3, 3, 3, 2], [4, 3, 3, 3, 2, 1],
	[4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1, 1], [4, 3, 3, 3, 2, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1, 1],
	[4, 3, 3, 3, 3, 1, 1, 1, 1], [4, 3, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 3, 2, 2, 1, 1],
];
/** Paladin and Ranger have the slots of half their level. Those of 2024 have slots at level 1 already. */
const SLOTS = {
	"full": level => [FULL_SLOTS[level - 1], 9],
	"1/2": level => [level < 2 ? [] : FULL_SLOTS[Math.ceil(level / 2) - 1], 5],
	"artificer": level => [FULL_SLOTS[Math.ceil(level / 2) - 1], 5],
};
const some = (key, list) => (list.length ? {[key]: list} : {});
const ordinal = n => `${n}${["st", "nd", "rd"][n - 1] || "th"}`;

function slotTable ({caster}, year) {
	if (!SLOTS[caster]) return [];
	const rows = LEVELS.map(level => {
		const [slots, columns] = SLOTS[caster](level);
		return Array.from({length: columns}, (_, i) => slots[i] || 0);
	});
	return [{
		title: "Spell Slots per Spell Level", colLabels: rows[0].map((_, i) => (year === "2024" ? String(i + 1) : ordinal(i + 1))),
		rowsSpellProgression: rows,
	}];
}

// ---------------------------------------------------------------- the class table
/** The names of the columns that the source has wrong, by the end of the key. */
const COLUMN_NAMES = {"druid_wild-shape-uses": "Wild Shape", "eldritch-invocation-count": "Invocations", "monk_unarmored-movement": "Unarmored Movement"};
/** The order of the columns in the table. Those without a place here come first. */
const COLUMN_ORDER = [
	"Rages", "Rage Damage", "Martial Arts", "Weapon Mastery", "Ki Points", "Focus Points", "Unarmored Movement", "Cantrips Known", "Cantrips",
	"Spells Known", "Prepared Spells", "Spell Slots", "Slot Level", "Invocations Known",
];
const NO_VALUE = {"Unarmored Movement": {type: "bonusSpeed", value: 0}};
function cellOf (name, text) {
	if (text == null) return NO_VALUE[name] || 0;
	const [, number, faces] = text.match(/^(\d*)d(\d+)$/i) || [];
	if (faces) return {type: "dice", toRoll: [{number: Number(number) || 1, faces: Number(faces)}], rollable: true};
	const [, feet] = text.match(/^\+(\d+) ft\.$/) || [];
	if (feet) return {type: "bonusSpeed", value: Number(feet)};
	if (/^\+\d+$/.test(text)) return {type: "bonus", value: Number(text)};
	return /^\d+$/.test(text) ? Number(text) : text;
}
/** {name of the column: [20 cells]} */
function columnsOf (edition, key) {
	const columns = new Map();
	for (const feature of edition.children("ClassFeature", key)) {
		const values = edition.children("ClassFeatureItem", feature.key).filter(item => item.column_value);
		if (!values.length || /SPELL_SLOTS|PROFICIENCY_BONUS/.test(feature.feature_type)) continue;
		const name = Object.entries(COLUMN_NAMES).find(([end]) => feature.key.endsWith(end))?.[1] || feature.name;
		const byLevel = new Map(values.map(item => [item.level, item.column_value]));
		columns.set(name, LEVELS.map(level => cellOf(name, byLevel.get(level))));
	}
	return new Map([...columns].sort(([a], [b]) => COLUMN_ORDER.indexOf(a) - COLUMN_ORDER.indexOf(b)));
}
const columnTable = columns => (
	columns.size ? [{colLabels: [...columns.keys()], rows: LEVELS.map((_, i) => [...columns.values()].map(cells => cells[i]))}] : []
);

// ---------------------------------------------------------------- proficiencies
const armorOf = kinds => ({armor: kinds, armorProficiencies: [Object.fromEntries(kinds.map(kind => [kind, true]))]});
const singular = name => name.trim().toLowerCase().replace(
	/^(?:clubs|daggers|darts|javelins|maces|quarterstaffs|scimitars|sickles|slings|spears|longswords|shortswords|rapiers|hand crossbows|light crossbows)$/,
	plural => plural.slice(0, -1)
);

function skillsOf (text) {
	const [, count] = text.match(/(\d|one|two|three|four)\b/i);
	const from = SKILLS.filter(skill => text.toLowerCase().includes(skill));
	return [{choose: {from: from.length ? from : SKILLS, count: Number(count) || NUMBERS[count.toLowerCase()]}}];
}
function toolsOf (text, link) {
	if (!text || text === "None") return {};
	if (/artisan's tools/i.test(text)) return {
		tools: ["one type of artisan's tools or one musical instrument"], toolProficiencies: [{anyArtisansTool: 1}, {anyMusicalInstrument: 1}],
	};
	if (/instruments/i.test(text)) return {tools: ["three musical instruments of your choice"], toolProficiencies: [{anyMusicalInstrument: 3}]};
	return {tools: [link(text)], toolProficiencies: [{[text.toLowerCase()]: true}]};
}
function weaponsOf (text, link) {
	const [, properties] = text.match(/Martial weapons that have the (.+) property/) || [];
	if (properties) {
		const words = properties.toLowerCase().split(" or ");
		return {
			weapons: ["simple", `Martial weapons that have the ${properties} property`],
			weaponProficiencies: [{simple: true, all: {fromFilter: `type=martial weapon|property=${words.join(";")}`}}],
		};
	}
	const kinds = ["simple", "martial"].filter(kind => new RegExp(`${kind}\\b.*weapons`, "i").test(text));
	const single = text.split(",").map(singular).filter(name => !name.includes("weapons"));
	return {weapons: [...kinds, ...single.map(link)]};
}
function armorKinds (text) {
	if (/all armor/i.test(text)) return ["light", "medium", "heavy", "shield"];
	return ["light", "medium", "heavy", "shield"].filter(kind => new RegExp(kind, "i").test(text));
}

/** The core traits of a class as {name of the trait: text}. 2014 has them as a list, 2024 as a table. */
function traitsOf (edition, key) {
	const all = edition.children("ClassFeature", key);
	if (edition.year === "2014") {
		const text = all.find(({name}) => name === "Proficiencies").desc;
		return Object.fromEntries([...text.matchAll(/\*\*(.+?):\*\* *(.*)/g)].map(([, name, value]) => [name, value.trim()]));
	}
	const text = all.find(({feature_type: type, desc}) => type === "CORE_TRAITS_TABLE" && desc.includes("Hit Point Die")).desc;
	return Object.fromEntries([...text.matchAll(/^\|([^|-][^|]*)\|(.*)\|$/gm)].map(
		([, name, value]) => [name, value.replace(/Ar (?=mor|rows|cane)/g, "Ar").replace("Na ture", "Nature").replace("In sight", "Insight")]
	));
}

const primaryOf = text => (text.includes(" or ") ? text.split(" or ").map(name => ({[ABILITIES[name.toLowerCase()]]: true})) : [
	Object.fromEntries(text.split(" and ").map(name => [ABILITIES[name.toLowerCase()], true])),
]);
const abilitiesIn = text => Object.entries(ABILITIES).filter(([name]) => text.toLowerCase().includes(name)).map(([, short]) => short);

function gainsOf ({gains, needs}, ownSkills, link) {
	const {skills = 0, instruments = 0, tools = [], weapons = [], armor = []} = gains;
	const gained = {
		...(skills ? {skills: [{choose: {from: gains.ownSkills ? ownSkills : SKILLS, count: skills}}]} : {}),
		...some("weapons", weapons.map(name => (["simple", "martial"].includes(name) ? name : link(name)))),
		...(instruments ? {tools: ["one musical instrument of your choice"], toolProficiencies: [{anyMusicalInstrument: 1}]} : {}),
		...(tools.length ? {tools: tools.map(link), toolProficiencies: [Object.fromEntries(tools.map(name => [name, true]))]} : {}),
		...(armor.length ? armorOf(armor) : {}),
	};
	return {...(needs ? {requirements: needs} : {}), ...(Object.keys(gained).length ? {proficienciesGained: gained} : {})};
}

// ---------------------------------------------------------------- features
/** Finds the text of a feature: "Brutal Critical (2 dice)" is a part of the text "Brutal Critical". */
function textsOf (edition, key) {
	const texts = new Map();
	for (const feature of edition.children("ClassFeature", key)) {
		if (feature.desc === "[Column data]" || /SPELL_LIST|CORE_TRAITS/.test(feature.feature_type)) continue;
		const name = FEATURE_NAMES[edition.year][feature.name] || feature.name.replace(/ Subclasses$/, " Subclass");
		texts.set(name, withHeadings(feature.desc));
	}
	const {features, more} = CLASS_TEXTS[edition.year];
	for (const [name, text] of Object.entries(features[key] || {})) texts.set(name, text);
	for (const [name, text] of Object.entries(more[key] || {})) texts.set(name, `${texts.get(name)}\n\n${text}`);
	return texts;
}

/** "**Spell save DC** = 8 + your proficiency bonus + your Charisma modifier" is an entry of its own, and the app calculates it. */
const FORMULA = /^\**(\w+) (save DC|attack modifier)[*\s=8+]+your proficiency bonus \+ your (\w+) modifier\s*$/i;
function formulaOf (entry) {
	const text = typeof entry === "string" ? entry : `${entry.name} ${entry.entries?.[0]}`; // the bold words look like the name of a part
	const [, name, kind, ability] = text.match(FORMULA) || [];
	if (name) return {type: /DC/.test(kind) ? "abilityDc" : "abilityAttackMod", name, attributes: [ability.slice(0, 3).toLowerCase()]};
	return entry?.entries ? {...entry, entries: entry.entries.map(formulaOf)} : entry;
}
/** The app reads from these links that Weapon Mastery of a Barbarian allows melee weapons only. */
const MELEE_LINKS = "{@filter Simple|items|type=simple weapon;melee weapon=sand} or {@filter Martial Melee weapons|items|type=martial weapon;melee weapon=sand}";

const featureEntries = text => entriesOf(text.replace("Simple or Martial Melee weapons", MELEE_LINKS)).map(formulaOf);

const isPart = (entry, name) => entry?.type === "entries" && entry.name === name;
/** Lines behind a named part belong to it, for example the second paragraph of "Sacred Weapon". */
function gathered (entries, names) {
	const out = [];
	for (const entry of entries) {
		const last = out.at(-1);
		if (typeof entry === "string" && names.some(name => isPart(last, name))) last.entries.push(entry);
		else out.push(entry);
	}
	return out;
}

/**
 * Takes the parts of a text that are features of their own out of it: {entries, own: [{name, entries}]}. `refOf` makes
 * the link that stays in the text.
 */
function splitParts (all, {parts = [], choices = [], options = null}, refOf) {
	const names = [...parts, ...choices];
	if (options) return {
		entries: [
			...all.filter(entry => entry?.type !== "entries"),
			{
				type: "options", count: options.count,
				entries: options.names.map(name => ({type: "refOptionalfeature", optionalfeature: `${name}|${options.source}`})),
			},
		],
		own: [],
	};
	if (!names.length) return {entries: all, own: []};
	const entries = gathered(all, names);
	const own = names.map(name => entries.find(entry => isPart(entry, name)) || {name, entries: []});
	const missing = own.filter(({entries: list}) => !list.length).map(({name}) => name);
	if (missing.length) throw new Error(`No text for ${missing.join(", ")}`);
	const rest = entries.filter(entry => !names.some(name => isPart(entry, name)));
	const refs = names.map(refOf);
	return {entries: [...rest, ...(choices.length ? [{type: "options", count: 1, entries: refs}] : refs)], own};
}

/** Builds one class with its features. */
function classOf (row, edition, mark, tools, options) {
	const {year, player: source, edition: rules} = edition;
	const plan = CLASS_PLANS[year][row.name];
	const free = {[year === "2024" ? "srd52" : "srd"]: true};
	const {link} = tools;
	const className = row.name;
	const texts = textsOf(edition, row.key);
	const traits = traitsOf(edition, row.key);
	const columns = columnsOf(edition, row.key);
	const later = LATER_TEXTS[year][className] || {};
	const number = name => columns.get(name)?.map(cell => Number(cell) || 0);
	const isNew = year === "2024";
	const withSource = groups => JSON.parse(
		JSON.stringify(groups),
		(key, value) => (isNew && Array.isArray(value) ? value.map(spell => (typeof spell === "string" ? `${spell}|xphb` : spell)) : value)
	);
	const extra = ({additionalSpells, ...more} = {}) => ({...more, ...(additionalSpells ? {additionalSpells: withSource(additionalSpells)} : {})});
	const pointsOf = name => (plan.points?.[name] ? {consumes: plan.points[name]} : {});

	const seen = new Set();
	/** The entries of a feature at its level, and the parts that are features of their own. */
	function read (name, level, all, how, refOf) {
		const base = all.has(name) ? name : name.replace(/ \(.*\)$/, "");
		const isLater = seen.has(base);
		seen.add(base);
		const replaced = later[name] && (isLater || !all.has(base)) ? later[name](level) : null;
		if (replaced) return {entries: [replaced].flat(), own: []};
		if (!all.has(base)) throw new Error(`${className} ${year}: no text for the feature "${name}"`);
		return splitParts(featureEntries(all.get(base)), isLater ? {} : how(name), refOf);
	}
	const optionsOf = name => (
		plan.options?.[name] ? {
			source, count: name === "Metamagic" || name === "Metamagic Options" ? 2 : 1,
			names: options.filter(({featureType}) => featureType.includes(plan.options[name])).map(option => option.name),
		} : null
	);

	const classFeature = [];
	const classFeatures = [];
	const subclassTexts = /^(?:Subclass Feature|Path [Ff]eature|.+ feature)$/;
	for (const [level, names] of Object.entries(plan.features).map(([n, list]) => [Number(n), list.split("; ")])) {
		for (const starred of names) {
			const name = starred.replace("*", "");
			const uid = [name, className, source, level].join("|");
			classFeatures.push(starred.endsWith("*") ? {classFeature: uid, gainSubclassFeature: true} : uid);
			const make = (feature, entries) => ({
				name: feature, source, ...free, className, classSource: source, level, ...pointsOf(feature), entries: mark(entries),
			});
			if (subclassTexts.test(name)) {
				classFeature.push(make(
					name,
					[
						isNew ? "You gain a feature from your subclass." : `At ${ordinal(level)} level, you gain a feature from your ${plan.title === "Primal Path" ? "Path" : plan.title}.`,
					]
				));
				continue;
			}
			const how = feature => ({parts: plan.parts?.[feature], choices: plan.choices?.[feature], options: optionsOf(feature)});
			// "Expertise" of the Ranger in 2024 stands in "Deft Explorer" first, so each name counts for itself.
			// A character keeps the id of what it chose, so each id has the form of the 5etools data. "Divine Order" names the source twice.
			const twice = name === "Divine Order" ? [source] : [];
			const {entries, own} = read(
				name, level, texts, how, part => ({type: "refClassFeature", classFeature: [part, className, source, level, ...twice].join("|")})
			);
			classFeature.push(make(name, entries), ...own.map(part => make(part.name, part.entries)));
		}
	}

	const {subclass: sub} = plan;
	const subRow = edition.rows("CharacterClass").find(({subclass_of: of}) => of === row.key);
	const subTexts = textsOf(edition, subRow.key);
	const subLevels = Object.fromEntries(Object.entries(plan.features).filter(([, list]) => list.includes("*")).map(([level]) => [Number(level), []]));
	for (const feature of edition.children("ClassFeature", subRow.key)) {
		const name = FEATURE_NAMES[year][feature.name] || feature.name;
		const [first] = edition.children("ClassFeatureItem", feature.key).map(item => item.level).sort((a, b) => a - b);
		const level = Object.values(sub.with || {}).some(list => list.split("; ").includes(name)) ? sub.at : [...Object.keys(subLevels)].map(Number).findLast(
			n => n <= Math.max(first || sub.at, sub.at)
		);
		if (!/\(table\)$/.test(name)) subLevels[level].push(name);
	}
	const subclassFeature = [];
	const subclassFeatures = [];
	const end = [className, source, sub.shortName, source];
	const subMake = (name, level, entries) => ({
		name, source, ...free, className, classSource: source, subclassShortName: sub.shortName, subclassSource: source, level, ...pointsOf(name),
		entries: mark(entries),
	});
	const subHow = name => ({parts: sub.parts?.[name], choices: sub.choices?.[name]});
	const intro = CLASS_TEXTS[year].subclasses[subRow.key] ?? subRow.desc ?? "";
	for (const [level, found] of Object.entries(subLevels).map(([n, list]) => [Number(n), list])) {
		const names = sub.with?.[level]?.split("; ") || found;
		// The links of the 2014 rules leave the source out.
		const refOf = part => ({type: "refSubclassFeature", subclassFeature: [part, ...(isNew ? end : [className, "", sub.shortName, ""]), level].join("|")});
		const made = names.flatMap(name => {
			const {entries, own} = splitParts(featureEntries(subTexts.get(name)), subHow(name), refOf);
			if (!entries.length) throw new Error(`${className} ${year}: no text for "${name}"`);
			return [subMake(name, level, entries), ...own.map(part => subMake(part.name, level, part.entries))];
		});
		if (level === sub.at) {
			subclassFeature.push(subMake(sub.name, level, [...entriesOf(intro), ...names.map(refOf)]));
			subclassFeatures.push([sub.name, ...end, level].join("|"));
		} else {
			subclassFeatures.push(...names.map(name => [name, ...end, level].join("|")));
		}
		subclassFeature.push(...made);
	}

	const skills = skillsOf(traits.Skills || traits["Skill Proficiencies"]);
	const armor = armorKinds(traits.Armor || traits["Armor Training"]);
	const feats = isNew ? [...(plan.feats || []), {name: "Epic Boon", category: ["EB"], progression: {19: 1}}] : [];
	const made = {
		name: className, source, ...free, edition: rules, ...(isNew ? {primaryAbility: primaryOf(traits["Primary Ability"])} : {}),
		hd: {number: 1, faces: Number(row.hit_dice.slice(1))}, proficiency: abilitiesIn(traits["Saving Throws"] || traits["Saving Throw Proficiencies"]),
		...(plan.ability ? {spellcastingAbility: plan.ability, casterProgression: plan.caster} : {}),
		...(plan.prepares ? {preparedSpells: plan.prepares} : {}), ...(isNew && plan.caster ? {preparedSpellsProgression: number("Prepared Spells")} : {}),
		...(plan.change || (plan.prepares && className !== "Wizard") ? {preparedSpellsChange: plan.change || "restLong"} : {}),
		...(number("Cantrips Known") || number("Cantrips") ? {cantripProgression: number("Cantrips Known") || number("Cantrips")} : {}),
		...(plan.known ? {spellsKnownProgression: number("Spells Known")} : {}),
		...extra(plan.more), ...some("featProgression", feats), ...(plan.masteries ? {itemMasteries: true, itemMasteriesProgression: plan.masteries} : {}),
		startingProficiencies: {
			skills, ...weaponsOf(traits.Weapons || traits["Weapon Proficiencies"], link),
			...toolsOf(traits.Tools || traits["Tool Proficiencies"], link), ...(armor.length ? armorOf(armor) : {}),
		},
		startingEquipment: {
			additionalFromBackground: true,
			...equipmentOf(
				traits["Starting Equipment"] || edition.children("ClassFeature", row.key).find(({name}) => name === "Equipment").desc, edition, tools
			),
		},
		multiclassing: gainsOf(plan, skills[0].choose.from, link), ...some("classTableGroups", [...columnTable(columns), ...slotTable(plan, year)]),
		classFeatures, subclassTitle: plan.title,
	};
	const subclass = {
		name: sub.name, shortName: sub.shortName, source, className, classSource: source, ...free, edition: rules, ...extra(sub.more),
		subclassFeatures,
	};
	return {class: [made], subclass: [subclass], classFeature, subclassFeature};
}

/**
 * All classes of one version as {barbarian: {class, subclass, classFeature, subclassFeature}}. `tools` has the names of
 * the gear, see starting-equipment.mjs. `options` are the optional features, see class-options.mjs.
 */
export function classesOf (edition, mark, tools, options) {
	const rows = edition.rows("CharacterClass").filter(row => !row.subclass_of);
	return Object.fromEntries(rows.map(row => [row.name.toLowerCase(), classOf(row, edition, mark, tools, options)]));
}
