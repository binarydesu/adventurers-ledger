// Wordings of partner content for counters, spells for points, scores of choice and values of a moment. All texts are invented.
import {test} from "node:test";
import assert from "node:assert/strict";
import {textUses} from "../../shared/engine/text-uses.js";
import {withMoreUses} from "../../shared/engine/more-uses.js";
import {spellsInText} from "../../shared/engine/text-spells.js";
import {chosenIncrease} from "../../shared/engine/score-texts.js";
import {describeAbilityAlt, validateAbilityValue} from "../../shared/engine/ability-increases.js";
import {itemUses} from "../../shared/engine/item-uses.js";
import {damageTypeInText} from "../../shared/engine/item-text-fixes.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {keeperCase, runKeeper} from "../helpers/keeper.mjs";

const both = (name, run) => ["2014", "2024"].forEach(ruleset => test(`${name} (${ruleset})`, () => run(ruleset)));
const keeperSheet = ruleset => runKeeper({ruleset}).sheet;
function usesOf (...entries) {
	const [uses] = textUses([{name: "Glow", origin: "feat", entries}]).values();
	return uses ? `${uses.count ?? uses.levelOf}/${uses.recharge}` : null;
}

test("rolls that the player records, lives, points and dice of a feature have a counter", () => {
	for (const [texts, uses] of [
		[["Whenever you finish a Long Rest, roll two d20s and record the numbers rolled."], "2/long"],
		[["When you finish a long rest, roll a d20 and record the number rolled."], "1/long"],
		[["Whenever you finish a Short Rest or Long Rest, the DM rolls a d20 and a d4 in secret and records the number rolled on the d20."], "1/short"],
		[["You can expend your Oak Well to add 1d8 to the total. You regain your expended Oak Well when you finish a long rest or when a creature "
			+ "takes 10 or more necrotic damage from you at one time."], "1/long"],
		[["You have Nine Lives, which can be expended in the following ways:", "You can expend 1 life to stand.", "You regain all expended lives when you finish a Long Rest."], "9/long"],
		[["You have 3 wick points, which represent your skill. When you spend a wick point, it is unavailable until you finish a short or long rest, "
			+ "at the end of which you regain all of your expended wick points."], "3/short"],
		[["You have a pool of d8s that you can use on Oak features. The number of damage dice in the pool equals the number of damage dice as shown in "
			+ "the Sneak Attack column of the Rogue Features table. Your pool regains all expended dice when you finish a Long Rest."], "rogue/long"],
		[["When you cast this spell, roll two d20s, and record what you rolled."], null],
	]) assert.equal(usesOf(...texts), uses, texts[0]);
});

test("a feat adds one use to the feature of a class, and a slot for a craft", () => {
	const counters = [{name: "Oak Channel", max: 2, recharge: "short"}, {name: "Craft Slots", max: 1, recharge: "short"}];
	const more = text => withMoreUses(counters, [{entries: [text]}]).map(({max}) => max);
	assert.deepEqual(more("You gain one use of the Oak Channel feature from the Cleric class, and you can create the Turn Oak effect with it."), [3, 1]);
	assert.deepEqual(more("You gain a craft slot and a craft of your choice from the list."), [2, 2]);
	assert.deepEqual(more("You gain a spell slot of a level of your choice."), [2, 1]);
});

test("a spell for the points of a class is a free cast with its cost", () => {
	const costOf = text => spellsInText([text]).map(({ref, cost}) => [ref, cost?.count, cost?.name]);
	assert.deepEqual(costOf("You can expend 3 Sap Points to cast the {@spell oak haste} spell on yourself."), [["oak haste", 3, "sap points"]]);
	assert.deepEqual(costOf("You can take a Magic action and expend 1 Focus Point to cast {@spell oak ward} or {@spell oak step}."),
		[["oak ward", 1, "focus point"], ["oak step", 1, "focus point"]]);
	assert.deepEqual(costOf("You can use your reaction to cast {@spell oak ward}."), []);
	assert.deepEqual(costOf("When you cast {@spell oak ward}, you can spend 2 ki points to cast it as a 4th-level spell."), []);
});

test("a text lets the player choose the scores that change", () => {
	assert.deepEqual(chosenIncrease({entries: ["Pick four Ability Scores. Increase each chosen Ability Score by 2, to a maximum of 25."]}),
		[{max: 25, choose: {from: ["str", "dex", "con", "int", "wis", "cha"], count: 4, amount: 2}}]);
	const [loss] = chosenIncrease({entries: ["Choose one ability score. You lose 2 points in that ability as the oak eats away at you."]});
	assert.deepEqual([loss.choose.count, loss.choose.amount, describeAbilityAlt(loss)], [1, -2, "1× −2"]);
	assert.equal(chosenIncrease({entries: ["Choose one ability score. You gain proficiency in saving throws using the chosen ability."]}), null);
	const spec = {kind: "choose", from: ["str", "int"], count: 1, amount: -2};
	assert.deepEqual(validateAbilityValue(spec, {int: -2}), {value: {int: -2}, complete: true});
	assert.deepEqual(validateAbilityValue(spec, {int: 2}), {value: null, complete: false});
});

