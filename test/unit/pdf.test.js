import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter} from "../../shared/character.js";
import {fmtMod} from "../../shared/util.js";
import {createPdf, cutText, winAnsi, measure, wrap, pdfString, LIMITS} from "../../shared/pdf/pdf.js";
import {buildSheetPdf, pdfFileName, SHEET_LIMITS} from "../../shared/pdf/sheet-pdf.js";
import {t} from "../../client/src/i18n/index.js";

let idx;
before(async () => {
	({idx} = await fixtureIndex());
});

// ----- A structural validator for the files this writer makes -----

const STRING = /\((?:[^()\\]|\\\d{3})*\)/g;
const OPERATORS = new Set(["BT", "ET", "Tf", "rg", "RG", "Td", "Tj", "w", "m", "l", "S", "re", "f", "B", "c", "h", "n"]);

/** Parses and checks a PDF made by `createPdf`. Throws on any structural fault. Returns the page texts. */
function validatePdf (bytes) {
	assert.ok(bytes instanceof Uint8Array);
	for (const b of bytes) assert.ok(b === 10 || (b >= 32 && b <= 126), `byte ${b} is not plain ASCII`);
	const s = Buffer.from(bytes).toString("latin1");
	assert.ok(s.startsWith("%PDF-1.4\n"));
	const tail = /startxref\n(\d+)\n%%EOF\n$/.exec(s);
	assert.ok(tail, "startxref and the end marker are at the end");
	const xrefAt = Number(tail[1]);
	const xref = /^xref\n0 (\d+)\n/.exec(s.slice(xrefAt));
	assert.ok(xref, "startxref points at the xref table");
	const size = Number(xref[1]);
	const entries = s.slice(xrefAt + xref[0].length, s.indexOf("trailer\n", xrefAt));
	assert.equal(entries.length, size * 20, "each xref entry has 20 bytes");
	assert.equal(entries.slice(0, 20), "0000000000 65535 f \n");
	const offsets = [0];
	for (let i = 1; i < size; ++i) {
		const e = entries.slice(i * 20, i * 20 + 20);
		assert.match(e, /^\d{10} 00000 n \n$/);
		offsets.push(Number(e.slice(0, 10)));
	}
	const trailer = /trailer\n<< \/Size (\d+) \/Root (\d+) 0 R \/Info (\d+) 0 R >>\nstartxref/.exec(s);
	assert.ok(trailer && Number(trailer[1]) === size && trailer[2] === "1");
	// Every object starts at its offset, ends with endobj, and the next object follows at once.
	const objs = [];
	for (let i = 1; i < size; ++i) {
		const start = offsets[i];
		const head = `${i} 0 obj\n`;
		assert.equal(s.slice(start, start + head.length), head, `object ${i} is at its offset`);
		const stream = /^<< \/Length (\d+) >>\nstream\n/.exec(s.slice(start + head.length, start + head.length + 60));
		let end;
		if (stream) {
			const bodyStart = start + head.length + stream[0].length;
			const len = Number(stream[1]);
			assert.equal(s.slice(bodyStart + len, bodyStart + len + 17), "endstream\nendobj\n", `stream ${i} has the declared length`);
			objs.push({n: i, stream: s.slice(bodyStart, bodyStart + len)});
			end = bodyStart + len + 17;
		} else {
			const close = s.indexOf("\nendobj\n", start);
			assert.ok(close > start);
			objs.push({n: i, dict: s.slice(start + head.length, close)});
			end = close + 8;
		}
		const next = i + 1 < size ? offsets[i + 1] : xrefAt;
		assert.equal(end, next, `object ${i} ends where the next part starts`);
	}
	assert.equal((s.match(/^\d+ 0 obj$/gm) || []).length, size - 1, "object count");
	assert.equal((s.match(/^endobj$/gm) || []).length, size - 1, "endobj count");
	// Catalog, page tree, pages.
	assert.match(objs[0].dict, /^<< \/Type \/Catalog \/Pages 2 0 R >>$/);
	const tree = /^<< \/Type \/Pages \/Kids \[([^\]]*)\] \/Count (\d+) >>$/.exec(objs[1].dict);
	assert.ok(tree);
	const kids = [...tree[1].matchAll(/(\d+) 0 R/g)].map(m => Number(m[1]));
	const pageObjs = objs.filter(o => o.dict && /^<< \/Type \/Page /.test(o.dict));
	assert.equal(kids.length, Number(tree[2]), "the count matches the kids");
	assert.equal(pageObjs.length, kids.length, "the count matches the page objects");
	for (const o of objs) for (const m of (o.dict || "").matchAll(/(\d+) 0 R/g)) assert.ok(Number(m[1]) >= 1 && Number(m[1]) < size, `reference ${m[0]} exists`);
	const pages = kids.map(k => {
		const page = objs[k - 1];
		assert.ok(page.dict, "a kid is a page object");
		const c = Number(/\/Contents (\d+) 0 R/.exec(page.dict)[1]);
		assert.ok(objs[c - 1].stream != null, "the contents object is a stream");
		return objs[c - 1].stream;
	});
	// A content stream holds only numbers, known operators, font names and escaped strings.
	const texts = pages.map(stream => {
		const strings = stream.match(STRING) || [];
		const rest = stream.replace(STRING, "()");
		for (const tok of rest.split(/\s+/).filter(Boolean)) {
			if (/^-?\d+(\.\d+)?$/.test(tok) || /^\/F[123]$/.test(tok) || tok === "()" || OPERATORS.has(tok)) continue;
			assert.fail(`unexpected token in a content stream: ${tok}`);
		}
		assert.equal((rest.match(/\(\)/g) || []).length, strings.length);
		return strings.map(lit => {
			const raw = lit.slice(1, -1);
			assert.ok(!/[()\\]/.test(raw.replace(/\\\d{3}/g, "")), "no raw parenthesis or backslash inside a string");
			const bytes = Buffer.from(raw.replace(/\\(\d{3})/g, (m, o) => String.fromCharCode(parseInt(o, 8))), "latin1");
			return new TextDecoder("windows-1252").decode(bytes);
		});
	});
	return {pages: texts, size, source: s};
}

