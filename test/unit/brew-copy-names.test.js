// A homebrew entry that copies another one can leave out its name. It then has the name of the other one.
import test from "node:test";
import assert from "node:assert/strict";
import {tempDir} from "../helpers/helpers.mjs";
import {writeFixtures} from "../fixtures/make-fixtures.mjs";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {readHomebrewFile} from "../../server/homebrew-file.js";

const read = lists => readHomebrewFile(JSON.stringify({_meta: {sources: [{json: "COPYBREW"}]}, ...lists}), {maxBytes: 1e6, isOfficial: () => false});
const own = more => ({source: "COPYBREW", ...more});

const smith = (name, shortName) => own({name, shortName, className: "Smith", classSource: "COPYBREW", subclassFeatures: []});
const copyOf = (name, shortName) => own({
	className: "Baker", classSource: "COPYBREW",
	_copy: {name, shortName, source: "COPYBREW", className: "Smith", classSource: "COPYBREW"},
});

test("a copy without a name gets the name from the entry that it copies", async () => {
	const {data, count, leftOut} = read({
		item: [own({name: "Odd Lamp", type: "G", weight: 3}), own({name: "Tin Lamp", _copy: {name: "Odd Lamp", source: "COPYBREW"}})],
		baseitem: [own({_copy: {name: "Tin Lamp", source: "COPYBREW"}, weight: 1})],
		class: ["Smith", "Baker"].map(name => own({name, hd: {number: 1, faces: 8}, proficiency: ["str"], startingProficiencies: {}, classFeatures: []})),
		subclass: [smith("Way of Tin", "Tin"), smith("Way of Lead", "Lead"), copyOf("Way of Tin", "Tin"), copyOf("Way of Lead", "Lead")],
	});
	assert.deepEqual([count, leftOut, data.baseitem[0].name], [9, null, "Tin Lamp"]);

	const dir = await writeFixtures(await tempDir("ledger-copy-names-"));
	const {json, warnings} = await buildCompendium(new DataLoader({dir}), [{id: "b1", name: "Copies", data}]);
	const bakers = JSON.parse(json).subclass.filter(s => s.className === "Baker");
	assert.deepEqual(bakers.map(s => [s.name, s.shortName]), [["Way of Tin", "Tin"], ["Way of Lead", "Lead"]]);
	assert.deepEqual(warnings.filter(w => /copy/i.test(w) && /baker/i.test(w)), []);
});

test("an entry without a name and without a name to copy is left out", () => {
	const {count, leftOut} = read({
		item: [own({name: "Odd Lamp"}), own({}), own({_copy: {source: "COPYBREW"}}), own({_copy: {name: 7}}), own({_copy: {name: "x".repeat(201)}}), own({name: 7, _copy: {name: "Odd Lamp"}})],
	});
	assert.deepEqual([count, leftOut.n], [1, 5]);
});
