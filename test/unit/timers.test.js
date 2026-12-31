// What lasts only for some turns: how long a text says, how the turns count at the table and by hand, and what ends. All texts are made up.
import {test} from "node:test";
import assert from "node:assert/strict";
import {runKeeper} from "../helpers/keeper.mjs";
import {setConcentration} from "../../shared/engine/concentration.js";
import {durationIn, spellDuration} from "../../shared/engine/durations.js";
import {durationsFor} from "../../shared/engine/duration-of.js";
import {restState} from "../../shared/engine/rest.js";
import {bringBack, followTurns, forgetEnded, keepTimers, nextTurn, setTimer, timeLeft} from "../../shared/engine/timers.js";
import {putSpellEffect} from "../../shared/engine/spell-effects.js";
import {newState, validateState} from "../../shared/character.js";
import {ownTurns} from "../../shared/used-actions.js";

const RULESETS = ["2014", "2024"];
const named = (name, ...entries) => ({name, entries});
const BLESS = "bless|phb";
const minute = {name: "Bless", duration: [{type: "timed", duration: {type: "minute", amount: 1}, concentration: true}], entries: []};
const round = (...entries) => ({duration: [{type: "timed", duration: {type: "round", amount: 1}}], entries});

test("a sentence names a duration in rounds, or the edge of the next turn", () => {
	const known = {
		"The shell lasts for 1 minute.": 10,
		"For 3 rounds, you glow.": 3,
		"You glow for one minute.": 10,
		"You have it until the end of your next turn.": "next-end",
		"It stays until the start of your next turn.": "next-start",
		"The form lasts for 10 minutes.": null,
		"You glow for 1 hour.": null,
		"The mask lasts for 3 rounds for each level of the slot.": null,
		"You glow.": null,
	};
	for (const [line, duration] of Object.entries(known)) assert.equal(durationIn(line), duration, line);
});

test("the states of a feature have the duration of its text, in both rules", () => {
	const lasts = (...entries) => RULESETS.map(ruleset => runKeeper({ruleset, features: [named("Shell", ...entries)]}).sheet.states[0].lasts);
	const cold = "While the shell is active, you have resistance to cold damage.";
	assert.deepEqual(lasts("You grow a shell as a bonus action.", cold, "Your shell lasts for 1 minute."), [10, 10]);
	assert.deepEqual(lasts("As an action, you gain resistance to cold damage until the start of your next turn."), ["next-start", "next-start"]);
	assert.deepEqual(lasts("As an action, you gain resistance to cold damage for 10 minutes."), [null, null]);
	// The time of a target is not the one of the shell.
	assert.deepEqual(lasts("For 1 minute, you gain the following benefits:", {type: "list", items: ["You have resistance to cold damage.", "The target is frightened until the end of your next turn."]}), [10, 10]);
});

test("a state that the player can make longer does not end by itself", () => {
	const text = "While your Shell is active, you have resistance to cold damage. The Shell lasts until the end of your next turn. You can extend the Shell for another round.";
	assert.equal(runKeeper({features: [named("Shell", text)]}).sheet.states[0].lasts, null);
});

test("a spell has the duration of its data, and one round ends where its text says", () => {
	assert.equal(spellDuration(minute), 10);
	assert.equal(spellDuration(round("It lasts until the end of your next turn.")), "next-end");
	assert.equal(spellDuration(round("It lasts until the start of your next turn.")), "next-start");
	assert.equal(spellDuration({duration: [{type: "timed", duration: {type: "hour", amount: 1}}]}), null);
	assert.equal(spellDuration({duration: [{type: "instant"}]}), null);
	for (const broken of [null, {}, {duration: "x"}, {duration: [{type: "timed"}]}, {duration: [{type: "timed", duration: {type: "__proto__", amount: 1}}]}]) assert.equal(spellDuration(broken), null);
});

const conditions = (...keys) => ({...newState(), conditions: keys});
const POISONED = "condition:poisoned|phb";

