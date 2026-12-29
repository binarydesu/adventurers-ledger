// Proficiency Dice: a die takes the place of the proficiency bonus in the rolls, and the numbers of the sheet stay.
import {before, test} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {proficiencyDie, proficiencyRoll, PROFICIENCY_ROLL_RE} from "../../shared/engine/proficiency.js";
import {levelChanges} from "../../shared/engine/level-changes.js";
import {adjustRoll} from "../../shared/engine/roll-mods.js";
import {spellBoxes} from "../../shared/engine/spell-list.js";
import {newCharacter, validateSummary} from "../../shared/character.js";
import {d20Expr, rollDice} from "../../shared/dice.js";
import {fmtMod, profBonus} from "../../shared/util.js";
import {FIELDS} from "../../shared/pdf/sheet-fields.js";
import {officialSheetValues} from "../../shared/pdf/sheet-template.js";
import {buildSheetPdf} from "../../shared/pdf/sheet-pdf.js";
import {t} from "../../client/src/i18n/index.js";

const DICE = {sourcePolicy: {mode: "all", list: [], variants: {proficiency: "dice"}}};
let idx;
before(async () => {
	const {dir} = await fixtureIndex();
	const data = {
		_meta: {sources: [{json: "PdBook"}], edition: "one"},
		class: ["one", "classic"].map(edition => ({
			name: "Bard", source: edition === "one" ? "PdBook" : "PdOld", edition, hd: {number: 1, faces: 8}, proficiency: ["dex", "cha"], startingProficiencies: {weapons: ["simple"]},
			spellcastingAbility: "cha", casterProgression: "full", cantripProgression: Array(20).fill(2), classTableGroups: [{rowsSpellProgression: Array(20).fill([4, 3, 2])}], classFeatures: [`Jack of All Trades|Bard|${edition === "one" ? "PdBook" : "PdOld"}|1`],
		})),
		classFeature: ["PdBook", "PdOld"].map(source => ({name: "Jack of All Trades", source, className: "Bard", classSource: source, level: 1, entries: ["x"]})),
		race: [{name: "Walker", source: "PdBook", edition: "one", size: ["M"], speed: 30, skillProficiencies: [{stealth: true, perception: true}], expertise: [{stealth: true}], entries: ["x"]}],
	};
	data._meta.sources.push({json: "PdOld"});
	const res = await buildCompendium(new DataLoader({dir}), [{id: "b1", name: "Brew", data}], () => {});
	idx = createIndex(JSON.parse(res.json));
});
const hero = (cls, levels, over = {}) => ({
	...newCharacter({name: "Roller", ruleset: "2024"}), species: {key: "walker|pdbook"}, levels: Array.from({length: levels}, () => ({class: cls, hp: 5})),
	abilities: {method: "manual", base: {str: 16, dex: 14, con: 12, int: 10, wis: 8, cha: 16}}, ...over,
});

test("the die follows the bonus of the level", () => {
	assert.deepEqual([1, 4, 5, 8, 9, 12, 13, 16, 17, 20].map(level => proficiencyDie(profBonus(level))), ["1d4", "1d4", "1d6", "1d6", "1d8", "1d8", "1d10", "1d10", "1d12", "1d12"]);
	assert.equal(proficiencyRoll(3, 6, [{bonus: 3, times: 1}]), "+3+1d6");
	assert.equal(proficiencyRoll(3, 6, [{bonus: 6, times: 2}]), "+2d6");
	assert.equal(proficiencyRoll(3, 0, [{bonus: 1, times: 0.5}]), "-1+1d3");
	assert.equal(proficiencyRoll(3, 0, [{bonus: 0, times: 1}]), null);
	assert.deepEqual([fmtMod("-1+1d3"), fmtMod(-1), d20Expr("-1+1d3"), d20Expr(4)], ["−1+1d3", "−1", "1d20-1+1d3", "1d20+4"]);
	for (const good of ["+3+1d4", "+2d6", "-1+1d3+1d6"]) assert.match(good, PROFICIENCY_ROLL_RE);
	for (const bad of ["3", "+3", "+3+1d4<b>", "+1d4+1d4+1d4+1d4", "+1d4+3"]) assert.doesNotMatch(bad, PROFICIENCY_ROLL_RE);
});

