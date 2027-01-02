// The action list: which texts give an action, a bonus action or a reaction, and what the player changes by hand.
import {test} from "node:test";
import assert from "node:assert/strict";
import {actionChoices, actionItems, actionList, addAction, attackRows, featureActions, featureId, hideAction, rowResources, setAction, showAction, spellActions, spellValues, splitStandard, splitTimed, standardActions, typesOfText} from "../../shared/engine/actions.js";
import {newCharacter, validateCharacter} from "../../shared/character.js";
import {conditionTone} from "../../shared/engine/conditions.js";
import {effectTone} from "../../shared/engine/roll-mods.js";

const feature = (name, entries, extra = {}) => ({name, source: "TST", entries, origin: {type: "feat", name}, ...extra});
const brief = rows => rows.map(r => [r.type, r.name, r.from]);

test("the phrases of both editions give their type", () => {
	const cases = [
		["As a {@variantrule Bonus Action|XPHB}, you study the target.", ["bonus"]],
		["On your turn, you can use a bonus action to move.", ["bonus"]],
		["You can take a Bonus Action to take the Dash action.", ["bonus"]],
		["You can end it with a bonus action.", ["bonus"]],
		["As a Magic action, you present your symbol.", ["action"]],
		["You can use your action to become unseen.", ["action"]],
		["As an action, you touch a creature.", ["action"]],
		["You can take a {@variantrule Reaction|XPHB} to halve the damage.", ["reaction"]],
		["When a creature misses you, you can use your reaction to strike it.", ["reaction"]],
		["When a creature leaves, you can make an Opportunity Attack against it.", ["reaction"]],
		["As an action, you mark a creature. As a bonus action, you move the mark.", ["action", "bonus"]],
		["Opening the box requires you to use an action.", ["action"]],
		["If you take a Magic action to throw the figurine, it becomes a fox.", ["action"]],
		["When you wind its crank as a Magic action, a tune plays.", ["action"]],
		["You can use an action or a bonus action to fold the boat.", ["action", "bonus"]],
		["A creature that holds the banner can use a bonus action to wave it.", ["bonus"]],
		["You have darkvision.", []],
	];
	for (const [text, types] of cases) assert.deepEqual(typesOfText(text), types, text);
});

test("a phrase that gives no use of its own does not count", () => {
	const none = [
		// Changes an action that something else gives.
		"When you take a Bonus Action to activate it, you also gain 5 temporary hit points.",
		"If you use your action to cast a spell, the range doubles.",
		"Whenever you activate your Test Wind with a Bonus Action, nobody can stop you.",
		// Forbids it.
		"You can't take a reaction until the start of your next turn.",
		"You move there without using your reaction.",
		// Somebody else acts.
		"The target can use an action to repeat the save.",
		"A creature wearing the boots can take a bonus action to jump.",
		"The creature can use its reaction to add the die.",
		// Names the action without giving a use.
		"This counts as part of the Attack action.",
		"It has a casting time of a bonus action.",
	];
	for (const text of none) assert.deepEqual(typesOfText(text), [], text);
	// The other creature stands in an earlier part of the sentence, so the character acts.
	assert.deepEqual(typesOfText("When a creature you can see attacks you, you can take a Reaction to impose Disadvantage."), ["reaction"]);
	assert.deepEqual(typesOfText("While a creature is grappled by you, you can use your bonus action to squeeze it."), ["bonus"]);
	assert.deepEqual(typesOfText("When the lamp starts to glow and as a Bonus Action on your later turns, you can shoot."), ["bonus"]);
});

