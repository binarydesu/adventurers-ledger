// Other wordings for the uses of a feature, as homebrew has them. All texts are invented, and only their form counts.
import {test} from "node:test";
import assert from "node:assert/strict";
import {textUses} from "../../shared/engine/text-uses.js";
import {runKeeper} from "../helpers/keeper.mjs";

const both = (name, run) => ["2014", "2024"].forEach(ruleset => test(`${name} (${ruleset})`, () => run(ruleset)));
const named = (name, ...entries) => ({name, entries});
const block = (name, ...entries) => ({type: "entries", name, entries});
const list = (...items) => ({type: "list", items});

/** What the text of one feature says: "2/long", "pb/short", "cha/long", or null without a counter. */
function usesOf (...entries) {
	const [uses] = textUses([{name: "Glow", origin: "feat", entries}]).values();
	return uses ? `${uses.count ?? (uses.pb ? "pb" : uses.ability ?? uses.levelOf)}/${uses.recharge}` : null;
}
const check = rows => rows.forEach(([text, uses]) => assert.equal(usesOf(text), uses, text));
/** The counters on the sheet of a character with these features. */
const counters = (ruleset, features, more = {}) => runKeeper({ruleset, features, ...more}).sheet.resources.map(({name, max, recharge}) => `${name} ${max}/${recharge}`);

const AGAIN = "until you finish a long rest";

both("a counter on the sheet for the words of homebrew", ruleset => {
	const features = [
		named("Glow", "You may use this ability twice between long rests."),
		named("Hum", "You shine. Once used, this feature can't be used again until you complete a short or long rest."),
		named("Leap", "Once per day, you can jump over a house."),
	];
	assert.deepEqual(counters(ruleset, features), ["Glow 2/long", "Hum 1/short", "Leap 1/day"]);
});

test("one use in other words", () => check([
	[`You cannot do this again ${AGAIN}.`, "1/long"],
	["After using this feature, you must complete a long rest before you can use it again.", "1/long"],
	["You have to finish a short rest before using this ability again.", "1/short"],
	["You can use this feature once. You must then finish a short or long rest to use it again.", "1/short"],
	["This feature can only be used once. You can't do so again until you finish a long rest.", "1/long"],
	["You sing, and you can't use this feature again until you finish a long rest.", "1/long"],
	["You regain the use of this ability when you finish a long rest.", "1/long"],
	["Once per long rest, you can sing.", "1/long"],
	["You can sing once per short or long rest.", "1/short"],
	["You can sing once per day.", "1/day"],
	["You can only use this feature once per long rest, unless you expend one use of your rage to do it again.", "1/long"],
]));

test("a number of uses in other words", () => check([
	["You can use this feature a number of times per long rest equal to your Charisma modifier (minimum 1).", "cha/long"],
	["You can do this a number of times equal to your proficiency bonus, and you regain all uses of this feature at the end of a long rest.", "pb/long"],
	["You may use this trait a number of times equal to your PB. You regain any expended uses after a long rest.", "pb/long"],
	["You can sing up to three times per long rest.", "3/long"],
	["You can use this feature twice, and you must finish a long rest before you can do so again.", "2/long"],
	["Whenever you finish a long rest, you can bake a number of treats equal to your proficiency bonus.", "pb/long"],
]));

test("the name of the feature stands for \"this feature\"", () => {
	assert.equal(usesOf(`Once you use Glow, you can't use it again ${AGAIN}.`), "1/long");
	assert.equal(usesOf(`Once you use Dim Glow, you can't use it again ${AGAIN}.`), "1/long", "the feature has another name for it in its text");
});

test("one use for two sentences that say the same number", () => {
	assert.equal(usesOf("You can use this feature once.", `Once you use this feature, you can't use it again ${AGAIN}.`), "1/long");
	assert.equal(usesOf("You can use this feature twice.", `Once you use this feature, you can't use it again ${AGAIN}.`), null);
});

test("casting some times without a spell slot", () => {
	check([
		["You know the {@spell glow} spell. You can cast it once without expending a spell slot, and you regain the ability to do so when you finish a long rest.", "1/long"],
		["Once per long rest, you can cast {@spell glow}.", "1/long"],
		["You can cast {@spell glow} once per long rest.", "1/long"],
	]);
	assert.equal(usesOf("You can cast {@spell glow} or {@spell hum} once per long rest."), null, "nobody knows which spell has the use");
});

