// Some lists name, by hand, the fields of an object that the app stores or sends. A field that a list does not name gets
// lost without an error. Each test here takes the fields from the code that makes them, so a new field fails it until the
// list and the full example of the test have it. The answers of the table: field-lists-table.test.js.
import {test} from "node:test";
import assert from "node:assert/strict";
import {newCharacter, validateCharacter, validateState} from "../../shared/character.js";
import {applyFields, diffFields} from "../../shared/character-fields.js";
import {initDraft} from "../../client/src/lib/init-draft.js";
import {readInitiative} from "../../server/initiative-state.js";
import {fullCharacter, fullState} from "../helpers/full-character.mjs";
import {readAnswer} from "../../client/src/backend/static/answers.js";
import {buildMonsterStat, copyStat} from "../../shared/monster-stat.js";
import {NPC_LIMITS, npcStat, parseNpc} from "../../shared/npc/npc.js";
import {playerCard} from "../../shared/npc/sidekick-share.js";

/** A copy of `object` that notes in `names` each property that is read. */
const recorded = (object, names) => new Proxy(object, {get: (target, key) => {
	if (typeof key === "string") names.add(key);
	return Reflect.get(target, key);
}});

const missing = (names, object) => [...names].filter(name => !Object.hasOwn(object, name));

// --- The fields of a character (shared/character-fields.js) ---------------------------------------------------------

test("character fields: the example of this test has every field that the checks of a character read", () => {
	const read = [...validateCharacter.toString().matchAll(/\bc\.(\w+)/g)].map(m => m[1]);
	assert.ok(read.includes("journal"), "the test finds the names in the code");
	assert.deepEqual(missing([...read, ...Object.keys(newCharacter())], fullCharacter), [], "add the new field to fullCharacter");
	const state = new Set();
	validateState(recorded(fullState, state));
	assert.ok(state.has("concentrationChecks"), "the test sees what the check reads");
	assert.deepEqual(missing(state, fullState), [], "add the new field of the play state to fullState");
});

test("character fields: a save sends every field of a character", () => {
	const full = validateCharacter(fullCharacter);
	assert.deepEqual(missing(Object.keys(fullCharacter).filter(k => k !== "schema"), full), [], "the check of the character keeps each part of the example");
	assert.deepEqual(missing(Object.keys(fullState), full.state), [], "and each part of the play state");
	const empty = validateCharacter(newCharacter());
	const changes = diffFields(empty, full);
	// A field that shared/character-fields.js does not name is not in the changes, so it is lost here.
	assert.deepEqual(validateCharacter(applyFields(empty, changes)), full);
});

// --- The kept change of the initiative (client/src/lib/init-draft.js) -----------------------------------------------

const figure = {
	name: "Figure", init: 7, initBonus: 2, conditions: ["prone|tst"], masteryMarks: [{id: "m1", mastery: "vex|tst", until: "end"}],
	hidden: true, note: "note", group: "group001",
};
const npc = {
	...figure, id: "npc00001", kind: "npc", hpMax: 20, hp: 11, tempHp: 4, ac: 13, monsterKey: "wolf|tst", npcId: "kick0001", sidekick: true,
	playersName: "Stranger", revealed: true, token: "bestiary/tokens/TST/Wolf.webp",
};
// A character of the app has its conditions and marks on the sheet, so a second one has only a name.
const pcs = [{...figure, id: "pc000001", kind: "pc", characterId: "hero0001", conditions: [], masteryMarks: undefined}, {...figure, id: "pc000002", kind: "pc"}];
const fullList = {
	round: 2, turn: 1, started: true, combatants: [npc, ...pcs],
	waiting: [{...npc, id: "npc00002", sidekick: false, npcId: null, arrives: 3, told: true}],
	removed: [{id: "npc00003", name: "Gone", hidden: true, defeated: true}], usedNames: ["Gone"],
};