test("a named part gives its own row, and the feature a row for its own text", () => {
	const rows = featureActions([
		feature("Gift Test", [{type: "entries", name: "Aim Test.", entries: ["As a Bonus Action, you aim."]}, {type: "entries", name: "Path Test", entries: ["You know the way."]}]),
		feature("Focus Test", ["You have points.", {type: "list", style: "list-hang-notitle", items: [
			{type: "item", name: "Flurry Test", entry: "You can strike twice as a Bonus Action."},
			{type: "item", name: "Guard Test", entries: ["You can take a Reaction to block."]},
		]}]),
		feature("Rage Test", ["You can enter it as a Bonus Action.", {type: "entries", name: "Rage Test", entries: ["As a Bonus Action, you roar."]}]),
		// "Duration" and "Using …" say nothing on their own, so the row has the name of the feature.
		feature("Fury Test", ["You rage.", {type: "entries", name: "Duration.", entries: ["Take a Bonus Action to extend it."]}]),
		feature("Song Test", [{type: "entries", name: "Using Song Test", entries: ["As a Bonus Action, you sing."]}]),
	]);
	assert.deepEqual(brief(rows), [
		["bonus", "Aim Test", "Gift Test"],
		["bonus", "Flurry Test", "Focus Test"],
		["reaction", "Guard Test", "Focus Test"],
		// A part with the name of its feature is the feature.
		["bonus", "Rage Test", null],
		["bonus", "Fury Test", null],
		["bonus", "Song Test", null],
	]);
	assert.deepEqual(rows[0].entries, ["As a Bonus Action, you aim."], "a part opens its own text");
});

test("tables, sidebars and unchosen options give no row, and a reference is followed where nothing else lists it", () => {
	const entries = [
		{type: "table", rows: [["1", "As a bonus action, you glow."]]},
		{type: "inset", name: "Aside", entries: ["As an action, a reader nods."]},
		{type: "options", count: 1, entries: [{type: "refClassFeature", classFeature: "Option Test|Cls|TST|1"}]},
		{type: "refClassFeature", classFeature: "Turn Test|Cls|TST|2"},
		{type: "refOptionalfeature", optionalfeature: "Trick Test|TST"},
	];
	const asked = [];
	const rows = featureActions([feature("Divinity Test", entries)], ref => {
		asked.push(ref.classFeature);
		return {name: "Turn Test", entries: ["As an action, you turn them."]};
	});
	assert.deepEqual(asked, ["Turn Test|Cls|TST|2"]);
	assert.deepEqual(brief(rows), [["action", "Turn Test", "Divinity Test"]]);
	assert.deepEqual(featureActions([feature("Divinity Test", entries)]), []);
});

test("broken and very deep data gives no error and no row", () => {
	let deep = ["As an action, you dig."];
	for (let i = 0; i < 30; i++) deep = [{type: "entries", entries: deep}];
	assert.deepEqual(featureActions([null, {}, {name: "No Text"}, feature("Odd", [null, 7, {type: "entries"}, {name: "x"}]), feature("Deep", deep)]), []);
	assert.deepEqual(typesOfText(`${"a creature ".repeat(5000)}can use your action to wait`), []);
});

test("the player hides rows, adds features by hand and takes both back", () => {
	const features = [feature("Aim Test", ["As a bonus action, you aim."]), feature("Surge Test", ["You can act once more."])];
	let char = newCharacter({ruleset: "2024", name: "Hand"});
	const list = () => actionList(features, validateCharacter(char).actionList);
	assert.deepEqual(brief(list().rows), [["bonus", "Aim Test", null]]);

	char = hideAction(char, list().rows[0]);
	assert.deepEqual([list().rows, brief(list().more)], [[], [["bonus", "Aim Test", null]]]);
	char = showAction(char, list().more[0]);
	assert.equal(list().rows.length, 1);
	assert.equal("actionList" in char, false, "no change, no field");

	char = addAction(char, "surge test|tst|", "other");
	char = addAction(char, "surge test|tst|", "other");
	assert.deepEqual(list().rows.map(r => [r.type, r.name, r.manual]), [["bonus", "Aim Test", false], ["other", "Surge Test", true]]);
	char = hideAction(char, list().rows[1]);
	assert.equal("actionList" in char, false);

	// By hand to a type that the text gives already: no second row.
	char = addAction(char, "aim test|tst|", "bonus");
	assert.equal(list().rows.length, 1);
	// A feature that the character no longer has gives no row.
	char = addAction(char, "gone|tst|", "action");
	assert.equal(list().rows.length, 1);
});

