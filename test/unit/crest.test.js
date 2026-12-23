import {test} from "node:test";
import assert from "node:assert/strict";
import {CREST_PARTS, PART_NAMES, classFigures, cleanCrest, crestFor, hueOf, shuffleCrest} from "../../shared/crest.js";
import {ACCENT_ART, BASE_ART, FIELD_ART, FIGURE_ART, SHIELD_ART, SIDE_ART, TOP_ART} from "../../client/src/lib/crest-art.js";
import {newCharacter, validateCharacter} from "../../shared/character.js";
import en from "../../client/src/i18n/en.js";

const COLORS = new Set(["figureColor", "color1", "color2", "trim"]);
const text = c => PART_NAMES.map(p => c[p]).join(" ");

test("crest: the same character always gets the same crest", () => {
	const hero = {id: "abc12345", name: "Ser Test", classes: "Fighter 5", species: "Human"};
	assert.deepEqual(crestFor(hero), crestFor({...hero}));
	assert.deepEqual({...crestFor({...hero, name: "Rename"}), letter: "S"}, crestFor(hero), "a new name changes only the letter");
});

test("crest: characters with the same name and class look different", () => {
	const made = Array.from({length: 2000}, (_, i) => text(crestFor({id: `hero-${i}`, name: "Ada", classes: "Wizard 1", species: "Elf"})));
	assert.equal(new Set(made).size, 2000);
	// Two crests side by side differ in most of their parts, not only in one.
	const parts = i => made[i].split(" ");
	let equal = 0;
	for (let i = 1; i < 500; i++) equal += parts(i).filter((v, k) => v === parts(i - 1)[k]).length;
	assert.ok(equal / 499 < 4, `${equal / 499} of ${PART_NAMES.length} parts are equal on average`);
});

test("crest: every value of every part is used, and has a drawing and a name", () => {
	const seen = Object.fromEntries(PART_NAMES.map(p => [p, new Set()]));
	for (let i = 0; i < 6000; i++) {
		const c = crestFor({id: `x${i}`, name: "Z"});
		for (const p of PART_NAMES) seen[p].add(c[p]);
	}
	for (const p of PART_NAMES) assert.deepEqual([...seen[p]].sort(), CREST_PARTS[p].filter(v => p !== "color1" || !["gold", "silver"].includes(v)).filter(v => p !== "figureColor" || ["gold", "silver", "black"].includes(v)).sort(), p);
	const art = {figure: FIGURE_ART, shield: SHIELD_ART, field: FIELD_ART, accent: ACCENT_ART, top: TOP_ART, side: SIDE_ART, base: BASE_ART};
	for (const [p, drawings] of Object.entries(art)) for (const v of CREST_PARTS[p]) assert.ok(v === "none" || v === "letter" || v in drawings, `${p} ${v} has no drawing`);
	for (const p of PART_NAMES) for (const v of CREST_PARTS[p]) assert.ok((COLORS.has(p) ? `crest.color.${v}` : `crest.${p}.${v}`) in en, `${p} ${v} has no name`);
	assert.doesNotMatch(JSON.stringify(art), /NaN|undefined/);
});

test("crest: the class picks the figure, and an unknown class can get each of them", () => {
	for (const cls of ["Fighter 5", "fighter 3 / Wizard 2", "Rogue 4 (Thief)"]) {
		const allowed = classFigures(cls);
		assert.equal(allowed.length, 5);
		for (let i = 0; i < 50; i++) assert.ok(allowed.includes(crestFor({id: `c${i}`, classes: cls}).figure));
	}
	for (const cls of ["Mystic Whatsit 2", "constructor", "", undefined, 5]) assert.equal(classFigures(cls), CREST_PARTS.figure);
});

test("crest: hostile input gives a crest with known values", () => {
	for (const input of [undefined, {}, {name: null, classes: null, species: {}}, {name: "\u0000\u202e<script>", classes: "x".repeat(500), crest: "x"}, {id: 5, crest: {figure: "<b>", constructor: 1, field: ["plain"]}}]) {
		const c = crestFor(input);
		for (const p of PART_NAMES) assert.ok(CREST_PARTS[p].includes(c[p]), `${p}: ${c[p]}`);
		assert.ok(c.letter.length >= 1 && c.letter.length <= 2);
	}
});

test("crest: the letter is the first letter of the name, upper case", () => {
	const letter = name => crestFor({name}).letter;
	assert.deepEqual(["ada", "  zed", "", "\u{1F600}", "\u0000\u202e<b>"].map(letter), ["A", "Z", "?", "?", "B"]);
});

test("crest: a chosen part stays, and the character stores only known parts", () => {
	assert.equal(crestFor({id: "a", classes: "Fighter 1", crest: {figure: "owl"}}).figure, "owl");
	assert.equal(cleanCrest({figure: "nope"}), null);
	assert.deepEqual(cleanCrest({figure: "owl", shield: "nope", other: 1}), {figure: "owl"});
	const stored = crest => validateCharacter({...newCharacter({name: "A"}), crest}).crest;
	assert.deepEqual(stored({figure: "owl", top: "crown", x: "y"}), {figure: "owl", top: "crown"});
	assert.equal(stored(undefined), null);
	assert.equal(stored("owl"), null);
});

test("crest: a new roll keeps the locked parts", () => {
	const now = crestFor({id: "a", name: "A"});
	for (let i = 0; i < 20; i++) {
		const next = shuffleCrest(now, new Set(["figure", "color1"]), {seed: `s${i}`, classes: "Wizard 1"});
		assert.deepEqual([next.figure, next.color1], [now.figure, now.color1]);
		assert.deepEqual(cleanCrest(next), next);
	}
});

test("hueOf: stable, in range, and the same for upper and lower case", () => {
	assert.equal(hueOf("XGE"), hueOf("xge"));
	for (const x of ["", null, undefined, "PHB'24", "\u{1F600}", 5]) assert.ok(Number.isInteger(hueOf(x)) && hueOf(x) >= 0 && hueOf(x) < 360);
	assert.ok(new Set(["PHB", "XGE", "TCE", "VGM", "MTF", "FTD", "BGG", "EGW"].map(hueOf)).size >= 6);
});
