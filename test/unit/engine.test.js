import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex, seededRand} from "../helpers/helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {evalPreparedFormula} from "../../shared/engine/prepared-formula.js";
import {prereqMetBySheet} from "../../shared/engine/prerequisites.js";
import {randomCharacter} from "../../shared/engine/random-character.js";
import {fill} from "../../shared/engine/decisions.js";
import {applyStartingEquipment} from "../../shared/engine/equipment.js";
import {makeSourceFilter} from "../../shared/engine/sources.js";
import {randomName, generateBackstory} from "../../shared/engine/generators.js";
import {validateCharacter, newCharacter, newState} from "../../shared/character.js";

let idx;
before(async () => {
	({idx} = await fixtureIndex());
});

function fighter5 () {
	return {
		...newCharacter({ruleset: "2024", name: "Fig"}),
		species: {key: "testling|tst"},
		background: {key: "sentinel|tst"},
		abilities: {method: "manual", base: {str: 15, dex: 13, con: 14, int: 8, wis: 12, cha: 10}},
		levels: Array.from({length: 5}, () => ({class: "fighter|tst", hp: null})),
		subclasses: {"fighter|tst": "fighter|tst|champion|tst"},
		choices: {
			"species:size": ["M"],
			"species:skill:0": ["perception"],
			"species:feat:0": "tough|tst",
			"bg:ability:alt": 0,
			"bg:ability": {str: 2, con: 1},
			"bg:tool:0": ["dice set"],
			"origin:languages": ["elvish", "dwarvish"],
			"L1:class:skill:0": ["athletics", "survival"],
			"L1:fp:fighting-style:0": "defense|tst",
			"L4:asi": "ability score improvement|tst",
			"feat:L4:asi:ability:alt": 0,
			"feat:L4:asi:ability": {str: 2},
		},
		pools: {mastery: ["longsword|tst", "dagger|tst", "longbow|tst"]},
		inventory: [
			{id: "a", ref: "chain mail|tst", qty: 1, equipped: true},
			{id: "b", ref: "shield|tst", qty: 1, equipped: true},
			{id: "c", ref: "longsword|tst", qty: 1, equipped: true},
		],
	};
}

test("fighter 5 (2024): scores, HP, AC, attacks, resources", () => {
	const r = evaluate(fighter5(), idx);
	const s = r.sheet;
	assert.equal(s.pb, 3);
	assert.equal(s.scores.str, 19, "15 +2 background +2 ASI");
	assert.equal(s.scores.con, 15);
	// HP: L1 10+2, L2-5 (6+2)*4 = 44, Tough +2/level = 54
	assert.equal(s.hp.max, 54);
	// AC: chain mail 16 + shield 2 + Defense 1
	assert.equal(s.ac.value, 19);
	// Alert (2024) adds PB to initiative: DEX +1 +3
	assert.equal(s.initiative, 4);
	assert.ok(s.saves.str.prof && s.saves.con.prof && !s.saves.dex.prof);
	const sword = s.attacks.find(a => a.name === "Longsword");
	assert.equal(sword.toHit, 7);
	assert.equal(sword.damage, "1d8+4");
	assert.equal(sword.versatile, "1d10+4");
	assert.deepEqual(sword.mastery, ["Sap"]);
	assert.equal(s.attacksPerAction, 2);
	const res = Object.fromEntries(s.resources.map(x => [x.name, x]));
	assert.equal(res["Second Wind"].max, 3);
	assert.equal(res["Action Surge"].max, 1);
	assert.deepEqual(s.proficiencies.languages, ["common", "dwarvish", "elvish"]);
	assert.equal(r.pools.find(p => p.id === "mastery").limit, 4);
	assert.equal(r.pending, 0, "all 3 available mastery weapons chosen (limit 4, only 3 exist)");
	assert.ok(r.features.some(f => f.name === "Improved Critical"), "referenced subclass feature is collected");
});

test("removing armor falls back to unarmored AC and the Defense bonus disappears", () => {
	const c = fighter5();
	c.inventory = c.inventory.filter(i => i.id === "c");
	assert.equal(evaluate(c, idx).sheet.ac.value, 11);
});

