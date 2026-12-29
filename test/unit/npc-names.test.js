// The name of an NPC for the players: in the dice log, in the address of a picture and in the initiative.
import {test} from "node:test";
import assert from "node:assert/strict";
import {baseName, maskName, shownTo, tellsName} from "../../shared/npc/npc-names.js";
import {addCombatants, endFight, fightReport, newMonsters, npcFields, removeCombatant, startFight, waves} from "../../shared/initiative.js";
import {npcMonster, npcStat, parseNpc} from "../../shared/npc/npc.js";
import {npcForm, npcOf} from "../../client/src/lib/npc-form.js";

let n = 0;
const newId = () => `id${String(++n).padStart(10, "0")}`;
const row = {id: "aaaaaaaaaaaaaaaa", name: "Mira of the Moor", playersName: "Hooded figure", hp: 9, ac: 12, init: 1};
const make = (list, count, more = {}) => newMonsters(list, more.name || row.name, count, npcFields({...row, ...more}), {group: false, roll: () => 10, newId});

test("the dice log gets the name for the players in the place of the real one", () => {
	const mask = (text, names = ["Mira of the Moor"], shown = "Hooded figure") => maskName(text, names, shown);
	assert.equal(mask("Mira of the Moor's Kiss"), "Hooded figure's Kiss");
	assert.equal(mask("MIRA OF THE MOOR strikes"), "Hooded figure strikes");
	assert.equal(mask("Mira's Kiss: Moor Wind"), "Hooded figure's Kiss: Hooded figure Wind");
	assert.equal(mask("Mira Moor, Mira-Moor"), "Hooded figure, Hooded figure");
	assert.equal(mask("The admiral of the fleet crosses a moor"), "The admiral of the fleet crosses a moor", "no part of a word, no small word");
	assert.equal(mask("Admirable Mirage"), "Admirable Mirage");
	assert.equal(mask("Guard Captain's Order", ["Guard Captain"], "Guard"), "Guard's Order");
	assert.equal(mask("Captain Strike", ["Guard Captain"], "Guard"), "Guard Strike");
	assert.equal(mask("Guard Strike", ["Guard Captain"], "Guard"), "Guard Strike", "a word that the players know");
	assert.equal(mask("Zoë (d6) hits", ["Zoë (d6)"], "$& $1"), "$& $1 hits", "characters with a meaning in a pattern");
	assert.equal(mask("McDonald's Luck, MCDONALD, Mcdonald", ["Lord McDonald"]), "Hooded figure's Luck, Hooded figure, Hooded figure");
	assert.equal(mask("MacTavish and deVir hit, a mactavish does not", ["Rory MacTavish", "Matron deVir"]), "Hooded figure and Hooded figure hit, a mactavish does not");
	assert.equal(mask("Old Name and New Name", ["Old Name", "New Name"], "X"), "X and X");
	assert.equal(mask("Vorn bites", ["Vorn"], "Vorn the Masked"), "Vorn bites");
});

test("a picture with a word of the real name in its address does not go to the players", () => {
	for (const [path, name, shown, tells] of [
		["bestiary/tokens/T/Mira.webp", "Mira of the Moor", "Hooded figure", true],
		["bestiary/tokens/T/Lady%20Mira.webp", "Mira", "Hooded figure", true],
		["bestiary/tokens/T/Zoe.webp", "Zoë", "Hooded figure", true],
		["bestiary/tokens/T/Mirage of the Sea.webp", "Mira of the Moor", "Hooded figure", false],
		["bestiary/tokens/T/Guard.webp", "Guard Captain", "Guard", false],
		["bestiary/tokens/T/Guard Captain.webp", "Guard Captain", "Guard", true],
		["bestiary/tokens/T/100%.webp", "Mira", "Hooded figure", false],
	]) assert.equal(tellsName(path, name, shown), tells, `${path} ${name}`);
	const c = {name: "Mira 2", playersName: "Hooded figure 1", token: "t/Mira.webp"};
	assert.deepEqual(shownTo(c), {name: "Hooded figure 1", token: null});
	assert.deepEqual(shownTo({...c, token: "t/Noble.webp"}), {name: "Hooded figure 1", token: "t/Noble.webp"});
	assert.deepEqual(shownTo({...c, revealed: true}), {name: "Mira 2", token: "t/Mira.webp"});
	assert.deepEqual(shownTo({name: "Mira"}), {name: "Mira", token: null});
	assert.equal(baseName("Unit 7 2"), "Unit 7");
});

test("NPCs with one name for the players have numbers of their own", () => {
	const names = list => list.map(c => [c.name, c.playersName]);
	const first = make([], 2);
	assert.deepEqual(names(first), [["Mira of the Moor 1", "Hooded figure 1"], ["Mira of the Moor 2", "Hooded figure 2"]]);
	assert.deepEqual(names(make(first, 1, {name: "Tom"})), [["Tom", "Hooded figure 3"]]);
	assert.deepEqual(names(make([{name: "Hooded figure"}], 1)), [["Mira of the Moor", "Hooded figure 2"]], "a monster with this name counts too");
	assert.deepEqual(names(newMonsters(first, "Hooded figure", 1, {}, {group: false, roll: () => 1, newId})), [["Hooded figure 3", undefined]]);
	assert.ok(!("playersName" in make([], 1, {playersName: row.name})[0]), "the same name is no other name");
	const [w] = waves({waiting: first.map(c => ({...c, arrives: 2}))});
	assert.deepEqual([w.name, w.playersName], ["Mira of the Moor", "Hooded figure"]);
});

test("the end of a fight takes the shown names away, and its report has only what the players saw", () => {
	const [a, b, c] = make([], 3);
	let i = startFight(addCombatants({round: 1, turn: 0, started: false, combatants: []}, [a, {...b, revealed: true}, c]));
	i = removeCombatant(i, c.id);
	assert.deepEqual(i.removed.map(x => x.name), ["Hooded figure 3"]);
	assert.deepEqual(fightReport(i).monsters.map(x => x.name), ["Hooded figure 1", "Mira of the Moor 2", "Hooded figure 3"]);
	assert.deepEqual(endFight(i).combatants, []);
});

test("an NPC stores the name for the players only when it has one, and the stat block does not have it", () => {
	const npc = parseNpc({name: "Mira", playersName: "  Hooded figure "});
	assert.equal(npc.playersName, "Hooded figure");
	for (const playersName of ["", "  ", null, undefined]) assert.ok(!("playersName" in parseNpc({name: "Mira", playersName})));
	for (const playersName of ["x".repeat(81), 5, "a\nb"]) assert.throws(() => parseNpc({name: "Mira", playersName}), /name for the players/);
	assert.ok(!("playersName" in npcMonster(npc)));
	assert.ok(!JSON.stringify(npcStat(npc)).includes("Hooded"));
	const start = npcForm(npc);
	assert.equal(start.playersName, "Hooded figure");
	assert.ok(!("playersName" in npcOf({...start, playersName: ""}, npc, start).npc));
	assert.equal(npcOf({...start, playersName: "Stranger"}, npc, start).npc.playersName, "Stranger");
});