test("initiative: a kept change has every field that the server stores", () => {
	const listNames = new Set();
	const names = new Set();
	const watched = key => fullList[key].map(entry => (typeof entry === "object" ? recorded(entry, names) : entry));
	const input = {...fullList, combatants: watched("combatants"), waiting: watched("waiting"), removed: watched("removed")};
	const list = readInitiative(recorded(input, listNames), {fail: Error, isMember: () => true, isSidekick: () => true});
	assert.ok(names.has("tempHp") && listNames.has("usedNames"), "the test sees what the server reads");
	assert.deepEqual(missing(listNames, fullList), [], "add the new field of the list to fullList");
	const given = new Set([npc, ...pcs, ...fullList.waiting, ...fullList.removed].flatMap(Object.keys));
	assert.deepEqual([...names].filter(name => !given.has(name)), [], "add the new field of a combatant to the example");

	const stored = new Map();
	const storage = {getItem: k => stored.get(k) ?? null, setItem: (k, v) => stored.set(k, v), removeItem: k => stored.delete(k)};
	const sent = {...list, version: 3};
	initDraft("dm", "p1", storage).keep({base: sent, mine: sent});
	const kept = initDraft("dm", "p1", storage).read();
	assert.deepEqual(kept?.mine, JSON.parse(JSON.stringify(sent)));
});

// --- The stat block and the card of a sidekick (copyStat in shared/monster-stat.js, readSidekick in answers.js) -----

const section = [{name: "Part", entries: ["Text."]}];
const monster = {
	name: "Full Beast", source: "TST", size: ["M"], type: "beast", cr: "2", ac: [{ac: 13, from: ["hide"]}], hp: {average: 20, formula: "3d8 + 6", special: "as text"},
	speed: {walk: 30, fly: 60, swim: 10, climb: 10, burrow: 5, canHover: true}, str: 12, dex: 14, con: 13, int: 8, wis: 11, cha: 9,
	save: {dex: "+4"}, skill: {stealth: "+4"}, senses: ["darkvision 60 ft."], passive: 12, languages: ["Common"],
	resist: ["fire"], immune: ["cold"], vulnerable: ["acid"], conditionImmune: ["prone"],
	trait: section, action: section, bonus: section, reaction: section, legendary: section, initiative: 3,
	summonedByClass: "ranger|tst", summonedBySpellLevel: 2,
};
/** Only a creature of a spell has these, and no NPC is one: parseNpc does not keep them. */
const NOT_ON_A_CARD = ["summonedByClass", "summonedBySpellLevel"];
const kept = stat => Object.fromEntries(Object.entries(stat).filter(([key]) => !NOT_ON_A_CARD.includes(key)));

test("stat block: the copy has every field of a stat block", () => {
	const stat = {...buildMonsterStat(monster, "full beast|tst"), sidekick: {name: "Helper", level: 2}};
	const empty = Object.entries(stat).filter(([, v]) => v == null || v === "" || (Array.isArray(v) && !v.length)).map(([k]) => k);
	assert.deepEqual(empty, [], "give the example monster a value for each field");
	assert.ok(NOT_ON_A_CARD.every(key => key in stat));
	assert.deepEqual(copyStat(stat), {...kept(stat), k: null, source: ""});
});

test("sidekick card: a player gets every field of the card that the DM's side builds", () => {
	const data = parseNpc({
		name: "Mira", playersName: "Stranger", ac: [13], hp: {average: 20}, own: ["hp"], dex: 14, cr: "2", trait: section, action: section,
		sidekick: {class: {key: "helper|tst", name: "Helper"}, levels: [{hp: 4}], parties: [{id: "party001"}]},
	});
	const card = playerCard({id: "npc00001", version: 1, data}, {npcId: "npc00001", sharedWith: "all", hp: 11, tempHp: 4, version: 2});
	assert.equal(card.tempHp, 4);
	assert.deepEqual(card.stat, copyStat(npcStat(data), {entryChars: NPC_LIMITS.chars, word: s => s.replaceAll("Mira", "Stranger")}));
	assert.deepEqual(readAnswer({sidekick: JSON.parse(JSON.stringify(card))}).sidekick, card);
});