test("wizard 3 (2024): spellcasting tables and pools", () => {
	const c = {...newCharacter({ruleset: "2024"}), species: {key: "testling|tst"}, abilities: {base: {str: 8, dex: 14, con: 14, int: 16, wis: 12, cha: 10}}, levels: [1, 2, 3].map(() => ({class: "wizard|tst"}))};
	const r = evaluate(c, idx);
	const sc = r.sheet.spellcasting;
	assert.deepEqual(sc.slots.slice(0, 3), [4, 2, 0]);
	const b = sc.classes[0];
	assert.equal(b.dc, 8 + 2 + 3);
	assert.equal(b.cantrips, 3);
	assert.equal(b.prepared, 6);
	assert.equal(b.book, 10);
	assert.equal(b.maxLevel, 2);
	const book = r.pools.find(p => p.id === "spells:wizard|tst:book");
	assert.ok(book.options.every(o => o.level >= 1 && o.level <= 2), "spellbook options respect max spell level");
	const prepared = r.pools.find(p => p.id === "spells:wizard|tst:prepared");
	assert.equal(prepared.options.length, 0, "prepared spells come from the spellbook");
});

test("2014 barbarian with subrace: racial ASIs, unarmored defense, fast movement, toughness", () => {
	const c = {
		...newCharacter({ruleset: "2014"}),
		species: {key: "oldling|ts1"},
		background: {key: "clerk|ts1"},
		abilities: {base: {str: 15, dex: 14, con: 14, int: 8, wis: 10, cha: 10}},
		levels: Array.from({length: 5}, () => ({class: "barbarian|ts1"})),
		choices: {"species:subrace": "oldling (high)|ts1", "L4:asi": {mode: "asi", bonuses: {str: 1, con: 1}}},
	};
	const s = evaluate(c, idx).sheet;
	assert.equal(s.scores.dex, 16);
	assert.equal(s.scores.int, 9);
	assert.equal(s.scores.str, 16);
	assert.equal(s.scores.con, 15);
	assert.equal(s.ac.value, 10 + 3 + 2, "Unarmored Defense");
	assert.equal(s.speed.walk, 40, "Fast Movement");
	// HP: 12+2, (7+2)*4, Dwarven Toughness +5
	assert.equal(s.hp.max, 14 + 36 + 5);
	assert.equal(s.resources.find(x => x.name === "Rages").max, 3);
	assert.equal(s.resources.find(x => x.name === "Rages").recharge, "long");
});

test("multiclass prerequisites are checked", () => {
	const c = {...newCharacter({ruleset: "2024"}), abilities: {base: {str: 15, dex: 10, con: 14, int: 8, wis: 10, cha: 10}}, levels: [{class: "fighter|tst"}, {class: "wizard|tst"}]};
	const r = evaluate(c, idx);
	assert.ok(r.warnings.some(w => w.key === "warn.multiclassPrereq"));
	assert.equal(r.sheet.saves.int.prof, false, "multiclassing does not add saving throws");
});

test("magic items: attunement gates bonuses, variants add attack bonus, static scores", () => {
	const c = fighter5();
	c.inventory.push({id: "d", ref: "cloak of testing|tst", qty: 1, equipped: true, attuned: false});
	c.inventory.push({id: "e", variant: "+1 weapon|tst", base: "dagger|tst", qty: 1, equipped: true});
	c.inventory.push({id: "f", ref: "belt of test strength|tst", qty: 1, equipped: true, attuned: true});
	let s = evaluate(c, idx).sheet;
	assert.equal(s.ac.value, 19, "cloak not attuned");
	assert.equal(s.scores.str, 21);
	const dagger = s.attacks.find(a => a.name === "+1 Dagger");
	assert.ok(dagger, "variant item resolved");
	assert.equal(dagger.toHit, 5 + 3 + 1);
	c.inventory.find(i => i.id === "d").attuned = true;
	s = evaluate(c, idx).sheet;
	assert.equal(s.ac.value, 20);
	assert.equal(s.saves.dex.total, 1 + 1);
});

