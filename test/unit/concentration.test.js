import {test} from "node:test";
import assert from "node:assert/strict";
import {CHECK_LIMIT, concentrationDc, hpSnapshot, noteHit, correctHit, mergeHits, closeCheck, setConcentration, pendingChecks, canAdjustHp} from "../../shared/engine/concentration.js";
import {damageWildShape} from "../../shared/engine/companions.js";
import {newState, validateState} from "../../shared/character.js";

const MAX = 20;
const concentrating = (hp = {current: 20, temp: 0}) => ({...newState(), hp: {...hp}, concentration: "blur|tst"});
/** Take damage as the sheet does it: remember the state before, change the hit points, note the hit. */
function hit (s, n, id = `hit-${n}`) {
	const before = hpSnapshot(s);
	Object.assign(s, damageWildShape(s, n, MAX).state);
	noteHit(s, {id, damage: n, before});
}

test("the DC is half the damage, at least 10, and at most 30 with the 2024 rules", () => {
	for (const [damage, dc] of [[1, 10], [20, 10], [21, 10], [22, 11], [45, 22]]) assert.equal(concentrationDc(damage, "2024"), dc, `damage ${damage}`);
	assert.equal(concentrationDc(90, "2024"), 30);
	assert.equal(concentrationDc(90, "2014"), 45);
});

test("a hit while concentrating asks for a save. Without concentration or damage it does not", () => {
	const s = concentrating();
	hit(s, 6);
	assert.deepEqual(pendingChecks(s).map(c => [c.damage, c.spell]), [[6, "blur|tst"]]);
	const calm = {...concentrating(), concentration: null};
	hit(calm, 6);
	assert.equal(pendingChecks(calm).length, 0);
	const none = concentrating();
	noteHit(none, {id: "x", damage: 0, before: hpSnapshot(none)});
	assert.equal(pendingChecks(none).length, 0);
});

test("correcting the damage moves the hit points with it, also through temporary hit points", () => {
	const s = concentrating({current: 20, temp: 4});
	hit(s, 5, "a");
	assert.deepEqual(s.hp, {current: 19, temp: 0});
	assert.equal(canAdjustHp(s, "a"), true);
	assert.deepEqual(correctHit(s, "a", 12, MAX), {adjusted: true});
	assert.deepEqual(s.hp, {current: 12, temp: 0});
	assert.equal(pendingChecks(s)[0].damage, 12);
	correctHit(s, "a", 3, MAX);
	assert.deepEqual(s.hp, {current: 20, temp: 1}, "the temporary hit points come back");
	correctHit(s, "a", 0, MAX);
	assert.deepEqual(s.hp, {current: 20, temp: 4});
	assert.equal(pendingChecks(s).length, 0, "no damage, no save");
});

test("after another change of the hit points, a correction changes only the save", () => {
	const s = concentrating();
	hit(s, 8, "a");
	s.hp.current += 3;
	assert.equal(canAdjustHp(s, "a"), false);
	assert.deepEqual(correctHit(s, "a", 30, MAX), {adjusted: false});
	assert.equal(s.hp.current, 15);
	assert.equal(pendingChecks(s)[0].damage, 30);
});

test("a correction works through the hit point pool of a wild shape form", () => {
	const s = {...concentrating(), wildShape: {form: "wolf|tst", name: "Wolf", hp: 11, hpMax: 11, pool: true}};
	hit(s, 4, "a");
	assert.equal(s.wildShape.hp, 7);
	correctHit(s, "a", 14, MAX);
	assert.equal(s.wildShape, null, "the form ends");
	assert.equal(s.hp.current, 17, "and the rest carries over");
	correctHit(s, "a", 2, MAX);
	assert.equal(s.wildShape.hp, 9, "the form comes back");
	assert.equal(s.hp.current, 20);
});

test("leaving a form without its own pool does not block the correction, and the form stays gone", () => {
	const s = {...concentrating(), wildShape: {form: "wolf|tst", name: "Wolf", hp: 11, hpMax: 11, pool: false}};
	hit(s, 4, "a");
	s.wildShape = null;
	assert.equal(canAdjustHp(s, "a"), true);
	correctHit(s, "a", 6, MAX);
	assert.equal(s.hp.current, 14);
	assert.equal(s.wildShape, null);
});

test("two entries for one hit can become one, and a check can be closed", () => {
	const s = concentrating();
	hit(s, 15, "a");
	hit(s, 9, "b");
	assert.equal(canAdjustHp(s, "a"), false);
	assert.equal(canAdjustHp(s, "b"), true);
	mergeHits(s);
	assert.deepEqual(pendingChecks(s).map(c => [c.id, c.damage]), [["b", 24]]);
	correctHit(s, "b", 22, MAX);
	assert.equal(s.hp.current, 0);
	assert.equal(canAdjustHp(s, "b"), true);
	closeCheck(s, "b");
	assert.equal(pendingChecks(s).length, 0);
	assert.equal(s.concentration, "blur|tst");
});

test("a new concentration and its end drop the open saves, and the list stays short", () => {
	const s = concentrating();
	for (let i = 0; i < CHECK_LIMIT + 3; ++i) hit(s, 1, `h${i}`);
	assert.equal(pendingChecks(s).length, CHECK_LIMIT);
	setConcentration(s, null);
	assert.equal(s.concentration, null);
	assert.deepEqual(s.concentrationChecks, []);
	setConcentration(s, "blur|tst");
	assert.equal(pendingChecks(s).length, 0);
});

test("the server keeps open saves and refuses bad ones", () => {
	const s = concentrating();
	hit(s, 7, "a1b2c3");
	assert.deepEqual(validateState(structuredClone(s)).concentrationChecks, s.concentrationChecks);
	assert.deepEqual(validateState({}).concentrationChecks, []);
	// A check for another spell than the current one is old news.
	assert.deepEqual(validateState({...structuredClone(s), concentration: null}).concentrationChecks, []);
	assert.throws(() => validateState({...structuredClone(s), concentrationChecks: [{...s.concentrationChecks[0], damage: -1}]}));
	assert.throws(() => validateState({...structuredClone(s), concentrationChecks: Array.from({length: CHECK_LIMIT + 1}, () => s.concentrationChecks[0])}));
});

test("clicks in a row on the minus button are one hit with one save", () => {
	const s = concentrating();
	const click = id => {
		const before = hpSnapshot(s);
		Object.assign(s, damageWildShape(s, 1, MAX).state);
		noteHit(s, {id, damage: 1, before, step: true});
	};
	click("a");
	click("b");
	click("c");
	assert.deepEqual(pendingChecks(s).map(c => [c.damage, c.before.hp.current, c.after.hp.current]), [[3, 20, 17]]);
	validateState(s); // The id keeps the form that the server accepts.
	hit(s, 5);
	click("d");
	assert.deepEqual(pendingChecks(s).map(c => c.damage), [3, 5, 1], "a typed hit between the clicks stands alone");
	s.hp.current = 20;
	click("e");
	assert.deepEqual(pendingChecks(s).map(c => c.damage), [3, 5, 1, 1], "a changed value starts a new hit");
});
