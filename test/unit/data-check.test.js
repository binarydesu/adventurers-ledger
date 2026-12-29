// The data check: it repairs what is clearly meant, takes out what the engine cannot read, and reports both.
import {test} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {lostLists} from "../../server/datasvc.js";
import {checkEntry, checkData} from "../../shared/engine/data-check.js";
import {referenceIndex} from "../../shared/engine/data-check/reference-index.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter} from "../../shared/character.js";

const notes = ent => (ent._check || []).map(n => [n.code, n.field, n.value].filter(Boolean).join(" "));
const levels = (cls, n) => Array.from({length: n}, () => ({class: cls, hp: 5}));

/** The data of the fixtures together with one homebrew file with the source "HB". */
async function withBrew (data, source = "HB") {
	const {dir} = await fixtureIndex();
	const res = await buildCompendium(new DataLoader({dir}), [{id: "b1", name: "Brew", data: {_meta: {sources: [{json: source}], edition: "one"}, ...data}}], () => {});
	return {res, report: res.report.brews.b1 || {total: 0, rows: []}, idx: createIndex(JSON.parse(res.json))};
}

test("the fixtures have only the missing spells of the Forkling, and a correct entry stays the same object", async () => {
	const {res, idx} = await fixtureIndex();
	assert.deepEqual(res.report.brews, {});
	assert.deepEqual(res.report.official.rows.map(r => [r.code, r.kind, r.field, r.value, r.names[0]]), [["ref", "race", "additionalSpells", "light", "Forkling"], ["ref", "race", "additionalSpells", "song of moss", "Forkling"]]);
	const feat = idx.feats.get("alert|tst");
	assert.equal(checkEntry("feat", feat), feat);
});

test("a value with a clear meaning is repaired without a note", () => {
	const ent = checkEntry("feat", {
		name: "Loose", source: "HB",
		skillProficiencies: {"Animal Handling": true, sleightOfHand: true, choose: {from: ["Arcana", "stealth|phb"], count: "2"}},
		savingThrowProficiencies: ["Wisdom"], armorProficiencies: [{shields: true}], resist: "Fire", ability: [{Strength: "1"}], entries: "One text.", darkvision: "60 ft.",
		additionalSpells: {known: ["bolt"], ability: "Charisma"},
	});
	assert.deepEqual(ent, {
		name: "Loose", source: "HB",
		skillProficiencies: [{"animal handling": true, "sleight of hand": true, choose: {from: ["arcana", "stealth"], count: 2}}],
		savingThrowProficiencies: [{wis: true}], armorProficiencies: [{shield: true}], resist: ["fire"], ability: [{str: 1}], entries: ["One text."], darkvision: 60,
		additionalSpells: [{known: {_: ["bolt"]}, ability: "cha"}],
	});
});

test("what the app cannot read is taken out with a note, and the rest stays", () => {
	const ent = checkEntry("race", {name: "Odd", source: "HB", skillProficiencies: [{stealth: true, riding: true, anyLoreSkill: 1}], speed: {walk: 30, tunnel: 10}, resist: ["fire", "gossip"], size: 7, feats: 4, additionalSpells: [{innate: 3, prepared: {soon: ["bolt"], 3: [{pick: 1}, "bolt"]}}]});
	assert.deepEqual(ent.skillProficiencies, [{stealth: true}]);
	assert.deepEqual(ent.speed, {walk: 30});
	assert.deepEqual(ent.resist, ["fire"]);
	assert.deepEqual(ent.additionalSpells, [{prepared: {3: ["bolt"]}}]);
	assert.ok(!("feats" in ent) && !("size" in ent));
	assert.deepEqual(notes(ent).sort(), ["shape additionalSpells", "shape feats", "shape size", "value additionalSpells soon", "value resist gossip", "value skillProficiencies anyLoreSkill", "value skillProficiencies riding", "value speed tunnel"]);
});