test("the dialog: one list of everything, and a line goes in, out and to another group", () => {
	const features = [feature("Aim Test", ["As a bonus action, you aim."]), feature("Surge Test", ["You can act once more."]), feature("Two Test", ["As an action, you dig. As a reaction, you duck."]), feature("Surge Test", ["Again."]), feature("Axe Test", [], {origin: {type: "item", name: "Axe Test"}})];
	const attacks = [{id: "w1", name: "Axe Test"}];
	let char = newCharacter({ruleset: "2024", name: "Hand"});
	const lines = () => {
		const own = validateCharacter(char).actionList;
		return actionChoices({attacks, actions: actionList(features, own)}, features, own);
	};
	const show = () => lines().map(l => `${l.part} ${l.name} ${l.type}${l.on ? " on" : ""}`);
	const set = (name, type) => {
		char = setAction(char, lines().find(l => l.name === name), type);
	};
	const start = ["weapons Axe Test action on", "features Aim Test bonus on", "features Two Test action on", "features Two Test reaction on", "others Surge Test action"];
	assert.deepEqual(show(), start);
	assert.deepEqual(lines().map(l => l.types.length), [0, 4, 3, 3, 4], "a group that another row has is no choice");

	// Out and in again: the character is as before.
	for (const name of ["Axe Test", "Aim Test"]) set(name, null);
	assert.deepEqual(show().slice(0, 2), ["weapons Axe Test action", "features Aim Test bonus"]);
	set("Axe Test", "action");
	set("Aim Test", "bonus");
	assert.deepEqual([show(), "actionList" in char], [start, false]);
	set("Surge Test", "other");
	assert.ok(show().includes("features Surge Test other on"));
	set("Surge Test", "reaction");
	assert.ok(show().includes("features Surge Test reaction on") && show().length === 5);
	set("Surge Test", null);
	assert.deepEqual([show(), "actionList" in char], [start, false]);

	// A row from the text in another group. The one from the text does not count as hidden, and it comes back.
	set("Aim Test", "action");
	assert.ok(show().includes("features Aim Test action on") && show().length === 5);
	assert.deepEqual(actionList(features, char.actionList).more, []);
	set("Aim Test", "bonus");
	assert.deepEqual([show(), "actionList" in char], [start, false]);
	set("Aim Test", null);
	set("Aim Test", "other");
	assert.ok(show().includes("features Aim Test other on") && show().length === 5);
	set("Aim Test", null);
	assert.ok(show().includes("features Aim Test bonus"));
	// A line that the character has no more changes nothing.
	assert.equal(setAction(char, lines().at(-1), null), char);
});

test("the document keeps only well-formed rows of the player", () => {
	const doc = actionListInput => validateCharacter({...newCharacter({name: "Doc"}), actionList: actionListInput});
	assert.equal("actionList" in doc(undefined), false);
	assert.equal("actionList" in doc({hidden: [], added: []}), false);
	assert.deepEqual(doc({hidden: ["a|b||bonus", "a|b||bonus"], added: [{feature: "a|b|", type: "other", more: 1}], extra: true}).actionList, {hidden: ["a|b||bonus"], added: [{feature: "a|b|", type: "other"}]});
	for (const bad of ["x", [], {hidden: "x"}, {hidden: [1]}, {hidden: ["x".repeat(301)]}, {hidden: Array(301).fill("a")}, {added: [{feature: "a", type: "free"}]}, {added: [{type: "bonus"}]}, {added: Array(101).fill({feature: "a", type: "bonus"})}]) {
		assert.throws(() => doc(bad), /actionList/, JSON.stringify(bad).slice(0, 60));
	}
});

