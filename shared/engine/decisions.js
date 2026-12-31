// Decisions: the one place that writes Answers into a Character document.
// A Decision is a Choice or a Pool (see GLOSSARY.md). Every call takes a document and the data index,
// and returns the next document with a fresh `evaluate` result, so no caller holds a stale result.
import {evaluate} from "./evaluate.js";
import {TakenFeats} from "./feat-once.js";
import {gainKey} from "./gains.js";
import {cryptoRandInt} from "../dice.js";
import {entKey} from "../util.js";
import {classKey} from "./data-index.js";
import {
	availableOptions, classAbilityPriority, fillScores, pickMany, pickOne, placeScores, randomChoiceValue, rollAbilityScores, rollMore,
} from "./randomize.js";
import {onlyCore} from "./core-books.js";
import {moreAbilities} from "./more-abilities.js";

/** A value of a Decision that the player did not choose. */
export const isEmpty = value => value == null || (Array.isArray(value) && value.length === 0);

/** Run evaluate for a document. `opts` can carry `sourcePolicy`. */
function run (char, idx, opts) {
	return evaluate(char, idx, opts?.sourcePolicy ? {sourcePolicy: opts.sourcePolicy} : undefined);
}

// `evaluate` lists these Decisions while a Pick or the ability scores are missing. They have no Answer in `choices`.
const PICK_TYPES = new Set(["species", "background", "class", "abilities"]);

/**
 * Store the Answer for one Decision.
 * `id` must be the id of a Decision that `evaluate` lists for this document. Other ids throw a RangeError.
 * So do the ids "species", "background", "class" and "abilities": `pick` and `fill` set those.
 * A value that is no option is stored but `evaluate` ignores it, so the Decision stays open.
 * `null` or an empty list removes the Answer.
 * Returns `{char, result}`: the next document and its evaluation. The input document does not change.
 */
export function answer (char, idx, id, value, opts) {
	const current = run(char, idx, opts);
	const choice = current.choices.find(c => c.id === id);
	const pool = choice ? null : current.pools.find(p => p.id === id);
	if (!choice && !pool) throw new RangeError(`Not a decision of this character: ${String(id)}`);
	if (choice && PICK_TYPES.has(choice.type)) throw new RangeError(`Not an Answer, use pick or fill: ${id}`);
	const next = structuredClone(char);
	if (pool) {
		next.pools = write(next.pools, id, value, false);
	} else if (choice.storage === "subclasses") {
		next.subclasses = write(next.subclasses, id.slice("subclass:".length), value, true);
	} else {
		next.choices = write(next.choices, id, value, true);
	}
	return {char: next, result: run(next, idx, opts)};
}

/**
 * Prepare one spell of a spellbook list, or stop to prepare it. `book` comes from `preparableSpells`. The builder
 * shows the same Pool. Returns `{char, result}` like `answer`, or null when the list does not allow the change: an
 * always prepared spell, a spell that is not on the list, or one more spell than the limit.
 */
export function togglePrepared (char, idx, book, key, opts) {
	const row = book.rows.find(r => r.key === key);
	if (!row || row.always != null) return null;
	if (!row.prepared && book.value.length >= book.limit) return null;
	return answer(char, idx, book.poolId, row.prepared ? book.value.filter(k => k !== key) : [...book.value, key], opts);
}

/** A copy of `store` with one key set or removed. The key comes from an evaluated Decision, never from raw input. */
function write (store, key, value, dropEmpty) {
	const out = {...(store || {})};
	if (dropEmpty && isEmpty(value)) delete out[key];
	else out[key] = value;
	return out;
}

// Where each Pick lives, which index map holds its entries, and which Answer ids belong to it.
const PICKS = {
	species: {map: "races", prefixes: [/^species:/]},
	background: {map: "backgrounds", prefixes: [/^bg:/, /^origin:/]},
	class: {map: "classes", prefixes: []},
};

