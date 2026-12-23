// Decisions that a book describes only in its text: a species from a list of traits, effects of an option, and what the
// game master gives. All names are invented.
import {test} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex, seededRand} from "../helpers.mjs";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {textGrants} from "../../shared/engine/text-grants.js";
import {answer, fill, pick} from "../../shared/engine/decisions.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {newCharacter, validateCharacter} from "../../shared/character.js";

const again = (...entries) => ({type: "entries", name: "More", entries});
const trait = (name, entries, type = ["KIN", "C"]) => ({name, source: "HB", featureType: type, entries: [].concat(entries)});
const TRAITS = [
	trait("Gloom Eyes", ["You like the dark. You can see in {@variantrule Dim Light|XPHB} within 60 feet of you as if it were bright light, and in darkness within 60 feet of you as if it were dim light.", again("If you take this trait twice, the range of your {@sense Darkvision|XPHB} increases to 120 feet.")]),
	trait("Quiet Feet", ["You have proficiency in the {@skill Stealth|XPHB} skill.", again("If you take this trait twice, you have advantage on Stealth checks.")]),
	trait("Thick Blood", ["Your {@variantrule Hit Points|XPHB|Hit Point} maximum increases by 1, and it increases by 1 each time you gain a level.", again("If you take this trait twice, your Hit Point maximum increases by 2 instead of 1, and it increases by 2 each time you gain a level.")]),
	trait("Many Tongues", ["You learn two languages of your choice.", again("If you take this trait multiple times, you learn two new languages each time.")]),
	trait("Bark Skin", ["When you are not wearing armor, your AC is equal to 13 + your Dexterity modifier.", "You have Resistance to one of the following damage types of your choice: Cold, Fire, or Poison."]),
	trait("Long Legs", ["Your Speed increases by 5 feet. You have a Climb Speed equal to your Speed.", "You add your {@variantrule Proficiency|XPHB|Proficiency Bonus} to your Initiative rolls."]),
	trait("Hard Fists", ["Your {@variantrule Unarmed Strike|XPHB|Unarmed Strikes} deal damage equal to {@dice 1d6} + your Strength or Dexterity modifier."]),
];
const CANTRIP = trait("Spark of Magic", ["You learn one cantrip of your choice from any spell list, which you cast using the associated ability score.", again("If you take this trait multiple times, you select a different cantrip each time, or you can select a level 1 spell from the same list as a cantrip you have previously chosen. If you select a level 1 spell, you can cast it once without expending a spell slot.")], ["SPK"]);
const onLists = (name, level, ...classes) => ({name, source: "HB", level, school: "V", time: [{number: 1, unit: "action"}], range: {type: "point", distance: {type: "self"}}, components: {v: true}, duration: [{type: "instant"}], entries: ["It glows."], classes: {fromClassList: classes.map(c => ({name: c, source: "XPHB"}))}});
const link = n => `{@optfeature ${n}|HB}`;
const BREW = {
	_meta: {sources: [{json: "HB"}], edition: "one", optionalFeatureTypes: {KIN: "Kin Trait"}},
	race: [
		{name: "Mirefolk", source: "HB", size: ["S", "M"], speed: 30, speedEntry: {type: "item", entries: ["30 feet. If you are Small, you can reduce your {@variantrule Speed|XPHB} by 5 feet to gain an extra traditional trait."]}, entries: [
			{type: "inset", name: "Usual Mirefolk Traits", entries: [{type: "list", items: ["Gloom Eyes", "Quiet Feet", "Thick Blood"].map(link)}]},
			{type: "entries", name: "Trait Selection", entries: ["You can swap them for {@filter any of the traits|optionalfeatures|source=HB|feature type=kin}, building your character around any three traits."]},
		]},
		{name: "Plainfolk", source: "HB", size: ["M"], speed: 30, entries: [{type: "entries", name: "Lore", entries: [`They know about ${link("Gloom Eyes")}.`]}]},
	],
	spell: [onLists("Glow Page", 0, "Wizard"), onLists("Glow Smile", 0, "Bard", "Wizard"), onLists("Glow Root", 0, "Cleric", "Druid"), onLists("Page Storm", 1, "Wizard"), onLists("Root Storm", 1, "Druid")],
	optionalfeature: [...TRAITS, CANTRIP, {name: "Ash Crown", source: "HB", featureType: ["ASH:B"], entries: ["You have resistance to fire damage."]}],
};

