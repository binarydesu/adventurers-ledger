// Name and backstory generators.
// Name tables and the "reasons" / trinket tables come from the user's own 5etools data (names.json, life.json);
// the remaining tables in this file are original to this project.

import {cryptoRandInt} from "../dice.js";
import {stripTags} from "../util.js";

const lc = s => String(s ?? "").toLowerCase();

function rollTable (table, rand) {
	if (!table?.length) return null;
	const max = Math.max(...table.map(r => r.max ?? r.min));
	const roll = rand(max);
	const row = table.find(r => roll >= r.min && roll <= (r.max ?? r.min)) || table[table.length - 1];
	return stripTags(String(row.result));
}

function pick (arr, rand) {
	return arr.length ? arr[rand(arr.length) - 1] : null;
}

/** Name tables matching a species name (e.g. "Elf (High)" -> "Elf", "Half-Elf" -> Elf or Human). */
export function nameTablesFor (idx, speciesName, rand = cryptoRandInt) {
	const tables = idx.bundle?.names || [];
	if (!tables.length) return null;
	const base = lc(String(speciesName || "").replace(/\s*\(.*\)$/, ""));
	const direct = tables.find(t => lc(t.name) === base);
	if (direct) return direct;
	if (base === "half-elf") {
		const parents = ["elf", "human"].map(name => tables.find(t => lc(t.name) === name)).filter(Boolean);
		return parents.length ? pick(parents, rand) : null;
	}
	return tables.find(t => base.includes(lc(t.name))) || null;
}

/**
 * Random name. opts: {species, gender: "female"|"male"|null, rand}
 * Returns e.g. "Vex Brightwood" (given + family/clan name when the table set has one).
 */
export function randomName (idx, {species, gender = null, rand = cryptoRandInt} = {}) {
	const set = nameTablesFor(idx, species, rand) || pick(idx.bundle?.names || [], rand);
	if (!set) return null;
	const g = gender || pick(["female", "male"], rand);
	const tableOf = fits => set.tables.find(t => fits(lc(t.option)));
	const isOf = option => option.split(/\W+/).includes(g); // "female" has "male" in it
	const given = tableOf(option => isOf(option) && !option.includes("child")) || tableOf(option => /female|male|adult/.test(option)) || set.tables[0];
	const family = tableOf(option => /family|clan|surname|house/.test(option) && !/duergar/.test(option));
	const first = rollTable(given.table, rand);
	const last = family ? rollTable(family.table, rand) : null;
	return [first, last].filter(Boolean).join(" ") || null;
}

// --- Backstory ------------------------------------------------------------------------------------
// Original tables (not taken from any book).

const ORIGINS = [
	"a fishing village on a storm-battered coast", "a walled trading city", "a farmstead at the edge of a great forest",
	"a mining town high in the mountains", "a caravan that never stayed anywhere for long", "a temple district crowded with pilgrims",
	"a frontier fort", "the lower wards of a sprawling capital", "a river barge community", "a remote monastery",
	"a noble estate fallen on hard times", "a crossroads inn", "a nomadic camp on the open plains", "a city built into a canyon wall",
];

const FAMILY = [
	"raised by both parents in a loud, crowded household", "raised by a single parent who worked from dawn to dusk",
	"raised by grandparents after the parents left to seek their fortune", "raised by an older sibling", "taken in by a guild as an apprentice",
	"raised in an orphanage run by a strict but fair matron", "raised by a mentor who never spoke of their own past",
	"raised by distant relatives who treated them as a servant", "raised by a close-knit extended family",
];

const EVENTS = [
	"survived a fire that destroyed their childhood home", "won a local contest that earned them a modest reputation",
	"was falsely accused of a theft and had to clear their name", "befriended a traveler who taught them about the wider world",
	"lost a close friend to an illness no healer could cure", "found a strange object in the ruins outside town",
	"spent a season working for a merchant who turned out to be a smuggler", "saved a stranger from drowning and was rewarded generously",
	"broke a promise and still regrets it", "witnessed something in the night sky that no one else believes",
	"served briefly in a militia during a border skirmish", "fell in love with someone who left without a word",
	"accumulated a debt that someone dangerous wants repaid", "was chosen to carry a message across dangerous country",
];

