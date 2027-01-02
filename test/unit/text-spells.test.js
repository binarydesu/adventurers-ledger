// The spells that a feature gives only in its text. All texts are invented, and the spells are the ones of the fixtures.
import {test} from "node:test";
import assert from "node:assert/strict";
import {itemSpellsInText, spellAbilityInText, spellPicksInText, spellsInText} from "../../shared/engine/text-spells.js";
import {grantUsage} from "../../shared/engine/spell-list.js";
import {fixtureData, runKeeper} from "../helpers/keeper.mjs";

const RULESETS = ["2014", "2024"];
const both = (name, run) => RULESETS.forEach(ruleset => test(`${name} (${ruleset})`, () => run(ruleset)));
const read = (...entries) => spellsInText(entries).map(({ref, kind, isAtWill, cost, minLevel, block}) => (
	[kind, ref, ...(isAtWill ? ["will"] : []), ...(cost ? [`${cost.count} ${cost.name}`] : []), ...(minLevel > 1 ? [minLevel] : []), ...(block ? [block] : [])].join(" ")
));
const BACK = "and you regain all expended uses when you finish a long rest";

test("spells in a text: free casts", () => {
	assert.deepEqual(read("You can cast {@spell Fog|TST} without expending a spell slot and without preparing the spell."), ["free fog|tst"]);
	assert.deepEqual(read("You can cast {@spell fog} and {@spell mist} without using a spell slot."), ["free fog", "free mist"]);
	assert.deepEqual(read("You know {@spell fog}. You can also cast it once without a spell slot."), ["known fog", "free fog"]);
	assert.deepEqual(read("You always have {@spell fog} prepared and can cast it without expending a spell slot."), ["prepared fog", "free fog"]);
	assert.deepEqual(read("You can cast the {@spell fog} spell at will."), ["free fog will"]);
	assert.deepEqual(read("When you wake, you can cast one of the following spells, without expending a spell slot: {@spell fog}, or {@spell mist}."), ["free fog", "free mist"]);
	assert.deepEqual(read("You can expend two moss points to cast {@spell fog} without expending a spell slot."), ["free fog 2 moss points"]);
	assert.deepEqual(read("You can expend a use of your Moss Pool to cast {@spell fog} or {@spell mist} rather than expending a spell slot."), ["free fog 1 moss pool", "free mist 1 moss pool"]);
	assert.deepEqual(read("Starting at 7th level, you can cast {@spell fog} without expending a spell slot."), ["free fog 7"]);
});

test("spells in a text: known and prepared ones", () => {
	assert.deepEqual(read("You know the {@spell glow} and {@spell spark} cantrips."), ["known glow", "known spark"]);
	assert.deepEqual(read("At 3rd level, you learn the {@spell glow} cantrip."), ["known glow 3"]);
	assert.deepEqual(read("You always have the {@spell fog} and {@spell mist} spells prepared."), ["prepared fog", "prepared mist"]);
});

test("spells in a text: other sentences give nothing", () => {
	for (const text of [
		"When you cast {@spell fog} without expending a spell slot, you glow.",
		"A creature can cast {@spell fog} without expending a spell slot.",
		"You learn your choice of the {@spell glow} or {@spell spark} cantrip.",
		"You can cast {@spell fog} with a spell slot.",
		"You can cast a spell of your choice without expending a spell slot.",
		"The {@spell fog} spell ends.",
	]) assert.deepEqual(read(text), [], text);
	assert.deepEqual(spellsInText(undefined), []);
	const broken = ["You can cast {@spell fog|tst|it without expending a spell slot.", {type: "entries", name: "Glow", entries: ["You glow."]}];
	assert.deepEqual(spellsInText(broken), [], "a tag without its end gives nothing, and it stops nothing");
});

test("spells in a text: the ability", () => {
	assert.equal(spellAbilityInText(["Wisdom is your spellcasting ability for these spells."]), "wis");
	assert.equal(spellAbilityInText(["You cast it once, using Dexterity as the spellcasting modifier."]), "dex");
	assert.equal(spellAbilityInText(["Wisdom is good."]), null);
});

