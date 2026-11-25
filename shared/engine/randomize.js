// Randomizer: builds complete random characters or re-rolls single decisions.
// Works generically on the engine's choice/pool model, so every decision the engine knows can be randomized.

import {ABILITIES, entKey, STANDARD_ARRAY} from "../util.js";
import {cryptoRandInt} from "../dice.js";
import {evaluate, prereqMetBySheet, backgroundFits} from "./evaluate.js";
import {classKey} from "./data-index.js";
import {makeSourceFilter, fitsRuleset} from "./sources.js";
import {equipmentLines, equipmentTypeChoices, applyStartingEquipment, itemGroupChoices} from "./equipment.js";
import {newCharacter} from "../character.js";
import {randomName} from "./generators.js";

const lc = s => String(s ?? "").toLowerCase();

const PRIMARY_2014 = {
	barbarian: ["str", "con"], bard: ["cha", "dex"], cleric: ["wis", "con"], druid: ["wis", "con"], fighter: ["str", "con"],
	monk: ["dex", "wis"], paladin: ["str", "cha"], ranger: ["dex", "wis"], rogue: ["dex", "int"], sorcerer: ["cha", "con"],
	warlock: ["cha", "con"], wizard: ["int", "con"], artificer: ["int", "con"],
};

export {STANDARD_ARRAY};

function pickOne (arr, rand) {
	return arr.length ? arr[rand(arr.length) - 1] : undefined;
}

function pickMany (arr, n, rand) {
	const pool = [...arr];
	const out = [];
	while (pool.length && out.length < n) out.push(pool.splice(rand(pool.length) - 1, 1)[0]);
	return out;
}

/** Abilities in the order a class wants them. */
export function classAbilityPriority (cls) {
	const out = [];
	if (Array.isArray(cls?.primaryAbility)) for (const alt of cls.primaryAbility.slice(0, 1)) for (const [ab, v] of Object.entries(alt)) if (v === true) out.push(ab);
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
		return fitsRuleset(ent, ruleset);
	};
	return {
		species: eligible(idx.races, r => !r._versionOf && allow(r.source) && fitsKind(r, "race") && !r.traitTags?.includes("NPC Race")),
		classes: eligible(idx.classes, c => allow(c.source) && fitsKind(c, "class") && !c.isSidekick && Array.isArray(c.classFeatures) && c.hd),
		backgrounds: eligible(idx.backgrounds, b => !b._versionOf && allow(b.source) && fitsKind(b, "background")),
		ev,
	};
}

/**
 * Fill every open choice and pool of a character with random valid values.
 * Repeats until nothing is pending (choices can unlock further choices).
 */
export function fillPending (charIn, idx, {rand = cryptoRandInt, sourcePolicy, onlyIds = null} = {}) {
	const char = structuredClone(charIn);
	char.choices = char.choices || {};
	char.pools = char.pools || {};
	char.subclasses = char.subclasses || {};
	for (let round = 0; round < 12; ++round) {
		const res = evaluate(char, idx, {sourcePolicy});
		let changed = false;
		const primary = classAbilityPriority(idx.classes.get(char.levels?.[0]?.class));
		for (const c of res.choices) {
			if (!c.missing) continue;
			if (onlyIds && !onlyIds.includes(c.id)) continue;
			if (c.id === "abilities") {
				// The class may have been picked in this round: use its priorities, not the old ones.
				const prio = classAbilityPriority(idx.classes.get(char.levels?.[0]?.class));
				const ab = char.abilities || {};
				const values = ab.method === "roll" && Array.isArray(ab.rolled) && ab.rolled.length === 6 ? ab.rolled : STANDARD_ARRAY;
				char.abilities = {...ab, method: values === STANDARD_ARRAY ? "standard" : "roll", base: assignArray(values, prio)};
				changed = true;
				continue;
			}
			if (c.id === "species" || c.id === "background" || c.id === "class") {
				// Top-level picks are stored outside char.choices.
				if (fillTopLevel(char, c.id, idx, sourcePolicy ?? char.sourcePolicy, rand)) changed = true;
				continue;
			}
			const v = randomChoiceValue(c, {...res, idx}, primary, rand);
			if (v === undefined) continue;
			if (c.storage === "subclasses") {
				const ck = c.id.slice("subclass:".length);
				char.subclasses[ck] = v;
			} else char.choices[c.id] = v;
			changed = true;
		}
		for (const p of res.pools) {
			if (onlyIds && !onlyIds.includes(p.id)) continue;
			const need = Math.min(p.limit, p.options.length) - p.value.length;
			if (need <= 0 || !p.options.length) continue;
			const remaining = p.options.map(o => o.value).filter(v => !p.value.includes(v));
			if (!remaining.length) continue;
			char.pools[p.id] = [...p.value, ...pickMany(remaining, need, rand)];
			changed = true;
		}
		if (!changed) break;
	}
	return char;
}

