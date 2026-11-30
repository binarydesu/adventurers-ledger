// Rules regression checks against a real 5etools copy (findings of the engine review).
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
import {test} from "node:test";
import assert from "node:assert/strict";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {validateCharacter, newCharacter} from "../../shared/character.js";
import {classAbilityPriority} from "../../shared/engine/randomize.js";
import {multiclassRequirement, requirementText} from "../../shared/engine/multiclass.js";
import {randomCharacter} from "../../shared/engine/random-character.js";
import {fill} from "../../shared/engine/decisions.js";
import {seededRand} from "../helpers.mjs";

const dir = process.env.FIVETOOLS_DIR;
const opts = {skip: dir ? false : "FIVETOOLS_DIR is not set"};
let idx;
const lv = (cls, n) => Array.from({length: n}, () => ({class: cls}));
const Z = {str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10};
const ev = o => evaluate(validateCharacter({ruleset: "2024", species: {key: null}, background: {key: null}, choices: {}, pools: {}, inventory: [], ...o, abilities: {method: "manual", base: {...Z, ...(o.base || {})}}}), idx);
const poolHas = (r, suffix, key) => (r.pools.find(p => p.id.endsWith(suffix))?.options || []).some(o => o.value === key);

test("load data", opts, async () => {
	idx = createIndex(JSON.parse((await buildCompendium(new DataLoader({dir}), [])).json));
});

test("spell lists: expanded patron lists, {all} entries, class-level grants, ruleset separation", opts, () => {
	const fiend = ev({ruleset: "2014", levels: lv("warlock|phb", 1), subclasses: {"warlock|phb": "warlock|phb|fiend|phb"}, base: {cha: 16}});
	assert.ok(poolHas(fiend, ":known", "burning hands|phb") && poolHas(fiend, ":known", "command|phb"));
	const soul = ev({ruleset: "2014", levels: lv("sorcerer|phb", 1), subclasses: {"sorcerer|phb": "sorcerer|phb|divine soul|xge"}, choices: {"sub:divine-soul:spells:alt": 0}, base: {cha: 16}});
	assert.ok(poolHas(soul, ":cantrips", "guidance|phb") && poolHas(soul, ":known", "bless|phb"));
	assert.deepEqual(ev({levels: lv("ranger|xphb", 1), base: {wis: 14}}).sheet.spellcasting.classes[0].alwaysPrepared, ["hunter's mark|xphb"]);
	assert.deepEqual(ev({levels: lv("paladin|xphb", 5), base: {cha: 14}}).sheet.spellcasting.classes[0].alwaysPrepared.sort(), ["divine smite|xphb", "find steed|xphb"]);
	assert.ok(poolHas(ev({levels: lv("bard|xphb", 10), base: {cha: 16}}), ":prepared", "fireball|xphb"), "2024 Magical Secrets");
	const ek = ev({ruleset: "2014", levels: lv("fighter|phb", 3), subclasses: {"fighter|phb": "fighter|phb|eldritch knight|phb"}, base: {int: 14}});
	assert.equal(ek.pools.find(p => p.id === "spells:fighter|phb:known").options.filter(o => o.source === "XPHB").length, 0);
	const pal = ev({ruleset: "2014", levels: lv("paladin|phb", 1), base: {cha: 16}});
	assert.equal(pal.pools.filter(p => p.kind === "spell").length, 0, "2014 paladin casts from level 2");
	const lock = ev({ruleset: "2014", levels: lv("warlock|phb", 11), base: {cha: 16}});
	assert.ok(lock.choices.some(c => /arcanum/.test(c.id)), "Mystic Arcanum");
});

test("feats, features and proficiencies", opts, () => {
	assert.deepEqual(ev({ruleset: "2014", levels: lv("fighter|phb", 4), choices: {"L4:asi": {mode: "feat", feat: "martial adept|phb"}}}).pools.filter(p => /maneuver/.test(p.id)).map(p => p.limit), [2]);
	const asi = ev({levels: lv("fighter|xphb", 4)}).choices.find(c => c.id === "L4:asi").options.map(o => o.value);
	for (const k of ["alert|xphb", "lucky|xphb", "tough|xphb", "dueling|xphb"]) assert.ok(asi.includes(k), k);
	const life = ev({ruleset: "2014", levels: lv("cleric|phb", 1), subclasses: {"cleric|phb": "cleric|phb|life|phb"}, inventory: [{id: "a", ref: "chain mail|phb", qty: 1, equipped: true}], base: {str: 13}});
	assert.ok(life.sheet.proficiencies.armor.includes("heavy") && !life.warnings.length);
	const order = ev({levels: lv("cleric|xphb", 1)}).choices.find(c => /divine-order/.test(c.id));
	assert.deepEqual(order.options.map(o => o.label).sort(), ["Protector", "Thaumaturge"]);
	assert.ok(ev({ruleset: "2014", levels: lv("fighter|phb", 4), choices: {"L4:asi": {mode: "feat", feat: "weapon master|phb"}}}).choices.find(c => c.id === "feat:L4:asi:weapon:0").options.length >= 20);
	assert.deepEqual(ev({ruleset: "2014", levels: lv("rogue|phb", 8), subclasses: {"rogue|phb": "rogue|phb|arcane trickster|phb"}, choices: {"L8:asi": {mode: "feat", feat: "spell sniper|phb"}}}).warnings, []);
	assert.equal(ev({ruleset: "2014", levels: lv("fighter|phb", 4), choices: {"L4:asi": {mode: "feat", feat: "resilient|phb"}, "feat:L4:asi:ability": {wis: 1}}}).choices.some(c => c.id === "feat:L4:asi:save:0"), false);
	assert.deepEqual(ev({ruleset: "2014", levels: lv("cleric|phb", 1), subclasses: {"cleric|phb": "cleric|phb|knowledge|phb"}}).pools.find(p => p.id.startsWith("expertise:blessings")).options.map(o => o.value).sort(), ["arcana", "history", "nature", "religion"]);
	assert.equal(ev({ruleset: "2014", levels: lv("barbarian|phb", 11)}).choices.filter(c => c.id === "subclass:barbarian|phb").length, 1);
});

