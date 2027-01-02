// The states of a feature, such as a rage: the player switches one on, and the sheet has its values. All texts are made up.
import {test} from "node:test";
import assert from "node:assert/strict";
import {runKeeper as run} from "../helpers/keeper.mjs";
import {restChanges, restState} from "../../shared/engine/rest.js";
import {setMode} from "../../shared/engine/modes.js";
import {adjustRoll} from "../../shared/engine/roll-mods.js";
import {newState, validateState} from "../../shared/character.js";

const RULESETS = ["2014", "2024"];
const named = (name, ...entries) => ({name, entries});
const withPicks = modes => ({state: {...newState(), modes}});
/** The sheet of a character with these features and picks. */
const sheet = (features, modes = {}, more = {}) => run({features, char: withPicks(modes), ...more}).sheet;
const switches = features => (sheet(features).states || []).map(({id, options, ends, rests}) => [id, options.map(o => o.value), ends, rests]);

const FROST = named("Frost Skin", "As a bonus action, you cover yourself with ice for 1 minute. During that time, you have resistance to cold damage, and your speed increases by 10 feet.",
	{type: "list", items: ["You gain a +2 bonus to AC.", "You have advantage on Strength checks and Strength saving throws.", "You are immune to the frightened condition."]});

test("a state that is off changes nothing, and one that is on gives its values, in both rules", () => {
	for (const ruleset of RULESETS) {
		const [off, on] = [{}, {"state-frost-skin": "on"}].map(modes => sheet([FROST], modes, {ruleset}));
		assert.deepEqual([off.resist, off.conditionImmune, off.rollMods, off.states[0].isOn], [[], [], [], false]);
		assert.deepEqual([on.resist, on.conditionImmune, on.states[0].isOn], [["cold"], ["frightened"], true]);
		assert.deepEqual([on.ac.value - off.ac.value, on.speed.walk - off.speed.walk], [2, 10]);
		const roll = (...tags) => adjustRoll({expression: "1d20", tags}, on.rollMods).mode;
		assert.deepEqual([roll("check", "check.str", "skill.athletics"), roll("save", "save.str"), roll("save", "save.dex")], ["advantage", "advantage", "normal"]);
	}
});

test("the sheet names what a state gives, with the numbers of the character", () => {
	const text = "For 1 minute, you gain a bonus to your AC equal to your Wisdom modifier (minimum of +1).";
	const char = {abilities: {method: "manual", base: {str: 10, dex: 10, con: 10, int: 10, wis: 16, cha: 10}}, ...withPicks({"state-calm": "on"})};
	const {states, ac} = run({features: [named("Calm", text)], char}).sheet;
	assert.deepEqual([states[0].gives, ac.value], [[{kind: "ac", value: 3}], 13]);
});

test("a feature that names the state of another one adds to its switch", () => {
	const features = [named("Rage", "While raging, you have resistance to slashing damage."), named("Cold Head", "While your Rage is active, you have immunity to the charmed condition.")];
	assert.deepEqual(switches(features), [["state-rage", [], "short", []]]);
	const on = sheet(features, {"state-rage": "on"});
	assert.deepEqual([on.resist, on.conditionImmune], [["slashing"], ["charmed"]]);
});

test("the player picks an option inside a state, and the pick counts only while the state is on", () => {
	const wild = named("Wild Rage", "When you enter your rage, choose one of the following options.",
		{type: "list", items: [{type: "item", name: "Bear", entries: ["While your Rage is active, you have resistance to cold damage."]}, {type: "item", name: "Wolf", entries: ["Your allies howl."]}]});
	const features = [named("Rage", "While raging, you have resistance to slashing damage."), wild];
	assert.deepEqual(switches(features).map(([id, options]) => [id, options]), [["state-rage", []], ["pick-wild-rage", ["bear", "wolf"]]]);
	assert.deepEqual(sheet(features, {"pick-wild-rage": "bear"}).resist, []);
	assert.deepEqual(sheet(features, {"pick-wild-rage": "bear", "state-rage": "on"}).resist, ["cold", "slashing"]);
	assert.deepEqual(sheet(features, {"pick-wild-rage": "wolf", "state-rage": "on"}).resist, ["slashing"]);
});

