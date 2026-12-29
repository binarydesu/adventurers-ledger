// The natural weapons that the player picks for good from the text of a trait or a feat. All names and texts are invented.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {weaponOptions} from "../../shared/engine/weapon-options.js";
import {newCharacter} from "../../shared/character.js";

const HOOKS = "Your hooks are natural weapons, which you can use to make unarmed strikes. If you hit with them, you deal slashing damage equal to {@damage 1d6} + your Strength modifier.";
const GILLS = "You can breathe water.";
const FRILL = "You glow in the dark.";
const item = (name, entry) => ({type: "item", name, entry});
const block = (name, text) => ({type: "entries", name, entries: [text]});
const LIST = {type: "list", items: [item("Hooks", HOOKS), item("Gills", GILLS), item("Frill", FRILL)]};
const ASK = "Choose one of the following options:";

let idx;
before(async () => {
	const base = (await fixtureIndex()).idx;
	const species = {name: "Reefling", source: "HB", size: ["M"], speed: 30, entries: [{type: "entries", name: "Reef Body", entries: [ASK, LIST]}]};
	const feat = {name: "Reef Gift", source: "HB", category: "O", entries: ["You gain two of the following traits.", block("Hooks", HOOKS), block("Gills", GILLS), block("Frill", FRILL)]};
	idx = {...base, races: new Map(base.races).set("reefling|hb", species), feats: new Map(base.feats).set("reef gift|hb", feat)};
});

const hero = more => ({
	...newCharacter({ruleset: "2014", name: "Reef"}), abilities: {method: "manual", base: {str: 16, dex: 10, con: 10, int: 10, wis: 10, cha: 10}},
	levels: [{class: "fighter|tst", hp: null}], ...more,
});
const asked = result => result.choices.find(choice => choice.id.includes(":option:"));
const weaponsOf = result => result.sheet.attacks.map(attack => attack.name);

test("a species asks once, and only the weapon that the player picked has a row", () => {
	const reef = choices => evaluate(hero({species: {key: "reefling|hb"}, choices}), idx);
	const open = reef({});
	const {id, missing, options} = asked(open);
	assert.deepEqual([missing, options.map(o => o.label)], [true, ["Hooks", "Gills", "Frill"]]);
	assert.deepEqual(weaponsOf(open), ["Unarmed Strike"], "no weapon before the choice");
	assert.deepEqual(weaponsOf(reef({[id]: ["hooks"]})), ["Hooks", "Unarmed Strike"]);
	assert.deepEqual(weaponsOf(reef({[id]: ["gills"]})), ["Unarmed Strike"]);
});

test("a feat asks too, and it can give two options", () => {
	const gifted = choices => evaluate(hero({pools: {"extra:feats": ["reef gift|hb"]}, choices}), idx);
	const {id, count} = asked(gifted({}));
	assert.equal(count, 2);
	const result = gifted({[id]: ["hooks", "frill"]});
	assert.deepEqual(weaponsOf(result), ["Hooks", "Unarmed Strike"]);
	assert.deepEqual(result.features.filter(f => f.traitOption).map(f => f.name), ["Hooks", "Frill"]);
});

test("a list of texts without names has names from the texts", () => {
	const options = weaponOptions({name: "Reef", entries: [ASK, {type: "list", items: [HOOKS, "You can hold your breath for a very long time."]}]});
	assert.deepEqual(options.options.map(o => o.name), ["Hooks", "You can hold your breath for…"]);
});

test("a text without a weapon among its options, or with a choice that comes again, asks nothing", () => {
	const none = [
		[ASK, {type: "list", items: [item("Gills", GILLS), item("Frill", FRILL)]}],
		["Whenever you rest, choose one of the following options:", LIST],
		["As a bonus action, you gain one of the following options for 1 minute:", LIST],
		[ASK], [ASK, LIST.items[0]], [ASK, {type: "list", items: [HOOKS, 5]}], "text", [null, 5],
	];
	for (const entries of none) assert.equal(weaponOptions({name: "Reef", entries}), null, JSON.stringify(entries).slice(0, 80));
	assert.equal(weaponOptions(null), null);
});
