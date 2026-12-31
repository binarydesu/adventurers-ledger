// Fills the official D&D character sheet (2024, English, two pages) with a character. The app does not ship
// that sheet: the player chooses their own copy. sheet-fields.js knows the fields of the sheet.
//
// Everything that comes from the character or from the data is untrusted text. `fillPdfForm` converts and
// escapes it. This module cuts the lengths and the counts.
import {ABILITIES, fmtMod, displayName, stripTags, summarizeEntries, DMG_TYPE_CODES} from "../util.js";
import {abilitiesOf} from "../engine/more-abilities.js";
import {readPdfForm, fillPdfForm} from "./pdf-form.js";
import {cutText, winAnsi, wrap} from "./pdf.js";
import {EDITIONS, FIELDS, editionOf, isOfficialSheet} from "./sheet-fields.js";
import {WEAPON_TEXT, pointsText} from "./sheet-pdf.js";
import {sheetSpells} from "../engine/spell-list.js";
import {spellDuration, spellRangeShort} from "../spell-text.js";
import {extraDamageText} from "../engine/item-rules.js";
import {timeText} from "../engine/attack-time.js";

/** The publisher's own download of the sheet. The app links to it and never loads or ships it. */
export const OFFICIAL_SHEET_URL = "https://media.dndbeyond.com/compendium-images/free-rules/downloads/2024-character-sheet.pdf";

const isNum = v => typeof v === "number" && Number.isFinite(v);
const list = v => (Array.isArray(v) ? v : []);
const object = v => (v && typeof v === "object" ? v : {});
const cut = (v, n = 80) => cutText(typeof v === "string" ? stripTags(v) : v, n).trim();
/** A bonus, or its text with proficiency dice such as "+3+1d4". */
const signed = v => (isNum(v) || typeof v === "string" ? fmtMod(v) : "");
const numberText = v => (isNum(v) ? String(v) : "");
const filled = parts => parts.filter(Boolean);
/** The names in a list of names or of things with a name, each one time. */
function joinNames (values, max = 60) {
	const found = list(values).map(v => cut(displayName(typeof v === "string" ? v : v?.name), max));
	return [...new Set(filled(found))].join(", ");
}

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

/** The spells of the sheet, each with a note: cantrips, prepared and known spells, and spells from species, feats and items. */
function spellsOf ({result, idx, t}) {
	const noteOf = (caster, {key, from}) => {
		if (!caster) return cut(from.join(", "), 30);
		return list(caster.alwaysPrepared).includes(key) ? t("pdf.official.alwaysPrepared") : "";
	};
	if (!result.sheet.spellcasting || !result.pools) return [];
	return sheetSpells(result, idx)
		.flatMap(({block: caster, ready}) => ready.map(row => ({spell: row.spell, note: noteOf(caster, row)})))
		.sort((a, b) => (a.spell.level || 0) - (b.spell.level || 0) || String(a.spell.name).localeCompare(String(b.spell.name)));
}

// ----- The parts of the sheet. Each function returns the values of its fields. -----

const total = roll => signed(roll?.dice ?? roll?.total);
/** One value for each name in a row of check boxes: the first `count` have a mark. */
const marks = (fields, count) => Object.fromEntries(fields.map((name, i) => [name, i < count]));

function headerValues (char, s) {
	const classes = list(s.classes);
	const className = classes.length === 1
		? cut(classes[0].name)
		: classes.map(c => `${cut(c.name, 30)} ${numberText(c.level)}`).join(" / ");
	return {
		[FIELDS.name]: {text: cut(char.name), maxSize: 12},
		[FIELDS.background]: line(cut(s.background?.name)),
		[FIELDS.species]: line(cut(s.species?.name)),
		[FIELDS.className]: line(className),
		[FIELDS.subclass]: line(filled(classes.map(c => cut(c.subclass?.name, 40))).join(" / ")),
		[FIELDS.xp]: middle(char.state?.xp == null ? "" : numberText(char.state.xp)),
		[FIELDS.level]: middle(numberText(s.totalLevel)),
		[FIELDS.size]: {text: SIZES[s.species?.size] || cut(s.species?.size, 10), maxSize: 12, align: 1},
	};
}

