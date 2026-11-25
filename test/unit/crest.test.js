import {test} from "node:test";
import assert from "node:assert/strict";
import {crestFor, hueOf, EMBLEMS, FIELDS} from "../../client/src/lib/crest.js";

test("crest: the same character always gets the same crest", () => {
	const a = crestFor({name: "Ser Test", classes: "Fighter 5", species: "Human"});
	const b = crestFor({name: "Ser Test", classes: "Fighter 5", species: "Human"});
	assert.deepEqual(a, b);
});

test("crest: different names give different colors", () => {
	const names = ["Ada", "Bea", "Cid", "Dara", "Eno", "Fay", "Gus", "Hana", "Ivo", "Jun", "Kai", "Lia"];
	const hues = new Set(names.map(name => crestFor({name}).hue));
	assert.ok(hues.size >= 9, `only ${hues.size} different hues for ${names.length} names`);
});

test("crest: values stay in range for any input, including empty and hostile ones", () => {
	for (const input of [{}, {name: ""}, {name: null, classes: null}, {name: "\u0000‮<script>", classes: "x".repeat(500)}, {name: "😀", classes: 5, species: {}}]) {
		const c = crestFor(input);
		assert.ok(Number.isInteger(c.hue) && c.hue >= 0 && c.hue < 360, JSON.stringify(input));
		assert.ok(Number.isInteger(c.hue2) && c.hue2 >= 0 && c.hue2 < 360);
		assert.ok(FIELDS.includes(c.field));
		assert.ok(c.emblem === null || c.emblem in EMBLEMS);
		assert.equal(typeof c.letter, "string");
		assert.ok(c.letter.length >= 1 && c.letter.length <= 2);
	}
});

test("crest: the emblem comes from the first class, and unknown classes get none", () => {
	const emblem = classes => crestFor({name: "X", classes}).emblem;
	assert.equal(emblem("Fighter 5"), "sword");
	assert.equal(emblem("fighter 3 / Wizard 2"), "sword", "the first class counts");
	assert.equal(emblem("Wizard 1"), "star");
	assert.equal(emblem("Rogue 4 (Thief)"), "dagger");
	assert.notEqual(emblem("Cleric 1"), emblem("Wizard 1"));
	assert.equal(emblem("Mystic Whatsit 2"), null, "a homebrew class has no emblem");
	assert.equal(emblem(""), null);
	assert.equal(emblem(undefined), null);
	for (const key of Object.values(EMBLEMS)) assert.match(key, /^M[\d\s.,A-Za-z-]+$/, "an emblem is a plain SVG path");
});

test("hueOf: stable, in range, and the same for upper and lower case", () => {
	assert.equal(hueOf("XGE"), hueOf("xge"));
	assert.equal(hueOf("XGE"), hueOf("XGE"));
	for (const x of ["", null, undefined, "PHB'24", "😀", 5]) assert.ok(Number.isInteger(hueOf(x)) && hueOf(x) >= 0 && hueOf(x) < 360);
	assert.ok(new Set(["PHB", "XGE", "TCE", "VGM", "MTF", "FTD", "BGG", "EGW"].map(hueOf)).size >= 6);
});

test("crest: the letter is the first letter of the name, upper case", () => {
	assert.equal(crestFor({name: "ada"}).letter, "A");
	assert.equal(crestFor({name: "  zed"}).letter, "Z");
	assert.equal(crestFor({name: ""}).letter, "?");
	assert.equal(crestFor({name: "😀"}).letter, "?", "emoji and symbols give a question mark");
	assert.equal(crestFor({name: "\u0000‮<b>"}).letter, "B", "control characters are skipped");
});

test("crest: every emblem and field is used for some character", () => {
	const classes = ["Fighter", "Barbarian", "Paladin", "Ranger", "Rogue", "Monk", "Cleric", "Druid", "Bard", "Wizard", "Sorcerer", "Warlock", "Artificer"];
	const used = new Set(classes.map(c => crestFor({name: "x", classes: c}).emblem));
	assert.equal(used.has(null), false, "every core class has an emblem");
	assert.ok(used.size >= 10, `only ${used.size} different emblems`);
	const fields = new Set(Array.from({length: 60}, (_, i) => crestFor({name: `Hero ${i}`}).field));
	assert.equal(fields.size, FIELDS.length);
});