test("spells in a text: the picks from a spellbook", () => {
	const will = "You can cast those spells at their lowest level without expending a spell slot.";
	const once = "You always have these spells prepared, and you can cast each of them once without expending a spell slot. When you do so, you can't do so again until you finish a short or long rest.";
	assert.deepEqual(spellPicksInText([`Choose a 1st-level wizard spell and a 2nd-level wizard spell that are in your spellbook. ${will}`]), {levels: ["1", "2"], per: "will", isPrepared: false, isAction: false});
	assert.deepEqual(spellPicksInText([`Choose a level 1 and a level 2 spell in your spellbook that have a casting time of an action. ${will}`]), {levels: ["1", "2"], per: "will", isPrepared: false, isAction: true});
	assert.deepEqual(spellPicksInText([`Choose two level 3 spells in your spellbook as your favorites. ${once}`]), {levels: ["3", "3"], per: "rest", isPrepared: true, isAction: false});
	assert.equal(spellPicksInText([`Choose one 1st-level wizard spell from your spellbook. You can cast it as a 1st-level spell without expending a spell slot. You can do this a number of times equal to your Intelligence modifier, ${BACK}.`]), null);
	assert.equal(spellPicksInText(["Choose two level 3 spells in your spellbook. You like them."]), null);
});

// ---------- On the sheet ----------

const SPELLS = fixtureData().spell;
const nameOf = level => SPELLS.find(spell => spell.level === level).name;
const othersOf = ({sheet}) => sheet.spellcasting.other
	.map(({name, kind, uses, counterId, isInText}) => ({name, kind, uses, counterId, ...(isInText ? {isInText} : {})}));
/** A spell of the fixtures with its tag. */
const spell = name => `{@spell ${name}|${SPELLS.find(one => one.name === name).source}}`;

both("the free casts of a spell use the counter of the feature", ruleset => {
	const name = nameOf(1);
	const text = `You can cast ${spell(name)} without expending a spell slot. You can do so a number of times equal to your proficiency bonus, ${BACK}.`;
	const result = runKeeper({ruleset, features: [{name: "Moss Song", entries: [text]}]});
	const counter = result.sheet.resources.find(one => one.name === "Moss Song");
	assert.deepEqual(othersOf(result), [{name, kind: "innate", uses: {per: "daily", count: 3}, counterId: counter.id}]);
});

both("a spell at will, a cantrip, a cost and a level", ruleset => {
	const [cantrip, name] = [nameOf(0), nameOf(1)];
	const shown = (text, more) => othersOf(runKeeper({ruleset, features: [text], ...more})).map(({name, kind, uses}) => [name, kind, uses]);
	assert.deepEqual(shown(`You can cast ${spell(name)} at will.`), [[name, "innate", {will: true}]]);
	assert.deepEqual(shown(`You know the ${spell(cantrip)} cantrip.`), [[cantrip, "known", null]]);
	assert.deepEqual(shown(`You can expend two moss points to cast ${spell(name)} without expending a spell slot.`), [[name, "innate", {per: "resource", resourceName: "Moss Points", count: 2}]]);
	const late = `Starting at 7th level, you can cast ${spell(name)} at will.`;
	assert.deepEqual([6, 7].map(level => shown(late, {level}).length), [0, 1]);
	assert.deepEqual(shown(`You can cast ${spell(name)} without expending a spell slot.`), [[name, "innate", {will: true}]], "no limit at all");
	// Only the text says when the character can do it, and no counter pays for it.
	assert.deepEqual(shown(`After a hit, you can cast ${spell(name)} without expending a spell slot.`), [[name, "innate", null]]);
	const [{isInText}] = othersOf(runKeeper({ruleset, features: [`After a hit, you can cast ${spell(name)} without expending a spell slot.`]}));
	assert.deepEqual([isInText, grantUsage({kind: "innate", uses: null, isInText})], [true, {id: "inText"}]);
});