test("a name of a feat, an item or a class feature with the wrong book means the entry with that name", async () => {
	const {idx} = await fixtureIndex();
	const ctx = referenceIndex(idx.bundle);
	const bg = checkEntry("background", {name: "B", source: "HB", feats: [{"Alert|WRONG": true, "nobody|hb": true}], startingEquipment: [{A: [{item: "dagger|wrong"}, "moon cheese|hb"]}]}, ctx);
	assert.deepEqual(bg.feats, [{"Alert|TST": true}]);
	assert.equal(bg.startingEquipment[0].A[0].item.toLowerCase(), "dagger|tst");
	assert.deepEqual(notes(bg), ["ref feats nobody", "ref startingEquipment moon cheese"]);
	const cls = checkEntry("class", {hd: {number: 1, faces: 8}, name: "Fighter", source: "HB", classFeatures: ["Second Wind|Fighter|WRONG|1", "Nothing|Fighter|TST|1"]}, ctx);
	assert.deepEqual(cls.classFeatures, ["Second Wind|Fighter|TST|1|TST"]);
	assert.deepEqual(notes(cls), ["ref classFeatures Nothing"]);
	assert.deepEqual(checkEntry("race", {name: "S", source: "HB", size: "M"}).size, ["M"]);
	assert.deepEqual(notes(checkEntry("feat", {name: "E", source: "HB", expertise: [{stealth: true, "thieves' tools": true}, {anyProficientTool: 1}]})), ["skills expertise thieves' tools", "skills expertise"]);
});

test("the report counts equal findings once and names unknown fields, broken copies and unused files", async () => {
	const feat = (name, more) => ({name, source: "HB", entries: ["x"], ...more});
	const {report, idx} = await withBrew({feat: [
		feat("One", {skillProfs: [{arcana: true}]}), feat("Two", {skillProfs: [{arcana: true}]}), feat("Three", {skillProficiencies: [{riding: true}]}),
		feat("Four", {_copy: {name: "Nobody", source: "TST"}}), feat("Five", {_copy: {name: "Alert", source: "TST", _mod: {entries: {mode: "dance"}}}}),
	]});
	const row = code => report.rows.filter(r => r.code === code);
	assert.deepEqual(row("field").map(r => [r.field, r.n, r.names]), [["skillProfs", 2, ["One", "Two"]]]);
	assert.deepEqual(row("value").map(r => [r.kind, r.field, r.value]), [["feat", "skillProficiencies", "riding"]]);
	assert.deepEqual(row("copy").map(r => r.names[0]).sort(), ["Five", "Four"]);
	assert.equal(report.total, report.rows.length);
	assert.ok(idx.feats.get("one|hb"), "an entry with a finding stays in the data");
	const clash = await withBrew({feat: [{name: "Tough", source: "TST", entries: ["x"]}]}, "TST");
	assert.deepEqual(clash.report.rows.map(r => [r.code, r.value]), [["clash", "tst"]]);
});

test("a list that the 5etools data lost is a finding, and half of a list is too little", async () => {
	const {dir} = await fixtureIndex();
	const loader = new DataLoader({dir});
	const read = loader.loadJson.bind(loader);
	loader.loadJson = async (file, o) => (file === "races.json" ? {species: (await read(file, o)).race} : read(file, o));
	const res = await buildCompendium(loader, [], () => {});
	assert.deepEqual(res.report.official.rows.map(r => [r.code, r.kind, r.field]), [["list", "race", "races.json"]]);
	assert.deepEqual(lostLists({race: 5, feat: 10}, res.officialCounts).slice(0, 1), ["race: 0 instead of 5"]);
	assert.deepEqual(lostLists({race: 10}, {race: 5}), []);
	assert.deepEqual(lostLists(null, {race: 5}), []);
});

