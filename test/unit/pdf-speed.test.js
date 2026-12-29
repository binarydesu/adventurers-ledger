// The box "Speed" of the PDF: the large number is the walking speed, and the other speeds stand below with their names.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter} from "../../shared/character.js";
import {buildSheetPdf} from "../../shared/pdf/sheet-pdf.js";
import {t} from "../../client/src/i18n/index.js";

let idx;
before(async () => {
	({idx} = await fixtureIndex());
});

/** The two texts below the heading of the box, for a sheet with these speeds. */
function box (speed, fields = {}) {
	const char = {...newCharacter({name: "Try", ruleset: "2024"}), levels: [{class: "fighter|tst", hp: null}], ...fields};
	const result = evaluate(char, idx);
	if (speed) result.sheet.speed = speed;
	const pdf = Buffer.from(buildSheetPdf({char, result, idx, t})).toString("latin1");
	const texts = [...pdf.matchAll(/\(([^()]*)\) Tj/g)].map(m => m[1]);
	const at = texts.indexOf("SPEED");
	assert.ok(at > 0, "the box is there");
	return texts.slice(at + 1, at + 3);
}

test("a walking speed of 0 is the large number, and the flying speed stands below with its name", () => {
	assert.deepEqual(box({walk: 0, fly: 40}), ["0", "fly 40"]);
});

test("the walking speed is the large number wherever it stands in the list", () => {
	assert.deepEqual(box({fly: 40, walk: 30, swim: 20}), ["30", "fly 40, swim 20"]);
});

test("a character that cannot move shows 0", () => {
	assert.deepEqual(box({walk: 0, fly: 0}), ["0", "ft."]);
	assert.deepEqual(box(null, {customModifiers: [{target: "speed", value: -30, label: "Held"}]}), ["0", "ft."]);
});

test("a character with only a walking speed looks the same as before", () => {
	assert.deepEqual(box(null), ["30", "ft."]);
	assert.deepEqual(box({walk: 30, fly: 0}), ["30", "ft."]);
	assert.deepEqual(box({walk: 25, climb: 25}), ["25", "climb 25"]);
});

test("a sheet without a usable walking speed shows a dash", () => {
	for (const bad of [{}, {walk: "x"}, {walk: null, fly: "y"}]) assert.deepEqual(box(bad), ["-", "ft."], JSON.stringify(bad));
	assert.deepEqual(box({fly: 40}), ["-", "fly 40"]);
});
