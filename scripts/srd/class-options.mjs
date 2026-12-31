// The optional features of the free rules in the 5etools format: fighting styles, Metamagic, invocations and pact boons.
// The source has them as parts of the text of a class.
import {partsOf} from "./markdown.mjs";
import {withHeadings} from "./feature-texts.mjs";

/** The spells of an option: at will, once with a spell slot of the Warlock, or from a list. */
const AT_WILL = {
	2014: {
		"Armor of Shadows": "mage armor", "Ascendant Step": "levitate", "Beast Speech": "speak with animals", "Eldritch Sight": "detect magic",
		"Fiendish Vigor": "false life", "Mask of Many Faces": "disguise self", "Master of Myriad Forms": "alter self",
		"Misty Visions": "silent image", "Otherworldly Leap": "jump", "Visions of Distant Realms": "arcane eye",
		"Whispers of the Grave": "speak with dead",
	},
	2024: {
		"Armor of Shadows": "mage armor", "Ascendant Step": "levitate", "Fiendish Vigor": "false life", "Mask of Many Faces": "disguise self",
		"Master of Myriad Forms": "alter self", "Misty Visions": "silent image", "One with Shadows": "invisibility", "Otherworldly Leap": "jump",
		"Visions of Distant Realms": "arcane eye", "Whispers of the Grave": "speak with dead",
	},
};
const ONCE = {
	2014: {
		"Bewitching Whispers": "compulsion", "Chains of Carceri": "hold monster", "Dreadful Word": "confusion",
		"Minions of Chaos": "conjure elemental", "Mire the Mind": "slow", "Sculptor of Flesh": "polymorph", "Sign of Ill Omen": "bestow curse",
		"Thief of Five Fates": "bane",
	},
	2024: {"Gift of the Depths": "water breathing"},
};
const threeCantrips = {_: [{choose: "level=0", count: 3}]};
const familiar = {_: {ritual: ["find familiar"]}};
const SPECIAL = {
	2014: {
		"Book of Ancient Secrets": {additionalSpells: [{
			ability: "cha", innate: {_: {ritual: [{choose: "Components & Miscellaneous=ritual|level=1", count: 2}]}},
		}]},
		"Beguiling Influence": {skillProficiencies: [{deception: true, persuasion: true}]},
		"Pact of the Chain": {additionalSpells: [{ability: "cha", innate: familiar}]},
		"Pact of the Tome": {additionalSpells: [{ability: "cha", known: threeCantrips}]},
	},
	2024: {
		"Pact of the Chain": {additionalSpells: [{ability: "cha", innate: familiar}]},
		"Pact of the Tome": {additionalSpells: [{
			ability: "cha", known: threeCantrips, prepared: {_: [{choose: "level=1|components & miscellaneous=ritual", count: 2}]},
		}]},
		"Lessons of the First Ones": {featProgression: [{name: "Origin Feat", category: ["O"], progression: {"*": 1}}]},
		"Witch Sight": {senses: [{truesight: 30}]},
	},
};
/** The cost in sorcery points. 0: the text says it. */
const COSTS = {
	2014: {"Extended Spell": 1, "Heightened Spell": 3, "Quickened Spell": 2, "Twinned Spell": null},
	2024: {"Extended Spell": 1, "Heightened Spell": 2, "Quickened Spell": 2, "Seeking Spell": 1},
};

const withSource = (value, year) => (
	year === "2024" ? JSON.parse(
		JSON.stringify(value), (key, v) => (Array.isArray(v) ? v.map(x => (typeof x === "string" && key !== "category" ? `${x}|xphb` : x)) : v)
	) : value
);
function spellsOf (name, year) {
	if (AT_WILL[year][name]) return {additionalSpells: withSource([{innate: {_: [AT_WILL[year][name]]}}], year)};
	if (ONCE[year][name]) return {additionalSpells: withSource([{innate: {_: {daily: {"1e": [ONCE[year][name]]}}}}], year)};
	return withSource(SPECIAL[year][name] || {}, year);
}

