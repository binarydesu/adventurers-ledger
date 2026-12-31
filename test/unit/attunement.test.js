// The attunement limit: 3, or what the text of a feature gives.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {evaluate} from "../../shared/engine/evaluate.js";
import {gearRules} from "../../shared/engine/text-gear.js";
import {attunement} from "../../shared/engine/sheet/inventory.js";
import {classFeatureId, parseClassFeatureRef} from "../../shared/engine/data-index.js";
import {newCharacter} from "../../shared/character.js";

let idx;
before(async () => {
	({idx} = await fixtureIndex());
});

test("the largest number of a feature text counts, also when it is nested", () => {
	const attunementLimit = features => attunement({attunedCount: 0, effects: features.flatMap(({entries}) => gearRules(entries)).map(rule => ({rule}))}).max;
	assert.equal(attunementLimit([]), 3);
	assert.equal(attunementLimit([{entries: ["You can now attune to up to {@b four} magic items at once."]}]), 4);
	assert.equal(attunementLimit([{entries: [{type: "list", items: ["You can attune to up to five magic items at once."]}]}, {entries: ["attune to up to 4 magic items"]}]), 5);
	assert.equal(attunementLimit([{entries: ["You can attune to this item. It holds up to six magic items."]}]), 3);
});

test("a character with such a feature gets the higher limit, and the warning follows it", () => {
	const copy = {...idx, classes: new Map(idx.classes), classFeatures: new Map(idx.classFeatures)};
	const uid = "Tinker Hands|Wizard|TST|2";
	copy.classes.set("wizard|tst", {...idx.classes.get("wizard|tst"), classFeatures: [...idx.classes.get("wizard|tst").classFeatures, uid]});
	copy.classFeatures.set(classFeatureId(parseClassFeatureRef(uid)), {name: "Tinker Hands", source: "TST", className: "Wizard", classSource: "TST", level: 2, entries: ["Your clever hands attune to up to four magic items."]});
	const cloak = n => ({id: `c${n}`, ref: "cloak of testing|tst", qty: 1, equipped: true, attuned: true});
	const wizard = level => ({...newCharacter({ruleset: "2024"}), abilities: {method: "manual", base: {str: 10, dex: 10, con: 10, int: 15, wis: 10, cha: 10}}, levels: Array.from({length: level}, () => ({class: "wizard|tst", hp: null})), inventory: [1, 2, 3, 4].map(cloak)});
	const warned = result => result.warnings.find(w => w.key === "warn.attunement")?.params;
	const low = evaluate(wizard(1), copy);
	assert.deepEqual([low.sheet.attunement, warned(low)], [{count: 4, max: 3}, {count: 4, max: 3}]);
	const high = evaluate(wizard(2), copy);
	assert.deepEqual([high.sheet.attunement, warned(high)], [{count: 4, max: 4}, undefined]);
});