function hitPointValues (s, state) {
	const max = s.hp?.max;
	const dice = Object.entries(object(s.hitDice)).slice(0, 6);
	const spent = dice.map(([die, n]) => [die, Math.min(n, state.hitDiceUsed?.[die] || 0)]).filter(([, n]) => n);
	const diceText = pairs => pairs.map(([die, n]) => `${n}${cut(die, 5)}`).join(" + ");
	return {
		[FIELDS.hpMax]: middle(numberText(max)),
		[FIELDS.hpCurrent]: big(numberText(isNum(state.hp?.current) ? state.hp.current : max)),
		[FIELDS.hpTemp]: middle(state.hp?.temp ? numberText(state.hp.temp) : ""),
		[FIELDS.hitDiceMax]: middle(diceText(dice)),
		[FIELDS.hitDiceSpent]: middle(diceText(spent) || "0"),
		...marks(FIELDS.deathSuccess, state.deathSaves?.success || 0),
		...marks(FIELDS.deathFail, state.deathSaves?.fail || 0),
	};
}

function speedText (speed) {
	const others = Object.entries(speed).filter(([kind, feet]) => kind !== "walk" && isNum(feet) && feet);
	const walk = isNum(speed.walk) ? `${speed.walk} ft.` : "";
	return filled([walk, ...others.map(([kind, feet]) => `${cut(kind, 8)} ${feet}`)]).join(", ");
}

function combatValues (s, state) {
	return {
		[FIELDS.ac]: big(numberText(s.ac?.value)),
		[FIELDS.shield]: Boolean(s.ac?.shield),
		[FIELDS.pb]: big(s.pbDie || signed(s.pb)),
		[FIELDS.initiative]: big(signed(s.initiativeDice ?? s.initiative)),
		[FIELDS.speed]: {text: speedText(object(s.speed)), maxSize: 14, align: 1},
		[FIELDS.passivePerception]: big(numberText(s.passives?.perception)),
		[FIELDS.inspiration]: Boolean(state.inspiration),
	};
}

function abilityValues (s) {
	const values = {};
	for (const ability of ABILITIES) {
		values[FIELDS.mod[ability]] = big(signed(s.mod?.[ability]));
		values[FIELDS.score[ability]] = middle(numberText(s.scores?.[ability]));
	}
	for (const [fields, rolls] of [[FIELDS.save, s.saves], [FIELDS.skill, s.skills]]) {
		for (const [key, [value, mark]] of Object.entries(fields)) {
			values[value] = middle(total(rolls?.[key]));
			values[mark] = Boolean(rolls?.[key]?.prof);
		}
	}
	return values;
}

function proficiencyValues (s, t) {
	const {armor, weapons, weaponNames, tools, languages} = object(s.proficiencies);
	const training = Object.entries(FIELDS.armorTraining).map(([kind, name]) => [name, list(armor).includes(kind)]);
	const masteries = joinNames(s.masteries);
	const weaponLines = [
		joinNames([...list(weapons), ...list(weaponNames)], WEAPON_TEXT),
		masteries ? `${t("pdf.official.mastery")}: ${masteries}` : "",
	];
	// The form has only the standard skills. The others stand with the tools.
	const more = Object.entries(s.skills || {}).filter(([skill, roll]) => !Object.hasOwn(FIELDS.skill, skill) && roll?.prof);
	const moreText = more.map(([skill, roll]) => `${displayName(skill)} ${total(roll)}`).join(", ");
	return {
		...Object.fromEntries(training),
		[FIELDS.weaponProficiencies]: block(filled(weaponLines).join("\n")),
		[FIELDS.toolProficiencies]: block(filled([joinNames(tools), more.length ? `${t("sheet.skills")}: ${moreText}` : ""]).join("\n")),
		[FIELDS.languages]: block(joinNames(languages), 8),
	};
}

function damageText (attack) {
	const type = cut(DMG_TYPE_CODES[attack.damageType] || attack.damageType, 14);
	const versatile = attack.versatile ? ` / ${cut(attack.versatile, 20)}` : "";
	return filled([cut(attack.damage, 20), type]).join(" ") + versatile + extraDamageText(attack);
}

function attackNotes (attack, t) {
	return filled([
		attack.when ? cut(timeText(attack.when, t), 40) : "",
		attack.range ? `${cut(attack.range, 20)} ft.` : "",
		...list(attack.mastery).map(m => cut(m, 20)),
		attack.thrownDamage ? `${t("sheet.thrown")} ${cut(attack.thrownDamage, 20)}` : "",
		attack.proficient === false ? t("pdf.official.notProficient") : "",
	]).join(", ");
}

