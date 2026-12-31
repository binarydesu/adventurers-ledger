// The initiative list of a party. Client and server use the same functions. No rules engine and no React here.
//
// {round, turn, started, version, combatants: [{id, kind, name, init, ...}]}
// `init` is null until somebody enters or rolls it. `turn` is the index of the combatant whose turn it is.
// Before the start, the list keeps the order in which the DM added the combatants.
// `waiting` has the monsters that arrive in a later round: combatants with `arrives`, the round, and `told`, when the
// DM saw the message. `removed` has the monsters that the DM removed during the fight: {id, name, hidden, defeated}.
// `usedNames` has the names of the monsters that left the list since the last fight, so that nothing gets their numbers again.
// Only the DM gets these three lists, and an old list does not have them.
// A sidekick that travels with the party is a combatant of the kind "npc" with `sidekick: true` and its `npcId`. The server
// takes its name, hit points and armor class from its card for each answer, so nobody changes them in this list.
// An NPC can have `playersName`, the name for the players. They see `name` when it also has `revealed` (npc-names.js).

import {marksField, toggleMark} from "./mastery-marks.js";
import {baseName, shownTo} from "./npc/npc-names.js";

export const EMPTY_INITIATIVE = {round: 1, turn: 0, started: false, combatants: []};
export const MAX_COMBATANTS = 60;
export const MAX_REMOVED = 100;
export const MAX_USED_NAMES = 300;

const low = -Infinity;
const valueOf = c => c.init ?? low;

/** Data from before version 0.4 does not say if the fight runs. A list with combatants was always a running fight. */
export const isRunning = init => init.started ?? init.combatants.length > 0;

/**
 * The id of the combatant whose turn it is, in the list of the DM and in the one of a player. Null for a player while a
 * hidden figure has its turn.
 */
export const currentIdOf = init => (Object.hasOwn(init, "currentId") ? init.currentId : init.combatants[init.turn]?.id ?? null);

/** An initiative as the user typed it: a whole number, or null for nothing. */
export function readInit (value) {
	if (value == null || String(value).trim() === "") return null;
	const n = Math.trunc(Number(value));
	return Number.isFinite(n) ? Math.max(-20, Math.min(60, n)) : null;
}

/** Highest first, then the higher bonus. Equal combatants keep their order, and those without a value come last. */
export function sortCombatants (list) {
	return [...list].sort((a, b) => (valueOf(b) === valueOf(a) ? 0 : valueOf(b) - valueOf(a)) || (b.initBonus || 0) - (a.initBonus || 0));
}

/**
 * The turn after the server or a restore left combatants out. `list` has null in their places, and `turn` is an index of it.
 * If it was the turn of one of them, the turn goes to the next one, as in `removeCombatant`.
 */
export function turnWithout (list, turn) {
	const at = list.slice(0, Math.max(0, Math.trunc(Number(turn) || 0))).filter(Boolean).length;
	return at < list.filter(Boolean).length ? at : 0;
}

const withTurn = (init, combatants, id) => ({...init, combatants, turn: Math.max(0, combatants.findIndex(c => c.id === id))});

/** Sort the list. A running fight keeps the turn of the same combatant. */
export function sortInitiative (init) {
	return withTurn(init, sortCombatants(init.combatants), init.combatants[init.turn]?.id);
}

export function startFight (init) {
	return {...init, started: true, round: 1, turn: 0, combatants: sortCombatants(init.combatants), ...(init.removed ? {removed: []} : {})};
}

/** On the side of the group: a player, or a sidekick that travels with the party. */
export const isFriend = c => c.kind === "pc" || c.sidekick === true;

/** What stands in the list only once: the id of a character, or of the NPC of a sidekick. */
const onceId = c => c.characterId || (c.sidekick ? c.npcId : null);

/**
 * The fight is over: the monsters go, also those that wait. The players and the sidekicks stay for the next fight without a
 * value. A sidekick has its name for the players again.
 */
export function endFight (init) {
	const combatants = init.combatants.filter(isFriend).map(({revealed, masteryMarks, ...c}) => ({...c, init: null, conditions: []}));
	return {
		...init, started: false, round: 1, turn: 0, combatants,
		...(init.waiting ? {waiting: []} : {}),
		...(init.removed ? {removed: []} : {}),
		...(init.usedNames ? {usedNames: []} : {}),
	};
}

