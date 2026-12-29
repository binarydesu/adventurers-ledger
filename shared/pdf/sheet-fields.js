// The fields of the official D&D character sheet (2024, English, two pages): their names, and where a few of them sit.
// The fields have generic names ("Text14", "Check Box3"), so the table below maps them. Two editions of the file exist.
// They differ in the names of the spell table and in the place of the first field.

const text = n => `Text${n}`;
const box = n => `Check Box${n}`;
const pair = (value, mark) => [text(value), box(mark)];
const range = (prefix, from, to) => Array.from({length: to - from + 1}, (_, i) => `${prefix}.${from + i}`);

/** The numbers of several runs, each with its first and its last number. */
const numbers = (...runs) => runs.flatMap(([from, to]) => Array.from({length: to - from + 1}, (_, i) => from + i));

// The spell table has 30 rows. The "notes" column does not count up in order.
const SPELL_NOTES = numbers([108, 108], [208, 225], [227, 230], [244, 244], [231, 236]);
const CONCENTRATION = [...range("252", 0, 6), ...range("255", 0, 12), ...range("258", 0, 9)];
const RITUAL = [...range("253", 0, 6), ...range("256", 0, 12), ...range("259", 0, 9)];
const MATERIAL = [...range("254.0", 0, 6), ...range("257", 0, 12), ...range("260", 0, 9)];

export const FIELDS = {
	name: text(1), background: text(6), className: text(7), species: text(8), subclass: text(9), level: text(11), xp: text(12),
	ac: text(13), shield: box(3),
	hpCurrent: text(14), hpTemp: text(15), hpMax: text(16), hitDiceMax: text(17), hitDiceSpent: text(18),
	deathSuccess: [box(5), box(6), box(7)], deathFail: [box(8), box(9), box(10)],
	pb: text(19), initiative: text(26), speed: text(27), size: text(28), passivePerception: text(29),
	inspiration: box(11),
	mod: {int: text(20), str: text(21), dex: text(22), wis: text(23), con: text(24), cha: text(25)},
	score: {int: text(63), str: text(64), wis: text(65), dex: text(66), con: text(67), cha: text(68)},
	save: {str: pair(91, 37), dex: pair(87, 33), con: pair(86, 32), int: pair(69, 4), wis: pair(75, 21), cha: pair(81, 26)},
	skill: {
		athletics: pair(92, 38),
		acrobatics: pair(88, 34), "sleight of hand": pair(89, 35), stealth: pair(90, 36),
		arcana: pair(70, 16), history: pair(71, 17), investigation: pair(72, 19), nature: pair(73, 20), religion: pair(74, 18),
		"animal handling": pair(76, 22), insight: pair(77, 23), medicine: pair(78, 25), perception: pair(79, 31), survival: pair(80, 24),
		deception: pair(82, 27), intimidation: pair(83, 28), performance: pair(84, 30), persuasion: pair(85, 29),
	},
	armorTraining: {light: box(13), medium: box(14), heavy: box(15), shield: box(12)},
	weaponProficiencies: text(59), toolProficiencies: text(60),
	weapons: Array.from({length: 6}, (_, row) => [0, 1, 2, 3].map(col => text(30 + row * 4 + col))),
	classFeatures: [text(54), text(55)], speciesTraits: text(57), feats: text(58),

	spellAbility: text(111), spellModifier: text(93), spellDc: text(94), spellAttack: text(95),
	// Spell slots by level 1 to 9. The fields of levels 4 and 6 are not in number order.
	slotTotal: [112, 113, 114, 117, 116, 115, 118, 119, 120].map(text),
	slotUsed: [
		[227, 228, 229, 230], [231, 232, 233], [234, 235, 236], [237, 238, 239], [240, 241, 242], [243, 244], [245, 246], [247], [248],
	].map(row => row.map(box)),
	spellRows: SPELL_NOTES.map((notes, i) => ({
		level: text(`105.${i}`), name: text(`106.${i}`), time: text(`107.${i}`), range: text(`109.${i}`), notes: text(notes),
		concentration: box(CONCENTRATION[i]), ritual: box(RITUAL[i]), material: box(MATERIAL[i]),
	})),
	appearance: text(96), backstory: text(97), languages: text(98), equipment: text(99), alignment: text(100),
	attunement: [{name: text(101), mark: box(249)}, {name: text(102), mark: box(250)}, {name: text(103), mark: box(251)}],
	coins: {cp: text(226), sp: text(267), ep: text(268), gp: text(269), pp: text(270)},
};

// The other edition, which the download gives since October 2024. Its columns do not count up in order either.
const SPELL_COLUMNS = {
	level: numbers([105, 105], [121, 149]),
	name: numbers([106, 106], [150, 178]),
	time: numbers([107, 107], [188, 188], [179, 187], [189, 207]),
	range: numbers([109, 109], [237, 243], [245, 256], [266, 266], [257, 265]),
};
const secondNames = row => Object.fromEntries(Object.entries(SPELL_COLUMNS).map(([column, list]) => [column, text(list[row])]));
const FIELDS_2 = {...FIELDS, spellRows: FIELDS.spellRows.map((row, i) => ({...row, ...secondNames(i)}))};