test("items count while they are in use, potions always, and an item is one row for each type", () => {
	const item = extra => ({name: "Wand Test", dataName: null, source: "TST", type: "WD", qty: 1, active: true, entries: [{type: "entries", name: "Spells", entries: ["As an action, you can wave it."]}], chargeId: "item:w", counterIds: ["item:w"], ...extra});
	const sources = actionItems([
		item({}),
		item({name: "Packed Test", active: false}),
		item({name: "Tonic Test", type: "P", active: false, chargeId: null, counterIds: [], entries: ["As a Bonus Action, you drink it."]}),
		item({name: "Empty Tonic Test", type: "P", qty: 0}),
		item({name: "Grandma's wand", dataName: "Old Wand Test"}),
	]);
	// The text of the tonic names its action, so the rule for potions adds nothing.
	assert.deepEqual(brief(featureActions(sources)), [["action", "Wand Test", null], ["bonus", "Tonic Test", null], ["action", "Grandma's wand", null]]);
	// The own name of an item does not change what the player hid or added.
	assert.equal(featureActions(sources)[2].featureId, "old wand test|tst|item");
	const counters = ["w", "v"].map(id => ({id: `item:${id}`, name: "Wand Test", origin: {type: "item"}}));
	assert.deepEqual(rowResources(featureActions(sources)[0], counters), ["item:w"]);
	// Two equal items are one row with the counters of both, also in a row that the player added.
	const pair = actionItems([item({entries: ["It hums."]}), item({entries: ["It hums."], counterIds: ["item:v"]})]);
	const added = actionList(pair, {added: [{feature: featureId(pair[0]), type: "bonus"}]}).rows;
	assert.deepEqual(added.map(r => rowResources(r, counters)), [["item:w", "item:v"]]);
	assert.deepEqual(featureActions(actionItems([item({}), item({counterIds: ["item:v"]})])).map(r => rowResources(r, counters)), [["item:w", "item:v"]]);
});

test("a potion that says nothing costs what the rules of the ruleset say, and an oil does not", () => {
	const potion = (name, entries = ["You feel better."]) => ({name, source: "TST", type: "P", qty: 1, active: false, entries});
	const rows = (ruleset, ...items) => featureActions(actionItems(items, ruleset)).map(r => [r.type, r.name]);
	assert.deepEqual(rows("2024", potion("Potion of Test")), [["bonus", "Potion of Test"]]);
	assert.deepEqual(rows("2014", potion("Potion of Test")), [["action", "Potion of Test"]]);
	assert.deepEqual(rows("2014", potion("Potion of Haste Test", ["As a bonus action, you sip it."])), [["bonus", "Potion of Haste Test"]], "the text of the potion comes first");
	assert.deepEqual(rows("2024", potion("Oil of Test")), []);
});

test("the standard actions come from the core book of the ruleset", () => {
	const action = (name, source, ...units) => ({name, source, time: units.map(unit => ({number: 1, unit})), entries: ["x"]});
	const data = [action("Walk Test", "XPHB", "action"), action("Old Walk Test", "PHB", "action"), action("Swat Test", "XPHB", "reaction"), action("Free Test", "XPHB"), {name: "Loose Test", source: "XPHB", time: ["Varies"]}, action("Other Test", "TST", "bonus"), null];
	assert.deepEqual(standardActions(data, "2024").map(r => [r.type, r.name]), [["reaction", "Swat Test"], ["action", "Walk Test"]]);
	assert.deepEqual(standardActions(data, "2014").map(r => r.name), ["Old Walk Test"]);
	assert.deepEqual(standardActions(undefined, "2024"), []);
});

test("a row shows the counter of its own uses, or of the pool that it spends from", () => {
	const resources = [
		{id: "rage", name: "Rages", origin: {type: "class", name: "Brute"}},
		{id: "focus", name: "Focus Points", origin: {type: "class", name: "Brute"}},
		{id: "dice", name: "Superiority Dice", origin: {type: "class", name: "Combat Test"}},
		{id: "hands", name: "Healing Test (pool)", origin: {type: "class", name: "Healing Test"}},
		{id: "shape", name: "Channel Divinity", origin: {type: "class", name: "Cleric"}},
		{id: "own", name: "Brute", origin: {type: "custom"}},
	];
	const of = (name, text, from = null) => rowResources({name, from, entries: [text], origin: {type: "class", name: "Brute"}}, resources);
	assert.deepEqual(of("Rage", "As a bonus action, you rage."), ["rage"]);
	assert.deepEqual(of("Flurry Test", "You can expend 1 {@variantrule Focus Point|XPHB} to strike as a bonus action."), ["focus"]);
	assert.deepEqual(of("Push Test", "As a bonus action, you can expend one Superiority Die."), ["dice"]);
	assert.deepEqual(of("Combat Test", "As a bonus action, you ready."), ["dice"]);
	assert.deepEqual(of("Healing Test", "As a bonus action, you heal."), ["hands"]);
	assert.deepEqual(of("Spark Test", "As an action, you shine.", "Channel Divinity"), ["shape"]);
	// A pool that the text only names is not spent.
	assert.deepEqual(of("Calm Test", "As a bonus action, you rest. You regain all Focus Points later."), []);
});