/** The list without anybody. */
export const emptyList = init => ({...init, ...EMPTY_INITIATIVE, waiting: [], removed: [], usedNames: []});

/** The next turn (1) or the turn before (-1). The round goes on at the end of the list. */
export function stepTurn (init, by) {
	const count = init.combatants.length;
	if (!count) return init;
	const turn = init.turn + by;
	if (turn >= count) return {...init, turn: 0, round: Math.min(999, init.round + 1)};
	if (turn < 0) return init.round > 1 ? {...init, turn: count - 1, round: init.round - 1} : init;
	return {...init, turn};
}

/** Put one combatant where its value belongs. All others keep their order, also one that the DM chose. */
function placeOne (list, id) {
	const own = list.find(c => c.id === id);
	const rest = list.filter(c => c !== own);
	const at = rest.findIndex(c => valueOf(c) < valueOf(own));
	rest.splice(at < 0 ? rest.length : at, 0, own);
	return rest;
}

/** Set the initiative of some combatants: {id: value}. In a running fight, they move to their new place. */
export function setInits (init, values) {
	const ids = init.combatants.map(c => c.id).filter(id => Object.hasOwn(values, id));
	let list = init.combatants.map(c => (Object.hasOwn(values, c.id) ? {...c, init: readInit(values[c.id])} : c));
	if (!isRunning(init)) return {...init, combatants: list};
	for (const id of ids) list = placeOne(list, id);
	return withTurn(init, list, init.combatants[init.turn]?.id);
}

/** Add combatants: at their place in a running fight, otherwise at the end. */
export function addCombatants (init, added) {
	let list = [...init.combatants, ...added];
	if (!isRunning(init)) return {...init, combatants: list};
	for (const c of added) list = placeOne(list, c.id);
	return withTurn(init, list, init.combatants[init.turn]?.id);
}

const namesOf = c => [c.name, c.playersName].filter(Boolean);
const MAX_NAME = 80;

/** All names that this fight has or had, for `newMonsters`: [{name, playersName}]. */
export const numbersOf = init => [...init.combatants, ...waitingOf(init), ...removedOf(init), ...(init.usedNames || []).map(name => ({name}))];

/** The name with a number. A long name gets shorter, so that the number has room. */
const withNumber = (name, n) => `${name.slice(0, MAX_NAME - 4).trimEnd()} ${n}`.slice(0, MAX_NAME);

/** The highest number that a name has in `names`. A name without a number counts as the first one. */
function highest (names, name) {
	const start = withNumber(name, "");
	return Math.max(0, ...names.map(x => {
		const n = x.startsWith(start) && /^\d{1,6}$/.test(x.slice(start.length)) ? Number(x.slice(start.length)) : 0;
		return x === name ? Math.max(1, n) : n;
	}));
}

/**
 * `count` entries with one name: "Bandit 1", "Bandit 2". The numbers go on after the highest one, for the DM or for the
 * players. With `more`, also a single one gets a number.
 */
function numbered (list, name, count, more) {
	const taken = highest(list.flatMap(namesOf), name);
	return Array.from({length: count}, (_, i) => (count > 1 || more || taken ? withNumber(name, taken + i + 1) : name.slice(0, MAX_NAME)));
}

/** The list remembers the names of figures that leave it. A player and a sidekick come back with the same name. */
function withUsedNames (init, gone) {
	const names = gone.filter(c => !isFriend(c)).flatMap(namesOf);
	return names.length ? {...init, usedNames: [...new Set([...(init.usedNames || []), ...names])].slice(-MAX_USED_NAMES)} : init;
}

/** A new combatant for a character. `fields` has the name, and for a character of the app its id and its bonus. */
export const newPlayer = (fields, newId) => ({id: newId(), kind: "pc", init: null, initBonus: 0, conditions: [], hidden: false, ...fields});

/** The name for the players, when it is another one than the name for the DM. */
const nameForPlayers = ({name, playersName}) => (playersName && playersName !== name ? {playersName} : {});