let idx;
async function index () {
	if (idx) return idx;
	const {dir} = await fixtureIndex();
	idx = createIndex(JSON.parse((await buildCompendium(new DataLoader({dir}), [{id: "b1", name: "Brew", data: BREW}], () => {})).json));
	return idx;
}
const POLICY = {mode: "all", list: []};
const base = (extra = {}) => ({...newCharacter({ruleset: "2024", name: "Moss", sourcePolicy: POLICY}), species: {key: "mirefolk|hb"}, background: {key: "sentinel|tst"}, levels: Array.from({length: 3}, () => ({class: "fighter|tst", hp: 6})), ...extra});
const key = n => `${n.toLowerCase()}|hb`;
const withTraits = (...names) => base({pools: {"species:traits": names}});

test("species traits: the player picks from the whole list, and the usual traits are a suggestion", async () => {
	const i = await index();
	const res = evaluate(base(), i);
	const pool = res.pools.find(p => p.id === "species:traits");
	assert.deepEqual([pool.limit, pool.missing, pool.options.length], [3, true, 7]);
	assert.deepEqual(pool.suggested, ["gloom eyes|hb", "quiet feet|hb", "thick blood|hb"]);
	assert.equal(evaluate(base({species: {key: "plainfolk|hb"}}), i).pools.some(p => p.id === "species:traits"), false, "one link in a text is no list of traits");
	const filled = fill(base(), i, {ids: ["species:traits"], rand: seededRand(1)}).char;
	assert.deepEqual(filled.pools["species:traits"], pool.suggested, "the dice take the usual traits");
	assert.deepEqual(pick(filled, i, "species", "plainfolk|hb").char.pools["species:traits"], undefined);
	assert.doesNotThrow(() => validateCharacter(withTraits(key("Gloom Eyes"), `${key("Gloom Eyes")}*2`)));
});

test("species traits: the chosen traits work, and a second pick has its own effect", async () => {
	const i = await index();
	const plain = evaluate(withTraits(), i).sheet;
	const one = evaluate(withTraits(...["Gloom Eyes", "Quiet Feet", "Thick Blood"].map(key)), i);
	assert.equal(one.sheet.senses.darkvision ?? one.sheet.senses.find?.(s => s.name === "darkvision")?.range, 60);
	assert.equal(one.sheet.skills.stealth.prof, 1);
	assert.equal(one.sheet.hp.max, plain.hp.max + 3);
	assert.deepEqual(one.features.filter(f => f.origin.type === "species").map(f => f.name), ["Gloom Eyes", "Quiet Feet", "Thick Blood"], "the lists of the text are no traits");
	const twice = evaluate(withTraits(key("Thick Blood"), `${key("Thick Blood")}*2`, `${key("Gloom Eyes")}*2`), i);
	assert.equal(twice.sheet.hp.max, plain.hp.max + 6);
	assert.equal(twice.pools.find(p => p.id === "species:traits").value.length, 2, "a second pick needs the first one");
	const tongues = evaluate(withTraits(key("Many Tongues"), `${key("Many Tongues")}*2`), i);
	assert.deepEqual(tongues.choices.filter(c => c.labelKey === "choice.language" && c.origin.type === "species").map(c => c.count), [2, 2]);
	assert.ok(tongues.pools.find(p => p.id === "species:traits").options.some(o => o.value === `${key("Many Tongues")}*3`));
});

test("species traits: a small character can give up speed for one more trait", async () => {
	const i = await index();
	assert.equal(evaluate(base(), i).choices.some(c => c.id === "species:slower"), false, "a medium one cannot");
	const small = base({choices: {"species:size": ["S"]}});
	const open = evaluate(small, i);
	assert.equal(open.choices.find(c => c.id === "species:slower").missing, false);
	const slow = answer(small, i, "species:slower", 1).result;
	assert.deepEqual([slow.sheet.speed.walk, slow.pools.find(p => p.id === "species:traits").limit], [25, 4]);
});

test("text of an option: armor class, speed, initiative, resistance and unarmed strikes", async () => {
	const i = await index();
	const plain = evaluate(withTraits(), i).sheet;
	const {sheet, choices} = evaluate(withTraits(...["Bark Skin", "Long Legs", "Hard Fists"].map(key)), i);
	assert.equal(sheet.ac.value, 13 + sheet.mod.dex);
	assert.deepEqual([sheet.speed.walk, sheet.speed.climb], [35, 35]);
	assert.equal(sheet.initiative, plain.initiative + sheet.pb);
	assert.deepEqual(choices.find(c => c.id === "species:trait:bark-skin-hb:resist:0").options.map(o => o.value), ["cold", "fire", "poison"]);
	assert.match(sheet.attacks.find(a => a.id === "unarmed").damage, /^1d6/);
});