/** "Prerequisite: Level 5+ Warlock, Pact of the Blade Invocation" */
function prerequisiteOf (text, {year, player}) {
	const found = {};
	const [, level] = text.match(/(\d+)(?:st|nd|rd|th) level/) || text.match(/Level (\d+)\+/) || [];
	const [, pact] = text.match(/Pact of the (\w+) feature/i) || [];
	const [, option] = text.match(/((?:Pact of the \w+|Thirsting Blade)) Invocation/i) || [];
	if (pact) found.pact = pact;
	if (/eldritch blast/i.test(text)) found.spell = ["eldritch blast#c"];
	if (/Cantrip That Deals Damage/i.test(text)) {
		const byAttack = /Attack Roll/i.test(text);
		const words = `Warlock Cantrip That Deals Damage${byAttack ? " via an Attack Roll" : ""}`;
		found.spell = [{choose: `level=0|class=Warlock${byAttack ? "|spell attack=m;r;o" : ""}`, entry: `a ${words}`, entrySummary: words}];
	}
	if (level) found.level = {level: Number(level), class: {name: "Warlock", ...(year === "2024" ? {source: player, visibleStats: true} : {})}};
	if (option) found.optionalfeature = [`${option.toLowerCase()}|${player.toLowerCase()}`];
	return Object.keys(found).length ? {prerequisite: [found]} : {};
}

/** "*Cost: 1 Sorcery Point*" stands in `consumes` too. */
const isPrerequisite = entry => typeof entry === "string" && /^[*_]*Prerequisite/i.test(entry);
/** In the source, "Subtle Spell" stands without a heading behind "Seeking Spell". */
const withSubtleSpell = text => text.replace(/\n\s*Subtle Spell\s*\n/, "\n\n### Subtle Spell\n\n");
/** Entries with a name inside an option, such as "Repeatable.", stay in it. */
function optionsIn (text) {
	const options = [];
	for (const block of withHeadings(withSubtleSpell(text)).split(/^### */m).slice(1)) {
		const [, name, rest] = block.match(/^\**(.+?)\**\s*\n([\s\S]*)$/);
		const entries = [...partsOf(rest)].flatMap(([part, list]) => (part ? [{type: "entries", name: part, entries: list}] : list));
		options.push({name, entries});
	}
	return options;
}

/** All optional features of one version. */
export function optionsOf (edition, mark) {
	const {year, player: source} = edition;
	const free = {[year === "2024" ? "srd52" : "srd"]: true};
	const made = new Map();
	const SOURCES = year === "2024" ? [["Metamagic Options", "MM"], ["Eldritch Invocation Options", "EI"]] : [
		["Fighting Style", "FS"], ["Metamagic", "MM"], ["Eldritch Invocation List", "EI"], ["Pact Boon", "PB"],
	];
	const styleOf = {Fighter: "FS:F", Paladin: "FS:P", Ranger: "FS:R"};
	for (const row of edition.rows("CharacterClass")) {
		for (const feature of edition.children("ClassFeature", row.key)) {
			const [, kind] = SOURCES.find(([name]) => name === feature.name) || [];
			if (!kind) continue;
			for (const {name, entries} of optionsIn(feature.desc)) {
				const type = kind === "FS" ? styleOf[row.name] : kind;
				if (made.has(name)) {
					made.get(name).featureType.push(type);
					continue;
				}
				const head = entries.find(isPrerequisite);
				const cost = COSTS[year][name];
				made.set(name, {
					name, source, ...free, featureType: [type], ...(head ? prerequisiteOf(head, edition) : {}),
					...(kind === "MM" ? {consumes: {name: "Sorcery Point", ...(cost ? {amount: cost} : {})}} : {}), ...spellsOf(name, year),
					entries: mark(entries.filter(entry => entry !== head)),
				});
			}
		}
	}
	return [...made.values()].sort((a, b) => a.name.localeCompare(b.name, "en"));
}
