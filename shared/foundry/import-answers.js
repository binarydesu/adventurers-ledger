// The Decisions of an imported character. Answers reach the document only through decisions.js (`answer`).

import {SKILL_KEYS, LANGUAGE_KEYS} from "./format.js";
import {at, int, nameKey, own} from "./actor-file.js";
import {answer} from "../engine/decisions.js";
import {evaluate} from "../engine/evaluate.js";

/** An Answer can open the next Decision, and that one the next. */
const MAX_ROUNDS = 8;
const MAX_ANSWERS = 80;

/** The character with one more Answer, or null when the Decision does not take it. */
function tryAnswer (char, idx, id, value) {
	try {
		return answer(char, idx, id, value).char;
	} catch {
		return null;
	}
}

/**
 * Apply the Answers that the flag of this app has. Each round takes the ones whose Decision is open.
 * Returns {char, skipped}: `skipped` says how many Answers found no Decision.
 */
export function applyAnswers (char, idx, answers) {
	let pending = answers;
	for (let round = 0; round < MAX_ROUNDS && pending.length; ++round) {
		const {choices, pools} = evaluate(char, idx);
		const open = new Set([...choices, ...pools].map(d => d.id));
		const left = [];
		for (const [id, value] of pending) {
			const next = open.has(id) ? tryAnswer(char, idx, id, value) : null;
			if (next) char = next;
			else left.push([id, value]);
		}
		const isStuck = left.length === pending.length;
		pending = left;
		if (isStuck) break;
	}
	return {char, skipped: pending.length};
}

/**
 * The names that an actor lists, as name keys: {names, expertise, mastery, prepared}. `names` has everything that the
 * character has, `prepared` only the prepared spells. `spells` are the items of the spells that the data knows.
 */
export function readFacts (system, items, spells) {
	const names = new Set(items.map(it => nameKey(it.name)));
	const expertise = new Set();
	for (const [skill, key] of Object.entries(SKILL_KEYS)) {
		const value = Number(at(system, "skills", key, "value"));
		if (value >= 1) names.add(nameKey(skill));
		if (value >= 2) expertise.add(nameKey(skill));
	}
	const languages = at(system, "traits", "languages", "value");
	for (const key of Array.isArray(languages) ? languages.slice(0, 100) : []) {
		const found = Object.entries(LANGUAGE_KEYS).find(([, known]) => known === key);
		if (found) names.add(nameKey(found[0]));
	}
	const masteries = at(system, "traits", "weaponProf", "mastery", "value");
	const mastery = (Array.isArray(masteries) ? masteries.slice(0, 50) : []).filter(m => typeof m === "string");
	const isPrepared = value => value === true || int(value, 0, 2, 0) >= 1;
	const prepared = spells.filter(it => isPrepared(own(it.system, "prepared")));
	return {names, expertise, mastery: new Set(mastery.map(nameKey)), prepared: new Set(prepared.map(it => nameKey(it.name)))};
}

/** The names that can answer a Decision. */
function namesFor (decision, facts) {
	if (decision.kind === "expertise") return facts.expertise;
	if (decision.kind === "mastery" && facts.mastery.size) return facts.mastery;
	return decision.id.endsWith(":prepared") ? facts.prepared : facts.names;
}

/** The values that a Decision has. */
function valuesOf ({value}) {
	if (Array.isArray(value)) return value;
	return value != null ? [value] : [];
}

/** The options of a Decision that the actor lists. The ones that the character does not have yet come first. */
function matchingOptions (decision, {features, sheet}, facts) {
	const names = namesFor(decision, facts);
	const have = new Set(valuesOf(decision).map(String));
	// A feat that a pick already grants cannot fill another Decision.
	const granted = new Set(features.filter(f => f.feat).map(f => nameKey(f.name)));
	const isListed = o => names.has(nameKey(o.label)) || names.has(nameKey(String(o.value).split(":").pop()));
	const isFree = o => !have.has(String(o.value)) && !decision.given?.includes(o.value)
		&& !(o.entity?.kind === "feat" && granted.has(nameKey(o.label)));
	const isHeld = o => Boolean(decision.known?.some(k => k.value === o.value))
		|| (Object.hasOwn(sheet.skills, o.value) && sheet.skills[o.value].prof > 0);
	const options = decision.options.filter(o => isFree(o) && isListed(o));
	return [...options.filter(o => !isHeld(o)), ...options.filter(isHeld)].map(o => o.value);
}

/** The Answer that the names give for a Decision, or undefined. */
function answerFor (decision, result, facts) {
	const {type, options, missing} = decision;
	if (!missing || !Array.isArray(options) || !options.length) return undefined;
	const isPool = Object.hasOwn(decision, "limit");
	if (!isPool && type !== "pick" && type !== "entity") return undefined;
	const matches = matchingOptions(decision, result, facts);
	if (type === "entity") return matches[0];
	const have = new Set(valuesOf(decision).map(String)).size;
	const room = Math.max(0, (isPool ? decision.limit : decision.count ?? 1) - have);
	const taken = matches.slice(0, room);
	return taken.length ? [...(Array.isArray(decision.value) ? decision.value : []), ...taken] : undefined;
}

/** Answer the open Decisions with the names that the actor lists (skills, feats, spells, masteries). One Answer changes what is open. */
export function fillFromFacts (char, idx, facts) {
	const answerNext = () => {
		const result = evaluate(char, idx);
		for (const decision of [...result.choices, ...result.pools]) {
			const value = answerFor(decision, result, facts);
			const next = value === undefined ? null : tryAnswer(char, idx, decision.id, value);
			if (next) return next;
		}
		return null;
	};
	for (let i = 0; i < MAX_ANSWERS; ++i) {
		const next = answerNext();
		if (!next) break;
		char = next;
	}
	return char;
}
