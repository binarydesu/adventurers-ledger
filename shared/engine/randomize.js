// Randomizer: decides what to pick at random for a Decision. It never writes an Answer into a document.
// `fill` in decisions.js does that. `random-character.js` builds whole random characters.

import {ABILITIES, STANDARD_ARRAY} from "../util.js";
import {cryptoRandInt} from "../dice.js";
import {prereqMetBySheet, backgroundFits, isEpicBoon} from "./evaluate.js";
import {makeSourceFilter, fitsRuleset} from "./sources.js";
import {isOlderPrint, speciesFits} from "./species.js";
import {MORE_SCORE, openAbilities, scoresFit, withScores} from "./more-abilities.js";

const lc = s => String(s ?? "").toLowerCase();

const PRIMARY_2014 = {
	__proto__: null, // The name of a class comes from the data.
	barbarian: ["str", "con"], bard: ["cha", "dex"], cleric: ["wis", "con"], druid: ["wis", "con"], fighter: ["str", "con"],
	monk: ["dex", "wis"], paladin: ["str", "cha"], ranger: ["dex", "wis"], rogue: ["dex", "int"], sorcerer: ["cha", "con"],
	warlock: ["cha", "con"], wizard: ["int", "con"], artificer: ["int", "con"],
};

export {STANDARD_ARRAY};

export function pickOne (arr, rand) {
	return arr.length ? arr[rand(arr.length) - 1] : undefined;
}

export function pickMany (arr, n, rand) {
	const pool = [...arr];
	const out = [];
	while (pool.length && out.length < n) out.push(pool.splice(rand(pool.length) - 1, 1)[0]);
	return out;
}

/** Six ability scores rolled with 4d6, dropping the lowest die. */
export function rollAbilityScores (rand = cryptoRandInt) {
	return Array.from({length: 6}, () => {
		const r = [rand(6), rand(6), rand(6), rand(6)].sort((a, b) => b - a);
		return r[0] + r[1] + r[2];
	});
}

/** Abilities in the order a class wants them. */
export function classAbilityPriority (cls) {
	const out = [];
	if (Array.isArray(cls?.primaryAbility)) for (const alt of cls.primaryAbility.slice(0, 1)) for (const [ab, v] of Object.entries(alt)) if (v === true && ABILITIES.includes(ab)) out.push(ab);
	for (const ab of PRIMARY_2014[lc(cls?.name)] || []) if (!out.includes(ab)) out.push(ab);
	if (cls?.spellcastingAbility && !out.includes(cls.spellcastingAbility)) out.push(cls.spellcastingAbility);
	for (const ab of ["con", "dex", "wis", "str", "cha", "int"]) if (!out.includes(ab)) out.push(ab);
	return out;
}

export function assignArray (values, priority) {
	const sorted = [...values].sort((a, b) => b - a);
	const base = {};
	priority.forEach((ab, i) => (base[ab] = sorted[i] ?? 10));
	for (const ab of ABILITIES) if (base[ab] == null) base[ab] = 10;
	return base;
}

/** A legal 27-point buy that favors the main abilities of a class: 15, 15, 15, 8, 8, 8. */
export const pointBuyFor = priority => Object.fromEntries(ABILITIES.map(ab => [ab, priority.indexOf(ab) >= 0 && priority.indexOf(ab) < 3 ? 15 : 8]));

/**
 * The scores of the method in the order that a class wants. An additional ability of the party (`more`) takes the value
 * that the rule adds for it, or its own roll. Without a roll, it stays open.
 */
export function placeScores (abilities, priority, more = []) {
	const rolled = abilities?.method === "roll" && abilities.rolled?.length === 6;
	return withScores(abilities, {
		...assignArray(rolled ? abilities.rolled : STANDARD_ARRAY, priority),
		...Object.fromEntries(more.map(ab => [ab, rolled ? abilities.moreRolled?.[ab] ?? null : MORE_SCORE])),
	});
}

/** One roll for each of these additional abilities. */
export const rollMore = (more, rand = cryptoRandInt) => Object.fromEntries(more.map(ab => [ab, rollAbilityScores(rand)[0]]));

/** The scores without an open one. Six scores that fit their method stay, and only the additional abilities get a value. */
export function fillScores (abilities, priority, more, rand = cryptoRandInt) {
	const open = openAbilities(abilities, more);
	const keep = open.length > 0 && scoresFit(abilities, more.filter(ab => !open.includes(ab)));
	const next = {...abilities};
	if (!keep && !(next.method === "roll" && next.rolled?.length === 6)) next.method = "standard";
	const unrolled = next.method === "roll" ? more.filter(ab => next.moreRolled?.[ab] == null) : [];
	if (unrolled.length) next.moreRolled = {...next.moreRolled, ...rollMore(unrolled, rand)};
	if (!keep) return placeScores(next, priority, more);
	return withScores(next, Object.fromEntries(open.map(ab => [ab, next.method === "roll" ? next.moreRolled[ab] : MORE_SCORE])));
}

