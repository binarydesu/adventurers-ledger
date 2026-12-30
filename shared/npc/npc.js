// The NPCs of a DM: figures with a full stat block that belong to the DM and to no party. Pure functions. The fields have
// the names of the 5etools format, so `npcMonster` gives an entry like one of the bestiary, and the same function that
// builds the stat block of a monster builds the one of an NPC. The server checks every request and every backup with
// `parseNpc`. An NPC also has fields of the app: `ruleset`, `playersName`, `token`, the path of a picture of the data, the
// private `note`, `from`, the monster that it is a copy of, `pb`, `prof` and `own` for the values that the app computes
// (npc-values.js), and `sidekick` (sidekick-data.js).
import {ABILITIES, CONDITIONS, DAMAGE_TYPES, IMAGE_PATH_RE, SKILLS, SIZE_NAMES} from "../util.js";
import {ValidationError} from "../character.js";
import {ATTACK_KINDS, ATTACK_SCORES, MAX_DAMAGE, RANGE_RE, readAttack, tidyDice, writeAttack} from "./npc-attack.js";
import {MAX_HIT_DICE, canCompute, readValues, withComputed} from "./npc-values.js";
import {isLine, isText, lineWithoutMarks, textWithoutMarks} from "../text-rules.js";
import {MAX_SIDEKICK_LEVEL, SIDEKICK_LIMITS, sidekickFeatures, spellcastingOf} from "./sidekick-data.js";
import {FORMULA_LENGTH, MOVES, STAT_LIMITS, armorClass, buildMonsterStat, cleanEntries, damageText, isObj, text} from "../monster-stat.js";

export const NPC_LIMITS = Object.freeze({
	npcs: 200, name: 80, note: 3000, entryName: 120, line: 400,
	// All texts of one NPC. The copy of a monster can end one text above the limit of a stat block.
	chars: STAT_LIMITS.entryChars + STAT_LIMITS.string,
	bodyBytes: 256 * 1024,
});

/** The lists of an NPC, and their names in a stat block. */
export const NPC_LISTS = Object.freeze({trait: "traits", action: "actions", bonus: "bonus", reaction: "reactions", legendary: "legendary"});
/** The lists where an entry can be an attack with fields: {name, attack} instead of {name, entries}. */
export const ATTACK_LISTS = ["action", "bonus", "reaction"];
export const DEFENSES = ["vulnerable", "resist", "immune", "conditionImmune"];

