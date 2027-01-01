// Synthetic data for companions and Wild Shape tests. All names, numbers and texts are invented.
// The Druid has a Wild Shape feature with a limits table (invented values) like a class book would have.

export const druid2014 = {
	name: "Druid", source: "TS1", edition: "classic", hd: {number: 1, faces: 8}, proficiency: ["int", "wis"],
	startingProficiencies: {
		skills: [{choose: {from: ["arcana", "medicine", "nature", "perception", "survival"], count: 2}}],
		armorProficiencies: [{light: true, medium: true, shield: true}], weaponProficiencies: [{simple: true}],
	},
	classFeatures: ["Wild Shape|Druid|TS1|2", "Ability Score Improvement|Druid|TS1|4"],
	multiclassing: {requirements: {wis: 13}},
};

/** A feature like a class book writes it: text and a table with the limits per level. */
export const wildShapeFeature = {
	name: "Wild Shape", source: "TS1", className: "Druid", classSource: "TS1", level: 2,
	entries: [
		"You can turn into a beast that you have seen.",
		{
			type: "table", caption: "Beast Shapes", colLabels: ["Level", "Max. CR", "Limitations", "Example"], colStyles: ["col-2", "col-2", "col-4", "col-4"],
			rows: [["2nd", "1/8", "No flying or swimming speed", "Rat"], ["5th", "1/2", "No flying speed", "Crocodile"], ["9th", "2", "—", "Eagle"]],
		},
	],
};

export const druidFeatures = [
	wildShapeFeature,
	{name: "Ability Score Improvement", source: "TS1", className: "Druid", classSource: "TS1", level: 4, entries: ["Increase scores."]},
];

const atk = (name, hit, dice, type, reach = "reach 5 ft.") => ({name, entries: [`{@atk mw} {@hit ${hit}} to hit, ${reach}, one target. {@h}${dice.avg} ({@damage ${dice.expr}}) ${type} damage.`]});

const beast = (name, cr, hp, speed, abil, extra = {}) => ({
	name, source: "TST", size: [extra.size || "M"], type: "beast", ac: [{ac: extra.ac || 12, from: ["natural armor"]}],
	hp: {average: hp, formula: `${Math.max(1, Math.round(hp / 4.5))}d8`}, speed, str: abil[0], dex: abil[1], con: abil[2], int: abil[3], wis: abil[4], cha: abil[5],
	cr, passive: 10 + Math.floor((abil[4] - 10) / 2), senses: ["darkvision 30 ft."], languages: [],
	skill: {perception: "+3"},
	trait: [{name: "Sharp Nose", entries: ["Advantage on smell checks."]}],
	action: extra.action || [atk("Bite", 4, {avg: 7, expr: "2d4 + 2"}, "piercing")],
	...extra.more,
});

export const companionMonsters = [
	beast("Mock Rat", "0", 2, {walk: 20}, [2, 11, 9, 2, 10, 4], {size: "T", action: [atk("Bite", 0, {avg: 1, expr: "1"}, "piercing")]}),
	beast("Mock Wolf", "1/4", 11, {walk: 40}, [12, 15, 12, 3, 12, 6], {ac: 13, action: [{name: "Multiattack", entries: ["The wolf makes two bite attacks."]}, atk("Bite", 4, {avg: 7, expr: "2d4 + 2"}, "piercing")]}),
	beast("Mock Eagle", "1/2", 14, {walk: 10, fly: 60}, [8, 17, 10, 2, 12, 7], {size: "S", ac: 13, action: [atk("Talons", 5, {avg: 5, expr: "1d6 + 2"}, "slashing")]}),
	beast("Mock Crocodile", "1/2", 19, {walk: 20, swim: 30}, [15, 10, 13, 2, 10, 5], {size: "L", ac: 12, action: [atk("Bite", 4, {avg: 7, expr: "1d10 + 2"}, "piercing")]}),
	beast("Mock Bear", "1", 34, {walk: 40, climb: 30}, [19, 10, 16, 2, 13, 7], {size: "L", ac: 11, action: [atk("Claws", 6, {avg: 11, expr: "2d6 + 4"}, "slashing"), atk("Bite", 6, {avg: 8, expr: "1d8 + 4"}, "piercing")]}),
	// The values of these two depend on their owner: on the druid of 2014 and on the wizard of 2024.
	beast("Mock Grove Guard", null, 1, {walk: 30}, [14, 12, 15, 4, 12, 6], {more: {
		type: "construct", cr: undefined, summonedByClass: "Druid|TS1", ac: [{special: "12 + PB (natural armor)"}],
		hp: {special: "4 + three times your druid level (the guard has a number of Hit Dice [d6s] equal to your druid level)"},
		action: [{name: "Branch", entries: ["{@atk mw} {@hit 2 plus PB} to hit, reach 5 ft., one target. {@h}{@damage 1d6 + 1 + PB} bludgeoning damage. The target must succeed on a Strength saving throw against your spell save DC or fall."]}],
	}}),
	beast("Mock Book Golem", null, 1, {walk: 30}, [14, 12, 15, 4, 12, 6], {more: {
		type: "construct", cr: undefined, summonedByClass: "Wizard|TST", ac: [{special: "11 plus your Intelligence modifier"}],
		hp: {special: "6 plus four times your Wizard level (the golem has a number of Hit Dice [d8s] equal to your Wizard level)"},
		action: [{name: "Page Cut", entries: ["{@atkr m} {@hitYourSpellAttack Bonus equals your spell attack modifier}, reach 5 ft. {@h}{@damage 1d4} plus your Intelligence modifier Slashing damage."]}],
	}}),
	beast("Mock Ink Spirit", null, 1, {walk: 30}, [14, 12, 15, 4, 12, 6], {more: {
		type: "construct", cr: undefined, summonedBySpellLevel: 3, ac: [{special: "10 + the spell's level + 1 (Blue only)"}],
		hp: {special: "25 (Blue and Green only) or 15 (Red only) + 10 for each spell level above 3"},
		action: [{name: "Ink Splash", entries: ["{@atkr r} {@hit 3 + PB}, range 30 ft. {@h}{@damage 1d8 + 2 + summonSpellLevel} Acid damage. If the target is wet, it takes an extra {@damage 1d6} Cold damage."]}],
	}}),
	beast("Mock Raven", "0", 1, {walk: 10, fly: 50}, [2, 14, 8, 2, 12, 6], {size: "T", more: {familiar: true}, ac: 12, action: [atk("Beak", 4, {avg: 1, expr: "1"}, "piercing")]}),
	{
		name: "Mock Imp", source: "TST", size: ["T"], type: {type: "fiend", tags: ["devil"]}, ac: [13], hp: {average: 10, formula: "3d4 + 3"},
		speed: {walk: 20, fly: {number: 40, condition: "(hover)"}, canHover: true}, str: 6, dex: 17, con: 13, int: 11, wis: 12, cha: 14, cr: "1", passive: 11,
		resist: ["cold", {resist: ["fire"], note: "from nonmagical attacks", cond: true}], immune: ["poison"], conditionImmune: ["poisoned"],
		trait: [{name: "Shapechanger", entries: ["Can turn into a beast."]}],
		action: [{name: "Sting", entries: ["{@atk mw} {@hit 5} to hit, reach 5 ft., one target. {@h}5 ({@damage 1d4 + 3}) piercing damage plus 10 ({@damage 3d6}) poison damage."]}],
		spellcasting: [{name: "Innate Spellcasting", type: "spellcasting", headerEntries: ["The imp can cast spells."], will: ["{@spell detect magic}"], daily: {"1e": ["{@spell fly}"]}}],
	},
];
