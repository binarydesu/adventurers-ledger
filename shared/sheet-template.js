// Fills the official D&D character sheet (2024, English, two pages) with a character. The app does not ship
// that sheet: the player chooses their own copy. This module only knows its field names and where a few of
// them sit. The fields have generic names ("Text14", "Check Box3"), so the table below maps them. Two editions of
// the file exist. They differ in the names of the spell table and in the place of the first field.
//
// Everything that comes from the character or from the data is untrusted text. `fillPdfForm` converts and
// escapes it. This module cuts the lengths and the counts.
import {ABILITIES, fmtMod, displayName, stripTags, summarizeEntries, DMG_TYPE_CODES} from "./util.js";
import {abilitiesOf} from "./engine/more-abilities.js";
import {readPdfForm, fillPdfForm} from "./pdf-form.js";
import {winAnsi, wrap} from "./pdf.js";
import {WEAPON_TEXT, pointsText, spellRange, spellDuration} from "./sheet-pdf.js";

/** The publisher's own download of the sheet. The app links to it and never loads or ships it. */
export const OFFICIAL_SHEET_URL = "https://media.dndbeyond.com/compendium-images/free-rules/downloads/2024-character-sheet.pdf";

const text = n => `Text${n}`;
const box = n => `Check Box${n}`;
const pair = (value, mark) => [text(value), box(mark)];
const range = (prefix, from, to) => Array.from({length: to - from + 1}, (_, i) => `${prefix}.${from + i}`);

// The spell table has 30 rows. The "notes" column does not count up in order.
const SPELL_NOTES = [108, 208, 209, 210, 211, 212, 213, 214, 215, 216, 217, 218, 219, 220, 221, 222, 223, 224, 225, 227, 228, 229, 230, 244, 231, 232, 233, 234, 235, 236];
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
	slotUsed: [[227, 228, 229, 230], [231, 232, 233], [234, 235, 236], [237, 238, 239], [240, 241, 242], [243, 244], [245, 246], [247], [248]].map(row => row.map(box)),
	spellRows: SPELL_NOTES.map((notes, i) => ({level: `Text105.${i}`, name: `Text106.${i}`, time: `Text107.${i}`, range: `Text109.${i}`, notes: text(notes), concentration: `Check Box${CONCENTRATION[i]}`, ritual: `Check Box${RITUAL[i]}`, material: `Check Box${MATERIAL[i]}`})),
	appearance: text(96), backstory: text(97), languages: text(98), equipment: text(99), alignment: text(100),
	attunement: [{name: text(101), mark: box(249)}, {name: text(102), mark: box(250)}, {name: text(103), mark: box(251)}],
	coins: {cp: text(226), sp: text(267), ep: text(268), gp: text(269), pp: text(270)},
};

// The other edition, which the download gives since October 2024. Its columns do not count up in order either.
const numbers = (...runs) => runs.flatMap(([from, to]) => Array.from({length: to - from + 1}, (_, i) => from + i));
const SPELL_COLUMNS = {
	level: numbers([105, 105], [121, 149]),
	name: numbers([106, 106], [150, 178]),
	time: numbers([107, 107], [188, 188], [179, 187], [189, 207]),
	range: numbers([109, 109], [237, 243], [245, 256], [266, 266], [257, 265]),
};
const FIELDS_2 = {
	...FIELDS,
	spellRows: FIELDS.spellRows.map((row, i) => ({...row, ...Object.fromEntries(Object.entries(SPELL_COLUMNS).map(([col, list]) => [col, text(list[i])]))})),
};

const PAGE_TWO = ["spellAbility", "spellModifier", "spellDc", "spellAttack", "slotTotal", "slotUsed", "spellRows", "appearance", "backstory", "languages", "equipment", "alignment", "attunement", "coins"];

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