/** The table of the weapons, and the names of the attacks that have no row. */
function weaponValues (s, t) {
	const attacks = list(s.attacks);
	const ordered = [...attacks.filter(a => !a.unarmed && !a.when), ...attacks.filter(a => a.unarmed), ...attacks.filter(a => a.when)];
	const values = {};
	FIELDS.weapons.forEach(([name, toHit, damage, notes], i) => {
		const attack = ordered[i];
		if (!attack) return;
		values[name] = {text: cut(attack.name, 40), maxSize: 9, align: 0};
		values[toHit] = {text: signed(attack.toHitDice ?? attack.toHit), maxSize: 9, align: 1};
		values[damage] = {text: damageText(attack), maxSize: 9, align: 0};
		values[notes] = {text: attackNotes(attack, t), maxSize: 9, align: 0};
	});
	return {values, left: ordered.slice(FIELDS.weapons.length).map(a => cut(a.name, 40))};
}

/** What the sheet has no field for, so it stands above the species traits: Honor and Sanity, resistances and immunities. */
function linesAboveTraits (s, t) {
	const scores = abilitiesOf(s).slice(ABILITIES.length).map(ability => {
		const score = `${numberText(s.scores[ability])} (${signed(s.mod?.[ability])})`;
		return `${t(`ability.${ability}`)}: ${score}, ${t("pdf.save")} ${total(s.saves?.[ability])}`;
	});
	const immune = [...list(s.immune), ...list(s.conditionImmune)];
	const defenses = [["sheet.resistances", s.resist], ["sheet.immunities", immune], ["sheet.vulnerabilities", s.vulnerable]]
		.map(([label, kinds]) => [t(label), joinNames(kinds)])
		.filter(([, kinds]) => kinds)
		.map(([label, kinds]) => `${label}: ${kinds}`);
	return [...scores, ...defenses];
}

/** The boxes of the features. `isCut` says that a box holds not all names. `rects` has the size of each box. */
function featureValues ({result, t, rects}) {
	const s = result.sheet;
	const {points} = object(s.spellcasting);
	const shown = list(result.features).filter(f => f && !f.hiddenInList).slice(0, 120);
	const isFrom = (...types) => f => types.includes(f.origin?.type);
	const ofClass = f => !isFrom("species", "feat", "background")(f);
	const groups = [
		// The sheet has no field for spell points either. They stand above the class features.
		[FIELDS.classFeatures, shown.filter(ofClass), points ? [`${t("points.title")}: ${pointsText(t, points)}`] : []],
		[[FIELDS.speciesTraits], shown.filter(isFrom("species")), linesAboveTraits(s, t)],
		[[FIELDS.feats], shown.filter(isFrom("feat", "background")), []],
	];
	const values = {};
	let isCut = false;
	for (const [fields, features, first] of groups) {
		const {texts, ok} = featureBoxes(features, fields.map(name => rects.get(name)), first);
		fields.forEach((name, i) => { values[name] = block(texts[i], 7); });
		if (!ok) isCut = true;
	}
	return {values, isCut};
}

function castingValues (s, t) {
	const casting = object(s.spellcasting);
	const casters = list(casting.classes);
	const sources = casters.length ? casters : list(casting.other).slice(0, 1);
	const unique = pick => [...new Set(filled(sources.map(pick)))].join(" / ");
	return {
		[FIELDS.spellAbility]: line(unique(c => (c.ability ? t(`ability.${c.ability}`, {fallback: cut(c.ability, 3)}) : ""))),
		[FIELDS.spellModifier]: middle(unique(c => signed(s.mod?.[c.ability]))),
		[FIELDS.spellDc]: middle(unique(c => numberText(c.dc))),
		[FIELDS.spellAttack]: middle(unique(c => signed(c.attackDice ?? c.attack))),
	};
}

/** The spell slots of each level. The slots of Pact Magic count at their level. */
function slotValues (casting, state) {
	const slots = casting.points ? [] : list(casting.slots);
	const pact = casting.pact && isNum(casting.pact.count) ? casting.pact : null;
	const values = {};
	FIELDS.slotTotal.forEach((name, i) => {
		const normal = slots[i] > 0 ? slots[i] : 0;
		const extra = pact && pact.level === i + 1 ? pact.count : 0;
		values[name] = middle(normal && extra ? `${normal}+${extra}` : numberText(normal || extra || null));
		const used = Math.min(normal, state.slotsUsed?.[i] || 0) + Math.min(extra, extra ? state.pactUsed || 0 : 0);
		Object.assign(values, marks(FIELDS.slotUsed[i], used));
	});
	return values;
}

