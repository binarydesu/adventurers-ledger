// Characters for scripts/compare-results.mjs: random ones, changed so that they use as many rules as possible. Each one
// has a number, and the same number always gives the same character.
import {SPELL_EFFECTS} from "../../shared/engine/curated.js";
import {entKey} from "../../shared/util.js";
import {VARIANTS} from "../../shared/variants.js";
import {seededRand} from "./helpers.mjs";

const ALL = {mode: "all", list: []};

/**
 * The characters `from` to `from + count - 1`, as {name, char, opts}. The first two are empty. The next ones go through
 * all classes, species and backgrounds in turn. `rules` has the functions of the rules engine.
 */
export function* madeCharacters (rules, idx, {from = 0, count = 200} = {}) {
	const known = keysOf(idx);
	const offered = Object.fromEntries(["2024", "2014"].map(ruleset => [ruleset, rules.availableOptions(idx, ruleset, ALL)]));
	for (let i = from; i < from + count; i++) {
		const rand = seededRand(i + 1);
		const make = {i, rules, idx, known, rand, one: list => list[rand(list.length) - 1], often: (n, of) => rand(of) <= n};
		const ruleset = i % 2 ? "2014" : "2024";
		if (i < 2) {
			yield {name: `character ${i}`, char: rules.newCharacter({ruleset, name: "Empty"})};
			continue;
		}
		const turn = list => entKey(list[(i >> 1) % list.length].name, list[(i >> 1) % list.length].source);
		const {species, classes, backgrounds} = offered[ruleset];
		let char = rules.randomCharacter(idx, {ruleset, level: 1 + (i * 7) % 20, rand, speciesKey: turn(species), classKey: turn(classes), backgroundKey: turn(backgrounds)});
		const opts = i % 4 === 3 ? {sourcePolicy: {...ALL, variants: someVariants(make)}} : i % 8 === 6 ? {sourcePolicy: {mode: "whitelist", list: someSources(make)}} : undefined;
		if (i % 3 === 0) char = nextSubclass(char, make);
		if (i % 3 === 1) char = moreClasses(char, make);
		if (i % 5 === 2) extraOptions(char, make);
		addItems(char, make);
		ownRules(char, make);
		playState(char, make);
		if (i % 7 === 3) spoilAnswers(char, make);
		yield {name: `character ${i}`, char: rules.validateCharacter(char), opts};
	}
}

const keysOf = idx => ({
	items: [...idx.items.keys()],
	baseItems: [...idx.baseitems.keys()],
	magicVariants: [...idx.magicvariants.keys()],
	spells: [...idx.spells.keys()],
	conditions: [...idx.conditions.keys()],
	options: [...idx.optionalfeatures.keys()],
	feats: [...idx.feats.keys()],
	classes: [...idx.classes.keys()],
});

const someSources = ({idx, often}) => [...idx.sourceById.keys()].filter(() => often(2, 3));

function someVariants ({one, often}) {
	return Object.fromEntries(Object.keys(VARIANTS).filter(() => often(1, 2)).map(kind => [kind, one(VARIANTS[kind])]));
}

/** A high level and a subclass, which goes through all of them in turn. The levels have different proficiency bonuses. */
function nextSubclass (char, {i, rules, idx, rand}) {
	const all = [...idx.subclasses.keys()].filter(key => idx.classes.has(key.split("|").slice(0, 2).join("|")));
	const key = all[(i / 3) % all.length];
	const cls = key.split("|").slice(0, 2).join("|");
	const levels = Array.from({length: [20, 14, 8][(i / 3) % 3]}, () => ({class: cls, hp: null}));
	return rules.fill({...char, levels, subclasses: {[cls]: key}, choices: {}, pools: {}}, idx, {rand}).char;
}

/** Some levels get another class. The new decisions get an answer. */
function moreClasses (char, {rules, idx, known, one, rand}) {
	const others = [one(known.classes), one(known.classes)];
	const levels = char.levels.map((level, i) => (i && rand(3) === 1 ? {class: one(others), hp: rand(6)} : level));
	return rules.fill({...char, levels}, idx, {rand}).char;
}

function extraOptions (char, {known, one}) {
	char.pools = {...char.pools, "extra:options": [one(known.options), one(known.options), one(known.options)], "extra:feats": [one(known.feats), one(known.feats)]};
}