/** Every field that the export writes into an edition of the sheet, with its type, page and a box for test templates. */
export function templateFields ({fields, anchors} = EDITIONS[0]) {
	return Object.entries(fields).flatMap(([key, value]) => names(value).map((name, i) => {
		const check = name.startsWith("Check Box");
		const left = 20 + (i % 12) * 48;
		const bottom = 20 + (i % 50) * 14;
		return {name, type: check ? "check" : "text", page: PAGE_TWO.includes(key) ? 1 : 0, rect: anchors[name] || LARGE[name] || [left, bottom, left + (check ? 9 : 40), bottom + (check ? 9 : 14)], multiline: Boolean(LARGE[name]) || name === FIELDS.classFeatures[0] || name === FIELDS.equipment};
	}));
}

/** What is different between a form (from `readPdfForm`) and an edition of the sheet, as one line for each problem. */
function problemsOf (form, edition) {
	const out = [];
	if (form?.pageCount !== 2) out.push(`${form?.pageCount ?? 0} pages in place of 2`);
	const found = new Map((form?.fields || []).map(f => [f.name, f]));
	for (const want of templateFields(edition)) {
		const have = found.get(want.name);
		if (!have) {
			out.push(`the field "${want.name}" is missing`);
			continue;
		}
		if (have.type !== want.type) out.push(`the field "${want.name}" has the type ${have.type} in place of ${want.type}`);
		if (have.page !== want.page) out.push(`the field "${want.name}" is on page ${have.page + 1} in place of ${want.page + 1}`);
		const anchor = edition.anchors[want.name];
		if (anchor?.some((v, i) => Math.abs(have.rect[i] - v) > 15)) out.push(`the field "${want.name}" is at ${have.rect.map(Math.round).join(", ")} in place of ${anchor.join(", ")}`);
	}
	return out;
}

/** The edition of the sheet that this form (from `readPdfForm`) is, or null for another form. */
const editionOf = form => EDITIONS.find(edition => !problemsOf(form, edition).length) || null;

export const isOfficialSheet = form => Boolean(editionOf(form));

/** Why a form is no known sheet: the problems against the edition that comes closest. Empty when it is one. */
export function sheetProblems (form) {
	return EDITIONS.map(edition => problemsOf(form, edition)).sort((a, b) => a.length - b.length)[0];
}

// ----- Values -----

const isNum = v => typeof v === "number" && Number.isFinite(v);
const list = v => (Array.isArray(v) ? v : []);
const object = v => (v && typeof v === "object" ? v : {});
const cut = (v, n = 80) => winAnsi(typeof v === "string" ? stripTags(v) : v, n).trim();
/** A bonus, or its text with proficiency dice such as "+3+1d4". */
const signed = v => (isNum(v) || typeof v === "string" ? fmtMod(v) : "");
const numberText = v => (isNum(v) ? String(v) : "");
const joinNames = (values, max = 60) => [...new Set(list(values).map(v => cut(displayName(typeof v === "string" ? v : v?.name), max)).filter(Boolean))].join(", ");

const SIZES = {__proto__: null, T: "Tiny", S: "Small", M: "Medium", L: "Large", H: "Huge", G: "Gargantuan"};
const big = value => ({text: value, maxSize: 18, align: 1});
const middle = value => ({text: value, maxSize: 11, align: 1});
const line = value => ({text: value, maxSize: 9});
const block = (value, maxSize = 7.5) => ({text: value, maxSize, multiline: true});

/** Does the text fit into the box at this font size? */
function fits (value, rect, size) {
	if (!rect) return true;
	return wrap(winAnsi(value, 20000, true), "regular", size, rect[2] - rect[0] - 4).length * size * 1.2 <= rect[3] - rect[1] - 4;
}

function summary (feature) {
	try {
		return cut(summarizeEntries(feature.entries, 150), 160);
	} catch {
		return "";
	}
}

/**
 * Lines for a list of features in one or more boxes. With room, every name gets a short description.
 * Without room, only the names. The lines in `first` always stand at the top. Returns the texts per box and whether
 * names had to be cut.
 */