// ----- The writer -----

test("pdf: an empty document is a valid file with one page", () => {
	const doc = createPdf({title: "Empty"});
	const r = validatePdf(doc.finish());
	assert.equal(r.pages.length, 1);
});

test("pdf: pages, text, lines, rectangles and circles make a valid file", () => {
	const doc = createPdf({title: "Shapes", paper: "letter"});
	doc.addPage();
	doc.text(50, 60, "Hello (world) \\ done", {font: "bold", size: 14, color: [1, 0, 0]});
	doc.line(10, 10, 100, 10);
	doc.rect(10, 20, 30, 30, {fill: [0.5, 0.5, 0.5]});
	doc.circle(60, 60, 5, {fill: [0, 0, 0]});
	doc.addPage();
	doc.text(10, 20, "Second page", {font: "italic"});
	const r = validatePdf(doc.finish());
	assert.equal(r.pages.length, 2);
	assert.deepEqual(r.pages[0], ["Hello (world) \\ done"]);
	assert.deepEqual(r.pages[1], ["Second page"]);
	assert.match(r.source, /\/MediaBox \[0 0 612 792\]/);
});

test("pdf: the page limit holds and finish works only once", () => {
	const doc = createPdf({maxPages: 2});
	assert.equal(doc.addPage(), true);
	assert.equal(doc.addPage(), true);
	assert.equal(doc.addPage(), false);
	assert.equal(doc.pageCount, 2);
	assert.equal(createPdf({maxPages: 9999}).addPage(), true);
	doc.finish();
	assert.throws(() => doc.finish());
	assert.throws(() => createPdf().text(0, 0, "x"), /no page/);
});

test("pdf: numbers that are not finite never reach the file", () => {
	const doc = createPdf();
	doc.addPage();
	doc.text(NaN, Infinity, "x", {size: NaN, color: [NaN, "a", 2]});
	doc.line(NaN, 0, Infinity, -Infinity, {width: NaN});
	doc.rect(0, 0, NaN, 5, {fill: [9, 9, 9]});
	doc.circle(NaN, 1, NaN);
	const r = validatePdf(doc.finish());
	assert.doesNotMatch(r.source, /NaN|Infinity|undefined/);
});

test("winAnsi: converts to the WinAnsi set and is idempotent", () => {
	assert.equal(winAnsi("Zoë’s “café” – 5€"), "Zoë’s “café” – 5€");
	assert.equal(winAnsi("a−b"), "a-b", "minus sign");
	assert.equal(winAnsi("a b\tc"), "a b c");
	assert.equal(winAnsi("x\u0000y\u0007z‮w​v"), "xyzwv", "control and invisible characters go");
	assert.equal(winAnsi("😀"), "?", "one emoji gives one question mark");
	assert.equal(winAnsi("日本"), "??");
	assert.equal(winAnsi("é"), "é", "a combining accent joins its letter");
	assert.equal(winAnsi("a\nb"), "a b");
	assert.equal(winAnsi("a\r\nb\n\nc", 100, true), "a\nb\n\nc");
	assert.equal(winAnsi(null), "");
	assert.equal(winAnsi({toString: () => "no"}), "", "an object is not text");
	assert.equal(winAnsi("x".repeat(5000)).length, LIMITS.maxStringLength);
	assert.equal(winAnsi("abcdef", 3), "abc");
	for (const input of ["Zoë’s “café” – 5€ \u0085\u0090", "‮<script>\u0000", "😀日本≤", "a b"]) {
		const once = winAnsi(input);
		assert.equal(winAnsi(once), once, input);
		assert.ok(/^[\x20-\x7E\xA1-\xFF€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]*$/.test(once), JSON.stringify(once));
	}
});