const PAGE_TWO = [
	"spellAbility", "spellModifier", "spellDc", "spellAttack", "slotTotal", "slotUsed", "spellRows",
	"appearance", "backstory", "languages", "equipment", "alignment", "attunement", "coins",
];

// A few boxes with their size and place (in points). They tell this sheet from other forms with the same names.
const ANCHORS = {
	[FIELDS.name]: [26, 759, 248, 774],
	[FIELDS.shield]: [340, 708, 348, 716],
	[FIELDS.hpCurrent]: [384, 716, 432, 742],
	[FIELDS.classFeatures[0]]: [232, 229, 408, 432],
	[FIELDS.equipment]: [420, 195, 595, 371],
	"Text106.0": [44, 592, 153, 609],
	[FIELDS.coins.cp]: [419, 55, 451, 75],
};
const ANCHORS_2 = {...ANCHORS, [FIELDS.name]: [26, 743, 244, 759], Text106: [42, 581, 151, 597]};
delete ANCHORS_2["Text106.0"];

/** The known editions of the sheet, each with its field names and its anchor boxes. */
export const EDITIONS = [{fields: FIELDS, anchors: ANCHORS}, {fields: FIELDS_2, anchors: ANCHORS_2}];

// Boxes that hold lists of text. Their size decides how much text the export puts into them.
const LARGE = {
	[FIELDS.classFeatures[1]]: [418, 229, 593, 431], [FIELDS.speciesTraits]: [232, 22, 396, 186], [FIELDS.feats]: [419, 22, 595, 187],
	[FIELDS.weaponProficiencies]: [14, 78, 210, 138], [FIELDS.toolProficiencies]: [14, 20, 210, 66],
	[FIELDS.appearance]: [420, 683, 595, 755], [FIELDS.backstory]: [420, 520, 595, 645], [FIELDS.languages]: [420, 484, 595, 513],
};

const names = value => {
	if (typeof value === "string") return [value];
	if (Array.isArray(value)) return value.flatMap(names);
	return Object.values(value).flatMap(names);
};

/** A place for a field whose real place is not known. */
function placeInGrid (i, isCheck) {
	const left = 20 + (i % 12) * 48;
	const bottom = 20 + (i % 50) * 14;
	return [left, bottom, left + (isCheck ? 9 : 40), bottom + (isCheck ? 9 : 14)];
}

const isMultiline = name => Boolean(LARGE[name]) || name === FIELDS.classFeatures[0] || name === FIELDS.equipment;

/** Every field that the export writes into an edition of the sheet, with its type, page and a box for test templates. */
export function templateFields ({fields, anchors} = EDITIONS[0]) {
	return Object.entries(fields).flatMap(([key, value]) => names(value).map((name, i) => {
		const isCheck = name.startsWith("Check Box");
		return {
			name,
			type: isCheck ? "check" : "text",
			page: PAGE_TWO.includes(key) ? 1 : 0,
			rect: anchors[name] || LARGE[name] || placeInGrid(i, isCheck),
			multiline: isMultiline(name),
		};
	}));
}

/** What is different between a field of a form and the field that the sheet has there. */
function problemsOfField (have, want, anchor) {
	const title = `the field "${want.name}"`;
	if (!have) return [`${title} is missing`];
	const out = [];
	if (have.type !== want.type) out.push(`${title} has the type ${have.type} in place of ${want.type}`);
	if (have.page !== want.page) out.push(`${title} is on page ${have.page + 1} in place of ${want.page + 1}`);
	if (anchor?.some((v, i) => Math.abs(have.rect[i] - v) > 15)) {
		out.push(`${title} is at ${have.rect.map(Math.round).join(", ")} in place of ${anchor.join(", ")}`);
	}
	return out;
}

/** What is different between a form (from `readPdfForm`) and an edition of the sheet, as one line for each problem. */
function problemsOf (form, edition) {
	const found = new Map((form?.fields || []).map(f => [f.name, f]));
	return [
		...(form?.pageCount === 2 ? [] : [`${form?.pageCount ?? 0} pages in place of 2`]),
		...templateFields(edition).flatMap(want => problemsOfField(found.get(want.name), want, edition.anchors[want.name])),
	];
}

/** The edition of the sheet that this form (from `readPdfForm`) is, or null for another form. */
export const editionOf = form => EDITIONS.find(edition => !problemsOf(form, edition).length) || null;

export const isOfficialSheet = form => Boolean(editionOf(form));

/** Why a form is no known sheet: the problems against the edition that comes closest. Empty when it is one. */
export function sheetProblems (form) {
	return EDITIONS.map(edition => problemsOf(form, edition)).sort((a, b) => a.length - b.length)[0];
}
