// Pools whose number stands in a table: in the feature, in another feature of the class or in the table of the subclass. All texts are invented.
import {test} from "node:test";
import assert from "node:assert/strict";
import {runKeeper} from "../helpers/keeper.mjs";

const both = (name, run) => ["2014", "2024"].forEach(ruleset => test(`${name} (${ruleset})`, () => run(ruleset)));
const TABLE = {type: "table", caption: "Moss Dice", colLabels: ["Keeper Level", "Number"], rows: [["3rd", "2"], ["6th", "4"], ["9th", "5"]]};
const TEXT = "Your moss grows, as the Moss Dice table shows. You regain all expended Moss Dice when you finish a long rest.";
const countersOf = opts => runKeeper(opts).sheet.resources.map(({name, max, recharge}) => `${name} ${max}/${recharge}`);

both("the table of the feature has the number for each level", ruleset => {
	const features = [{name: "Moss", entries: [TEXT, TABLE]}];
	assert.deepEqual(countersOf({ruleset, features, level: 3}), ["Moss Dice 2/long"]);
	assert.deepEqual(countersOf({ruleset, features, level: 8}), ["Moss Dice 4/long"]);
});

both("the table can stand in another feature of the class", ruleset => {
	const features = [{name: "Moss", entries: [TEXT]}, {name: "All about Moss", entries: ["Look at this.", TABLE]}];
	assert.deepEqual(countersOf({ruleset, features, level: 6}), ["Moss Dice 4/long"]);
});

both("a column of the class table is a counter when a feature says which rest brings it back", ruleset => {
	const text = "The column says how many points you have. You regain all spent moss points at the end of a short or long rest.";
	const cls = {classTableGroups: [{colLabels: ["Moss Points", "Leaves"], rows: [[1, 7], [2, 7], [4, 7]]}]};
	assert.deepEqual(countersOf({ruleset, cls, level: 3, features: [{name: "Moss", entries: [text]}]}), ["Moss Points 4/short"]);
	assert.deepEqual(countersOf({ruleset, cls, level: 3, features: [{name: "Moss", entries: ["You like moss."]}]}), [], "no text says that it is a pool");
});

both("a table about something else gives no counter", ruleset => {
	const other = {...TABLE, caption: "Trees", colLabels: ["Keeper Level", "Trees"]};
	assert.deepEqual(countersOf({ruleset, features: [{name: "Moss", entries: [TEXT, other]}]}), []);
});