test("starting equipment applies items and gold", () => {
	const c = {...newCharacter(), levels: [{class: "fighter|tst"}]};
	const out = applyStartingEquipment(c, idx, idx.classes.get("fighter|tst").startingEquipment, {lines: {0: 0}, picks: {}});
	assert.equal(out.inventory.length, 3);
	assert.equal(out.currency.gp, 5);
	assert.ok(out.inventory.some(i => i.ref === "chain mail|tst" && i.equipped));
});

test("random characters are complete and valid in both rulesets", () => {
	for (let i = 0; i < 60; i++) {
		const ruleset = i % 2 ? "2014" : "2024";
		const c = randomCharacter(idx, {ruleset, level: 1 + (i % 20), rand: seededRand(i + 1)});
		validateCharacter(c);
		const r = evaluate(c, idx);
		assert.equal(r.pending, 0, `${ruleset} #${i}: ${r.choices.filter(x => x.missing).map(x => x.id).join(",")} ${r.pools.filter(p => p.missing).map(p => p.id).join(",")}`);
	}
});

test("a blank character lists class, species, background and scores as open, and random fill completes it", () => {
	for (const ruleset of ["2014", "2024"]) {
		const blank = newCharacter({ruleset});
		const r0 = evaluate(blank, idx);
		const open = r0.choices.filter(c => c.missing).map(c => c.id);
		for (const id of ["class", "species", "background", "abilities"]) assert.ok(open.includes(id), `${ruleset}: ${id} open`);
		const filled = fill(blank, idx, {rand: seededRand(5)}).char;
		const r1 = evaluate(filled, idx);
		assert.equal(r1.pending, 0, `${ruleset}: ${r1.choices.filter(c => c.missing).map(c => c.id).join(",")}`);
		assert.deepEqual(Object.values(filled.abilities.base).sort((a, b) => a - b), [8, 10, 12, 13, 14, 15]);
	}
});

test("base scores must match the generation method", () => {
	const c = fighter5();
	c.abilities = {method: "standard", base: {str: 15, dex: 15, con: 15, int: 15, wis: 15, cha: 15}};
	assert.ok(evaluate(c, idx).choices.some(x => x.id === "abilities" && x.missing));
	c.abilities = {method: "manual", base: {str: 15, dex: 15, con: 15, int: 15, wis: 15, cha: 15}};
	assert.ok(!evaluate(c, idx).choices.some(x => x.id === "abilities"));
	c.abilities = {method: "pointbuy", base: {str: 15, dex: 15, con: 15, int: 15, wis: 8, cha: 8}};
	assert.ok(evaluate(c, idx).warnings.some(w => w.key === "warn.pointBuy"));
	c.abilities = {method: "roll", rolled: [18, 3, 10, 10, 11, 12], base: {str: 18, dex: 3, con: 10, int: 10, wis: 11, cha: 12}};
	assert.ok(!evaluate(c, idx).choices.some(x => x.id === "abilities"));
});

test("source policies filter options", () => {
	assert.equal(makeSourceFilter({mode: "whitelist", list: ["TST"]})("tst"), true);
	assert.equal(makeSourceFilter({mode: "whitelist", list: ["TST"]})("XYZ"), false);
	assert.equal(makeSourceFilter({mode: "blacklist", list: ["TST"]})("TST"), false);
	const c = fighter5();
	const r = evaluate(c, idx, {sourcePolicy: {mode: "whitelist", list: ["TS1"]}});
	const fs = r.choices.find(x => x.id === "L1:fp:fighting-style:0");
	assert.equal(fs.options.length, 0, "TST feats hidden by whitelist");
});

test("prepared spell formulas (2014) are evaluated safely", () => {
	assert.equal(evalPreparedFormula("<$level$> + <$wis_mod$>", 5, {wis: 3}), 8);
	assert.equal(evalPreparedFormula("<$level$> / 2 + <$cha_mod$>", 5, {cha: 2}), 4);
	assert.equal(evalPreparedFormula("process.exit()", 5, {}), 0);
});

test("generators use the data tables", () => {
	const n = randomName(idx, {species: "Testling", rand: seededRand(1)});
	assert.match(n, /^(Ada|Bea|Cid) Testwood$/);
	const b = generateBackstory(idx, {className: "Fighter", backgroundName: "Sentinel", name: "Ada", rand: seededRand(2)});
	assert.match(b.text, /test things/);
});

