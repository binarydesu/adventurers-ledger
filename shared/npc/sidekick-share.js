// A sidekick in a party: whom the DM shares it with, and its hit points. The players change the hit points, so both belong
// to the party and not to the NPC. Else a change of a player would give the form of the DM an old version. A party stores
//   sidekicks: [{npcId, sharedWith, hp, version}]
// `sharedWith` is null for nobody, "all" for each player, or the id of one user. `hp` is null while nothing is missing, so a
// full sidekick stays full when a level raises the maximum. Pure functions, for the server, the table and the pages.
import {copyStat} from "../monster-stat.js";
import {NPC_LIMITS, npcStat} from "./npc.js";
import {maskName, shownTo, tellsName} from "./npc-names.js";

export const EVERYBODY = "all";

/** The hit points of now. A lower maximum also caps them, as for a character. Null when the NPC has no number. */
export const sidekickHp = (hp, max) => (max == null ? null : Math.min(hp ?? max, max));

/** The hit points after a change {kind: "damage" | "heal" | "set", n}, or null for one that is not valid. */
export function changeHp (hp, max, {kind, n} = {}) {
	if (!Number.isInteger(n) || n < 0 || n > 9999) return null;
	const next = {damage: hp - n, heal: hp + n, set: n}[["damage", "heal", "set"].includes(kind) ? kind : ""];
	return next === undefined ? null : Math.max(0, Math.min(max, next));
}

/**
 * The stat block of an NPC for a player. With a name for the players, no text has the real name or the name of the monster
 * that the NPC is a copy of. The second name can be a language or a type too, so there it stays.
 */
export function playerStat (npc) {
	const {name, playersName, from} = npc;
	const hide = names => text => {
		if (!playersName) return text;
		// Every second part is the name of a tag such as {@hit 5}, and this is no text.
		const parts = text.normalize("NFC").split(/(\{@[a-z]+)/);
		return parts.map((part, i) => (i % 2 ? part : maskName(part, names, playersName))).join("");
	};
	const real = [name.normalize("NFC")];
	return copyStat(npcStat(npc), {word: hide(real), inText: hide([...real, ...(from ? [from.name.normalize("NFC")] : [])]), entryChars: NPC_LIMITS.chars});
}

/** What the DM and the players both get of a sidekick. `stat` is the stat block that this person may see. */
const card = ({id, version}, entry, stat, {name, token}) => ({
	id, version: version + entry.version, name, token,
	ac: stat.ac, hp: sidekickHp(entry.hp, stat.hp), hpMax: stat.hp, init: stat.initiative, sidekick: stat.sidekick,
});

/** The card of the DM: {id, version, name, playersName, token, ac, hp, hpMax, init, sidekick: {name, level}, sharedWith}. */
export function dmCard (doc, entry) {
	const {data} = doc;
	const shown = card(doc, entry, npcStat(data), {name: data.name, token: data.token || null});
	return {...shown, playersName: data.playersName || null, sharedWith: entry.sharedWith};
}

/** The values of a sidekick in the initiative. The list takes them from here each time, so there is one place for them. */
export function sidekickFields (doc, entry) {
	const {name, playersName, token, ac, hp, hpMax, init} = dmCard(doc, entry);
	return {name, token, ac, hp, hpMax, initBonus: init, ...(playersName && playersName !== name ? {playersName} : {})};
}

/** The name and the picture of a sidekick for a player: {name, token}. */
export function shownSidekick ({data: {name, playersName, from, token}}) {
	const shown = shownTo({name, playersName, token: token || null});
	// The address of the picture can also tell the name of the monster.
	return playersName && from && shown.token && tellsName(shown.token, from.name, playersName) ? {...shown, token: null} : shown;
}

/** The card of a player with access. It has the stat block, and nothing says what the DM hides. */
export function playerCard (doc, entry) {
	const stat = playerStat(doc.data);
	return {...card(doc, entry, stat, shownSidekick(doc)), stat};
}

/** The entries of a party without the shares for one player, for a copy of the party that has no players. */
export const withoutPlayers = sidekicks => sidekicks.map(x => (x.sharedWith === EVERYBODY ? x : {...x, sharedWith: null}));
