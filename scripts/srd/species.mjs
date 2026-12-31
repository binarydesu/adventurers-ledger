// The species of the free rules in the 5etools format. The texts come from the source. What a text means for the numbers
// of the sheet is in the plans below. A choice inside a species, such as the lineage of an elf, is a version of it.
import {entriesOf} from "./markdown.mjs";

const ANY_MIND = {choose: ["int", "wis", "cha"]};
const DRAGONS = [
	["Black", "acid"], ["Blue", "lightning"], ["Brass", "fire"], ["Bronze", "lightning"], ["Copper", "acid"], ["Gold", "fire"], ["Green", "poison"],
	["Red", "fire"], ["Silver", "cold"], ["White", "cold"],
];
/** In the 2014 rules, the dragon also gives the form of the breath and the saving throw. */
const LINES = new Set(["Black", "Blue", "Brass", "Bronze", "Copper"]);
const BY_CONSTITUTION = new Set(["Green", "Silver", "White"]);

const oneOf = (...from) => [{choose: {from}}];
const weapons = (...names) => [Object.fromEntries(names.map(name => [`${name}|phb`, true]))];
/** Spells of a species: known from level 1, and one more at level 3 and 5, once per long rest. */
const magicOf = ({name, known, third, fifth, ability = ANY_MIND}) => ({
	...(name ? {name} : {}), ability, known: {1: known}, ...(third ? {innate: {3: {daily: {1: [third]}}, 5: {daily: {1: [fifth]}}}} : {}),
});
const cantrips = (...names) => names.map(name => `${name}|xphb#c`);
const cantripOfList = {_: [{choose: "level=0|class=Wizard"}]};

const LANGUAGE = {
	Dragonborn: {draconic: true}, Dwarf: {dwarvish: true}, Elf: {elvish: true}, Gnome: {gnomish: true}, "Half-Elf": {elvish: true, anyStandard: 1},
	"Half-Orc": {orc: true}, Halfling: {halfling: true}, Human: {anyStandard: 1}, Tiefling: {infernal: true},
};

/** The species of the 2014 rules: {fields, sub: {name of the source: {name, fields}}}. */
const PLANS_2014 = {
	Dragonborn: {size: ["M"], speed: 30, ability: [{str: 2, cha: 1}], age: {mature: 15, max: 80}, resist: oneOf("acid", "cold", "fire", "lightning", "poison")},
	Dwarf: {
		size: ["M"], speed: 25, ability: [{con: 2}], age: {mature: 50, max: 350}, darkvision: 60,
		toolProficiencies: oneOf("smith's tools", "brewer's supplies", "mason's tools"),
		weaponProficiencies: weapons("battleaxe", "handaxe", "light hammer", "warhammer"), resist: ["poison"],
	},
	Elf: {
		size: ["M"], speed: 30, ability: [{dex: 2}], age: {mature: 100, max: 750}, darkvision: 60, traitTags: ["Improved Resting"],
		skillProficiencies: [{perception: true}],
	},
	Gnome: {size: ["S"], speed: 25, ability: [{int: 2}], age: {mature: 40, max: 500}, darkvision: 60},
	"Half-Elf": {
		size: ["M"], speed: 30, ability: [{cha: 2, choose: {from: ["str", "dex", "con", "int", "wis"], count: 2}}], age: {mature: 20, max: 180},
		darkvision: 60, skillProficiencies: [{any: 2}],
	},
	"Half-Orc": {size: ["M"], speed: 30, ability: [{str: 2, con: 1}], age: {mature: 14, max: 75}, darkvision: 60, skillProficiencies: [{intimidation: true}]},
	Halfling: {size: ["S"], speed: 25, ability: [{dex: 2}], age: {mature: 20, max: 150}},
	Human: {size: ["M"], speed: 30, age: {mature: 18, max: 100}},
	Tiefling: {
		size: ["M"], speed: 30, ability: [{int: 1, cha: 2}], age: {mature: 18, max: 100}, darkvision: 60, resist: ["fire"],
		additionalSpells: [{innate: {3: {daily: {1: ["hellish rebuke#2"]}}, 5: {daily: {1: ["darkness"]}}}, ability: "cha", known: {1: ["thaumaturgy#c"]}}],
	},
};
const SUBRACES = {
	"Hill Dwarf": {name: "Hill", raceName: "Dwarf", ability: [{wis: 1}]},
	"High Elf": {
		name: "High", raceName: "Elf", speed: 30, ability: [{int: 1}], languageProficiencies: [{common: true, elvish: true, anyStandard: 1}],
		weaponProficiencies: weapons("longsword", "shortsword", "shortbow", "longbow"),
		additionalSpells: [{ability: "int", known: {1: cantripOfList}}], overwrite: {languageProficiencies: true},
	},
	"Rock Gnome": {name: "Rock", raceName: "Gnome", ability: [{con: 1}], toolProficiencies: [{"tinker's tools": true}]},
	Lightfoot: {name: "Lightfoot", raceName: "Halfling", ability: [{cha: 1}]},
};
/** A species without a subspecies has one without a name in the 5etools data. The one of the human gives the abilities. */
const NAMELESS = {Dragonborn: {}, "Half-Elf": {}, "Half-Orc": {}, Human: {ability: [{str: 1, dex: 1, con: 1, int: 1, wis: 1, cha: 1}]}, Tiefling: {}};