test("a random name has the gender that was asked for, also when one table name is a part of the other", () => {
	const only = name => [{min: 1, max: 100, result: name}];
	const set = (name, given) => ({name, source: "TST", tables: [
		{option: "Female", table: only(`${given}a`)}, {option: "Male", table: only(`${given}o`)},
	]});
	const names = {bundle: {names: [set("Elf", "El"), set("Human", "Hu")]}};
	assert.equal(randomName(names, {species: "Elf", gender: "male"}), "Elo");
	assert.equal(randomName(names, {species: "Elf", gender: "female"}), "Ela");
	// The given numbers also decide which table a half-elf takes.
	assert.equal(randomName(names, {species: "Half-Elf", gender: "male", rand: () => 1}), "Elo");
	assert.equal(randomName(names, {species: "Half-Elf", gender: "male", rand: n => Math.min(n, 2)}), "Huo");
});

test("evaluate never throws on hostile but schema-valid documents", () => {
	const rand = seededRand(5);
	const junkValues = [null, 1, -1, "x", ["a"], {a: 1}, true, 999, "", ["fighter|tst", "fighter|tst"]];
	for (let i = 0; i < 300; i++) {
		const c = fighter5();
		for (const k of Object.keys(c.choices)) if (rand(3) === 1) c.choices[k] = junkValues[rand(junkValues.length) - 1];
		if (rand(4) === 1) c.levels.push({class: "nonexistent|zzz"});
		if (rand(4) === 1) c.species.key = "nope|nope";
		if (rand(4) === 1) c.inventory.push({id: "z", ref: "missing|item", qty: 1, equipped: true});
		const v = validateCharacter(c);
		assert.doesNotThrow(() => evaluate(v, idx));
	}
});

test("a reskinned class has the features and subclasses of its base class", () => {
	const r = evaluate(validateCharacter({
		...newCharacter({ruleset: "2024", name: "Reskin"}),
		abilities: {method: "manual", base: {str: 15, dex: 13, con: 14, int: 8, wis: 12, cha: 10}},
		levels: Array.from({length: 3}, () => ({class: "brawler|tsw", hp: null})),
	}), idx);
	assert.deepEqual(r.choices.filter(c => c.optional).map(c => c.id), [], "base class features are not optional");
	const names = r.features.map(f => f.name);
	for (const n of ["Second Wind", "Action Surge"]) assert.ok(names.includes(n), n);
	const sub = r.choices.find(c => c.type === "entity" && c.kind === "subclass");
	assert.ok(sub?.options.some(o => o.value === "fighter|tst|champion|tst"), "subclasses of the base class");
});

test("starting equipment: an item group gives the chosen item of the group", () => {
	const wiz = {...newCharacter({ruleset: "2024", name: "W"}), levels: [{class: "wizard|tst", hp: null}], inventory: []};
	const se = idx.classes.get("wizard|tst").startingEquipment;
	const first = applyStartingEquipment(wiz, idx, se, {lines: {0: 0}, picks: {}});
	assert.deepEqual(first.inventory.map(e => e.ref).sort(), ["dagger|tst", "test orb|tst"], "the first item of the group by default");
	const chosen = applyStartingEquipment(wiz, idx, se, {lines: {0: 0}, picks: {"0:0:1": "test wand|tst"}});
	assert.ok(chosen.inventory.some(e => e.ref === "test wand|tst"));
	const forged = applyStartingEquipment(wiz, idx, se, {lines: {0: 0}, picks: {"0:0:1": "belt of test strength|tst"}});
	assert.ok(!forged.inventory.some(e => e.ref === "belt of test strength|tst"), "a pick outside the group is ignored");
});

