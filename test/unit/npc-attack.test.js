// The attacks of an NPC: from the sentence of a stat block to fields, and back to the sentence of 2014 or 2024.
import {test} from "node:test";
import assert from "node:assert/strict";
import {readAttack, tidyDice, writeAttack} from "../../shared/npc/npc-attack.js";
import {npcFromStat, npcStat, parseNpc, statRuleset} from "../../shared/npc/npc.js";
import {buildMonsterStat} from "../../shared/monster-stat.js";
import {monsterAttacks} from "../../shared/engine/companions.js";

const attack = (more = {}) => ({kind: "mw", toHit: 4, reach: 5, range: null, target: "", damage: [{dice: "1d8 + 2", type: "piercing"}], extra: [], ...more});
/** Reads a sentence and writes it again. */
const again = (text, ruleset = "2014", ...more) => {
	const fields = readAttack([text, ...more]);
	return fields && writeAttack(fields, ruleset);
};

test("both forms of the sentence have the same facts", () => {
	const old = "{@atk mw,rw} {@hit 5} to hit, reach 5 ft. or range 20/60 ft., one target. {@h}6 ({@damage 1d8 + 2}) piercing damage plus 3 ({@damage 1d6}) fire damage.";
	const fresh = "{@atkr m,r} {@hit 5}, reach 5 ft. or range 20/60 ft. {@h}6 ({@damage 1d8 + 2}) Piercing damage plus 3 ({@damage 1d6}) Fire damage.";
	const fields = attack({kind: "mw,rw", toHit: 5, range: "20/60", damage: [{dice: "1d8 + 2", type: "piercing"}, {dice: "1d6", type: "fire"}]});
	assert.deepEqual([readAttack([old]), readAttack([fresh])], [fields, fields]);
	assert.deepEqual([writeAttack(fields, "2014"), writeAttack(fields, "2024")], [[old], [fresh]]);
});

test("each kind of attack comes back as it was", () => {
	for (const text of [
		"{@atk rw} {@hit 6} to hit, range 80/320 ft., one target. {@h}5 ({@damage 1d6 + 2}) piercing damage.",
		"{@atk ms} {@hit 7} to hit, reach 10 ft., one creature. {@h}10 ({@damage 3d6}) necrotic damage.",
		"{@atk ms,rs} {@hit 7} to hit, reach 5 ft. or range 120 ft., one Large or smaller creature. {@h}7 ({@damage 2d6}) damage.",
		"{@atk mw} {@hit -1} to hit, reach 0 ft., one target. {@h}1 piercing damage.",
		"{@atk mw} {@hit 5} to hit, reach 5 ft., one {@condition prone} creature. {@h}The target is {@condition grappled}.",
	]) assert.deepEqual(again(text), [text]);
	assert.equal(readAttack(["{@atk ms} {@hit 7} to hit, reach 10 ft., one creature. {@h}10 ({@damage 3d6}) necrotic damage."]).target, "one creature");
	assert.deepEqual(again("{@atkr r} {@hit 6}, range 60 ft. {@h}5 ({@damage 1d10}) Cold damage.", "2024"), ["{@atkr r} {@hit 6}, range 60 ft. {@h}5 ({@damage 1d10}) Cold damage."]);
});

test("the text behind the damage is in Extra and does not get lost", () => {
	const head = "{@atk mw} {@hit 4} to hit, reach 5 ft., one target. {@h}6 ({@damage 1d8 + 2}) piercing damage";
	for (const [rest, extra] of [
		[", and the target is {@condition prone}.", ", and the target is {@condition prone}."],
		[". If it is a creature, it falls.", "If it is a creature, it falls."],
		[". {@hom}The spear breaks.", "{@hom}The spear breaks."],
		[", or 7 ({@damage 1d10 + 2}) piercing damage with two hands.", ", or 7 ({@damage 1d10 + 2}) piercing damage with two hands."],
		[" or 7 ({@damage 1d10 + 2}) piercing damage with two hands.", "or 7 ({@damage 1d10 + 2}) piercing damage with two hands."],
		[" (half with a save).", "(half with a save)."],
	]) {
		const fields = readAttack([head + rest]);
		assert.deepEqual([fields.damage.length, fields.extra], [1, [extra]], rest);
		assert.deepEqual(writeAttack(fields, "2014"), [head + rest]);
	}
	const list = {type: "list", items: ["One", "Two"]};
	assert.deepEqual(again(`${head}.`, "2014", list), [`${head}.`, list]);
	assert.deepEqual(writeAttack(attack({extra: [list]}), "2014"), [`${head}.`, list]);
	const four = `${head} plus 3 ({@damage 1d6}) fire damage plus 3 ({@damage 1d6}) cold damage plus 3 ({@damage 1d6}) acid damage.`;
	assert.deepEqual([readAttack([four]).damage.length, readAttack([four]).extra], [3, ["plus 3 ({@damage 1d6}) acid damage."]]);
	assert.deepEqual(again(four), [four]);
});

test("small slips of a book are no reason for free text", () => {
	const text = "{@atk mw,rw} {@hit 5} to hit, reach 5 ft. or range 20/60 ft., one target. {@h}6 ({@damage 1d8 + 2}) piercing damage plus 3 ({@damage 1d6}) fire damage.";
	for (const slip of [text.replace("or range", "or ranged"), text.replace("or range", "and range"), text.replace("1d8 + 2", "1d8+2"), text.replace("@hit 5", "@hit +5"), text.replace("damage plus", "damage, plus"), text.replace("damage plus", "damage and"), text.replace("to hit,  ", "to hit, ")]) assert.deepEqual(again(slip), [text], slip);
});