const MOTIVATIONS = [
	"wants to prove they are more than where they came from", "is searching for a missing family member",
	"seeks knowledge that was kept from them", "wants to repay a debt of honor", "hopes to earn enough to buy back the family land",
	"is running from a past mistake", "wants to see every corner of the world", "has sworn to protect those who cannot protect themselves",
	"wants their name to be remembered", "follows a dream they cannot explain",
];

/** A word in the head of a table -> the field for its rows. */
const CHARACTERISTICS = [["personality", "personality"], ["ideal", "ideals"], ["bond", "bonds"], ["flaw", "flaws"]];

/** The "Suggested Characteristics" tables of a 2014 background: {personality, ideals, bonds, flaws}. */
function bgCharacteristics (bg) {
	const out = {};
	const walk = node => {
		if (Array.isArray(node)) return node.forEach(walk);
		if (!node || typeof node !== "object") return;
		if (node.type === "table" && Array.isArray(node.colLabels) && Array.isArray(node.rows)) {
			const label = lc(stripTags(node.colLabels[node.colLabels.length - 1]));
			const [, key] = CHARACTERISTICS.find(([word]) => label.includes(word)) || [];
			if (key) out[key] = node.rows.map(r => stripTags(String(Array.isArray(r) ? r[r.length - 1] : "")).trim()).filter(Boolean);
		}
		if (node.entries) walk(node.entries);
		if (node.items) walk(node.items);
	};
	walk(bg?.entries);
	return out;
}

/**
 * Generate a backstory draft. Returns {text, details} where details can fill the character's detail fields.
 * opts: {className, backgroundName, speciesName, name, bg (entity), rand}
 */
export function generateBackstory (idx, {className, backgroundName, speciesName, name, bg, rand = cryptoRandInt} = {}) {
	const life = idx.bundle?.life;
	const who = name || "They";
	const reasonCls = life?.lifeClass?.find(c => lc(c.name) === lc(className));
	const reasonBg = life?.lifeBackground?.find(b => lc(b.name) === lc(backgroundName));
	const trinket = life?.lifeTrinket?.length ? stripTags(pick(life.lifeTrinket, rand)) : null;
	const origin = pick(ORIGINS, rand);
	const family = pick(FAMILY, rand);
	const events = [pick(EVENTS, rand), pick(EVENTS, rand)].filter((v, i, a) => a.indexOf(v) === i);
	const motivation = pick(MOTIVATIONS, rand);

	const lines = [];
	const article = w => (/^[aeiou]/i.test(w) ? "an" : "a");
	lines.push(`${who}${speciesName ? `, ${article(speciesName)} ${lc(speciesName)},` : ""} grew up in ${origin}, ${family}.`);
	if (reasonBg?.reasons?.length) lines.push(`Why a ${lc(backgroundName)}: ${stripTags(pick(reasonBg.reasons, rand))}`);
	if (reasonCls?.reasons?.length) lines.push(`Why a ${lc(className)}: ${stripTags(pick(reasonCls.reasons, rand))}`);
	lines.push(`Along the way, ${lc(who) === "they" ? "they" : who} ${events.join(", and later ")}.`);
	lines.push(`Today, ${lc(who) === "they" ? "they" : who} ${motivation}.`);
	if (trinket) lines.push(`A keepsake from those days: ${trinket}.`);

	const ch = bgCharacteristics(bg);
	const details = {backstory: lines.join("\n\n")};
	for (const k of ["personality", "ideals", "bonds", "flaws"]) if (ch[k]?.length) details[k] = pick(ch[k], rand);
	return {text: details.backstory, details};
}