function featureBoxes (features, rects, first = []) {
	const size = 7;
	const spread = entries => {
		const texts = rects.map(() => []);
		let at = 0;
		for (const entry of entries) {
			if (at < rects.length - 1 && !fits([...texts[at], entry].join("\n"), rects[at], size)) at++;
			texts[at].push(entry);
		}
		const ok = texts.every((part, i) => fits(part.join("\n"), rects[i], size));
		return {texts: texts.map(part => part.join("\n")), ok};
	};
	const long = spread([...first, ...features.map(f => {
		const body = summary(f);
		return body ? `${cut(f.name)}: ${body}` : cut(f.name);
	})]);
	if (long.ok) return long;
	return spread([...first, ...features.map(f => cut(f.name))]);
}

const TIME_UNITS = {__proto__: null, action: "Action", bonus: "Bonus", reaction: "Reaction", minute: "min", hour: "h"};
function shortTime (sp) {
	return list(sp.time).slice(0, 2).map(x => {
		const unit = TIME_UNITS[x?.unit] || cut(x?.unit, 12);
		return ["action", "bonus", "reaction"].includes(x?.unit) && x?.number === 1 ? unit : `${x?.number ?? ""} ${unit}`.trim();
	}).join(" / ");
}

/** The spells of the sheet: cantrips, prepared and known spells, and spells from species, feats and features. */
function spellsOf ({result, idx, t}) {
	const casting = object(result.sheet.spellcasting);
	const pools = new Map(list(result.pools).map(p => [p.id, p]));
	const found = new Map(); // Spell key -> note.
	const add = (key, note) => {
		if (typeof key === "string" && idx?.spells?.get(key) && !found.has(key)) found.set(key, note);
	};
	for (const c of list(casting.classes).slice(0, 10)) {
		for (const kind of ["cantrips", "prepared", "known"]) for (const entry of list(pools.get(`spells:${c.classKey}:${kind}`)?.value)) add(typeof entry === "string" ? entry : entry?.key, "");
		for (const key of list(c.alwaysPrepared)) add(key, t("pdf.official.alwaysPrepared"));
		for (const key of list(c.bonusKnown)) add(key, "");
	}
	for (const grant of list(casting.other)) add(grant?.key, cut(grant?.origin?.name, 30));
	return [...found].map(([key, note]) => ({spell: idx.spells.get(key), note}))
		.sort((a, b) => (a.spell.level || 0) - (b.spell.level || 0) || String(a.spell.name).localeCompare(String(b.spell.name)));
}

/**
 * The values of all fields, for `fillPdfForm`. `form` is the template as `readPdfForm` returns it: the sizes
 * of its boxes decide how much text goes in. `left` lists what the sheet has no room for.
 */
