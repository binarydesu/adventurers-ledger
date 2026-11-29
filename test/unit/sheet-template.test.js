import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers.mjs";
import {makeFieldsPdf} from "../fixtures/make-form-pdf.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter, newState} from "../../shared/character.js";
import {fmtMod, ABILITIES} from "../../shared/util.js";
import {readPdfForm} from "../../shared/pdf-form.js";
import {FIELDS, templateFields, isOfficialSheet, officialSheetValues, fillOfficialSheet} from "../../shared/sheet-template.js";
import {t} from "../../client/src/i18n/index.js";

let idx;
before(async () => {
	({idx} = await fixtureIndex());
});

// The test template has the field names, pages and anchor boxes of the official sheet, and nothing else of it.
const template = () => makeFieldsPdf(templateFields());

function fighter () {
	const state = newState();
	state.hp.current = 31;
	state.hp.temp = 4;
	state.inspiration = true;
	state.deathSaves = {success: 2, fail: 1};
	return {
		...newCharacter({ruleset: "2024", name: "Fig"}),
		species: {key: "testling|tst"},
		background: {key: "sentinel|tst"},
		abilities: {method: "manual", base: {str: 15, dex: 13, con: 14, int: 8, wis: 12, cha: 10}},
		levels: Array.from({length: 5}, () => ({class: "fighter|tst", hp: null})),
		subclasses: {"fighter|tst": "fighter|tst|champion|tst"},
		choices: {"L1:class:skill:0": ["athletics", "survival"], "origin:languages": ["elvish", "dwarvish"]},
		inventory: [
			{id: "a", ref: "chain mail|tst", qty: 1, equipped: true},
			{id: "b", ref: "shield|tst", qty: 1, equipped: true},
			{id: "c", ref: "longsword|tst", qty: 1, equipped: true},
			{id: "d", ref: "dagger|tst", qty: 3, equipped: true},
		],
		details: {alignment: "Lawful Good", backstory: "Grew up near the old mill.", age: "31", appearance: "Tall."},
		currency: {cp: 0, sp: 5, ep: 0, gp: 120, pp: 0},
		state,
	};
}

const wizard = () => ({
	...newCharacter({ruleset: "2024", name: "Wiz"}),
	species: {key: "testling|tst"},
	abilities: {base: {str: 8, dex: 14, con: 14, int: 16, wis: 12, cha: 10}},
	levels: [1, 2, 3].map(() => ({class: "wizard|tst"})),
	pools: {"spells:wizard|tst:cantrips": ["spark|tst"], "spells:wizard|tst:book": ["bolt|tst"], "spells:wizard|tst:prepared": ["bolt|tst"]},
	state: {...newState(), slotsUsed: [2, 0, 0, 0, 0, 0, 0, 0, 0]},
});

const values = async char => {
	const result = evaluate(char, idx);
	const form = await readPdfForm(template());
	return {result, ...officialSheetValues({char, result, idx, t, form})};
};
const textOf = v => (v && typeof v === "object" ? v.text : v);

test("official sheet: the field table has no name twice", () => {
	const names = templateFields().map(f => f.name);
	assert.equal(new Set(names).size, names.length);
	assert.equal(FIELDS.spellRows.length, 30);
});

test("official sheet: header, combat values, abilities, saves and skills", async () => {
	const {values: v, result} = await values(fighter());
	const s = result.sheet;
	assert.equal(textOf(v[FIELDS.name]), "Fig");
	assert.equal(textOf(v[FIELDS.className]), "Fighter");
	assert.equal(textOf(v[FIELDS.subclass]), "Champion");
	assert.equal(textOf(v[FIELDS.species]), "Testling");
	assert.equal(textOf(v[FIELDS.level]), "5");
	assert.equal(textOf(v[FIELDS.ac]), String(s.ac.value));
	assert.equal(v[FIELDS.shield], true);
	assert.equal(textOf(v[FIELDS.hpCurrent]), "31");
	assert.equal(textOf(v[FIELDS.hpTemp]), "4");
	assert.equal(textOf(v[FIELDS.hpMax]), String(s.hp.max));
	assert.equal(textOf(v[FIELDS.hitDiceMax]), `${s.hitDice.d10}d10`);
	assert.equal(v[FIELDS.inspiration], true);
	assert.deepEqual(FIELDS.deathSuccess.map(n => v[n]), [true, true, false]);
	assert.deepEqual(FIELDS.deathFail.map(n => v[n]), [true, false, false]);
	for (const a of ABILITIES) {
		assert.equal(textOf(v[FIELDS.score[a]]), String(s.scores[a]), a);
		assert.equal(textOf(v[FIELDS.mod[a]]), fmtMod(s.mod[a]), a);
		const [value, mark] = FIELDS.save[a];
		assert.equal(textOf(v[value]), fmtMod(s.saves[a].total), `${a} save`);
		assert.equal(v[mark], !!s.saves[a].prof, `${a} save mark`);
	}
	for (const [skill, [value, mark]] of Object.entries(FIELDS.skill)) {
		assert.ok(s.skills[skill], `the engine knows the skill ${skill}`);
		assert.equal(textOf(v[value]), fmtMod(s.skills[skill].total), skill);
		assert.equal(v[mark], !!s.skills[skill].prof, `${skill} mark`);
	}
	assert.equal(v[FIELDS.armorTraining.shield], s.proficiencies.armor.includes("shield"));
});