test("text of an option: only whole sentences with a known form count", () => {
	const read = (...entries) => textGrants({name: "x", entries}).first;
	assert.deepEqual(read("While you rage, you have resistance to fire damage. You have resistance to lies damage."), {});
	assert.deepEqual(read("You have proficiency in the Flying skill.", "Choose a tool. You have proficiency with that tool."), {});
	assert.deepEqual(read("You have proficiency with Tinker's Tools."), {toolProficiencies: [{"tinker's tools": true}]});
	assert.deepEqual(read("Choose an {@item Artisan's Tools|XPHB}. You have proficiency with that tool."), {toolProficiencies: [{anyArtisansTool: 1}]});
	assert.deepEqual(read("You have training with Medium armor and with Shields."), {armorProficiencies: [{medium: true, shield: true}]});
	assert.deepEqual(read("You have proficiency with {@item Musical Instrument|XPHB|two instruments} of your choice."), {toolProficiencies: [{anyMusicalInstrument: 2}]});
	assert.deepEqual(textGrants(null).first, {});
});

test("from the game master: an option that no class opens, and a feat", async () => {
	const i = await index();
	const open = evaluate(base(), i);
	const pools = open.pools.filter(p => p.optional);
	assert.deepEqual(pools.map(p => [p.id, p.missing]), [["extra:options", false], ["extra:feats", false]]);
	assert.ok(pools[0].options.some(o => o.value === key("Ash Crown")));
	assert.equal(i.optionalfeatures.get(key("Quiet Feet"))._typeNames[0], "Kin Trait");
	const c = base({pools: {"extra:options": [key("Ash Crown"), "nothing|hb"], "extra:feats": ["initiate|tst"]}});
	const res = evaluate(c, i);
	assert.ok(res.sheet.resist.includes("fire"));
	assert.deepEqual(["Ash Crown", "Initiate"].map(n => res.features.filter(f => f.name === n).length), [1, 1]);
	assert.equal(fill(base(), i, {rand: seededRand(2)}).char.pools["extra:feats"], undefined, "the dice add nothing here");
	assert.deepEqual(pick(c, i, "species", "plainfolk|hb").char.pools["extra:feats"], ["initiate|tst"], "a new species keeps it");
	assert.deepEqual(pick(c, i, "class", [...i.classes.keys()].find(k => k !== "fighter|tst")).char.pools["extra:feats"], ["initiate|tst"], "a new class too");
});

test("a cantrip from any list: the list sets the ability, and a question names its trait and its spell", async () => {
	const i = await index();
	// The trait stands on the list through the types of the species.
	const types = CANTRIP.featureType;
	i.optionalfeatures.get("spark of magic|hb").featureType = ["KIN"];
	try {
		const run = choices => evaluate({...withTraits("spark of magic|hb*2", "spark of magic|hb"), choices}, i);
		const spells = res => res.choices.filter(c => c.origin?.feature && c.kind === "spell");
		const asks = res => res.choices.filter(c => c.labelKey === "choice.spellAbility");
		const open = run({});
		assert.deepEqual(spells(open).map(c => c.origin.feature), ["Spark of Magic", "Spark of Magic (×2)"], "the first pick stands first");
		assert.deepEqual(asks(open), [], "without a spell there is nothing to ask");
		const [one, two] = spells(open).map(c => c.id);
		const grant = (res, name) => res.sheet.spellcasting.other.find(g => g.name === name);

		// One list or lists with the same ability: no question.
		const wizard = run({[one]: ["glow page|hb"], [two]: ["glow root|hb"]});
		assert.deepEqual(asks(wizard), []);
		assert.deepEqual([grant(wizard, "Glow Page").ability, grant(wizard, "Glow Root").ability], ["int", "wis"]);

		// Lists with different abilities: the question offers only these, and an old answer outside of them does not count.
		const abilityId = one.replace("known:_:0", "ability");
		const mixed = run({[one]: ["glow smile|hb"], [abilityId]: ["wis"]});
		assert.deepEqual(asks(mixed).map(c => [c.spells, c.origin.feature, c.options.map(o => o.value), c.missing]), [[["Glow Smile"], "Spark of Magic", ["int", "cha"], true]]);
		assert.equal(grant(run({[one]: ["glow smile|hb"], [abilityId]: ["cha"]}), "Glow Smile").ability, "cha");

		// The second pick: another cantrip, or a level 1 spell of the same list with one free use.
		const second = res => spells(res)[1].options.map(o => o.value);
		assert.ok(!second(wizard).includes("glow page|hb"));
		assert.ok(second(wizard).includes("page storm|hb"));
		assert.ok(!second(wizard).includes("root storm|hb"));
		const storm = grant(run({[one]: ["glow page|hb"], [two]: ["page storm|hb"]}), "Page Storm");
		assert.deepEqual([storm.kind, storm.ability, storm.uses, Boolean(storm.slots)], ["innate", "int", {per: "long", count: 1}, false]);
	} finally {
		i.optionalfeatures.get("spark of magic|hb").featureType = types;
	}
});
