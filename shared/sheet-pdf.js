// Lays out a character sheet as a PDF. Pure function: it takes the character, the `evaluate()` result, the
// data index and a translate function, and returns the bytes of the file. It runs in the browser and in tests.
//
// Everything that comes from the character or from the data is untrusted text. `createPdf` converts every
// string to WinAnsi and escapes it. This module also cuts the lengths and the counts, so that a hostile
// character cannot make a huge file.
import {createPdf, winAnsi, measure} from "./pdf.js";
import {fmtMod, displayName, stripTags, summarizeEntries, DMG_TYPE_CODES} from "./util.js";
import {abilitiesOf} from "./engine/more-abilities.js";
import {sheetSpells} from "./engine/spell-list.js";
import {HIGH_LEVEL, pointCost} from "./engine/spell-points.js";

export const SHEET_LIMITS = {pages: 12, features: 120, spells: 160, inventory: 150, featureChars: 320, detailChars: 2500, nameChars: 80};

const M = 36; // Page margin in points.
const INK = [0.1, 0.1, 0.12];
const MUTED = [0.42, 0.42, 0.46];
const ACCENT = [0.5, 0.1, 0.1];
const PANEL = [0.96, 0.94, 0.9];
const RULE = [0.7, 0.66, 0.6];

const ORD = ["Cantrip", "1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th", "9th"];
const SCHOOLS = {__proto__: null, A: "Abjuration", C: "Conjuration", D: "Divination", E: "Enchantment", V: "Evocation", I: "Illusion", N: "Necromancy", T: "Transmutation", P: "Psionic"};

const isNum = v => typeof v === "number" && Number.isFinite(v);
/** A bonus, or its text with proficiency dice such as "+3+1d4". */
const mod = v => (isNum(v) || typeof v === "string" ? fmtMod(v) : "-");
const list = v => (Array.isArray(v) ? v : []);
/** Room for weapons by property, such as "Simple and martial weapons (Finesse or Light, not Heavy)". */
export const WEAPON_TEXT = 160;
const cut = (v, n) => winAnsi(typeof v === "string" ? stripTags(v) : v, n);

/** The pool of the variant "spell points" for paper: "27 for each long rest. Cost of a slot: 1st 2, 2nd 3, 3rd 5". */
export function pointsText (t, {max, level}) {
	const costs = Array.from({length: level}, (_, i) => `${ORD[i + 1]} ${i + 1 < HIGH_LEVEL ? pointCost(i + 1) : t("points.once", {cost: pointCost(i + 1)})}`);
	return t("points.print", {max, costs: costs.join(", ")});
}

/** The units of a range, for the number 1. */
const ONE_UNIT = {__proto__: null, feet: "foot", miles: "mile"};

export function spellRange (sp) {
	const r = sp?.range;
	if (!r || typeof r !== "object") return "";
	const d = r.distance || {};
	if (d.type === "self") return "Self";
	if (d.type === "touch") return "Touch";
	if (d.type === "sight") return "Sight";
	if (d.type === "unlimited") return "Unlimited";
	if (r.type === "special") return "Special";
	return d.amount != null ? `${d.amount} ${(Number(d.amount) === 1 && ONE_UNIT[d.type]) || d.type || ""}`.trim() : "";
}

export function spellDuration (sp) {
	return list(sp?.duration).slice(0, 2).map(d => {
		if (d?.type === "instant") return "Instantaneous";
		if (d?.type === "permanent") return "Until dispelled";
		if (d?.type === "special") return "Special";
		if (d?.type === "timed") {
			const dd = d.duration || {};
			const s = `${dd.upTo ? "up to " : ""}${dd.amount ?? ""} ${dd.type ?? ""}${dd.amount > 1 ? "s" : ""}`.trim();
			return d.concentration ? `Concentration, ${s}` : s;
		}
		return "";
	}).filter(Boolean).join(" or ");
}

