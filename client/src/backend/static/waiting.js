// Characters that belong to a party already, while its table was closed the whole time. The settings of the party come from
// the invite link (invite.js). The next connection to the table lets them join (tables.js).
//
// A document in `store.tables` with such a character has WAITING in place of what the table knows of it. A party where all
// characters wait has the `secret` of the invite and no `key` of a player yet.
import {lookOf} from "../../../../shared/character.js";
import {MAX_LEVEL} from "../../../../shared/leveling.js";
import {readAnswer} from "./answers.js";

export const WAITING = {waiting: true};
export const isWaiting = known => known?.waiting === true;

const emptyAnswer = (key, value) => readAnswer({[key]: value});
/** What the pages of a party show before the first connection. */
export const EMPTY_VIEWS = {
	"/treasury": emptyAnswer("treasury", {}), "/log": emptyAnswer("log", []), "/notes": emptyAnswer("notes", []), "/clocks": emptyAnswer("clocks", []),
	"/sidekicks": emptyAnswer("sidekicks", []), "/initiative": emptyAnswer("initiative", {}),
};

/** `granted`: the DM cannot release a level yet, and the character joins with the level that it has then. */
const memberOf = (doc, player) => ({
	characterId: doc.id, userId: "", player, name: doc.data.name, version: doc.version, summary: doc.summary, state: doc.data.state, ...lookOf(doc.data),
	level: doc.data.levels.length, granted: MAX_LEVEL, waiting: true,
});

/** `party` with the characters of `table` that wait. `find(id)` gives an own character, and `player` is the own name. */
export function withWaiting (table, party, find, player) {
	const waiting = Object.keys(table.characters).filter(id => isWaiting(table.characters[id])).map(find).filter(Boolean);
	if (!waiting.length) return party;
	const members = [...party.members, ...waiting.map(doc => memberOf(doc, player))];
	return {...party, members, myCharacters: [...party.myCharacters, ...waiting.map(doc => doc.id)]};
}
