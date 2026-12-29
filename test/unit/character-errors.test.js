// The errors of a character document: each message with its path, and which one comes first when a document has many.
import {test} from "node:test";
import assert from "node:assert/strict";
import {newCharacter, validateCharacter, validateState, validateSummary, ValidationError} from "../../shared/character.js";

const messageOf = fn => {
	try {
		fn();
	} catch (e) {
		assert.ok(e instanceof ValidationError, String(e.stack));
		return e.message;
	}
	return "no error";
};
const many = (n, make) => Array.from({length: n}, (_, i) => make(i));
const keys = (n, value) => Object.fromEntries(many(n, i => [`k${i}`, value]));
const errorOf = fields => messageOf(() => validateCharacter({...newCharacter({name: "Test"}), ...fields}));

const item = more => ({id: "i", ref: "rope|tst", ...more});
const companion = more => ({id: "c", monster: "wolf|tst", ...more});
const effect = more => ({id: "e", name: "Bless", changes: [{target: "ac", value: 1}], ...more});
const defense = more => ({id: "d", kind: "resist", value: "fire", ...more});
const note = more => ({id: "n", date: "", title: "", text: "", ...more});
const resource = more => ({id: "r", name: "Luck", max: 1, ...more});
const modifier = more => ({id: "m", target: "ac", value: 1, ...more});

/** One bad document for each part, in the order in which the check looks at the parts. */
const IN_ORDER = [
	[{name: "x".repeat(81)}, "longer than 80 (name)"],
	[{sourcePolicy: {mode: "x"}}, "invalid mode (sourcePolicy.mode)"],
	[{abilities: {base: {str: 31}}}, "out of range 1..30 (abilities.base.str)"],
	[{species: {key: "<"}}, "invalid key (species.key)"],
	[{background: {key: 7}}, "invalid key (background.key)"],
	[{levels: {}}, "must be an array (levels)"],
	[{subclasses: {fighter: 7}}, "invalid key (subclasses.fighter)"],
	[{choices: {a: "x".repeat(201)}}, "longer than 200 (choices.a)"],
	[{pools: {a: "x"}}, "invalid pool (pools.a)"],
	[{plan: []}, "must be an object (plan)"],
	[{copiedSpells: []}, "must be an object (copiedSpells)"],
	[{inventory: {}}, "must be an array (inventory)"],
	[{currency: {gp: -1}}, "out of range 0..1000000000 (currency.gp)"],
	[{startingGear: {}}, "invalid starting equipment record (startingGear)"],
	[{customModifiers: [{target: "x"}]}, "invalid modifier (customModifiers[0])"],
	[{customDefenses: {}}, "must be an array (customDefenses)"],
	[{favorites: many(200, String)}, "too many favorites (favorites)"],
	[{effects: {}}, "must be an array (effects)"],
	[{customResources: [null]}, "invalid resource (customResources[0])"],
	[{companions: {}}, "must be an array (companions)"],
	[{actionList: []}, "must be an object (actionList)"],
	[{details: {age: 7}}, "must be a string (details.age)"],
	[{journal: {}}, "must be an array (journal)"],
	[{portrait: "x"}, "invalid portrait (png/jpeg/webp data URL, max 350 KB) (portrait)"],
	[{state: {hp: {current: 1.5}}}, "must be an integer (state.hp.current)"],
];

test("the first bad part of a character document decides the error", () => {
	IN_ORDER.forEach(([, message], i) => {
		const rest = IN_ORDER.slice(i).map(([fields]) => fields);
		assert.equal(errorOf(Object.assign({}, ...rest)), message);
	});
	assert.equal(errorOf({}), "no error");
	for (const value of [null, [], "x"]) assert.equal(messageOf(() => validateCharacter(value)), "character must be an object");
});

