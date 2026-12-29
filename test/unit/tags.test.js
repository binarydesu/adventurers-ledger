// The tags of 5etools texts: which entry a tag names, and the address of its page on a 5etools website.
import {test} from "node:test";
import assert from "node:assert/strict";
import {FIVETOOLS_PAGES, siteLink, tagEntry} from "../../shared/tags.js";
import {tagDisplayText} from "../../shared/util.js";

const link = (tag, body) => siteLink("https://5e.example", FIVETOOLS_PAGES[tag], tagEntry(tag, body));

test("a tag without a source means the book that 5etools takes", () => {
	const source = (tag, body = "Name") => tagEntry(tag, body).source;
	assert.deepEqual(["item", "variantrule", "disease"].map(tag => source(tag)), ["DMG", "DMG", "DMG"]);
	assert.deepEqual(["spell", "feat", "condition", "action", "deity"].map(tag => source(tag)), ["PHB", "PHB", "PHB", "PHB", "PHB"]);
	assert.equal(source("creature"), "MM");
	assert.equal(source("item", "Name||shown text"), "DMG");
	assert.equal(source("item", "Name|XPHB"), "XPHB");
	assert.equal(source("constructor"), "PHB");
});

test("the address of a page has the name and the source, and for a deity the pantheon between them", () => {
	assert.equal(link("item", "Test Wand"), "https://5e.example/items.html#test%20wand_dmg");
	assert.equal(link("spell", "Test, Greater|TST|shown"), "https://5e.example/spells.html#test%2c%20greater_tst");
	assert.equal(link("deity", "Testara|Test Realm|TST|the goddess"), "https://5e.example/deities.html#testara_test%20realm_tst");
	assert.equal(link("deity", "Testara"), "https://5e.example/deities.html#testara_forgotten%20realms_phb");
	assert.equal(link("deity", "Testara||TST"), "https://5e.example/deities.html#testara_forgotten%20realms_tst");
});

test("skills, senses and mastery properties have no page", () => {
	assert.deepEqual(["skill", "sense", "itemMastery"].map(tag => FIVETOOLS_PAGES[tag]), [undefined, undefined, undefined]);
});

test("the shown text of a tag is behind all parts of its name", () => {
	assert.equal(tagDisplayText("deity", "Testara|Test Realm|TST|the goddess"), "the goddess");
	assert.equal(tagDisplayText("deity", "Testara|Test Realm|TST"), "Testara");
	assert.equal(tagDisplayText("card", "Sun|Test Deck|TST"), "Sun");
	assert.equal(tagDisplayText("subclass", "Champion|Fighter|TST|TST"), "Champion");
	assert.equal(tagDisplayText("subclass", "Champion|Fighter|TST|TST|champions"), "champions");
});
