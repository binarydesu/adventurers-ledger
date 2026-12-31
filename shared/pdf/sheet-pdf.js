// Lays out a character sheet as a PDF. Pure function: it takes the character, the `evaluate()` result, the
// data index and a translate function, and returns the bytes of the file. It runs in the browser and in tests.
//
// Everything that comes from the character or from the data is untrusted text. `createPdf` converts every
// string to WinAnsi and escapes it. This module also cuts the lengths and the counts, so that a hostile
// character cannot make a huge file.
import {cutText, createPdf, winAnsi, measure} from "./pdf.js";
import {ACCENT, INK, MUTED, Pages, RULE} from "./page-flow.js";
import {fmtMod, displayName, stripTags, summarizeEntries, DMG_TYPE_CODES} from "../util.js";
import {abilitiesOf} from "../engine/more-abilities.js";
import {sheetSpells} from "../engine/spell-list.js";
import {spellDuration, spellRange} from "../spell-text.js";
import {HIGH_LEVEL, pointCost} from "../engine/spell-points.js";
import {extraDamageText} from "../engine/item-rules.js";
import {attackCount} from "../engine/actions.js";
import {timeText} from "../engine/attack-time.js";

export const SHEET_LIMITS = {pages: 12, features: 120, spells: 160, inventory: 150, featureChars: 320, detailChars: 2500, nameChars: 80};

const M = 36; // Page margin in points.
const GAP = 6; // Between two boxes of a row.
const PANEL = [0.96, 0.94, 0.9];

const ORD = ["Cantrip", "1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th", "9th"];
const SCHOOLS = {
	__proto__: null, A: "Abjuration", C: "Conjuration", D: "Divination", E: "Enchantment", V: "Evocation", I: "Illusion",
	N: "Necromancy", T: "Transmutation", P: "Psionic",
};

const isNum = v => typeof v === "number" && Number.isFinite(v);
const isObj = v => Boolean(v) && typeof v === "object";
/** A number, or a dash without one. */
const num = v => (isNum(v) ? String(v) : "-");
/** A bonus, or its text with proficiency dice such as "+3+1d4". */
const mod = v => (isNum(v) || typeof v === "string" ? fmtMod(v) : "-");
const list = v => (Array.isArray(v) ? v : []);
/** Room for weapons by property, such as "Simple and martial weapons (Finesse or Light, not Heavy)". */
export const WEAPON_TEXT = 160;
const cut = (v, n) => cutText(typeof v === "string" ? stripTags(v) : v, n);

/** The pool of the variant "spell points" for paper: "27 for each long rest. Cost of a slot: 1st 2, 2nd 3, 3rd 5". */
export function pointsText (t, {max, level}) {
	const costOf = n => (n < HIGH_LEVEL ? pointCost(n) : t("points.once", {cost: pointCost(n)}));
	const costs = Array.from({length: level}, (_, i) => `${ORD[i + 1]} ${costOf(i + 1)}`);
	return t("points.print", {max, costs: costs.join(", ")});
}

function castingTime (time) {
	const {number, unit} = time ?? {};
	return `${number ?? ""} ${unit === "bonus" ? "bonus action" : unit ?? ""}`.trim();
}

function spellInfo (sp) {
	const level = Number.isInteger(sp.level) && sp.level >= 0 && sp.level <= 9 ? sp.level : 0;
	const time = list(sp.time).slice(0, 2).map(castingTime).join(" or ");
	const c = sp.components || {};
	const comps = [c.v ? "V" : "", c.s ? "S" : "", c.m ? "M" : ""].filter(Boolean).join(", ");
	const school = SCHOOLS[sp.school] || (typeof sp.school === "string" ? sp.school : "");
	const flags = sp.meta?.ritual ? "ritual" : "";
	return {level, text: [school, time, spellRange(sp), comps, spellDuration(sp), flags].filter(Boolean).join(" | ")};
}

/** Plain text of 5etools entries, cut at `max` characters. Markup tags become their display text. */
function plainText (entries, max) {
	try {
		return winAnsi(summarizeEntries(entries, max), max + 4);
	} catch {
		return "";
	}
}

