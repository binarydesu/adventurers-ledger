// The NPCs of a DM: a full copy of a monster, and the check of every field.
import {test} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {buildMonsterStat, STAT_LIMITS} from "../../shared/monster-stat.js";
import {NPC_LIMITS, armorList, commaParts, defenseList, npcFromStat, npcStat, parseNpc} from "../../shared/npc/npc.js";
import {ValidationError} from "../../shared/character.js";

const {res} = await fixtureIndex();
const plain = (more = {}) => parseNpc({name: "Mira", ...more});
const refuses = (more, pattern) => assert.throws(() => plain(more), e => e instanceof ValidationError && pattern.test(e.message));

/** A stat block with the sentences as an NPC writes them: the same words, but one way to write the spaces and "and". */
const words = stat => JSON.parse(JSON.stringify(stat).replace(/ +/g, " ").toLowerCase());

test("the copy of each monster has the same stat block, without the key, the source and what brings it", () => {
	assert.ok(res.monsterStats.length > 5);
	for (const stat of res.monsterStats) {
		const npc = npcFromStat(stat, {ruleset: "2014"});
		assert.deepEqual(npc.from, {key: stat.k, name: stat.name});
		// An NPC of the DM is no companion of a character.
		const {summonedByClass, summonedBySpellLevel, ...copied} = stat;
		assert.deepEqual(words(npcStat(npc)), words({...copied, k: null, source: ""}), stat.name);
		assert.equal(JSON.stringify(parseNpc(JSON.parse(JSON.stringify(npc)))), JSON.stringify(npc), "the check does not change it again");
	}
});

test("odd values of homebrew come along", () => {
	const raw = {
		name: "Odd One", source: "HB", size: ["M", "S"], type: {type: {choose: ["fey", "fiend"]}, tags: ["elf"]}, cr: {cr: "1/2", lair: "1"},
		ac: [12, {ac: 15, from: ["{@item leather armor|PHB}", "a shield, large"], condition: "with a spell"}, {special: "10 + its level"}],
		hp: {special: "30 + 10 for each level"}, save: {dex: "+2 plus PB"}, skill: {"sleight of hand": "+4", constructor: "+1"},
		senses: ["blindsight 10 ft. (blind beyond it, always)"], languages: Array.from({length: 15}, (_, i) => `Tongue ${i}, telepathy 1,000 ft.`),
		resist: ["fire", {resist: ["cold", "acid"], note: "from {@i nonmagical} attacks", cond: true}, {special: "all damage at night"}],
		action: [{name: "Breath {@recharge 5}", entries: ["{@dc 12}"]}, {name: "", entries: ["Lost"]}],
	};
	const stat = buildMonsterStat(raw, "odd one|hb");
	const back = npcStat(npcFromStat(stat, {ruleset: "2024"}));
	assert.deepEqual(back, {...stat, k: null, source: "", skills: [["sleight of hand", "+4"]], actions: [stat.actions[0]]});
	assert.deepEqual([stat.size, stat.actions[0].name, stat.acText], ["Medium or Small", "Breath (Recharge 5–6)", "12, 15 (leather armor, a shield, large) with a spell, 10 + its level"]);
});

test("the longest stat block of a monster fits into an NPC", () => {
	const long = "x".repeat(STAT_LIMITS.string);
	const stat = buildMonsterStat({name: "Long", source: "HB", trait: Array.from({length: 40}, (_, i) => ({name: `T${i}`, entries: [long]})), action: [{name: "A", entries: ["cut"]}]}, "long|hb");
	const npc = npcFromStat(stat, {ruleset: "2014"});
	assert.deepEqual(npcStat(npc), {...stat, k: null, source: ""});
});

test("an NPC needs only a name, and unknown fields go away", () => {
	const npc = plain({secret: 1, note: "He is the\nmurderer", ruleset: "x"});
	assert.deepEqual([npc.name, npc.ruleset, npc.str, npc.cr, npc.hp, npc.speed.walk, "secret" in npc], ["Mira", "2024", 10, null, {average: null}, 0, false]);
	assert.ok(!JSON.stringify(npcStat(npc)).includes("murderer"), "the stat block never has the private note");
});

test("each field has a check with a clear message", () => {
	for (const x of [null, [], "x"]) assert.throws(() => parseNpc(x), ValidationError);
	refuses({name: " "}, /name is missing/);
	refuses({name: "x".repeat(81)}, /name has at most 80/);
	refuses({name: "a\u0000b"}, /name is not a text/);
	refuses({note: "x".repeat(NPC_LIMITS.note + 1)}, /note has at most/);
	refuses({str: 1.5}, /ability score must be a whole number/);
	refuses({hp: {average: -1}}, /hit points must be/);
	refuses({ac: [{ac: 100}]}, /armor class must be/);
	refuses({ac: "15"}, /armor class/);
	refuses({cr: "31x"}, /challenge rating/);
	refuses({size: ["X"]}, /size/);
	refuses({size: ["toString"]}, /size/);
	refuses({speed: {walk: "30"}}, /speed must be/);
	refuses({save: {luck: "+1"}}, /Saving throws/);
	refuses({skill: {constructor: "+1"}}, /Skills/);
	refuses({skill: {stealth: 5}}, /Skills/);
	refuses({senses: ["x".repeat(201)]}, /sense has at most 200/);
	refuses({resist: [{special: ""}]}, /defense is missing/);
	refuses({passive: 100}, /Passive/);
	refuses({from: {key: "x"}}, /copy/);
	refuses({action: [{name: "", entries: []}]}, /entry of actions is missing/);
	refuses({action: "x"}, /actions/);
	refuses({action: Array.from({length: 31}, () => ({name: "x", entries: []}))}, /at most 30/);
	refuses({action: [{name: "Bite", entries: ["x".repeat(3001)]}]}, /paragraph in "Bite" has at most 3000/);
	refuses({action: [{name: "Bite", entries: Array(61).fill("x")}]}, /at most 60/);
	refuses({trait: Array.from({length: 9}, (_, i) => ({name: `T${i}`, entries: ["x".repeat(2900)]}))}, /23,000 characters together/);
	const {action} = plain({action: [{name: "Odd", entries: ["ok", {type: "image", href: "x"}, {type: "list", items: ["a", {type: "script"}], evil: 1}, null]}]});
	assert.deepEqual(action, [{name: "Odd", entries: ["ok", {type: "list", items: ["a"]}]}]);
});

test("lines of the form become lists", () => {
	assert.deepEqual(commaParts("telepathy 1,000 ft., Common (old, rare),Elvish, "), ["telepathy 1,000 ft.", "Common (old, rare)", "Elvish"]);
	assert.deepEqual(defenseList("Fire; slashing from nonmagical attacks", ["fire", "slashing"]), ["fire", {special: "slashing from nonmagical attacks"}]);
	assert.deepEqual(armorList("15 (leather armor, shield), 17 with a spell, 12, as its owner"), [{ac: 15, from: ["leather armor", "shield"]}, {ac: 17, condition: "with a spell"}, 12, {special: "as its owner"}]);
});