test("sheet values: resources, initiative, speed, attacks", opts, () => {
	assert.deepEqual(ev({levels: lv("paladin|xphb", 3)}).sheet.resources.filter(x => x.name === "Channel Divinity").map(x => `${x.max}/${x.recharge}`), ["2/short1"]);
	assert.equal(ev({levels: lv("bard|xphb", 2), base: {dex: 14}}).sheet.initiative, 2);
	assert.equal(ev({species: {key: "dwarf|xphb"}, levels: lv("fighter|xphb", 1), inventory: [{id: "a", ref: "plate armor|xphb", qty: 1, equipped: true}]}).sheet.speed.walk, 20);
	const monk = ev({ruleset: "2014", levels: lv("monk|phb", 5), base: {dex: 16, wis: 14}, inventory: [{id: "a", ref: "leather armor|phb", qty: 1, equipped: true}]}).sheet.attacks.find(a => a.unarmed);
	assert.deepEqual({toHit: monk.toHit, damage: monk.damage}, {toHit: 3, damage: "1"});
	assert.equal(ev({ruleset: "2014", levels: lv("monk|phb", 3), subclasses: {"monk|phb": "monk|phb|shadow|phb"}}).sheet.resources.filter(x => /darkness|silence/i.test(x.name)).length, 0);
	assert.deepEqual(ev({ruleset: "2014", levels: [{class: "fighter|phb"}, {class: "wizard|phb"}], base: {int: 16}}).warnings.filter(w => w.key === "warn.multiclassPrereq").map(w => w.params.cls), ["Fighter"]);
	assert.deepEqual(ev({ruleset: "2014", levels: lv("wizard|phb", 1), inventory: [{id: "a", ref: "elven chain|dmg", qty: 1, equipped: true}]}).warnings, []);
	const langs = ev({levels: lv("wizard|xphb", 1)}).choices.find(c => c.id === "origin:languages").options.map(o => o.value);
	assert.ok(!langs.includes("sylvan") && langs.includes("elvish"));
});

test("multiclassing: every core class has its prerequisite, in the 2024 and in the 2014 rules", opts, () => {
	for (const source of ["xphb", "phb"]) {
		const classes = [...idx.classes.entries()].filter(([key]) => key.endsWith(`|${source}`));
		assert.ok(classes.length >= 12, source);
		for (const [key, cls] of classes) assert.ok(multiclassRequirement(cls), key);
		assert.equal(requirementText(multiclassRequirement(idx.classes.get(`fighter|${source}`))), "STR 13 or DEX 13", source);
		assert.equal(requirementText(multiclassRequirement(idx.classes.get(`monk|${source}`))), "DEX 13 & WIS 13", source);
	}
	const warned = (ruleset, classes, base) => ev({ruleset, levels: classes.map(c => ({class: c})), base}).warnings.filter(w => w.key === "warn.multiclassPrereq").map(w => w.params.cls).sort();
	assert.deepEqual(warned("2024", ["barbarian|xphb", "monk|xphb"], {str: 12, dex: 12}), ["Barbarian", "Monk"]);
	assert.deepEqual(warned("2024", ["barbarian|xphb", "monk|xphb"], {str: 13, dex: 13, wis: 13}), []);
	assert.deepEqual(warned("2014", ["fighter|phb", "wizard|phb"], {str: 13, int: 13}), [], "one of Strength and Dexterity is enough");
});