// --- The top of the first page: each part starts at `y` and returns where it ends ----------------------

function drawHeader (doc, {char, s, name, t}, y) {
	const width = doc.width - M * 2;
	let size = 22;
	while (size > 12 && measure(name, "bold", size) > width - 90) size -= 1;
	doc.text(M, y + size, name, {font: "bold", size, color: INK});
	doc.text(M, y + size, `${winAnsi(char.ruleset || s.ruleset, 8)}`, {font: "bold", size: 10, color: ACCENT, align: "right", width});
	y += size + 6;
	const details = isObj(char.details) ? char.details : {};
	const classText = c => `${cut(c.name, 40)} ${isNum(c.level) ? c.level : ""}${c.subclass ? ` (${cut(c.subclass.name, 40)})` : ""}`;
	const classLine = list(s.classes).map(classText).join(" / ");
	const subtitle = [s.species?.name, classLine, s.background?.name, details.alignment].map(v => cut(v, 120)).filter(Boolean).join("  |  ");
	for (const line of doc.wrap(subtitle, "regular", 10, width).slice(0, 2)) {
		doc.text(M, y + 10, line, {size: 10, color: MUTED});
		y += 12;
	}
	if (details.player) {
		doc.text(M, y + 10, `${t("pdf.player")}: ${cut(details.player, 80)}`, {size: 9, color: MUTED});
		y += 12;
	}
	y += 2;
	doc.line(M, y, M + width, y, {width: 1.4, color: ACCENT});
	return y + 8;
}

/** A row of boxes over the full width. `draw(value, x, width)` draws one. */
function drawRow (doc, values, draw) {
	const width = (doc.width - M * 2 - GAP * (values.length - 1)) / values.length;
	values.forEach((value, i) => draw(value, M + i * (width + GAP), width));
}

function drawCombatValues (doc, {s, t}, y) {
	const otherSpeeds = Object.entries(s.speed || {}).filter(([k, v]) => k !== "walk" && isNum(v) && v).map(([k, v]) => `${cut(k, 12)} ${v}`);
	const hitDice = Object.entries(s.hitDice || {}).map(([k, v]) => `${v}${cut(k, 6)}`).join(" + ");
	const boxes = [
		[t("sheet.ac"), num(s.ac?.value), cut(s.ac?.label, 24)],
		[t("sheet.hp"), num(s.hp?.max), hitDice],
		[t("sheet.initiative"), mod(s.initiativeDice ?? s.initiative), ""],
		[t("sheet.speed"), num(s.speed?.walk), otherSpeeds.join(", ") || "ft."],
		[t("sheet.pb"), s.pbDie || mod(s.pb), s.pbDie ? t("sheet.pbDieSub", {bonus: mod(s.pb)}) : ""],
		[`${t("sheet.passives")} ${t("sheet.passive.perception")}`, num(s.passives?.perception), ""],
	];
	drawRow(doc, boxes, ([label, value, sub], x, width) => {
		const centered = {align: "center", width};
		doc.rect(x, y, width, 46, {fill: PANEL, stroke: RULE});
		doc.text(x, y + 10, label.toUpperCase(), {font: "bold", size: 6.5, color: MUTED, ...centered});
		doc.text(x, y + 30, value, {font: "bold", size: value.length > 8 ? 11 : 17, color: INK, ...centered});
		if (sub) doc.text(x, y + 41, sub, {size: 7, color: MUTED, ...centered});
	});
	return y + 46 + 8;
}

function drawAbilities (doc, {s, t}, y) {
	drawRow(doc, abilitiesOf(s), (ability, x, width) => {
		const save = s.saves?.[ability] || {};
		const centered = {align: "center", width};
		doc.rect(x, y, width, 62, {fill: null, stroke: RULE, lineWidth: 0.8});
		doc.text(x, y + 11, t(`abilityShort.${ability}`), {font: "bold", size: 8, color: ACCENT, ...centered});
		doc.text(x, y + 32, mod(s.mod?.[ability]), {font: "bold", size: 18, color: INK, ...centered});
		doc.text(x, y + 43, num(s.scores?.[ability]), {size: 8, color: MUTED, ...centered});
		doc.line(x + 6, y + 47, x + width - 6, y + 47, {width: 0.4, color: RULE});
		doc.circle(x + 12, y + 55, 2.6, {fill: save.prof ? INK : null, stroke: INK, lineWidth: 0.6});
		doc.text(x + 18, y + 58, `${t("pdf.save")} ${mod(save.dice ?? save.total)}`, {size: 7.5, color: INK});
	});
	return y + 62 + 10;
}

