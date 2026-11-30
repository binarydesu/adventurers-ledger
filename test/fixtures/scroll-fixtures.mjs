// Synthetic Spell Scroll items. All texts are invented, and the numbers differ from the books, so that a test
// shows that the app reads them from the data. Only the few words that the app looks for are fixed.
// Some numbers make a roll certain in the browser tests: DC 2 always works, DC 30 and DC 40 never do.

const newer = (level, {check, save, hit, copy}) => ({
	name: `Test Scroll (Level ${level})`, source: "TST", edition: "one", type: "SC|TST", rarity: "common", weight: 0, spellScrollLevel: level,
	entries: [
		"An invented scroll for tests. It holds one spell.",
		`Too high: roll a {@dc ${check}} ability check using your spellcasting ability.`,
		`Test numbers: save DC is ${save}. Test attack bonus is {@hit ${hit}}.`,
		...(copy ? [{type: "entries", name: "Copy test", entries: [`Test copy roll: {@dc ${copy}} Intelligence ({@skill Arcana|TST}).`]}] : []),
	],
});

const older = (level, {check, save, hit, copy}) => ({
	name: `Old Test Scroll (Level ${level})`, source: "TS1", edition: "classic", type: "SC|TS1", rarity: "common", weight: 0, spellScrollLevel: level,
	entries: [
		"An invented older scroll for tests.",
		`Too high: an ability check using your spellcasting ability. Test DC is ${check}.`,
		`Test numbers: save DC of ${save}. Test attack bonus of {@hit ${hit}}.`,
		...(copy ? [`Old test copy roll: {@dc ${copy}} Intelligence ({@skill Arcana}) check.`] : []),
	],
});

export const scrollItems = [
	newer(0, {check: 9, save: 12, hit: 4}),
	newer(1, {check: 12, save: 12, hit: 4, copy: 2}),
	newer(2, {check: 13, save: 12, hit: 4, copy: 40}),
	newer(3, {check: 30, save: 16, hit: 8, copy: 14}),
	older(1, {check: 22, save: 14, hit: 6, copy: 23}),
	older(3, {check: 24, save: 17, hit: 9, copy: 25}),
	// Other items can have the level of a spell too, such as a staff that holds one. They are no scrolls.
	{name: "Test Staff of a Spell", source: "TST", edition: "one", type: "M|TST", rarity: "rare", weight: 4, spellScrollLevel: 1, entries: ["A staff for tests."]},
];