test("by hand, the next turn ends what lasts until then", () => {
	const after = (duration, turns) => {
		const s = conditions("poisoned|phb");
		setTimer(s, POISONED, duration);
		for (let i = 0; i < turns; ++i) nextTurn(s);
		return s.conditions.length;
	};
	assert.deepEqual([after("end", 0), after("end", 1)], [1, 0]);
	assert.deepEqual([after("next-start", 0), after("next-start", 1)], [1, 0]);
	assert.deepEqual([after("next-end", 1), after("next-end", 2)], [1, 0]);
	assert.deepEqual([after(10, 9), after(10, 10)], [1, 0]);
	assert.deepEqual([after(null, 30)], [1]);
});

test("the sheet names the time that is left", () => {
	const s = conditions("poisoned|phb");
	const left = () => timeLeft(s, POISONED);
	assert.equal(left(), null);
	setTimer(s, POISONED, 10);
	assert.deepEqual(left(), {duration: "rounds", rounds: 10});
	setTimer(s, POISONED, "next-end");
	assert.deepEqual(left(), {duration: "next-end"});
	nextTurn(s);
	assert.deepEqual(left(), {duration: "end"});
});

const figure = (id, characterId) => ({id, characterId, kind: characterId ? "pc" : "npc", name: id, conditions: []});
/** A fight of a goblin before and an ogre behind the character. */
const fight = (round, turn) => ({started: true, round, turn, combatants: [figure("goblin"), figure("own", "mira"), figure("ogre")]});

test("the own turns of a fight: the last one that began and the last one that is over", () => {
	const turns = (...at) => ownTurns(fight(...at), "mira");
	assert.deepEqual([turns(2, 0), turns(2, 1), turns(2, 2)], [{started: 1, ended: 1}, {started: 2, ended: 1}, {started: 2, ended: 2}]);
	assert.equal(ownTurns({...fight(2, 1), started: false}, "mira"), null);
	assert.equal(ownTurns(fight(2, 1), "somebody"), null);
	// A hidden figure has its turn. The player only sees that it is not the own one.
	const hidden = {...fight(2, 1), currentId: null};
	assert.deepEqual([ownTurns(hidden, "mira", 1), ownTurns(hidden, "mira", 2)], [{started: 1, ended: 1}, {started: 2, ended: 2}]);
});

test("at the table, each own turn counts once, also with two open sheets and after a break", () => {
	const s = conditions("poisoned|phb");
	setTimer(s, POISONED, 3);
	const follow = (state, ...at) => followTurns(state, ownTurns(fight(...at), "mira", state.turns?.started));
	assert.equal(follow(s, 1, 0), true);
	assert.equal(follow(s, 1, 1), true);
	const second = structuredClone(s);
	assert.equal(follow(second, 1, 1), false);
	assert.deepEqual(timeLeft(s, POISONED), {duration: "rounds", rounds: 2});
	follow(s, 1, 0); // the DM goes one turn back and forward again
	follow(s, 1, 1);
	assert.deepEqual(timeLeft(s, POISONED), {duration: "rounds", rounds: 2});
	follow(s, 3, 2); // the sheet was closed for two rounds
	assert.deepEqual([s.conditions, s.timers], [[], undefined]);
});

test("something that lasts until the end of the next turn, taken before and during the own turn", () => {
	const start = (...at) => {
		const s = {...conditions("poisoned|phb"), turns: ownTurns(fight(...at), "mira")};
		setTimer(s, POISONED, "next-end");
		return s;
	};
	const isOn = (s, ...at) => {
		followTurns(s, ownTurns(fight(...at), "mira", s.turns.started));
		return s.conditions.length === 1;
	};
	const before = start(2, 0);
	assert.deepEqual([isOn(before, 2, 1), isOn(before, 2, 2)], [true, false]);
	const during = start(2, 1);
	assert.deepEqual([isOn(during, 2, 2), isOn(during, 3, 1), isOn(during, 3, 2)], [true, true, false]);
});

test("a new fight starts to count again, and without a fight nothing of it stays", () => {
	const s = {...conditions("poisoned|phb"), turns: {started: 8, ended: 8}};
	setTimer(s, POISONED, 5);
	followTurns(s, {started: 1, ended: 0});
	assert.deepEqual([s.turns, s.timers[POISONED].left], [{started: 1, ended: 0}, 5]);
	assert.equal(followTurns(s, null), true);
	assert.deepEqual([s.turns, s.timers[POISONED].left], [undefined, 5]);
	assert.equal(followTurns(conditions("poisoned|phb"), {started: 1, ended: 0}), false);
});

