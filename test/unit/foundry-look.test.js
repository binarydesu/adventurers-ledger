// How a character looks in Foundry VTT: the pictures, the texts with links, and the macro for the module Plutonium.
import {test, before} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {fixtureIndex, seededRand} from "../helpers/helpers.mjs";
import {newCharacter, validateCharacter} from "../../shared/character.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {randomCharacter} from "../../shared/engine/random-character.js";
import {exportFoundryActor} from "../../shared/foundry/export.js";
import {FOUNDRY_FLAG} from "../../shared/foundry/format.js";
import {importFoundryActor} from "../../shared/foundry/import.js";
import {entriesToHtml, richText} from "../../shared/foundry/text.js";
import {PICTURES, allPictures, classPicture, featurePicture, itemPicture, spellPicture} from "../../shared/foundry/pictures.js";

const SITE = {base: "https://5e.example", official: source => source.toLowerCase() !== "own"};
const MACRO = fs.readFileSync(new URL("../../client/src/foundry/plutonium-macro.js", import.meta.url), "utf8");

let idx;
before(async () => {
	({idx} = await fixtureIndex());
});

const wizard = () => validateCharacter({
	...randomCharacter(idx, {ruleset: "2024", level: 3, classKey: "wizard|tst", speciesKey: "testling|tst", backgroundKey: "sentinel|tst", rand: seededRand(11)}),
	inventory: [
		{id: "a1", ref: "longsword|tst", qty: 2, equipped: true, attuned: false, notes: "From <home>"},
		{id: "a2", custom: {name: "Stone", description: "A stone.", weight: 2}, qty: 1, equipped: false, attuned: false, notes: null},
	],
});
const file = (char, options) => JSON.parse(JSON.stringify(exportFoundryActor(char, evaluate(char, idx), idx, options)));
const entityOf = item => item.flags[FOUNDRY_FLAG].entity;

// -------------------------------------------------------------------------------------------------
// Texts

test("text: tags become bold text, dice that Foundry rolls, and links to the website of the user", () => {
	assert.equal(richText("{@b Hot} {@i {@b air}}"), "<strong>Hot</strong> <em><strong>air</strong></em>");
	assert.equal(richText("Take {@damage 8d6} or {@dice 1d4 + 1|a bit}."), "Take [[/r 8d6]]{8d6} or [[/r 1d4+1]]{a bit}.");
	assert.equal(richText("{@dice 1d6|a} b]}"), "[[/r 1d6]]{a} b]}");
	assert.equal(richText("{@dice many}"), "many");
	assert.equal(richText("See {@spell fire bolt|tst|Bolt & co}.", SITE), 'See <a href="https://5e.example/spells.html#fire%20bolt_tst">Bolt &amp; co</a>.');
	assert.equal(richText("See {@spell fire bolt|tst}."), "See fire bolt.");
	assert.equal(richText("See {@spell spark|own}.", SITE), "See spark.");
	assert.equal(richText("{@spell a|tst}", {...SITE, base: "javascript:alert(1)//"}), "a");
	assert.equal(richText('<img src=x onerror="a()"> {@b <b>}', SITE), "&lt;img src=x onerror=&quot;a()&quot;&gt; <strong>&lt;b&gt;</strong>");
	assert.equal(richText('{@spell a"onclick=b|tst}', SITE).includes('"onclick'), false);
});

test("text: a table has its title, its columns and its rows", () => {
	const table = {type: "table", caption: "Fate", colLabels: ["d6", "Result"], rows: [[{type: "cell", roll: {min: 1, max: 5}}, "{@b Good}"], {type: "row", row: [{type: "cell", roll: {exact: 6}}, "Bad <i>"]}]};
	assert.equal(entriesToHtml([table], 5000), "<table><caption>Fate</caption><thead><tr><th>d6</th><th>Result</th></tr></thead><tbody><tr><td>1–5</td><td><strong>Good</strong></td></tr><tr><td>6</td><td>Bad &lt;i&gt;</td></tr></tbody></table>");
	assert.equal(entriesToHtml([{type: "table"}, {type: "table", rows: "x"}, {type: "table", rows: [null, 5]}], 5000), "");
});