test("an attack that does not fit stays free text", () => {
	for (const text of [
		"The guard makes two attacks.", "", "{@atk mw} automatic hit, reach 5 ft., one target. {@h}5 piercing damage.",
		"{@atk mw} {@hit 5} to hit (with advantage in the dark), reach 5 ft., one target. {@h}6 ({@damage 1d8 + 2}) piercing damage.",
		"{@atk mw} {@hit 5} to hit, reach 5 ft., one target. {@h}9 ({@damage 1d8 + 2}) piercing damage.", // the average of the book is another one
		"{@atkr m} {@hitYourSpellAttack}, reach 5 ft. {@h}6 ({@damage 1d8 + 2}) Force damage.",
		"{@atk mw} {@hit 5} to hit, reach 5 ft., one target.",
	]) assert.equal(readAttack([text]), null, text);
	for (const entries of [undefined, null, [], [{type: "list", items: []}], ["As a reaction:", "{@atk mw} {@hit 5} to hit, reach 5 ft., one target. {@h}1 piercing damage."]]) assert.equal(readAttack(entries), null);
});

test("the copy of a monster reads its attacks into fields, and the rest of the app reads them as before", () => {
	const sentence = "{@atk mw} {@hit 5} to hit, reach 5 ft., one target. {@h}6 ({@damage 1d8 + 2}) piercing damage plus 3 ({@damage 1d6}) fire damage, or 7 ({@damage 1d10 + 2}) piercing damage if it is large.";
	const entry = {name: "Stab", entries: [sentence]};
	const stat = buildMonsterStat({name: "Guard", source: "HB", trait: [entry], action: [{name: "Multiattack", entries: ["Two stabs."]}, entry], bonus: [entry], reaction: [entry], legendary: [entry]}, "guard|hb");
	const npc = npcFromStat(stat, {ruleset: "2014"});
	assert.deepEqual([npc.action[0].attack, "entries" in npc.action[1], npc.action[1].attack.damage.length], [undefined, false, 2]);
	assert.deepEqual([npc.trait[0].attack, npc.legendary[0].attack, !npc.bonus[0].attack, !npc.reaction[0].attack], [undefined, undefined, false, false]);
	assert.deepEqual(npcStat(npc), {...stat, k: null, source: ""});
	const modern = npcStat({...npc, ruleset: "2024"});
	assert.match(modern.actions[1].entries[0], /^\{@atkr m\} \{@hit 5\}, reach 5 ft\. \{@h\}6 .* Piercing damage plus/);
	const facts = s => monsterAttacks(s).map(({text: _text, ...a}) => a);
	assert.deepEqual(facts(modern).map(({kind: _kind, ...a}) => a), facts(stat).map(({kind: _kind, ...a}) => a));
	assert.equal(facts(modern)[0].damage[2].or, true, "a second way to hit is no part of the sum");
});

test("the form of the attacks says which rules a stat block has", () => {
	const of = text => statRuleset(buildMonsterStat({name: "A", source: "HB", action: [{name: "B", entries: [text]}]}, "a|hb"));
	assert.deepEqual([of("{@atk mw} {@hit 1}"), of("{@atkr m} {@hit 1}"), of("Runs.")], ["2014", "2024", null]);
});

test("the server checks each field of an attack", () => {
	const parse = more => parseNpc({name: "x", action: [{name: "Stab", attack: attack(more)}]}).action[0].attack;
	assert.deepEqual(parse({secret: 1, damage: [{dice: "2D6+1", type: "", x: 1}, {dice: "007", type: "cold"}]}), attack({damage: [{dice: "2d6 + 1", type: ""}, {dice: "7", type: "cold"}]}));
	for (const [more, pattern] of [
		[{kind: "x"}, /not valid/], [{kind: "toString"}, /not valid/], [{toHit: "4"}, /attack bonus/], [{toHit: 100}, /attack bonus/], [{reach: 1.5}, /reach/], [{range: "20-60"}, /range/], [{range: 60}, /range/], [{target: 5}, /target/i],
		[{damage: [{dice: "1d8 + x", type: ""}]}, /such as 1d8/], [{damage: [{dice: 5, type: ""}]}, /such as 1d8/], [{damage: [null]}, /such as 1d8/], [{damage: [{dice: "1d4", type: "love"}]}, /damage type/], [{damage: Array(4).fill({dice: "1", type: ""})}, /at most 3/],
		[{extra: ["x".repeat(3001)]}, /at most 3000/], [{extra: ["x".repeat(2990)]}, /at most 3000/],
	]) assert.throws(() => parse(more), pattern, JSON.stringify(more).slice(0, 80));
	for (const value of [null, 5, "x"]) assert.throws(() => parseNpc({name: "x", action: [{name: "Stab", attack: value}]}), /not valid/);
	assert.deepEqual(parseNpc({name: "x", trait: [{name: "Stab", attack: attack(), entries: ["text"]}]}).trait, [{name: "Stab", entries: ["text"]}], "a trait is always text");
});

test("dice have one form", () => {
	assert.deepEqual(["2d6+3", " 1D8 − 1", "5", "0", "", "2x6", "3+4", "1d8+", "9999", "d6"].map(tidyDice), ["2d6 + 3", "1d8 - 1", "5", "0", null, null, null, null, null, "d6"]);
});
