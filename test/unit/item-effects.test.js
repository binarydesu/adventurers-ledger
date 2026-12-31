// What the active items change on the sheet: ability scores, speeds and the initiative.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter} from "../../shared/character.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {buildSheetPdf} from "../../shared/pdf/sheet-pdf.js";
import {exportFoundryActor} from "../../shared/foundry/export.js";
import {t} from "../../client/src/i18n/index.js";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";

let idx, dir;
before(async () => {
	({idx, dir} = await fixtureIndex());
});

/** The sheet of a level 1 fighter who wears these items. `char` has more fields of the character, and `entry` of each item. */
function sheetWith (items, {char = {}, entry = {}, index = idx} = {}) {
	const own = items.map((item, i) => ({name: `Item ${i}`, source: "HB", rarity: "rare", entries: ["Test."], ...item}));
	const map = new Map(index.items);
	for (const item of own) map.set(`${item.name}|${item.source}`.toLowerCase(), item);
	return evaluate({
		...newCharacter({ruleset: "2024", name: "Items"}), species: {key: "testling|tst"}, levels: [{class: "fighter|tst", hp: null}],
		inventory: own.map((item, i) => ({id: `i${i}`, ref: `${item.name}|${item.source}`.toLowerCase(), qty: 1, equipped: true, attuned: true, ...entry})),
		...char,
	}, {...index, items: map}).sheet;
}

/* Ability scores */

const strong = str => ({abilities: {base: {str, dex: 10, con: 10, int: 10, wis: 10, cha: 10}}});
const strOf = (str, items, char = {}) => sheetWith(items, {char: {...strong(str), ...char}}).scores.str;
const FIXED = {ability: {static: {str: 21}}};
const bonusItem = (n, ...entries) => ({ability: {str: n}, entries: entries.length ? entries : ["Test."]});
const TO_20 = "Your Strength score increases by 2, to a maximum of 20, while you wear this ring.";

test("a fixed score and a bonus give the same score in every order", () => {
	assert.equal(strOf(18, [FIXED, bonusItem(2)]), 21);
	assert.equal(strOf(18, [bonusItem(2), FIXED]), 21);
	assert.equal(strOf(18, [FIXED, {ability: {static: {str: 19}}}]), 21, "the highest fixed score");
	assert.equal(strOf(20, [FIXED, bonusItem(2)]), 22, "a fixed score never lowers a higher one");
});

test("a bonus that can go over 20 counts on top of a fixed score, in both rules", () => {
	const hammer = bonusItem(4, "While you hold this hammer, your Strength score increases by 4 and can exceed 20, but not 30. It glows.");
	for (const ruleset of ["2014", "2024"]) {
		assert.equal(strOf(16, [FIXED, hammer], {ruleset}), 25);
		assert.equal(strOf(16, [hammer, FIXED], {ruleset}), 25);
		assert.equal(strOf(16, [hammer, {ability: {static: {str: 29}}}], {ruleset}), 30);
		assert.equal(strOf(16, [hammer], {ruleset}), 20);
	}
});

test("a bonus stops at the maximum that the text of the item names, and never lowers a score", () => {
	assert.equal(strOf(17, [bonusItem(2, TO_20)]), 19);
	assert.equal(strOf(19, [bonusItem(2, TO_20)]), 20);
	assert.equal(strOf(20, [bonusItem(2, TO_20)]), 20);
	const effect = {effects: [{id: "e", name: "Might", changes: [{target: "ability.str", value: 4}]}], state: {activeEffects: ["e"]}};
	assert.equal(strOf(20, [bonusItem(2, TO_20)], effect), 24, "a score that is higher already");
	assert.equal(strOf(19, [bonusItem(4, "While wearing this belt, your {@b Strength} increases by 4, to a maximum of 22.")]), 22);
	assert.equal(strOf(20, [bonusItem(2, "You gain these benefits:", {type: "list", items: ["You feel fine.", {type: "item", name: "Might", entry: TO_20}]})]), 20, "in a list");
});

test("bonuses with different maximums give the same score in every order", () => {
	for (const [items, want] of [[[bonusItem(2, TO_20), bonusItem(2)], 22], [[bonusItem(2, TO_20), bonusItem(2, TO_20.replace("20", "24"))], 22], [[bonusItem(2, TO_20), bonusItem(-2)], 19]]) {
		assert.equal(strOf(19, items), want);
		assert.equal(strOf(19, [...items].reverse()), want);
	}
});

test("a bonus without a known maximum counts in full", () => {
	for (const text of [
		"Test.", "Your Strength score increases by 2.", "Your Dexterity score increases by 2, to a maximum of 20.", "Your Strength score increases by 1, to a maximum of 20.",
		"Your Strength score increases by 2, as does your maximum for that score.", "Each ally's Strength score increases by 2, to a maximum of 20.",
	]) assert.equal(strOf(20, [bonusItem(2, text)]), 22, text);
});

