// The features of a class that say how it casts, also when the class names a feature with an object: 5etools does this for
// a feature that belongs to a choice, as {classFeature, gainSubclassFeature}.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter} from "../../shared/character.js";
import {createIndex} from "../../shared/engine/data-index.js";

const RITUALS = {"Ritual Casting": "You can cast a ritual that is in your spellbook.", "Ritual Adept": "You can cast each ritual of your spellbook."};
const refTo = (feature, name) => `${feature}|${name}|HB|1`;
let idx;
before(async () => {
	const data = JSON.parse((await fixtureIndex()).res.json);
	const add = (name, feature, reference) => {
		const at = {source: "HB", className: name, classSource: "HB", level: 1};
		data.class.push({
			name, source: "HB", hd: {number: 1, faces: 6}, startingProficiencies: {}, classFeatures: [reference],
			casterProgression: "full", spellcastingAbility: "int", preparedSpellsProgression: [2, 3, 4], cantripProgression: [2, 2, 2],
		});
		data.classFeature.push({name: feature, ...at, entries: [RITUALS[feature]]});
	};
	for (const feature of Object.keys(RITUALS)) {
		add(`Text ${feature}`, feature, refTo(feature, `Text ${feature}`));
		add(`Object ${feature}`, feature, {classFeature: refTo(feature, `Object ${feature}`), gainSubclassFeature: true});
	}
	idx = createIndex(data);
});

const ritualOf = (ruleset, name) => {
	const char = {...newCharacter({ruleset}), levels: [{class: `${name.toLowerCase()}|hb`, hp: null}]};
	return evaluate(char, idx).sheet.spellcasting.classes[0].ritual;
};

test("2014: the feature \"Ritual Casting\" counts, however the class names it", () => {
	assert.deepEqual(["Text Ritual Casting", "Object Ritual Casting"].map(name => ritualOf("2014", name)), ["book", "book"]);
	assert.deepEqual(["Text Ritual Adept", "Object Ritual Adept"].map(name => ritualOf("2014", name)), [null, null], "a feature of 2024");
});

test("2024: the feature \"Ritual Adept\" counts, however the class names it", () => {
	assert.deepEqual(["Text Ritual Adept", "Object Ritual Adept"].map(name => ritualOf("2024", name)), ["book", "book"]);
	assert.deepEqual(["Text Ritual Casting", "Object Ritual Casting"].map(name => ritualOf("2024", name)), ["listed", "listed"], "a feature of 2014");
});
