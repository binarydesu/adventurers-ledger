// The additional abilities of a variant of the rules: Honor and Sanity.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex, seededRand} from "../helpers/helpers.mjs";
import {makeFieldsPdf} from "../fixtures/make-form-pdf.mjs";
import {newCharacter, validateCharacter, validateState, validateSummary} from "../../shared/character.js";
import {applyFields, diffFields, isStateField} from "../../shared/character-fields.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {fill} from "../../shared/engine/decisions.js";
import {abilitiesOf, moreAbilities} from "../../shared/engine/more-abilities.js";
import {placeScores} from "../../shared/engine/randomize.js";
import {randomCharacter} from "../../shared/engine/random-character.js";
import {restState} from "../../shared/engine/rest.js";
import {exportFoundryActor} from "../../shared/foundry/export.js";
import {FOUNDRY_FLAG} from "../../shared/foundry/format.js";
import {importFoundryActor} from "../../shared/foundry/import.js";
import {readPdfForm} from "../../shared/pdf/pdf-form.js";
import {FIELDS, templateFields} from "../../shared/pdf/sheet-fields.js";
import {officialSheetValues} from "../../shared/pdf/sheet-template.js";
import {t} from "../../client/src/i18n/index.js";

let idx;
before(async () => {
	({idx} = await fixtureIndex());
});

const policy = (...kinds) => ({sourcePolicy: {mode: "all", list: [], ...(kinds.length ? {variants: Object.fromEntries(kinds.map(k => [k, "on"]))} : {})}});
const BASE = {str: 15, dex: 13, con: 14, int: 8, wis: 12, cha: 10};
const hero = (abilities = {}, over = {}) => ({...newCharacter({name: "H", ruleset: "2014"}), species: {key: "testling|tst"}, levels: Array(4).fill({class: "barbarian|ts1", hp: 10}), abilities: {method: "standard", base: BASE, ...abilities}, ...over});
const openScores = (char, ...kinds) => evaluate(char, idx, policy(...kinds)).choices.find(c => c.id === "abilities")?.labelKey ?? null;
const sheetOf = (char, ...kinds) => evaluate(char, idx, policy(...kinds)).sheet;

test("without the variant, nothing knows the additional abilities", () => {
	const plain = evaluate(hero(), idx);
	const stored = hero({more: {hon: 15, san: 9}, moreRolled: {hon: 12}}, {state: {...newCharacter().state, scoreChange: {hon: 2}}});
	assert.deepEqual(evaluate(stored, idx, policy()).sheet, plain.sheet);
	assert.deepEqual(Object.keys(plain.sheet.scores), Object.keys(BASE));
	assert.deepEqual(Object.keys(plain.sheet.saves), Object.keys(BASE));
	assert.equal("from" in plain.choices.find(c => c.type === "asi"), false);
	assert.deepEqual(Object.keys(validateCharacter(hero()).abilities), ["method", "base"]);
	assert.equal("scoreChange" in validateCharacter(hero()).state, false);
	assert.deepEqual([moreAbilities(null), moreAbilities({honor: "on"}), moreAbilities({sanity: "on", honor: "on"})], [[], ["hon"], ["hon", "san"]]);
});

test("a finished character gets one open decision, and the score counts as 11 until the answer", () => {
	for (const abilities of [{}, {method: "pointbuy"}, {method: "manual"}, {method: "roll", rolled: [15, 14, 13, 12, 10, 8]}]) {
		const char = hero(abilities);
		assert.equal(openScores(char), null);
		assert.equal(openScores(char, "honor"), "choice.moreAbilities");
		const sheet = sheetOf(char, "honor");
		assert.deepEqual([abilitiesOf(sheet).at(-1), sheet.scores.hon, sheet.mod.hon, sheet.saves.hon, "san" in sheet.scores], ["hon", 11, 0, {prof: false, total: 0, parts: []}, false]);
		// "Fill the rest" leaves the six scores and the method alone.
		const filled = fill(char, idx, {rand: seededRand(5), ...policy("honor", "sanity")}).char.abilities;
		assert.deepEqual([filled.base, filled.method], [char.abilities.base, char.abilities.method]);
		assert.deepEqual(filled.more, filled.method === "roll" ? filled.moreRolled : {hon: 11, san: 11});
		assert.equal(openScores(hero(filled), "honor", "sanity"), null);
		assert.equal(openScores(hero(filled)), null, "the DM switches both off again");
	}
});

