// Rules that the pages ask for: hit points without a roll, the numbers of exhaustion, the point buy of a class, and the
// Constitution save for the concentration.
import {test} from "node:test";
import assert from "node:assert/strict";
import {averageHp} from "../../shared/engine/hit-points.js";
import {exhaustionLoss} from "../../shared/engine/curated.js";
import {pointBuyFor} from "../../shared/engine/randomize.js";
import {concentrationSave} from "../../shared/engine/concentration.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {ABILITIES, POINT_COST} from "../../shared/util.js";
import {newCharacter} from "../../shared/character.js";
import {fixtureIndex} from "../helpers/helpers.mjs";

test("the hit points of a level without a roll", () => {
	assert.deepEqual([6, 8, 10, 12].map(averageHp), [4, 5, 6, 7]);
});

test("exhaustion of the 2024 rules lowers rolls and speeds, and the sheet has the same numbers", async () => {
	assert.deepEqual([exhaustionLoss("2024", 3), exhaustionLoss("2024", 0), exhaustionLoss("2014", 3)], [{d20: 6, speed: 15}, {d20: 0, speed: 0}, {d20: 0, speed: 0}]);
	const {idx} = await fixtureIndex();
	const char = {...newCharacter({ruleset: "2024", name: "Tired"}), species: {key: "testling|tst"}, levels: [{class: "fighter|tst", hp: null}]};
	const at = exhaustion => evaluate({...char, state: {...char.state, exhaustion}}, idx).sheet;
	const [fresh, tired] = [at(0), at(2)];
	assert.deepEqual([fresh.saves.con.total - tired.saves.con.total, fresh.speed.walk - tired.speed.walk], [4, 10]);
});

test("the point buy of a class costs 27 points and favors its main abilities", () => {
	const scores = pointBuyFor(["wis", "con", "dex", "str"]);
	assert.deepEqual(scores, {str: 8, dex: 15, con: 15, int: 8, wis: 15, cha: 8});
	assert.equal(ABILITIES.reduce((n, ab) => n + POINT_COST[scores[ab]], 0), 27);
});

test("the save for the concentration: the character, a form, and a form with a better number of its own", () => {
	const sheet = {pb: 3, pbDie: null, saves: {con: {total: 5, prof: 1}}, effectBonus: {save: 1, "save.con": 0}};
	const form = (con, saves = []) => ({abil: [10, 10, con, 10, 10, 10], saves});
	assert.equal(concentrationSave(sheet, null), 5);
	assert.equal(concentrationSave({...sheet, saves: {con: {total: 2, dice: "2+1d6", prof: 1}}}, null), "2+1d6");
	assert.equal(concentrationSave(sheet, form(16)), 3 + 3 + 1);
	assert.equal(concentrationSave(sheet, form(16, [["con", "+9"]])), 10);
	assert.equal(concentrationSave({...sheet, saves: {con: {total: 2, prof: 0}}}, form(16)), 3 + 1);
});