/**
 * The first origin of a Decision. A feat Decision belongs to the pick that granted the feat, and an option in a Pool of
 * this feat too.
 */
export function rootOf (d) {
	let origin = d.origin;
	for (const seen = new Set(); origin?.from && !seen.has(origin); origin = origin.from) seen.add(origin);
	return origin;
}

/**
 * True when a Decision came from the old pick. `rootOf` finds the pick behind a feat or an option.
 * For a class change, only the old class counts (a multiclass character keeps the other classes), and so does its subclass.
 * A Decision with no origin (weapon mastery, expertise, spells) depends on the class, so only a Pool can match that way.
 */
function ownsDecision (d, which, oldClass, isPool) {
	const root = rootOf(d);
	if (which !== "class") return root?.type === which;
	if (root?.type == null) return isPool;
	return (root.type === "class" || root.type === "subclass") && (root.classKey == null || root.classKey === oldClass);
}

/** True when a Decision comes from this class or its subclass. */
export function ownsClassDecision (d, key) {
	const root = rootOf(d);
	return (root?.type === "class" || root?.type === "subclass") && root.classKey === key;
}

/**
 * Change the species, the background or the level 1 class. `which` is "species", "background" or "class".
 * Every Answer that came from the old pick is deleted, so it cannot match the new pick by accident.
 * The Pools of the old pick go too, and so does the subclass Answer of the old class.
 * A Pool that another source also feeds (a feat that adds a weapon mastery) stays, cut to the limit that is left.
 * A class change leaves the levels and the Answers of every other class alone.
 * The same pick again changes nothing. An unknown `which` or `key` throws a RangeError.
 * Returns `{char, result}` like `answer`.
 */
export function pick (char, idx, which, key, opts) {
	const spec = Object.hasOwn(PICKS, which) ? PICKS[which] : null;
	if (!spec) throw new RangeError(`Not a Pick: ${String(which)}`);
	if (typeof key !== "string" || !idx[spec.map].has(key)) throw new RangeError(`Unknown ${which}: ${String(key)}`);
	const old = which === "class" ? char.levels?.[0]?.class : char[which]?.key;
	if (old === key) return {char, result: run(char, idx, opts)};

	const before = run(char, idx, opts);
	const levels = char.levels || [];
	const fromOld = new Set(before.choices.filter(d => ownsDecision(d, which, old, false)).map(d => d.id));
	// An Answer that `evaluate` no longer lists still carries its level in the id: "L5:..." or "feat:L5:...".
	const ownsLevelId = id => {
		const level = /^(?:feat:)*L(\d+):/.exec(id)?.[1];
		return level != null && (levels[level - 1]?.class ?? old) === old;
	};
	const owned = id => fromOld.has(id) || spec.prefixes.some(re => re.test(id)) || (which === "class" && ownsLevelId(id));
	const next = structuredClone(char);
	next.choices = Object.fromEntries(Object.entries(next.choices || {}).filter(([id]) => !owned(id)));
	// The Pools that stay without the old class show which Pools another source feeds.
	const rest = which === "class" ? run({...char, levels: levels.filter(l => l.class !== old)}, idx, opts) : null;
	const ownedPools = before.pools.filter(p => ownsDecision(p, which, old, true));
	const stays = new Map(ownedPools.filter(p => rest?.pools.some(q => q.id === p.id)).map(p => [p.id, rest.pools.find(q => q.id === p.id).limit]));
	// A Pool that stays keeps its Answers for now: the options of one Pool can depend on another (a prepared spell on the spellbook).
	next.pools = Object.fromEntries(Object.entries(next.pools || {}).filter(([id]) => !ownedPools.some(p => p.id === id) || stays.has(id)));
	if (which === "class") {
		next.levels = levels.length ? levels.map(l => (l.class === old ? {...l, class: key} : l)) : [{class: key, hp: null}];
		next.subclasses = Object.fromEntries(Object.entries(next.subclasses || {}).filter(([classKey]) => classKey !== old));
	} else {
		next[which] = {key};
	}
	if (stays.size) {
		// A shared Pool keeps the Answers that are still valid options for the new pick, up to the limit that is left.
		const probe = run(next, idx, opts);
		for (const p of ownedPools.filter(p => stays.has(p.id))) {
			const options = new Set(probe.pools.find(q => q.id === p.id)?.options.map(o => String(o.value)));
			const keep = p.value.filter(v => options.has(String(v))).slice(0, stays.get(p.id));
			if (keep.length) next.pools[p.id] = keep;
			else delete next.pools[p.id];
		}
	}
	return {char: next, result: run(next, idx, opts)};
}