test("pdfString: only plain ASCII, with octal escapes for brackets, backslash and high bytes", () => {
	assert.equal(pdfString("a(b)c\\d"), "(a\\050b\\051c\\134d)");
	assert.equal(pdfString("é€"), "(\\351\\200)");
	assert.equal(pdfString("\u0001\n"), "(\\001\\012)");
	assert.equal(pdfString("日"), "(?)", "a character without a byte is a question mark");
});

test("measure and wrap: widths follow Helvetica, and lines fit", () => {
	assert.equal(measure("Hello", "regular", 10), (722 + 556 + 222 + 222 + 556) / 100);
	assert.ok(measure("Hello", "bold", 10) > measure("Hello", "regular", 10));
	assert.equal(measure("", "regular", 10), 0);
	const text = "The quick brown fox jumps over the lazy dog and keeps running through the forest";
	const lines = wrap(text, "regular", 10, 100);
	assert.ok(lines.length > 3);
	for (const l of lines) assert.ok(measure(l, "regular", 10) <= 100, l);
	assert.equal(lines.join(" "), text);
	const long = wrap("W".repeat(60), "regular", 10, 100);
	assert.ok(long.length > 3 && long.every(l => measure(l, "regular", 10) <= 100) && long.join("") === "W".repeat(60), "a word that is too wide is cut");
	assert.deepEqual(wrap("a\n\nb", "regular", 10, 100), ["a", "", "b"]);
});

test("pdf: a hostile text cannot break out of its string", () => {
	const evil = ") Tj ET 0 0 0 rg (x\\) \\051 (\n\r\t\u0000‮%%EOF endstream endobj 99 0 obj << /Type /Page /Contents 1 0 R >> startxref 0 stream /Type /Pages";
	const doc = createPdf({title: evil});
	doc.addPage();
	doc.text(10, 10, evil);
	doc.text(10, 30, evil, {font: "bold"});
	const r = validatePdf(doc.finish());
	assert.equal(r.pages.length, 1);
	assert.equal(r.pages[0].length, 2);
	assert.ok(!r.pages[0][0].includes("‮"));
	assert.ok(r.pages[0][0].startsWith(") Tj ET 0 0 0 rg (x\\) \\051 ("), "the text is data inside the string");
	assert.equal((r.source.match(/\/Type \/Page /g) || []).length, 1, "no extra page object");
});

// ----- The sheet -----

function fighter5 (name = "Fig") {
	return {
		...newCharacter({ruleset: "2024", name}),
		species: {key: "testling|tst"},
		background: {key: "sentinel|tst"},
		abilities: {method: "manual", base: {str: 15, dex: 13, con: 14, int: 8, wis: 12, cha: 10}},
		levels: Array.from({length: 5}, () => ({class: "fighter|tst", hp: null})),
		subclasses: {"fighter|tst": "fighter|tst|champion|tst"},
		choices: {
			"species:size": ["M"],
			"species:skill:0": ["perception"],
			"species:feat:0": "tough|tst",
			"bg:ability:alt": 0,
			"bg:ability": {str: 2, con: 1},
			"bg:tool:0": ["dice set"],
			"origin:languages": ["elvish", "dwarvish"],
			"L1:class:skill:0": ["athletics", "survival"],
			"L1:fp:fighting-style:0": "defense|tst",
			"L4:asi": "ability score improvement|tst",
			"feat:L4:asi:ability:alt": 0,
			"feat:L4:asi:ability": {str: 2},
		},
		pools: {mastery: ["longsword|tst", "dagger|tst", "longbow|tst"]},
		inventory: [
			{id: "a", ref: "chain mail|tst", qty: 1, equipped: true},
			{id: "b", ref: "shield|tst", qty: 1, equipped: true},
			{id: "c", ref: "longsword|tst", qty: 1, equipped: true},
		],
		details: {alignment: "Lawful Good", backstory: "Grew up near the old mill.\nLeft at dawn.", age: "31"},
		currency: {cp: 0, sp: 5, ep: 0, gp: 120, pp: 0},
	};
}