test("official sheet: weapons, features, details, equipment and coins", async () => {
	const {values: v, left} = await values(fighter());
	const rows = FIELDS.weapons.map(row => row.map(n => textOf(v[n]) || ""));
	const sword = rows.find(r => r[0] === "Longsword");
	assert.match(sword[1], /^[+-]\d+$/);
	assert.match(sword[2], /d8.*slashing/);
	assert.match(rows.find(r => r[0] === "Dagger")[3], /20\/60 ft\./);
	assert.ok(rows.some(r => r[0] === "Unarmed Strike"));
	assert.ok(textOf(v[FIELDS.classFeatures[0]]).length > 0);
	assert.match(textOf(v[FIELDS.equipment]), /Chain Mail/);
	assert.match(textOf(v[FIELDS.equipment]), /Dagger ×3/);
	assert.match(textOf(v[FIELDS.backstory]), /old mill/);
	assert.match(textOf(v[FIELDS.appearance]), /31[\s\S]*Tall\./);
	assert.equal(textOf(v[FIELDS.alignment]), "Lawful Good");
	assert.match(textOf(v[FIELDS.languages]), /Elvish/);
	assert.equal(textOf(v[FIELDS.coins.gp]), "120");
	assert.equal(textOf(v[FIELDS.coins.sp]), "5");
	assert.deepEqual(left.attacks, []);
});

test("official sheet: spellcasting, slots and the spell table", async () => {
	const {values: v, result} = await values(wizard());
	const b = result.sheet.spellcasting.classes[0];
	assert.equal(textOf(v[FIELDS.spellAbility]), "Intelligence");
	assert.equal(textOf(v[FIELDS.spellDc]), String(b.dc));
	assert.equal(textOf(v[FIELDS.spellAttack]), fmtMod(b.attack));
	assert.equal(textOf(v[FIELDS.slotTotal[0]]), String(result.sheet.spellcasting.slots[0]));
	assert.deepEqual(FIELDS.slotUsed[0].slice(0, 3).map(n => v[n]), [true, true, false]);
	const rows = FIELDS.spellRows.map(r => ({level: textOf(v[r.level]), name: textOf(v[r.name])})).filter(r => r.name);
	assert.deepEqual(rows, [{level: "0", name: idx.spells.get("spark|tst").name}, {level: String(idx.spells.get("bolt|tst").level), name: idx.spells.get("bolt|tst").name}]);
});

test("official sheet: what does not fit is reported", async () => {
	const char = fighter();
	char.inventory.push(...["longbow|tst", "longsword|tst", "dagger|tst", "longbow|tst", "longsword|tst"].map((ref, i) => ({id: `x${i}`, ref, qty: 1, equipped: true})));
	const {values: v, left} = await values(char);
	assert.equal(FIELDS.weapons.filter(row => textOf(v[row[0]])).length, 6);
	assert.ok(left.attacks.length >= 1);
});

test("official sheet: only the matching template is accepted", async () => {
	assert.equal(isOfficialSheet(await readPdfForm(template())), true);
	const missing = templateFields().filter(f => f.name !== FIELDS.hpMax);
	assert.equal(isOfficialSheet(await readPdfForm(makeFieldsPdf(missing))), false);
	const moved = templateFields().map(f => (f.name === FIELDS.name ? {...f, rect: [300, 100, 500, 115]} : f));
	assert.equal(isOfficialSheet(await readPdfForm(makeFieldsPdf(moved))), false);
	const char = fighter();
	await assert.rejects(fillOfficialSheet({template: makeFieldsPdf(missing), char, result: evaluate(char, idx), idx, t}), e => e.code === "template");
});

test("official sheet: filling gives a file with the values", async () => {
	const char = fighter();
	const out = await fillOfficialSheet({template: template(), char, result: evaluate(char, idx), idx, t});
	const form = new Map((await readPdfForm(out.bytes)).fields.map(f => [f.name, f.value]));
	assert.equal(form.get(FIELDS.name), "Fig");
	assert.equal(form.get(FIELDS.shield), "Yes");
	assert.equal(form.get(FIELDS.coins.gp), "120");
});

test("official sheet: a broken character does not break the export", async () => {
	const char = fighter();
	const result = evaluate(char, idx);
	const broken = {...result, features: null, pools: null, sheet: {...result.sheet, attacks: null, skills: null, saves: null, spellcasting: null, proficiencies: null, inventory: null, hitDice: null, speed: null, mod: null, scores: null, ac: null, hp: null}};
	const form = await readPdfForm(template());
	const {values: v} = officialSheetValues({char: {...char, details: null, currency: null, state: null}, result: broken, idx, t, form});
	assert.equal(textOf(v[FIELDS.name]), "Fig");
});