both("the chosen scores count on the sheet", ruleset => {
	const features = [{name: "Oak Blood", entries: ["Pick two Ability Scores. Increase each chosen Ability Score by 2, to a maximum of 25."]}];
	const {char, idx} = keeperCase({ruleset, features});
	const [choice] = evaluate(char, idx).choices.filter(({type, origin}) => type === "ability" && origin.type === "class");
	const scores = choices => evaluate({...char, choices}, idx).sheet.scores.str;
	assert.equal(scores({[choice.id]: {str: 2, dex: 2}}) - scores({}), 2);
});

both("a value of a moment in the words of partner content is a note", ruleset => {
	for (const [text, ...expected] of [
		["Whenever you fail a saving throw, you can spend one of your Hit Dice, rolling it and adding the number rolled to the result of the save.",
			"save", "spend one of your Hit Dice, rolling it and adding the number rolled to the result of the save", "whenever you fail a saving throw"],
		["While in dim light or darkness, you and any allies that can see you have advantage against frightened effects.",
			"rolls", "advantage against frightened effects", "while in dim light or darkness"],
		["Your Speed decreases by 5 feet for every Oak Stage you achieve.", "speed", "your Speed decreases by 5 feet", "for every Oak Stage you achieve"],
		["Once per round, a creature benefitting from this boon can roll a d6, adding the result to a skill check, saving throw, or attack roll.",
			"rolls", "roll a d6, adding the result to a skill check, saving throw, or attack roll", "once per round"],
		["So long as you are in combat, you may choose to use Strength or Dexterity to make Charisma ability checks.",
			"check", "use Strength or Dexterity to make Charisma ability checks", "so long as you are in combat"],
		["Once per turn while your Rage is active, you can deal double your Rage Damage bonus to a target you hit.",
			"damage", "double your Rage Damage bonus to a target you hit", "once per turn while your Rage is active"],
		["When an ally is hit by a melee attack, the attacker takes cold, fire, or necrotic damage (your choice) equal to your proficiency bonus.",
			"damage", "3 cold, fire, or necrotic", "when an ally is hit by a melee attack"],
		["When you hit a target, you can cause the attack to deal either radiant (if you are good-aligned) or necrotic (if you are evil-aligned) "
			+ "damage equal to your proficiency bonus.", "damage", "3 radiant or necrotic", "when you hit a target"],
	]) {
		const {sheet} = runKeeper({ruleset, features: [{name: "Oak Gift", entries: [text]}]});
		assert.deepEqual(sheet.rollNotes.map(({targets, value, condition}) => [targets.join(), value, condition]), [expected], text);
	}
});

both("a part of a trait for a second pick counts only after that pick", ruleset => {
	const {char, idx} = keeperCase({ruleset, change: data => data.optionalfeature.push({
		name: "Oak Friend", source: "HB", featureType: ["KIN"], entries: ["Your Speed increases by 5 feet.", {type: "entries", name: "More", entries: [
			"If you take this trait twice, you have Advantage on Arcana checks. You can use this feature twice, and you regain all expended uses when you finish a Long Rest.",
		]}],
	})});
	const sheetWith = picks => evaluate({...char, pools: {"extra:options": picks}}, idx).sheet;
	const counters = ({resources}) => resources.filter(({name}) => name.startsWith("Oak Friend")).map(({max, recharge}) => `${max}/${recharge}`);
	const notes = ({rollNotes = []}) => rollNotes.filter(({name}) => name === "Oak Friend").map(({targets, kind, condition}) => [targets.join(), kind, condition]);
	const [once, twice] = [["oak friend|hb"], ["oak friend|hb", "oak friend|hb*2"]].map(sheetWith);
	assert.deepEqual([counters(once), notes(once)], [[], []]);
	assert.deepEqual([counters(twice), notes(twice)], [["2/long"], [["skill.arcana", "advantage", "when you use this feature"]]]);
	assert.ok(!twice.rollMods.some(({name}) => name === "Oak Friend"), "the advantage does not count all the time");
});

