// The numbers of the monsters: each one has its own, and nothing uses the number of a monster that is gone.
import {test} from "node:test";
import assert from "node:assert/strict";
import {addCombatants, addWaiting, emptyList, endFight, joinWaiting, mergeInitiative, newMonsters, newPlayer, newSidekick, numbersOf, removeCombatant, removeWaiting, startFight, undoStep} from "../../shared/initiative.js";

let n = 0;
const newId = () => `id${++n}`;
const start = () => ({round: 1, turn: 0, started: false, version: 1, combatants: []});
const make = (i, name, count = 1, fields = {}) => newMonsters(numbersOf(i), name, count, {initBonus: 0, hp: 5, hpMax: 5, ...fields}, {group: false, roll: () => 10, newId});
const add = (i, ...rest) => addCombatants(i, make(i, ...rest));
const all = i => [...i.combatants, ...(i.waiting || [])];
const names = i => all(i).map(c => c.name);
const idOf = (i, name) => all(i).find(c => c.name === name).id;
const drop = (i, name) => removeCombatant(i, idOf(i, name));

test("a new monster gets the number above the highest one, also after one is gone", () => {
	let i = startFight(add(start(), "Bandit", 3));
	i = drop(i, "Bandit 1");
	i = add(i, "Bandit");
	assert.deepEqual(names(i), ["Bandit 2", "Bandit 3", "Bandit 4"]);
	i = add(drop(drop(i, "Bandit 4"), "Bandit 3"), "Bandit", 2);
	assert.deepEqual(names(i), ["Bandit 2", "Bandit 5", "Bandit 6"]);
	assert.deepEqual(names(add(drop(add(start(), "Ogre"), "Ogre"), "Ogre")), ["Ogre 2"], "one without a number is the first one, also before the fight");
	assert.deepEqual(names(add(drop(i, "Bandit 6"), "Bandit 6")).at(-1), "Bandit 6 2", "a name that the DM types has the same rule");
});

test("a monster that waits has its number too", () => {
	let i = startFight(add(start(), "Bandit", 2));
	i = addWaiting(i, make(i, "Bandit", 2).map(c => ({...c, arrives: 3})));
	i = removeWaiting(i, [idOf(i, "Bandit 4")]);
	i = joinWaiting(i, [idOf(i, "Bandit 3")]);
	assert.deepEqual(i.usedNames, ["Bandit 4"]);
	assert.deepEqual(names(add(i, "Bandit")), ["Bandit 1", "Bandit 2", "Bandit 3", "Bandit 5"]);
});

test("the names for the players follow the same rule, and never tell a number of the real name", () => {
	const as = playersName => ({playersName});
	let i = startFight(add(start(), "Mira", 2, as("Hooded figure")));
	i = drop(i, "Mira 2");
	i = add(add(i, "Tom", 1, as("Hooded figure")), "Mira", 1, as("Hooded figure"));
	assert.deepEqual(i.combatants.map(c => [c.name, c.playersName]), [["Mira 1", "Hooded figure 1"], ["Tom", "Hooded figure 3"], ["Mira 3", "Hooded figure 4"]]);
	// The players would see from "Stranger 4" that this figure is a guard.
	i = add(add(start(), "Guard", 3), "Guard", 1, as("Stranger"));
	assert.deepEqual([i.combatants[3].name, i.combatants[3].playersName], ["Guard 4", "Stranger"]);
});

test("the next fight and an empty list start again, and players and sidekicks keep their name", () => {
	const card = {id: "npc1", name: "Tib", init: 1};
	let i = startFight(addCombatants(add(start(), "Bandit", 2), [newPlayer({name: "Ann"}, newId), newSidekick(card, newId)]));
	i = drop(drop(i, "Ann"), "Tib");
	assert.ok(!i.usedNames);
	i = drop(i, "Bandit 2");
	assert.deepEqual(names(add(endFight(i), "Bandit", 2)), ["Bandit 1", "Bandit 2"]);
	assert.deepEqual(names(add(emptyList(i), "Bandit", 2)), ["Bandit 1", "Bandit 2"]);
});

test("the undo: a monster comes back with its number, and one that goes away keeps its number used", () => {
	const before = startFight(add(start(), "Bandit", 2));
	const back = (from, step, later = i => i) => {
		const after = step(from);
		return undoStep({before: from, after}, later(after));
	};
	const removed = back(before, i => drop(i, "Bandit 2"), i => add(i, "Bandit"));
	assert.deepEqual(names(removed).sort(), ["Bandit 1", "Bandit 2", "Bandit 3"]);
	const added = back(before, i => add(i, "Bandit"));
	assert.deepEqual(names(add(added, "Bandit")), ["Bandit 1", "Bandit 2", "Bandit 4"]);
	const ended = back(drop(before, "Bandit 2"), endFight);
	assert.deepEqual(names(add(ended, "Bandit")), ["Bandit 1", "Bandit 3"]);
});

test("two pages of the DM add a monster at the same time: the own one gets the next number", () => {
	const base = startFight(add(start(), "Bandit", 2));
	const theirs = {...add(base, "Bandit", 1, {playersName: "Thug"}), version: 2};
	const mine = add(base, "Bandit", 2, {playersName: "Thug"});
	const out = mergeInitiative(base, mine, theirs);
	assert.deepEqual(names(out).sort(), ["Bandit 1", "Bandit 2", "Bandit 3", "Bandit 4", "Bandit 5"]);
	assert.equal(new Set(out.combatants.map(c => c.playersName)).size, 4, "the first two have no other name");
	assert.equal(out.combatants.find(c => c.id === theirs.combatants.at(-1).id).name, "Bandit 3", "the number that the players know stays");
	assert.deepEqual(mergeInitiative(base, out, {...out, version: 3}).combatants, out.combatants, "and nothing changes after that");
	const gone = {...drop(theirs, "Bandit 3"), version: 3};
	assert.deepEqual(names(mergeInitiative(base, add(base, "Bandit"), gone)), ["Bandit 1", "Bandit 2", "Bandit 4"]);
	const [a, b] = [drop(base, "Bandit 1"), drop(base, "Bandit 2")];
	assert.deepEqual(mergeInitiative(base, a, b).usedNames, ["Bandit 2", "Bandit 1"]);
});

test("long names and names with a number of their own", () => {
	const long = "Bandit of the very long names ".repeat(4).slice(0, 80);
	let i = add(start(), long, 12);
	i = add(drop(i, names(i)[4]), long, 2);
	assert.equal(new Set(names(i)).size, 13);
	assert.ok(names(i).every(x => x.length <= 80) && names(i).at(-1).endsWith(" 14"));
	assert.deepEqual(names(add(add(start(), "Unit 7"), "Unit", 2)), ["Unit 7", "Unit 8", "Unit 9"]);
	assert.deepEqual(names(add(add(start(), "Bandit Chief", 2), "Bandit")), ["Bandit Chief 1", "Bandit Chief 2", "Bandit"]);
});

test("a fight from before this version: the removed monsters count too", () => {
	const old = {...startFight(add(start(), "Bandit", 1)), removed: [{id: "x", name: "Bandit 5", hidden: false, defeated: true}]};
	assert.equal(names(add(old, "Bandit")).at(-1), "Bandit 6");
});