/**
 * Set the level of a character with one class, for example the start level in the builder. New levels take the
 * class of level 1 with the fixed hit points. Removed levels lose their hit point rolls. Their Answers stay
 * stored, so that a higher level brings them back: `evaluate` ignores them until then, and a class change
 * deletes them. Throws a RangeError without a class, with more than one class (see class-list.js) and for a level
 * outside 1 to 20.
 * Returns `{char, result}` like `answer`.
 */
export function setLevel (char, idx, level, opts) {
	const levels = char.levels || [];
	if (!Number.isInteger(level) || level < 1 || level > 20) throw new RangeError(`Not a level: ${String(level)}`);
	const first = levels[0]?.class;
	if (!first || levels.some(l => l.class !== first)) throw new RangeError("The level can only be set for a character with one class");
	if (level === levels.length) return {char, result: run(char, idx, opts)};
	const next = structuredClone(char);
	next.levels = Array.from({length: level}, (_, i) => next.levels[i] || {class: first, hp: null});
	return {char: next, result: run(next, idx, opts)};
}

/** The open Decisions of an evaluation result: Choices and Pools alike. */
export function open (result) {
	return [...result.choices, ...result.pools].filter(d => d.missing);
}

/** How many Answers a Decision asks for: a Pool its limit, a Choice its count. */
export const asksFor = d => d.limit ?? d.count ?? 1;

/**
 * The open Decisions after a level-up, by their age. `before` and `after` are evaluation results.
 * `fresh` are the ones that the new level brings: not open before, or asking for more than before.
 * `older` were open in the same way already. Both are lists of ids in the order of `after`.
 */
export function openByAge (before, after) {
	const asked = new Map(open(before).map(d => [d.id, asksFor(d)]));
	const fresh = [];
	const older = [];
	for (const d of open(after)) (asked.has(d.id) && asksFor(d) <= asked.get(d.id) ? older : fresh).push(d.id);
	return {fresh, older};
}

/** Whether `value` can join the picked values of a Pool without breaking one of its caps. */
export function fitsCaps (picked, value, caps) {
	return (caps || []).every(cap => !cap.values.includes(value) || picked.filter(v => cap.values.includes(v)).length < cap.limit);
}

/** The keys of all spells that a character has: from its Answers and from what its features give. */
function spellsOf (result) {
	const keys = new Set([...result.choices, ...result.pools].filter(d => d.kind === "spell").flatMap(d => d.value ?? []));
	const {classes, other} = result.sheet.spellcasting;
	for (const g of [...other, ...classes.flatMap(b => b.grants)]) keys.add(g.key);
	return keys;
}

/** The values without those in `taken`, if they are enough. Prepared spells come from the spellbook, so there they are not. */
function freshOnly (values, need, taken) {
	const fresh = values.filter(v => !taken.has(v));
	return fresh.length >= need ? fresh : values;
}

/** Up to `need` random values that keep the caps of a Pool, given what is picked already. */
function pickWithin (remaining, need, picked, caps, rand) {
	const out = [];
	for (const value of pickMany(remaining, remaining.length, rand)) {
		if (out.length >= need) break;
		if (fitsCaps([...picked, ...out], value, caps)) out.push(value);
	}
	return out;
}