test("a rage adds the number of the class table to attacks with Strength and not to a bow", () => {
	const cls = {classTableGroups: [{colLabels: ["Rage Damage"], rows: Array.from({length: 20}, () => [{type: "bonus", value: 2}])}]};
	const features = [named("Rage", "While raging, you have resistance to slashing damage.")];
	const items = [
		{type: "M", weapon: true, weaponCategory: "simple", dmg1: "1d6", dmgType: "B"},
		{type: "R", weapon: true, weaponCategory: "simple", dmg1: "1d6", dmgType: "P", range: "80/320"},
	];
	const strong = {method: "manual", base: {str: 14, dex: 14, con: 10, int: 10, wis: 10, cha: 10}};
	for (const ruleset of RULESETS) {
		const damage = modes => Object.fromEntries(run({features, cls, items, ruleset, char: {abilities: strong, ...withPicks(modes)}}).sheet.attacks.map(a => [a.name, a.damage]));
		assert.deepEqual(damage({}), {"Item 0": "1d6+2", "Item 1": "1d6+2", "Unarmed Strike": "3"}, ruleset);
		assert.deepEqual(damage({"state-rage": "on"}), {"Item 0": "1d6+4", "Item 1": "1d6+2", "Unarmed Strike": "5"}, ruleset);
	}
});

test("a choice at a rest is a switch that the rest does not end", () => {
	const feature = named("Hardened", "Choose one damage type, other than Force, whenever you finish a Short or Long Rest. You have Resistance to that damage type until you choose a different one with this feature.");
	const [[id, options, ends, rests]] = switches([feature]);
	assert.deepEqual([id, options.length, options.includes("force"), ends, rests], ["state-hardened", 12, false, null, ["short", "long"]]);
	assert.deepEqual(sheet([feature], {"state-hardened": "fire"}).resist, ["fire"]);
	assert.deepEqual(sheet([feature], {"state-hardened": "lies"}).resist, [], "a value that is no option");
	const listed = named("Brew", "When you finish a long rest, you gain resistance to either acid, cold, or fire damage (your choice) until you finish your next long rest.");
	assert.deepEqual(switches([listed]), [["state-brew", ["acid", "cold", "fire"], null, ["long"]]]);
});

test("a skill of the choice of the player counts as a proficiency until the next pick", () => {
	const feature = named("Echoes", "Whenever you finish a short or long rest, you can choose one skill or tool proficiency that you lack and gain it.");
	const [off, on] = [{}, {"state-echoes": "arcana"}].map(modes => sheet([feature], modes));
	assert.deepEqual([off.skills.arcana.prof, on.skills.arcana.prof, on.skills.history.prof], [0, 1, 0]);
});

test("a table gives the options with their damage types", () => {
	const feature = named("Ward", "You have Resistance to a damage type associated with your current land choice, as shown in the table.",
		{type: "table", colLabels: ["Land", "Resistance"], rows: [["Dry", "Fire"], ["Icy", "Cold"], ["Odd", "Lies"]]});
	assert.deepEqual(switches([feature]).map(([, options]) => options), [["dry", "icy"]]);
	assert.deepEqual(sheet([feature], {"state-ward": "icy"}).resist, ["cold"]);
});

test("a rest ends a state, and the preview names it", () => {
	const {sheet: on} = run({features: [FROST], char: withPicks({"state-frost-skin": "on"})});
	const char = {ruleset: "2024", state: {...newState(), modes: {"state-frost-skin": "on"}}};
	const after = restState(char, on, "short");
	assert.equal(after.modes, undefined);
	assert.ok(restChanges(char.state, after, on).some(change => change.kind === "effect" && change.name === "Frost Skin"));
	const long = sheet([named("Marrow", "When you finish a long rest, you glow for 24 hours. During that time, you have resistance to cold damage.")], {"state-marrow": "on"});
	const state = {...newState(), modes: {"state-marrow": "on"}};
	assert.deepEqual(restState({ruleset: "2024", state}, long, "short").modes, state.modes);
});

test("a fly speed that needs a body without armor goes with worn armor", () => {
	const feature = named("Rage", "While your Rage is active, you have a Fly Speed equal to your Speed if you aren't wearing any armor.");
	const armor = [{type: "LA", ac: 11, armor: true}];
	const modes = {"state-rage": "on"};
	assert.equal(sheet([feature], modes).speed.fly, 30);
	assert.equal(sheet([feature], modes, {items: armor}).speed.fly, undefined);
});