test("feat choices leave out feats above the character level, keep a stored one, and name the categories", () => {
	const extra = [
		{name: "High Boon", source: "TST", category: "EB", entries: []},
		{name: "Late Gift", source: "TST", category: "O", prerequisite: [{level: 8}], entries: []},
		{name: "Either Way", source: "TST", category: "O", prerequisite: [{level: 8}, {ability: [{str: 13}]}], entries: []},
		{name: "Class Gate", source: "TST", category: "O", prerequisite: [{level: {level: 6, class: {name: "Fighter"}}}], entries: []},
	];
	const background = {name: "Open Door", source: "TST", edition: "one", feats: [{any: 1}], entries: []};
	for (const f of extra) idx.feats.set(`${f.name}|${f.source}`.toLowerCase(), f);
	idx.backgrounds.set("open door|tst", background);
	try {
		const char = {...fighter5(), background: {key: "open door|tst"}};
		const find = (r, id) => r.choices.find(c => c.id === id);
		const values = c => c.options.map(o => o.value);
		const open = find(evaluate(char, idx), "bg:feat:0");
		assert.ok(values(open).includes("either way|tst"), "one alternative needs no level");
		assert.ok(values(open).includes("tough|tst"));
		for (const key of ["high boon|tst", "late gift|tst", "class gate|tst", "ability score improvement|tst"]) assert.ok(!values(open).includes(key), `${key} needs a higher level than 1`);
		const asi = find(evaluate(char, idx), "L4:asi");
		assert.ok(values(asi).includes("ability score improvement|tst"), "level 4 is enough at level 4");
		assert.ok(!values(asi).includes("late gift|tst"));
		assert.equal(asi.params.categories, "General, Origin, Fighting Style");
		// A stored answer stays, so that nothing disappears without a word. The sheet warns about it.
		const kept = evaluate({...char, choices: {...char.choices, "bg:feat:0": "late gift|tst"}}, idx);
		assert.equal(find(kept, "bg:feat:0").value, "late gift|tst");
		assert.ok(kept.warnings.some(w => w.key === "warn.featPrereq"));
	} finally {
		for (const f of extra) idx.feats.delete(`${f.name}|${f.source}`.toLowerCase());
		idx.backgrounds.delete("open door|tst");
	}
});

test("feat prerequisites: the sheet and the random character use one check", () => {
	const NEEDS = {
		elf: [{race: [{name: "elf"}]}], orc: [{race: [{name: "orc"}, {name: "elf"}]}], half: [{race: [{name: "half-elf"}]}], small: [{race: [{name: "small race", displayEntry: "a Small race"}]}],
		spell: [{spellcasting: true}], armor: [{proficiency: [{armor: "heavy"}]}], strong: [{ability: [{str: 13}]}], unknown: [{campaign: ["Test"]}], nameless: [{race: [{displayEntry: "a test"}]}],
	};
	const race = (name, more = {}) => ({name, source: "TST", size: ["M"], speed: 30, entries: [], ...more});
	const RACES = {
		human: race("Human"), elf: race("Elf (High)"), lineage: race("Elf; Wood Elf Lineage"), sea: race("Sea Elf"), tagged: race("Deepfolk", {creatureTypeTags: ["elf"]}),
		half: race("Half-Elf"), shelf: race("Shelfling", {creatureTypeTags: {odd: "elf"}}), tiny: race("Pebble", {size: ["S"]}), caster: race("Sparkling", {additionalSpells: [{known: {_: ["spark|tst"]}}]}),
	};
	const own = {...idx, races: new Map(idx.races), feats: new Map(idx.feats)};
	for (const [key, ent] of Object.entries(RACES)) own.races.set(`${key}|tst`, ent);
	for (const [key, prerequisite] of Object.entries(NEEDS)) own.feats.set(`${key}|ts1`, {name: key, source: "TS1", category: "O", prerequisite, entries: []});
	const met = (species, feat, more = {}) => {
		const char = {...newCharacter({ruleset: "2014", name: "A"}), species: {key: `${species}|tst`}, levels: [{class: "fighter|tst", hp: null}], pools: {"extra:feats": [`${feat}|ts1`]}, ...more};
		const r = evaluate(char, own);
		assert.ok(r.features.some(f => f.name === feat), `${species} has the feat ${feat}`);
		const warned = r.warnings.some(w => w.key === "warn.featPrereq" && w.params.feat === feat);
		assert.equal(prereqMetBySheet(NEEDS[feat], r.sheet, 1), !warned, `${species}, ${feat}: both answers`);
		return !warned;
	};
	const table = {elf: ["elf", "lineage", "sea", "tagged"], orc: ["elf"], half: ["half"], small: ["tiny"], spell: ["caster"], unknown: Object.keys(RACES), nameless: Object.keys(RACES)};
	for (const [feat, fits] of Object.entries(table)) {
		for (const species of Object.keys(RACES)) if (feat !== "orc" || species === "elf" || species === "human") assert.equal(met(species, feat), fits.includes(species), `${species}, ${feat}`);
	}
	assert.equal(met("caster", "spell", {ruleset: "2024"}), false, "2024 needs the Spellcasting feature");
	assert.equal(met("human", "spell", {ruleset: "2024", levels: [{class: "wizard|tst", hp: null}]}), true);
	assert.equal(met("human", "strong", {abilities: {method: "manual", base: {str: 15, dex: 10, con: 10, int: 10, wis: 10, cha: 10}}}), true);
	assert.equal(met("human", "strong", {abilities: {method: "manual", base: {str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10}}}), false);
});

