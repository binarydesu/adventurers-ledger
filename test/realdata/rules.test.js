// Rules regression checks against a real 5etools copy (findings of the engine review).
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
import {rulesDraft, rulesOfDraft} from "../../shared/engine/item-form.js";
import {ITEM_KINDS, readItemRules} from "../../shared/engine/item-rules.js";
import {fitsKind} from "../../shared/engine/item-template.js";
import {templateRules} from "../../shared/engine/items.js";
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
import {collectorsFor} from "../helpers/collectors.mjs";
import {seededRand} from "../helpers/helpers.mjs";
import {packParts, unpackEntry} from "../../shared/engine/packs.js";
import {RULES} from "../../shared/engine/rule-differences.js";
import {levelSwaps} from "../../shared/engine/level-changes.js";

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

test("the action list reads the actions of classes, parts of features and chosen optional features", opts, () => {
	const rows = o => ev(o).sheet.actions.rows;
	const of = (list, type) => list.filter(r => r.type === type).map(r => r.name);
	const rogue = rows({levels: lv("rogue|xphb", 5)});
	assert.deepEqual([of(rogue, "bonus"), of(rogue, "reaction")], [["Cunning Action", "Steady Aim"], ["Uncanny Dodge"]]);
	// In 2014, Steady Aim is an optional feature. It counts only when the player uses it.
	const old = {ruleset: "2014", levels: lv("rogue|phb", 5)};
	assert.equal(of(rows(old), "bonus").includes("Steady Aim"), false);
	assert.ok(of(rows({...old, choices: {"L3:ocf:steady-aim": 1}}), "bonus").includes("Steady Aim"));

	const monk = rows({levels: lv("monk|xphb", 5)});
	assert.deepEqual(monk.filter(r => r.from === "Monk's Focus").map(r => [r.type, r.name]), [["bonus", "Flurry of Blows"], ["bonus", "Patient Defense"], ["bonus", "Step of the Wind"]]);
	assert.ok(of(monk, "reaction").includes("Deflect Attacks"));
	// One row for Rage, although its "Duration" names a bonus action too. Tactical Shift only changes Second Wind.
	assert.deepEqual(rows({levels: lv("barbarian|xphb", 5)}).map(r => r.name), ["Rage"]);
	assert.deepEqual(rows({levels: lv("fighter|xphb", 5)}).map(r => r.name), ["Second Wind"]);
	assert.deepEqual(of(rows({levels: lv("cleric|xphb", 5)}), "action"), ["Divine Spark", "Turn Undead"]);

	// "When you activate this form and as a Bonus Action on later turns" gives a bonus action.
	const stars = rows({levels: lv("druid|xphb", 3), subclasses: {"druid|xphb": "druid|xphb|stars|xphb"}});
	assert.ok(of(stars, "bonus").includes("Archer"), of(stars, "bonus").join());
});