test("what depends on more than the state, ends with the turn or is about others gives no switch", () => {
	for (const text of [
		"As a bonus action, you glow until the end of the current turn. You have resistance to cold damage until the end of this turn.",
		"When you are hit, you can use your reaction to have resistance to that damage.",
		"For 1 minute, your allies have resistance to cold damage.",
		"For 1 minute, if you are below half your hit points, you have resistance to cold damage.",
		"For 1 minute, you have advantage on saving throws against spells.",
		"For 1 minute, you glow. The target has resistance to cold damage.",
		"You have resistance to cold damage.",
		"While you aren't wearing heavy armor, your speed increases by 10 feet.",
		"To gain this benefit, you can't be blinded or deafened.",
		"While in Wild Shape, you gain a +2 bonus to AC.",
	]) assert.deepEqual(switches([named("Glow", text)]), [], text);
});

test("options that the player does not see as options never come together", () => {
	const wrapped = ["Fire", "Ice"].map((name, i) => ({type: "entries", entries: [{type: "entries", name, entries: [`You gain resistance to ${["fire", "cold"][i]} damage.`]}]}));
	const bold = ["{@b Fire.} You gain resistance to fire damage.", "{@b Ice.} You gain resistance to cold damage."];
	for (const list of [wrapped, [{type: "list", items: bold}]]) {
		assert.deepEqual(switches([named("Primal", "When you complete a long rest, choose an element to embody for the day.", ...list)]).map(([, options]) => options), [["fire", "ice"]]);
	}
});

test("a trait of a species and a feat have states too, and the play state keeps them", () => {
	const species = {entries: [{name: "Shifting", entries: ["As a bonus action, you shift for 1 minute. While shifted, you gain a +1 bonus to your AC."]}]};
	for (const ruleset of RULESETS) {
		assert.equal(sheet([], {"state-shifting": "on"}, {species, ruleset}).ac.value, sheet([], {}, {species, ruleset}).ac.value + 1, ruleset);
	}
	const state = newState();
	setMode(state, "state-shifting", "on");
	assert.deepEqual(validateState(state).modes, {"state-shifting": "on"});
});

// ---------- What counts against one target, for a kept object, and in lists without names ----------
const asList = (...items) => ({type: "list", items});
const CLUB = {type: "M", weapon: true, weaponCategory: "simple", dmg1: "1d6", dmgType: "B"};

test("a mark on one creature gives damage by the proficiency bonus and critical hits on 19, in both rules", () => {
	const mark = named("Moth Mark", "As a bonus action, you mark a creature for 1 minute. Until the mark ends, you gain the following benefits:", asList(
		"You gain a bonus to damage rolls against the marked target. The bonus equals your proficiency bonus.",
		"Any attack roll you make against the marked target is a critical hit on a roll of 19 or 20 on the d20.",
	));
	for (const ruleset of RULESETS) {
		const [off, on] = [{}, {"state-moth-mark": "on"}].map(modes => sheet([mark], modes, {ruleset, items: [CLUB]}));
		assert.deepEqual([off, on].map(({criticalFrom, attacks}) => [criticalFrom, attacks[0].damage]), [[20, "1d6"], [19, "1d6+3"]]);
		assert.deepEqual(on.attacks[0].damageParts, [{name: "Moth Mark", value: 3}], "the row names the reason");
	}
});

test("each benefit of a list without names is a switch of its own when points pay for several, in both rules", () => {
	const moth = named("Moth Flesh", "You can spend 1 or more points to change for 10 minutes. For each point you spend, you can gain one of the following benefits:", asList(
		"You gain a flying speed equal to your walking speed.",
		"You gain a swimming speed equal to twice your walking speed.",
	));
	for (const ruleset of RULESETS) {
		const {states} = sheet([moth], {}, {ruleset});
		assert.deepEqual(states.map(({name}) => name), ["Moth Flesh: Flying speed equal to your walking speed", "Moth Flesh: Swimming speed equal to twice your walking speed"]);
		const {speed} = sheet([moth], Object.fromEntries(states.map(({id}) => [id, "on"])), {ruleset});
		assert.deepEqual([speed.walk, speed.fly, speed.swim], [30, 30, 60]);
		assert.equal(sheet([moth], {[states[0].id]: "on"}, {ruleset}).speed.swim, undefined);
	}
});