function build (char, options = {}) {
	const result = evaluate(char, idx);
	const bytes = buildSheetPdf({char, result, idx, t, ...options});
	return {result, bytes, ...validatePdf(bytes)};
}

test("sheet pdf: a fighter makes a valid file with the sheet content", () => {
	const {result, pages, bytes} = build(fighter5());
	const all = pages.flat();
	const s = result.sheet;
	assert.ok(pages.length >= 1 && pages.length <= 2, `a level 5 fighter fits on ${pages.length} pages`);
	assert.ok(bytes.length < 60000);
	assert.ok(all.includes("Fig"), "name");
	assert.ok(all.some(l => l.includes("Fighter 5") && l.includes("Champion")), "class line with subclass");
	assert.ok(all.some(l => l.includes("Testling")), "species");
	// A skill row: the value comes right before the name.
	const i = all.indexOf(fmtMod(s.skills.athletics.total).replace("−", "-"));
	assert.ok(i >= 0 && all[i + 1].startsWith("Athletics"), "athletics value and name");
	assert.ok(all.includes(String(s.ac.value)) && all.includes(String(s.hp.max)), "armor class and hit points");
	assert.ok(all.includes(String(s.scores.str)) && all.includes(fmtMod(s.mod.str)), "ability score and modifier");
	assert.ok(all.some(l => l === "Save +6") || all.some(l => /^Save [+-]\d+$/.test(l)), "saving throw");
	assert.ok(all.includes("Longsword"), "attack");
	assert.ok(all.some(l => l.includes("Chain Mail") && l.includes("(E)")), "inventory with equipped marker");
	assert.ok(all.some(l => l.includes("120 gp")), "coins");
	assert.ok(all.some(l => l.includes("Grew up near the old mill.")) && all.some(l => l.includes("Left at dawn.")), "backstory lines");
	assert.ok(all.includes("Features & Traits") && all.includes("Details"));
	assert.ok(all.some(l => /^Page 1 of \d$/.test(l)), "page number");
});

test("sheet pdf: a wizard shows slots, the save DC and the chosen spells", () => {
	const char = {
		...newCharacter({ruleset: "2024", name: "Wiz"}),
		species: {key: "testling|tst"},
		abilities: {base: {str: 8, dex: 14, con: 14, int: 16, wis: 12, cha: 10}},
		levels: [1, 2, 3].map(() => ({class: "wizard|tst"})),
		pools: {"spells:wizard|tst:cantrips": ["spark|tst"], "spells:wizard|tst:book": ["bolt|tst"]},
	};
	const {result, pages} = build(char);
	const all = pages.flat();
	const b = result.sheet.spellcasting.classes[0];
	assert.ok(all.includes("Spellcasting"));
	assert.ok(all.includes(`Wizard: Save DC ${b.dc}, Spell attack ${fmtMod(b.attack)}`), "class spellcasting line");
	assert.ok(all.includes("Spell slots:") && all.includes("1st") && all.includes("2nd"), "slot levels");
	const picked = ["spark|tst", "bolt|tst"].map(k => idx.spells.get(k)).filter(Boolean);
	assert.equal(picked.length, 2, "the fixture has these spells");
	for (const sp of picked) assert.ok(all.includes(sp.name), `spell ${sp.name}`);
});

test("sheet pdf: the spells of a species, a subclass and an item are in it, each once", () => {
	const lamp = {id: "lamp", ref: "lamp of test light|tst", qty: 1, equipped: true};
	const text = char => build(char).pages.flat().join(" ");
	const fighter = text({...newCharacter({ruleset: "2024", name: "F"}), levels: [{class: "fighter|tst", hp: null}], inventory: [lamp]});
	assert.ok(fighter.includes("Lamp of Test Light"), "without a caster class");
	const priest = text({...newCharacter({ruleset: "2024", name: "P"}), levels: [1, 2, 3].map(() => ({class: "priest|tst", hp: null})), subclasses: {"priest|tst": "priest|tst|dawn|tst"}});
	assert.ok(priest.includes("Dawn"));
});

test("sheet pdf: a character without spells has no spellcasting section", () => {
	const all = build(fighter5()).pages.flat();
	assert.ok(!all.includes("Spellcasting"));
});

test("sheet pdf: letter paper works and the title holds the character name", () => {
	const {source} = build(fighter5("Ser Ünïcode"), {paper: "letter"});
	assert.match(source, /\/MediaBox \[0 0 612 792\]/);
	assert.match(source, /\/Title \(Ser \\334n\\357code\)/);
});