test("weapon mastery offers kinds of weapons: no silvered copies, no blocked sources", () => {
	const sword = idx.baseitems.get("longsword|tst");
	const extra = [
		{...sword, name: "Longsword, Silver", source: "BRW"},
		{...sword, name: "Longsword (Wooden Blade)", source: "BRW", dmg1: "1d6"},
		{...sword, name: "Longsword, Hooked", source: "BRW", mastery: ["Nick|TST"]},
		{...sword, name: "Shut Out Blade", source: "NOPE"},
	];
	const keyOf = w => `${w.name}|${w.source}`.toLowerCase();
	for (const w of extra) idx.baseitems.set(keyOf(w), w);
	try {
		const sourcePolicy = {mode: "blacklist", list: ["NOPE"]};
		const offered = char => evaluate(char, idx, {sourcePolicy}).pools.find(x => x.id === "mastery").options.map(o => o.value);
		const options = offered(fighter5());
		assert.ok(options.includes("longsword|tst") && options.includes("longsword, hooked|brw"), "another mastery is another kind");
		for (const key of ["longsword, silver|brw", "longsword (wooden blade)|brw", "shut out blade|nope"]) assert.ok(!options.includes(key), key);
		// An answer from before stays in the list, so that nothing disappears without a word.
		const old = {...fighter5(), pools: {mastery: ["longsword, silver|brw", "dagger|tst"]}};
		assert.ok(offered(old).includes("longsword, silver|brw"));
		// The mastery counts for every weapon of the kind, whichever of them was chosen.
		const carried = (char, ref) => evaluate({...char, inventory: [{id: "x", ref, qty: 1, equipped: true}]}, idx, {sourcePolicy}).sheet.attacks.find(a => a.ref === ref)?.mastery;
		assert.deepEqual(carried(fighter5(), "longsword, silver|brw"), ["Sap"]);
		assert.deepEqual(carried(old, "longsword|tst"), ["Sap"]);
		assert.deepEqual(carried(fighter5(), "longsword, hooked|brw"), []);
	} finally {
		for (const w of extra) idx.baseitems.delete(keyOf(w));
	}
});


test("2014: exhaustion 4 halves the hit point maximum, and the sheet also knows the whole one", () => {
	const hp = exhaustion => evaluate({...newCharacter({ruleset: "2014"}), abilities: {method: "manual", base: {str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10}}, levels: Array.from({length: 4}, () => ({class: "fighter|tst", hp: null})), state: {...newState(), exhaustion}}, idx).sheet.hp;
	const whole = hp(3).max;
	assert.deepEqual([hp(3).whole, hp(4).max, hp(4).whole], [whole, Math.floor(whole / 2), whole]);
});

test("a level gives at least 1 hit point, also with a very low Constitution", () => {
	const max = con => evaluate({...newCharacter({ruleset: "2024", name: "Frail"}), abilities: {method: "manual", base: {str: 10, dex: 10, con, int: 15, wis: 10, cha: 10}}, levels: [{class: "wizard|tst", hp: null}, {class: "wizard|tst", hp: 2}, {class: "wizard|tst", hp: 6}]}, idx).sheet.hp.max;
	assert.deepEqual([max(10), max(3)], [6 + 2 + 6, 2 + 1 + 2], "the modifier is -4: the second level would give -2");
});
