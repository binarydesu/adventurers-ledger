// The play state of a character document: hit points, slots, counters, conditions and what else changes at the table.

import {CHECK_LIMIT} from "./engine/concentration.js";
import {counterOwner} from "./engine/counters.js";
import {COVER} from "./engine/sheet/cover.js";
import {cleanSpellEffects} from "./engine/spell-effects.js";
import {MAX_TIMERS, readTimerKey, timerKeys} from "./engine/timers.js";
import {MAX_XP} from "./leveling.js";
import {marksField} from "./mastery-marks.js";
import {ID_RE, LIMITS, ValidationError, int, isInherited, isObj, key, moreValues, requiredStr} from "./validation.js";

/** The value of a Mode: the name of an option as `slug` writes it. */
const MODE_RE = /^[a-z0-9-]{1,60}$/;
const MAX_COUNTERS = 200;
const MAX_COUNTER_KEY = 200;
/** How many counters a state can cost. */
const MAX_COSTS = 5;

export function newState () {
	return {
		hp: {current: null, temp: 0},
		deathSaves: {success: 0, fail: 0},
		hitDiceUsed: {},
		slotsUsed: [0, 0, 0, 0, 0, 0, 0, 0, 0],
		pactUsed: 0,
		resourcesUsed: {},
		conditions: [],
		exhaustion: 0,
		concentration: null,
		concentrationChecks: [],
		inspiration: false,
		activeEffects: [],
		companionHp: {},
		wildShape: null,
	};
}

/** Whether the character still has what a counter of the play state belongs to. Counters of the rules always count. */
function hasOwner (char) {
	const ids = list => new Set((Array.isArray(list) ? list : []).map(e => e?.id));
	const [companions, effects] = [ids(char.companions), ids(char.effects)];
	const owners = {item: ids(char.inventory), custom: ids(char.customResources)};
	return {
		resource: key => {
			const owner = counterOwner(key);
			return !owner || owners[owner.type].has(owner.id);
		},
		companion: id => companions.has(id),
		effect: id => effects.has(id),
	};
}

/**
 * The play state without the counters of removed items and own resources, and without the hit points of removed
 * companions. Without this, they count against the limits for ever.
 */
export function pruneState (state, char) {
	if (!isObj(state)) return state;
	const has = hasOwner(char);
	const keep = (map, test) => (isObj(map) ? Object.fromEntries(Object.entries(map).filter(([k]) => test(k))) : map);
	const active = Array.isArray(state.activeEffects) ? {activeEffects: state.activeEffects.filter(has.effect)} : {};
	return {...state, ...active, resourcesUsed: keep(state.resourcesUsed, has.resource), companionHp: keep(state.companionHp, has.companion)};
}

/** Hit points that can be missing. Without a value they are full. */
const hitPoints = (hp, min, path) => ({
	current: hp.current == null ? null : int(hp.current, min, 9999, `${path}.current`),
	temp: int(hp.temp, 0, 9999, `${path}.temp`),
});

// Checks for the fields that are objects or lists. Each one gets the value of the field and gives the clean one.

function checkHitDice (used) {
	const dice = Object.entries(used).filter(([die]) => /^d(4|6|8|10|12|20)$/.test(die));
	return Object.fromEntries(dice.map(([die, n]) => [die, int(n, 0, 40, `state.hitDiceUsed.${die}`)]));
}

/** For a character that uses the variant "spell points". See shared/engine/spell-points.js. */
function checkSpellPoints ({used, high}) {
	const levels = (Array.isArray(high) ? high.slice(0, 20) : []).map((n, i) => int(n, 6, 9, `state.spellPoints.high[${i}]`));
	return {used: int(used, 0, 9999, "state.spellPoints.used"), high: [...new Set(levels)]};
}

function checkCounters (used) {
	const entries = Object.entries(used);
	if (entries.length > MAX_COUNTERS) throw new ValidationError("too many resources", "state.resourcesUsed");
	const known = entries.filter(([id]) => id.length <= MAX_COUNTER_KEY && !isInherited(id));
	return Object.fromEntries(known.map(([id, n]) => [id, int(n, 0, 999, `state.resourcesUsed.${id}`)]));
}

/** What the player picked for features such as an armor model (shared/engine/modes.js), or null. */
function checkModes (picked) {
	const isMode = ([id, value]) => id && id.length <= MAX_COUNTER_KEY && !isInherited(id) && typeof value === "string" && MODE_RE.test(value);
	const modes = Object.entries(picked).filter(isMode);
	if (modes.length > LIMITS.modes) throw new ValidationError("too many modes", "state.modes");
	return modes.length ? Object.fromEntries(modes) : null;
}