test("an object that the character keeps gives one picked benefit, and no rest ends it, in both rules", () => {
	const pebble = named("Moth Pebble", "You can make a pebble. A creature gains a benefit of your choice as long as the pebble is in the creature's possession. When you create the pebble, choose the benefit from the following options:", asList(
		"Darkvision out to a range of 60 feet",
		"An increase to speed of 10 feet while the creature is unencumbered",
		"Proficiency in Constitution saving throws",
	));
	for (const ruleset of RULESETS) {
		const {states: [state], speed: before, saves} = sheet([pebble], {}, {ruleset});
		assert.deepEqual([state.options.length, saves.con.prof], [3, false]);
		const [, fast, tough] = state.options.map(({value}) => sheet([pebble], {[state.id]: value}, {ruleset}));
		assert.deepEqual([fast.speed.walk - before.walk, fast.saves.con.prof, tough.speed.walk - before.walk, tough.saves.con.prof], [10, false, 0, true]);
		const char = {ruleset, ...withPicks({[state.id]: state.options[2].value})};
		for (const kind of ["short", "long"]) assert.deepEqual(restState(char, sheet([pebble], char.state.modes, {ruleset}), kind).modes, char.state.modes, kind);
	}
});

test("a place where a feature counts is a switch that no rest ends, in both rules", () => {
	const lark = named("Lark", "At 1st level, you have a flying speed equal to your current walking speed whenever you are not underground or indoors.");
	assert.deepEqual(switches([lark]), [["state-lark", [], null, []]]);
	for (const ruleset of RULESETS) {
		assert.deepEqual([{}, {"state-lark": "on"}].map(modes => sheet([lark], modes, {ruleset}).speed.fly), [undefined, 30]);
	}
});

test("a sentence that says what you gain behind a comma gives the value in its state, in both rules", () => {
	const tale = named("Tale", "As a bonus action, you gain the following benefits for 1 minute:", {type: "list", items: ["You are lit by an old light, gaining advantage on all Charisma checks.", "You sing."]});
	for (const ruleset of RULESETS) {
		const mods = sheet([tale], {"state-tale": "on"}, {ruleset}).rollMods;
		assert.equal(adjustRoll({expression: "1d20", tags: ["check", "check.cha"]}, mods).mode, "advantage");
	}
});

test("a longer reach of a later feature stands for the shorter one in the same state, in both rules", () => {
	const features = [named("Rage", "While raging, your reach increases by 5 feet."), named("Tall Rage", "When you rage, your reach increases by 10 feet, your size can increase to Large, and you can push harder.")];
	for (const ruleset of RULESETS) {
		const reach = list => sheet(list, {"state-rage": "on"}, {ruleset, items: [{name: "Club", weapon: true, type: "M", weaponCategory: "simple", dmg1: "1d4", dmgType: "B"}]}).attacks[0].reach;
		assert.deepEqual([reach(features.slice(0, 1)), reach(features)], [10, 15]);
	}
});

test("the player picks the damage type that another feature asks for, in both rules", () => {
	const bond = types => named("Bond", "While your newt is summoned, you and the newt gain the following benefits:", {type: "list", items: [
		{type: "item", name: "Bite", entries: ["The newt bites harder."]}, {type: "item", name: "Skin", entries: [`You gain resistance to the damage type chosen for ${types}.`]},
	]});
	assert.deepEqual(switches([bond("the newt's Draconic Blood")]), [["state-bond", ["acid", "cold", "fire", "lightning", "poison"], "short", []]]);
	assert.equal(sheet([bond("your Moth Blood")]).states[0].options.length, 13, "all types without a word about dragons");
	for (const ruleset of RULESETS) assert.deepEqual(sheet([bond("the newt's Draconic Blood")], {"state-bond": "cold"}, {ruleset}).resist, ["cold"]);
});

test("advantage on saves against the magic of some creatures is a note while the state is on, in both rules", () => {
	const old = named("Halo", "As an action, you shine for 1 minute.", "In addition, for the duration, you have advantage on saving throws against spells cast by moths or newts.");
	const recent = named("Halo", "As a Bonus Action, you gain the benefits below for 10 minutes.", named("Ward", "You have Advantage on any saving throw you are forced to make by a Moth or a Newt."));
	for (const [ruleset, feature, condition] of [["2014", old, "against spells cast by moths or newts"], ["2024", recent, "you are forced to make by a Moth or a Newt"]]) {
		const [off, on] = [{}, {"state-halo": "on"}].map(modes => sheet([feature], modes, {ruleset}));
		assert.equal(off.rollNotes, undefined);
		const note = {targets: ["save"], kind: "advantage", condition};
		assert.deepEqual([on.rollNotes, on.states[0].gives], [[{name: "Halo", ...note}], [{...note, kind: "note", roll: note.kind}]]);
	}
});

