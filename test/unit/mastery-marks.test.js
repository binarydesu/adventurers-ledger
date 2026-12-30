// Marks for a mastery that lasts until the next turn of the attacker: on a character and on a figure of the initiative.
import {test} from "node:test";
import assert from "node:assert/strict";
import {applyFields, diffFields, mergeChanges} from "../../shared/character-fields.js";
import {newCharacter, validateCharacter, validateState} from "../../shared/character.js";
import {restChanges, restState} from "../../shared/engine/rest.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {MAX_MARKS, readMarks, toggleMark} from "../../shared/mastery-marks.js";
import {endFight, toggleMasteryMark} from "../../shared/initiative.js";
import {readInitiative} from "../../server/initiative-state.js";
import {initiativeViews} from "../../server/initiative-view.js";
import {readAnswer} from "../../client/src/backend/static/answers.js";
import {fixtureIndex} from "../helpers/helpers.mjs";

let next = 0;
const newId = () => `mark${String(++next).padStart(8, "0")}`;
const MARK = {mastery: "vex|xphb", until: "end", by: "Mira"};
const stored = {id: "mark-1", ...MARK};

test("a mark goes on and off again, one for each attacker", () => {
	const one = toggleMark([], MARK, newId);
	assert.deepEqual(one.map(({id: _, ...mark}) => mark), [MARK]);
	const two = toggleMark(one, {...MARK, by: "Tor"}, newId);
	assert.deepEqual(two.map(m => m.by), ["Mira", "Tor"]);
	assert.deepEqual(toggleMark(two, MARK, newId).map(m => m.by), ["Tor"]);
	assert.deepEqual(toggleMark(toggleMark([], {mastery: "sap|xphb", until: "start"}, newId), {mastery: "sap|xphb", until: "start"}, newId), []);
});

test("two attackers with one name are not the same one", () => {
	const of = byId => ({...MARK, by: "Bandit", byId});
	assert.equal(toggleMark(toggleMark([], of("a"), newId), of("b"), newId).length, 2);
});

test("untrusted data gives only marks with known fields", () => {
	const bad = [null, "vex", {}, {...stored, id: "<b>"}, {...stored, until: "never"}, {...stored, mastery: "<img>|x"}, {...stored, mastery: 5}];
	assert.deepEqual(readMarks([...bad, {...stored, html: "<b>"}]), [stored]);
	assert.deepEqual(readMarks([{...stored, by: ["x"], byId: "a b"}]), [{id: "mark-1", mastery: "vex|xphb", until: "end"}]);
	assert.equal(readMarks([{...stored, by: "x".repeat(500)}])[0].by.length, 80);
	assert.deepEqual(readMarks([stored, stored]), [stored], "an id counts once");
	assert.equal(readMarks(Array.from({length: 90}, (_, i) => ({...stored, id: `m${i}`}))).length, MAX_MARKS);
	for (const list of [null, undefined, {}, "x"]) assert.deepEqual(readMarks(list), []);
});

test("the play state keeps the marks, and a character without one has no field for them", () => {
	assert.deepEqual(validateState({masteryMarks: [stored, {id: 1}]}).masteryMarks, [stored]);
	assert.equal("masteryMarks" in validateState({masteryMarks: []}), false);
	assert.equal("masteryMarks" in validateState({}), false);
});

test("the DM and the player set marks at the same time, and both stay", () => {
	const base = validateCharacter(newCharacter({name: "Wim"}));
	const withMark = mark => ({...base, state: {...base.state, masteryMarks: [mark]}});
	const [first, second] = [stored, {...stored, id: "mark-2", by: "Tor"}];
	const changes = diffFields(base, withMark(second)).map(c => ({...c, age: 0}));
	assert.deepEqual(changes.map(c => c.field), ["state.masteryMarks/mark-2"]);
	const merged = mergeChanges({data: withMark(first)}, changes, {now: Date.now(), sender: "b"}).data;
	assert.deepEqual(validateCharacter(merged).state.masteryMarks, [first, second]);
	const gone = applyFields(merged, [{field: "state.masteryMarks/mark-1", value: null}, {field: "state.masteryMarks/mark-2", value: null}]);
	assert.equal("masteryMarks" in validateCharacter(gone).state, false);
});

