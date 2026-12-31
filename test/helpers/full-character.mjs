// A character with a value in each field, for the tests of the lists that name the fields of a character. Such a test fails
// when the code reads a field that is not here.
import {newCharacter} from "../../shared/character.js";

const PICTURE = "data:image/png;base64,AA==";
const build = {levels: [{class: "wizard|tst", hp: 4}], subclasses: {"wizard|tst": "seer|tst"}, choices: {"L1:x": "one"}, pools: {"L1:y": ["bolt|tst"]}};

export const fullState = {
	hp: {current: 3, temp: 2}, deathSaves: {success: 1, fail: 2}, hitDiceUsed: {d6: 1}, slotsUsed: [1, 0, 0, 0, 0, 0, 0, 0, 0],
	cover: "half", pactUsed: 1, spellPoints: {used: 3, high: [6]}, resourcesUsed: {rage: 1}, modes: {"state-rage": "on"},
	paid: {"state-rage": {rage: 1}}, conditions: ["poisoned|tst"], masteryMarks: [{id: "m1", mastery: "vex|tst", until: "end"}],
	exhaustion: 1, concentration: "bless|tst", inspiration: true, xp: 300, scoreChange: {hon: 1}, activeEffects: ["e1"],
	companionHp: {c1: {current: 1, temp: 0}}, spellEffects: {"bless|tst": {own: true}},
	wildShape: {form: "wolf|tst", name: "Wolf", hp: 1, hpMax: 2, pool: true},
	concentrationChecks: [{id: "q1", spell: "bless|tst", damage: 5, before: {hp: {current: 8, temp: 0}}, after: {hp: {current: 3, temp: 0}}}],
	timers: {"condition:poisoned|tst": {at: "end", left: 2}}, turns: {started: 1, ended: 0}, ended: [{key: "effect:gone", value: true}],
};

export const fullCharacter = {
	...newCharacter({name: "Full"}), ruleset: "2014", sourcePolicy: {mode: "whitelist", list: ["TST"]},
	abilities: {
		method: "roll", base: {str: 12, dex: 10, con: 10, int: 10, wis: 10, cha: 10}, rolled: [12, 10, 10, 10, 10, 10], more: {hon: 11}, moreRolled: {hon: 11},
		rollFormula: "4d6kh3",
	}, species: {key: "elf|tst"}, background: {key: "sage|tst", customName: "Hermit"},
	...build, plan: build, copiedSpells: {"wizard|tst": ["bolt|tst"]},
	inventory: [
		{id: "i1", ref: "rope|tst", qty: 1, container: "i2"}, {id: "i2", ref: "sack|tst", qty: 1, bag: true}, {id: "i3", ref: "bow|tst", qty: 1, ammo: "i4"},
		{id: "i4", custom: {name: "Arrow", weight: 1}, qty: 5}, {id: "i5", variant: "+1|tst", base: "sword|tst", qty: 1},
	], currency: {cp: 1, sp: 1, ep: 1, gp: 1, pp: 1}, startingGear: {ids: ["i1"], cp: 1},
	customModifiers: [{id: "m1", target: "ac", value: 1}], customDefenses: [{id: "d1", kind: "resist", value: "fire"}], favorites: ["skill:arcana"],
	effects: [{id: "e1", name: "Effect", until: null, changes: [{target: "ac", value: 1}]}], customResources: [{id: "r1", name: "Luck", max: 2}],
	companions: [{id: "c1", monster: "wolf|tst", name: "Rex"}], actionList: {hidden: ["a"], added: []}, criticalRule: "perkins", details: Object.fromEntries([
		"alignment", "age", "height", "weight", "eyes", "skin", "hair", "faith", "appearance", "personality", "ideals", "bonds", "flaws",
		"backstory", "allies", "notes", "player",
	].map(field => [field, "text"])),
	journal: [{id: "j1", date: "", title: "T", text: ""}], portrait: PICTURE, crest: {figure: "owl"}, avatar: {hat: "crown"}, picture: "crest",
	state: fullState,
};