both("a limit for one target is no limit of the feature", ruleset => {
	const perTarget = "A creature can't benefit from this feature again until it finishes a long rest.";
	assert.deepEqual(counters(ruleset, [named("Glow", "You calm a creature.", perTarget)]), []);
	assert.deepEqual(counters(ruleset, [named("Glow", "You can use this feature twice per long rest.", perTarget)]), ["Glow 2/long"]);
});

test("a limit that nobody can read gives no counter", () => check([
	["You can use this feature a number of times equal to half your moon score, and you regain all expended uses when you finish a long rest.", null],
	["You can use each of these options once per long rest.", null],
	["You can use either benefit twice per long rest.", null],
	["You can use this feature once every 1d4 long rests.", null],
	["You can use this feature again after 7 days.", null],
]));

both("half of a number is rounded down, and up only if the text says so", ruleset => {
	const abilities = {method: "manual", base: {str: 10, dex: 10, con: 10, int: 8, wis: 12, cha: 16}};
	const at = (level, amount) => counters(ruleset, [named("Glow", `You can use this feature a number of times equal to ${amount}, and you regain all expended uses when you finish a long rest.`)], {level, char: {abilities}})[0];
	// The proficiency bonus is 3 at level 5, and the Charisma modifier is 3.
	for (const [amount, count] of [
		["half your proficiency bonus", 1], ["half your proficiency bonus (rounded down)", 1], ["half your proficiency bonus, rounded up", 2],
		["half of your PB (round up)", 2], ["1 + half your proficiency bonus", 2], ["twice your proficiency bonus", 6],
		["half your Charisma modifier (rounded up, minimum of once)", 2], ["half your Charisma modifier (minimum of once), rounded down", 1],
		["half your Wisdom modifier (minimum of one)", 1], ["half your keeper level", 2], ["half your level (rounded up)", 3],
	]) assert.equal(at(5, amount), `Glow ${count}/long`, amount);
	assert.deepEqual([4, 8, 9, 17].map(level => at(level, "half your proficiency bonus")), [1, 1, 2, 3].map(count => `Glow ${count}/long`));
	assert.equal(at(5, "half your Intelligence modifier"), undefined, "a negative modifier without a minimum gives no use");
});

both("more uses at a higher level of the class", ruleset => {
	const glow = named("Glow", "You can use this feature once per long rest. At 9th level, you can use this feature twice per long rest, and three times per long rest at 15th level.");
	const grows = named("Glow", "You have two uses per long rest, increasing to three at keeper level 9 and four at 15.");
	const plain = named("Glow", "You can use this feature once per long rest.", "Starting at 9th level, you can use this feature twice per long rest.");
	const at = (feature, level) => counters(ruleset, [feature], {level});
	assert.deepEqual([5, 9].map(level => at(plain, level)), [["Glow 1/long"], ["Glow 2/long"]]);
	assert.deepEqual([5, 9, 15].map(level => at(grows, level)), [["Glow 2/long"], ["Glow 3/long"], ["Glow 4/long"]]);
	assert.deepEqual(at(glow, 9), [], "a sentence with two levels in another form is not clear");
});

both("another feature gives more uses", ruleset => {
	const features = [named("Glow", "You can use this feature once per short rest."), named("Bright Mind", "You can use your Glow feature twice per short rest.")];
	assert.deepEqual(counters(ruleset, features), ["Glow 2/short"]);
	assert.deepEqual(counters(ruleset, features.slice(0, 1)), ["Glow 1/short"]);
});

both("a feature that gives back one use of any feature changes no counter", ruleset => {
	const glow = named("Glow", `Once you use this feature, you can't use it again ${AGAIN}.`);
	const any = named("Wise Nap", "When you finish a short rest, you can regain a use of a feature that only comes back on a long rest, such as your Glow.");
	assert.deepEqual(counters(ruleset, [glow, any]), ["Glow 1/long"]);
});