// --- The left column ----------------------------------------------------------------------------------

/** More room for a bonus with proficiency dice. */
const diceRoom = s => (s.pbDie ? 22 : 0);

function drawSkills (flow, {doc, s, t}) {
	const wide = diceRoom(s);
	flow.heading(t("sheet.skills"));
	for (const [key, v] of Object.entries(s.skills || {}).slice(0, 30)) {
		if (!flow.ensure(12)) break;
		flow.y += 11.5;
		const {left, y} = flow;
		doc.circle(left + 4, y - 3, 2.6, {fill: v.prof ? INK : null, stroke: INK, lineWidth: 0.6});
		if (v.prof === 2) doc.circle(left + 4, y - 3, 4.3, {fill: null, stroke: INK, lineWidth: 0.5});
		doc.text(left + 10, y, mod(v.dice ?? v.total), {font: "bold", size: 8.5, color: INK, align: "right", width: 20 + wide});
		const label = `${t(`skill.${key}`, {fallback: displayName(key)})} (${t(`abilityShort.${v.ability}`, {fallback: ""})})`;
		doc.text(left + 36 + wide, y, label, {size: 8.5, color: INK});
	}
	flow.y += 4;
	const passives = ["perception", "investigation", "insight"].map(p => `${t(`sheet.passive.${p}`)} ${num((s.passives || {})[p])}`);
	flow.para(`${t("sheet.passives")}: ${passives.join(", ")}`, {size: 7.5, color: MUTED});
}

// --- The right column ---------------------------------------------------------------------------------

function damageText (a, t) {
	const type = cut(DMG_TYPE_CODES[a.damageType] || a.damageType, 20);
	const versatile = a.versatile ? ` / ${cut(a.versatile, 20)}` : "";
	const thrown = a.thrownDamage ? ` / ${cut(a.thrownDamage, 20)} ${t("sheet.thrown")}` : "";
	return `${cut(a.damage, 30)} ${type}${versatile}${thrown}${extraDamageText(a)}`.trim();
}

function drawAttacks (flow, {doc, s, t}) {
	flow.heading(t("sheet.attacks"));
	for (const a of list(s.attacks).slice(0, 14)) {
		if (!flow.ensure(24)) break;
		const damage = damageText(a, t);
		flow.y += 11;
		const bonusX = flow.left + flow.width * 0.42;
		doc.text(flow.left, flow.y, cut(a.name, 40), {font: "bold", size: 9, color: INK});
		doc.text(bonusX, flow.y, mod(a.toHitDice ?? a.toHit), {font: "bold", size: 9, color: INK});
		doc.text(bonusX + 30 + diceRoom(s), flow.y, damage, {size: 9, color: INK});
		const notes = [...(a.when ? [cut(timeText(a.when, t), 60)] : []), ...list(a.mastery).map(m => cut(m, 20))];
		if (notes.length) {
			flow.y += 9.5;
			doc.text(flow.left + 6, flow.y, notes.join(", "), {font: "italic", size: 7.5, color: MUTED});
		}
		flow.y += 2.5;
	}
	if (isNum(s.attacksPerAction) && (s.attacksPerAction > 1 || s.attacksWithPact)) flow.para(attackCount(s, t), {size: 8, color: MUTED});
}

/** Empty boxes to mark on paper, `step` points apart. Returns where the next thing can start. */
function drawCheckBoxes (doc, {x, y, count, step}) {
	for (let i = 0; i < count; ++i) {
		doc.rect(x, y - 7, 7, 7, {stroke: INK, lineWidth: 0.6});
		x += step;
	}
	return x;
}

