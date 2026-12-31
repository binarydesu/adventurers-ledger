// The parts of the monkey test that need no browser. test/static/monkey.spec.js checks that it finds a fault in the app.
import assert from "node:assert/strict";
import {test} from "node:test";
import {chanceOf} from "../monkey/chance.mjs";
import {badText, firstDifference, problemKey} from "../monkey/checks.mjs";
import {shorten} from "../monkey/shorten.mjs";
import {startOf} from "../monkey/start.mjs";
import {nextStep, sayStep} from "../monkey/steps.mjs";

test("a list of steps becomes as short as the problem allows", async () => {
	const steps = Array.from({length: 40}, (_, i) => i);
	let tries = 0;
	const needs = (...wanted) => async left => {
		tries++;
		return wanted.every(n => left.includes(n));
	};
	assert.deepEqual(await shorten(steps, needs(3, 17, 39)), [3, 17, 39]);
	assert.ok(tries < 120, `${tries} tries`);
	assert.deepEqual(await shorten(steps, needs(0)), [0]);
	assert.deepEqual(await shorten([5], needs(5)), [5]);
	assert.deepEqual(await shorten(steps, needs(3), () => false), steps, "no time left");
});

test("the text of a page shows a mistake of the app, and normal text does not", () => {
	for (const text of ["Armor Class NaN", "+undefined", "[object Object]", "Hit {@damage 1d6}", "Hello {name}", "sheet.tab.main", "null gp", "Infinity"]) assert.ok(badText(["Fine", text]), text);
	assert.equal(badText(["Nanny", "Banana", "Undefinedness", "5 ft.", "Mr. Smith", "v0.11.0", "e.g. this", "1d6+2", "character.json is here"]), null);
	assert.match(badText(["Armor Class NaN"]), /Armor Class NaN/);
});

test("the same problem with other numbers and ids is one problem", () => {
	const key = message => problemKey({rule: "a wrong text", message});
	assert.equal(key("Level 3 of 47587b618dcb1428783f34cdf3700c05"), key("Level 12 of a2749741a793b88495620194280036ec"));
	assert.notEqual(key("Level 3"), key("Speed 3"));
});

test("the first difference between two characters has its path", () => {
	assert.equal(firstDifference({a: [1, {b: 2}]}, {a: [1, {b: 2}]}), null);
	assert.equal(firstDifference({a: [1, {b: 2}]}, {a: [1, {b: 3}]}), "a.1.b: 2 -> 3");
	assert.equal(firstDifference({a: 1}, {a: 1, c: null}), "c: undefined -> null");
	assert.equal(firstDifference(null, {a: 1}), ": null -> {\"a\":1}");
});

test("the same seed gives the same start and the same steps, and both versions of the rules come", () => {
	const list = Array.from({length: 9}, (_, i) => ({name: `button ${i}`, nth: 0, kind: "click", options: 0}));
	const walk = seed => {
		const context = {chance: chanceOf(seed), used: new Map(), avoid: [/button 3/]};
		return Array.from({length: 200}, () => nextStep({dialogs: 0, list}, context));
	};
	assert.deepEqual(walk(7), walk(7));
	assert.notDeepEqual(walk(7), walk(8));
	assert.equal(walk(7).some(step => step.name === "button 3"), false);
	assert.deepEqual(startOf(7, {direct: true}), startOf(7, {direct: true}));
	const starts = Array.from({length: 200}, (_, seed) => startOf(seed, {direct: true}));
	for (const {rules, character} of starts) assert.equal(character % 2 ? "2014" : "2024", rules, "the first character fits the party");
	assert.deepEqual(new Set(starts.map(s => s.rules)), new Set(["2014", "2024"]));
	assert.deepEqual(new Set(starts.map(s => s.device)), new Set(["phone", "tablet", "computer"]));
	assert.ok(starts.some(s => s.page === "table"));
	assert.equal(Array.from({length: 200}, (_, seed) => startOf(seed, {})).some(s => s.page === "table"), false);
});

test("an open dialog gets closed, and a page without buttons is left", () => {
	const context = {chance: chanceOf(1), used: new Map(), avoid: []};
	const kinds = found => new Set(Array.from({length: 200}, () => nextStep(found, context).do));
	assert.ok(kinds({dialogs: 1, list: []}).has("close"));
	assert.ok(kinds({dialogs: 0, list: []}).has("go"));
});

test("a step has words for a person", () => {
	assert.equal(sayStep({do: "click", name: "button Long rest", nth: 1, who: 1}), "The player: click on button \"Long rest\" (number 2)");
	assert.equal(sayStep({do: "fill", name: "input Current", text: "-5", then: "Enter"}), "type \"-5\" into \"Current\", then Enter");
	assert.equal(sayStep({do: "reload", at: "once"}), "reload at once");
});
