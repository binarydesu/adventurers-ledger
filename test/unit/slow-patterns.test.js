// A sentence from homebrew must never freeze a sheet. A pattern in which two repeated parts fit the same words can need
// hours for one sentence, and no list of good sentences finds that.
import {test} from "node:test";
import assert from "node:assert/strict";
import {sampleOf} from "../helpers/pattern-sample.mjs";
import {findSlowPattern} from "../helpers/slow-patterns.mjs";
import {allowsSlots} from "../../shared/engine/spell-list.js";
import {rollTargets} from "../../shared/engine/text-rolls.js";
import {stripTags} from "../../shared/util.js";

/** The slowest good pattern needs half a second for 20,000 characters, and the others a few milliseconds. */
const limit = 2500;
const pattern = (expr, length) => ({key: String(expr), source: expr.source, flags: expr.flags, length});

test("no pattern of the readers of texts hangs", async () => {
	// The first message comes when all patterns are known.
	const {count, slow} = await findSlowPattern({limit});
	assert.equal(slow, null);
	assert.ok(count > 350, `the check found only ${count} patterns`);
});

test("the check finds a pattern that hangs, and names it", async () => {
	const harmless = pattern(/\ba reach of (\d+) feet\b/, 400);
	const exponential = pattern(/\bthe (?:[a-z]+,? (?:and )?)*long(?:,? (?:and )?[a-z]+)* tails?\b/, 400);
	const cubic = pattern(/\bmiss\b[^.]*\bdamage\b[^.]*\bequal to\b[^.]*\bmodifier\b/, 20_000);
	assert.deepEqual(await findSlowPattern({patterns: [harmless], limit}), {count: 1, slow: null});
	for (const slow of [exponential, cubic]) assert.equal((await findSlowPattern({patterns: [harmless, slow], limit: 1000})).slow, slow.key);
});

test("a tag without an end takes no time, and a complete one keeps its text", () => {
	const open = `{@dice${" ".repeat(20_000)}`;
	const start = performance.now();
	assert.equal(stripTags(open), open);
	assert.ok(performance.now() - start < 500);
	assert.equal(stripTags("Roll {@dice  1d6 } and {@b {@i two} words}{@b }."), "Roll 1d6  and two words.");
});

test("a very long paragraph takes no time in the check for spell slots, and a normal one counts", () => {
	assert.equal(allowsSlots(["You can cast it once. You can also cast it using any spell slots you have of the appropriate level."]), true);
	assert.equal(allowsSlots(["If you have spell slots of level 1 or higher, you can cast the spell with them."]), true);
	const long = "if you have spell slots you can cast ".repeat(800);
	const start = performance.now();
	assert.equal(allowsSlots([long]), false);
	assert.ok(performance.now() - start < 500);
});

test("a very long list of rolls takes no time, and a normal one counts", () => {
	assert.deepEqual(rollTargets("Strength checks and Strength saving throws"), ["check.str", "save.str"]);
	const start = performance.now();
	for (let i = 0; i < 20; i++) assert.equal(rollTargets(`checks ${"and ".repeat(3000)}`), null);
	assert.ok(performance.now() - start < 500);
});

test("the sample of a pattern fits it", () => {
	assert.equal(sampleOf("^you (?:have|gain) (?<count>\\d{2}) feet\\.$"), "you have 11 feet.");
	assert.equal(sampleOf("^you (?:have|gain) (?<count>\\d{2}) feet\\.$", 1), "you gain 11 feet.");
	assert.equal(sampleOf("(?<=\\bto )attack(?! rolls?)(?= with)[^.]*\\bit\\b"), "to attack with it");
	assert.equal(sampleOf("(\\w+) and \\1"), "a and a");
});