function drawResources (flow, {doc, s, t}) {
	const resources = list(s.resources).slice(0, 30);
	if (!resources.length) return;
	flow.heading(t("sheet.resources"));
	for (const r of resources) {
		if (!flow.ensure(14)) break;
		flow.y += 11;
		const {y} = flow;
		let x = flow.left + doc.text(flow.left, y, cut(r.name, 50), {size: 9, color: INK}) + 6;
		if (r.unlimited) doc.text(x, y, t("sheet.unlimited"), {font: "italic", size: 8, color: MUTED});
		else {
			const max = isNum(r.max) ? r.max : 0;
			x = drawCheckBoxes(doc, {x, y, count: Math.min(max, 12), step: 10});
			if (max > 12) x += doc.text(x, y, `(${max})`, {size: 8, color: MUTED}) + 4;
			doc.text(x + 2, y, t(`sheet.recharge.${r.recharge}`, {fallback: ""}), {font: "italic", size: 7.5, color: MUTED});
		}
		flow.y += 2;
	}
}

function drawProficiencies (flow, {s, t}) {
	const prof = s.proficiencies || {};
	const names = (values, max = 40) => list(values).map(displayName).map(v => cut(v, max)).filter(Boolean).join(", ");
	const defenses = values => values.map(v => cut(typeof v === "string" ? v : v?.name, 30)).filter(Boolean).join(", ");
	const senses = Object.entries(s.senses || {}).map(([k, v]) => `${displayName(cut(k, 24))} ${isNum(v) ? v : ""} ft.`);
	flow.heading(t("sheet.proficiencies"));
	flow.labeled(t("sheet.armor"), names(prof.armor));
	flow.labeled(t("sheet.weapons"), names([...list(prof.weapons), ...list(prof.weaponNames)], WEAPON_TEXT));
	flow.labeled(t("sheet.tools"), names(prof.tools));
	flow.labeled(t("sheet.languages"), names(prof.languages));
	flow.labeled(t("sheet.senses"), senses.join(", "));
	flow.labeled(t("sheet.resistances"), defenses(list(s.resist)));
	flow.labeled(t("sheet.immunities"), defenses([...list(s.immune), ...list(s.conditionImmune)]));
	flow.labeled(t("sheet.vulnerabilities"), defenses(list(s.vulnerable)));
}

function itemText (item) {
	const quantity = isNum(item.qty) && item.qty > 1 ? ` x${item.qty}` : "";
	return `${cut(item.name, 60)}${quantity}${item.equipped ? " (E)" : ""}${item.attuned ? " (A)" : ""}`;
}

function drawInventory (flow, {char, s, t}) {
	flow.heading(t("sheet.inventory"));
	const items = list(s.inventory).slice(0, SHEET_LIMITS.inventory).map(itemText);
	if (items.length) flow.para(items.join(", "), {size: 8.5, gap: 3});
	const currency = isObj(char.currency) ? char.currency : {};
	const coins = ["pp", "gp", "ep", "sp", "cp"].filter(k => isNum(currency[k]) && currency[k]).map(k => `${currency[k]} ${k}`);
	flow.labeled(t("sheet.currency"), coins.join("  ") || "0 gp");
	const {weight, capacity} = s.carry || {};
	if (isNum(weight) && isNum(capacity)) flow.para(t("sheet.carry", {weight, capacity}), {size: 8, color: MUTED});
}

// --- The full width below the columns -----------------------------------------------------------------

/** The spells of the character, grouped as on the sheet. The result of a hostile character can have anything in its lists. */
function spellSections (sc, pools, spells) {
	if (!sc.classes) return [];
	const spellcasting = {
		...sc,
		classes: list(sc.classes).slice(0, 10).map(block => ({...block, grants: list(block.grants)})),
		other: list(sc.other),
		itemSpells: list(sc.itemSpells),
	};
	return sheetSpells({sheet: {spellcasting}, pools: list(pools)}, {spells: spells || new Map()});
}