/** What the player paid for the states that are on (shared/engine/state-cost.js), or null. */
function checkPaid (paid, modes) {
	const counts = map => Object.fromEntries(Object.entries(isObj(map) ? map : {}).slice(0, MAX_COSTS)
		.filter(([id]) => id.length <= MAX_COUNTER_KEY && !isInherited(id)).map(([id, n]) => [id, int(n, 1, 99, `state.paid.${id}`)]));
	const known = Object.entries(paid).filter(([id]) => modes && Object.hasOwn(modes, id));
	return known.length ? Object.fromEntries(known.map(([id, map]) => [id, counts(map)])) : null;
}

function checkConditions (conditions) {
	if (conditions.length > LIMITS.conditions) throw new ValidationError("too many conditions", "state.conditions");
	return [...new Set(conditions.map((name, i) => key(name, `state.conditions[${i}]`)))];
}

function checkActiveEffects (ids) {
	if (ids.length > LIMITS.effects) throw new ValidationError("too many effects", "state.activeEffects");
	return [...new Set(ids.filter(id => typeof id === "string" && ID_RE.test(id)))];
}

function checkCompanionHp (companionHp) {
	const entries = Object.entries(companionHp);
	if (entries.length > LIMITS.companions) throw new ValidationError("too many companions", "state.companionHp");
	const known = entries.filter(([id, hp]) => ID_RE.test(id) && !isInherited(id) && isObj(hp));
	return Object.fromEntries(known.map(([id, hp]) => [id, hitPoints(hp, 0, `state.companionHp.${id}`)]));
}

const MAX_TIMER_KEY = 200;
const isTimerKey = key => typeof key === "string" && key.length <= MAX_TIMER_KEY && !isInherited(key) && Boolean(readTimerKey(key));

/** How many turns the things on the character still last (shared/engine/timers.js), or null. `out` is the checked state. */
function checkTimers (timers, out) {
	const on = new Set(timerKeys(out));
	const isTimer = timer => isObj(timer) && ["start", "end"].includes(timer.at);
	const known = Object.entries(timers).filter(([key, timer]) => isTimerKey(key) && on.has(key) && isTimer(timer));
	const checked = known.slice(0, MAX_TIMERS)
		.map(([key, {at, left}]) => [key, {at, left: int(left, 1, 99, `state.timers.${key}`)}]);
	return checked.length ? Object.fromEntries(checked) : null;
}

/** What it takes to bring back something that ended: a text, true, or the spell with its own effects. */
function checkEndedValue (timerKey, value) {
	const {kind, id} = readTimerKey(timerKey);
	if (kind === "state") return typeof value === "string" && MODE_RE.test(value) ? value : null;
	if (kind === "spell") return Object.values(cleanSpellEffects({[id]: value}, null) || {})[0] || null;
	if (kind !== "concentration") return true;
	const spell = isObj(value) && typeof value.spell === "string" ? key(value.spell, "state.ended") : null;
	return spell && {spell, own: cleanSpellEffects(value.own, spell) || {}};
}

/** What ended by itself since the start of the own turn, or null. */
function checkEnded (list, out) {
	const on = new Set(timerKeys(out));
	const found = list.slice(0, MAX_TIMERS).filter(one => isObj(one) && isTimerKey(one.key) && !on.has(one.key))
		.map(({key: id, value}) => ({key: id, value: checkEndedValue(id, value)})).filter(({value}) => value);
	return found.length ? found : null;
}

/** The fields of timers.js. Only a character with something that counts turns has them. */
function checkTurns ({timers, turns, ended}, out) {
	const fields = {
		timers: isObj(timers) ? checkTimers(timers, out) : null,
		ended: Array.isArray(ended) ? checkEnded(ended, out) : null,
	};
	const isCounting = isObj(turns) && (fields.timers || fields.ended);
	const at = name => int(turns[name], 0, 999, `state.turns.${name}`);
	const all = {...fields, turns: isCounting ? {started: at("started"), ended: at("ended")} : null};
	return Object.fromEntries(Object.entries(all).filter(([, value]) => value));
}

/** Open concentration saves (shared/engine/concentration.js). Only those of the current spell stay. */
function checkConcentrationSaves (list, spell) {
	if (list == null) return [];
	const path = "state.concentrationChecks";
	if (!Array.isArray(list) || list.length > CHECK_LIMIT) throw new ValidationError("too many open saves", path);
	const snapshot = (v, at) => {
		if (!isObj(v) || !isObj(v.hp)) throw new ValidationError("invalid hit points", at);
		return {hp: hitPoints(v.hp, -999, at), wildShape: checkWildShape(v.wildShape)};
	};
	const saves = list.map((c, i) => {
		const at = `${path}[${i}]`;
		if (!isObj(c) || typeof c.id !== "string" || !ID_RE.test(c.id)) throw new ValidationError("invalid save", at);
		return {
			id: c.id,
			spell: key(c.spell, `${at}.spell`),
			damage: int(c.damage, 1, 9999, `${at}.damage`),
			before: snapshot(c.before, `${at}.before`),
			after: snapshot(c.after, `${at}.after`),
		};
	});
	return saves.filter(c => spell && c.spell === spell);
}