both("a spell of the data counts once, and the limit of the text counts", ruleset => {
	const name = nameOf(1);
	const ref = `${name.toLowerCase()}|${SPELLS.find(one => one.name === name).source.toLowerCase()}`;
	const text = `As a bonus action, you cast ${spell(name)} without expending a spell slot. Once you use this feature, you can't use it again until you finish a long rest.`;
	const usesOf = (entries, innate) => {
		const result = runKeeper({ruleset, features: [{name: "Moss Song", entries}], cls: {additionalSpells: [{innate: {1: innate}}]}});
		return [othersOf(result).map(({uses}) => uses), result.sheet.resources.length];
	};
	assert.deepEqual(usesOf([text], [ref]), [[{per: "daily", count: 1}], 1]);
	assert.deepEqual(usesOf([text], {daily: {2: [ref]}})[0].map(({per, count}) => [per, count]), [["daily", 2]]);
	assert.deepEqual(usesOf(["You like moss."], [ref]), [[{will: true}], 0]);
	assert.deepEqual(usesOf([`You can cast ${spell(name)} without expending a spell slot.`], [ref]), [[{will: true}], 0], "the data has no limit, and the text has none");
});

both("the data of a species with a Decision for its spells is complete", ruleset => {
	const [cantrip, name] = [nameOf(0), nameOf(1)];
	const entries = [{type: "entries", name: "Glow", entries: [`You know the ${spell(cantrip)} cantrip.`]}];
	const shown = species => othersOf(runKeeper({ruleset, species})).map(one => one.name);
	assert.deepEqual(shown({entries}), [cantrip]);
	assert.deepEqual(shown({entries, additionalSpells: [{known: {1: [name]}}]}), [name, cantrip]);
	assert.deepEqual(shown({entries, additionalSpells: [{known: {1: [name]}}, {known: {1: [cantrip]}}]}), [], "the player has picked none of the two lists");
});

both("the picks from the spellbook are Choices, and each spell has its own use", ruleset => {
	const text = "Choose two 1st-level spells in your spellbook as your favorites. You always have these spells prepared, and you can cast each of them once without expending a spell slot. When you do so, you can't do so again until you finish a long rest.";
	const change = data => {
		const [first] = data.spell.filter(one => one.level === 1);
		data.spell.push(...["Moss Light", "Oak Song"].map(name => ({...first, name, source: "HB", _classes: ["keeper|hb"]})));
	};
	const about = {ruleset, features: [{name: "Favorites", entries: [text]}], change};
	const open = runKeeper(about).choices.find(choice => choice.id.startsWith("txt:"));
	assert.equal(open.count, 2);
	const picks = open.options.slice(0, 2).map(option => option.value);
	const {sheet} = runKeeper({...about, char: {choices: {[open.id]: picks}}});
	assert.equal(sheet.spellcasting.other.filter(one => one.counterId && picks.includes(one.key)).length, 2);
	assert.deepEqual(sheet.resources.map(({max, recharge}) => [max, recharge]), [[1, "long"], [1, "long"]]);
});

both("a class with the features of another class has their counters", ruleset => {
	const change = data => {
		const text = ["You can take one more action. Once you use this feature, you can't use it again until you finish a short rest."];
		data.class.push({...data.class.find(one => one.name === "Keeper"), name: "Guard", classFeatures: ["Action Surge|Fighter|HB|1|HB"]});
		data.classFeature.push({name: "Action Surge", source: "HB", className: "Fighter", classSource: "HB", level: 1, entries: text});
	};
	const levels = Array.from({length: 17}, () => ({class: "guard|hb", hp: null}));
	const {sheet} = runKeeper({ruleset, change, char: {levels, subclasses: {}}});
	assert.deepEqual(sheet.resources.map(({name, max, recharge}) => [name, max, recharge]), [["Action Surge", 2, "short"]]);
});