function spellRowValues (row, {spell, note}) {
	// The "C" box already shows concentration, so the note holds only the time.
	const duration = spellDuration(spell)
		.replace(/Concentration, (up to )?/g, "")
		.replace(/\bUp to /g, "up to ")
		.replace("Instantaneous", "");
	return {
		[row.level]: middle(numberText(isNum(spell.level) ? spell.level : 0)),
		[row.name]: line(cut(spell.name, 60)),
		[row.time]: {text: shortTime(spell), maxSize: 8},
		[row.range]: {text: cut(spellRangeShort(spell), 30), maxSize: 8},
		[row.notes]: {text: cut(filled([note, duration]).join(", "), 60), maxSize: 8},
		[row.concentration]: list(spell.duration).some(d => d?.concentration),
		[row.ritual]: Boolean(spell.meta?.ritual),
		[row.material]: Boolean(spell.components?.m),
	};
}

/** The table of the spells, and the names of the spells that have no row. `rows` are the rows of this edition of the sheet. */
function spellValues (rows, {result, idx, t}) {
	const spells = spellsOf({result, idx, t});
	const values = Object.assign({}, ...rows.slice(0, spells.length).map((row, i) => spellRowValues(row, spells[i])));
	return {values, left: spells.slice(rows.length).map(entry => cut(entry.spell.name, 60))};
}

function detailValues (details, t) {
	const longText = value => winAnsi(typeof value === "string" ? value : "", 3000, true).trim();
	const labeled = (keys, textOf) => keys.filter(k => details[k]).map(k => `${t(`details.${k}`)}: ${textOf(details[k])}`);
	const facts = labeled(["age", "height", "weight", "eyes", "skin", "hair"], value => cut(value, 60)).join(", ");
	const story = labeled(["personality", "ideals", "bonds", "flaws"], longText);
	return {
		[FIELDS.alignment]: line(cut(details.alignment, 60)),
		[FIELDS.appearance]: block(filled([facts, longText(details.appearance)]).join("\n")),
		[FIELDS.backstory]: block(filled([longText(details.backstory), ...story]).join("\n")),
	};
}

/** The equipment and the attuned items, and the names of the attuned items that have no field. */
function inventoryValues (s, t, rects) {
	const inventory = list(s.inventory).slice(0, 150);
	const items = inventory.map(item => {
		const count = isNum(item.qty) && item.qty > 1 ? ` ×${item.qty}` : "";
		return `${cut(item.name, 60)}${count}${item.equipped ? ` (${t("pdf.official.equipped")})` : ""}`;
	});
	const oneEach = items.join("\n");
	const hasRoom = fits(oneEach, rects.get(FIELDS.equipment), 8);
	const attuned = inventory.filter(item => item.attuned).map(item => cut(item.name, 60));
	const values = {[FIELDS.equipment]: block(hasRoom ? oneEach : items.join(", "), 8)};
	FIELDS.attunement.forEach((slot, i) => {
		values[slot.name] = line(attuned[i] || "");
		values[slot.mark] = Boolean(attuned[i]);
	});
	return {values, left: attuned.slice(FIELDS.attunement.length)};
}

function coinValues (coins) {
	return Object.fromEntries(Object.entries(FIELDS.coins).map(([coin, name]) => [name, middle(coins[coin] ? numberText(coins[coin]) : "")]));
}

/**
 * The values of all fields, for `fillPdfForm`. `form` is the template as `readPdfForm` returns it: the sizes
 * of its boxes decide how much text goes in. `left` lists what the sheet has no room for.
 */
export function officialSheetValues ({char, result, idx, t, form}) {
	const s = result?.sheet;
	if (!char || !s) throw new TypeError("officialSheetValues needs a character and its evaluated sheet");
	const rects = new Map(list(form?.fields).map(f => [f.name, f.rect]));
	const state = object(char.state);
	const weapons = weaponValues(s, t);
	const features = featureValues({result, t, rects});
	const spells = spellValues((editionOf(form) || EDITIONS[0]).fields.spellRows, {result, idx, t});
	const inventory = inventoryValues(s, t, rects);
	return {
		values: {
			...headerValues(char, s),
			...hitPointValues(s, state),
			...combatValues(s, state),
			...abilityValues(s),
			...proficiencyValues(s, t),
			...weapons.values,
			...features.values,
			...castingValues(s, t),
			...slotValues(object(s.spellcasting), state),
			...spells.values,
			...detailValues(object(char.details), t),
			...inventory.values,
			...coinValues(object(char.currency)),
		},
		left: {attacks: weapons.left, spells: spells.left, attuned: inventory.left, features: features.isCut},
	};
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
