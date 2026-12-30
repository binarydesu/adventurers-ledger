// How many formulas in the texts of the features have the number of the character, on real data.
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
//   LIST=1 prints each formula without a number.
import {test} from "node:test";
import assert from "node:assert/strict";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import {sentences} from "../../shared/engine/feature-text.js";
import {aboutFeature, withNumbers} from "../../shared/engine/text-numbers.js";
import {newCharacter} from "../../shared/character.js";

const dir = process.env.FIVETOOLS_DIR;
const opts = {skip: dir ? false : "FIVETOOLS_DIR is not set"};
const lc = s => String(s ?? "").toLowerCase();
const BASE = {str: 13, dex: 14, con: 15, int: 16, wis: 17, cha: 18};
/** A text with one of these forms promises a number. */
const FORMULA = /\bspell save DC\b|\b(?:DC|equals?(?: to)?|equal to) (?:=|equals |is )?(?:8 (?:\+|plus)|\d*d\d+ (?:\+|plus) your|(?:half |twice )?your (?:\w+ )?(?:level|modifier\b|proficiency bonus))/i;
/** The smallest share with a number, in percent. The rest depends on a choice or on a value that the text describes. */
const LEAST = 90;

let idx;
test("load data", opts, async () => {
	idx = createIndex(JSON.parse((await buildCompendium(new DataLoader({dir}), [])).json));
});

const rulesetOf = ent => ({one: "2024", classic: "2014"}[ent.edition] || (idx.sourceById.get(lc(ent.source))?.edition === "2024" ? "2024" : "2014"));
const isOf = ruleset => ([, ent]) => rulesetOf(ent) === ruleset;

function characterOf (ruleset, cls, part) {
	const key = cls.includes("|") ? cls : `${cls}|${ruleset === "2024" ? "xphb" : "phb"}`;
	return {...newCharacter({ruleset}), abilities: {method: "manual", base: BASE}, levels: Array.from({length: 20}, () => ({class: key, hp: null})), ...part};
}

function textsOf (node) {
	if (typeof node === "string") return [node];
	return node && typeof node === "object" ? Object.values(node).flatMap(textsOf) : [];
}

for (const ruleset of ["2014", "2024"]) {
	test(`the formulas in the texts of features have their number, ${ruleset}`, opts, () => {
		const classKey = sc => lc(`${sc.className}|${sc.classSource || "PHB"}`);
		const characters = [
			...[...idx.subclasses].filter(([, sc]) => idx.classes.has(classKey(sc)) && rulesetOf(idx.classes.get(classKey(sc))) === ruleset)
				.map(([key, sc]) => characterOf(ruleset, classKey(sc), {subclasses: {[classKey(sc)]: key}})),
			...[...idx.races].filter(isOf(ruleset)).map(([key]) => characterOf(ruleset, "cleric", {species: {key}})),
			characterOf(ruleset, "cleric", {pools: {"extra:feats": [...idx.feats].filter(isOf(ruleset)).map(([key]) => key)}}),
		];
		const seen = new Map();
		for (const char of characters) {
			const {features, sheet} = evaluate(char, idx);
			for (const feature of features) {
				const about = aboutFeature(feature, sheet);
				for (const sentence of textsOf(feature.entries).flatMap(sentences)) {
					if (!seen.has(sentence) && FORMULA.test(sentence)) seen.set(sentence, withNumbers(sentence, about) !== sentence);
				}
			}
		}
		const open = [...seen].filter(([, hasNumber]) => !hasNumber).map(([sentence]) => sentence);
		const share = 100 * (1 - open.length / seen.size);
		console.log(`${ruleset}: ${seen.size} formulas in texts, ${share.toFixed(1)} % with a number`);
		if (process.env.LIST) console.log(open.join("\n"));
		assert.ok(seen.size > 200, `${seen.size} formulas`);
		assert.ok(share >= LEAST, `only ${share.toFixed(1)} % of the formulas have a number, LIST=1 names the others`);
	});
}