/** The species of the 2024 rules. `lineages` are the choices inside the trait with this name. */
const PLANS_2024 = {
	Dragonborn: {size: ["M"], speed: 30, darkvision: 60, resist: oneOf("acid", "lightning", "fire", "poison", "cold")},
	Dwarf: {size: ["M"], speed: 30, darkvision: 120, resist: ["poison"]},
	Elf: {size: ["M"], speed: 30, darkvision: 60, traitTags: ["Improved Resting"], skillProficiencies: oneOf("insight", "perception", "survival")},
	Gnome: {size: ["S"], speed: 30, darkvision: 60},
	Goliath: {size: ["M"], speed: 35, traitTags: ["Powerful Build"]},
	Halfling: {size: ["S"], speed: 30},
	Human: {size: ["S", "M"], speed: 30, feats: [{anyFromCategory: {category: ["O"], count: 1}}], skillProficiencies: [{any: 1}]},
	Orc: {size: ["M"], speed: 30, darkvision: 120},
	Tiefling: {size: ["S", "M"], speed: 30, darkvision: 60, resist: oneOf("poison", "necrotic", "fire")},
};
const LINEAGES = {
	Elf: {trait: "Elven Lineage", word: "Lineage", choices: [
		{name: "Drow", fields: {darkvision: 120}, known: cantrips("dancing lights"), third: "faerie fire|xphb", fifth: "darkness|xphb"},
		{name: "High Elf", known: cantripOfList, third: "detect magic|xphb", fifth: "misty step|xphb"},
		{name: "Wood Elf", fields: {speed: 35}, known: cantrips("druidcraft"), third: "longstrider|xphb", fifth: "pass without trace|xphb"},
	]},
	Gnome: {trait: "Gnomish Lineage", word: "Lineage", choices: [
		{name: "Forest Gnome", spells: {innate: {1: {daily: {pb: ["speak with animals|xphb"]}}}, ability: ANY_MIND, known: {1: cantrips("minor illusion")}}},
		{name: "Rock Gnome", known: cantrips("mending", "prestidigitation")},
	]},
	Goliath: {
		trait: "Giant Ancestry", word: "Ancestry",
		choices: ["Cloud", "Fire", "Frost", "Hill", "Stone", "Storm"].map(giant => ({name: `${giant} Giant`, short: giant})),
	},
	Tiefling: {trait: "Fiendish Legacy", word: "Legacy", choices: [
		{
			name: "Abyssal", fields: {resist: ["poison"]}, known: cantrips("thaumaturgy", "poison spray"), third: "ray of sickness|xphb",
			fifth: "hold person|xphb",
		},
		{
			name: "Chthonic", fields: {resist: ["necrotic"]}, known: cantrips("thaumaturgy", "chill touch"), third: "false life|xphb",
			fifth: "ray of enfeeblement|xphb",
		},
		{name: "Infernal", fields: {resist: ["fire"]}, known: cantrips("thaumaturgy", "fire bolt"), third: "hellish rebuke|xphb", fifth: "darkness|xphb"},
	]},
};

const part = (name, entries) => ({type: "entries", name, entries});
const replacing = (name, items) => ({mode: "replaceArr", replace: name, items});
const spellsOf = choice => choice.spells || (choice.known ? magicOf(choice) : null);

// --- The texts of a choice ------------------------------------------------------------------------------------------

