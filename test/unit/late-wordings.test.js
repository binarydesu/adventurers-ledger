// Wordings that only a few books have: for uses, proficiencies, spells, hit points, senses and values for a moment. Each test
// has the kind of sentence, and not the text of a book. All texts are invented.
import {test} from "node:test";
import assert from "node:assert/strict";
import {runKeeper} from "../helpers/keeper.mjs";

const both = (name, run) => ["2014", "2024"].forEach(ruleset => test(`${name} (${ruleset})`, () => run(ruleset)));
const block = (name, ...entries) => ({type: "entries", name, entries});
const run = (ruleset, entries, more = {}) => runKeeper({ruleset, features: [{name: "Glow", entries: [entries].flat()}], ...more});
const counters = ({sheet}) => sheet.resources.map(({name, max, recharge}) => `${name} ${max}/${recharge}`);
const notes = ({sheet}) => (sheet.rollNotes || []).map(({targets, value, kind, condition}) => [targets.join(), value ?? kind, condition]);
const LONG = "when you finish a long rest.";

both("other words for the number of uses", ruleset => {
	const rows = [
		["You can glow to hum, and you can't gain it in this way again until you finish a long rest.", "1/long"],
		["You can hum a number of times equal to your proficiency bonus, instead of once, before you need to finish a long rest.", "3/long"],
		[`You can regain the use of your Reaction in this way a number of times equal to your proficiency bonus, after which this ability always consumes your Reaction. You regain all expended uses ${LONG}`, "3/long"],
		[`You can burst a total number of Orbs—all at once or one by one—equal to your proficiency bonus, and you regain all expended uses of doing so ${LONG}`, "3/long"],
		[`You can use a Bonus Action to end the glow a number of times per day equal to your proficiency bonus. You regain all expended uses ${LONG}`, "3/long"],
	];
	for (const [text, uses] of rows) assert.deepEqual(counters(run(ruleset, text)), [`Glow ${uses}`], text);
});

both("each technique in a box has its own uses", ruleset => {
	const box = {type: "inset", name: "Techniques", entries: ["You learn each of the following techniques.", block("Technique Save DC", "It is 12."), block("Poke", "You poke."), block("Nip", "You nip.")]};
	const text = `You can use each technique twice, and you regain all expended uses ${LONG}`;
	assert.deepEqual(counters(run(ruleset, [text, box])), ["Glow: Poke 2/long", "Glow: Nip 2/long"]);
});

both("a skill that the character has becomes Expertise, and another one a proficiency", ruleset => {
	const text = "Choose the Arcana or History skill. If you lack proficiency with the chosen skill, you gain proficiency in it, and if you already have proficiency in it, you gain Expertise in it.";
	const cls = {startingProficiencies: {skills: [{arcana: true}]}};
	for (const fields of [{}, {skillProficiencies: [{choose: {from: ["arcana", "history"]}}]}]) {
		const features = [{name: "Glow", entries: [text], ...fields}];
		const {choices} = runKeeper({ruleset, features, cls});
		const {id} = choices.find(choice => choice.options?.length === 2 && choice.options.every(({value}) => ["arcana", "history"].includes(value)));
		const skill = name => runKeeper({ruleset, features, cls, char: {choices: {[id]: [name]}}}).sheet.skills[name].prof;
		assert.deepEqual([skill("arcana"), skill("history")], [2, 1], JSON.stringify(fields));
	}
});

both("one pick between a skill and a kind of tool", ruleset => {
	const text = "You gain proficiency in the Performance skill or with one kind of Musical Instrument.";
	const choice = run(ruleset, text).choices.find(({options}) => options?.some(({value}) => value === "skill:performance"));
	assert.ok(choice.missing);
	assert.ok(choice.options.every(({value}) => value === "skill:performance" || value.startsWith("tool:")));
	assert.equal(run(ruleset, text, {char: {choices: {[choice.id]: ["skill:performance"]}}}).sheet.skills.performance.prof, 1);
	const entries = [block("Song", text)];
	assert.ok(runKeeper({ruleset, species: {entries}}).choices.some(({options}) => options?.some(({value}) => value === "skill:performance")), "a trait of a species");
});

both("one more Hit Die has its hit points", ruleset => {
	const char = {abilities: {method: "manual", base: {str: 10, dex: 10, con: 14, int: 10, wis: 10, cha: 10}}};
	const plain = run(ruleset, "You glow.", {char}).sheet;
	const {sheet} = run(ruleset, "You gain a Hit Die, a d6, and your hit points maximum increases by 1d6 (or 4) + your Constitution modifier.", {char});
	assert.equal(sheet.hp.max - plain.hp.max, 4 + 2);
	assert.deepEqual([plain.hitDice.d6, sheet.hitDice.d6], [undefined, 1]);
});

both("senses of a species that only its text has", ruleset => {
	const sense = (text, more) => runKeeper({ruleset, species: {entries: [block("Feelers", text)], ...more}}).sheet.senses;
	assert.equal(sense("You have tremorsense out to a range of 5 feet As an action, you can hone your senses, increasing the range of this sense out to 20 feet until the end of your next turn.").tremorsense, 5);
	assert.equal(sense("You have darkvision out to a range of 60 feet.", {darkvision: 120}).darkvision, 120, "the field of the data counts");
	assert.equal(run(ruleset, "Your Blindsight is increased to 90 feet, and you can see normally in dim light.").sheet.senses.blindsight, 90);
});

both("values for a moment in other words", ruleset => {
	const rows = [
		["When you fall, you can take a Reaction to gain advantage on the saving throw.", "rolls"],
		["You have Advantage when rolling checks for the skill you selected.", "rolls"],
		["You can give yourself a bonus to pathfinding checks equal to your Intelligence modifier.", "check"],
		["When you forge, your proficiency bonus is doubled.", "proficiency"],
		["When you hit a creature with an attack, the attack deals an extra 1d6 of that type.", "damage"],
	];
	for (const [text, target] of rows) assert.ok(notes(run(ruleset, text)).some(([of]) => of === target), text);
});

both("a later feature with the level in its name does not hide the note of the first one", ruleset => {
	const features = [
		{name: "Tale", entries: ["For 1 minute, any weapon attack against the target scores a critical hit on a roll of 18–20."]},
		{name: "Tale (5th Level)", entries: ["The critical hit range of this feature increases to 17–20."], level: 5},
	];
	assert.ok(notes(runKeeper({ruleset, features})).some(([of]) => of === "critical"));
});

both("the picked option of a state shows its values", ruleset => {
	const entries = [
		"As a bonus action, you take on one of the following shapes for 1 minute. Choose one of the following options:",
		{type: "list", items: [{type: "item", name: "Shell", entry: "Your Armor Class increases by 2."}, {type: "item", name: "Limbs", entry: "Your reach increases by 5 feet on your turn."}]},
	];
	const [state] = run(ruleset, entries).sheet.states;
	assert.deepEqual(state.options.map(({label}) => label), ["Shell", "Limbs"]);
	const of = value => notes(run(ruleset, entries, {char: {state: {modes: {[state.id]: value}}}})).map(([target]) => target);
	assert.deepEqual([of("shell"), of("limbs")].map(list => list.includes("reach")), [false, true]);
});

both("a bonus to the checks of two skills counts in both", ruleset => {
	const text = "You gain a bonus to your Intelligence (Arcana or Nature) checks equal to your Wisdom modifier (minimum bonus of +1).";
	const [plain, more] = ["You glow.", text].map(one => run(ruleset, one).sheet.skills);
	assert.deepEqual(["arcana", "nature", "history"].map(name => more[name].total - plain[name].total), [1, 1, 0]);
});