test("spells that cost an action, a bonus action or a reaction give their own rows", () => {
	const spell = (name, level, unit, extra = {}) => [`${name.toLowerCase()}|tst`, {name, source: "TST", level, time: [{number: 1, unit, ...extra}], miscTags: ["HL"], entries: ["Test."]}];
	const idx = {spells: new Map([spell("Quick Test", 1, "bonus"), spell("Slow Test", 1, "action"), spell("Shield Test", 1, "reaction", {condition: "which you take when {@i hit}"}), spell("Blink Test", 0, "bonus")])};
	const block = {classKey: "mage|tst", className: "Mage", ability: "int", dc: 12, attack: 4, grants: [{key: "quick test|tst", kind: "innate", origin: {type: "species", name: "Elf Test"}, uses: {per: "daily"}, counterId: "res:spell:quick-test-tst"}]};
	const result = {sheet: {spellcasting: {classes: [block], other: [], itemSpells: []}}, pools: [{id: "spells:mage|tst:cantrips", value: ["blink test|tst"]}, {id: "spells:mage|tst:prepared", value: ["quick test|tst", "slow test|tst", "shield test|tst"]}]};
	const rows = spellActions(result, idx);
	assert.deepEqual(rows.map(r => [r.type, r.name, r.origin.name, r.spell.level]), [["bonus", "Blink Test", "Mage", 0], ["bonus", "Quick Test", "Mage", 1], ["bonus", "Quick Test", "Elf Test", 1], ["reaction", "Shield Test", "Mage", 1], ["action", "Slow Test", "Mage", 1]]);
	assert.equal(rows[3].spell.when, "which you take when hit");
	assert.deepEqual(rowResources(rows[0], []), []);

	// Two classes with one spell have two rows, because their numbers differ. The first one keeps the id that a hidden row has.
	const second = {...block, classKey: "sage|tst", className: "Sage", dc: 15, attack: 7, grants: []};
	const two = spellActions({sheet: {spellcasting: {classes: [block, second], other: [], itemSpells: []}}, pools: [...result.pools, {id: "spells:sage|tst:prepared", value: ["slow test|tst", "quick test|tst"]}]}, idx);
	assert.deepEqual(two.filter(r => r.name === "Slow Test").map(r => [r.id, r.origin.name, r.spell.classKey]), [["spell:slow test|tst|||action", "Mage", "mage|tst"], ["spell:slow test|tst|||action|sage|tst", "Sage", "sage|tst"]]);
	assert.equal(new Set(two.map(r => r.id)).size, two.length);

	// A spell of an item has a row too, beside the row that the text of the item gives.
	const withRod = spellActions({...result, sheet: {spellcasting: {classes: [block], other: [], itemSpells: [{key: "slow test|tst", origin: {type: "item", name: "Rod Test", entryId: "r"}, usage: {id: "charge", count: 1}}]}}}, idx);
	const fromRod = list => list.filter(r => r.name === "Slow Test").map(r => [r.type, r.origin.name]);
	assert.deepEqual(fromRod(withRod), [["action", "Mage"], ["action", "Rod Test"]]);
	// Its row counts the charges of the item, and a free use of a granted spell counts in its own row.
	const counters = [{id: "item:r", name: "Rod Test", origin: {type: "item", name: "Rod Test"}}, {id: "res:spell:quick-test-tst", name: "Quick Test", origin: {type: "species", name: "Elf Test"}}];
	assert.deepEqual(rowResources(withRod.find(r => r.origin.name === "Rod Test"), counters), ["item:r"]);
	assert.deepEqual(withRod.filter(r => r.name === "Quick Test").map(r => rowResources(r, counters)), [[], ["res:spell:quick-test-tst"]]);
	const rod = text => actionItems([{name: "Rod Test", source: "TST", type: "RD", qty: 1, active: true, entries: [text]}]);
	assert.deepEqual(fromRod(actionList(rod("As an action, you wave it."), null, null, withRod).rows), [["action", "Mage"], ["action", "Rod Test"]]);
	// A spell that the player took out stays out.
	const list = actionList([], {hidden: [rows[1].id]}, null, rows);
	assert.deepEqual([list.rows.length, list.more.map(r => r.name)], [4, ["Quick Test"]]);
});

