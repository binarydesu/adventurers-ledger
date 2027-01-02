// The list of all rules texts (scripts/rule-list.mjs). All texts are invented.
import {test} from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import path from "node:path";
import {bookSets} from "../helpers/rule-coverage.mjs";
import {dataPrint, readerPrint, unitsOf} from "../helpers/rule-list.mjs";
import {here, shortLivedDir} from "../helpers/old-commit.mjs";
import {keeperCase} from "../helpers/keeper.mjs";
import {casterData, sidekickData} from "../fixtures/sidekick-fixtures.mjs";
import {loadReaders} from "../helpers/text-readers.mjs";

const RULESETS = ["2014", "2024"];
const readers = await loadReaders(here);

/** The units of one homebrew book. `add` has lists of the bundle, such as `item`, with entries without a source. */
function unitsWith (add, {edition = "2024", ...more} = {}) {
	const change = data => {
		data.sources.push({id: "HB", name: "Invented", edition, homebrew: {brewId: "b0"}});
		for (const [kind, list] of Object.entries(add)) data[kind] = [...(data[kind] || []), ...list.map(one => ({source: "HB", ...one}))];
	};
	const {idx} = keeperCase({...more, change});
	const homebrew = [{id: "b0", name: "hb.json", data: {_meta: {sources: [{json: "HB"}]}}}];
	return unitsOf(idx.bundle, bookSets(idx.bundle, homebrew)[1]);
}
const lineOf = (units, name) => units.flatMap(unit => unit.measure()).find(line => line.name === name);

test("items have a state from the character with and without them", () => {
	const item = [
		{name: "Quick Ring", type: "RG", rarity: "rare", entries: ["While you wear this ring, your speed increases by 10 feet."]},
		{name: "Odd Ring", type: "RG", rarity: "rare", entries: ["You gain a +2 bonus to the saving throws of your twin."]},
		{name: "Story Ring", type: "RG", rarity: "rare", entries: ["A ring of old silver."]},
	];
	for (const edition of RULESETS) {
		const units = unitsWith({item}, {edition});
		assert.deepEqual(item.map(({name}) => lineOf(units, name).state), ["full", "text", "none"], edition);
		assert.deepEqual([lineOf(units, "Quick Ring").ruleset, lineOf(units, "Quick Ring").text], [edition, item[0].entries[0]]);
	}
});

test("a spell names what its row on the sheet has", () => {
	const spell = {level: 1, school: "V", time: [{number: 1, unit: "action"}], duration: [{type: "instant"}], range: {type: "point"}, components: {v: true}};
	const bolt = {...spell, name: "Bolt", entries: ["The target makes a Dexterity saving throw and takes {@damage 2d6} fire damage."], savingThrow: ["dexterity"], damageInflict: ["fire"]};
	const words = {...spell, name: "Words", entries: ["You have resistance to cold damage while you dream."]};
	for (const edition of RULESETS) {
		const line = lineOf(unitsWith({spell: [bolt, words]}, {edition}), "Bolt");
		assert.deepEqual([line.promised, line.state, line.kind], [["savingThrow", "spellDamage"], "full", "spell"]);
	}
});

test("the features of a sidekick count against its levels and its stat block", () => {
	for (const edition of RULESETS) {
		const [fighter, caster] = [sidekickData("HB"), casterData("HB")];
		const units = unitsWith({class: [...fighter.class, ...caster.class], classFeature: [...fighter.classFeature, ...caster.classFeature]}, {edition});
		const lines = units.filter(({id}) => id.startsWith("sidekick")).flatMap(unit => unit.measure());
		const of = name => lines.find(line => line.name === name);
		assert.deepEqual(lines.filter(({state}) => state !== "full").map(({name, missing}) => [name, missing]), []);
		assert.equal(of("Who Can Join"), undefined, "a note about the class is no feature");
		assert.deepEqual([of("Lamp Lessons").promised, of("Thick Coat").promised], [["saves", "skills", "text"], ["ac", "text"]]);
	}
});

test("the fingerprint of the data changes with a feature of the class, also with one of another class", () => {
	const features = text => [{name: "Gift", entries: [text]}];
	const heir = {name: "Heir", hd: {number: 1, faces: 8}, proficiency: ["str"], startingProficiencies: {}, classFeatures: ["Gift|Keeper|HB|1"]};
	for (const name of ["keeper", "heir"]) {
		const classOf = text => unitsWith({class: [heir]}, {features: features(text)}).find(({id}) => id.startsWith(`class ${name}`));
		const [one, same, other] = ["You rest.", "You rest.", "You run."].map(classOf);
		assert.equal(dataPrint(one), dataPrint(same));
		assert.notEqual(dataPrint(one), dataPrint(other));
		assert.ok(one.texts.some(text => text.name === "Gift"), name);
	}
});

test("the fingerprint of the readers changes only when a reader gives something else", () => {
	const features = [{name: "Gift", entries: ["Once you use this feature, you can't use it again until you finish a long rest."]}];
	const unit = unitsWith({}, {features}).find(({id}) => id.startsWith("class keeper"));
	assert.equal(readerPrint(unit, readers), readerPrint(unit, readers));
	assert.notEqual(readerPrint(unit, readers), readerPrint(unit, {...readers, textUses: () => new Map()}));
});

test("a second run keeps each line, and a folder in the repository is refused", () => {
	const run = out => execFileSync(process.execPath, [path.join(here, "scripts/rule-list.mjs"), "--out", out, "--workers", "1"], {
		encoding: "utf8", stdio: "pipe", env: {...process.env, FIVETOOLS_DIR: "", HOMEBREW_DIR: ""},
	});
	const out = shortLivedDir("ledger-list-test-");
	const [first, second] = [run(out), run(out)].map(text => /(\d+) entries counted, (\d+) kept/.exec(text).slice(1).map(Number));
	assert.ok(first[0] > 50 && first[1] === 0, String(first));
	assert.deepEqual(second, [0, first[0]]);
	assert.throws(() => run(path.join(here, "list")), /outside the repository/);
});
