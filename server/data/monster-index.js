// The monster index: one short entry for each monster, for the search on the server, the initiative tracker and the list
// of the monster browser (monster-stat.js).

import {markedVersion} from "../../shared/engine/rules-version.js";
import {fixedHitPoints, initiativeBonus, numberInText, speedNumbers} from "../../shared/monster-stat.js";
import {ABILITIES, crToNumber, entKey} from "../../shared/util.js";

function acNumber (ac) {
	if (!Array.isArray(ac) || !ac.length) return null;
	const [first] = ac;
	if (typeof first === "number") return first;
	return typeof first?.ac === "number" ? first.ac : numberInText(first?.special);
}

/** The name as the picture files have it. */
function toAscii (name) {
	return String(name).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/Æ/g, "AE").replace(/æ/g, "ae").replace(/"/g, "");
}

function monsterToken (m) {
	if (m.tokenHref?.type === "internal" && typeof m.tokenHref.path === "string") return m.tokenHref.path;
	if (m.token?.name && m.token?.source) return `bestiary/tokens/${m.token.source}/${toAscii(m.token.name)}.webp`;
	if (m.hasToken) return `bestiary/tokens/${m.source}/${toAscii(m.name)}.webp`;
	return null;
}

/** Only the kinds of movement that the monster has, e.g. {walk: 30, fly: 60}. */
function compactSpeed (speed) {
	const feet = speedNumbers(speed);
	const kinds = ["walk", "fly", "swim", "climb", "burrow"].filter(kind => feet[kind]);
	return Object.fromEntries(kinds.map(kind => [kind, feet[kind]]));
}

export function buildMonsterIndex (monsters) {
	return monsters
		.filter(m => m?.name && m?.source)
		.map(m => ({
			k: entKey(m.name, m.source),
			name: m.name,
			source: m.source,
			cr: (typeof m.cr === "object" ? m.cr?.cr : m.cr) ?? null,
			crNum: crToNumber(m.cr),
			xp: m.cr?.xp, // only when the data gives the monster its own experience points
			xpFactor: m.cr?.xpFactor,
			size: Array.isArray(m.size) ? m.size.join("/") : m.size || null,
			type: typeof m.type === "object" ? m.type?.type : m.type || null,
			ac: acNumber(m.ac),
			hp: fixedHitPoints(m.hp),
			hpFormula: m.hp?.formula ?? null,
			dex: m.dex ?? 10,
			init: initiativeBonus(m),
			speed: compactSpeed(m.speed),
			abil: ABILITIES.map(a => (Number.isInteger(m[a]) ? m[a] : 10)),
			passive: m.passive ?? null,
			edition: markedVersion(m),
			reprintedAs: m.reprintedAs,
			token: monsterToken(m),
			places: m.environment,
			treasure: m.treasure,
			named: Boolean(m.isNpc || m.isNamedCreature),
			legendary: Array.isArray(m.legendary) && m.legendary.length > 0,
		}));
}