/** A new combatant for a sidekick, from its card on the page of the DM (sidekick-share.js). */
export const newSidekick = (card, newId) => ({
	id: newId(), kind: "npc", sidekick: true, npcId: card.id, name: card.name, ...nameForPlayers(card),
	token: card.token, ac: card.ac, hp: card.hp, hpMax: card.hpMax,
	init: null, initBonus: card.init || 0, conditions: [], hidden: false,
});

/** The list without the ids of the characters, for a file. Each character stays as a player with only a name. */
export const withoutCharacters = init => ({...init, combatants: init.combatants.map(({characterId, ...c}) => c)});

/**
 * A character comes to the party. A player with only a name in the list is this character when the name is the same, and
 * keeps its place. The conditions and the marks of a character are on its sheet, so those of the list go.
 */
export function linkCharacter (init, {characterId, name}) {
	const {combatants} = init;
	const found = combatants.find(c => c.kind === "pc" && !c.characterId && c.name === name);
	if (!found || combatants.some(c => c.characterId === characterId)) return init;
	const {masteryMarks, ...own} = found;
	return {...init, combatants: combatants.map(c => (c === found ? {...own, characterId, conditions: []} : c))};
}

/** The values of a combatant from the entry of a monster in the search of the server. */
export const monsterFields = m => ({
	initBonus: m.init || 0, hp: m.hp ?? null, hpMax: m.hp ?? null, ac: m.ac ?? null, monsterKey: m.k, token: m.token || null,
});

/** The same for an NPC, from its row in the list of the DM. They are a copy: a later change of the NPC does not change them. */
export const npcFields = n => ({
	initBonus: n.init || 0, hp: n.hp ?? null, hpMax: n.hp ?? null, ac: n.ac ?? null, npcId: n.id, token: n.token || null,
	...nameForPlayers(n),
});

/**
 * New combatants for `count` monsters with one name. `list` comes from `numbersOf`. With `group`, all of them share one
 * value. `roll` gets the bonus and gives a value, or null for "roll at the table". A value in `fields.init` counts for all
 * of them. `more` says that others with this name follow at once, so that the first one has a number too.
 */
export function newMonsters (list, name, count, fields, {group, roll, newId, more = false}) {
	const id = group && count > 1 ? newId() : null;
	const value = () => fields.init ?? roll(fields.initBonus);
	const shared = id ? value() : null;
	// The names for the players have numbers of their own.
	const others = fields.playersName ? numbered(list, fields.playersName, count, more) : null;
	return numbered(list, name, count, more).map((label, i) => ({
		id: newId(), kind: "npc", conditions: [], hidden: false, ...fields,
		name: label,
		...(others ? {playersName: others[i]} : {}),
		init: id ? shared : value(),
		...(id ? {group: id} : {}),
	}));
}

/** The monsters that the DM removed during the fight, with the name that the players saw. The report of the fight names them. */
export const removedOf = init => init.removed || [];

const isDefeated = c => c.hp != null && c.hp <= 0;

/** The note about a monster that leaves the fight. */
const removedEntry = c => ({id: c.id, name: shownTo(c).name, hidden: Boolean(c.hidden), defeated: isDefeated(c)});

/** Without the combatant. If it was its turn, the turn goes to the next one. */
export function removeCombatant (init, id) {
	const at = init.combatants.findIndex(c => c.id === id);
	if (at < 0) return init;
	const combatants = init.combatants.filter(c => c.id !== id);
	const turn = at < init.turn ? init.turn - 1 : init.turn;
	const c = init.combatants[at];
	const isNoted = isRunning(init) && !isFriend(c);
	const removed = isNoted ? {removed: [...removedOf(init), removedEntry(c)].slice(-MAX_REMOVED)} : {};
	return withUsedNames({...init, combatants, turn: turn < combatants.length ? turn : 0, ...removed}, [c]);
}

/**
 * Who was in the fight, for a note: {rounds, characters: [{name, hidden}], monsters: [{name, hidden, state}]}. `state` is
 * "defeated", "removed" or "alive". A monster that did not arrive yet was not in the fight. The names are those that the
 * players see, because the DM can show them the note.
 */