function drawSlots (flow, {doc, t}, slots, pact) {
	if (!slots.some(n => n > 0) && !pact) return;
	if (!flow.ensure(18)) return;
	flow.y += 12;
	const {y} = flow;
	let x = flow.left;
	doc.text(x, y, `${t("sheet.slots")}:`, {font: "bold", size: 9, color: INK});
	x += 70;
	slots.forEach((n, i) => {
		if (!(n > 0)) return;
		x += doc.text(x, y, ORD[i + 1], {size: 8, color: MUTED}) + 3;
		x = drawCheckBoxes(doc, {x, y, count: Math.min(n, 8), step: 9}) + 8;
	});
	if (pact && isNum(pact.count)) {
		x += doc.text(x, y, t("sheet.pactSlots", {level: pact.level}), {size: 8, color: MUTED}) + 3;
		drawCheckBoxes(doc, {x, y, count: Math.min(pact.count, 6), step: 9});
	}
	flow.y += 6;
}

/** Spells in the order of their level, with a line above each level. `from` names what gives the spell. */
function drawSpells (flow, doc, spells) {
	let lastLevel = -1;
	for (const {spell, from} of spells) {
		const {level, text} = spellInfo(spell);
		if (level !== lastLevel) {
			lastLevel = level;
			flow.para(level ? `${ORD[level]} level` : `${ORD[0]}s`, {font: "bold", size: 8.5, color: ACCENT, gap: 1});
		}
		if (!flow.ensure(22)) break;
		flow.y += 10;
		const nameWidth = doc.text(flow.left + 6, flow.y, cut(spell.name, 60), {font: "bold", size: 8.5, color: INK});
		const about = [...from.map(n => cut(n, 40)), text].filter(Boolean).join(", ");
		const [line = ""] = doc.wrap(about, "regular", 7.5, flow.width - 12 - nameWidth - 6);
		doc.text(flow.left + 6 + nameWidth + 6, flow.y, line, {size: 7.5, color: MUTED});
		flow.y += 2;
	}
}

function drawSpellcasting (flow, {doc, s, t}, pools, idx) {
	const sc = s.spellcasting || {};
	const sections = spellSections(sc, pools, idx?.spells);
	const missing = list(sc.missing).slice(0, 30);
	if (!sections.length && !missing.length) return;
	flow.heading(t("sheet.spellcasting"), 12);
	if (sc.points) flow.labeled(t("points.title"), pointsText(t, sc.points));
	drawSlots(flow, {doc, t}, sc.points ? [] : list(sc.slots).slice(0, 9), sc.pact);
	const titleOf = b => `${cut(b.className, 40)}: ${t("sheet.spellDc")} ${num(b.dc)}, ${t("sheet.spellAttack")} ${mod(b.attackDice ?? b.attack)}`;
	let room = SHEET_LIMITS.spells;
	const draw = spells => {
		drawSpells(flow, doc, spells.slice(0, room));
		room = Math.max(0, room - spells.length);
	};
	for (const {block, ready, book} of sections) {
		flow.para(block ? titleOf(block) : t("sheet.otherSpells"), {font: "bold", size: 10});
		draw(ready);
		if (book.length) flow.para(t("pdf.spellbook"), {font: "italic", color: MUTED, gap: 1});
		draw(book);
		flow.y += 4;
	}
	if (!missing.length) return;
	const spells = missing.map(m => `${cut(m?.name, 60)} (${cut(m?.source, 20)}, ${cut(m?.from?.name, 40)})`).join(", ");
	flow.para(t("sheet.missingSpellsLine", {spells}), {size: 8, color: MUTED});
}

function originText (origin) {
	if (!isObj(origin)) return "";
	return [cut(origin.name, 40), isNum(origin.level) ? origin.level : ""].filter(v => v !== "").join(" ");
}

function drawFeatures (flow, {doc, t}, features) {
	if (!features.length) return;
	flow.heading(t("sheet.features"), 12);
	for (const f of features) {
		if (!flow.ensure(24)) break;
		const origin = originText(f.origin);
		// A feature that only the text of another one names comes after it, a little to the right.
		const indent = f.hiddenInList ? 8 : 0;
		const left = flow.left + indent;
		flow.y += 10.5;
		const nameWidth = doc.text(left, flow.y, cut(f.name, 80), {font: "bold", size: 9, color: INK});
		if (origin) doc.text(left + nameWidth + 6, flow.y, `(${origin})`, {font: "italic", size: 7.5, color: MUTED});
		flow.y += 1;
		const text = plainText(f.entries, SHEET_LIMITS.featureChars);
		if (text) flow.para(text, {size: 8.5, gap: 3, indent: indent + 6});
		else flow.y += 2;
	}
}