const OWN_ITEMS = [
	{kind: "melee", bonus: 1, damage: "1d8", damageType: "slashing", category: "martial", properties: ["F"], attunement: true},
	{kind: "armor", weight: "medium", armorClass: 15, bonus: 1},
	{kind: "ring", bonusAc: 1, bonusSavingThrow: 1, charges: 3, recharge: "dawn"},
];

function addItems (char, {known, one, often, rand}) {
	const items = [
		...Array.from({length: 7}, () => ({ref: one(known.items)})),
		...Array.from({length: 2}, () => ({variant: one(known.magicVariants), base: one(known.baseItems)})),
		{ref: known.items.find(key => key.startsWith("spell scroll")) || one(known.items), spell: one(known.spells)},
		{custom: {name: "Own item", description: "A test.", rules: one(OWN_ITEMS)}},
		{ref: one(known.items), name: "Named item", weight: 3.5},
	].map((item, i) => ({...item, id: `made${i}`, qty: often(1, 4) ? rand(20) : 1, equipped: often(2, 3), attuned: often(1, 2)}));
	items[0].bag = true;
	items[1].container = "made0";
	char.inventory = [...char.inventory, ...items];
}

const TARGETS = ["ac", "hp", "initiative", "speed", "attack", "damage", "spellDc", "spellAttack", "check", "save", "passive.perception", "save.dex", "skill.stealth", "ability.str"];
const CHANGES = [
	{target: "ac", value: 2}, {target: "attack", dice: "1d4"}, {target: "check", mode: "advantage"}, {target: "check", value: 1},
	{target: "speed", value: 10}, {target: "skill.arcana", value: 3}, {target: "save", mode: "disadvantage"},
];

function ownRules (char, {one, often, rand}) {
	if (often(1, 2)) char.customModifiers = [0, 1, 2].map(i => ({id: `m${i}`, target: one(TARGETS), value: rand(5) - 2, note: null}));
	if (often(1, 3)) char.customResources = [{id: "r1", name: "Own counter", max: rand(5), rest: "long"}];
	if (often(1, 3)) char.customDefenses = [{id: "d1", kind: "resist", value: "fire", note: null}, {id: "d2", kind: "conditionImmune", value: "charmed", note: null}].filter(() => often(1, 2));
	char.effects = [0, 1].map(i => ({id: `e${i}`, name: `Own effect ${i}`, until: one([null, "short", "long"]), changes: [one(CHANGES), one(CHANGES)]}));
}

function playState (char, {rules, idx, known, one, often, rand}) {
	const {sheet} = rules.evaluate(char, idx);
	const state = char.state;
	state.hp = {current: Math.max(0, sheet.hp.max - rand(20)), temp: rand(5) - 1};
	if (often(1, 3)) state.conditions = [one(known.conditions), one(known.conditions)];
	if (often(1, 3)) state.exhaustion = rand(6);
	if (often(1, 2)) state.activeEffects = ["e0", "e1"].filter(() => often(2, 3));
	if (often(1, 3)) state.spellEffects = {[one(Object.keys(SPELL_EFFECTS))]: {}, "guidance|xphb": {choice: "skill.arcana"}};
	if (often(1, 3)) state.concentration = one(known.spells);
	if (often(1, 2)) state.slotsUsed = state.slotsUsed.map((_, i) => (i < 3 ? rand(3) - 1 : 0));
	for (const {id, max} of sheet.resources || []) if (often(1, 3)) state.resourcesUsed[id] = Math.min(rand(3), Number(max) || 1);
	if (sheet.modes?.length) state.modes = Object.fromEntries(sheet.modes.map(mode => [mode.id, one(mode.options).id ?? one(mode.options).value]));
}

/** Decisions that are open again, and answers that do not fit any more. */
function spoilAnswers (char, {one, often}) {
	const ids = Object.keys(char.choices);
	for (const id of ids) if (often(1, 4)) char.choices[id] = char.choices[one(ids)];
	for (const id of ids) if (often(1, 4)) delete char.choices[id];
	for (const id of Object.keys(char.pools)) if (often(1, 3)) char.pools[id] = [...char.pools[id].slice(1), "nothing|tst"];
}