export function fightReport (init) {
	const entry = c => ({name: shownTo(c).name, hidden: Boolean(c.hidden)});
	const of = friends => init.combatants.filter(c => isFriend(c) === friends);
	return {
		rounds: init.round,
		characters: of(true).map(entry),
		monsters: [
			...of(false).map(c => ({...entry(c), state: isDefeated(c) ? "defeated" : "alive"})),
			...removedOf(init).map(c => ({...entry(c), state: c.defeated ? "defeated" : "removed"})),
		],
	};
}

/** Move a combatant one place up (-1) or down (1), for equal values or a held turn. */
export function moveCombatant (init, id, by) {
	const at = init.combatants.findIndex(c => c.id === id);
	const to = at + by;
	if (at < 0 || to < 0 || to >= init.combatants.length) return init;
	const list = [...init.combatants];
	list.splice(to, 0, ...list.splice(at, 1));
	return withTurn(init, list, init.combatants[init.turn]?.id);
}

/** Set a condition of a combatant, or take it away. `key` is the one of the sheet: "name|source". */
export function toggleCondition (init, id, key) {
	const next = list => (list.includes(key) ? list.filter(x => x !== key) : [...list, key]);
	return {...init, combatants: init.combatants.map(c => (c.id === id ? {...c, conditions: next(c.conditions || [])} : c))};
}

/** Set or remove the mark of a combatant for a mastery of an attacker (mastery-marks.js). */
export function toggleMasteryMark (init, id, mark, newId) {
	const withMark = ({masteryMarks = [], ...c}) => ({...c, ...marksField(toggleMark(masteryMarks, mark, newId))});
	return {...init, combatants: init.combatants.map(c => (c.id === id ? withMark(c) : c))};
}

/** The monsters that wait for a later round. */
export const waitingOf = init => init.waiting || [];

export const addWaiting = (init, added) => (added.length ? {...init, waiting: [...waitingOf(init), ...added]} : init);

/** Change waiting monsters. A new round needs `told: false`, so that the DM gets the message for it. */
export const patchWaiting = (init, ids, fields) => ({...init, waiting: waitingOf(init).map(c => (ids.includes(c.id) ? {...c, ...fields} : c))});

const withoutWaiting = (init, ids) => ({...init, waiting: waitingOf(init).filter(c => !ids.includes(c.id))});

export const removeWaiting = (init, ids) => withUsedNames(withoutWaiting(init, ids), waitingOf(init).filter(c => ids.includes(c.id)));

/** Waiting monsters join the list, each at the place of its value. */
export function joinWaiting (init, ids) {
	const added = waitingOf(init).filter(c => ids.includes(c.id)).map(({arrives, told, ...c}) => c);
	return addCombatants(withoutWaiting(init, ids), added);
}

/** The monsters whose round is there and that the DM did not see a message for yet. */
export const arrivingNow = init => (isRunning(init) ? waitingOf(init).filter(c => c.arrives <= init.round && !c.told) : []);

/** The waiting monsters, one entry for each kind and round, the next round first: [{arrives, name, playersName, ids, monsterKey, npcId}]. */
export function waves (init, list = waitingOf(init)) {
	const out = new Map();
	for (const c of list) {
		const key = `${c.arrives}|${c.npcId || c.monsterKey || c.group || c.id}`;
		if (!out.has(key)) {
			out.set(key, {
				arrives: c.arrives, name: c.name, ids: [], monsterKey: c.monsterKey || null, npcId: c.npcId || null,
				...(c.playersName ? {playersName: c.playersName} : {}),
			});
		}
		const wave = out.get(key);
		wave.ids.push(c.id);
		if (wave.ids.length === 2) {
			wave.name = baseName(wave.name);
			if (wave.playersName) wave.playersName = baseName(wave.playersName);
		}
	}
	return [...out.values()].sort((a, b) => a.arrives - b.arrives);
}

const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * Two lists of figures that both come from one list. `keep(id)` says if a figure is still there, `one(id)` gives it with
 * the own changes on top of those of the other side.
 */