test("weapon mastery: the kinds of two classes add up, and a Barbarian's share is for melee weapons", opts, () => {
	const base = {str: 16, dex: 14, wis: 13};
	const pool = classes => ev({levels: classes.flatMap(([cls, n]) => lv(cls, n)), base}).pools.find(p => p.id === "mastery");
	const ranged = p => p.options.filter(o => String(idx.baseitems.get(o.value)?.type || "").startsWith("R")).length;
	assert.equal(pool([["fighter|xphb", 3], ["rogue|xphb", 1]]).limit, 5);
	assert.ok(ranged(pool([["fighter|xphb", 1]])) > 0 && !pool([["fighter|xphb", 1]]).meleeOnly);
	const barbarian = pool([["barbarian|xphb", 4]]);
	assert.deepEqual([barbarian.limit, ranged(barbarian), barbarian.meleeOnly], [3, 0, true]);
	const both = pool([["barbarian|xphb", 1], ["rogue|xphb", 1]]);
	assert.deepEqual([both.limit, both.caps.length, both.caps[0]?.limit, both.meleeOnly], [4, 1, 2, false]);
	assert.ok(ranged(both) > 0);
	// Only the Barbarian is held to melee weapons.
	for (const cls of ["fighter", "paladin", "ranger", "rogue"]) assert.ok(!pool([[`${cls}|xphb`, 1]]).meleeOnly, cls);
});

test("randomizer keeps rolled scores and puts the best score into the class's main ability", opts, () => {
	const c = randomCharacter(idx, {ruleset: "2024", level: 1, method: "roll", rand: seededRand(1), sourcePolicy: {mode: "whitelist", list: ["XPHB"]}});
	assert.equal(c.abilities.method, "roll");
	assert.ok(Array.isArray(c.abilities.rolled));
	for (let i = 0; i < 20; i++) {
		const f = fill(newCharacter({ruleset: "2024"}), idx, {rand: seededRand(100 + i)}).char;
		const main = classAbilityPriority(idx.classes.get(f.levels[0].class))[0];
		assert.equal(f.abilities.base[main], 15);
	}
});

test("reskinned classes (World of Warcraft) keep the features of their base class", opts, () => {
	if (!idx.classes.has("druid|wow")) return;
	const r = ev({levels: lv("druid|wow", 1), base: {wis: 16}});
	assert.deepEqual(r.choices.filter(c => c.optional).map(c => c.id), [], "Druidic, Primal Order and Spellcasting are not optional");
	assert.ok(r.features.some(f => f.name === "Spellcasting"));
	assert.equal(r.sheet.spellcasting.classes.length, 1);
});

test("optional features that replace a standard feature leave it out (Tasha's ranger)", opts, () => {
	const base = {ruleset: "2014", levels: lv("ranger|phb", 1), base: {dex: 15, wis: 14}};
	const names = r => r.features.map(f => f.name);
	const plain = ev(base);
	assert.ok(names(plain).includes("Favored Enemy") && !names(plain).includes("Favored Foe"));
	const foe = ev({...base, choices: {"L1:ocf:favored-foe": 1}});
	assert.ok(names(foe).includes("Favored Foe") && !names(foe).includes("Favored Enemy"), "Favored Foe replaces Favored Enemy");
	const help = foe.choices.find(c => c.id === "L1:ocf:favored-foe").help;
	assert.deepEqual(help.replaces, ["Favored Enemy"]);
	assert.ok(help.text.length > 20 && !/optional feature/i.test(help.text.slice(0, 40)), "summary without the 'optional feature' marker");
});

test("class dice: the table columns of the real classes, and the die of the 2014 bard", opts, () => {
	const of = (ruleset, cls, n) => ev({ruleset, levels: lv(cls, n)}).sheet.classDice.map(d => `${d.name} ${d.value}`);
	assert.deepEqual(of("2014", "rogue|phb", 5), ["Sneak Attack 3d6"]);
	assert.deepEqual(of("2024", "rogue|xphb", 11), ["Sneak Attack 6d6"]);
	assert.deepEqual(of("2024", "monk|xphb", 5), ["Martial Arts 1d8"]);
	assert.deepEqual(of("2014", "monk|phb", 1), ["Martial Arts 1d4"]);
	assert.deepEqual(of("2024", "barbarian|xphb", 9), ["Rage Damage +3"]);
	assert.deepEqual(of("2024", "bard|xphb", 10), ["Bardic Die 1d10"]);
	assert.deepEqual(of("2014", "bard|phb", 5), ["Bardic Die 1d8"]);
	assert.deepEqual(of("2024", "wizard|xphb", 5), []);
});

test("the attunement limit of the artificer and of the 2024 thief", opts, () => {
	const of = (ruleset, cls, n, extra = {}) => ev({ruleset, levels: lv(cls, n), ...extra}).sheet.attunement.max;
	for (const cls of ["artificer|tce", "artificer|efa"]) assert.deepEqual([9, 10, 14, 18].map(n => of(cls.endsWith("efa") ? "2024" : "2014", cls, n)), [3, 4, 5, 6], cls);
	assert.equal(of("2024", "rogue|xphb", 13, {subclasses: {"rogue|xphb": "rogue|xphb|thief|xphb"}}), 4);
	assert.equal(of("2024", "wizard|xphb", 20), 3);
});