test("the data build keeps the text with the maximum, also for a magic variant", async () => {
	const brew = {
		_meta: {sources: [{json: "HB"}], edition: "one"},
		item: [{name: "Might Ring", source: "HB", rarity: "rare", reqAttune: true, ability: {str: 2}, entries: [TO_20]}],
		magicvariant: [{name: "Mighty Weapon", source: "HB", type: "GV|HB", requires: [{weapon: true}], inherits: {namePrefix: "Mighty ", source: "HB", rarity: "rare", ability: {str: 2}, entries: [TO_20]}}],
	};
	const built = createIndex(JSON.parse((await buildCompendium(new DataLoader({dir}), [{id: "b1", name: "Brew", data: brew}], () => {})).json));
	const score = entry => evaluate({...newCharacter({ruleset: "2024"}), ...strong(19), levels: [{class: "fighter|tst"}], inventory: [{id: "a", qty: 1, equipped: true, attuned: true, ...entry}]}, built).sheet.scores.str;
	assert.equal(score({ref: "might ring|hb"}), 20);
	assert.equal(score({variant: "mighty weapon|hb", base: "dagger|tst"}), 20);
	assert.equal(score({ref: "might ring|hb", equipped: false}), 19);
});

test("a wrong type in the scores or in the text of an item never stops the sheet", () => {
	const odd = JSON.parse('{"toString": 1, "valueOf": 1}');
	for (const bad of [null, 7, "x", [], [null], {static: null}, {static: 5}, {static: {str: odd}}, {static: {str: "x"}}, {str: "2"}, {str: odd}]) assert.equal(strOf(12, [{ability: bad}]), 12, JSON.stringify(bad));
	for (const bad of [null, 7, "x", {}, [null, 7, {entries: 5}], odd]) assert.equal(strOf(20, [{ability: {str: 2}, entries: bad}]), 22, JSON.stringify(bad));
});

/* Speed. A testling walks 30 feet and has no other speed. */

const speedOf = (items, options) => sheetWith(items.map(modifySpeed => ({modifySpeed})), options).speed;
/** The index of the fixtures with one more species that has these speeds. */
const withSpecies = speed => ({...idx, races: new Map(idx.races).set("mover|hb", {...idx.races.get("testling|tst"), name: "Mover", source: "HB", speed})});
const mover = (speed, options = {}) => ({...options, index: withSpecies(speed), char: {species: {key: "mover|hb"}, ...options.char}});
const FLY_AS_WALK = {equal: {fly: "walk"}};
const WALK_40 = {static: {walk: 40}};

test("an active item sets a fixed speed, and never lowers a higher one", () => {
	assert.deepEqual(speedOf([WALK_40]), {walk: 40});
	assert.deepEqual(speedOf([{static: {walk: 25}}]), {walk: 30});
	assert.deepEqual(speedOf([{static: {fly: 60, swim: "20"}}]), {walk: 30, fly: 60, swim: 20});
	assert.deepEqual(speedOf([{static: {fly: 40}}], mover({walk: 30, fly: 50})), {walk: 30, fly: 50});
	assert.deepEqual(speedOf([WALK_40], {entry: {equipped: false}}), {walk: 30}, "not equipped");
});

test("an active item gives a speed that equals the final walking speed", () => {
	assert.deepEqual(speedOf([FLY_AS_WALK]), {walk: 30, fly: 30});
	for (const items of [[FLY_AS_WALK, WALK_40, {bonus: {walk: 15}}], [{bonus: {walk: 15}}, WALK_40, FLY_AS_WALK]]) assert.deepEqual(speedOf(items), {walk: 45, fly: 45}, "in every order");
	assert.deepEqual(speedOf([FLY_AS_WALK], mover({walk: 30, fly: 50})), {walk: 30, fly: 50}, "it never lowers a higher speed");
	assert.deepEqual(speedOf([WALK_40], mover({walk: 30, swim: true})), {walk: 40, swim: 40}, "a species that swims as fast as it walks");
	assert.deepEqual(speedOf([FLY_AS_WALK], {entry: {attuned: false}}), {walk: 30, fly: 30}, "no attunement needed");
	assert.deepEqual(sheetWith([{modifySpeed: FLY_AS_WALK, reqAttune: true}], {entry: {attuned: false}}).speed, {walk: 30}, "not attuned");
});

test("a bonus counts for its kind of speed, and only when the character has this speed", () => {
	assert.deepEqual(speedOf([{bonus: {walk: 10}}], mover({walk: 30, fly: 50})), {walk: 40, fly: 50});
	assert.deepEqual(speedOf([{bonus: {fly: 10}}], mover({walk: 30, fly: 50})), {walk: 30, fly: 60});
	assert.deepEqual(speedOf([{bonus: {fly: 10}}]), {walk: 30});
	assert.deepEqual(speedOf([{bonus: {fly: 10}}, {static: {fly: 40}}]), {walk: 30, fly: 50}, "a speed from another item");
	assert.deepEqual(speedOf([{bonus: {"*": 10}}], mover({walk: 30, fly: 50, swim: true})), {walk: 40, fly: 60, swim: 40}, "all kinds, once each");
});