function bothSides (base, mine, theirs) {
	const [old, own, other] = [base, mine, theirs].map(list => new Map(list.map(c => [c.id, c])));
	return {
		old, own, other,
		// An entry that only one side has is new when the base does not have it. Otherwise the other side removed it.
		keep: id => (own.has(id) && other.has(id)) || !old.has(id),
		one: id => {
			const [b, m, t] = [old.get(id), own.get(id), other.get(id)];
			if (!m || !t) return m || t;
			const out = {...t};
			for (const key of new Set([...Object.keys(m), ...Object.keys(t)])) if (!same(m[key], b?.[key])) out[key] = m[key];
			return out;
		},
	};
}

/**
 * Two writers changed the same list: `mine` and `theirs` both come from `base`. The own changes win for each value.
 * All other values are those of the other writer, for example a roll that a player sent in the meantime.
 */
export function mergeInitiative (base, mine, theirs) {
	return ownNumbers(merge(base, mine, theirs), base, theirs);
}

/**
 * Both sides can add a monster with the same name and number at the same time. Then the own one gets the next number. The
 * players know the one of the server already.
 */
function ownNumbers (init, base, theirs) {
	const known = new Set([base, theirs].flatMap(x => [...x.combatants, ...waitingOf(x)]).map(c => c.id));
	const taken = new Set(numbersOf(theirs).flatMap(namesOf));
	const all = numbersOf(init).flatMap(namesOf);
	const next = name => {
		if (!name || !taken.has(name)) return name;
		const free = withNumber(baseName(name), highest(all, baseName(name)) + 1);
		all.push(free);
		return free;
	};
	const fix = c => {
		if (known.has(c.id) || isFriend(c)) return c;
		const [name, playersName] = [next(c.name), next(c.playersName)];
		return name === c.name && playersName === c.playersName ? c : {...c, name, ...(playersName ? {playersName} : {})};
	};
	return {...init, combatants: init.combatants.map(fix), ...(init.waiting ? {waiting: init.waiting.map(fix)} : {})};
}

/** The used names of both sides. An old name goes when one side does not have it any more. */
function mergeNames (old, mine, theirs) {
	const isInBoth = name => mine.includes(name) && theirs.includes(name);
	return [...new Set([...theirs, ...mine])].filter(name => !old.includes(name) || isInBoth(name)).slice(-MAX_USED_NAMES);
}

function merge (base, mine, theirs) {
	// Both sides can add the same character at the same time: the DM adds the party while a player sends a value.
	const added = new Map(theirs.combatants.filter(onceId).map(c => [onceId(c), c.id]));
	const twice = mine.combatants.filter(c => onceId(c) && added.has(onceId(c)) && added.get(onceId(c)) !== c.id);
	if (twice.length) {
		const valueOf = new Map(twice.map(c => [added.get(onceId(c)), c.init]));
		const turnId = mine.combatants[mine.turn]?.id;
		const onTurn = twice.find(c => c.id === turnId);
		const list = mine.combatants.filter(c => !twice.includes(c));
		theirs = {...theirs, combatants: theirs.combatants.map(c => (c.init == null && valueOf.get(c.id) != null ? {...c, init: valueOf.get(c.id)} : c))};
		const merged = merge(base, withTurn(mine, list, turnId), theirs);
		return onTurn ? withTurn(merged, merged.combatants, added.get(onceId(onTurn))) : merged;
	}
	const {old, own, other, keep, one} = bothSides(base.combatants, mine.combatants, theirs.combatants);
	const order = init => init.combatants.map(c => c.id);
	const common = list => list.filter(id => old.has(id) && own.has(id));
	const moved = !same(common(order(base)), common(order(mine)));
	const [first, second] = moved ? [mine, theirs] : [theirs, mine];
	const ids = [...new Set([...order(first), ...order(second)])].filter(keep);
	const value = key => (same(mine[key], base[key]) ? theirs[key] : mine[key]);
	const turnOf = init => init.combatants[init.turn]?.id ?? null;
	const running = isRunning(mine) !== isRunning(base) ? isRunning(mine) : isRunning(theirs);
	// One side can add a waiting monster to the fight while the other side changes its round. Then it is in the fight.
	const later = bothSides(waitingOf(base), waitingOf(mine), waitingOf(theirs));
	const notInFight = ({own: left, other: right, keep: isKept, one: merged}) => (
		[...new Set([...right.keys(), ...left.keys()])].filter(id => isKept(id) && !ids.includes(id)).map(merged)
	);
	const waiting = notInFight(later);
	const gone = bothSides(removedOf(base), removedOf(mine), removedOf(theirs));
	const removed = running ? notInFight(gone).slice(-MAX_REMOVED) : [];
	const usedNames = mergeNames(...[base, mine, theirs].map(x => x.usedNames || []));
	const out = {
		...theirs, round: value("round"), started: running, combatants: ids.map(one),
		...(waiting.length || theirs.waiting ? {waiting} : {}),
		...(removed.length || theirs.removed ? {removed} : {}),
		...(usedNames.length || theirs.usedNames ? {usedNames} : {}),
	};
	const turnId = same(turnOf(mine), turnOf(base)) && same(mine.round, base.round) ? turnOf(theirs) : turnOf(mine);
	out.turn = Math.max(0, out.combatants.findIndex(c => c.id === turnId));
	if (!running) return {...out, turn: 0};
	// What came in new goes to the place of its value.
	const late = ids.filter(id => {
		if (!own.has(id) || !other.has(id)) return true;
		const changed = side => !same(side.get(id).init, old.get(id)?.init);
		return moved ? changed(other) && !changed(own) : changed(own);
	});
	for (const id of late) out.combatants = placeOne(out.combatants, id);
	return withTurn(out, out.combatants, turnId);
}