/** The text of a lineage with a table: what its row says, in full sentences. */
function rowText (entries, name) {
	const table = entries.find(entry => entry?.type === "table");
	const [, first, third, fifth] = table.rows.find(row => row[0] === name);
	const [intro, later, ability] = entries.filter(entry => typeof entry === "string");
	const withSpells = later.replace(
		/^When you reach character levels 3 and 5, you learn a higher-level spell, as shown on the table\. You always have that spell prepared\./,
		`You learn ${third} at character level 3 and ${fifth} at character level 5. You always have these spells prepared.`
	)
		.replace("You can cast it once", "You can cast each of them once");
	return [`${intro.split(/ Choose a /)[0]} ${first}`, withSpells, ability].filter(Boolean);
}

/** The text of a lineage or an ancestry that stands as a part, or as an item of a list, below the text of the trait. */
function partText (entries, name) {
	const parts = entries.flatMap(entry => (entry?.type === "list" ? entry.items : [entry]));
	const own = parts.find(entry => entry?.name === name || entry?.name?.endsWith(`(${name})`));
	return own.type === "item" ? [
		entries[0].replace(
			/\. Choose one of the following benefits—a supernatural boon from your ancestry; you can use the chosen benefit/,
			", which gives you a supernatural boon. You can use it"
		),
		part(own.name.replace(/ \(.*$/, ""), own.entries),
	] : own.entries;
}

function lineagesOf (name, entries, source) {
	const {trait, word, choices} = LINEAGES[name];
	const ofTrait = entries.find(entry => entry.name === trait).entries;
	const hasTable = ofTrait.some(entry => entry?.type === "table");
	return choices.map(choice => {
		const text = part(`${trait} (${choice.short || choice.name})`, (hasTable ? rowText : partText)(ofTrait, choice.name));
		const changes = [replacing(trait, text)];
		if (choice.fields?.darkvision) changes.push(replacing(
			"Darkvision", part("Darkvision", [`You have Darkvision with a range of ${choice.fields.darkvision} feet.`])
		));
		const {name: _, ...spells} = spellsOf(choice) || {};
		return {
			name: `${name}; ${choice.name} ${word}`, source, _mod: {entries: changes}, ...choice.fields,
			...(spells.known ? {additionalSpells: [spells]} : {}),
		};
	});
}

/** The dragonborn has a version for each dragon. `{{damageType}}` and the other words stand for its values. */
function dragonsOf (entries, source, isNew) {
	const textOf = name => entries.find(entry => entry.name === name).entries;
	const swap = (list, changes) => list.map(text => changes.reduce((out, [from, to]) => out.replace(from, to), text));
	const breath = isNew ? swap(textOf("Breath Weapon"), [[/ damage of the type determined by your Draconic Ancestry trait/, " {{damageType}} damage"]])
		: swap(
			textOf("Breath Weapon"),
			[
				[
					/ destructive energy\. Your draconic ancestry determines the size, shape, and damage type of the exhalation\./,
					" destructive energy in a {{area}}.",
				],
				[/make a saving throw, the type of which is determined by your draconic ancestry\./, "make a {{savingThrow}} saving throw."],
				[/takes (.*?) damage on a failed/, "takes $1 {{damageType}} damage on a failed"],
			]
		);
	const resistance = isNew ? "You have Resistance to {{damageType}} damage." : "You have resistance to {{damageType}} damage.";
	return [{
		_abstract: {
			name: "Dragonborn ({{color}})", source,
			_mod: {entries: [
				{mode: "removeArr", names: "Draconic Ancestry"}, replacing("Breath Weapon", part("Breath Weapon", breath)),
				replacing("Damage Resistance", part("Damage Resistance", [resistance])),
			]},
		},
		_implementations: DRAGONS.map(([color, type]) => ({
			_variables: {
				color, damageType: isNew ? type[0].toUpperCase() + type.slice(1) : type,
				...(isNew ? {} : {
					area: LINES.has(color) ? "5-foot-wide, 30-foot-long line" : "15-foot cone",
					savingThrow: BY_CONSTITUTION.has(color) ? "Constitution" : "Dexterity",
				}),
			},
			resist: [type],
		})),
	}];
}

// --- The entries ----------------------------------------------------------------------------------------------------

/** What the fields say already, and what the app has no use for. The dwarf keeps "Speed", because of the heavy armor. */
const isShown = ({name, desc}) => !["Ability Score Increase", "Alignment"].includes(name) && !(name === "Speed" && !/heavy armor/.test(desc));

/** In a table of lineages, the names of the spells stand without italics. "Light" and "Darkness" are words of the language too. */
const isLineages = entry => entry?.type === "table" && / (?:Lineages|Legacies)$/.test(entry.caption);
const withItalics = entry => (
	isLineages(entry) ? {
		...entry,
		rows: entry.rows.map(([name, first, ...spells]) => [
			name, first.replace(/the ([A-Z][\w ]*?) cantrip/, "the *$1* cantrip"), ...spells.map(spell => `*${spell}*`),
		]),
	} : entry
);

/** What the source leaves out of a text. */
const MISSING = {"srd_dragonborn_breath-weapon": "After you use your breath weapon, you can't use it again until you complete a short or long rest."};
const fullText = ({key, desc}) => (MISSING[key] ? `${desc}\n\n${MISSING[key]}` : desc);

/** The traits of a species. The table of the dragons goes to the trait that names it. */
function traitsOf (edition, key) {
	const rows = edition.children("SpeciesTrait", key).filter(row => row.type !== "SIZE" && row.type !== "SPEED" && isShown(row));
	const table = rows.find(row => /^Draconic Ancestry Table$/i.test(row.name));
	return rows.filter(row => row !== table).map(row => part(
		row.name, [...entriesOf(fullText(row)).map(withItalics), ...(table && row.name === "Draconic Ancestry" ? entriesOf(table.desc) : [])]
	));
}

/** Marks the texts of a version and leaves its names and its changes as they are. */
function markVersion (version, mark) {
	const markMod = ({_mod, ...rest}) => ({
		...rest, _mod: {entries: _mod.entries.map(change => (change.items ? {...change, items: mark(change.items)} : change))},
	});
	return version._abstract ? {...version, _abstract: markMod(version._abstract)} : markMod(version);
}

function newSpecies (edition, mark) {
	return edition.rows("Species").map(({name, key}) => {
		const entries = traitsOf(edition, key);
		const size = edition.children("SpeciesTrait", key).find(row => row.type === "SIZE").desc.trim();
		const spells = LINEAGES[name]?.choices.map(choice => spellsOf(choice) && {name: choice.name, ...spellsOf(choice)}).filter(Boolean) || [];
		const versions = name === "Dragonborn" ? dragonsOf(entries, edition.player, true) : LINEAGES[name] ? lineagesOf(name, entries, edition.player) : [];
		return {
			name, source: edition.player, srd52: true, edition: edition.edition, creatureTypes: ["humanoid"], ...PLANS_2024[name],
			...(spells.length ? {additionalSpells: spells} : {}),
			sizeEntry: {type: "item", name: "Size:", entries: [size]}, entries: mark(entries),
			...(versions.length ? {_versions: versions.map(version => markVersion(version, mark))} : {}),
		};
	});
}

function oldSpecies (edition, mark) {
	const source = edition.player;
	const race = edition.rows("Species").filter(row => PLANS_2014[row.name]).map(({name, key}) => ({
		name, source, srd: true, edition: edition.edition, ...PLANS_2014[name], languageProficiencies: [{common: true, ...LANGUAGE[name]}],
		entries: mark(traitsOf(edition, key)),
	}));
	const named = edition.rows("Species").filter(row => SUBRACES[row.name]).map(({name, key}) => {
		const {name: short, raceName, ...fields} = SUBRACES[name];
		return {name: short, source, raceName, raceSource: source, srd: true, edition: edition.edition, ...fields, entries: mark(traitsOf(edition, key))};
	});
	const dragons = dragonsOf(traitsOf(edition, `${edition.prefix}dragonborn`), source, false).map(version => markVersion(version, mark));
	const nameless = Object.entries(NAMELESS).map(([raceName, fields]) => ({
		source, raceName, raceSource: source, srd: true, edition: edition.edition, ...fields,
		...(raceName === "Dragonborn" ? {_versions: dragons} : {}),
	}));
	return {race, subrace: [...named, ...nameless]};
}

/** The species and the subspecies of one version: {race, subrace}. */
export const speciesOf = (edition, mark) => (edition.year === "2024" ? {race: newSpecies(edition, mark), subrace: []} : oldSpecies(edition, mark));
