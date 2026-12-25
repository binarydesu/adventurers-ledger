// More of the Foundry VTT export and import: the speeds, the initiative, the points of classes and the charges of items.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex, seededRand} from "../helpers.mjs";
import {validateCharacter} from "../../shared/character.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {randomCharacter} from "../../shared/engine/random-character.js";
import {exportFoundryActor, FOUNDRY_FLAG} from "../../shared/foundry.js";
import {importFoundryActor} from "../../shared/foundry-import.js";

let idx;
before(async () => {
	({idx} = await fixtureIndex());
});

const make = (opts, extra = {}) => {
	const c = randomCharacter(idx, {level: 5, rand: seededRand(3), ...opts});
	return validateCharacter({...c, ...extra, state: {...c.state, ...extra.state}});
};
const fighter = extra => make({ruleset: "2024", classKey: "fighter|tst"}, extra);
const barbarian = extra => make({ruleset: "2014", classKey: "barbarian|ts1"}, extra);

/** The file of a character. `edit` can change what the sheet has. */
function exportJson (char, edit = () => {}) {
	const res = evaluate(char, idx);
	edit(res);
	return JSON.parse(JSON.stringify(exportFoundryActor(char, res, idx)));
}
const itemOf = (actor, name) => actor.items.find(i => i.name === name);
const modifier = (target, value) => ({id: `m-${target}`, target, value, note: null});

// -------------------------------------------------------------------------------------------------
// Speeds

test("export: a walking speed of 0 is 0 at the actor and at the species, and other speeds of 0 stay out", () => {
	const speeds = speed => {
		const actor = exportJson(fighter(), res => { res.sheet.speed = speed; });
		return [actor.system.attributes.movement, actor.items.find(i => i.type === "race").system.movement];
	};
	assert.deepEqual(speeds({walk: 0, fly: 40, swim: 0}), [{units: "ft", walk: 0, fly: 40}, {walk: 0, units: "ft"}]);
	assert.deepEqual(speeds({walk: 25}), [{units: "ft", walk: 25}, {walk: 25, units: "ft"}]);
	// Without a number on the sheet, the species has the usual speed.
	for (const speed of [{fly: 40}, {walk: null, fly: 40}, {walk: "x", fly: 40}]) assert.deepEqual(speeds(speed), [{units: "ft", fly: 40}, {walk: 30, units: "ft"}]);
});

test("export: a custom modifier that takes the whole speed away gives 0", () => {
	const actor = exportJson(fighter({customModifiers: [modifier("speed", -99)]}));
	assert.equal(actor.system.attributes.movement.walk, 0);
	assert.equal(actor.items.find(i => i.type === "race").system.movement.walk, 0);
});
