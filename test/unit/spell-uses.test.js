// The data can give a spell without a limit, although the text of the trait has one.
import {test} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {newCharacter} from "../../shared/character.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {correctUses, spellUses} from "../../shared/engine/spell-uses.js";

const read = (...entries) => Object.fromEntries([...spellUses([{type: "entries", name: "Gift", entries}])].map(([name, {per}]) => [name, per]));
const LONG = "until you finish a long rest";

test("spell uses in a text: the forms that the books have", () => {
	assert.deepEqual(read(`You can cast the {@spell fog|tst} spell with this trait. Once you cast the spell with this trait, you can't do so again ${LONG}.`), {fog: "daily"});
	assert.deepEqual(read(`You can cast {@spell fog} and {@spell mist} with this trait. Once you cast either of these spells with this trait, you can't cast that spell with it again ${LONG}.`), {fog: "daily", mist: "daily"});
	assert.deepEqual(read(`You can cast the {@spell fog} spell once with this trait, and you regain the ability to cast it this way when you finish a long rest.`), {fog: "daily"});
	assert.deepEqual(read("You learn the {@spell fog} spell and can cast it once without expending a spell slot. You regain the ability to cast it in this way when you finish a short or long rest."), {fog: "rest"});
});

test("spell uses in a text: a spell without a limit keeps none", () => {
	assert.deepEqual(read(`You can cast {@spell fog} an unlimited number of times with this trait. You can also cast {@spell mist} with this trait. Once you cast it, you can't do so again ${LONG}.`), {mist: "daily"});
	assert.deepEqual(read("You can cast {@spell fog} at will, without expending a spell slot."), {});
	assert.deepEqual(read(`You can use your wings. Once you use this trait, you can't use it again ${LONG}. You know {@spell fog}.`), {});
	assert.deepEqual(read("When you roll a 1, you regain the ability to cast it when you finish a long rest."), {});
	assert.deepEqual([...spellUses(undefined)], []);
});

for (const [ruleset, edition, cls] of [["2014", "classic", "barbarian|ts1"], ["2024", "one", "fighter|tst"]]) {
	test(`spell uses in a text (${ruleset}): the spell of a species gets a counter, and a cantrip or a spell at will does not`, async () => {
		const {idx} = await fixtureIndex();
		const [spell, cantrip] = [1, 0].map(level => [...idx.spells.values()].filter(s => s.level === level));
		const [once, often] = spell;
		const uid = s => `${s.name}|${s.source}`.toLowerCase();
		const misty = {
			name: "Mistling", source: "TST", edition, size: ["M"], speed: 30,
			additionalSpells: [{ability: "cha", known: {1: [`${uid(cantrip[0])}#c`]}, innate: {1: [uid(once), uid(often)]}}],
			entries: [{type: "entries", name: "Mist", entries: [
				`You know the {@spell ${cantrip[0].name}} cantrip. You can cast {@spell ${often.name}} an unlimited number of times with this trait. You can also cast {@spell ${once.name}} with this trait.`,
				`Once you cast it, you can't do so again ${LONG}.`,
			]}],
		};
		const own = {...idx, races: new Map([...idx.races, ["mistling|tst", misty]])};
		const char = {...newCharacter({ruleset, name: "A"}), species: {key: "mistling|tst"}, levels: [{class: cls, hp: null}]};
		const {resources, spellcasting} = evaluate(char, own).sheet;
		const ofSpecies = resources.filter(r => r.origin.type === "species").map(({name, max, recharge}) => ({name, max, recharge}));
		assert.deepEqual(ofSpecies, [{name: once.name, max: 1, recharge: "long"}], "one counter, not a second one for the trait");
		assert.deepEqual(spellcasting.other.find(s => s.name === often.name).uses, {will: true});
	});
}

test("a use that the data shares between two spells counts for each when the text says so", () => {
	const text = `You can cast {@spell fog} and {@spell mist}. Once you cast either of these spells with this trait, you can't cast that spell with it again ${LONG}.`;
	const shared = `You can cast {@spell fog} and {@spell mist}. Once you cast either of these spells with this trait, you can't do so again ${LONG}.`;
	const uses = {per: "daily", count: 1};
	const corrected = entry => correctUses(uses, false, spellUses([entry]).get("mist"));
	assert.deepEqual([corrected(text), corrected(shared)], [{...uses, each: true}, uses]);
	assert.deepEqual(correctUses({...uses, by: "pb"}, false, spellUses([text]).get("mist")), {...uses, by: "pb"});
});