test("standard array: one 11 more for each ability, and it can go anywhere", () => {
	assert.equal(openScores(hero({more: {hon: 11}}), "honor"), null);
	const swapped = hero({base: {...BASE, str: 11}, more: {hon: 15}});
	assert.equal(openScores(swapped, "honor"), null);
	assert.equal(openScores(swapped, "honor", "sanity"), "choice.moreAbilities");
	assert.equal(openScores(swapped), "choice.abilities", "without the variant, the six scores are not the standard array");
	assert.equal(openScores(hero({more: {hon: 12}}), "honor"), "choice.abilities");
});

test("point buy: three points more for each ability", () => {
	const warns = (abilities, ...kinds) => evaluate(hero({method: "pointbuy", ...abilities}), idx, policy(...kinds)).warnings.find(w => w.key === "warn.pointBuy")?.params;
	assert.equal(warns({more: {hon: 11}}, "honor"), undefined);
	assert.deepEqual(warns({more: {hon: 12}}, "honor"), {cost: 31, budget: 30});
	assert.equal(warns({more: {hon: 13, san: 9}}, "honor", "sanity"), undefined);
	assert.equal(warns({base: {...BASE, int: 9, cha: 11}, more: {hon: 8}}, "honor"), undefined);
	assert.deepEqual(warns({base: {...BASE, int: 9, cha: 11}, more: {hon: 8}}), {cost: 29, budget: 27});
});

test("rolling: one roll more for each ability", () => {
	const rolled = {method: "roll", rolled: [15, 14, 13, 12, 10, 8]};
	assert.equal(openScores(hero({...rolled, more: {hon: 16}, moreRolled: {hon: 16}}), "honor"), null);
	assert.equal(openScores(hero({...rolled, base: {...BASE, str: 16}, more: {hon: 15}, moreRolled: {hon: 16}}), "honor"), null);
	assert.equal(openScores(hero({...rolled, more: {hon: 16}}), "honor"), "choice.abilities");
	assert.deepEqual(placeScores({...rolled, moreRolled: {hon: 9}}, Object.keys(BASE), ["hon", "san"]).more, {hon: 9});
	const again = fill(hero(), idx, {ids: ["abilities"], rand: seededRand(2), ...policy("sanity")}).char.abilities;
	assert.deepEqual([again.method, again.rolled.length, again.more], ["roll", 6, again.moreRolled]);
});

test("random characters of such a party have the scores", () => {
	for (const method of ["standard", "roll"]) {
		const char = validateCharacter(randomCharacter(idx, {ruleset: "2014", level: 4, method, rand: seededRand(7), ...policy("honor", "sanity")}));
		assert.deepEqual(Object.keys(char.abilities.more), ["hon", "san"]);
		assert.equal(evaluate(char, idx, policy("honor", "sanity")).choices.some(c => c.missing), false);
	}
});

test("levels raise Sanity, but not Honor", () => {
	const asi = (bonuses, ...kinds) => evaluate(hero({more: {hon: 11, san: 11}}, {choices: {"L4:asi": {mode: "asi", bonuses}}}), idx, policy(...kinds));
	const choice = (...args) => asi(...args).choices.find(c => c.id === "L4:asi");
	assert.deepEqual(choice({san: 2}, "honor", "sanity").from.slice(6), ["san"]);
	assert.equal(asi({san: 2}, "honor", "sanity").sheet.scores.san, 13);
	assert.equal(choice({hon: 2}, "honor", "sanity").missing, true);
	assert.equal(asi({hon: 2}, "honor", "sanity").sheet.scores.hon, 11);
	assert.equal(choice({san: 1, str: 1}).missing, true, "without the variant, the point for Sanity is free again");
	// The feat of the 2024 rules lets the player choose among all six.
	const feat = kinds => evaluate(hero({more: {hon: 11, san: 11}}, {ruleset: "2024", levels: Array(4).fill({class: "fighter|tst", hp: 10}), choices: {"L4:asi": "ability score improvement|tst", "feat:L4:asi:ability:alt": 0, "feat:L4:asi:ability": {san: 2}}}), idx, policy(...kinds));
	assert.equal(feat(["honor", "sanity"]).sheet.scores.san, 13);
	assert.deepEqual(feat(["honor"]).choices.find(c => c.id === "feat:L4:asi:ability").spec.from, Object.keys(BASE));
});