const DETAIL_FACTS = ["age", "height", "weight", "eyes", "skin", "hair", "faith"];
const DETAIL_TEXTS = ["appearance", "personality", "ideals", "bonds", "flaws", "allies", "backstory", "notes"];

function drawDetails (flow, {char, t}) {
	const details = isObj(char.details) ? char.details : {};
	const facts = DETAIL_FACTS.filter(k => details[k]).map(k => `${t(`details.${k}`)}: ${cut(details[k], 60)}`).join("   ");
	const texts = DETAIL_TEXTS.filter(k => details[k]);
	if (!facts && !texts.length) return;
	const max = SHEET_LIMITS.detailChars;
	flow.heading(t("sheet.details"), 12);
	if (facts) flow.para(facts, {size: 8.5, gap: 4});
	for (const k of texts) {
		if (!flow.ensure(30)) break;
		flow.para(t(`details.${k}`), {font: "bold", gap: 0});
		flow.para(winAnsi(details[k], max, true), {size: 8.5, gap: 4, indent: 6, max});
	}
}

function drawFooters ({doc, width, truncated}, {name, t}) {
	const total = doc.pageCount;
	const top = doc.height - M;
	for (let i = 0; i < total; ++i) {
		doc.selectPage(i);
		doc.line(M, top + 2, M + width, top + 2, {width: 0.4, color: RULE});
		doc.text(M, top + 12, `${name} - ${t("app.name")}`, {size: 7.5, color: MUTED});
		doc.text(M, top + 12, t("pdf.page", {n: i + 1, total}), {size: 7.5, color: MUTED, align: "right", width});
		if (truncated && i === total - 1) doc.text(M, top - 4, t("pdf.truncated"), {font: "italic", size: 8, color: ACCENT});
	}
}

/**
 * Build the sheet.
 * @param {{char: object, result: object, idx?: object, t: Function, paper?: string}} args
 * @returns {Uint8Array}
 */
export function buildSheetPdf ({char, result, idx, t, paper = "a4"}) {
	const s = result?.sheet;
	if (!char || !s) throw new TypeError("buildSheetPdf needs a character and its evaluated sheet");
	const name = cut(char.name, SHEET_LIMITS.nameChars) || "Unnamed";
	const doc = createPdf({title: name, paper, maxPages: SHEET_LIMITS.pages});
	doc.addPage();
	const pages = new Pages(doc, M);
	const sheet = {doc, char, s, name, t};

	const top = drawAbilities(doc, sheet, drawCombatValues(doc, sheet, drawHeader(doc, sheet, M)));
	const skills = pages.flow(M, 168, top);
	drawSkills(skills, sheet);
	const rightX = 168 + 14;
	const right = pages.flow(M + rightX, pages.width - rightX, top);
	drawAttacks(right, sheet);
	drawResources(right, sheet);
	drawProficiencies(right, sheet);
	drawInventory(right, sheet);

	// The main flow continues below the taller column, or on the last page when the right column ran over.
	const main = pages.flow(M, pages.width, (right.page === 0 ? Math.max(skills.y, right.y) : right.y) + 6);
	drawSpellcasting(main, sheet, result.pools, idx);
	drawFeatures(main, sheet, list(result.features).filter(Boolean).slice(0, SHEET_LIMITS.features));
	drawDetails(main, sheet);
	drawFooters(pages, sheet);
	return doc.finish();
}

/** A safe file name for the download: letters, digits, space, dash and underscore, at most 60 characters. */
export function pdfFileName (name) {
	const base = winAnsi(name, 120).normalize("NFD").replace(/[^A-Za-z0-9 _-]/g, "").trim().replace(/\s+/g, "-").slice(0, 60);
	return `${base || "character"}.pdf`;
}
