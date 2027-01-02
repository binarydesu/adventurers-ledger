// The counters for a limit that stands only in the text of an item. All items are invented.
import assert from "node:assert/strict";
import {test} from "node:test";
import {setSpent, withoutCharges} from "../../shared/engine/counters.js";
import {pruneState} from "../../shared/character-state.js";
import {runKeeper} from "../helpers/keeper.mjs";

const countersOf = (items, ruleset, char) => runKeeper({ruleset, items, char}).sheet.resources
	.filter(r => r.origin.type === "item").map(r => [r.id, r.name, r.max, r.recharge]);
const one = (text, ruleset) => countersOf([{entries: [text].flat()}], ruleset).map(([, , max, recharge]) => [max, recharge]);

for (const ruleset of ["2014", "2024"]) {
	test(`the usual sentences give a counter (${ruleset})`, () => {
		for (const [text, max, recharge] of [
			["Once this property is used, it can't be used again until the next dawn.", 1, "day"],
			["The horn can't be used again until the next dusk.", 1, "day"],
			["Once you have blown the horn, it can't be blown again until 7 days have passed.", 1, "none"],
			["Once you use this property, you can't use it again until you finish a short or long rest.", 1, "short"],
			["You cannot use this property again until you finish a Long Rest.", 1, "long"],
			["Once three objects have been pulled from the bag, the bag can't be used again until the next dawn.", 3, "day"],
			["This power can be used up to three times per day.", 3, "day"],
			["When the wings disappear, you can't use them again for {@dice 1d12} hours.", 1, "none"],
			["Once you use the horn, it can't be used again for 7 days.", 1, "none"],
			["You can't use this feature again until dawn seven days later.", 1, "none"],
			["The whistle has three uses. It regains expended uses daily at dawn.", 3, "day"],
			["You can do so three times, and expended uses recharge daily at dawn.", 3, "day"],
			["This property can be used three times. The claw regains all expended uses at the next dawn.", 3, "day"],
			["Once used you may not use this fury again until you finish a short or long rest.", 1, "short"],
			["Once you use the belt's Storm property, that property can't be used again until the next dawn.", 1, "day"],
			["Once per day, you can gain blindsight out to a range of 30 feet for 5 minutes.", 1, "day"],
			["Once before you finish a Long Rest, you can replace a roll with the number of the coin.", 1, "long"],
		]) assert.deepEqual(one(text, ruleset), [[max, recharge]], text);
	});

	test(`a limit for a creature or for something else gives no counter (${ruleset})`, () => {
		for (const text of [
			"That creature can't be affected by the horn again until the next dawn.",
			"A creature can't benefit from it again until it finishes a long rest.",
			"The flames last until you use a bonus action to speak the command word again or until you drop the sword.",
			"You can carry it for 30 days.",
			"Once a creature has gained this benefit, it can't gain it again for 1 hour.",
			"The staff has three heads. It regains its shine daily at dawn.",
		]) assert.deepEqual(one(text, ruleset), [], text);
	});

	test(`each named part has its own counter, and two limits in one part have none (${ruleset})`, () => {
		const limit = "Once this property is used, it can't be used again until the next dawn.";
		const parts = ["Gust", "Spark"].map(name => ({type: "entries", name, entries: [`You can do it. ${limit}`]}));
		assert.deepEqual(countersOf([{entries: parts}], ruleset), [
			["item:i0#gust", "Item 0: Gust", 1, "day"],
			["item:i0#spark", "Item 0: Spark", 1, "day"],
		]);
		assert.deepEqual(one([limit, limit], ruleset), []);
		assert.deepEqual(one([limit, "When the lion disappears, it can't be summoned again for 2 hours."], ruleset), [[1, "day"]], "the pause is shorter");
	});

	test(`charges and a limit in the text stand beside each other (${ruleset})`, () => {
		const wand = {charges: 3, recharge: "dawn", entries: ["Once you break it, it can't be used again until the next dawn."]};
		assert.deepEqual(countersOf([wand], ruleset), [["item:i0", "Item 0", 3, "day"], ["item:i0#use", "Item 0", 1, "day"]]);
		assert.deepEqual(runKeeper({ruleset, items: [wand]}).sheet.inventory[0].counterIds, ["item:i0", "item:i0#use"]);
	});

	test(`an item that needs attunement counts only with it (${ruleset})`, () => {
		const ring = {reqAttune: true, entries: ["Once used, it can't be used again until the next dawn."]};
		assert.equal(countersOf([ring], ruleset).length, 1);
		assert.deepEqual(countersOf([ring], ruleset, {inventory: [{id: "i0", ref: "item 0|hb", qty: 1, equipped: true, attuned: false}]}), []);
	});
}

test("the spent uses stay in the play state as long as the item is there", () => {
	const {sheet} = runKeeper({items: [{entries: ["Once used, it can't be used again until the next dawn."]}]});
	const state = {resourcesUsed: {rage: 1}};
	setSpent(state, sheet.resources.find(r => r.origin.type === "item"), 1);
	assert.deepEqual(state.resourcesUsed, {rage: 1, "item:i0#use": 1});
	assert.deepEqual(pruneState(state, {inventory: [{id: "i0"}]}).resourcesUsed, {rage: 1, "item:i0#use": 1});
	assert.deepEqual(pruneState(state, {inventory: []}).resourcesUsed, {rage: 1});
	assert.deepEqual(withoutCharges(state, ["i0"]).resourcesUsed, {rage: 1});
});