test("own modifiers and effects count after a fixed walking speed", () => {
	assert.deepEqual(speedOf([WALK_40], {char: {customModifiers: [{target: "speed", value: -10}]}}), {walk: 30});
	assert.deepEqual(speedOf([WALK_40], {char: {effects: [{id: "e", name: "Fast", changes: [{target: "speed", value: 10}]}], state: {activeEffects: ["e"]}}}), {walk: 50});
});

test("exhaustion and a condition with speed 0 count after the items", () => {
	const items = [WALK_40, FLY_AS_WALK, {static: {swim: 60}}];
	assert.deepEqual(speedOf(items, {char: {state: {exhaustion: 2}}}), {walk: 30, fly: 30, swim: 50});
	assert.deepEqual(speedOf(items, {char: {ruleset: "2014", state: {exhaustion: 2}}}), {walk: 20, fly: 20, swim: 30});
	assert.deepEqual(speedOf(items, {char: {ruleset: "2014", state: {exhaustion: 5}}}), {walk: 0, fly: 0, swim: 0});
	assert.deepEqual(speedOf(items, {char: {state: {conditions: ["grappled|tst"]}}}), {walk: 0, fly: 0, swim: 0});
});

test("a form that the engine does not know changes nothing and never stops the sheet", () => {
	const odd = JSON.parse('{"toString": 1, "valueOf": 1}');
	const forms = [
		null, 7, "x", [], [null], {multiply: {walk: 2}}, {other: {walk: 60}}, {static: null, equal: 5, bonus: "x"}, {static: {walk: odd, fly: "fast", hover: 30}}, {static: {fly: -20}},
		{equal: {fly: "constructor", swim: null, climb: odd, teleport: "walk"}}, {bonus: {"*": odd, walk: "x", fly: []}}, JSON.parse('{"static": {"walk": 1e999, "__proto__": {"fly": 60}}}'),
	];
	for (const form of forms) assert.deepEqual(speedOf([form]), {walk: 30}, JSON.stringify(form));
});

test("the PDF and the Foundry export show the speeds of an item", () => {
	const item = {name: "Wings", source: "HB", modifySpeed: FLY_AS_WALK, entries: ["Test."]};
	const own = {...idx, items: new Map(idx.items).set("wings|hb", item)};
	const char = {...newCharacter({ruleset: "2024", name: "Items"}), levels: [{class: "fighter|tst"}], inventory: [{id: "a", ref: "wings|hb", qty: 1, equipped: true}]};
	const result = evaluate(char, own);
	assert.match(Buffer.from(buildSheetPdf({char, result, idx: own, t})).toString("latin1"), /\(fly 30\)/);
	assert.deepEqual(exportFoundryActor(char, result, own).system.attributes.movement, {units: "ft", walk: 30, fly: 30});
});

/* Initiative */

const LUCKY = {bonusAbilityCheck: "+1"};
const quick = {abilities: {base: {str: 10, dex: 14, con: 10, int: 10, wis: 10, cha: 10}}};
const initOf = (items, options = {}) => {
	const {initiative, skills} = sheetWith(items, {...options, char: {...quick, ...options.char}});
	return [initiative, skills.acrobatics.total];
};

test("an item bonus to ability checks counts for the initiative, as for a skill", () => {
	assert.deepEqual(initOf([]), [2, 2]);
	assert.deepEqual(initOf([LUCKY]), [3, 3]);
	assert.deepEqual(initOf([LUCKY], {char: {ruleset: "2014"}}), [3, 3]);
	assert.deepEqual(initOf([LUCKY, {bonusAbilityCheck: "+2"}]), [5, 5]);
	assert.deepEqual(initOf([LUCKY], {entry: {equipped: false}}), [2, 2], "not equipped");
	assert.deepEqual(initOf([{...LUCKY, reqAttune: true}], {entry: {attuned: false}}), [2, 2], "not attuned");
});

test("the item bonus counts once beside the other bonuses to the initiative", () => {
	const effect = {effects: [{id: "e", name: "Luck", changes: [{target: "check", value: 3}]}], state: {activeEffects: ["e"]}};
	assert.deepEqual(initOf([LUCKY], {char: effect}), [6, 6]);
	assert.deepEqual(initOf([LUCKY], {char: {customModifiers: [{target: "initiative", value: 4}]}}), [7, 3]);
	assert.deepEqual(initOf([LUCKY], {char: {customModifiers: [{target: "check", value: 4}]}}), [3, 7], "an own modifier for checks does not count for initiative");
});