function eligible (map, pred) {
	return [...map.values()].filter(pred);
}

/** Lists of species / classes / backgrounds available under a ruleset + source policy. */
export function availableOptions (idx, ruleset, sourcePolicy) {
	const allow = makeSourceFilter(sourcePolicy);
	const ev = {idx, ruleset};
	const fitsKind = (ent, kind) => {
		if (ent.edition === "one") return ruleset === "2024";
		if (ent.edition === "classic") return ruleset === "2014";
		const srcEd = idx.sourceById.get(lc(ent.source))?.edition;
		if (kind === "background") return backgroundFits(idx, ent, ruleset);
		if (kind === "race") return speciesFits(idx, ent, ruleset);
		return fitsRuleset(ent, ruleset);
	};
	const species = eligible(idx.races, r => !r._versionOf && allow(r.source) && fitsKind(r, "race") && !r.traitTags?.includes("NPC Race"));
	const all = new Set(species);
	return {
		species,
		/** The species that a newer book in the list prints again. */
		olderSpecies: new Set(species.filter(r => isOlderPrint(idx, r, all))),
		classes: eligible(idx.classes, c => allow(c.source) && fitsKind(c, "class") && !c.isSidekick && Array.isArray(c.classFeatures) && c.hd),
		backgrounds: eligible(idx.backgrounds, b => !b._versionOf && allow(b.source) && fitsKind(b, "background")),
		ev,
	};
}

/** A random value for one choice descriptor. */
export function randomChoiceValue (c, res, primary, rand = cryptoRandInt) {
	switch (c.type) {
		case "pick": {
			const usual = c.options.filter(o => !o.more);
			let opts = (usual.length >= (c.count || 1) ? usual : c.options).map(o => o.value);
			if (c.labelKey === "choice.skills") {
				const fresh = opts.filter(o => !res.sheet.skills[o]?.prof);
				if (fresh.length >= (c.count || 1)) opts = fresh;
			}
			if (!opts.length) return undefined;
			return pickMany(opts, c.count || 1, rand);
		}
		case "alt":
			return c.options.length ? c.options[rand(c.options.length) - 1].value : undefined;
		case "entity": {
			if (!c.options.length) return undefined;
			if (c.kind === "feat" && res.idx) {
				const ok = c.options.filter(o => prereqMetBySheet(res.idx.feats.get(o.value)?.prerequisite, res.sheet, c.level, c.scoresBefore));
				if (ok.length) c = {...c, options: ok};
				// The player can take another feat instead of an epic boon. A random character takes the epic boon.
				const boons = isEpicBoon(c.origin?.feature) ? c.options.filter(o => res.idx.feats.get(o.value)?.category === "EB") : [];
				if (boons.length) c = {...c, options: boons};
			}
			const asi = c.options.find(o => /^ability score improvement\|/.test(o.value));
			if (asi && rand(10) <= 6) return asi.value;
			return pickOne(c.options, rand).value;
		}
		case "ability": {
			const spec = c.spec;
			const ordered = [...primary.filter(a => spec.from.includes(a)), ...spec.from.filter(a => !primary.includes(a))];
			if (spec.kind === "weighted") {
				const weights = [...spec.weights].sort((a, b) => b - a);
				const out = {};
				weights.forEach((w, i) => (out[ordered[i]] = w));
				return out;
			}
			const out = {};
			ordered.slice(0, spec.count).forEach(a => (out[a] = spec.amount));
			return out;
		}
		case "asi": {
			if (rand(10) <= 7) {
				const scores = res.sheet.scores;
				const target = primary.find(a => scores[a] <= 18) || primary[0];
				if (scores[target] <= 18) return {mode: "asi", bonuses: {[target]: 2}};
				const second = primary.find(a => a !== target && scores[a] < 20) || "con";
				return {mode: "asi", bonuses: {[target]: 1, [second]: 1}};
			}
			let feats = c.options.filter(o => o.value !== "asi");
			if (res.idx) {
				const ok = feats.filter(o => prereqMetBySheet(res.idx.feats.get(o.value)?.prerequisite, res.sheet, c.level, c.scoresBefore));
				feats = ok;
			}
			return feats.length ? {mode: "feat", feat: pickOne(feats, rand).value} : {mode: "asi", bonuses: {[primary[0]]: 2}};
		}
		default:
			return undefined;
	}
}
