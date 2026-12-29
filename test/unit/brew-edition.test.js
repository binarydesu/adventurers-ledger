// A homebrew file can name its rules year in its header. The source lists need it, because many files do
// not mark each entry.
import test from "node:test";
import assert from "node:assert/strict";
import {tempDir} from "../helpers/helpers.mjs";
import {writeFixtures} from "../fixtures/make-fixtures.mjs";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {DataService} from "../../server/datasvc.js";

const brewFile = edition => JSON.stringify({
	_meta: {sources: [{json: "YEARBREW", full: "Year Brew", abbreviation: "YB"}], ...(edition === undefined ? {} : {edition})},
	spell: [{name: "Year Zap", source: "YEARBREW", level: 0, school: "V"}],
});
const check = text => DataService.prototype.validateHomebrew.call({cfg: {maxHomebrewMb: 8}, isOfficialSource: () => false}, text);

test("an upload keeps a known rules year of the file header, and nothing else from it", () => {
	assert.equal(check(brewFile("one")).data._meta.edition, "one");
	assert.equal(check(brewFile("classic")).data._meta.edition, "classic");
	assert.ok(!("edition" in check(brewFile("2099<script>")).data._meta));
	assert.ok(!("edition" in check(brewFile({evil: true})).data._meta));
	assert.ok(!("edition" in check(brewFile(undefined)).data._meta));
});

test("the source list gets the rules year of a homebrew file without marked entries", async () => {
	const dir = await writeFixtures(await tempDir("ledger-year-"));
	const yearOf = async edition => {
		const res = await buildCompendium(new DataLoader({dir}), [{id: "b1", name: "Year Brew", data: check(brewFile(edition)).data}], () => {});
		return JSON.parse(res.json).sources.find(s => s.id === "YEARBREW")?.edition;
	};
	assert.equal(await yearOf("one"), "2024");
	assert.equal(await yearOf("classic"), "2014");
	assert.equal(await yearOf(undefined), null);
});