function spellInfo (sp) {
	const level = Number.isInteger(sp.level) && sp.level >= 0 && sp.level <= 9 ? sp.level : 0;
	const time = list(sp.time).slice(0, 2).map(x => `${x?.number ?? ""} ${x?.unit === "bonus" ? "bonus action" : x?.unit ?? ""}`.trim()).join(" or ");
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
	const W = doc.width - M * 2;
	const BOTTOM = doc.height - M - 8;
	let truncated = false;

	// A flow is a column that fills from top to bottom. On overflow it moves to a new page with the full width.
	const newFlow = (left, width, y) => ({left, width, y, page: doc.pageCount - 1});
	const ensure = (f, h) => {
		if (truncated) return false;
		if (f.page === doc.pageCount - 1 && f.y + h <= BOTTOM) return true;
		if (f.page !== doc.pageCount - 1) return false; // Another flow already moved on. Stay safe and stop.
		if (!doc.addPage()) {
			truncated = true;
			return false;
		}
		f.page = doc.pageCount - 1;
		f.left = M;
		f.width = W;
		f.y = M;
		return true;
	};
	const heading = (f, text, size = 11) => {
		if (!ensure(f, size + 22)) return;
		f.y += size;
		doc.text(f.left, f.y, text, {font: "bold", size, color: ACCENT});
		f.y += 3;
		doc.line(f.left, f.y, f.left + f.width, f.y, {width: 0.6, color: RULE});
		f.y += 5;
	};
	// Wrapped paragraph. `parts` is a list of {text, font, color}: the lines carry the style of the first part.
	const para = (f, text, {font = "regular", size = 9, color = INK, indent = 0, gap = 2, max = 2000} = {}) => {
		const lines = doc.wrap(winAnsi(text, max, true), font, size, f.width - indent);
		const lh = size * 1.25;
		for (const line of lines) {
			if (!ensure(f, lh)) return;
			f.y += lh;
			if (line) doc.text(f.left + indent, f.y - size * 0.25, line, {font, size, color});
		}
		f.y += gap;
	};
	// A bold label followed by text on the same line (first line), the rest wraps below.
	const labeled = (f, label, text, {size = 9, gap = 2} = {}) => {
		const body = winAnsi(text, 1500);
		if (!body) return;
		const lab = `${winAnsi(label, 60)}: `;
		const lw = measure(lab, "bold", size);
		const lh = size * 1.25;
		const first = doc.wrap(body, "regular", size, f.width - lw);
		// The first line sits beside the label. The rest wraps at full width.
		const head = first[0] || "";
		const rest = first.slice(1).join(" ");
		if (!ensure(f, lh)) return;
		f.y += lh;
		doc.text(f.left, f.y - size * 0.25, lab, {font: "bold", size, color: INK});
		doc.text(f.left + lw, f.y - size * 0.25, head, {size, color: INK});
		if (rest) para(f, rest, {size, gap: 0});
		f.y += gap;
	};

	// ----- Header -----
	let y = M;
	let nameSize = 22;
	while (nameSize > 12 && measure(name, "bold", nameSize) > W - 90) nameSize -= 1;
	doc.text(M, y + nameSize, name, {font: "bold", size: nameSize, color: INK});
	doc.text(M, y + nameSize, `${winAnsi(char.ruleset || s.ruleset, 8)}`, {font: "bold", size: 10, color: ACCENT, align: "right", width: W});
	y += nameSize + 6;
	const d = char.details && typeof char.details === "object" ? char.details : {};
	const classLine = list(s.classes).map(c => `${cut(c.name, 40)} ${isNum(c.level) ? c.level : ""}${c.subclass ? ` (${cut(c.subclass.name, 40)})` : ""}`).join(" / ");
	const subtitle = [s.species?.name, classLine, s.background?.name, d.alignment].map(v => cut(v, 120)).filter(Boolean).join("  |  ");
	for (const line of doc.wrap(subtitle, "regular", 10, W).slice(0, 2)) {
		doc.text(M, y + 10, line, {size: 10, color: MUTED});
		y += 12;
	}
	if (d.player) {
		doc.text(M, y + 10, `${t("pdf.player")}: ${cut(d.player, 80)}`, {size: 9, color: MUTED});
		y += 12;
	}
	y += 2;
	doc.line(M, y, M + W, y, {width: 1.4, color: ACCENT});
	y += 8;

	// ----- Combat values -----
	const otherSpeeds = Object.entries(s.speed || {}).filter(([k, v]) => k !== "walk" && isNum(v) && v).map(([k, v]) => `${cut(k, 12)} ${v}`);
	const hitDice = Object.entries(s.hitDice || {}).map(([k, v]) => `${v}${cut(k, 6)}`).join(" + ");
	const boxes = [
		[t("sheet.ac"), isNum(s.ac?.value) ? String(s.ac.value) : "-", cut(s.ac?.label, 24)],
		[t("sheet.hp"), isNum(s.hp?.max) ? String(s.hp.max) : "-", hitDice],
		[t("sheet.initiative"), mod(s.initiativeDice ?? s.initiative), ""],
		[t("sheet.speed"), isNum(s.speed?.walk) ? String(s.speed.walk) : "-", otherSpeeds.join(", ") || "ft."],
		[t("sheet.pb"), s.pbDie || mod(s.pb), s.pbDie ? t("sheet.pbDieSub", {bonus: mod(s.pb)}) : ""],
		[`${t("sheet.passives")} ${t("sheet.passive.perception")}`, isNum(s.passives?.perception) ? String(s.passives.perception) : "-", ""],
	];
	const gap = 6;
	const bw = (W - gap * (boxes.length - 1)) / boxes.length;
	boxes.forEach(([label, value, sub], i) => {
		const x = M + i * (bw + gap);
		doc.rect(x, y, bw, 46, {fill: PANEL, stroke: RULE});
		doc.text(x, y + 10, label.toUpperCase(), {font: "bold", size: 6.5, color: MUTED, align: "center", width: bw});
		doc.text(x, y + 30, value, {font: "bold", size: value.length > 8 ? 11 : 17, color: INK, align: "center", width: bw});
		if (sub) doc.text(x, y + 41, sub, {size: 7, color: MUTED, align: "center", width: bw});
	});
	y += 46 + 8;

	// ----- Ability scores and saves -----
	const abilities = abilitiesOf(s);
	const aw = (W - gap * (abilities.length - 1)) / abilities.length;
	abilities.forEach((a, i) => {
		const x = M + i * (aw + gap);
		const save = s.saves?.[a] || {};
		doc.rect(x, y, aw, 62, {fill: null, stroke: RULE, lineWidth: 0.8});
		doc.text(x, y + 11, t(`abilityShort.${a}`), {font: "bold", size: 8, color: ACCENT, align: "center", width: aw});
		doc.text(x, y + 32, mod(s.mod?.[a]), {font: "bold", size: 18, color: INK, align: "center", width: aw});
		doc.text(x, y + 43, isNum(s.scores?.[a]) ? String(s.scores[a]) : "-", {size: 8, color: MUTED, align: "center", width: aw});
		doc.line(x + 6, y + 47, x + aw - 6, y + 47, {width: 0.4, color: RULE});
		doc.circle(x + 12, y + 55, 2.6, {fill: save.prof ? INK : null, stroke: INK, lineWidth: 0.6});
		doc.text(x + 18, y + 58, `${t("pdf.save")} ${mod(save.dice ?? save.total)}`, {size: 7.5, color: INK});
	});
	y += 62 + 10;

	// ----- Skills (left) and everything else (right) -----
	const colGap = 14;
	const leftW = 168;
	const left = newFlow(M, leftW, y);
	heading(left, t("sheet.skills"));
	const wide = s.pbDie ? 22 : 0; // proficiency dice need more room
	for (const [key, v] of Object.entries(s.skills || {}).slice(0, 30)) {
		if (!ensure(left, 12)) break;
		left.y += 11.5;
		const rowY = left.y;
		doc.circle(left.left + 4, rowY - 3, 2.6, {fill: v.prof ? INK : null, stroke: INK, lineWidth: 0.6});
		if (v.prof === 2) doc.circle(left.left + 4, rowY - 3, 4.3, {fill: null, stroke: INK, lineWidth: 0.5});
		doc.text(left.left + 10, rowY, mod(v.dice ?? v.total), {font: "bold", size: 8.5, color: INK, align: "right", width: 20 + wide});
		doc.text(left.left + 36 + wide, rowY, `${t(`skill.${key}`, {fallback: displayName(key)})} (${t(`abilityShort.${v.ability}`, {fallback: ""})})`, {size: 8.5, color: INK});
	}
	left.y += 4;
	const pp = s.passives || {};
	para(left, `${t("sheet.passives")}: ${["perception", "investigation", "insight"].map(p => `${t(`sheet.passive.${p}`)} ${isNum(pp[p]) ? pp[p] : "-"}`).join(", ")}`, {size: 7.5, color: MUTED});

	const right = newFlow(M + leftW + colGap, W - leftW - colGap, y);
	heading(right, t("sheet.attacks"));
	for (const a of list(s.attacks).slice(0, 14)) {
		if (!ensure(right, 24)) break;
		const dmg = `${cut(a.damage, 30)} ${cut(DMG_TYPE_CODES[a.damageType] || a.damageType, 20)}${a.versatile ? ` / ${cut(a.versatile, 20)}` : ""}${a.thrownDamage ? ` / ${cut(a.thrownDamage, 20)} ${t("sheet.thrown")}` : ""}`.trim();
		right.y += 11;
		doc.text(right.left, right.y, cut(a.name, 40), {font: "bold", size: 9, color: INK});
		doc.text(right.left + right.width * 0.42, right.y, mod(a.toHitDice ?? a.toHit), {font: "bold", size: 9, color: INK});
		doc.text(right.left + right.width * 0.42 + 30 + wide, right.y, dmg, {size: 9, color: INK});
		if (list(a.mastery).length) {
			right.y += 9.5;
			doc.text(right.left + 6, right.y, list(a.mastery).map(m => cut(m, 20)).join(", "), {font: "italic", size: 7.5, color: MUTED});
		}
		right.y += 2.5;
	}
	if (isNum(s.attacksPerAction) && s.attacksPerAction > 1) para(right, t("sheet.attacksPerAction", {n: s.attacksPerAction}), {size: 8, color: MUTED});
	if (list(s.resources).length) {
		heading(right, t("sheet.resources"));
		for (const r of list(s.resources).slice(0, 30)) {
			if (!ensure(right, 14)) break;
			right.y += 11;
			const label = cut(r.name, 50);
			const lw = doc.text(right.left, right.y, label, {size: 9, color: INK});
			let bx = right.left + lw + 6;
			if (r.unlimited) doc.text(bx, right.y, t("sheet.unlimited"), {font: "italic", size: 8, color: MUTED});
			else {
				const n = isNum(r.max) ? Math.max(0, Math.min(r.max, 12)) : 0;
				for (let i = 0; i < n; ++i) {
					doc.rect(bx, right.y - 7, 7, 7, {fill: null, stroke: INK, lineWidth: 0.6});
					bx += 10;
				}
				if (isNum(r.max) && r.max > 12) bx += doc.text(bx, right.y, `(${r.max})`, {size: 8, color: MUTED}) + 4;
				doc.text(bx + 2, right.y, t(`sheet.recharge.${r.recharge}`, {fallback: ""}), {font: "italic", size: 7.5, color: MUTED});
			}
			right.y += 2;
		}
	}
	const prof = s.proficiencies || {};
	heading(right, t("sheet.proficiencies"));
	const names = (arr, max = 40) => list(arr).map(displayName).map(v => cut(v, max)).filter(Boolean).join(", ");
	labeled(right, t("sheet.armor"), names(prof.armor));
	labeled(right, t("sheet.weapons"), names([...list(prof.weapons), ...list(prof.weaponNames)], WEAPON_TEXT));
	labeled(right, t("sheet.tools"), names(prof.tools));
	labeled(right, t("sheet.languages"), names(prof.languages));
	labeled(right, t("sheet.senses"), Object.entries(s.senses || {}).map(([k, v]) => `${displayName(cut(k, 24))} ${isNum(v) ? v : ""} ft.`).join(", "));
	labeled(right, t("sheet.resistances"), list(s.resist).map(v => cut(typeof v === "string" ? v : v?.name, 30)).filter(Boolean).join(", "));
	labeled(right, t("sheet.immunities"), [...list(s.immune), ...list(s.conditionImmune)].map(v => cut(typeof v === "string" ? v : v?.name, 30)).filter(Boolean).join(", "));

	heading(right, t("sheet.inventory"));
	const items = list(s.inventory).slice(0, SHEET_LIMITS.inventory).map(i => `${cut(i.name, 60)}${isNum(i.qty) && i.qty > 1 ? ` x${i.qty}` : ""}${i.equipped ? " (E)" : ""}${i.attuned ? " (A)" : ""}`);
	if (items.length) para(right, items.join(", "), {size: 8.5, gap: 3});
	const cur = char.currency && typeof char.currency === "object" ? ["pp", "gp", "ep", "sp", "cp"].filter(k => isNum(char.currency[k]) && char.currency[k]).map(k => `${char.currency[k]} ${k}`).join("  ") : "";
	labeled(right, t("sheet.currency"), cur || "0 gp");
	if (isNum(s.carry?.weight) && isNum(s.carry?.capacity)) para(right, t("sheet.carry", {weight: s.carry.weight, capacity: s.carry.capacity}), {size: 8, color: MUTED});

	// The main flow continues below the taller column, or on the last page when the right column ran over.
	const main = newFlow(M, W, 0);
	main.page = doc.pageCount - 1;
	main.y = right.page === 0 ? Math.max(left.y, right.y) + 6 : right.y + 6;
	if (right.page !== 0) main.page = right.page;

	// ----- Spellcasting -----
	const sc = s.spellcasting || {};
	const sections = sc.classes ? sheetSpells({sheet: {spellcasting: {...sc, classes: list(sc.classes).slice(0, 10).map(b => ({...b, grants: list(b.grants)})), other: list(sc.other), itemSpells: list(sc.itemSpells)}}, pools: list(result.pools)}, {spells: idx?.spells || new Map()}) : [];
	const missing = list(sc.missing).slice(0, 30);
	if (sections.length || missing.length) {
		heading(main, t("sheet.spellcasting"), 12);
		if (sc.points) labeled(main, t("points.title"), pointsText(t, sc.points));
		const slots = sc.points ? [] : list(sc.slots).slice(0, 9);
		if (slots.some(n => n > 0) || sc.pact) {
			if (ensure(main, 18)) {
				main.y += 12;
				let x = main.left;
				doc.text(x, main.y, `${t("sheet.slots")}:`, {font: "bold", size: 9, color: INK});
				x += 70;
				slots.forEach((n, i) => {
					if (!(n > 0)) return;
					const label = ORD[i + 1];
					x += doc.text(x, main.y, label, {size: 8, color: MUTED}) + 3;
					for (let k = 0; k < Math.min(n, 8); ++k) {
						doc.rect(x, main.y - 7, 7, 7, {stroke: INK, lineWidth: 0.6});
						x += 9;
					}
					x += 8;
				});
				if (sc.pact && isNum(sc.pact.count)) {
					x += doc.text(x, main.y, t("sheet.pactSlots", {level: sc.pact.level}), {size: 8, color: MUTED}) + 3;
					for (let k = 0; k < Math.min(sc.pact.count, 6); ++k) {
						doc.rect(x, main.y - 7, 7, 7, {stroke: INK, lineWidth: 0.6});
						x += 9;
					}
				}
				main.y += 6;
			}
		}
		let spellCount = 0;
		for (const {block: b, ready, book} of sections) {
			para(main, b ? `${cut(b.className, 40)}: ${t("sheet.spellDc")} ${isNum(b.dc) ? b.dc : "-"}, ${t("sheet.spellAttack")} ${mod(b.attackDice ?? b.attack)}` : t("sheet.otherSpells"), {font: "bold", size: 10, color: INK, gap: 2});
			for (const [label, spells] of [[null, ready], [t("pdf.spellbook"), book]]) {
				if (label && spells.length) para(main, label, {font: "italic", size: 9, color: MUTED, gap: 1});
				let lastLevel = -1;
				for (const {spell: sp, from} of spells) {
					if (++spellCount > SHEET_LIMITS.spells) break;
					const info = spellInfo(sp);
					if (info.level !== lastLevel) {
						lastLevel = info.level;
						para(main, info.level ? `${ORD[info.level]} level` : ORD[0] + "s", {font: "bold", size: 8.5, color: ACCENT, gap: 1});
					}
					if (!ensure(main, 22)) break;
					main.y += 10;
					const nw = doc.text(main.left + 6, main.y, cut(sp.name, 60), {font: "bold", size: 8.5, color: INK});
					const lines = doc.wrap([...from.map(n => cut(n, 40)), info.text].filter(Boolean).join(", "), "regular", 7.5, main.width - 12 - nw - 6);
					doc.text(main.left + 6 + nw + 6, main.y, lines[0] || "", {size: 7.5, color: MUTED});
					main.y += 2;
				}
			}
			main.y += 4;
		}
		if (missing.length) para(main, t("sheet.missingSpellsLine", {spells: missing.map(m => `${cut(m?.name, 60)} (${cut(m?.source, 20)}, ${cut(m?.from?.name, 40)})`).join(", ")}), {size: 8, color: MUTED, gap: 2});
	}

	// ----- Features -----
	// A feature that only the text of another one names comes after it, a little to the right.
	const features = list(result?.features).filter(Boolean).slice(0, SHEET_LIMITS.features);
	if (features.length) {
		heading(main, t("sheet.features"), 12);
		for (const f of features) {
			if (!ensure(main, 24)) break;
			const origin = f.origin && typeof f.origin === "object" ? [cut(f.origin.name, 40), isNum(f.origin.level) ? f.origin.level : ""].filter(v => v !== "").join(" ") : "";
			const left = main.left + (f.hiddenInList ? 8 : 0);
			main.y += 10.5;
			const nw = doc.text(left, main.y, cut(f.name, 80), {font: "bold", size: 9, color: INK});
			if (origin) doc.text(left + nw + 6, main.y, `(${origin})`, {font: "italic", size: 7.5, color: MUTED});
			main.y += 1;
			const text = plainText(f.entries, SHEET_LIMITS.featureChars);
			if (text) para(main, text, {size: 8.5, color: INK, gap: 3, indent: left - main.left + 6});
			else main.y += 2;
		}
	}

	// ----- Details -----
	const DETAILS = ["appearance", "personality", "ideals", "bonds", "flaws", "allies", "backstory", "notes"];
	const facts = ["age", "height", "weight", "eyes", "skin", "hair", "faith"].filter(k => d[k]).map(k => `${t(`details.${k}`)}: ${cut(d[k], 60)}`).join("   ");
	if (facts || DETAILS.some(k => d[k])) {
		heading(main, t("sheet.details"), 12);
		if (facts) para(main, facts, {size: 8.5, gap: 4});
		for (const k of DETAILS) {
			if (!d[k]) continue;
			if (!ensure(main, 30)) break;
			para(main, t(`details.${k}`), {font: "bold", size: 9, gap: 0});
			para(main, winAnsi(d[k], SHEET_LIMITS.detailChars, true), {size: 8.5, gap: 4, indent: 6, max: SHEET_LIMITS.detailChars});
		}
	}

	// ----- Footer on every page -----
	const total = doc.pageCount;
	for (let i = 0; i < total; ++i) {
		doc.selectPage(i);
		doc.line(M, doc.height - M + 2, M + W, doc.height - M + 2, {width: 0.4, color: RULE});
		doc.text(M, doc.height - M + 12, `${name} - ${t("app.name")}`, {size: 7.5, color: MUTED});
		doc.text(M, doc.height - M + 12, t("pdf.page", {n: i + 1, total}), {size: 7.5, color: MUTED, align: "right", width: W});
		if (truncated && i === total - 1) doc.text(M, doc.height - M - 4, t("pdf.truncated"), {font: "italic", size: 8, color: ACCENT});
	}
	return doc.finish();
}

/** A safe file name for the download: letters, digits, space, dash and underscore, at most 60 characters. */
export function pdfFileName (name) {
	const base = winAnsi(name, 120).normalize("NFD").replace(/[^A-Za-z0-9 _-]/g, "").trim().replace(/\s+/g, "-").slice(0, 60);
	return `${base || "character"}.pdf`;
}