test("each part of a character document names its error and the place", () => {
	const table = [
		[{name: 7}, "must be a string (name)"],
		[{sourcePolicy: {mode: "all", list: "x"}}, "invalid list (sourcePolicy.list)"],
		[{sourcePolicy: {mode: "all", list: many(301, String)}}, "invalid list (sourcePolicy.list)"],
		[{sourcePolicy: {mode: "all", list: ["a", null]}}, "required (sourcePolicy.list[1])"],
		[{abilities: {rolled: [10, 0]}}, "out of range 1..30 (abilities.rolled[1])"],
		[{abilities: {more: []}}, "must be an object (abilities.more)"],
		[{abilities: {moreRolled: {hon: 31}}}, "out of range 1..30 (abilities.moreRolled.hon)"],
		[{background: {key: null, customName: "x".repeat(81)}}, "longer than 80 (background.customName)"],

		[{levels: many(21, () => ({}))}, "too many levels (levels)"],
		[{levels: [null]}, "invalid level (levels[0])"],
		[{levels: [{class: 7, hp: 0}]}, "invalid key (levels[0].class)"],
		[{levels: [{class: "a|b", hp: 21}]}, "out of range 1..20 (levels[0].hp)"],
		[{subclasses: keys(21, "a")}, "too many subclasses (subclasses)"],
		[{subclasses: {constructor: "a"}}, "invalid key (subclasses)"],
		[{choices: keys(2001, 1)}, "too many choices (choices)"],
		[{choices: {["x".repeat(201)]: 1}}, "invalid choice id (choices)"],
		[{choices: {constructor: 1}}, "invalid choice id (choices)"],
		[{choices: {a: [[[[[1]]]]]}}, "too deep (choices.a[0][0][0][0][0])"],
		[{choices: {a: many(51, () => 1)}}, "too many values (choices.a)"],
		[{choices: {a: keys(21, 1)}}, "too many keys (choices.a)"],
		[{choices: {a: {toString: 1}}}, "invalid key (choices.a)"],
		[{choices: {a: {b: ["x".repeat(201)]}}}, "longer than 200 (choices.a.b[0])"],
		[{choices: {a: () => 1}}, "invalid value (choices.a)"],
		[{pools: keys(201, [])}, "too many pools (pools)"],
		[{pools: {prototype: []}}, "invalid pool id (pools)"],
		[{pools: {a: many(201, String)}}, "invalid pool (pools.a)"],
		[{pools: {a: ["x", 7]}}, "invalid key (pools.a[1])"],
		[{plan: {levels: {}}}, "must be an array (plan.levels)"],
		[{plan: {pools: {a: [7]}}}, "invalid key (plan.pools.a[0])"],
		[{copiedSpells: keys(21, [])}, "too many spellbooks (copiedSpells)"],
		[{copiedSpells: JSON.parse('{"__proto__": []}')}, "invalid class (copiedSpells)"],
		[{copiedSpells: {a: "x"}}, "invalid spell list (copiedSpells.a)"],
		[{copiedSpells: {a: ["b", 7]}}, "invalid key (copiedSpells.a[1])"],

		[{inventory: many(501, () => null)}, "too many items (inventory)"],
		[{inventory: [item(), null]}, "invalid item (inventory[1])"],
		[{inventory: [item({id: null, qty: -1})]}, "required (inventory[0].id)"],
		[{inventory: [item({qty: -1, notes: 7})]}, "out of range 0..99999 (inventory[0].qty)"],
		[{inventory: [item({notes: 7, ref: 7})]}, "must be a string (inventory[0].notes)"],
		[{inventory: [item({ref: 7, name: 7})]}, "invalid key (inventory[0].ref)"],
		[{inventory: [item({name: 7, weight: "x"})]}, "must be a string (inventory[0].name)"],
		[{inventory: [item({weight: "x", spell: 7})]}, "must be a weight from 0 to 9999 (inventory[0].weight)"],
		[{inventory: [item({spell: 7})]}, "invalid key (inventory[0].spell)"],
		[{inventory: [item({variant: 7, base: 7})]}, "invalid key (inventory[0].variant)"],
		[{inventory: [item({variant: "a", base: 7})]}, "invalid key (inventory[0].base)"],
		[{inventory: [item({custom: []})]}, "invalid custom item (inventory[0].custom)"],
		[{inventory: [item({custom: {name: 7, description: 7}})]}, "must be a string (inventory[0].custom.name)"],
		[{inventory: [item({custom: {description: 7, weight: 1e9}})]}, "must be a string (inventory[0].custom.description)"],
		[{inventory: [item({custom: {weight: 1e9, rules: 7}})]}, "must be a weight from 0 to 9999 (inventory[0].custom.weight)"],
		[{startingGear: {ids: many(501, String)}}, "invalid starting equipment record (startingGear)"],
		[{startingGear: {ids: ["a", null]}}, "required (startingGear.ids[1])"],
		[{startingGear: {ids: [], cp: -1}}, "out of range 0..1000000000 (startingGear.cp)"],

		[{customModifiers: {}}, "must be an array (customModifiers)"],
		[{customModifiers: many(101, modifier)}, "too many modifiers (customModifiers)"],
		[{customModifiers: [modifier({id: null, value: 100})]}, "required (customModifiers[0].id)"],
		[{customModifiers: [modifier({value: 100, note: 7})]}, "out of range -99..99 (customModifiers[0].value)"],
		[{customModifiers: [modifier({note: 7})]}, "must be a string (customModifiers[0].note)"],
		[{customDefenses: many(61, defense)}, "too many resistances and immunities (customDefenses)"],
		[{customDefenses: [null]}, "invalid resistance or immunity (customDefenses[0])"],
		[{customDefenses: [defense({id: "?", value: "x"})]}, "invalid id (customDefenses[0].id)"],
		[{customDefenses: [defense({value: "x", note: 7})]}, "unknown damage type or condition (customDefenses[0])"],
		[{customDefenses: [defense({note: 7})]}, "must be a string (customDefenses[0].note)"],
		[{customDefenses: [defense(), defense()]}, "duplicate id (customDefenses)"],
		[{effects: many(41, effect)}, "too many effects (effects)"],
		[{effects: [null]}, "invalid effect (effects[0])"],
		[{effects: [effect({id: "?", name: 7})]}, "invalid id (effects[0].id)"],
		[{effects: [effect({name: 7, changes: []})]}, "must be a string (effects[0].name)"],
		[{effects: [effect({changes: []})]}, "needs 1 to 12 changes (effects[0].changes)"],
		[{effects: [effect({changes: [{target: "x"}]})]}, "invalid target (effects[0].changes[0])"],
		[{effects: [effect({changes: [{target: "ac", dice: "1d4"}]})]}, "invalid dice (effects[0].changes[0])"],
		[{effects: [effect({changes: [{target: "damage", mode: "advantage"}]})]}, "invalid roll mode (effects[0].changes[0])"],
		[{effects: [effect({changes: [{target: "ac", value: 100}]})]}, "out of range -99..99 (effects[0].changes[0].value)"],
		[{effects: [effect(), effect()]}, "duplicate id (effects)"],
		[{customResources: {}}, "must be an array (customResources)"],
		[{customResources: many(51, resource)}, "too many resources (customResources)"],
		[{customResources: [resource({id: null, name: 7})]}, "required (customResources[0].id)"],
		[{customResources: [resource({name: 7, max: 0})]}, "must be a string (customResources[0].name)"],
		[{customResources: [resource({max: 0})]}, "out of range 1..999 (customResources[0].max)"],

		[{companions: many(13, companion)}, "too many companions (companions)"],
		[{companions: [null]}, "invalid companion (companions[0])"],
		[{companions: [companion({id: 7})]}, "must be a string (companions[0].id)"],
		[{companions: [companion({id: "valueOf"})]}, "invalid id (companions[0].id)"],
		[{companions: [companion(), companion({monster: null})]}, "duplicate id (companions[1].id)"],
		[{companions: [companion({monster: null, name: 7})]}, "required (companions[0].monster)"],
		[{companions: [companion({monster: "<"})]}, "invalid key (companions[0].monster)"],
		[{companions: [companion({name: 7, hpMax: -1})]}, "must be a string (companions[0].name)"],
		[{companions: [companion({hpMax: -1, notes: 7})]}, "out of range 0..9999 (companions[0].hpMax)"],
		[{companions: [companion({notes: 7})]}, "must be a string (companions[0].notes)"],
		[{actionList: {hidden: {}, shown: {}, added: {}}}, "must be an array (actionList.hidden)"],
		[{actionList: {hidden: many(301, String)}}, "too many entries (actionList.hidden)"],
		[{actionList: {shown: ["a", null], added: {}}}, "required (actionList.shown[1])"],
		[{actionList: {added: [{type: "x"}]}}, "invalid action (actionList.added[0])"],
		[{actionList: {added: [{type: "action", feature: 7}]}}, "must be a string (actionList.added[0].feature)"],
		[{details: {age: "x".repeat(501)}}, "longer than 500 (details.age)"],
		[{details: {backstory: "x".repeat(20001)}}, "longer than 20000 (details.backstory)"],
		[{journal: many(201, note)}, "too many entries (journal)"],
		[{journal: [null]}, "invalid entry (journal[0])"],
		[{journal: [note({id: "?", date: 7})]}, "invalid id (journal[0].id)"],
		[{journal: [note(), note()]}, "duplicate id (journal[1].id)"],
		[{journal: [note({date: "a\nb", title: 7})]}, "must be a string (journal[0].title)"],
		[{journal: [note({date: "a\nb", title: "a\nb"})]}, "invalid characters (journal[0].date)"],
		[{journal: many(31, i => note({id: `n${i}`, text: "x".repeat(10000)}))}, "journal longer than 300000 characters (journal)"],
		[{choices: Object.fromEntries(many(2000, i => [`k${i}`, many(3, () => "x".repeat(200))]))}, "character too large (document)"],
	];
	for (const [fields, message] of table) assert.equal(errorOf(fields), message);
});