test("what the DM gives and takes during play is play state, and it keeps to the limits", () => {
	const played = (scoreChange, more = {hon: 11, san: 11}, over = {}) => sheetOf(hero({more}, {state: validateState({...newCharacter().state, scoreChange}), ...over}), "honor", "sanity").scores;
	assert.deepEqual([played({hon: 1, san: -2}).hon, played({hon: 1, san: -2}).san], [12, 9]);
	assert.equal(played({hon: 12}).hon, 20);
	assert.equal(played({hon: -20, san: -20}).san, 1);
	assert.equal(played({san: -1}, {hon: 11, san: 18}, {choices: {"L4:asi": {mode: "asi", bonuses: {san: 2}}}}).san, 19);
	const before = hero();
	const after = {...before, state: {...before.state, scoreChange: {san: -1}}};
	const changes = diffFields(before, after);
	assert.deepEqual(changes, [{field: "state.scoreChange/san", old: null, value: -1}]);
	assert.ok(isStateField(changes[0].field));
	assert.deepEqual(validateCharacter(applyFields(before, changes)).state.scoreChange, {san: -1});
	assert.equal("scoreChange" in validateState({scoreChange: {}}), false);
	assert.deepEqual(restState(after, sheetOf(after, "sanity"), "long").scoreChange, {san: -1});
	for (const bad of [{san: 99}, {san: "1"}, [1], 5]) assert.throws(() => validateState({scoreChange: bad}));
});

test("bonuses to all saving throws, custom modifiers and exhaustion count for the additional abilities", () => {
	const char = validateCharacter(hero({more: {hon: 14, san: 11}}, {
		ruleset: "2024", inventory: [{id: "cloak", ref: "cloak of testing|tst", qty: 1, equipped: true, attuned: true}],
		customModifiers: [{id: "a", target: "save", value: 2}, {id: "b", target: "save.hon", value: 3}, {id: "c", target: "ability.san", value: 4}, {id: "d", target: "ability.hon", value: 9}],
		state: {...newCharacter().state, exhaustion: 1},
	}));
	const sheet = sheetOf(char, "honor", "sanity");
	assert.deepEqual([sheet.scores.hon, sheet.scores.san], [20, 15]);
	assert.deepEqual([sheet.saves.hon.total, sheet.saves.san.total], [5 + 1 + 2 + 3 - 2, 2 + 1 + 2 - 2]);
});

test("the document takes only whole scores of known abilities", () => {
	const clean = validateCharacter(hero({more: {hon: 12, luck: 9, san: null}, moreRolled: {}})).abilities;
	assert.deepEqual([clean.more, "moreRolled" in clean], [{hon: 12}, false]);
	for (const more of [{hon: 31}, {hon: 0}, {san: "11"}, [11], "x"]) assert.throws(() => validateCharacter(hero({more})));
	assert.deepEqual(validateSummary({more: {hon: 12, luck: 5}}).more, {hon: 12});
	assert.equal("more" in validateSummary({}), false);
	assert.throws(() => validateSummary({more: {hon: "x"}}));
});

test("Foundry has the two abilities under the same names", () => {
	const char = validateCharacter(hero({more: {hon: 13, san: 9}}, {state: {...newCharacter().state, scoreChange: {hon: 1}}}));
	const actor = kinds => JSON.parse(JSON.stringify(exportFoundryActor(char, evaluate(char, idx, policy(...kinds)), idx)));
	const file = actor(["honor", "sanity"]);
	assert.deepEqual([file.system.abilities.hon, file.system.abilities.san], [{value: 14, proficient: 0}, {value: 9, proficient: 0}]);
	assert.deepEqual(Object.keys(actor([]).system.abilities), Object.keys(BASE));
	const back = importFoundryActor(file, idx).char;
	assert.deepEqual([back.abilities.more, back.state.scoreChange], [{hon: 13, san: 9}, {hon: 1}]);
	delete file.flags[FOUNDRY_FLAG];
	assert.deepEqual(importFoundryActor(file, idx).char.abilities.more, {hon: 14, san: 9});
	delete file.system.abilities.hon;
	delete file.system.abilities.san;
	assert.equal("more" in importFoundryActor(file, idx).char.abilities, false);
});

test("the official sheet names them above the species traits", async () => {
	const char = hero({more: {hon: 14}});
	const form = await readPdfForm(makeFieldsPdf(templateFields()));
	const traits = kinds => officialSheetValues({char, result: evaluate(char, idx, policy(...kinds)), idx, t, form}).values[FIELDS.speciesTraits].text;
	assert.match(traits(["honor"]), /^Honor: 14 \(\+2\), Save \+2\n/);
	assert.doesNotMatch(traits([]), /Honor/);
});