test("the sheet has a die in each roll with the bonus, and the numbers stay as they are", () => {
	const char = hero("fighter|tst", 5, {inventory: [{id: "sword", ref: "longsword|tst", qty: 1, equipped: true}]});
	const plain = evaluate(char, idx).sheet;
	const {sheet} = evaluate(char, idx, DICE);
	assert.equal(JSON.stringify(plain).includes("Dice\":\"+"), false, "no text without the variant");
	assert.equal(plain.pbDie, undefined);
	assert.equal(sheet.pbDie, "1d6");
	assert.deepEqual([sheet.saves.str.dice, sheet.saves.str.total], ["+3+1d6", 6]);
	assert.equal(sheet.saves.dex.dice, undefined, "without proficiency, there is no die");
	assert.deepEqual([sheet.skills.stealth.dice, sheet.skills.perception.dice, sheet.skills.arcana.dice], ["+2+2d6", "-1+1d6", undefined]);
	assert.deepEqual(sheet.attacks.map(a => a.toHitDice), ["+3+1d6", "+3+1d6"]);
	assert.deepEqual([sheet.passives, sheet.pb], [plain.passives, plain.pb], "passive values keep the bonus");
	assert.equal(sheet.initiativeDice, undefined);
	assert.deepEqual(levelChanges({sheet, pools: []}, {...evaluate(hero("fighter|tst", 9), idx, DICE), pools: []}).filter(c => c.kind === "pbDie"), [{kind: "pbDie", from: "1d6", to: "1d8"}]);
	assert.deepEqual(levelChanges({sheet: plain, pools: []}, {...evaluate(hero("fighter|tst", 9), idx), pools: []}).filter(c => c.kind === "pbDie"), []);
});

test("half of the bonus is a die with half of the sides", () => {
	const now = evaluate(hero("bard|pdbook", 5), idx, DICE).sheet;
	assert.deepEqual([now.skills.arcana.dice, now.skills.arcana.total], ["+1d3", 1]);
	assert.equal(now.initiativeDice, undefined, "2024: not for initiative");
	const old = evaluate(hero("bard|pdold", 5, {ruleset: "2014"}), idx, DICE).sheet;
	assert.equal(old.initiativeDice, "+2+1d3");
});

test("a feature that adds the bonus to initiative adds the die", () => {
	const alert = {pools: {"extra:feats": ["alert|tst"]}};
	const {sheet} = evaluate(hero("fighter|tst", 5, alert), idx, DICE);
	assert.deepEqual([sheet.initiativeDice, sheet.initiative], ["+2+1d6", 5]);
	const both = evaluate({...hero("fighter|tst", 5, alert), customModifiers: [{id: "m", target: "initiative", value: 4, label: "x"}]}, idx, DICE).sheet;
	assert.equal(both.initiativeDice, "+6+1d6");
});

test("a spell attack has the die, and the save DC keeps the bonus", () => {
	const res = evaluate(hero("bard|pdbook", 5), idx, DICE);
	const [block] = res.sheet.spellcasting.classes;
	assert.deepEqual([block.attackDice, block.attack, block.dc], ["+3+1d6", 6, 14]);
	for (const {groups} of spellBoxes(res, idx).boxes) for (const g of groups) for (const row of g.rows || []) if (row.attack != null) assert.equal(row.attackDice, "+3+1d6");
});

test("the roll keeps the die with advantage and with other dice", () => {
	const expression = d20Expr("+3+1d6");
	const values = [4, 18, 5];
	const res = rollDice(expression, {mode: "advantage", rand: () => values.shift()});
	assert.deepEqual([res.total, res.natural], [26, 18]);
	const mods = [{name: "Blessing", source: "effect", targets: ["save"], dice: "1d4"}];
	assert.equal(adjustRoll({expression, tags: ["save"]}, mods).expression, "1d20+3+1d6+1d4");
});

test("the summary of a party has the die, and only a real one", () => {
	assert.equal(validateSummary({initiative: 5, initiativeDice: "+2+1d6"}).initiativeDice, "+2+1d6");
	for (const bad of ["+2", "x", 5, null, "+2+1d6\n", "+1d999"]) assert.equal("initiativeDice" in validateSummary({initiativeDice: bad}), false);
});

test("both PDF sheets show the die", () => {
	const char = hero("fighter|tst", 5);
	const result = evaluate(char, idx, DICE);
	const {values} = officialSheetValues({char, result, idx, t, form: {fields: []}});
	assert.equal(values[FIELDS.pb].text, "1d6");
	assert.equal(values[FIELDS.save.str[0]].text, "+3+1d6");
	assert.equal(values[FIELDS.skill.stealth[0]].text, "+2+2d6");
	const pdf = Buffer.from(buildSheetPdf({char, result, idx, t})).toString("latin1");
	assert.ok(pdf.includes("(+3+1d6)") && pdf.includes("(+2+2d6)"));
});

test("all variants work at the same time", () => {
	const all = {sourcePolicy: {mode: "all", list: [], variants: {proficiency: "dice", spells: "points", rests: "heroic", honor: "on", sanity: "on"}}};
	const {sheet} = evaluate(hero("bard|pdbook", 5, {customModifiers: [{target: "save.san", value: 2, label: "x"}]}), idx, all);
	assert.deepEqual([sheet.pbDie, sheet.spellcasting.points, sheet.scores.hon, sheet.saves.san.total], ["1d6", {max: 27, level: 3}, 11, 2]);
	assert.equal(sheet.saves.cha.dice, "+3+1d6");
	assert.equal(sheet.saves.hon.dice, undefined, "no class gives proficiency in it");
	for (const kind of [officialSheetValues, buildSheetPdf]) assert.ok(kind({char: hero("bard|pdbook", 5), result: evaluate(hero("bard|pdbook", 5), idx, all), idx, t, form: {fields: []}}));
});