test("each part of the play state names its error, and the first one decides", () => {
	const save = more => ({id: "s", spell: "bless|tst", damage: 5, before: {hp: {}}, after: {hp: {}}, ...more});
	const inOrder = [
		[{hp: {current: 10000}}, "out of range -999..9999 (state.hp.current)"],
		[{deathSaves: {success: 4}}, "out of range 0..3 (state.deathSaves.success)"],
		[{hitDiceUsed: {d8: 41}}, "out of range 0..40 (state.hitDiceUsed.d8)"],
		[{slotsUsed: [0, 21]}, "out of range 0..20 (state.slotsUsed[1])"],
		[{pactUsed: 11}, "out of range 0..10 (state.pactUsed)"],
		[{spellPoints: {used: -1, high: [5]}}, "out of range 6..9 (state.spellPoints.high[0])"],
		[{resourcesUsed: {a: 1000}}, "out of range 0..999 (state.resourcesUsed.a)"],
		[{modes: keys(41, "a")}, "too many modes (state.modes)"],
		[{conditions: ["prone", 7]}, "invalid key (state.conditions[1])"],
		[{exhaustion: 11}, "out of range 0..10 (state.exhaustion)"],
		[{concentration: 7}, "invalid key (state.concentration)"],
		[{xp: -1}, "out of range 0..10000000 (state.xp)"],
		[{scoreChange: {hon: 30}}, "out of range -29..29 (state.scoreChange.hon)"],
		[{activeEffects: many(41, String)}, "too many effects (state.activeEffects)"],
		[{companionHp: {a: {current: -1}}}, "out of range 0..9999 (state.companionHp.a.current)"],
		[{wildShape: []}, "invalid form (state.wildShape)"],
		[{concentrationChecks: {}}, "too many open saves (state.concentrationChecks)"],
	];
	inOrder.forEach(([, message], i) => {
		assert.equal(messageOf(() => validateState(Object.assign({}, ...inOrder.slice(i).map(([fields]) => fields)))), message);
	});
	const table = [
		[{hp: {temp: -1}}, "out of range 0..9999 (state.hp.temp)"],
		[{deathSaves: {fail: 4}}, "out of range 0..3 (state.deathSaves.fail)"],
		[{spellPoints: {used: -1}}, "out of range 0..9999 (state.spellPoints.used)"],
		[{resourcesUsed: keys(201, 1)}, "too many resources (state.resourcesUsed)"],
		[{conditions: many(31, String)}, "too many conditions (state.conditions)"],
		[{companionHp: keys(13, {})}, "too many companions (state.companionHp)"],
		[{companionHp: {a: {temp: -1}}}, "out of range 0..9999 (state.companionHp.a.temp)"],
		[{wildShape: {hpMax: -1}}, "out of range 0..9999 (state.wildShape.hpMax)"],
		[{wildShape: {form: null, name: 7}}, "required (state.wildShape.form)"],
		[{wildShape: {form: "a", name: 7}}, "must be a string (state.wildShape.name)"],
		[{concentrationChecks: [{}]}, "invalid save (state.concentrationChecks[0])"],
		[{concentrationChecks: [save({damage: 0})]}, "out of range 1..9999 (state.concentrationChecks[0].damage)"],
		[{concentrationChecks: [save({before: {}})]}, "invalid hit points (state.concentrationChecks[0].before)"],
		[{concentrationChecks: [save({after: {hp: {temp: -1}}})]}, "out of range 0..9999 (state.concentrationChecks[0].after.temp)"],
	];
	for (const [state, message] of table) assert.equal(messageOf(() => validateState(state)), message);
});

test("each part of the summary names its error", () => {
	const table = [
		[{level: 31, classes: 7}, "out of range 0..30 (summary.level)"],
		[{classes: 7, species: 7}, "must be a string (summary.classes)"],
		[{hpMax: -1, ac: -1}, "out of range 0..9999 (summary.hpMax)"],
		[{initiative: 41, speed: -1}, "out of range -20..40 (summary.initiative)"],
		[{more: {hon: 200}, pending: -1}, "out of range -99..199 (summary.more.hon)"],
		[{slots: [0, 21], pact: {level: 10}}, "out of range 0..20 (summary.slots[1])"],
		[{pact: {level: 10}}, "out of range 0..9 (summary.pact.level)"],
		[{resources: [{name: "a"}, {used: -1}]}, "out of range 0..999 (summary.resources[1].used)"],
	];
	for (const [summary, message] of table) assert.equal(messageOf(() => validateSummary(summary)), message);
	assert.equal(validateSummary([]), null);
});
