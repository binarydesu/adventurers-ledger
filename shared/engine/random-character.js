// Random characters: builds a complete random character, or picks random starting equipment.
// Decisions are written by `fill` in decisions.js; this file only starts from a random base.

import {entKey, STANDARD_ARRAY, lc} from "../util.js";
import {cryptoRandInt} from "../dice.js";
import {classKey} from "./data-index.js";
import {equipmentLines, grantChoices, replaceStartingEquipment, toolPicks} from "./equipment.js";
import {evaluate} from "./evaluate.js";
import {newCharacter} from "../character.js";
import {randomName} from "./generators.js";
import {availableOptions, assignArray, classAbilityPriority, pickOne, rollAbilityScores} from "./randomize.js";
import {fill} from "./decisions.js";
import {onlyCore} from "./core-books.js";

const sourceOfKey = key => key.slice(key.lastIndexOf("|") + 1);

/**
 * Starting equipment for class (first level) and background, chosen randomly. A free choice of a weapon or a tool takes
 * one of the core books, so that nobody starts with a rare thing of a setting. The builder can replace it later.
 */
export function randomStartingEquipment (char, idx, {rand = cryptoRandInt, sourcePolicy = char.sourcePolicy} = {}) {
	const parts = [];
	const cls = idx.classes.get(char.levels?.[0]?.class);
	const bg = idx.backgrounds.get(char.background?.key);
	const {choices} = evaluate(char, idx);
	for (const [type, src] of [["class", cls?.startingEquipment], ["background", bg?.startingEquipment]]) {
		if (!src) continue;
		const own = toolPicks(idx, char.ruleset, src, choices, type);
		const lines = equipmentLines(src);
		const selection = {lines: {}, picks: {}};
		lines.forEach(line => {
			// A character ready to play needs gear: options with items win over "gold only".
			const withItems = line.options.map((o, i) => ({o, i})).filter(({o}) => o.grants.some(g => !g.gold));
			const pool = withItems.length ? withItems.map(x => x.i) : line.options.map((_, i) => i);
			const oi = pool.length > 1 ? pool[rand(pool.length) - 1] : pool[0] ?? 0;
			selection.lines[line.id] = oi;
			line.options[oi]?.grants.forEach((g, gi) => {
				const key = `${line.id}:${oi}:${gi}`;
				const opts = grantChoices(idx, char.ruleset, g, sourcePolicy);
				if (own[key]) selection.picks[key] = own[key].item;
				else if (opts.length) selection.picks[key] = pickOne(onlyCore(opts, char.ruleset, sourceOfKey), rand);
			});
		});
		parts.push([src, selection]);
	}
	return parts.length ? replaceStartingEquipment(char, idx, parts).char || char : char;
}

/**
 * Create a complete random character.
 * opts: {ruleset, sourcePolicy, level, speciesKey, classKey, backgroundKey, method: "standard"|"roll", rand}
 */
export function randomCharacter (idx, opts = {}) {
	const rand = opts.rand || cryptoRandInt;
	const ruleset = opts.ruleset === "2014" ? "2014" : "2024";
	const sourcePolicy = opts.sourcePolicy || {mode: "all", list: []};
	const avail = availableOptions(idx, ruleset, sourcePolicy);
	const species = opts.speciesKey ? idx.races.get(lc(opts.speciesKey)) : pickOne(avail.species, rand);
	const cls = opts.classKey ? idx.classes.get(lc(opts.classKey)) : pickOne(avail.classes, rand);
	const bg = opts.backgroundKey ? idx.backgrounds.get(lc(opts.backgroundKey)) : pickOne(avail.backgrounds, rand);
	if (!species || !cls || !bg) throw new Error("No eligible species/class/background for these sources");

	const char = newCharacter({ruleset, sourcePolicy});
	char.species = {key: entKey(species.name, species.source)};
	char.background = {key: entKey(bg.name, bg.source)};
	const level = Math.max(1, Math.min(20, Number(opts.level) || 1));
	char.levels = Array.from({length: level}, () => ({class: classKey(cls), hp: null}));
	let values = STANDARD_ARRAY;
	if (opts.method === "roll") {
		values = rollAbilityScores(rand);
		char.abilities.method = "roll";
		char.abilities.rolled = values;
	}
	char.abilities.base = assignArray(values, classAbilityPriority(cls));
	let filled = fill(char, idx, {rand, sourcePolicy}).char;
	filled = randomStartingEquipment(filled, idx, {rand, sourcePolicy});
	filled.name = randomName(idx, {species: species.name, rand}) || `${species.name} ${cls.name}`;
	return filled;
}