/** The options of a Decision that the character qualifies for. Only feats and optional features have prerequisites. */
function qualified ({options, unmet}) {
	if (!unmet?.length) return options;
	const missing = new Set(unmet);
	return options.filter(o => !missing.has(o.value));
}

/** Whether a Choice has feats among its options. An ability score increase of the 2014 rules has them too. */
const hasFeats = ({kind, type}) => kind === "feat" || type === "asi";

/**
 * The options that `fill` can pick for a Choice. `taken` are the spells of the character,
 * `feats` its feats and `gained` the new skills and so on.
 */
function offeredOf (choice, {taken, feats, gained}) {
	const options = qualified(choice);
	if (hasFeats(choice)) return options.filter(o => feats.allows(o.value));
	if (choice.kind === "spell") {
		const allowed = new Set(freshOnly(options.map(o => o.value), asksFor(choice), taken));
		return options.filter(o => allowed.has(o.value));
	}
	if (!gainKey(choice, "")) return options;
	const fresh = options.filter(o => !choice.known?.some(k => k.value === o.value) && !gained.has(gainKey(choice, o.value)));
	return fresh.filter(o => !o.more).length >= (choice.count || 1) ? fresh : options;
}

/** The kinds that `prefersCore` counts for. */
const CORE_KINDS = new Set(["subclass", "subrace"]);

/** The most rounds of `fill`. Each round with a change answers at least a part of one Decision. */
const MAX_ROUNDS = 100;

/**
 * Fill open Decisions with random valid Answers. A Decision can unlock another one, so this repeats until none is open.
 * A feat or an option whose prerequisites the character does not meet is never picked. When nothing else is left, the
 * Decision stays open.
 * A spell, skill, tool or language that the character has is not picked again from another list.
 * A feat that the character has is not picked again, unless the feat allows it.
 * With `ids`, only those Decisions change, and each one is cleared first (a re-roll). "abilities" rolls new scores.
 * With `prefersCore`, a subclass and a subspecies come from the core books of the rules version, if these have one.
 * `opts`: `{ids, rand, sourcePolicy, prefersCore}`. Returns `{char, result}` like `answer`.
 */