/** The active Wild Shape form: a monster key, its name and a hit point pool. null when no form is active. */
function checkWildShape (w) {
	if (w == null) return null;
	if (!isObj(w)) throw new ValidationError("invalid form", "state.wildShape");
	const hpMax = int(w.hpMax, 0, 9999, "state.wildShape.hpMax");
	return {
		form: key(requiredStr(w.form, LIMITS.key, "state.wildShape.form"), "state.wildShape.form"),
		name: requiredStr(w.name ?? "", LIMITS.name, "state.wildShape.name"),
		hp: Math.min(hpMax, int(w.hp, 0, 9999, "state.wildShape.hp")),
		hpMax,
		pool: w.pool === true,
	};
}

/** Whether a play state has more counters than validateState takes. */
function hasTooMany (state) {
	const isOver = (map, limit) => isObj(map) && Object.keys(map).length > limit;
	return isOver(state.resourcesUsed, MAX_COUNTERS) || isOver(state.companionHp, LIMITS.companions)
		|| (Array.isArray(state.activeEffects) && state.activeEffects.length > LIMITS.effects);
}

/**
 * A checked play state. `owner` is the stored character of a request that has only the play state. Its old
 * counters go when there are too many. Below the limits they stay, because the request can be earlier than the save
 * that adds an item or a companion.
 */
export function validateState (s, owner = null) {
	let st = isObj(s) ? s : {};
	if (owner && hasTooMany(st)) st = pruneState(st, owner);
	const out = newState();
	if (isObj(st.hp)) out.hp = hitPoints(st.hp, -999, "state.hp");
	if (isObj(st.deathSaves)) {
		out.deathSaves.success = int(st.deathSaves.success, 0, 3, "state.deathSaves.success");
		out.deathSaves.fail = int(st.deathSaves.fail, 0, 3, "state.deathSaves.fail");
	}
	if (isObj(st.hitDiceUsed)) out.hitDiceUsed = checkHitDice(st.hitDiceUsed);
	if (Array.isArray(st.slotsUsed)) out.slotsUsed = out.slotsUsed.map((_, i) => int(st.slotsUsed[i], 0, 20, `state.slotsUsed[${i}]`));
	if (COVER.has(st.cover)) out.cover = st.cover;
	out.pactUsed = int(st.pactUsed, 0, 10, "state.pactUsed");
	// Some fields are only there for a character that uses them: spellPoints, modes, paid, xp, scoreChange, cover,
	// masteryMarks, spellEffects, timers, turns and ended.
	if (isObj(st.spellPoints)) out.spellPoints = checkSpellPoints(st.spellPoints);
	if (isObj(st.resourcesUsed)) out.resourcesUsed = checkCounters(st.resourcesUsed);
	const modes = isObj(st.modes) ? checkModes(st.modes) : null;
	if (modes) out.modes = modes;
	const paid = isObj(st.paid) ? checkPaid(st.paid, modes) : null;
	if (paid) out.paid = paid;
	if (Array.isArray(st.conditions)) out.conditions = checkConditions(st.conditions);
	Object.assign(out, marksField(st.masteryMarks));
	out.exhaustion = int(st.exhaustion, 0, 10, "state.exhaustion");
	out.concentration = key(st.concentration, "state.concentration");
	out.inspiration = st.inspiration === true;
	if (st.xp != null) out.xp = int(st.xp, 0, MAX_XP, "state.xp");
	// What the DM gave or took from an additional ability during play.
	const scoreChange = moreValues(st.scoreChange, -29, 29, "state.scoreChange");
	if (scoreChange) out.scoreChange = scoreChange;
	if (Array.isArray(st.activeEffects)) out.activeEffects = checkActiveEffects(st.activeEffects);
	if (isObj(st.companionHp)) out.companionHp = checkCompanionHp(st.companionHp);
	// The spells that are on the character, such as Bless (shared/engine/spell-effects.js).
	const spellEffects = cleanSpellEffects(st.spellEffects, out.concentration);
	if (spellEffects) out.spellEffects = spellEffects;
	out.wildShape = checkWildShape(st.wildShape);
	out.concentrationChecks = checkConcentrationSaves(st.concentrationChecks, out.concentration);
	Object.assign(out, checkTurns(st, out));
	return out;
}
