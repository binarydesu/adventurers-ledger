import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {makeFieldsPdf} from "../fixtures/make-form-pdf.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {fighter, wizard} from "../helpers/sheet-characters.mjs";
import {fmtMod, ABILITIES} from "../../shared/util.js";
import {readPdfForm} from "../../shared/pdf/pdf-form.js";
import {FIELDS, EDITIONS, templateFields, isOfficialSheet} from "../../shared/pdf/sheet-fields.js";
import {officialSheetValues, fillOfficialSheet} from "../../shared/pdf/sheet-template.js";
import {t} from "../../client/src/i18n/index.js";

let idx;
before(async () => {
	({idx} = await fixtureIndex());
});

// The test template has the field names, pages and anchor boxes of the official sheet, and nothing else of it.
const template = () => makeFieldsPdf(templateFields());

const values = async char => {
	const result = evaluate(char, idx);
	const form = await readPdfForm(template());
	return {result, ...officialSheetValues({char, result, idx, t, form})};
};
const textOf = v => (v && typeof v === "object" ? v.text : v);

test("official sheet: the field table has no name twice", () => {
	for (const edition of EDITIONS) {
		const names = templateFields(edition).map(f => f.name);
		assert.equal(new Set(names).size, names.length);
		assert.equal(edition.fields.spellRows.length, 30);
	}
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

test("official sheet: both editions of the file are accepted, and each gets the spells in its own fields", async () => {
	const char = wizard();
	for (const edition of EDITIONS) {
		const file = makeFieldsPdf(templateFields(edition));
		assert.equal(isOfficialSheet(await readPdfForm(file)), true);
		const out = await fillOfficialSheet({template: file, char, result: evaluate(char, idx), idx, t});
		const form = new Map((await readPdfForm(out.bytes)).fields.map(f => [f.name, f.value]));
		assert.deepEqual(edition.fields.spellRows.slice(0, 2).map(row => form.get(row.name)), ["spark|tst", "bolt|tst"].map(k => idx.spells.get(k).name));
	}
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

test("official sheet: no more spent hit dice than the character has", async () => {
	const char = fighter();
	const {values: v, result} = await values({...char, state: {...char.state, hitDiceUsed: {d10: 9}}});
	assert.equal(textOf(v[FIELDS.hitDiceSpent]), `${result.sheet.hitDice.d10}d10`);
});

test("official sheet: every speed is in its field", async () => {
	const result = evaluate(fighter(), idx);
	result.sheet.speed = {walk: 30, fly: 60, swim: 0, climb: 20};
	const {values: v} = officialSheetValues({char: fighter(), result, idx, t, form: await readPdfForm(template())});
	assert.equal(textOf(v[FIELDS.speed]), "30 ft., fly 60, climb 20");
});

test("official sheet: the experience points, the spell of an item and the area of a spell", async () => {
	const char = fighter();
	assert.equal(textOf((await values(char)).values[FIELDS.xp]), "", "a group that does not count them");
	const items = new Map(idx.items).set("test rod|tst", {name: "Test Rod", source: "TST", type: "RD", attachedSpells: ["veil", "spark"]});
	const spells = new Map(idx.spells).set("veil|tst", {...idx.spells.get("veil|tst"), range: {type: "cone", distance: {type: "feet", amount: 15}}, duration: [{type: "permanent", ends: ["dispel", "trigger"]}]});
	const own = {...idx, items, spells};
	const holder = {...char, inventory: [...char.inventory, {id: "rod", ref: "test rod|tst", qty: 1, equipped: true}], state: {...char.state, xp: 6500}};
	const result = evaluate(holder, own);
	const {values: v} = officialSheetValues({char: holder, result, idx: own, t, form: await readPdfForm(template())});
	assert.equal(textOf(v[FIELDS.xp]), "6500");
	const row = FIELDS.spellRows.find(r => textOf(v[r.name]) === "Veil");
	assert.ok(row, "the spell of the item");
	assert.deepEqual([textOf(v[row.range]), textOf(v[row.notes])], ["Self, 15 ft. cone", "Test Rod, Until dispelled or triggered"]);
});