/** Pick a random species, background or (level 1) class for a character that has none. */
function fillTopLevel (char, id, idx, sourcePolicy, rand) {
	const avail = availableOptions(idx, char.ruleset === "2014" ? "2014" : "2024", sourcePolicy);
	if (id === "class") {
		const cls = pickOne(avail.classes, rand);
		if (!cls) return false;
		char.levels = [{class: classKey(cls), hp: null}];
		return true;
	}
	const ent = pickOne(id === "species" ? avail.species : avail.backgrounds, rand);
	if (!ent) return false;
	char[id] = {key: entKey(ent.name, ent.source)};
	return true;
}

/** A random value for one choice descriptor. */
export function randomChoiceValue (c, res, primary, rand = cryptoRandInt) {
	switch (c.type) {
		case "pick": {
			let opts = c.options.map(o => o.value);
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
				const ok = c.options.filter(o => prereqMetBySheet(res.idx.feats.get(o.value)?.prerequisite, res.sheet, c.level));
				if (ok.length) c = {...c, options: ok};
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
				const ok = feats.filter(o => prereqMetBySheet(res.idx.feats.get(o.value)?.prerequisite, res.sheet, c.level));
				feats = ok;
			}
			return feats.length ? {mode: "feat", feat: pickOne(feats, rand).value} : {mode: "asi", bonuses: {[primary[0]]: 2}};
		}
		default:
			return undefined;
	}
}

/** Re-roll a single decision: clears it and fills only that one. */
export function rerollChoice (char, idx, choiceId, opts = {}) {
	const next = structuredClone(char);
	if (choiceId === "abilities") {
		const rand = opts.rand || cryptoRandInt;
		const rolled = Array.from({length: 6}, () => {
			const r = [rand(6), rand(6), rand(6), rand(6)].sort((a, b) => b - a);
			return r[0] + r[1] + r[2];
		});
		next.abilities = {method: "roll", rolled, base: assignArray(rolled, classAbilityPriority(idx.classes.get(next.levels?.[0]?.class)))};
		return next;
	}
	if (choiceId.startsWith("subclass:")) delete next.subclasses?.[choiceId.slice(9)];
	else if (next.pools?.[choiceId]) next.pools[choiceId] = [];
	else if (next.choices) delete next.choices[choiceId];
	return fillPending(next, idx, {...opts, onlyIds: [choiceId]});
}

/** Starting equipment for class (first level) and background, chosen randomly. */
export function randomStartingEquipment (char, idx, rand = cryptoRandInt) {
	let next = char;
	const cls = idx.classes.get(char.levels?.[0]?.class);
	const bg = idx.backgrounds.get(char.background?.key);
	for (const src of [cls?.startingEquipment, bg?.startingEquipment]) {
		if (!src) continue;
		const lines = equipmentLines(src);
		const selection = {lines: {}, picks: {}};
		lines.forEach(line => {
			// A character ready to play needs gear: options with items win over "gold only".
			const withItems = line.options.map((o, i) => ({o, i})).filter(({o}) => o.grants.some(g => !g.gold));
			const pool = withItems.length ? withItems.map(x => x.i) : line.options.map((_, i) => i);
			const oi = pool.length > 1 ? pool[rand(pool.length) - 1] : pool[0] ?? 0;
			selection.lines[line.id] = oi;
			line.options[oi]?.grants.forEach((g, gi) => {
				const members = g.ref ? itemGroupChoices(idx, g.ref) : null;
				const opts = g.equipmentType ? equipmentTypeChoices(idx, char.ruleset, g.equipmentType) : members || [];
				if (opts.length) selection.picks[`${line.id}:${oi}:${gi}`] = pickOne(opts, rand);
			});
		});
		next = applyStartingEquipment(next, idx, src, selection);
	}
	return next;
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
		values = Array.from({length: 6}, () => {
			const r = [rand(6), rand(6), rand(6), rand(6)].sort((a, b) => b - a);
			return r[0] + r[1] + r[2];
		});
		char.abilities.method = "roll";
		char.abilities.rolled = values;
	}
	char.abilities.base = assignArray(values, classAbilityPriority(cls));
	let filled = fillPending(char, idx, {rand, sourcePolicy});
	filled = randomStartingEquipment(filled, idx, rand);
	filled.name = randomName(idx, {species: species.name, rand}) || `${species.name} ${cls.name}`;
	return filled;
}