both("a spell that the character casts once with the trait is free, and the cantrip in the same text needs no use", ruleset => {
	const text = "You know the {@spell Ember} cantrip. You can cast the {@spell Glow} spell once with this trait, and you regain the ability to cast it when you finish a long rest.";
	const found = spellsInText([text]).map(({ref, kind}) => [ref, kind]);
	assert.deepEqual(found, [["ember", "known"], ["glow", "free"]]);
	const {sheet} = runKeeper({ruleset, features: [{name: "Storm Gift", entries: [text]}]});
	assert.deepEqual(sheet.resources.map(({max, recharge}) => [max, recharge]), [[1, "long"]]);
	const later = [text.replace("You can cast", "Starting at 3rd level, you can cast")];
	const countersAt = level => runKeeper({ruleset, level, features: [{name: "Storm Gift", entries: later}]}).sheet.resources.length;
	assert.deepEqual([2, 3].map(countersAt), [0, 1], "the use comes with its level");
});

both("the table of a text gives the spells of a subclass that has them in no field", ruleset => {
	const [first, second] = [nameOf(1), nameOf(2)];
	const table = {type: "table", colLabels: ["Keeper Level", "Spells"], rows: [["3rd", spell(first)], ["9th", spell(second)]]};
	const sub = [["You always have the listed spells prepared.", table]];
	const names = level => runKeeper({ruleset, sub, level}).sheet.spellcasting.other.map(({name}) => name);
	assert.deepEqual(names(6), [first]);
	assert.deepEqual(names(9), [first, second]);
	if (ruleset === "2014") return; // the spells of the fixtures belong to the newer rules, and a name alone means the own ones
	const plain = {...table, rows: [["3rd", `${first} (loud), ${second}`]]};
	const {sheet} = runKeeper({ruleset, sub: [["You always have the listed spells prepared.", plain]]});
	assert.deepEqual(sheet.spellcasting.other.map(({name}) => name), [first, second]);
});

test("an item gives the spells that its text has at will", () => {
	assert.deepEqual(itemSpellsInText(["While wearing the mask, you can cast the {@spell fog} spell at will."]), {will: ["fog"]});
	assert.deepEqual(itemSpellsInText(["While attuned to the staff, you know the {@spell glow|TST} cantrip."]), {will: ["glow|tst"]});
	assert.deepEqual(itemSpellsInText(["You can cast {@spell fog} at will as a 3rd-level spell."]), {will: ["fog#3"]});
	assert.equal(itemSpellsInText(["You can cast {@spell fog} once without expending a spell slot."]), null);
});

test("spells in the text of an item: each for its limit", () => {
	const again = "Once the amulet has been used to cast a spell, it can't be used to cast that spell again until the next dawn.";
	assert.deepEqual(itemSpellsInText([`When worn, the amulet allows its wearer to cast {@spell fog}, {@spell mist}, and {@spell glow}. ${again}`]), {daily: {"1e": ["fog", "mist", "glow"]}});
	assert.deepEqual(itemSpellsInText(["While wearing it, you can use a Bonus Action to expend 1 of its charges to cast {@spell fog|TST}."]), {charges: {1: ["fog|tst"]}});
	assert.deepEqual(itemSpellsInText(["While wearing these robes, you can cast the {@spell fog} spell.", "It can't be used again until the next dawn."]), {other: ["fog"]});
	assert.deepEqual(itemSpellsInText(["You can use an action to expend a use of your Channel Divinity to cast {@spell fog} (6th-level version) or {@spell mist} from it."]), {other: ["fog", "mist"]});
	for (const text of [
		"Whenever you hit, you can cast {@spell fog}.",
		"If you can cast the {@spell fog} spell, you can use the toy as the component.",
		"A creature that casts {@spell fog} on the robe blinds you.",
	]) assert.equal(itemSpellsInText([text]), null, text);
});

for (const ruleset of RULESETS) {
	test(`a spell in the text of an item is on the sheet with its counter (${ruleset})`, () => {
		const again = "Once the amulet has been used to cast a spell, it can't be used to cast that spell again until the next dawn.";
		const {sheet} = runKeeper({ruleset, items: [{name: "Amulet", reqAttune: true, entries: [`The amulet allows its wearer to cast {@spell burst|TST}. ${again}`]}]});
		assert.deepEqual(sheet.spellcasting.itemSpells.map(({name, usage}) => [name, usage.id, usage.count]), [["Burst", "day", 1]]);
	});
}