both("the same feature with another number in its name has one counter", ruleset => {
	const text = count => `You can use this feature ${count} per long rest.`;
	for (const [second, third] of [["Glow (two uses)", "Glow (three uses)"], ["Glow (2/rest)", "Glow (3/rest)"], ["Glow (2)", "Glow (3)"]]) {
		const features = [named("Glow", text("once")), named(second, text("twice")), named(third, text("three times"))];
		assert.deepEqual(counters(ruleset, features), ["Glow 3/long"], second);
	}
	const spells = [named("Dream (7th level)", text("once")), named("Dream (8th level)", text("once"))];
	assert.deepEqual(counters(ruleset, spells), ["Dream (7th level) 1/long", "Dream (8th level) 1/long"], "two features");
});

both("dice and points with a name are a counter with this name", ruleset => {
	const back = name => `You regain all expended ${name} when you finish a short or long rest.`;
	assert.deepEqual(counters(ruleset, [named("Tricks", "You have four moth dice, which are d8s.", back("moth dice"))]), ["Moth Dice 4/short"]);
	assert.deepEqual(counters(ruleset, [named("Tricks", "You have a number of moth points equal to your proficiency bonus.", back("moth points"))], {level: 5}), ["Moth Points 3/short"]);
	const grows = named("Tricks", "You have four moth dice.", back("moth dice"), "You gain another moth die at 7th level and one more at 15th level.");
	assert.deepEqual([5, 7, 15].map(level => counters(ruleset, [grows], {level})), [["Moth Dice 4/short"], ["Moth Dice 5/short"], ["Moth Dice 6/short"]]);
	const unclear = named("Tricks", "You have four moth dice.", back("moth dice"), "The number of dice increases at certain levels.");
	assert.deepEqual(counters(ruleset, [unclear]), []);
	assert.deepEqual(counters(ruleset, [named("Tricks", "You gain four temporary hit points.", "You regain all expended hit dice when you finish a long rest.")]), []);
});

test("the blocks of a feature that lets the player choose give no counter", () => {
	const often = "You can use this trait twice per long rest.";
	assert.equal(usesOf("Your ancestor gives you a special trait:", block("Dawn", often), block("Dusk", often)), null);
	assert.equal(usesOf("You have these gifts:", list("You can see in the dark.", often)), "2/long");
});

/* Casts, limits for each option, and limits behind other words */

test("the uses of a cast: for a day, for all spells together, and for a spell that the player picks", () => check([
	["You can cast {@spell haste} once per day without using a spell slot.", "1/day"],
	["You can cast {@spell haste} twice per day without a spell slot.", "2/day"],
	["You can cast {@spell haste} or {@spell slow}. You can cast either spell without expending a spell slot a number of times equal to your proficiency bonus, "
		+ "and you regain all expended uses when you finish a long rest.", "pb/long"],
	["Once you cast a spell with this feature, you can't do so again until you finish a long rest.", "1/long"],
]));

both("each named trick has its own counter when the limit is for each", ruleset => {
	const tricks = [block("Oak Step", "You jump."), block("Oak Song", "You sing."), block("Trick Save DC", "The DC is 12.")];
	const once = "You can use one trick each turn, and once you use a trick, you can't use that trick again until you finish a long rest.";
	assert.deepEqual(counters(ruleset, [named("Tricks", once, ...tricks)]), ["Tricks: Oak Step 1/long", "Tricks: Oak Song 1/long"]);
	const twice = "You can use each trick twice, and you regain all expended uses when you finish a long rest.";
	assert.deepEqual(counters(ruleset, [named("Tricks", twice, ...tricks)]), ["Tricks: Oak Step 2/long", "Tricks: Oak Song 2/long"]);
	assert.deepEqual(counters(ruleset, [named("Tricks", once)]), [], "without named tricks nobody knows what the counters are for");
});

test("the number stands in front of the rest in other words", () => check([
	["You can drink a number of brews up to one plus your Charisma modifier. Once you reach this limit, you can't drink any more brews until you finish a long rest.", "cha/long"],
	["You can add this damage a number of times equal to your proficiency bonus, but no more than once per damage roll. "
		+ "You regain all expended uses when you finish a short rest.", "pb/short"],
	["Once you use this feature a second time, you can't use it again until you finish a long rest.", "2/long"],
]));

test("the number of times can stand in front of what the player does", () => check([
	["A number of times per day equal to your proficiency bonus, you may hum a tune that opens a small door.", "pb/day"],
	["A number of times per long rest equal to your Charisma modifier, you can call the moss.", "cha/long"],
]));
