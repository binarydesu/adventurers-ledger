// The parts of each number add up to it, so the reasons on the sheet are complete. Random characters have all kinds of rules.
import assert from "node:assert/strict";
import {test} from "node:test";
import * as character from "../../shared/character.js";
import * as decisions from "../../shared/engine/decisions.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import * as dataIndex from "../../shared/engine/data-index.js";
import * as randomize from "../../shared/engine/randomize.js";
import * as random from "../../shared/engine/random-character.js";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {madeCharacters} from "../helpers/made-characters.mjs";

const {idx} = await fixtureIndex();
const rules = {...character, ...dataIndex, ...decisions, ...randomize, ...random, evaluate};
const sumOf = parts => parts.reduce((all, {value}) => all + value, 0);

/** The number at the end of the damage of an attack: 3 for "1d8+3". */
const flatOf = damage => Number(/(?:^|[+-])\d+$/.exec(damage)?.[0] || 0);

/** [name, number, parts] of each value of the sheet. */
function valuesOf (sheet) {
	return [
		["ac", sheet.ac.value, sheet.ac.parts], ["initiative", sheet.initiative, sheet.initiativeParts], ["speed", sheet.speed.walk, sheet.speedParts],
		["death save", sheet.deathSave.total, sheet.deathSave.parts],
		...Object.entries(sheet.saves).map(([ability, {total, parts}]) => [`save ${ability}`, total, parts]),
		...Object.entries(sheet.skills).map(([skill, {total, parts}]) => [skill, total, parts]),
		...Object.entries(sheet.passives.parts).map(([skill, parts]) => [`passive ${skill}`, sheet.passives[skill], parts]),
		...sheet.attacks.map(a => [`attack ${a.name}`, a.toHit, a.toHitParts]),
		...sheet.attacks.filter(a => /d/.test(a.damage)).map(a => [`damage ${a.name} ${a.damage}`, flatOf(a.damage), a.damageParts]),
		...sheet.spellcasting.classes.filter(c => c.ability).flatMap(c => [[`${c.className} dc`, c.dc, c.dcParts], [`${c.className} attack`, c.attack, c.attackParts]]),
	];
}

test("the parts of each number add up to the number, and each part has a name", () => {
	let count = 0;
	for (const {name, char, opts} of madeCharacters(rules, idx, {count: 150})) {
		for (const [value, number, parts] of valuesOf(evaluate(char, idx, opts).sheet)) {
			assert.equal(sumOf(parts), number, `${name}: ${value} ${JSON.stringify(parts)}`);
			for (const part of parts) assert.ok(part.name || part.label, `${name}: ${value} ${JSON.stringify(parts)}`);
			count++;
		}
	}
	assert.ok(count > 4000);
});