test("a spell row has the attack or the save, and the dice at the lowest level", () => {
	const make = (level, more) => ({name: "Test", source: "TST", level, entries: [], ...more});
	const row = {ability: "int", dc: 14, attack: 6};
	const values = (spell, listRow = row, characterLevel = 5) => spellValues(spell, listRow, {characterLevel, mod: {int: 3}});
	const bolt = values(make(0, {spellAttack: ["R"], damageInflict: ["fire"], entries: ["It takes {@damage 1d10} fire damage."], scalingLevelDice: {label: "fire damage", scaling: {1: "1d10", 5: "2d10"}}}));
	assert.deepEqual([bolt.attack, bolt.save, bolt.rolls.map(r => [r.expression, r.type]), bolt.cast, bolt.row], [6, null, [["2d10", "fire"]], false, true]);
	const blast = values(make(3, {savingThrow: ["dexterity", "nonsense"], entries: ["It takes {@damage 8d6} fire damage."], entriesHigherLevel: ["{@scaledamage 8d6|3-9|1d6}"]}));
	assert.deepEqual([blast.attack, blast.save, blast.rolls.map(r => r.expression), blast.cast], [null, {abilities: ["dex"], dc: 14}, ["8d6"], true], "a spell with a level opens the dialog");
	assert.deepEqual(values(make(3, {savingThrow: ["dexterity"], entries: ["{@damage 8d6}"], entriesHigherLevel: ["{@scaledamage 8d6|3-9|1d6}"]}), {...row, castLevel: 5}).rolls.map(r => r.expression), ["10d6"], "an item with a fixed level");
	assert.deepEqual(values(make(1, {entries: ["It regains {@dice 2d8} plus your spellcasting ability modifier."]})).rolls.map(r => [r.kind, r.expression]), [["heal", "2d8+3"]]);
	// Without dice, the data says what the spell does. The dice of a bonus are no damage.
	assert.deepEqual([values(make(6, {miscTags: ["HL"]})).kinds, values(make(6, {miscTags: ["HL"]})).row], [["heal"], true]);
	assert.equal(values(make(1, {entries: ["It adds {@dice 1d4} to a roll."]})).row, false);
	// A cantrip that costs a charge of its item needs the dialog too, and a dice bonus stays a text.
	const wand = values(make(0, {spellAttack: ["R"]}), {...row, attackDice: "3+1d6", charges: [{id: "item:w", count: 1}]});
	assert.deepEqual([wand.attack, wand.cast], ["3+1d6", true]);
	assert.equal(values(make(2, {spellAttack: ["R"]}), {ability: null, dc: null, attack: null}).row, false, "no number, no row");
	for (const bad of [{savingThrow: "dexterity", damageInflict: "fire", miscTags: 5}, {savingThrow: [null, 3], damageInflict: [{}]}]) assert.equal(values(make(1, bad)).row, false);
});

test("the player hides a weapon in the list only, and gets it back", () => {
	const attacks = [{id: "w1", name: "Axe Test"}, {id: "unarmed", name: "Unarmed Strike"}];
	const row = attackRows(attacks, undefined).rows[0];
	const char = hideAction(newCharacter({name: "Hider"}), row);
	assert.deepEqual(validateCharacter(char).actionList, {hidden: ["attack:w1"], added: []});
	const list = attackRows(attacks, char.actionList);
	assert.deepEqual([list.rows.map(r => r.name), list.more.map(r => [r.name, r.type])], [["Unarmed Strike"], [["Axe Test", "action"]]]);
	assert.equal(attackRows(attacks, showAction(char, row).actionList).rows.length, 2);
});

