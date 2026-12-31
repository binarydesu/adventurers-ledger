// A character that is made of homebrew only, by the 2014 rules and by the 2024 rules: every part of the file is on the sheet.
import assert from "node:assert/strict";
import {test} from "node:test";
import {newCharacter} from "../../shared/character.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {fill} from "../../shared/engine/decisions.js";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {fixtureIndex, seededRand} from "../helpers/helpers.mjs";

const source = "HBAll";
const own = (name, more = {}) => ({name, source, entries: [`${name} of the homebrew file.`], ...more});

function homebrew (edition) {
	const feature = (name, level) => own(name, {className: "Warden", classSource: source, level});
	return {
		_meta: {sources: [{json: source, full: "All of it", abbreviation: "ALL"}], edition},
		class: [own("Warden", {
			edition, hd: {number: 1, faces: 8}, proficiency: ["wis", "con"], startingProficiencies: {weapons: ["simple"]},
			casterProgression: "full", spellcastingAbility: "wis", preparedSpellsProgression: Array(20).fill(2),
			classTableGroups: [{title: "Spell Slots", colLabels: ["1", "2"], rowsSpellProgression: Array(20).fill([3, 2])}], classFeatures: [`Moss Skin|Warden|${source}|1`, {classFeature: `Warden Path|Warden|${source}|3`, gainSubclassFeature: true}],
			subclassTitle: "Warden Path",
		})],
		classFeature: [feature("Moss Skin", 1), feature("Warden Path", 3)],
		subclass: [own("Root Path", {shortName: "Root", className: "Warden", classSource: source, edition, subclassFeatures: [`Deep Root|Warden|${source}|Root|${source}|3`]})],
		subclassFeature: [own("Deep Root", {className: "Warden", classSource: source, subclassShortName: "Root", subclassSource: source, level: 3})],
		race: [own("Fernling", {edition, size: ["M"], speed: 35, resist: ["cold"]})],
		background: [own("Gardener", {edition, skillProficiencies: [{nature: true}]})],
		feat: [own("Green Thumb", {category: "O", skillProficiencies: [{survival: true}]})],
		spell: [own("Vine Lash", {level: 1, school: "T", time: [{number: 1, unit: "action"}], range: {type: "point", distance: {type: "feet", amount: 30}}, components: {v: true}, duration: [{type: "instant"}], classes: {fromClassList: [{name: "Warden", source}]}})],
		item: [own("Thorn Staff", {type: "M", rarity: "none", weaponCategory: "simple", dmg1: "1d6", dmgType: "P", weapon: true})],
	};
}

for (const [ruleset, edition] of [["2014", "classic"], ["2024", "one"]]) {
	test(`homebrew only: class, subclass, species, background, feat, spell and item work (${ruleset})`, async () => {
		const {dir} = await fixtureIndex();
		const res = await buildCompendium(new DataLoader({dir}), [{id: "b1", name: "All", data: homebrew(edition)}], () => {});
		const idx = createIndex(JSON.parse(res.json));
		const key = name => `${name.toLowerCase()}|${source.toLowerCase()}`;
		const start = {
			...newCharacter({ruleset, name: "Home"}), species: {key: key("Fernling")}, background: {key: key("Gardener")},
			levels: Array.from({length: 3}, () => ({class: key("Warden"), hp: null})), subclasses: {[key("Warden")]: `${key("Warden")}|${key("Root")}`},
			pools: {"extra:feats": [key("Green Thumb")]}, inventory: [{id: "i1", ref: key("Thorn Staff"), qty: 1, equipped: true}],
		};
		assert.deepEqual([...idx.subclasses.keys()].filter(k => k.includes("hball")), [start.subclasses[key("Warden")]]);
		const {char, result} = fill(start, idx, {rand: seededRand(3)});
		const {sheet, features, warnings} = result;
		assert.deepEqual([result.pending, warnings], [0, []]);
		assert.deepEqual([sheet.classes[0].name, sheet.classes[0].subclass?.name, sheet.species.name, sheet.background.name], ["Warden", "Root Path", "Fernling", "Gardener"]);
		for (const name of ["Moss Skin", "Deep Root", "Green Thumb"]) assert.ok(features.some(f => f.name === name), name);
		assert.deepEqual([sheet.speed.walk, sheet.resist], [35, ["cold"]]);
		assert.deepEqual([sheet.skills.nature.prof, sheet.skills.survival.prof], [1, 1]);
		assert.ok(sheet.attacks.some(a => a.name === "Thorn Staff"), "the weapon");
		assert.ok(JSON.stringify([char.pools, sheet.spellcasting]).includes(key("Vine Lash")), "the spell");
	});
}
