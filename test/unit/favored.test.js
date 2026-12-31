// The favored enemies and terrains of a ranger, as in the 2014 rules. All texts are made up.
import {test} from "node:test";
import assert from "node:assert/strict";
import {favoredOf} from "../../shared/engine/favored.js";
import {runKeeper as run} from "../helpers/keeper.mjs";

const RULESETS = ["2014", "2024"];
const FOE = {name: "Sworn Foe", entries: [
	"Choose a type of favored enemy: moths, slimes, or the lost. Alternatively, you can select two races of humanoid (such as moles and voles) as favored enemies.",
	"You have advantage on Wisdom (Survival) checks to track your favored enemies, as well as on Intelligence checks to recall information about them.",
	"When you gain this feature, you also learn one language of your choice that is spoken by your favored enemies, if they speak one at all.",
]};
const MORE = {name: "More Foes", level: 6, entries: ["You choose one additional favored enemy, as well as an associated language."]};
const LAND = {name: "Known Lands", entries: [
	"Choose one type of favored terrain: attic, cellar, or swamp. When you make an Intelligence or Wisdom check related to your favored terrain, your proficiency bonus is doubled if you are using a skill that you're proficient in.",
]};

const ranger = (features, choices = {}, more = {}) => run({features, char: {choices}, ...more});
const favored = ({choices}) => choices.filter(({id}) => /favored\d+$/.test(id));
const labels = choice => choice.options.map(o => o.label);
/** The first choices of a ranger, answered with these values. */
function answered (features, values, more) {
	const open = favored(ranger(features, {}, more));
	return ranger(features, Object.fromEntries(open.map(({id}, i) => [id, [values[i]]])), more);
}

test("the player chooses favored enemies and terrains, wherever the text has them, in both rules", () => {
	for (const ruleset of RULESETS) {
		const open = favored(ranger([FOE, LAND], {}, {ruleset}));
		assert.deepEqual(open.map(({labelKey, missing}) => [labelKey, missing > 0 || missing === true]), [["choice.favoredEnemy", true], ["choice.favoredTerrain", true]]);
		assert.deepEqual(open.map(labels), [["Moths", "Slimes", "Lost", "Two Humanoid Races"], ["Attic", "Cellar", "Swamp"]]);
	}
});

test("the notes for the rolls and the feature name what the player chose", () => {
	const {sheet, features} = answered([FOE, LAND], ["moths", "swamp"]);
	const own = sheet.rollNotes.filter(({name}) => [FOE.name, LAND.name].includes(name)).map(({name, targets, kind, condition}) => [name, targets, kind, condition]);
	assert.deepEqual(own, [
		["Sworn Foe", ["skill.survival"], "advantage", "to track moths"],
		["Sworn Foe", ["check.int"], "advantage", "to recall information about moths"],
		["Known Lands", ["check.int", "check.wis"], "twice", "about swamp"],
	]);
	assert.deepEqual(features.filter(f => f.picked).map(f => [f.name, f.picked]), [["Sworn Foe", ["Moths"]], ["Known Lands", ["Swamp"]]]);
});

test("a later enemy comes from the first list, without the one that the ranger has", () => {
	assert.equal(favored(ranger([FOE, MORE], {}, {level: 5})).length, 1);
	const [, later] = favored(answered([FOE, MORE], ["slimes", "x"]));
	assert.deepEqual(labels(later), ["Moths", "Lost", "Two Humanoid Races"]);
	assert.deepEqual(favored(ranger([MORE])), [], "another feature took the place of the first one");
});

test("the language of an enemy is a choice, but never an open one", () => {
	const {choices} = ranger([FOE]);
	const language = choices.find(({id}) => /favored0:language/.test(id));
	assert.ok(language && !language.missing);
	assert.ok(!ranger([LAND]).choices.some(({id}) => /favored0:language/.test(id)), "a terrain has none");
	const {value} = language.options.at(-1);
	const known = choices => ranger([FOE], choices).sheet.proficiencies.languages;
	assert.deepEqual([known({}).includes(value), known({[language.id]: [value]}).includes(value)], [false, true]);
});

test("a feature can name the enemies, and other texts give nothing", () => {
	const named = {name: "Old Grudge", entries: ["You gain the following favored enemies: moths, slimes, and undead."]};
	assert.deepEqual(favoredOf(named).names.map(({name}) => name), ["moths", "slimes", "undead"]);
	assert.deepEqual(ranger([named]).features.find(f => f.name === named.name).picked, ["Moths", "Slimes", "Undead"]);
	for (const text of ["You can mark a creature as your favored enemy for 1 minute.", "Your favored enemies fear you.", "Choose an enemy: a moth or a slime."]) {
		assert.deepEqual(favoredOf({entries: [text]}), {picks: [], names: [], uses: []}, text);
	}
});

test("a feat or an option can give a favored enemy too, and a feat can ask for a type of damage", () => {
	const spells = "Spells you cast ignore resistance to damage of the chosen type.";
	const list = "choose one of the following damage types: acid, cold, or fire.";
	for (const ruleset of RULESETS) {
		const change = data => {
			data.feat.push({name: "Hot Hands", source: "HB", category: "O", entries: [`When you gain this feat, ${list}`, spells]});
			data.feat.push({name: "Old Hunter", source: "HB", category: "O", entries: FOE.entries});
			data.feat.push({name: "Ward", source: "HB", category: "O", entries: [`When you finish a long rest, ${list}`, spells]});
			data.optionalfeature.push({name: "Young Hunter", source: "HB", featureType: ["EI"], entries: FOE.entries});
		};
		const hunter = choices => run({ruleset, change, char: {choices, pools: {"extra:feats": ["hot hands|hb", "old hunter|hb", "ward|hb"], "extra:options": ["young hunter|hb"]}}});
		const open = favored(hunter({}));
		assert.deepEqual(open.map(({labelKey}) => labelKey).sort(), ["choice.damageType", "choice.favoredEnemy", "choice.favoredEnemy"]);
		const damage = open.find(({labelKey}) => labelKey === "choice.damageType");
		assert.deepEqual(labels(damage), ["Acid", "Cold", "Fire"]);
		assert.deepEqual(hunter({[damage.id]: ["fire"]}).features.find(({name}) => name === "Hot Hands").picked, ["Fire"]);
	}
});