test("a short rest ends the marks, because a turn is over long before", async () => {
	const {idx} = await fixtureIndex();
	const char = {...newCharacter({ruleset: "2024"}), levels: [{class: "fighter|tst", hp: null}]};
	char.state = validateState({masteryMarks: [stored]});
	const {sheet} = evaluate(char, idx);
	const after = restState(char, sheet, "short", {idx});
	assert.equal("masteryMarks" in after, false);
	assert.deepEqual(restChanges(char.state, after, sheet).filter(c => c.kind === "effect"), [{kind: "effect", name: "Vex"}]);
});

// --- Initiative ---------------------------------------------------------------------------------------------

const figure = (id, extra = {}) => ({id, kind: "npc", name: id, init: 10, initBonus: 0, conditions: [], hidden: false, note: null, ...extra});
const fight = (...combatants) => ({round: 1, turn: 0, started: true, combatants});
const read = value => readInitiative(value, {fail: text => new Error(text), isMember: () => true, isSidekick: () => false});
const [ORC, MIRA, HERO] = ["orc000000001", "mira00000001", "hero00000001"];

test("the DM marks a monster, and the end of the fight ends the marks", () => {
	const marked = toggleMasteryMark(fight(figure(ORC), figure(MIRA, {kind: "pc"})), ORC, {...MARK, byId: MIRA}, newId);
	assert.deepEqual(marked.combatants.map(c => c.masteryMarks?.map(m => m.by)), [["Mira"], undefined]);
	assert.equal("masteryMarks" in toggleMasteryMark(marked, ORC, {...MARK, byId: MIRA}, newId).combatants[0], false);
	const player = toggleMasteryMark(marked, MIRA, {...MARK, by: "Orc", byId: ORC}, newId);
	assert.equal("masteryMarks" in endFight(player).combatants[0], false);
});

test("the server keeps the marks of a figure, but not of a character, which has them on its sheet", () => {
	const marks = [{...stored, byId: MIRA}];
	const list = read(fight(figure(ORC, {masteryMarks: marks}), figure(MIRA, {kind: "pc", characterId: HERO, masteryMarks: marks}), figure("wolf00000001")));
	assert.deepEqual(list.combatants.map(c => c.masteryMarks), [marks, undefined, undefined]);
});

test("a player sees the marks, but never the real name of an attacker or a hidden one", () => {
	const spy = figure("spy000000001", {name: "Count Real", playersName: "A stranger"});
	const lurker = figure("lurk00000001", {name: "Lurker", hidden: true});
	const by = (name, byId) => ({id: `by-${byId}`, mastery: "sap|xphb", until: "start", by: name, byId});
	const marks = [by("Count Real", spy.id), by("Lurker", lurker.id), by("Long Gone", "gone00000001"), by("Mira", MIRA)];
	const party = {dmId: "dm", initiative: fight(
		figure(ORC, {masteryMarks: marks}), figure(MIRA, {kind: "pc", name: "Mira", masteryMarks: [by("Count Real", spy.id)]}), spy, lurker,
	)};
	const {view} = initiativeViews({find: () => null});
	const [orc, mira] = view(party, "player").combatants;
	assert.deepEqual(orc.masteryMarks.map(m => m.by), ["A stranger", undefined, undefined, "Mira"]);
	assert.deepEqual(mira.masteryMarks.map(m => m.by), ["A stranger"]);
	assert.doesNotMatch(JSON.stringify(view(party, "player")), /Real|Lurker|Gone/);
	assert.deepEqual(view(party, "dm").combatants[0].masteryMarks, marks);
	assert.equal("masteryMarks" in view(party, "player").combatants[2], false);
});

test("the table of a DM sends marks to the pages of the players, field by field", () => {
	const combatants = [figure(ORC, {masteryMarks: [{...stored, evil: "<b>"}, {id: "x"}]}), figure(MIRA)];
	const [orc, mira] = readAnswer({initiative: {round: 1, started: true, combatants}}).initiative.combatants;
	assert.deepEqual(orc.masteryMarks, [stored]);
	assert.equal("masteryMarks" in mira, false);
});