test("a sentence for the duration counts also behind one with a value of its own", () => {
	const dust = named("Dust", "For one minute, you have resistance to cold damage, your size becomes Large, and you gain 5 temporary hit points. For the duration, the ground shakes, you gain a flying speed equal to your walking speed, and you are loud.");
	const {resist, speed} = sheet([dust], {"state-dust": "on"});
	assert.deepEqual([resist, speed.fly], [["cold"], 30]);
});

test("wings that grow for a time are a switch, in both rules", () => {
	const wings = named("Wings", "As a bonus action, your small wings grow for 10 minutes. While your wings are grown, you have a fly speed equal to your speed.");
	for (const ruleset of RULESETS) assert.deepEqual([{}, {"state-wings": "on"}].map(modes => sheet([wings], modes, {ruleset}).speed.fly), [undefined, 30]);
});

test("a bonus to armor class that grows with the class has the number of the level, in both rules", () => {
	const bark = named("Bark", "As a bonus action, you grow bark for 1 minute, gaining the following benefits:",
		{type: "entries", name: "Hard Skin", entries: ["You gain a +1 bonus to AC, as moss covers your arms. This bonus increases to +2 when you reach Keeper level 11."]});
	for (const ruleset of RULESETS) {
		const gain = level => sheet([bark], {"state-bark": "on"}, {ruleset, level}).ac.value - sheet([bark], {}, {ruleset, level}).ac.value;
		assert.deepEqual([10, 11].map(gain), [1, 2], ruleset);
	}
	const limited = named("Bark", "For 1 minute, you gain a +1 bonus to AC as long as you stand still.");
	assert.equal(sheet([limited]).states, undefined, "a condition is no description");
});

test("a bonus to keep the concentration is a note with its number, in both rules", () => {
	const abilities = {method: "manual", base: {str: 10, dex: 10, con: 10, int: 16, wis: 8, cha: 10}};
	const numbersOf = (ruleset, text, modes = {}) => (run({ruleset, features: [named("Calm", ...text)], char: {abilities, ...withPicks(modes)}}).sheet.rollNotes || [])
		.map(({targets, kind, condition, value}) => [targets.join(), kind, condition, value]);
	const note = value => [["save.con", "bonus", "to maintain concentration on a spell", value]];
	const old = ability => `You gain a bonus to any Constitution saving throws you make to maintain {@status concentration} on a spell. The bonus equals your ${ability} modifier (minimum of +1).`;
	const recent = "When you make a Constitution saving throw to maintain {@status Concentration|XPHB}, you can add your Intelligence modifier to the total.";
	for (const ruleset of RULESETS) {
		assert.deepEqual(numbersOf(ruleset, [old("Intelligence")]), note(3));
		assert.deepEqual(numbersOf(ruleset, [old("Wisdom")]), note(1));
		assert.deepEqual(numbersOf(ruleset, [recent.replace("Intelligence", "Wisdom")]), [], "nobody adds a penalty");
		const song = ["As a bonus action, you hum for 1 minute. While the hum is active, you gain the following benefits:", {type: "list", items: [recent]}];
		assert.deepEqual([numbersOf(ruleset, song), numbersOf(ruleset, song, {"state-calm": "on"})], [[], note(3)]);
	}
});

test("an immunity to the type of the ancestry offers the types of this kind of dragon, in both rules", () => {
	const options = text => switches([named("Oak Ward", `For 1 minute, you become immune to the damage type associated with your ${text}.`)])[0][1];
	assert.deepEqual(options("Chromatic Ancestry"), ["acid", "cold", "fire", "lightning", "poison"]);
	assert.deepEqual(options("Gem Ancestry"), ["force", "necrotic", "psychic", "radiant", "thunder"]);
	for (const ruleset of RULESETS) {
		const text = "For 1 minute, you become immune to the damage type associated with your Chromatic Ancestry.";
		const on = more => sheet([named("Oak Ward", text)], {"state-oak-ward": more.value}, {ruleset, species: more.species});
		assert.deepEqual(on({value: "cold"}).immune, ["cold"]);
		const ofSpecies = on({value: "on", species: {resist: ["fire"]}});
		assert.deepEqual([ofSpecies.states[0].options, ofSpecies.immune], [[], ["fire"]], "the species has its type already");
	}
});

test("a resistance that the next sentence limits is a state", () => {
	const text = "You gain resistance to all damage when you teleport using this trait. The resistance lasts until the start of your next turn.";
	for (const ruleset of RULESETS) {
		const on = sheet([named("Oak Step", text)], {"state-oak-step": "on"}, {ruleset});
		assert.deepEqual([on.states[0].isOn, on.resist.length > 0], [true, true]);
	}
});