/**
 * Take one step back. `before` and `after` are the list before and after the step, `now` is the list of now. Only what
 * the step changed goes back. What somebody changed after it stays, for example a value that a player sent.
 */
export function undoStep ({before, after}, now) {
	const mapOf = init => new Map(init.combatants.map(c => [c.id, c]));
	const [old, was, current] = [mapOf(after), mapOf(before), mapOf(now)];
	const newer = (id, key) => old.has(id) && current.has(id) && !same(current.get(id)[key], old.get(id)[key]);
	const back = pick => {
		const [then, today] = [after, now].map(init => new Map(pick(init).map(c => [c.id, c])));
		return pick(before).map(c => {
			const [a, n] = [then.get(c.id), today.get(c.id)];
			return a && n ? {...c, ...Object.fromEntries(Object.entries(n).filter(([key, value]) => !same(value, a[key])))} : c;
		});
	};
	const merged = merge(after, {...before, combatants: back(init => init.combatants), waiting: back(waitingOf)}, now);
	// The waiting monsters stand as before the step. New ones come after them.
	const places = waitingOf(before).map(c => c.id);
	const placeOf = c => (places.includes(c.id) ? places.indexOf(c.id) : places.length);
	const out = {...merged};
	if (merged.waiting) out.waiting = [...merged.waiting].sort((a, b) => placeOf(a) - placeOf(b));
	const idOf = init => init.combatants[init.turn]?.id;
	const goneOn = isRunning(now) && (idOf(now) !== idOf(after) || now.round !== after.round);
	const turnId = goneOn ? idOf(now) : idOf(out);
	const order = init => init.combatants.map(c => c.id);
	let list = out.combatants;
	// `merge` puts a changed value behind the equal ones. When nobody changed the order after the step, the old one is right.
	const both = init => order(init).filter(id => old.has(id) && current.has(id));
	if (!same(order(before), order(after)) || same(both(now), both(after))) {
		// The order from before the step. What is new since then stands at its value, or at the end before the fight.
		const kept = mapOf(out);
		const late = list.filter(c => !was.has(c.id) || newer(c.id, "init"));
		list = [...order(before).filter(id => kept.has(id)).map(id => kept.get(id)), ...late.filter(c => !was.has(c.id))];
		if (isRunning(out)) for (const c of late) list = placeOne(list, c.id);
	}
	// The players perhaps saw the monsters that go away again. So their numbers stay used, also those of before the step.
	const there = [...list, ...waitingOf(out)];
	const names = new Set(there.flatMap(namesOf));
	const used = [...new Set([...(before.usedNames || []), ...(now.usedNames || [])])].filter(x => !names.has(x));
	const gone = [...now.combatants, ...waitingOf(now)].filter(c => !there.some(x => x.id === c.id));
	const next = {...out, round: goneOn ? now.round : out.round};
	if (used.length || out.usedNames) next.usedNames = used;
	return withTurn(withUsedNames(next, gone), list, turnId);
}