for (const ruleset of ["2014", "2024"]) {
	test(`the spells of an item have their uses from the data, and the text does not count again (${ruleset})`, () => {
		const change = data => data.spell.push(...["Glow", "Hush"].map(name => ({
			name, source: "HB", level: 1, school: "V", time: [{number: 1, unit: "action"}], range: {type: "point", distance: {type: "self"}},
			components: {v: true}, duration: [{type: "instant"}], entries: ["Test."],
		})));
		const limit = "Once this property is used, it can't be used again until the next dawn.";
		const entries = [`You can cast {@spell Glow|HB} from the harp. ${limit}`, {type: "entries", name: "Gust", entries: [`The harp howls. ${limit}`]}];
		const run = attachedSpells => runKeeper({ruleset, change, items: [{attachedSpells, entries}]}).sheet;
		const uses = sheet => sheet.resources.filter(r => r.origin.type === "item").map(r => [r.name, r.max, r.recharge]);

		const each = run({daily: {"1e": ["glow|hb", "hush|hb"]}});
		assert.deepEqual(uses(each), [["Item 0: Gust", 1, "day"], ["Item 0: Glow", 1, "day"], ["Item 0: Hush", 1, "day"]]);
		assert.deepEqual(each.spellcasting.itemSpells.map(s => s.counterId), ["item:i0#spell-glow", "item:i0#spell-hush"]);
		assert.deepEqual(uses(run({daily: {2: ["glow|hb", "hush|hb"]}})), [["Item 0: Gust", 1, "day"], ["Item 0: Glow / Hush", 2, "day"]]);
		assert.deepEqual(uses(run({rest: {"1e": ["glow|hb"]}})), [["Item 0: Gust", 1, "day"], ["Item 0: Glow", 1, "short"]]);
		assert.deepEqual(uses(run({will: ["glow|hb"]})), [["Item 0", 1, "day"], ["Item 0: Gust", 1, "day"]]);
	});
}

for (const ruleset of ["2014", "2024"]) {
	test(`the limits in the words of partner books (${ruleset})`, () => {
		for (const [text, max, recharge] of [
			["You turn into a fox, but once you return to your normal form, you can't use it again until after a long rest.", 1, "long"],
			["Once you use this feature, you must finish a Long Rest before you can use it again.", 1, "long"],
			["You can use this feature again at the end of a Short, or Long Rest.", 1, "short"],
			["You can create a copy of yourself as an Action twice per long rest.", 2, "long"],
			["Your ability to gain a bonus to an attack roll can be used three times between rests.", 3, "short"],
			["You can use this property a number of times equal to your Proficiency Bonus, regaining all expended uses when you finish a Long Rest.", 3, "long"],
			["These properties can be used a combined total of three times and regain all expended uses daily at dawn.", 3, "day"],
			["It can hold up to 4 uses at a time and regains 1d4 expended uses daily at dawn.", 4, "none"],
			["These bracers have six charges, and regain all expended charges each day at dawn.", 6, "day"],
		]) assert.deepEqual(one(text, ruleset), [[max, recharge]], text);
	});

	test(`charges of the data count once, and a better state replaces the number of uses (${ruleset})`, () => {
		const text = "These bracers have six charges, and regain all expended charges each day at dawn.";
		assert.deepEqual(countersOf([{charges: 6, recharge: "dawn", entries: [text]}], ruleset).map(([, , max]) => max), [6]);
		const parts = [
			{type: "entries", name: "Dormant", entries: ["You can gain a bonus. You can't use this property again until you finish a short or long rest."]},
			{type: "entries", name: "Awakened", entries: ["Your ability to gain a bonus can be used twice between rests."]},
		];
		assert.deepEqual(countersOf([{entries: parts}], ruleset).map(([, , max, recharge]) => [max, recharge]), [[2, "short"]]);
	});
}

for (const ruleset of ["2014", "2024"]) {
	test(`spell levels and minutes have a counter that says what it counts (${ruleset})`, () => {
		const counterOf = entry => {
			const [counter] = runKeeper({ruleset, items: [{name: "Oak Ring", entries: [entry]}]}).sheet.resources.filter(({origin}) => origin.type === "item");
			return counter && [counter.name, counter.max, counter.recharge];
		};
		for (const [entry, ...counter] of [
			["The ring can store up to 5 levels worth of spells at a time.", "Oak Ring (spell levels)", 5, "none"],
			["Once the ring has canceled 20 levels of spells, it burns out and turns gray.", "Oak Ring (spell levels)", 20, "none"],
			["When the ring's property has been used for a total of 10 minutes, the magic ceases to function until you finish a long rest.", "Oak Ring (minutes)", 10, "long"],
			["When you've used the ring's property for a total of 10 minutes, the magic ceases to function until you finish a long rest.", "Oak Ring (minutes)", 10, "long"],
			["Deduct the time you are hidden, in increments of 1 minute, from the ring's maximum duration of 2 hours.", "Oak Ring (minutes)", 120, "none"],
			["You can fly for up to 4 hours, all at once or in several shorter flights, each one using a minimum of 1 minute from the duration.", "Oak Ring (minutes)", 240, "none"],
			["You gain five uses of the Oak Resistance property.", "Oak Ring", 5, "day"],
			["The ring emits a ward of magic from it that has 30 hit points.", "Oak Ring (hit points)", 30, "none"],
			["If you take damage, the ring takes the damage instead. The ring has 30 hit points.", "Oak Ring (hit points)", 30, "none"],
		]) assert.deepEqual(counterOf(entry), counter, entry);
		assert.equal(counterOf("The ring has 30 hit points."), undefined);
		assert.equal(counterOf("The chest can store up to 5 levels of boxes."), undefined);
	});
}