test("the action list has the standard actions, quick spells, items, potions and the counters", opts, () => {
	const abil = {str: 14, dex: 14, wis: 16, cha: 16};
	const sheetOf = o => ev({base: abil, ...o}).sheet;
	const held = (...refs) => refs.map((ref, i) => ({id: `i${i}`, ref, qty: 1, equipped: true, attuned: true}));
	const counters = (sheet, name) => (sheet.actions.rows.find(r => r.name === name)?.uses || []).map(id => sheet.resources.find(r => r.id === id).name);
	const standard = (ruleset, type) => sheetOf({ruleset, levels: []}).standardActions.filter(a => a.type === type).map(a => a.name);
	assert.deepEqual([standard("2024", "bonus"), standard("2024", "reaction")], [["Two-Weapon Fighting"], ["Opportunity Attack"]]);
	assert.ok(standard("2024", "action").includes("Utilize") && !standard("2024", "action").includes("Use an Object"));
	assert.ok(standard("2014", "action").includes("Use an Object") && !standard("2014", "action").includes("Utilize"));

	const cleric = sheetOf({levels: lv("cleric|xphb", 5), pools: {"spells:cleric|xphb:prepared": ["healing word|xphb", "bless|xphb"]}, inventory: held("wand of magic missiles|xdmg")});
	// The spells come by level and name.
	assert.deepEqual(cleric.actions.rows.filter(r => r.spell).map(r => [r.type, r.name, r.origin.name]), [["bonus", "Healing Word", "Cleric"], ["action", "Magic Missile", "Wand of Magic Missiles"]]);
	// Bless has no attack, save or damage to show, so it is a small button until the player gives it a row.
	assert.deepEqual(cleric.actions.more.map(r => [r.type, r.name]), [["action", "Bless"]]);
	assert.deepEqual([counters(cleric, "Magic Missile"), counters(cleric, "Turn Undead")], [["Wand of Magic Missiles"], ["Channel Divinity"]]);
	// The 2014 wand says "you can use an action", so it has a row of its own beside the one of its spell.
	const old = sheetOf({ruleset: "2014", levels: lv("rogue|phb", 3), inventory: held("wand of magic missiles|dmg")});
	assert.deepEqual(old.actions.rows.filter(r => r.origin.type === "item" || r.spell).map(r => [r.type, r.name]), [["action", "Wand of Magic Missiles"], ["action", "Magic Missile"]]);

	// A potion counts without being equipped. The 2014 text names no action, so the rule of the book does.
	const drink = (ruleset, ref) => sheetOf({ruleset, levels: [], inventory: [{id: "p", ref, qty: 2}]}).actions.rows.map(r => [r.type, r.name]);
	assert.deepEqual([drink("2014", "potion of healing|dmg"), drink("2024", "potion of healing|xdmg")], [[["action", "Potion of Healing"]], [["bonus", "Potion of Healing"]]]);

	const monk = sheetOf({levels: lv("monk|xphb", 5)});
	assert.deepEqual([counters(monk, "Flurry of Blows"), counters(monk, "Slow Fall")], [["Focus Points"], []]);
	assert.deepEqual(counters(sheetOf({levels: lv("barbarian|xphb", 3)}), "Rage"), ["Rages"]);
	assert.deepEqual(counters(sheetOf({levels: lv("fighter|xphb", 3)}), "Second Wind"), ["Second Wind"]);
	assert.deepEqual(counters(sheetOf({levels: lv("paladin|xphb", 5)}), "Lay on Hands"), ["Lay on Hands (pool)"]);
});

test("a fixed spell list of the data offers its spells only", opts, () => {
	// The data writes these choices as {from: [names], count}. Read as a filter, they offered every spell.
	const lists = [];
	for (const feat of idx.feats.values()) {
		for (const block of feat.additionalSpells || []) {
			for (const [, list] of JSON.stringify(block).matchAll(/"choose":(\{"from":\[[^\]]*\][^}]*\})/g)) lists.push({feat, block, ...JSON.parse(list)});
		}
	}
	for (const sc of idx.subclasses.values()) {
		for (const block of sc.additionalSpells || []) {
			for (const [, list] of JSON.stringify(block).matchAll(/"choose":(\{"from":\[[^\]]*\][^}]*\})/g)) lists.push({feat: sc, block, ...JSON.parse(list)});
		}
	}
	assert.ok(lists.length >= 4, `${lists.length} lists`);
	for (const {feat, block, from, count} of lists) {
		const {spells, decisions} = collectorsFor(validateCharacter({ruleset: feat.edition === "classic" ? "2014" : "2024", name: "List"}), idx);
		spells.add([block], "x", {type: "feat", name: feat.name}, {level: 20});
		const names = from.map(uid => uid.split("|")[0].split("#")[0].toLowerCase()).sort();
		const choice = decisions.choices.find(c => c.kind === "spell" && c.options.some(o => o.label.toLowerCase() === names[0]) && c.options.length <= names.length);
		assert.deepEqual([choice?.options.map(o => o.label.toLowerCase()).sort(), choice?.count], [names, count || 1], `${feat.name} (${feat.source})`);
	}
});