test("the common standard actions show, and the others wait behind a button", () => {
	const list = names => names.map(name => ({name}));
	const split = (names, has) => {
		const {common, more} = splitStandard(list(names), has);
		return [common.map(a => a.name), more.map(a => a.name)];
	};
	const all = ["Attack", "Dash", "Dodge", "Influence", "Magic", "Study", "Utilize"];
	assert.deepEqual(split(all), [["Dash", "Dodge"], ["Attack", "Influence", "Magic", "Study", "Utilize"]]);
	assert.deepEqual(split(all, {weapons: true, spells: true}), [["Dash", "Dodge"], ["Influence", "Study", "Utilize"]]);
	assert.deepEqual(split(["Dash", "Study", "Utilize"]), [["Dash", "Study", "Utilize"], []], "a button for two is no help");
	assert.deepEqual(split(["Swat Test", "A", "B", "C"]), [["Swat Test", "A", "B", "C"], []], "without a common one, all show");
});

test("a small spell stands below the list until the player puts it into the main list", () => {
	const small = {id: "spell:sense|tst|||action", featureId: "spell:sense|tst", type: "action", name: "Sense Test", spell: {level: 1}, small: true};
	const big = {...small, id: "spell:burn|tst|||action", featureId: "spell:burn|tst", name: "Burn Test", small: false};
	let char = newCharacter({ruleset: "2024", name: "Hand"});
	const list = () => {
		const {rows, more} = actionList([], validateCharacter(char).actionList, null, [small, big]);
		return [rows.map(r => r.name), more.map(r => r.name)];
	};
	assert.deepEqual(list(), [["Burn Test"], ["Sense Test"]]);
	char = showAction(char, small);
	assert.deepEqual(validateCharacter(char).actionList, {hidden: [], added: [], shown: [small.id]});
	assert.deepEqual(list(), [["Sense Test", "Burn Test"], []]);
	char = hideAction(char, big);
	assert.deepEqual(list(), [["Sense Test"], ["Burn Test"]]);
	// Adding a feature by hand keeps it.
	assert.deepEqual(addAction(char, "x|tst|", "other").actionList.shown, [small.id]);
	char = showAction(hideAction(char, small), big);
	assert.deepEqual([list(), "actionList" in char], [[["Burn Test"], ["Sense Test"]], false]);
	assert.throws(() => validateCharacter({...char, actionList: {shown: [7]}}), /shown/);
});

test("an effect and a condition are good, bad or neither for the character", () => {
	assert.equal(effectTone([{target: "attack", dice: "1d4"}, {target: "ac", value: 2}]), "good");
	assert.equal(effectTone([{target: "attack", dice: "-1d4"}, {target: "save", mode: "disadvantage"}]), "bad");
	assert.equal(effectTone([{target: "ac", value: 2}, {target: "speed", value: -10}]), "neutral");
	const tones = keys => keys.map(key => conditionTone(key, "2024"));
	assert.deepEqual(tones(["blinded|xphb", "charmed|xphb", "grappled|xphb", "invisible|xphb", "bloodied|xphb", "moss sway|hb", "constructor|x"]), ["bad", "bad", "bad", "good", "neutral", "neutral", "neutral"]);
});

test("attacks that exist only for a time stand in a group of their own", () => {
	const row = (name, when) => ({name, attack: {when}});
	const [axe, claw, tail, fang] = [row("Axe"), row("Claw", {state: "raging"}), row("Tail", {state: "raging"}), row("Fang", {feature: "Moon"})];
	assert.deepEqual(splitTimed([axe]), {always: [axe], timed: null});
	assert.deepEqual(splitTimed([axe, claw, tail]), {always: [axe], timed: {when: {state: "raging"}, rows: [claw, tail]}});
	assert.deepEqual(splitTimed([claw, fang]), {always: [], timed: {when: null, rows: [claw, fang]}}, "two times have no common name");
});

test("the attack with a second light weapon is a bonus action, and with Nick it stays with the Attack action", () => {
	const knife = {id: "k", name: "Knife", damage: "1d4+3", offhand: "1d4", mastery: []};
	const [first, second] = attackRows([knife]).rows;
	assert.deepEqual([first.type, second.type, second.name, second.attack.damage, second.attack.offhand], ["action", "bonus", "Knife", "1d4", null]);
	assert.deepEqual(attackRows([{...knife, mastery: ["Nick"]}]).rows.map(row => row.type), ["action"]);
	const standard = [{name: "Two-Weapon Fighting", type: "bonus"}];
	assert.equal(splitStandard(standard, {secondWeapon: true}).common.length, 0, "the row says the same");
	assert.equal(splitStandard(standard).common.length, 1);
});