const CR_RE = /^(\d{1,3}|1\/[248])$/;
const SKILL_RE = /^[a-z][a-z' -]{0,29}$/;
const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;

const fail = message => {
	throw new ValidationError(message);
};

function line (v, max, what, {required = false} = {}) {
	if (v == null) v = "";
	const out = typeof v === "string" ? lineWithoutMarks(v).trim() : null;
	if (out === null || !isLine(out)) fail(`${what} is not a text that the app can store`);
	if (out.length > max) fail(`${what} has at most ${max} characters`);
	if (required && !out) fail(`${what} is missing`);
	return out;
}

function whole (v, min, max, what) {
	if (!Number.isInteger(v) || v < min || v > max) fail(`${what} must be a whole number from ${min} to ${max}`);
	return v;
}
const wholeOrNull = (v, min, max, what) => (v == null ? null : whole(v, min, max, what));

/** Throws when the hit dice cannot have this number of dice. Null is no hit dice at all. */
export const checkHitDice = count => wholeOrNull(count, 1, MAX_HIT_DICE, "The number of hit dice");

function list (v, max, what) {
	if (v == null) return [];
	if (!Array.isArray(v) || v.length > max) fail(`${what} has at most ${max} entries`);
	return v;
}

/** {key: text} from an object, for the saves and the skills. */
function values (v, max, isKey, what) {
	if (v == null) return {};
	if (!isObj(v) || Object.keys(v).length > max) fail(`${what} has at most ${max} entries`);
	return Object.fromEntries(Object.entries(v).map(([k, value]) => {
		if (!isKey(k) || k in {}) fail(`${what} has an entry that the app does not know`);
		return [k, line(value, 20, what, {required: true})];
	}));
}

function parseArmor (a) {
	const what = "The armor class";
	if (typeof a === "number") return whole(a, 0, 99, what);
	if (!isObj(a)) fail(`${what} is not valid`);
	if (a.ac == null) return {special: line(a.special, FORMULA_LENGTH, what, {required: true})};
	const from = list(a.from, 10, what).map(x => line(x, 60, what, {required: true}));
	const condition = line(a.condition, 60, what);
	return {ac: whole(a.ac, 0, 99, what), ...(from.length ? {from} : {}), ...(condition ? {condition} : {})};
}

function parseType (v) {
	if (!isObj(v)) return line(v, 100, "The type");
	const tags = list(v.tags, 10, "The type").map(x => line(x, 30, "A tag of the type", {required: true}));
	const type = line(v.type, 100, "The type");
	return tags.length ? {type, tags} : type;
}

/** The number of characters of a text of a stat block. Throws when one part of it is too large. */
function measure (node, what, depth = 0) {
	if (typeof node === "string") {
		if (node.length > STAT_LIMITS.string) fail(`A paragraph in ${what} has at most ${STAT_LIMITS.string} characters`);
		return node.length;
	}
	if (node === null || typeof node !== "object" || depth > STAT_LIMITS.depth) return 0;
	const parts = Object.values(node);
	if (Array.isArray(node) && parts.length > STAT_LIMITS.items) fail(`A text in ${what} has at most ${STAT_LIMITS.items} paragraphs, items or rows`);
	return parts.reduce((sum, x) => sum + measure(x, what, depth + 1), 0);
}

/** The fields of an attack (npc-attack.js). */
function parseAttack (a, name) {
	const what = `"${name}"`;
	if (!isObj(a) || !ATTACK_KINDS.includes(a.kind)) fail(`The attack ${what} is not valid`);
	if (a.range != null && (typeof a.range !== "string" || !RANGE_RE.test(a.range))) fail("The range is a number, or two numbers such as 20/60");
	const extra = Array.isArray(a.extra) ? a.extra : [];
	measure(extra, what);
	const attack = {
		kind: a.kind,
		toHit: whole(a.toHit, -20, 99, "The attack bonus"),
		reach: wholeOrNull(a.reach, 0, 999, "The reach"),
		range: a.range ?? null,
		target: line(a.target, 200, "The target"),
		damage: list(a.damage, MAX_DAMAGE, "The damage").map(d => {
			const dice = typeof d?.dice === "string" ? tidyDice(d.dice) : null;
			if (dice === null) fail("The damage is dice such as 1d8 + 3, or a number");
			if (d.type && !DAMAGE_TYPES.includes(d.type)) fail("The damage type is not valid");
			return {dice, type: d.type || ""};
		}),
		extra: cleanEntries(extra, {chars: NPC_LIMITS.chars}),
		...(ATTACK_SCORES.includes(a.ability) ? {ability: a.ability} : {}),
	};
	for (const ruleset of ["2014", "2024"]) measure(writeAttack(attack, ruleset), what);
	return attack;
}

function parseEntry (x, what, canAttack) {
	if (!isObj(x)) fail(`An entry of ${what} is not valid`);
	const name = text(line(x.name, NPC_LIMITS.line, `The name of an entry of ${what}`, {required: true}), NPC_LIMITS.entryName);
	if (x.attack !== undefined && canAttack) return {name, attack: parseAttack(x.attack, name)};
	const entries = Array.isArray(x.entries) ? x.entries : [];
	measure(entries, `"${name}"`);
	return {name, entries: cleanEntries(entries, {chars: NPC_LIMITS.chars})};
}

const without = o => Object.fromEntries(Object.entries(o).filter(([, v]) => (typeof v === "object" ? Object.keys(v ?? {}).length : v)));

/** What the class of a sidekick has at a level: the numbers of cantrips and spells, and the slots. */
const parseCast = cast => ({
	cantrips: whole(cast.cantrips ?? 0, 0, 40, "The number of cantrips"),
	spells: whole(cast.spells ?? 0, 0, 40, "The number of spells"),
	slots: list(cast.slots, SIDEKICK_LIMITS.slots, "The spell slots").map(n => whole(n, 0, 99, "The spell slots")),
});

/** The role that gives a sidekick its spells. */
function parseRole ({name, ability, title, classes}) {
	const what = "The spell list of the role";
	return {
		name: line(name, 80, "The role"),
		ability,
		title: line(title, NPC_LIMITS.entryName, "The role", {required: true}),
		classes: list(classes, SIDEKICK_LIMITS.classes, what).map(c => line(c, 80, what, {required: true})),
	};
}

/** One level of a sidekick: only what it has changed. */
function parseLevel (x) {
	const what = "A level of the sidekick";
	if (!isObj(x)) fail(`${what} is not valid`);
	const words = (v, known) => {
		const all = list(v, known.length, what);
		return all.every(k => known.includes(k)) ? [...new Set(all)] : fail(`${what} is not valid`);
	};
	const scores = isObj(x.scores) ? x.scores : {};
	const {cast, role} = x;
	const isRole = r => isObj(r) && ABILITIES.includes(r.ability);
	if ((cast != null && !isObj(cast)) || (role != null && !isRole(role))) fail(`${what} is not valid`);
	const scoreOf = ability => (Object.hasOwn(scores, ability) ? whole(scores[ability], 0, 20, "An ability score") : 0);
	return {
		hp: wholeOrNull(x.hp, 1, 99, "The roll of the hit die"),
		...without({
			scores: without(Object.fromEntries(ABILITIES.map(a => [a, scoreOf(a)]))),
			saves: words(x.saves, ABILITIES),
			skills: words(x.skills, Object.keys(SKILLS)),
			expertise: words(x.expertise, Object.keys(SKILLS)),
			attack: whole(x.attack ?? 0, 0, 9, "The attack bonus"),
			ac: whole(x.ac ?? 0, 0, 9, "The armor class"),
			features: list(x.features, SIDEKICK_LIMITS.features, "A level of the sidekick").map(f => parseEntry(f, "the features", false)),
			cast: cast ? parseCast(cast) : {},
			role: role ? parseRole(role) : {},
		}),
	};
}

function parsePartyId (party) {
	const isParty = isObj(party) && typeof party.id === "string" && ID_RE.test(party.id);
	if (!isParty) fail("A party of the sidekick is not valid");
	return party.id;
}

function parseSpell (spell) {
	if (!isObj(spell)) fail("A spell of the sidekick is not valid");
	return {
		name: line(spell.name, 120, "A spell", {required: true}),
		source: line(spell.source, 40, "A spell", {required: true}),
		level: whole(spell.level, 0, 9, "The level of a spell"),
	};
}

function parseSidekick (x) {
	if (x == null) return null;
	const what = "The sidekick class";
	const hasLevels = levels => Array.isArray(levels) && levels.length > 0 && levels.length <= MAX_SIDEKICK_LEVEL;
	if (!isObj(x) || !isObj(x.class) || !hasLevels(x.levels)) fail(`${what} is not valid`);
	const parties = list(x.parties, SIDEKICK_LIMITS.parties, "The list of parties").map(parsePartyId);
	return {
		class: {key: line(x.class.key, 200, what, {required: true}), name: line(x.class.name, 120, what, {required: true})},
		levels: x.levels.map(parseLevel),
		spells: list(x.spells, SIDEKICK_LIMITS.spells, "The list of spells").map(parseSpell),
		parties: [...new Set(parties)].map(id => ({id})),
	};
}

/** The entries of a trait or an action for a stat block. An attack with fields gets its sentence here. */
export const entriesOf = (x, ruleset) => (x.attack ? writeAttack(x.attack, ruleset) : x.entries);

/** A list of an NPC for its stat block. The features of a sidekick class come after its traits. */
const listOf = (npc, key) => (key === "trait" ? [...npc.trait, ...sidekickFeatures(npc.sidekick)] : npc[key]);

/** The number of characters in all lists of an NPC. */
function charsOf (npc) {
	const entries = Object.keys(NPC_LISTS).flatMap(key => listOf(npc, key));
	return entries.reduce((sum, x) => sum + measure(entriesOf(x, npc.ruleset), x.name), 0) + measure(spellcastingOf(npc), "the spells");
}

/** The proficiencies of an NPC and its overwritten values. Only what belongs to a value of this NPC stays. */
function parseProf (prof, npc) {
	const has = (kind, name) => isObj(prof) && isObj(prof[kind]) && Object.hasOwn(prof[kind], name) ? prof[kind][name] : 0;
	return {
		save: Object.fromEntries(ABILITIES.filter(a => has("save", a)).map(a => [a, 1])),
		skill: Object.fromEntries(Object.keys(npc.skill).filter(k => canCompute(`skill.${k}`)).map(k => [k, has("skill", k) === 2 ? 2 : 1])),
		initiative: isObj(prof) && [1, 2].includes(prof.initiative) ? prof.initiative : 0,
	};
}

/** The hit points: a number, and hit dice or a text. */
function parseHp ({average}, formula, special) {
	return {
		average: average === undefined ? undefined : wholeOrNull(average, 0, 99999, "The hit points"),
		...(formula ? {formula} : {}),
		...(special ? {special} : {}),
	};
}

/** The monster that an NPC is a copy of. */
function parseOrigin (from) {
	if (!isObj(from)) return null;
	const what = "The monster of the copy";
	return {key: line(from.key, 200, what, {required: true}), name: line(from.name, 120, what, {required: true})};
}

function parseSpeed (speed) {
	const moves = MOVES.map(k => [k, whole(speed[k] ?? 0, 0, 999, "A speed")]);
	return {...Object.fromEntries(moves), ...(speed.canHover === true ? {canHover: true} : {})};
}

/** A defense: a damage type or a condition, or an own text. */
function parseDefense (x) {
	const what = "A defense";
	return isObj(x) ? {special: line(x.special, 200, what, {required: true})} : line(x, 60, what, {required: true});
}

/** What the stat block has no room for. Each check stands for a limit of the stat block or of an NPC. */
function checkRoom (npc) {
	if (charsOf(npc) > NPC_LIMITS.chars) fail(`The texts of an NPC have at most ${NPC_LIMITS.chars.toLocaleString("en")} characters together`);
	if (npc.sidekick && listOf(npc, "trait").length + spellcastingOf(npc).length > STAT_LIMITS.sections) {
		fail(`An NPC has at most ${STAT_LIMITS.sections} traits, together with the features of its sidekick class`);
	}
}

/**
 * A whole NPC from a request or a backup. Throws a ValidationError. Unknown fields go away. It computes each value that is
 * not in `own`. An NPC without `own` is from before the app computed values, and it keeps all of its values.
 */
export function parseNpc (input) {
	if (!isObj(input)) fail("An NPC must be an object");
	const note = typeof input.note === "string" ? textWithoutMarks(input.note) : input.note ?? "";
	if (typeof note !== "string" || note.length > NPC_LIMITS.note || !isText(note)) fail(`The note has at most ${NPC_LIMITS.note} characters`);
	const hp = isObj(input.hp) ? input.hp : {};
	const formula = line(hp.formula, 40, "The hit dice");
	const special = line(hp.special, FORMULA_LENGTH, "The text of the hit points");
	const size = list(input.size, 6, "The size");
	if (!size.every(s => typeof s === "string" && Object.hasOwn(SIZE_NAMES, s))) fail("The size is not valid");
	if (input.cr != null && (typeof input.cr !== "string" || !CR_RE.test(input.cr))) fail("The challenge rating is not valid");
	const from = parseOrigin(input.from);
	const playersName = line(input.playersName, NPC_LIMITS.name, "The name for the players");
	const token = input.token || null;
	if (token && (typeof token !== "string" || !IMAGE_PATH_RE.test(token))) fail("The picture is not one of the data");
	const fields = {
		name: line(input.name, NPC_LIMITS.name, "The name", {required: true}),
		...(playersName ? {playersName} : {}),
		...(token ? {token} : {}),
		ruleset: input.ruleset === "2014" ? "2014" : "2024",
		note, from, sidekick: parseSidekick(input.sidekick),
		size: [...size],
		type: parseType(input.type),
		cr: input.cr ?? null,
		ac: list(input.ac, 5, "The armor class").map(parseArmor),
		hp: parseHp(hp, formula, special),
		speed: parseSpeed(isObj(input.speed) ? input.speed : {}),
		...Object.fromEntries(ABILITIES.map(a => [a, whole(input[a] ?? 10, 0, 99, "An ability score")])),
		save: values(input.save, 6, k => ABILITIES.includes(k), "Saving throws"),
		skill: values(input.skill, 20, k => SKILL_RE.test(k), "Skills"),
		senses: list(input.senses, 10, "The senses").map(x => line(x, 200, "A sense", {required: true})),
		pb: wholeOrNull(input.pb, 0, 30, "The proficiency bonus") ?? undefined,
		initiative: wholeOrNull(input.initiative, -20, 99, "The initiative") ?? undefined,
		passive: input.passive === undefined ? undefined : wholeOrNull(input.passive, 0, 99, "Passive Perception"),
		languages: list(input.languages, 15, "The languages").map(x => line(x, 200, "A language", {required: true})),
		...Object.fromEntries(DEFENSES.map(key => [key, list(input[key], 30, "A list of defenses").map(parseDefense)])),
		...Object.fromEntries(Object.entries(NPC_LISTS).map(([key, title]) => {
			const entries = list(input[key], STAT_LIMITS.sections, `The list of ${title}`);
			return [key, entries.map(x => parseEntry(x, title, ATTACK_LISTS.includes(key)))];
		})),
	};
	// The stat block cuts a longer line, and the form of the DM starts from the stat block.
	if (armorClass(fields.ac).text.length > STAT_LIMITS.ac) fail(`The armor class has at most ${STAT_LIMITS.ac} characters`);
	for (const key of DEFENSES) {
		if (damageText(fields[key]).length > STAT_LIMITS.defense) fail(`A list of defenses has at most ${STAT_LIMITS.defense} characters`);
	}
	const npc = withComputed(Array.isArray(input.own) ? {...fields, prof: parseProf(input.prof, fields), own: input.own} : readValues(fields));
	checkRoom(npc);
	return npc;
}

// --- From a stat block, and back ------------------------------------------------------------------------

/** The parts of a line between the commas. A comma in parentheses or in a number such as 1,000 does not count. */
export const commaParts = line => String(line || "").split(/,(?!\d{3}\b)(?![^(]*\))/).map(x => x.trim()).filter(Boolean);

/** Puts short parts of a line together, so that a long line of senses or languages fits into a short list. */
function packed (line, max) {
	const out = [];
	for (const part of commaParts(line)) {
		if (out.length && out.at(-1).length + part.length + 2 <= max) out.push(`${out.pop()}, ${part}`);
		else out.push(part);
	}
	return out;
}
export const wordList = line => (commaParts(line).length > 10 ? packed(line, 200) : commaParts(line));

/**
 * "fire, cold; piercing, slashing from nonmagical attacks" as the list of a defense. A group with other words than the known
 * types stays together, because its note counts for all its types.
 */
export function defenseList (line, known) {
	const isKnown = x => known.includes(x.toLowerCase());
	const groups = String(line || "").split(/;(?![^(]*\))/).map(x => x.trim()).filter(Boolean);
	return groups.flatMap(group => {
		const parts = commaParts(group);
		return parts.every(isKnown) ? parts.map(x => x.toLowerCase()) : [{special: group}];
	});
}

/** "15 (leather armor, shield), 17 with a spell" as the list of an armor class. */
export const armorList = line => commaParts(line).map(part => {
	const m = /^(\d{1,2})(?: \((.*?)\))?(?: (.+))?$/.exec(part);
	if (!m) return {special: part};
	return m[2] || m[3] ? {ac: Number(m[1]), ...(m[2] ? {from: commaParts(m[2])} : {}), ...(m[3] ? {condition: m[3]} : {})} : Number(m[1]);
});

/** A type such as "humanoid (elf, wizard)" as in 5etools. */
export function typeOf (kind, tags) {
	return tags.length ? {type: kind, tags} : kind;
}

/** The rules version of a stat block from the form of its attacks, or null. Not every book is for one version. */
export function statRuleset (stat) {
	const text = JSON.stringify(ATTACK_LISTS.map(key => stat[NPC_LISTS[key]]));
	return text.includes("{@atkr ") ? "2024" : text.includes("{@atk ") ? "2014" : null;
}

/** An entry of a stat block for an NPC. An attack gets its fields when they say all that its sentence says. */
export function npcEntry (key, {name, entries}) {
	const attack = ATTACK_LISTS.includes(key) ? readAttack(entries) : null;
	return attack ? {name, attack} : {name, entries};
}

/** A full copy of a monster from its compact stat block (buildMonsterStat). It does not need the data of the monster again. */
export function npcFromStat (stat, {ruleset}) {
	const [, kind, tags] = /^(.*?)(?: \((.*)\))?$/.exec(stat.type);
	const codes = new Map(Object.entries(SIZE_NAMES).map(([code, name]) => [name, code]));
	return parseNpc({
		name: stat.name.slice(0, NPC_LIMITS.name), ruleset, note: "", from: stat.k ? {key: stat.k, name: stat.name} : null,
		size: stat.size.split(" or ").map(name => codes.get(name)).filter(Boolean),
		type: typeOf(kind, commaParts(tags)),
		cr: CR_RE.test(stat.cr) ? stat.cr : null,
		// "11 + the level of the spell" is a text without a value.
		ac: stat.ac == null ? commaParts(stat.acText).map(special => ({special})) : armorList(stat.acText),
		hp: {average: stat.hp, formula: stat.hpFormula, special: stat.hpSpecial},
		speed: {...stat.speed, canHover: stat.speed.hover},
		...Object.fromEntries(ABILITIES.map((a, i) => [a, stat.abil[i]])),
		save: Object.fromEntries(stat.saves.map(([k, v]) => [k.toLowerCase(), v]).filter(([k, v]) => v && ABILITIES.includes(k))),
		skill: Object.fromEntries(stat.skills.map(([k, v]) => [k.toLowerCase(), v]).filter(([k, v]) => v && SKILL_RE.test(k) && !(k in {}))),
		senses: wordList(stat.senses), initiative: stat.initiative, passive: stat.passive, languages: wordList(stat.languages),
		...Object.fromEntries(DEFENSES.map(key => [key, defenseList(stat[key], key === "conditionImmune" ? CONDITIONS : DAMAGE_TYPES)])),
		...Object.fromEntries(Object.entries(NPC_LISTS).map(([key, from]) => [key, stat[from].filter(x => x.name).map(x => npcEntry(key, x))])),
	});
}

/** An NPC from an empty form. It needs only a name, and all other fields have a value that works. */
export function emptyNpc (ruleset) {
	return {...parseNpc({name: "x", ruleset, size: ["M"], type: "humanoid", cr: "0", ac: [10], hp: {formula: "1d8"}, speed: {walk: 30}}), name: ""};
}

/** The fields of an NPC that a monster of the bestiary does not have. */
const APP_FIELDS = new Set(["ruleset", "note", "from", "playersName", "token", "pb", "prof", "own", "sidekick"]);

/** The NPC as an entry of the bestiary, without the fields of the app. */
export function npcMonster (npc) {
	const monster = Object.fromEntries(Object.entries(npc).filter(([key]) => !APP_FIELDS.has(key)));
	const entries = key => listOf(npc, key).map(x => ({name: x.name, entries: entriesOf(x, npc.ruleset)}));
	const spellcasting = spellcastingOf(npc);
	return {
		...monster,
		...Object.fromEntries(Object.keys(NPC_LISTS).map(key => [key, entries(key)])),
		...(spellcasting.length ? {spellcasting} : {}),
		source: "",
	};
}

/** The stat block of an NPC, in the same form as the one of a monster. The private note is not in it. */
export function npcStat (npc, key = null) {
	const {sidekick} = npc;
	return {
		...buildMonsterStat(npcMonster(npc), key, {entryChars: NPC_LIMITS.chars}),
		...(sidekick ? {sidekick: {name: sidekick.class.name, level: sidekick.levels.length}} : {}),
	};
}