export function fill (charIn, idx, {ids = null, rand = cryptoRandInt, sourcePolicy, prefersCore = false} = {}) {
	const char = structuredClone(charIn);
	char.choices = char.choices || {};
	char.pools = char.pools || {};
	char.subclasses = char.subclasses || {};
	const only = ids ? new Set(ids) : null;
	const more = moreAbilities(sourcePolicy?.variants);
	for (const id of only || []) clear(char, idx, id, rand, more);
	for (let round = 0; round < MAX_ROUNDS; ++round) {
		const res = run(char, idx, {sourcePolicy});
		let changed = false;
		const primary = classAbilityPriority(idx.classes.get(char.levels?.[0]?.class));
		const taken = spellsOf(res);
		const feats = new TakenFeats(res.features, idx.feats);
		const gained = new Set(); // The skills, tools and languages of this round.
		const options = new Set(); // The optional features of this round. The next round does not offer them again.
		const isOpen = d => d.missing && (!only || only.has(d.id));
		// The other Decisions can depend on these, so they wait for the next round.
		for (const c of res.choices.filter(d => isOpen(d) && PICK_TYPES.has(d.type))) {
			if (c.id === "abilities") {
				// The class may have been picked in this round: use its priorities, not the old ones.
				const prio = classAbilityPriority(idx.classes.get(char.levels?.[0]?.class));
				char.abilities = fillScores(char.abilities || {}, prio, more, rand);
				changed = true;
			} else if (fillPick(char, c.id, idx, sourcePolicy ?? char.sourcePolicy, rand)) changed = true;
		}
		if (changed) continue;
		// A feat can be the prerequisite of another one or rule it out, so they come one by one.
		let hasNewFeat = false;
		for (const c of res.choices) {
			if (!isOpen(c) || PICK_TYPES.has(c.type) || (hasNewFeat && c.unmet)) continue;
			const offered = offeredOf(c, {taken, feats, gained});
			const usual = prefersCore && CORE_KINDS.has(c.kind) ? onlyCore(offered, char.ruleset, o => o.source) : offered;
			const v = randomChoiceValue({...c, options: usual}, {...res, idx}, primary, rand);
			if (v === undefined) continue;
			if (c.kind === "spell") for (const key of [v].flat()) taken.add(key);
			if (hasFeats(c)) feats.add(v);
			if (gainKey(c, "")) for (const value of [v].flat()) gained.add(gainKey(c, value));
			if (c.storage === "subclasses") char.subclasses[c.id.slice("subclass:".length)] = v;
			else char.choices[c.id] = v;
			if (c.unmet && v?.mode !== "asi") hasNewFeat = true;
			changed = true;
		}
		for (const p of res.pools) {
			if (!isOpen(p)) continue;
			// One option can be the prerequisite of another one of the same Pool, so these come one by one.
			const most = p.unmet?.length ? 1 : Infinity;
			const need = Math.min(most, Math.min(p.limit, p.options.length) - p.value.length);
			const left = qualified(p).map(o => o.value).filter(v => !p.value.includes(v) && !options.has(v) && (p.kind !== "feat" || feats.allows(v)));
			const remaining = p.kind === "spell" ? freshOnly(left, need, taken) : left;
			if (need <= 0 || !remaining.length) continue;
			// A species with usual traits gets these. Random traits would make no typical member of the species.
			const usual = (p.suggested || []).filter(v => !p.value.includes(v)).slice(0, need);
			const atRandom = () => (p.caps?.length ? pickWithin(remaining, need, p.value, p.caps, rand) : pickMany(remaining, need, rand));
			const added = usual.length === need ? usual : atRandom();
			if (!added.length) continue;
			char.pools[p.id] = [...p.value, ...added];
			if (p.kind === "spell") for (const key of added) taken.add(key);
			if (p.kind === "feat") for (const key of added) feats.add(key);
			if (p.kind === "optionalfeature") for (const key of added) options.add(key);
			changed = true;
		}
		if (!changed) break;
	}
	return {char, result: run(char, idx, {sourcePolicy})};
}

/** Clear one Decision before a re-roll. The ids come from the caller, so only delete, never assign. */
function clear (char, idx, id, rand, more) {
	if (id === "abilities") {
		const rolled = rollAbilityScores(rand);
		const {more: scores, moreRolled} = char.abilities || {};
		const kept = {...(scores ? {more: scores} : {}), ...(moreRolled || more.length ? {moreRolled: {...moreRolled, ...rollMore(more, rand)}} : {})};
		char.abilities = placeScores({method: "roll", rolled, ...kept}, classAbilityPriority(idx.classes.get(char.levels?.[0]?.class)), more);
	} else if (id.startsWith("subclass:")) delete char.subclasses[id.slice("subclass:".length)];
	else if (Object.hasOwn(char.pools, id)) char.pools[id] = [];
	else delete char.choices[id];
}

/** Choose a random species, background or (level 1) class for a character that has none. */
function fillPick (char, which, idx, sourcePolicy, rand) {
	const avail = availableOptions(idx, char.ruleset === "2014" ? "2014" : "2024", sourcePolicy);
	if (which === "class") {
		const cls = pickOne(avail.classes, rand);
		if (!cls) return false;
		char.levels = [{class: classKey(cls), hp: null}];
		return true;
	}
	const ent = pickOne(which === "species" ? avail.species : avail.backgrounds, rand);
	if (!ent) return false;
	char[which] = {key: entKey(ent.name, ent.source)};
	return true;
}
