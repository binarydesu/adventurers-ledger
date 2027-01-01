// Synthetic data for the Spells tab: a caster that changes its prepared spells on a long rest, spells with
// different casting times, and items that give spells. All names, numbers and texts are invented.

const SLOTS = [
	[2, 0, 0, 0, 0, 0, 0, 0, 0], [3, 0, 0, 0, 0, 0, 0, 0, 0], [4, 2, 0, 0, 0, 0, 0, 0, 0], [4, 3, 0, 0, 0, 0, 0, 0, 0],
	[4, 3, 2, 0, 0, 0, 0, 0, 0], ...Array.from({length: 15}, () => [4, 3, 3, 0, 0, 0, 0, 0, 0]),
];

export const priest = {
	name: "Priest", source: "TST", edition: "one", hd: {number: 1, faces: 8}, proficiency: ["wis", "cha"],
	primaryAbility: [{wis: true}], spellcastingAbility: "wis", casterProgression: "full",
	startingProficiencies: {skills: [{choose: {from: ["history", "insight", "medicine", "religion"], count: 2}}], weaponProficiencies: [{simple: true}]},
	cantripProgression: Array(20).fill(2),
	preparedSpellsProgression: [4, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 18, 19, 21, 22, 23, 24, 25],
	preparedSpellsChange: "restLong",
	classTableGroups: [
		{title: "Spell Slots per Spell Level", colLabels: ["1", "2", "3", "4", "5", "6", "7", "8", "9"], rowsSpellProgression: SLOTS},
		{colLabels: ["Sneak Attack"], rows: Array.from({length: 20}, (_, i) => [{type: "dice", toRoll: [{number: Math.floor(i / 2) + 1, faces: 6}], rollable: true}])},
	],
	classFeatures: ["Spellcasting|Priest|TST|1", {classFeature: "Priest Subclass|Priest|TST|3", gainSubclassFeature: true}, "Ability Score Improvement|Priest|TST|4"],
	subclassTitle: "Priest Subclass",
	multiclassing: {requirements: {wis: 13}},
};

// The subclass names no spellcasting ability, as most real subclasses do. So the ability of the class counts.
export const priestSubclass = {
	name: "Dawn", shortName: "Dawn", source: "TST", className: "Priest", classSource: "TST",
	subclassFeatures: ["Dawn|Priest|TST|Dawn|TST|3"],
	additionalSpells: [{prepared: {3: ["holy flicker|tst#c", "bolt|tst", "burst|tst"]}, innate: {3: {daily: {"1": ["veil|tst"]}, will: ["parry ward|tst"]}}}],
};

export const priestFeatures = ["Spellcasting", "Priest Subclass", "Ability Score Improvement"].map((name, i) => ({
	name, source: "TST", className: "Priest", classSource: "TST", level: [1, 3, 4][i], entries: [`Test feature ${name}.`],
}));

export const priestSubclassFeatures = [{name: "Dawn", source: "TST", className: "Priest", classSource: "TST", subclassShortName: "Dawn", subclassSource: "TST", level: 3, entries: ["Test subclass.", "Once per turn when you hit a creature with a weapon attack, you can deal an extra {@damage 1d8} radiant damage."]}];

const time = (number, unit, extra = {}) => ({number, unit, ...extra});

/** [name, level, school, extra]. Only the Priest list has these spells. */
export const priestSpells = [
	["Holy Flicker", 0, "V", {savingThrow: ["dexterity"]}],
	["Kind Word", 0, "E", {}],
	["Quick Word", 1, "E", {time: [time(1, "bonus")]}],
	["Parry Ward", 1, "A", {time: [time(1, "reaction", {condition: "which you take when a test fails"})]}],
	["Long Prayer", 1, "D", {time: [time(10, "minute")], meta: {ritual: true}}],
	["Short Rite", 1, "D", {time: [time(1, "minute")]}],
	["Mend Wounds", 1, "A", {components: {v: true, s: true, m: "a test token"}}],
	["Smite Ward", 2, "A", {time: [time(1, "bonus")], duration: [{type: "timed", duration: {type: "minute", amount: 10}, concentration: true}]}],
	["Grow Test", 2, "T", {time: [time(1, "action"), time(8, "hour")]}],
	["Great Rite", 2, "T", {time: [time(1, "hour")]}],
	// Above the highest level of a Priest of level 3.
	["High Rite", 3, "T", {time: [time(1, "minute")]}],
];

export const spellItems = [
	{name: "Wand of Test Sparks", source: "TST", rarity: "legendary", reqAttune: true, wondrous: true, charges: 7, recharge: "dawn", rechargeAmount: "{@dice 1d4 + 1}", attachedSpells: {charges: {"1": ["spark|tst"], "3": ["fireflies|tst#5"]}}, entries: ["A test wand."]},
	{name: "Ring of Test Veils", source: "TST", rarity: "legendary", wondrous: true, attachedSpells: {ability: "cha", will: ["holy flicker|tst"], daily: {"1e": ["veil|tst"]}}, entries: ["A test ring."]},
	{name: "Lamp of Test Light", source: "TST", rarity: "legendary", wondrous: true, charges: 5, recharge: "dawn", rechargeAmount: 2, attachedSpells: ["glimmer|tst"], entries: ["A test lamp."]},
];

const numbered = (word, from, n) => Array.from({length: n}, (_, i) => `${word}${from + i}`).join(" ");
/** A spell that needs several cards on paper: long texts, a list and a table. Every word has its number, so a test sees when one is missing. */
export const longSpell = {
	entries: [
		...Array.from({length: 6}, (_, i) => `${numbered("leap", i * 45, 45)}.`),
		{type: "entries", name: "Kinds of Leaps", entries: [`You choose {@b one} of these. ${numbered("kind", 0, 20)}`]},
		{type: "list", items: [{type: "item", name: "High.", entries: [numbered("high", 0, 25)]}, {type: "item", name: "Wide.", entries: [numbered("wide", 0, 25)]}]},
		{type: "table", caption: "Leap Results", colLabels: ["d20", "Result"], rows: Array.from({length: 20}, (_, i) => [String(i + 1), numbered(`row${i}x`, 0, i === 9 ? 40 : 6)])},
	],
	entriesHigherLevel: [{type: "entries", name: "Higher Test", entries: [numbered("more", 0, 25)]}],
};