test("every subclass at level 20 gives a short action list with names and types", opts, () => {
	let sheets = 0;
	for (const sc of idx.subclasses.values()) {
		const cls = `${sc.className}|${sc.classSource}`.toLowerCase();
		if (!idx.classes.get(cls)) continue;
		const {rows} = ev({ruleset: /^x/i.test(sc.classSource) ? "2024" : "2014", levels: lv(cls, 20), subclasses: {[cls]: `${cls}|${sc.shortName}|${sc.source}`.toLowerCase()}}).sheet.actions;
		sheets++;
		assert.ok(rows.length <= 25, `${sc.name}: ${rows.length} rows`);
		for (const r of rows) assert.ok(r.name && ["action", "bonus", "reaction"].includes(r.type) && r.entries.length, `${sc.name}: ${r.id}`);
	}
	assert.ok(sheets > 100, `${sheets} sheets`);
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
	const langs = ev({levels: lv("wizard|xphb", 1)}).choices.find(c => c.id === "origin:languages").options;
	const look = name => langs.filter(o => o.value === name).map(o => [o.group, Boolean(o.ask), Boolean(o.more)]);
	assert.deepEqual([look("elvish"), look("sylvan")], [[["standard", false, false]], [["rare", true, true]]], "the core book decides, also when another book calls Sylvan a standard language");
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

test("packs: every pack of the data unpacks, and its parts are items of the data where the data names them", opts, () => {
	const all = [...idx.items.values(), ...idx.baseitems.values()];
	const packs = all.filter(item => packParts(idx, item));
	assert.ok(packs.length >= 25, String(packs.length));
	assert.equal(all.some(item => /deck of many things/i.test(item.name) && packParts(idx, item)), false);
	const unknown = packs.flatMap(item => {
		// An item group such as "holy symbol" leaves the choice to the player. It comes as an item with that name.
		const named = (item.packContents || []).map(c => (typeof c === "string" ? c : c.item)).filter(uid => uid && !idx.itemGroups?.has(uid.toLowerCase())).length;
		const refs = packParts(idx, item).filter(p => p.ref).length;
		return refs === named ? [] : [`${item.name} (${item.source}) ${refs}/${named}`];
	});
	assert.deepEqual(unknown, []);
	const char = {...validateCharacter({ruleset: "2014", species: {key: null}, background: {key: null}, choices: {}, pools: {}, abilities: {method: "manual", base: Z}, levels: lv("fighter|phb", 1), inventory: [{id: "p", ref: "explorer's pack|phb", qty: 1}]})};
	const out = unpackEntry(char, idx, "p");
	const sheet = evaluate(validateCharacter(out), idx).sheet;
	const bag = sheet.inventory.find(i => i.name === "Backpack");
	assert.equal(bag.bag, true);
	assert.deepEqual(sheet.inventory.filter(i => i.id !== bag.id).map(i => `${i.qty} ${i.name}`), ["1 Bedroll", "1 Mess Kit", "1 Tinderbox", "10 Torch", "10 Rations (1 day)", "1 Waterskin", "1 Hempen Rope (50 feet)"]);
	assert.equal(sheet.carry.weight, 59, "unpacking changes no weight");
	// No pack leaves an entry that points into a bag where it cannot be.
	for (const item of packs) {
		const done = unpackEntry({...char, inventory: [{id: "p", ref: `${item.name}|${item.source}`.toLowerCase(), qty: 1}]}, idx, "p");
		const shown = evaluate(validateCharacter(done), idx).sheet.inventory;
		assert.deepEqual(done.inventory.filter(e => e.container && shown.find(i => i.id === e.id)?.container !== e.container).map(e => e.ref || e.custom.name), [], `${item.name} (${item.source})`);
	}
});

test("a fighter replaces a rune at a new level in both rules", opts, () => {
	for (const [ruleset, cls] of [["2014", "fighter|phb"], ["2024", "fighter|xphb"]]) {
		const [sub] = [...idx.subclasses].find(([key, sc]) => key.startsWith(`${cls}|`) && sc.shortName === "Rune Knight");
		const at = (level, pools) => evaluate(validateCharacter({ruleset, abilities: {method: "manual", base: {str: 14, dex: 14, con: 14, int: 10, wis: 10, cha: 10}}, species: {key: null}, background: {key: null}, choices: {}, pools, inventory: [], subclasses: {[cls]: sub}, levels: Array.from({length: level}, () => ({class: cls}))}), idx);
		const runes = at(6, {}).pools.find(p => p.types?.includes("RN"));
		const pools = {[runes.id]: runes.options.slice(0, runes.limit).map(o => o.value)};
		const swap = levelSwaps(at(6, pools), at(7, pools), cls).find(s => s.id === runes.id);
		assert.ok(swap?.value.length && swap.options.length, ruleset);
	}
});

test("each class that replaces a choice at a new level offers it", opts, () => {
	const abilities = {method: "manual", base: {str: 14, dex: 14, con: 14, int: 16, wis: 16, cha: 16}};
	const build = (ruleset, cls, level, pools, choices) => validateCharacter({ruleset, abilities, species: {key: null}, background: {key: null}, choices, pools, inventory: [], levels: Array.from({length: level}, () => ({class: cls}))});
	for (const [ruleset, source] of [["2014", "phb"], ["2024", "xphb"]]) {
		for (const [name, rules] of Object.entries(RULES.levelSwaps[ruleset])) {
			const cls = name === "artificer" ? "artificer|tce" : `${name}|${source}`;
			const before = {pools: {}, choices: {}};
			// Fill each list of the class, so that there is something to replace.
			for (let round = 0; round < 2; ++round) {
				const res = evaluate(build(ruleset, cls, 5, before.pools, before.choices), idx);
				for (const p of res.pools) before.pools[p.id] = p.options.slice(0, p.limit).map(o => o.value);
				for (const c of res.choices) if (/fighting style/i.test(String(c.origin?.feature)) && c.options?.length) before.choices[c.id] = c.options[0].value;
			}
			const [a, b] = [5, 6].map(level => evaluate(build(ruleset, cls, level, before.pools, before.choices), idx));
			const swaps = levelSwaps(a, b, cls);
			// A fighter, a monk and a rogue have spells and runes only with a subclass.
			const expected = rules.filter(r => !["fighter", "monk", "rogue"].includes(name) || r === "fighting style");
			assert.equal(swaps.length, expected.length, `${ruleset} ${name}: ${swaps.map(s => s.id).join(", ")}`);
			for (const s of swaps) assert.ok(s.value.length && s.options.length, `${ruleset} ${s.id}`);
		}
	}
});

test("every item of the data can be the template of an own item", opts, () => {
	const kinds = new Set();
	for (const key of [...idx.items.keys(), ...idx.baseitems.keys()]) {
		const rules = templateRules(idx, key);
		assert.deepEqual(readItemRules(rules), rules, key);
		assert.deepEqual(rulesOfDraft(rulesDraft(rules)).rules, rules, key);
		for (const kind of ITEM_KINDS.keys()) if (fitsKind(idx.items.get(key) || idx.baseitems.get(key), kind)) kinds.add(kind);
	}
	// Each kind of the form has templates.
	assert.deepEqual([...ITEM_KINDS.keys()].filter(kind => !kinds.has(kind)), []);
	const sword = templateRules(idx, "longsword|xphb");
	assert.deepEqual([sword.kind, sword.category, sword.damage, sword.twoHands, sword.damageType], ["melee", "martial", "1d8", "1d10", "slashing"]);
	const wand = templateRules(idx, "wand of magic missiles|xdmg");
	assert.deepEqual([wand.kind, wand.charges, wand.recharge, wand.regain], ["wand", 7, "dawn", "1d6+1"]);
});