test("no wrong form of any field breaks a character", async () => {
	const {idx} = await fixtureIndex();
	const ctx = referenceIndex(idx.bundle);
	const BAD = ["text", 7, true, {}, [], [null], ["x"], [7], [{}], [[]], [{choose: null}], [{choose: {from: "x"}}], {a: null}, {a: [null]}, [{innate: {_: {daily: 4}}, known: {_: [null]}}], [{ability: {}}], [{featureType: 3, progression: null}], [{rows: 3, colLabels: 4}], [{ability: 4, race: "x", proficiency: {a: 1}}], [{_: 4, a: [null, {item: 3}]}]];
	const base = {...newCharacter({ruleset: "2024", name: "A"}), species: {key: "testling|tst"}, background: {key: "sentinel|tst"}, levels: levels("fighter|tst", 5), subclasses: {"fighter|tst": "fighter|tst|champion|tst"}};
	const kinds = {
		race: ["races", k => ({...base, species: {key: k}})], background: ["backgrounds", k => ({...base, background: {key: k}})], feat: ["feats", k => ({...base, choices: {"L4:asi": k, "species:feat:0": k}})],
		optionalfeature: ["optionalfeatures", k => ({...base, choices: {"species:feat:0": "initiate|tst"}, pools: {"opt:feat|species-feat-0:test-invocations": [k]}})],
		class: ["classes", k => ({...base, levels: levels(k, 5)})], subclass: ["subclasses", (k, e) => ({...base, levels: levels(`${e.className}|${e.classSource}`.toLowerCase(), 5), subclasses: {[`${e.className}|${e.classSource}`.toLowerCase()]: k}})],
		classFeature: ["classFeatures", (k, e) => ({...base, levels: levels(`${e.className}|${e.classSource}`.toLowerCase(), 5)})], subclassFeature: ["subclassFeatures", () => base],
		item: ["items", k => ({...base, inventory: [{id: "i", ref: k, qty: 1, equipped: true, attuned: true}]})], baseitem: ["baseitems", k => ({...base, inventory: [{id: "i", ref: k, qty: 1, equipped: true}]})],
		spell: ["spells", () => ({...base, levels: levels("wizard|tst", 5)})],
	};
	const GAINS = ["skillProficiencies", "expertise", "resist", "featProgression", "bonusSenses", "ability", "additionalSpells"];
	let runs = 0;
	for (const [kind, [map, char]] of Object.entries(kinds)) {
		const seen = new Set();
		for (const [k, ent] of idx[map]) {
			for (const field of [...Object.keys(ent), ...GAINS]) {
				if (["name", "source"].includes(field) || seen.has(field)) continue;
				seen.add(field);
				for (const bad of BAD) {
					const own = {...idx, [map]: new Map(idx[map]).set(k, checkEntry(kind, {...ent, [field]: bad}, ctx))};
					assert.doesNotThrow(() => evaluate(char(k, ent), own), `${kind}.${field} = ${JSON.stringify(bad)}`);
					runs++;
				}
			}
		}
	}
	assert.ok(runs > 2000, `only ${runs} runs`);
});

test("class and subclass features give what their fields say, except a resistance for a time", async () => {
	const feature = (name, level, more) => ({name, source: "HB", className: "Fighter", classSource: "TST", subclassShortName: "Warden", subclassSource: "HB", level, entries: [`Test feature ${name}.`], ...more});
	const {idx, report} = await withBrew({
		subclass: [{name: "Warden", shortName: "Warden", source: "HB", className: "Fighter", classSource: "TST", subclassFeatures: ["Watch|Fighter|TST|Warden|HB|3", "Hide|Fighter|TST|Warden|HB|3", "Wall|Fighter|TST|Warden|HB|3"], featProgression: [{name: "Second Style", category: ["FS"], progression: {3: 1}}]}],
		subclassFeature: [
			feature("Watch", 3, {skillProficiencies: [{perception: true}], toolProficiencies: [{"thieves' tools": true}], expertise: [{stealth: true}, {anyProficientSkill: 1}], entries: ["You are awake."]}),
			feature("Hide", 3, {resist: ["cold"], entries: ["You have resistance to cold damage."]}),
			feature("Wall", 3, {resist: ["fire"], entries: ["As a bonus action you gain resistance to fire damage for 1 minute."]}),
		],
	});
	assert.equal(report.total, 0);
	const char = {...newCharacter({ruleset: "2024", name: "A"}), levels: levels("fighter|tst", 5), subclasses: {"fighter|tst": "fighter|tst|warden|hb"}, choices: {"L3:gain:watch:expertise:alt": 0}};
	const r = evaluate(char, idx);
	assert.equal(r.sheet.skills.perception.prof, 1);
	assert.equal(r.sheet.skills.stealth.prof, 2);
	assert.ok(r.sheet.proficiencies.tools.includes("thieves' tools"));
	assert.deepEqual(r.sheet.resist, ["cold"]);
	assert.deepEqual(r.warnings.filter(w => w.key === "warn.data").map(w => [w.params.name, w.params.code, w.params.field]), [["Wall", "time", "resist"]]);
	assert.ok(r.choices.some(c => c.id === "L3:sub:fp:second-style:0" && c.missing), "the feat of the subclass level is a decision");
});

