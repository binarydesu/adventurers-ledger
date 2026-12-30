// The same values changed on both sides: here without a connection, and on the server in the meantime. `mergeInitiative`
// would take the own ones, so the page asks the DM first. Pure functions.
import {isRunning, waitingOf} from "./initiative.js";

const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** The server takes these values of a sidekick from its card, so the list cannot overwrite them. */
const CARD_KEYS = new Set(["name", "playersName", "token", "ac", "hp", "hpMax", "tempHp", "initBonus"]);

const figures = init => new Map([...init.combatants, ...waitingOf(init)].map(c => [c.id, c]));
const position = init => (isRunning(init) ? [init.round, init.combatants[init.turn]?.id] : null);

/**
 * What `mine` would overwrite in `theirs`, when both come from `base`: {names, turn, order}, or null. `sent` has the own
 * lists that the server perhaps has already: the answer can get lost, and then a value in `theirs` is an own one.
 */
export function clashOf (base, mine, theirs, sent = []) {
	const [old, own, other] = [base, mine, theirs].map(figures);
	const tried = sent.map(figures);
	const names = [];
	for (const [id, t] of other) {
		const [b, m] = [old.get(id), own.get(id)];
		if (!b) continue; // new on the server, so it stays
		const fromCard = key => t.sidekick && CARD_KEYS.has(key);
		const sentByUs = key => tried.some(list => list.has(id) && same(list.get(id)[key], t[key]));
		const foreign = key => !fromCard(key) && !same(t[key], b[key]) && !sentByUs(key);
		const lost = key => foreign(key) && (!m || (!same(m[key], b[key]) && !same(m[key], t[key])));
		if ([...new Set([...Object.keys(t), ...Object.keys(b)])].some(lost)) names.push(t.name);
	}
	/** Both sides changed this value, and to different ones. */
	const both = read => {
		const [b, m, t] = [base, mine, theirs].map(read);
		return !same(b, m) && !same(b, t) && !same(m, t) && !sent.some(list => same(read(list), t));
	};
	// A new value moves a combatant to its place. Only the order of the others says that somebody moved one by hand.
	const fixed = new Set([...old.keys()].filter(id => own.has(id) && other.has(id) && [own, other].every(list => same(list.get(id).init, old.get(id).init))));
	const turn = both(position);
	const order = both(init => init.combatants.map(c => c.id).filter(id => fixed.has(id)));
	return names.length || turn || order ? {names, turn, order} : null;
}