test("text: a long text ends between two tags, never in one", () => {
	for (let max = 20; max < 400; max += 7) {
		const html = entriesToHtml(["Short.", "See {@spell fire bolt|tst} and {@b a lot of words}. ".repeat(4), {type: "list", items: ["{@b x}", "y"]}], max, null, SITE);
		for (const tag of ["p", "a", "strong", "li", "ul"]) assert.equal(html.split(new RegExp(`<${tag}[ >]`)).length, html.split(`</${tag}>`).length, `${max}: ${html}`);
		assert.ok(html.length <= max + 10, `${max}: ${html.length}`);
	}
});

test("export: links need a website, and an own item has none", () => {
	const spells = options => file(wizard(), options).items.filter(i => i.type === "spell").map(i => i.system.description.value).join("");
	assert.ok(!spells().includes("<a "));
	assert.match(spells({website: "https://5e.example/"}), /<a href="https:\/\/5e\.example\/spells\.html#/);
	const stone = file(wizard(), {website: "https://5e.example/"}).items.find(i => i.name === "Stone");
	assert.equal(stone.system.description.value, "<p>A stone.</p>");
	assert.equal(entityOf(stone), undefined);
});

// -------------------------------------------------------------------------------------------------
// Pictures

test("pictures: what the data says picks the picture", () => {
	assert.match(spellPicture({name: "A", school: "V", damageInflict: ["fire"], areaTags: ["ST"]}), /^icons\/magic\/fire\/beam/);
	assert.match(spellPicture({name: "A", school: "V", damageInflict: ["cold"], areaTags: ["C"]}), /^icons\/magic\/water\//);
	assert.match(spellPicture({name: "A", school: "V", miscTags: ["HL"], damageInflict: ["radiant"]}), /^icons\/magic\/life\//);
	assert.match(spellPicture({name: "A", school: "N"}), /^icons\/magic\/death\//);
	assert.equal(spellPicture({name: "A", school: "constructor", damageInflict: ["toString"]}), PICTURES.spell);
	assert.match(itemPicture({name: "Oddity", type: "M", weapon: true, _baseKey: "longbow|tst"}), /^icons\/weapons\/bows\/longbow/);
	assert.match(itemPicture({name: "Mail", type: "HA", armor: true}), /^icons\/equipment\/chest\//);
	assert.equal(itemPicture({name: "Oddity"}), PICTURES.item);
	assert.notEqual(classPicture({casterProgression: "full", spellcastingAbility: "int"}), classPicture({hd: {faces: 12}}));
	assert.equal(featurePicture({name: "Zzz", entries: []}, "toString"), PICTURES.feature);
	assert.equal(featurePicture({name: "Zzz", entries: [null, 5, {}]}, "feat"), featurePicture({name: "Zzz"}, "feat"));
});

test("pictures: every item of a file has a picture that Foundry ships", () => {
	const known = new Set(allPictures());
	for (const item of file(wizard()).items) assert.ok(known.has(item.img), `${item.name}: ${item.img}`);
	assert.ok([...known].every(p => /^icons\/[a-z0-9/-]+\.(?:webp|svg)$/i.test(p)));
});

const foundry = process.env.FOUNDRY_DIR;
test("pictures: an installed Foundry has all of them", {skip: foundry ? false : "FOUNDRY_DIR is not set"}, () => {
	assert.deepEqual(allPictures().filter(p => !fs.existsSync(path.join(foundry, "public", p))), []);
});

// -------------------------------------------------------------------------------------------------
// The macro for Plutonium

test("export: each item says what it is in the data", () => {
	const items = file(wizard()).items;
	const of = type => items.filter(i => i.type === type).map(entityOf);
	assert.deepEqual(of("class"), [{prop: "class", name: "Wizard", source: "TST"}]);
	assert.deepEqual(of("race"), [{prop: "race", name: "Testling", source: "TST"}]);
	assert.deepEqual(of("weapon"), [{prop: "item", name: "Longsword", source: "TST"}, undefined], "the unarmed strike is no entry of the data");
	assert.ok(of("spell").length && of("spell").every(e => e.prop === "spell" && e.name && e.source));
	const feature = of("feat").find(e => e?.prop === "classFeature");
	assert.deepEqual([feature.className, feature.classSource, typeof feature.level], ["Wizard", "TST", "number"]);
	const fighter = file(validateCharacter({...newCharacter({ruleset: "2024", name: "F"}), levels: Array.from({length: 3}, () => ({class: "fighter|tst", hp: null})), subclasses: {"fighter|tst": "fighter|tst|champion|tst"}})).items;
	const sub = entityOf(fighter.find(i => i.type === "subclass"));
	assert.deepEqual([sub.prop, sub.shortName, sub.className, sub.classSource], ["subclass", "Champion", "Fighter", "TST"]);
	assert.ok(fighter.some(i => entityOf(i)?.prop === "subclassFeature" && entityOf(i).subclassShortName === "Champion"));
});

const clone = v => JSON.parse(JSON.stringify(v));

/** Run the macro in a stand-in for Foundry and Plutonium. `make(ref)` gives the item of Plutonium, or null. */
async function runMacro (data, make, {module = true, actors = null, choice = null, versions = [], rules = "modern"} = {}) {
	const log = {messages: [], saved: null, asked: null, temp: true};
	const actorOf = (d, id) => ({
		id, name: d.name, type: d.type, isOwner: true, items: d.items, toObject: () => clone(d),
		importFromJSON: async json => { log.saved = {id, data: JSON.parse(json)}; },
	});
	const list = actors ? actors.map((d, i) => actorOf(d, `id${i}`)) : [actorOf(data, "id0")];
	list.get = id => list.find(a => a.id === id);
	class ImportOpts {
		constructor (o) { Object.assign(this, o); }
	}
	const importer = {
		ImportOpts,
		pGetImporter: async ({prop}) => ({pImportEntry: async (entry, opts) => {
			assert.equal(entry.prop, prop);
			log.temp &&= opts instanceof ImportOpts && opts.isTemp === true && !opts.actor;
			const item = make(entry);
			return {getPrimaryDocument: () => (item ? {toObject: () => clone(item)} : null)};
		}}),
	};
	const env = {
		game: {settings: {get: () => rules}, modules: new Map(module ? [["plutonium", {active: true, api: {importer}}]] : []), actors: list},
		ui: {notifications: Object.fromEntries(["info", "warn", "error"].map(kind => [kind, text => { log.messages.push([kind, text]); return {update () {}}; }]))},
		foundry: {applications: {api: {DialogV2: {prompt: async o => { log.asked = o.content; return choice; }}}}},
		// Like Plutonium, it does not know the versions of an entry by their names.
		DataLoader: {pCacheAndGet: async (prop, source, hash) => (hash.includes(";") ? null : {...JSON.parse(hash), _versions: versions.map(name => ({name}))})},
		DataUtil: {proxy: {getVersions: (prop, entry) => entry._versions.map(v => ({...entry, name: v.name, isVersion: true}))}},
		UrlUtil: {URL_TO_HASH_BUILDER: new Proxy({}, {get: () => ref => JSON.stringify(ref)})},
		actor: undefined, console: {error () {}, warn () {}},
	};
	const AsyncFunction = (async () => {}).constructor;
	await new AsyncFunction(...Object.keys(env), MACRO)(...Object.values(env));
	return log;
}

const theirs = (type, system = {}, more = {}) => ({_id: "x", name: "Other", type, img: "modules/plutonium/a.webp", system: {description: {value: "<p>Theirs</p>", chat: ""}, source: {book: "TST"}, ...system}, effects: [], flags: {plutonium: {hash: "h"}}, ...more});

test("macro: the look comes from Plutonium, and the numbers stay", async () => {
	const data = file(wizard());
	const spell = data.items.find(i => i.type === "spell");
	Object.assign(spell.system, {prepared: 2, uses: {max: "1", spent: 1, recovery: []}});
	const {saved, messages, temp} = await runMacro(data, ref => ({
		spell: theirs("spell", {level: 9, prepared: 0, uses: {max: "", spent: 0}, activities: {a: {type: "attack"}}}),
		class: theirs("class", {levels: 1, hd: {denomination: "d4", spent: 0}, advancement: [{type: "ScaleValue"}]}),
		item: theirs("weapon", {quantity: 1, equipped: false, damage: {base: {number: 1}}}),
	})[ref.prop] ?? null);
	assert.ok(temp);
	const of = name => saved.data.items.find(i => i.name === name);
	const got = of(spell.name);
	assert.deepEqual([got._id, got.img, got.system.prepared, got.system.uses.spent, got.system.method], [spell._id, "modules/plutonium/a.webp", 2, 1, spell.system.method]);
	assert.deepEqual(got.system.activities, {a: {type: "attack"}});
	assert.deepEqual([got.flags.plutonium.hash, got.flags[FOUNDRY_FLAG].key], ["h", spell.flags[FOUNDRY_FLAG].key]);
	assert.deepEqual([of("Wizard").system.levels, of("Wizard").system.hd.denomination, of("Wizard").system.advancement.length], [3, data.items.find(i => i.type === "class").system.hd.denomination, 1]);
	const sword = of("Longsword").system;
	assert.deepEqual([sword.quantity, sword.equipped, sword.damage.base.number], [2, true, 1]);
	assert.equal(sword.description.value, "<p>From &#60;home&#62;</p><p>Theirs</p>");
	assert.deepEqual(of("Stone"), data.items.find(i => i.name === "Stone"));
	assert.equal(saved.data.items.length, data.items.length);
	assert.match(messages.at(-1)[1], /entries are complete\. These stay as they were: /);
	// The app still reads the character.
	assert.deepEqual(importFoundryActor(saved.data, idx).char.levels, importFoundryActor(data, idx).char.levels);
});

test("macro: an effect does not count a total of the file again", async () => {
	const change = key => ({key, value: "1"});
	const effect = (keys, more = {}) => ({_id: keys.join(), changes: keys.map(change), transfer: true, disabled: false, ...more});
	const effects = [
		effect(["system.attributes.ac.bonus"]), effect(["system.attributes.movement.walk", "flags.dnd5e.reliableTalent"]), effect(["system.bonuses.mwak.damage"]),
		effect(["system.attributes.ac.bonus"], {transfer: false}), effect(["system.attributes.hp.max"], {type: "enchantment"}),
		{_id: "v14", transfer: true, disabled: false, system: {changes: [change("system.abilities.str.value"), change("system.traits.dr.value")]}}, effect([]),
	];
	const {saved} = await runMacro(file(wizard()), ref => (ref.prop === "class" ? theirs("class", {}, {effects}) : null));
	const got = saved.data.items.find(i => i.type === "class").effects;
	assert.deepEqual(got.map(e => e.disabled), [true, false, false, false, false, false, false]);
	assert.deepEqual(got[1].changes.map(c => c.key), ["flags.dnd5e.reliableTalent"]);
	assert.deepEqual([got[3], got[4]], [effects[3], effects[4]]);
	assert.deepEqual(got[5].system.changes.map(c => c.key), ["system.traits.dr.value"]);
});

test("macro: a state for a time starts turned off, and advantage stays", async () => {
	const on = async (key, more = {}, rules = "modern") => {
		const {activities, ...rest} = more;
		const item = theirs("class", {activities}, {effects: [{_id: "e", transfer: true, disabled: false, changes: key ? [{key, value: "1"}] : [], ...rest}]});
		return !(await runMacro(file(wizard()), ref => (ref.prop === "class" ? item : null), {rules})).saved.data.items.find(i => i.type === "class").effects[0].disabled;
	};
	assert.equal(await on("system.traits.dr.value"), true);
	assert.equal(await on("system.traits.dr.value", {duration: {value: 10, units: "rounds"}}), false);
	assert.equal(await on("system.traits.dr.value", {duration: {value: null, units: "seconds"}}), true);
	assert.equal(await on(null, {statuses: ["dodging"], activities: {a: {effects: [{_id: "e"}]}}}), false);
	assert.equal(await on("system.traits.dr.value", {activities: {a: {effects: [{_id: "other"}]}}}), true);
	for (const key of ["system.attributes.init.roll.mode", "flags.dnd5e.initiativeAdv", "system.abilities.dex.save.roll.mode", "system.skills.ath.roll.mode", "system.attributes.concentration.bonuses.save"]) assert.equal(await on(key), true, key);
	for (const key of ["system.attributes.init.bonus", "system.bonuses.abilities.save", "system.rolls.ability.check.bonus", "system.skills.ath.bonuses.check", "system.abilities.dex.save.roll.bonus", "flags.dnd5e.jackOfAllTrades"]) assert.equal(await on(key), false, key);
	assert.deepEqual([await on("flags.dnd5e.remarkableAthlete"), await on("flags.dnd5e.remarkableAthlete", {}, "legacy")], [true, false]);
});

test("macro: a bag of both keeps its values, and nothing that the sheet does not wear is worn", async () => {
	const data = file(wizard());
	const sword = data.items.find(i => i.name === "Longsword");
	const run = async (mine, other) => {
		const copy = clone(data);
		Object.assign(copy.items.find(i => i._id === sword._id), mine);
		return (await runMacro(copy, ref => (ref.prop === "item" ? other : null))).saved.data.items.find(i => i._id === sword._id).system;
	};
	const bag = await run({type: "container", system: {...sword.system, equipped: false, quantity: 3, container: "b", capacity: {weight: {value: 30}}}}, theirs("container", {equipped: true, quantity: 1, container: null, capacity: {}}));
	assert.deepEqual([bag.equipped, bag.quantity, bag.container, bag.capacity.weight.value], [false, 3, "b", 30]);
	const {equipped, ...loot} = sword.system;
	assert.equal(equipped, true);
	assert.equal((await run({type: "loot", system: loot}, theirs("equipment", {equipped: true}))).equipped, false);
});

test("export: the skills and saves of Foundry have the totals of the sheet", () => {
	const mods = [{id: "m1", target: "skill.arcana", value: 3, label: "x"}, {id: "m2", target: "save.dex", value: -2, label: "y"}];
	for (const [customModifiers, exhaustion] of [[[], 0], [mods, 0], [mods, 2]]) {
		const plain = wizard();
		const char = validateCharacter({...plain, customModifiers, state: {...plain.state, exhaustion}});
		const {sheet} = evaluate(char, idx);
		const {abilities, skills} = file(char).system;
		const mod = ab => Math.floor((abilities[ab].value - 10) / 2);
		for (const [key, skill] of Object.entries({arc: "arcana", ath: "athletics", prc: "perception", ste: "stealth"})) {
			const {value, ability, bonuses} = skills[key];
			assert.equal(ability, sheet.skills[skill].ability);
			assert.equal(mod(ability) + value * sheet.pb + Number(bonuses?.check ?? 0) - 2 * exhaustion, sheet.skills[skill].total, `${skill} ${exhaustion}`);
		}
		for (const ab of ["str", "dex", "int"]) assert.equal(mod(ab) + abilities[ab].proficient * sheet.pb + Number(abilities[ab].bonuses?.save ?? 0) - 2 * exhaustion, sheet.saves[ab].total, `${ab} ${exhaustion}`);
	}
});

test("export: a weapon says that the character is proficient when Foundry cannot know it", async () => {
	const {idx: own} = await fixtureIndex();
	const swordOf = proficiencies => {
		own.classes.get("wizard|tst").startingProficiencies.weaponProficiencies = [proficiencies];
		const char = wizard();
		return exportFoundryActor(char, evaluate(char, own), own).items.find(i => i.name === "Longsword").system.proficient;
	};
	assert.equal(swordOf({simple: true}), null);
	assert.equal(swordOf({simple: true, "longsword|tst": true}), 1);
	assert.equal(swordOf({simple: true, martial: true}), null);
});

test("macro: a bag stays a bag, and a thing with charges never becomes loot", async () => {
	const data = file(wizard());
	const sword = data.items.find(i => i.name === "Longsword");
	const as = async (mine, other) => {
		const copy = clone(data);
		Object.assign(copy.items.find(i => i._id === sword._id), {type: mine, system: {...sword.system, uses: {max: "3", spent: 1}, capacity: 5}});
		return (await runMacro(copy, ref => (ref.prop === "item" ? theirs(other, {rarity: "rare"}) : null))).saved.data.items.find(i => i._id === sword._id);
	};
	for (const [mine, other, type] of [["container", "loot", "container"], ["equipment", "loot", "equipment"], ["equipment", "container", "equipment"], ["loot", "consumable", "consumable"]]) {
		const got = await as(mine, other);
		assert.deepEqual([got.type, got.system.uses.spent, got.system.capacity], [type, 1, type === "consumable" ? undefined : 5], `${mine} ${other}`);
		assert.match(got.system.description.value, /Theirs/);
	}
});

test("macro: it changes nothing without Plutonium, without a character, or without a match", async () => {
	const data = file(wizard());
	for (const [run, text] of [[runMacro(data, () => null, {module: false}), /needs the module Plutonium/], [runMacro({...data, items: []}, () => null), /no character here/], [runMacro(data, () => null), /did not change/]]) {
		const {saved, messages} = await run;
		assert.equal(saved, null);
		assert.equal(messages.at(-1)[0], "error");
		assert.match(messages.at(-1)[1], text);
	}
});

test("macro: with more than one character, the user chooses, and a name is no HTML", async () => {
	const actors = [{...file(wizard()), name: "A"}, {...file(wizard()), name: "<b>B</b>"}];
	const make = ref => (ref.prop === "class" ? theirs("class") : null);
	const {saved, asked} = await runMacro(null, make, {actors, choice: "id1"});
	assert.equal(saved.id, "id1");
	assert.ok(!asked.includes("<b>"));
	assert.equal((await runMacro(null, make, {actors, choice: null})).saved, null);
});

test("macro: a version of an entry comes from the entry that has it", async () => {
	const data = file(wizard());
	const feat = data.items.find(i => i.type === "feat" && entityOf(i));
	feat.flags[FOUNDRY_FLAG].entity = {prop: "feat", name: "Gift; Red", source: "TST"};
	const look = async versions => {
		const {saved} = await runMacro(data, ref => (ref.prop === "feat" ? theirs("feat", {description: {value: `${ref.name} ${!!ref.isVersion}`}}) : null), {versions});
		return saved.data.items.find(i => i._id === feat._id).system.description.value;
	};
	assert.equal(await look(["Gift; Blue", "Gift; Red"]), "Gift; Red true");
	assert.equal(await look([]), "Gift false");
});

test("export: a thing that the character wears is no loot, because Foundry forgets it there", () => {
	const typeOf = entry => {
		const char = validateCharacter({...wizard(), inventory: [{id: "x1", ref: "test pack|tst", qty: 1, equipped: false, attuned: false, notes: null, ...entry}]});
		const item = file(char).items.find(i => i.flags[FOUNDRY_FLAG].ref === "test pack|tst");
		return [item.type, item.system.equipped];
	};
	assert.deepEqual(typeOf({}), ["loot", false]);
	assert.deepEqual(typeOf({equipped: true}), ["equipment", true]);
});