test("an optional feature can give a feat, and a character names what the app could not apply", async () => {
	const {idx} = await withBrew({
		race: [{name: "Rider", source: "HB", size: ["M"], speed: 30, skillProficiencies: [{riding: true}], entries: ["x"]}],
		optionalfeature: [{name: "First Lesson", source: "HB", featureType: ["EI"], featProgression: [{name: "Origin Feat", category: ["O"], progression: {"*": 1}}], entries: ["x"]}],
	});
	const char = {...newCharacter({ruleset: "2024", name: "A"}), species: {key: "rider|hb"}, background: {key: "sentinel|tst"}, levels: levels("fighter|tst", 4), choices: {"L4:asi": "initiate|tst"}};
	const pool = evaluate(char, idx).pools.find(p => p.types?.includes("EI"));
	const r = evaluate({...char, pools: {[pool.id]: ["first lesson|hb"]}}, idx);
	const feat = r.choices.find(c => /first-lesson.*:fp:origin-feat:0$/.test(c.id));
	assert.ok(feat && feat.options.some(o => o.value === "tough|tst"));
	assert.deepEqual(r.warnings.filter(w => w.key === "warn.data").map(w => w.params), [{name: "Rider", code: "value", field: "skillProficiencies", value: "riding"}]);
});

test("the spell list of a homebrew class, and of a subclass in the older format, counts", async () => {
	const {idx} = await withBrew({
		class: [{name: "Sage", source: "HB", edition: "one", hd: {number: 1, faces: 8}, proficiency: ["int"], spellcastingAbility: "int", casterProgression: "full", cantripProgression: [2], preparedSpellsProgression: [3], classSpells: ["Spark", "bolt|tst", "nothing"], classFeatures: [], startingProficiencies: {}}],
		subclass: [{name: "Old School", shortName: "Old", source: "HB", className: "Sage", classSource: "HB", subclassFeatures: [], subclassSpells: ["light"]}],
	});
	const keys = (idx.spellsByClass.get("sage|hb") || []).map(s => s.name.toLowerCase()).sort();
	assert.deepEqual(keys, ["bolt", "spark"]);
	assert.deepEqual(idx.subclasses.get("sage|hb|old|hb").additionalSpells, [{expanded: {_: ["light"]}}]);
});

test("the hit die of a class is a real die", () => {
	const check = (hd, more = {}) => {
		const out = checkEntry("class", {name: "Sage", source: "HB", ...(hd === undefined ? {} : {hd}), ...more});
		return [out.hd?.faces, (out._check || []).map(n => [n.code, n.field, n.value])];
	};
	assert.deepEqual(check({number: 1, faces: 10}), [10, []]);
	assert.deepEqual(check({number: 1, faces: "10"}), [10, []], "a number as text is clear");
	assert.deepEqual(check({number: 1, faces: "d12"}), [12, []]);
	assert.deepEqual(check({number: 1, faces: "ten"}), [undefined, [["value", "hd", "ten"]]]);
	assert.deepEqual(check({number: 1, faces: 7}), [undefined, [["value", "hd", "7"]]]);
	assert.deepEqual(check({number: 1}), [undefined, [["shape", "hd", undefined]]]);
	assert.deepEqual(check(undefined), [undefined, [["shape", "hd", undefined]]]);
	assert.deepEqual(check(undefined, {isSidekick: true}), [undefined, []]);
});

test("a choice of abilities has a count and an amount that the page can show", () => {
	const check = choose => {
		const out = checkEntry("feat", {name: "Odd", source: "HB", ability: [{choose: {from: ["str", "dex"], ...choose}}]});
		return [out.ability[0].choose.count, out.ability[0].choose.amount, (out._check || []).length];
	};
	assert.deepEqual(check({}), [undefined, undefined, 0]);
	assert.deepEqual(check({count: 2, amount: 1}), [2, 1, 0]);
	assert.deepEqual(check({count: "2"}), [2, undefined, 0]);
	for (const count of [-1, 0, 5e7, "many", {}]) assert.deepEqual(check({count}), [1, undefined, 1], String(count));
	assert.deepEqual(check({count: 1.5, amount: 1e9}), [1, 1, 2]);
});

test("checkData leaves out an entry without a name or a source", () => {
	const {lists, report} = checkData({feat: [{name: "Ok", source: "HB"}, {source: "HB"}, null, {name: "No source"}]});
	assert.deepEqual(lists.feat, [{name: "Ok", source: "HB"}]);
	assert.equal(report.official.rows[0].n, 3);
});
