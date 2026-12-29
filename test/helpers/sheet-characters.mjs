// Two characters of the test data that together use every part of the official character sheet.
import {newCharacter, newState} from "../../shared/character.js";

export function fighter () {
	const state = newState();
	state.hp.current = 31;
	state.hp.temp = 4;
	state.inspiration = true;
	state.deathSaves = {success: 2, fail: 1};
	return {
		...newCharacter({ruleset: "2024", name: "Fig"}),
		species: {key: "testling|tst"},
		background: {key: "sentinel|tst"},
		abilities: {method: "manual", base: {str: 15, dex: 13, con: 14, int: 8, wis: 12, cha: 10}},
		levels: Array.from({length: 5}, () => ({class: "fighter|tst", hp: null})),
		subclasses: {"fighter|tst": "fighter|tst|champion|tst"},
		choices: {"L1:class:skill:0": ["athletics", "survival"], "origin:languages": ["elvish", "dwarvish"]},
		inventory: [
			{id: "a", ref: "chain mail|tst", qty: 1, equipped: true},
			{id: "b", ref: "shield|tst", qty: 1, equipped: true},
			{id: "c", ref: "longsword|tst", qty: 1, equipped: true},
			{id: "d", ref: "dagger|tst", qty: 3, equipped: true},
		],
		details: {alignment: "Lawful Good", backstory: "Grew up near the old mill.", age: "31", appearance: "Tall."},
		currency: {cp: 0, sp: 5, ep: 0, gp: 120, pp: 0},
		state,
	};
}

export const wizard = () => ({
	...newCharacter({ruleset: "2024", name: "Wiz"}),
	species: {key: "testling|tst"},
	abilities: {base: {str: 8, dex: 14, con: 14, int: 16, wis: 12, cha: 10}},
	levels: [1, 2, 3].map(() => ({class: "wizard|tst"})),
	pools: {"spells:wizard|tst:cantrips": ["spark|tst"], "spells:wizard|tst:book": ["bolt|tst"], "spells:wizard|tst:prepared": ["bolt|tst"]},
	state: {...newState(), slotsUsed: [2, 0, 0, 0, 0, 0, 0, 0, 0]},
});