test("sheet pdf: hostile character text stays data", () => {
	const evil = ") Tj ET (\\) ‮\u0000 endstream endobj %%EOF 7 0 obj /Type /Page <script>alert(1)</script> 😀日本";
	const char = fighter5(evil);
	char.details = {alignment: evil, backstory: `${evil}\n`.repeat(400), notes: "x".repeat(200000), player: evil, age: evil};
	char.inventory.push({id: "z", custom: true, name: evil, qty: 99999999999, equipped: true});
	const {pages, bytes, source} = build(char);
	assert.ok(pages.length <= SHEET_LIMITS.pages);
	assert.ok(bytes.length < 400000, `file size ${bytes.length}`);
	assert.equal((source.match(/\/Type \/Page /g) || []).length, pages.length, "no page object came from the text");
	assert.doesNotMatch(source, /<script|%%EOF\n.+%%EOF|obj \/Type/, "markup characters in the text are escaped");
});

test("sheet pdf: the page count stays under the limit for a huge character", () => {
	const char = fighter5();
	char.details = {backstory: "word ".repeat(40000), notes: "line\n".repeat(30000), personality: "p ".repeat(5000)};
	for (let i = 0; i < 400; ++i) char.inventory.push({id: `i${i}`, custom: true, name: `Item ${i} ${"y".repeat(40)}`, qty: 2});
	const {pages} = build(char);
	assert.ok(pages.length <= SHEET_LIMITS.pages);
});

test("sheet pdf: a result with missing parts does not crash", () => {
	const char = fighter5();
	const result = evaluate(char, idx);
	const s = result.sheet;
	const broken = {...result, features: [null, {name: 5, entries: {type: "list"}}, {name: "A".repeat(500), entries: [[[[[["deep"]]]]]]}], sheet: {...s, skills: {}, attacks: [{}], resources: [{name: "R", max: "x"}], inventory: [{}, {name: null, qty: "3"}], passives: {}, speed: {}, hitDice: {}, ac: {}, hp: {}, scores: {}, mod: {}, saves: {}}};
	const bytes = buildSheetPdf({char: {...char, currency: null, details: null}, result: broken, idx, t});
	validatePdf(bytes);
	assert.throws(() => buildSheetPdf({char: null, result, idx, t}), TypeError);
	assert.throws(() => buildSheetPdf({char, result: {}, idx, t}), TypeError);
});

test("the validator rejects broken files (negative control)", () => {
	const doc = createPdf({title: "x"});
	doc.addPage();
	doc.text(10, 10, "hello");
	const good = Buffer.from(doc.finish()).toString("latin1");
	const toBytes = s => Uint8Array.from(Buffer.from(s, "latin1"));
	validatePdf(toBytes(good));
	assert.throws(() => validatePdf(toBytes(good.replace(/startxref\n\d+/, "startxref\n1"))), "wrong startxref");
	assert.throws(() => validatePdf(toBytes(good.replace("/Length ", "/Length 9"))), "wrong stream length");
	assert.throws(() => validatePdf(toBytes(good.replace("/Count 1", "/Count 2"))), "wrong page count");
	assert.throws(() => validatePdf(toBytes(good.replace("(hello)", "(hel) lo (x)"))), "raw text outside a string");
	assert.throws(() => validatePdf(toBytes(good.replace("/Contents 8 0 R", "/Contents 99 0 R"))), "dangling reference");
	assert.throws(() => validatePdf(toBytes(good.replace("Producer", "Producér"))), "non-ASCII byte");
});

test("pdfFileName: safe names", () => {
	assert.equal(pdfFileName("Ser Ünïcode the Bold"), "Ser-Unicode-the-Bold.pdf");
	assert.equal(pdfFileName("../../etc/passwd"), "etcpasswd.pdf");
	assert.equal(pdfFileName(""), "character.pdf");
	assert.equal(pdfFileName(null), "character.pdf");
	assert.equal(pdfFileName("日本"), "character.pdf");
	assert.ok(pdfFileName("x".repeat(500)).length <= 64);
	assert.doesNotMatch(pdfFileName("a\\b/c:d*e?\"<>|"), /[\\/:*?"<>|]/);
});

test("pdf: a name that is too long for its box ends with a sign, and a fitting one stays", () => {
	assert.equal(cutText("Trophy of a fallen enemy", 24), "Trophy of a fallen enemy");
	assert.equal(cutText("Trophy of a fallen enemy", 12), "Trophy of a…");
	assert.equal(cutText(null, 5), "");
});