test("a weapon has the damage type of its text", () => {
	for (const [text, type] of [
		["Attacks made with this weapon deal Bludgeoning damage instead of Piercing.", "B"],
		["The bow makes its own ammunition, which deals Force damage instead of Piercing damage.", "O"],
		["While the blade glows, it deals radiant damage instead of piercing.", null],
		["When you hit, you can have it deal Lightning damage instead of Piercing damage.", null],
	]) assert.equal(damageTypeInText({entries: [text]}), type, text);
});

both("a saving throw that a feature makes others roll is a note with the DC of the character", ruleset => {
	const notesOf = (...entries) => {
		const {sheet} = runKeeper({ruleset, features: [{name: "Oak Gift", entries}]});
		return (sheet.rollNotes || []).filter(({targets}) => targets[0] === "dc").map(({value, condition}) => [value, condition]);
	};
	const constitution = 8 + 3 + keeperSheet(ruleset).mod.con;
	for (const [entries, ...notes] of [
		[["When you hit a creature, the target must succeed on a Wisdom saving throw (DC equal to 8 + your Constitution modifier + your proficiency bonus) or be stunned."],
			[`Wisdom save DC ${constitution}`, "when you hit a creature"]],
		[["Whenever you leap, each creature in the circle must make a Dexterity saving throw.", "The DC for this saving throw is 8 plus your Proficiency Bonus plus your Constitution modifier.",
			"A creature makes the Dexterity saving throw again at the end of its turns."], [`Dexterity save DC ${constitution}`, "whenever you leap, for each creature in the circle"]],
		[["If you hit, you can force the target to make a DC 13 Strength or Dexterity saving throw."], ["Strength or Dexterity save DC 13", "if you hit"]],
		[["When you wake up, you must succeed on a DC 15 Constitution saving throw."]],
		[["When a creature makes a Wisdom saving throw against DC 15, you can laugh."]],
		[["When you hit a creature, it must make a Wisdom saving throw."]],
	]) assert.deepEqual(notesOf(...entries), notes, entries[0]);
});

both("one feature gives the DC for the others of its class, and a row with the DC needs no note", ruleset => {
	const {sheet} = runKeeper({ruleset, features: [
		{name: "Oak Arts", entries: ["Some of your oak features require your target to make a saving throw.", {type: "abilityDc", name: "Oak", attributes: ["con"]}]},
		{name: "Oak Blow", entries: ["When you hit a creature, it must make a Wisdom saving throw."]},
		{name: "Oak Call", entries: ["As an action, you can call. Each enemy must make a Wisdom saving throw (DC 8 + your proficiency bonus + your Constitution modifier)."]},
	]});
	assert.deepEqual(sheet.rollNotes.filter(({targets}) => targets[0] === "dc").map(({name, value}) => [name, value]),
		[["Oak Blow", `Wisdom save DC ${11 + sheet.mod.con}`]]);
});

test("more wordings for the uses of a feature and of an item have a counter", () => {
	for (const [text, uses] of [
		["You can use this feature a number of times equal to half your proficiency bonus rounded down, you regain all expended uses on a short or long rest.", "undefined/short"],
		["You may use this feature to retrieve a number of items equal to your proficiency bonus, and you regain all expended uses of it when you finish a long rest.", "undefined/long"],
		["Once you use this feature three times, you cannot do so again until you finish a long rest.", "3/long"],
		["You have a pool of two d12s that you can expend instead of Hit Point Dice when you cast Oak spells. Your pool regains all expended dice when you finish a Long Rest.", "2/long"],
		["You have an amount of motes equal to your Rogue level. When you expend an Oak Mote, it is unavailable until you finish a Long Rest.", "rogue/long"],
	]) assert.equal(usesOf(text), uses, text);
	const ofItem = text => {
		const [uses] = itemUses([text]) || [];
		return uses ? `${uses.count}/${uses.recharge}` : null;
	};
	for (const [text, uses] of [
		["The scarf can be thrown in this way 3 times, and it regains all expended uses daily at dawn.", "3/day"],
		["This property can be used twice (Very Rare+: four times), regaining all expended uses daily at dusk.", "2/day"],
		["Once you regain a spell slot in this way you can't do so again until the next dawn.", "1/day"],
		["Once this property is used, it can't be used again until the next dusk when the flowers have new pollen.", "1/day"],
		["Once this property has been used, it can't be used again, and the medal becomes nonmagical.", "1/none"],
		["When the effect ends, the necklace can't be used again for another 1d8 hours.", "1/none"],
		["Twice per day you can use your action to open this small cube.", "2/day"],
		["Once per week, you can walk on such a river for 8 hours.", "1/none"],
		["On a 1-5, this property can't be used again until the next dusk.", null],
	]) assert.equal(ofItem(text), uses, text);
});