export function officialSheetValues ({char, result, idx, t, form}) {
	const s = result?.sheet;
	if (!char || !s) throw new TypeError("officialSheetValues needs a character and its evaluated sheet");
	const rects = new Map(list(form?.fields).map(f => [f.name, f.rect]));
	const values = {};
	const left = {attacks: [], spells: [], attuned: [], features: false};
	const state = object(char.state);
	const details = object(char.details);
	const proficiencies = object(s.proficiencies);
	const casting = object(s.spellcasting);

	// ----- Header and combat values -----
	const classes = list(s.classes);
	values[FIELDS.name] = {text: cut(char.name), maxSize: 12};
	values[FIELDS.background] = line(cut(s.background?.name));
	values[FIELDS.species] = line(cut(s.species?.name));
	values[FIELDS.className] = line(classes.length === 1 ? cut(classes[0].name) : classes.map(c => `${cut(c.name, 30)} ${numberText(c.level)}`).join(" / "));
	values[FIELDS.subclass] = line(classes.map(c => cut(c.subclass?.name, 40)).filter(Boolean).join(" / "));
	values[FIELDS.level] = middle(numberText(s.totalLevel));
	values[FIELDS.ac] = big(numberText(s.ac?.value));
	values[FIELDS.shield] = Boolean(s.ac?.shield);
	const max = s.hp?.max;
	values[FIELDS.hpMax] = middle(numberText(max));
	values[FIELDS.hpCurrent] = big(numberText(isNum(state.hp?.current) ? state.hp.current : max));
	values[FIELDS.hpTemp] = middle(state.hp?.temp ? numberText(state.hp.temp) : "");
	const dice = Object.entries(object(s.hitDice)).slice(0, 6);
	values[FIELDS.hitDiceMax] = middle(dice.map(([die, n]) => `${n}${cut(die, 5)}`).join(" + "));
	const spent = dice.map(([die, n]) => [die, Math.min(n, state.hitDiceUsed?.[die] || 0)]).filter(([, n]) => n);
	values[FIELDS.hitDiceSpent] = middle(spent.map(([die, n]) => `${n}${cut(die, 5)}`).join(" + ") || "0");
	FIELDS.deathSuccess.forEach((name, i) => { values[name] = i < (state.deathSaves?.success || 0); });
	FIELDS.deathFail.forEach((name, i) => { values[name] = i < (state.deathSaves?.fail || 0); });
	values[FIELDS.pb] = big(s.pbDie || signed(s.pb));
	values[FIELDS.initiative] = big(signed(s.initiativeDice ?? s.initiative));
	const speed = object(s.speed);
	const otherSpeeds = Object.entries(speed).filter(([k, v]) => k !== "walk" && isNum(v) && v).map(([k, v]) => `${cut(k, 8)} ${v}`);
	values[FIELDS.speed] = {text: [isNum(speed.walk) ? `${speed.walk} ft.` : "", ...otherSpeeds].filter(Boolean).join(", "), maxSize: 14, align: 1};
	values[FIELDS.size] = {text: SIZES[s.species?.size] || cut(s.species?.size, 10), maxSize: 12, align: 1};
	values[FIELDS.passivePerception] = big(numberText(s.passives?.perception));
	values[FIELDS.inspiration] = Boolean(state.inspiration);

	// ----- Abilities, saves, skills -----
	for (const a of ABILITIES) {
		values[FIELDS.mod[a]] = big(signed(s.mod?.[a]));
		values[FIELDS.score[a]] = middle(numberText(s.scores?.[a]));
		const [value, mark] = FIELDS.save[a];
		values[value] = middle(signed(s.saves?.[a]?.dice ?? s.saves?.[a]?.total));
		values[mark] = Boolean(s.saves?.[a]?.prof);
	}
	for (const [skill, [value, mark]] of Object.entries(FIELDS.skill)) {
		values[value] = middle(signed(s.skills?.[skill]?.dice ?? s.skills?.[skill]?.total));
		values[mark] = Boolean(s.skills?.[skill]?.prof);
	}

	// ----- Proficiencies -----
	const armor = list(proficiencies.armor);
	for (const [kind, name] of Object.entries(FIELDS.armorTraining)) values[name] = armor.includes(kind);
	const masteries = joinNames(s.masteries);
	values[FIELDS.weaponProficiencies] = block([joinNames([...list(proficiencies.weapons), ...list(proficiencies.weaponNames)], WEAPON_TEXT), masteries ? `${t("pdf.official.mastery")}: ${masteries}` : ""].filter(Boolean).join("\n"));
	// The form has only the standard skills. The others stand with the tools.
	const more = Object.entries(s.skills || {}).filter(([sk, v]) => !Object.hasOwn(FIELDS.skill, sk) && v?.prof).map(([sk, v]) => `${displayName(sk)} ${signed(v.dice ?? v.total)}`);
	values[FIELDS.toolProficiencies] = block([joinNames(proficiencies.tools), more.length ? `${t("sheet.skills")}: ${more.join(", ")}` : ""].filter(Boolean).join("\n"));
	values[FIELDS.languages] = block(joinNames(proficiencies.languages), 8);

	// ----- Weapons -----
	const attacks = list(s.attacks);
	const ordered = [...attacks.filter(a => !a.unarmed), ...attacks.filter(a => a.unarmed)];
	FIELDS.weapons.forEach((row, i) => {
		const a = ordered[i];
		if (!a) return;
		const type = cut(DMG_TYPE_CODES[a.damageType] || a.damageType, 14);
		const damage = [cut(a.damage, 20), type].filter(Boolean).join(" ") + (a.versatile ? ` / ${cut(a.versatile, 20)}` : "");
		const notes = [
			a.range ? `${cut(a.range, 20)} ft.` : "",
			...list(a.mastery).map(m => cut(m, 20)),
			a.thrownDamage ? `${t("sheet.thrown")} ${cut(a.thrownDamage, 20)}` : "",
			a.proficient === false ? t("pdf.official.notProficient") : "",
		].filter(Boolean).join(", ");
		[cut(a.name, 40), signed(a.toHitDice ?? a.toHit), damage, notes].forEach((value, col) => { values[row[col]] = {text: value, maxSize: 9, align: col === 1 ? 1 : 0}; });
	});
	left.attacks = ordered.slice(FIELDS.weapons.length).map(a => cut(a.name, 40));

	// ----- Features -----
	const shown = list(result.features).filter(f => f && !f.hiddenInList).slice(0, 120);
	const typeOf = f => f.origin?.type;
	// The sheet has no field for resistances and immunities, so they stand above the species traits. Honor and Sanity too.
	const extraScores = abilitiesOf(s).slice(ABILITIES.length).map(a => `${t(`ability.${a}`)}: ${numberText(s.scores[a])} (${signed(s.mod?.[a])}), ${t("pdf.save")} ${signed(s.saves?.[a]?.dice ?? s.saves?.[a]?.total)}`);
	const defenses = [["sheet.resistances", s.resist], ["sheet.immunities", [...list(s.immune), ...list(s.conditionImmune)]]]
		.map(([label, values]) => [t(label), joinNames(values)]).filter(([, names]) => names).map(parts => parts.join(": "));
	const groups = [
		// The sheet has no field for spell points either. They stand above the class features.
		[FIELDS.classFeatures, shown.filter(f => !["species", "feat", "background"].includes(typeOf(f))), casting.points ? [`${t("points.title")}: ${pointsText(t, casting.points)}`] : []],
		[[FIELDS.speciesTraits], shown.filter(f => typeOf(f) === "species"), [...extraScores, ...defenses]],
		[[FIELDS.feats], shown.filter(f => typeOf(f) === "feat" || typeOf(f) === "background")],
	];
	for (const [fields, features, first] of groups) {
		const {texts, ok} = featureBoxes(features, fields.map(name => rects.get(name)), first);
		fields.forEach((name, i) => { values[name] = block(texts[i], 7); });
		if (!ok) left.features = true;
	}

	// ----- Spellcasting -----
	const casters = list(casting.classes);
	const sources = casters.length ? casters : list(casting.other).slice(0, 1);
	const unique = pick => [...new Set(sources.map(pick).filter(Boolean))].join(" / ");
	values[FIELDS.spellAbility] = line(unique(c => (c.ability ? t(`ability.${c.ability}`, {fallback: cut(c.ability, 3)}) : "")));
	values[FIELDS.spellModifier] = middle(unique(c => signed(s.mod?.[c.ability])));
	values[FIELDS.spellDc] = middle(unique(c => numberText(c.dc)));
	values[FIELDS.spellAttack] = middle(unique(c => signed(c.attackDice ?? c.attack)));
	const slots = casting.points ? [] : list(casting.slots);
	const pact = casting.pact && isNum(casting.pact.count) ? casting.pact : null;
	FIELDS.slotTotal.forEach((name, i) => {
		const normal = slots[i] > 0 ? slots[i] : 0;
		const extra = pact && pact.level === i + 1 ? pact.count : 0;
		values[name] = middle(normal && extra ? `${normal}+${extra}` : numberText(normal || extra || null));
		const used = Math.min(normal, state.slotsUsed?.[i] || 0) + Math.min(extra, extra ? state.pactUsed || 0 : 0);
		FIELDS.slotUsed[i].forEach((mark, k) => { values[mark] = k < used; });
	});
	const spells = spellsOf({result, idx, t});
	const spellRows = (editionOf(form) || EDITIONS[0]).fields.spellRows;
	spellRows.forEach((row, i) => {
		const entry = spells[i];
		if (!entry) return;
		const sp = entry.spell;
		// The "C" box already shows concentration, so the note holds only the time.
		const duration = spellDuration(sp).replace(/Concentration, (up to )?/g, "").replace("Instantaneous", "");
		values[row.level] = middle(numberText(isNum(sp.level) ? sp.level : 0));
		values[row.name] = line(cut(sp.name, 60));
		values[row.time] = {text: shortTime(sp), maxSize: 8};
		values[row.range] = {text: cut(spellRange(sp).replace(/ (feet|foot)$/, " ft."), 20), maxSize: 8};
		values[row.notes] = {text: cut([entry.note, duration].filter(Boolean).join(", "), 60), maxSize: 8};
		values[row.concentration] = list(sp.duration).some(d => d?.concentration);
		values[row.ritual] = Boolean(sp.meta?.ritual);
		values[row.material] = Boolean(sp.components?.m);
	});
	left.spells = spells.slice(spellRows.length).map(e => cut(e.spell.name, 60));

	// ----- Details, equipment, coins -----
	values[FIELDS.alignment] = line(cut(details.alignment, 60));
	const facts = ["age", "height", "weight", "eyes", "skin", "hair"].filter(k => details[k]).map(k => `${t(`details.${k}`)}: ${cut(details[k], 60)}`).join(", ");
	const longText = value => winAnsi(typeof value === "string" ? value : "", 3000, true).trim();
	values[FIELDS.appearance] = block([facts, longText(details.appearance)].filter(Boolean).join("\n"));
	const story = ["personality", "ideals", "bonds", "flaws"].filter(k => details[k]).map(k => `${t(`details.${k}`)}: ${longText(details[k])}`);
	values[FIELDS.backstory] = block([longText(details.backstory), ...story].filter(Boolean).join("\n"));

	const inventory = list(s.inventory).slice(0, 150);
	const items = inventory.map(i => `${cut(i.name, 60)}${isNum(i.qty) && i.qty > 1 ? ` ×${i.qty}` : ""}${i.equipped ? ` (${t("pdf.official.equipped")})` : ""}`);
	const oneEach = items.join("\n");
	values[FIELDS.equipment] = block(fits(oneEach, rects.get(FIELDS.equipment), 8) ? oneEach : items.join(", "), 8);
	const attuned = inventory.filter(i => i.attuned).map(i => cut(i.name, 60));
	FIELDS.attunement.forEach((slot, i) => {
		values[slot.name] = line(attuned[i] || "");
		values[slot.mark] = Boolean(attuned[i]);
	});
	left.attuned = attuned.slice(FIELDS.attunement.length);
	const coins = object(char.currency);
	for (const [coin, name] of Object.entries(FIELDS.coins)) values[name] = middle(coins[coin] ? numberText(coins[coin]) : "");

	return {values, left};
}

/**
 * Fill the player's copy of the sheet. Throws an error with `code: "template"` when the file is another form.
 * @returns {Promise<{bytes: Uint8Array, left: object}>}
 */
export async function fillOfficialSheet ({template, char, result, idx, t}) {
	const form = await readPdfForm(template);
	if (!isOfficialSheet(form)) throw Object.assign(new Error("This is not the supported character sheet"), {code: "template"});
	const {values, left} = officialSheetValues({char, result, idx, t, form});
	const {bytes} = await fillPdfForm(template, values);
	return {bytes, left};
}