test("what ended can come back until the next own turn, and then has no end", () => {
	const s = conditions("poisoned|phb");
	setTimer(s, POISONED, "next-start");
	nextTurn(s);
	assert.deepEqual([s.conditions, s.ended], [[], [{key: POISONED, value: true}]]);
	const back = structuredClone(s);
	bringBack(back, POISONED);
	keepTimers(s, back, () => 10);
	assert.deepEqual([back.conditions, back.ended, back.timers], [["poisoned|phb"], undefined, undefined]);
	const again = structuredClone(s);
	again.conditions = ["poisoned|phb"]; // the player sets it a second time
	keepTimers(s, again, () => 10);
	assert.deepEqual([again.ended, again.timers[POISONED].left], [undefined, 10]);
	const closed = structuredClone(s);
	forgetEnded(closed, POISONED);
	assert.equal(closed.ended, undefined);
	nextTurn(s);
	assert.equal(s.ended, undefined);
});

const durations = durationsFor({spells: new Map([[BLESS, minute]])});
/** A change of the play state as the sheet makes it. */
function change (s, fn) {
	const before = structuredClone(s);
	fn(s);
	keepTimers(before, s, durations);
}

test("a concentration takes its own effects with it, and both come back together", () => {
	const s = newState();
	change(s, x => setConcentration(x, BLESS));
	change(s, x => putSpellEffect(x, BLESS));
	assert.deepEqual(s.timers, {concentration: {at: "start", left: 10}});
	for (let i = 0; i < 10; ++i) nextTurn(s);
	assert.deepEqual([s.concentration, s.spellEffects, s.ended.map(({key}) => key)], [null, undefined, ["concentration"]]);
	const checked = validateState(s);
	assert.deepEqual(checked.ended, s.ended);
	bringBack(checked, "concentration");
	assert.deepEqual([checked.concentration, checked.spellEffects], [BLESS, {[BLESS]: {own: true}}]);
});

test("a spell of somebody else has a time of its own, and starts again with a new cast", () => {
	const s = newState();
	change(s, x => putSpellEffect(x, BLESS));
	nextTurn(s);
	assert.equal(s.timers[`spell:${BLESS}`].left, 9);
	change(s, x => putSpellEffect(x, BLESS));
	assert.equal(s.timers[`spell:${BLESS}`].left, 10);
	change(s, x => {
		delete x.spellEffects;
	});
	assert.equal(s.timers, undefined);
});

test("the player can take the end away, and it stays away", () => {
	const s = newState();
	change(s, x => putSpellEffect(x, BLESS));
	change(s, x => setTimer(x, `spell:${BLESS}`, null));
	change(s, x => {
		x.hp.temp = 3;
	});
	assert.equal(s.timers, undefined);
});

test("a rest ends all that counts turns", () => {
	const s = conditions("poisoned|phb", "prone|phb");
	setTimer(s, POISONED, 5);
	const {sheet} = runKeeper({char: {state: s}});
	const after = restState({ruleset: "2024", state: s}, sheet, "short");
	assert.deepEqual([after.conditions, after.timers, after.ended], [["prone|phb"], undefined, undefined]);
});

test("the check of a play state keeps timers only for what is on, and refuses other data", () => {
	const s = {...conditions("poisoned|phb"), turns: {started: 2, ended: 1}, timers: {[POISONED]: {at: "end", left: 1}, "spell:x|y": {at: "end", left: 1}, "bad": {at: "end", left: 1}, "__proto__x": 3}};
	const checked = validateState(s);
	assert.deepEqual([checked.timers, checked.turns], [{[POISONED]: {at: "end", left: 1}}, {started: 2, ended: 1}]);
	assert.equal(validateState({...newState(), turns: {started: 2, ended: 1}}).turns, undefined);
	assert.throws(() => validateState({...s, timers: {[POISONED]: {at: "end", left: 1e9}}}));
	const ended = [{key: "state:state-x", value: "<b>"}, {key: "concentration", value: {spell: 3}}, {key: "constructor:x", value: 1}, null];
	assert.equal(validateState({...newState(), ended}).ended, undefined);
});
