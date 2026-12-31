// A sidekick: an NPC with a sidekick class and a level. Pure functions. `levelPlan` reads from the data what a level gives
// and what the DM chooses. The data has no fields for it, so this reads whole sentences, as engine/text-grants.js does. A
// sentence with another form changes nothing, and its text is in the stat block all the same.
//
// `takeSteps` gives an NPC its next levels one by one, and `takeBack` takes the last one back. Both change the values of
// the NPC by the same differences, so a start at level 10 is the same as ten steps, and a value that the DM has changed in
// the meantime keeps the change. The stored form is in sidekick-data.js.
import {ABILITIES, SKILLS, abilityMod, crToNumber, entKey, parseUid, progressionAt, stripTags} from "../util.js";
import {NPC_LISTS, parseNpc} from "./npc.js";
import {canCompute, computedValue, hitDie, hitDiceCount, valueKeys, valueOf} from "./npc-values.js";
import {MAX_SIDEKICK_LEVEL, attackBonus, levelHp, missingSpells, sidekickCasting} from "./sidekick-data.js";
import {getClassFeature} from "../engine/data-index.js";
import {spellFitsRuleset} from "../engine/rules-version.js";
import {sentences} from "../engine/feature-text.js";
import {numberOf} from "../engine/number-words.js";

const ABILITY_NAMES = ["strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"];
const SCHOOLS = ["Abjuration", "Conjuration", "Divination", "Enchantment", "Evocation", "Illusion", "Necromancy", "Transmutation"];
/** The sidekick classes are for creatures up to this challenge rating. */
const MAX_CR = 0.5;

const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);

/** The sidekick classes of the data: [{key, name, source}]. */
export function sidekickClasses (idx) {
	const classes = [...(idx?.classes || [])].filter(([, c]) => c.isSidekick === true && Array.isArray(c.classFeatures));
	return classes.map(([key, {name, source}]) => ({key, name, source})).sort((a, b) => a.name.localeCompare(b.name));
}

/** The class of a sidekick in the data, or null when its source is gone. */
export const sidekickClass = (idx, key) => (sidekickClasses(idx).some(c => c.key === key) ? idx.classes.get(key) : null);

/** Whether the rules want a weaker creature. */
export const isTooStrong = npc => crToNumber(npc.cr) > MAX_CR;

/** The average level of a party, rounded down. Null without a character. */
export const averageLevel = members => (members?.length ? Math.floor(members.reduce((sum, m) => sum + (m.level || 1), 0) / members.length) : null);

/**
 * The average level of a party when the sidekick travels with it and is behind, else null. `sidekick` is the one of a row in
 * the list of NPCs. Without its class in the data, no new level is possible.
 */
export function levelBehind (sidekick, party, idx) {
	const average = averageLevel(party.members);
	if (!sidekick?.parties.includes(party.id)) return null;
	const isBehind = average > sidekick.level && sidekick.level < MAX_SIDEKICK_LEVEL;
	return isBehind && sidekickClass(idx, sidekick.key) ? average : null;
}

// --- What a level gives ----------------------------------------------------------------------------------

/** All texts of an entry in their order, without the ones of an option or a table. */
function textsOf (node) {
	if (typeof node === "string") return [node];
	if (Array.isArray(node)) return node.flatMap(textsOf);
	return isObj(node) && node.type !== "list" && node.type !== "table" ? textsOf(node.entries ?? node.entry ?? []) : [];
}

/** The lists of named items in an entry. */
function listsOf (node) {
	if (Array.isArray(node)) return node.flatMap(listsOf);
	if (!isObj(node)) return [];
	if (node.type !== "list") return listsOf(node.entries);
	return Array.isArray(node.items) && node.items.length > 1 && node.items.every(x => isObj(x) && typeof x.name === "string") ? [node.items] : [];
}

/** The entries of one type inside of an entry. It does not look inside of a found one. */
function entriesOfType (node, type) {
	if (Array.isArray(node)) return node.flatMap(x => entriesOfType(x, type));
	if (!isObj(node)) return [];
	return node.type === type ? [node] : entriesOfType(node.entries, type);
}

/** The items of all lists in an entry. */
const itemsOf = node => entriesOfType(node, "list").flatMap(found => found.items ?? []);

/** The spells that the text recommends for a role: the links in the list item with its name, such as "Mage: ...". */
function recommendedFor (entries, role) {
	const titleOf = x => stripTags(String(x.name)).replace(/[:.]$/, "").trim().toLowerCase();
	const item = itemsOf(entries).find(x => isObj(x) && titleOf(x) === role.toLowerCase());
	return textsOf(item?.entry ?? item?.entries ?? []).flatMap(text => [...text.matchAll(/\{@spell ([^{}]+)\}/g)].map(([, uid]) => parseUid(uid).key));
}

/**
 * The roles of a class that casts spells, from a table with the spell list and the ability of each one:
 * [{name, ability, classes, text, spells}]. The link in the cell names the classes. `spells` are the keys of the ones that the
 * text recommends. [] when a row has another form.
 */
function rolesOf (entries) {
	for (const {colLabels, rows} of entriesOfType(entries, "table")) {
		const labels = (Array.isArray(colLabels) ? colLabels : []).map(l => stripTags(String(l)).toLowerCase());
		const [spells, score] = [labels.findIndex(l => l.includes("spell")), labels.findIndex(l => l.includes("ability"))];
		if (spells < 0 || score < 0 || !Array.isArray(rows)) continue;
		const roles = rows.filter(Array.isArray).map(row => {
			const cell = String(row[spells]);
			const classes = /\{@filter [^{}]*\|class=([^|{}]+)/i.exec(cell)?.[1].split(";") || stripTags(cell).split(/,|\band\b|\bor\b/);
			const name = stripTags(String(row[0]));
			return {
				name, spells: recommendedFor(entries, name), ability: ABILITIES[ABILITY_NAMES.indexOf(stripTags(String(row[score])).trim().toLowerCase())],
				classes: classes.map(c => c.trim().toLowerCase()).filter(Boolean), text: `${stripTags(cell)}, ${stripTags(String(row[score]))}`,
			};
		});
		if (roles.length && roles.every(r => r.name && r.ability && r.classes.length)) return roles;
	}
	return [];
}

/** The row of a level in a table of the class that has the spell slots, or nothing for another table. */
function slotRow (group, level) {
	if (Array.isArray(group?.rowsSpellProgression)) return group.rowsSpellProgression[level - 1];
	const labels = Array.isArray(group?.colLabels) ? group.colLabels.map(l => stripTags(String(l)).trim()) : [];
	const isSlotTable = labels.length > 0 && labels.every(l => /^\d(?:st|nd|rd|th)$/.test(l));
	return isSlotTable ? group.rows?.[level - 1] : null;
}

/** How many cantrips and spells a level of the class knows, and its slots. Null for a class that casts no spells. */
function castOf (cls, level) {
	const row = (cls.classTableGroups || []).map(group => slotRow(group, level)).find(Array.isArray) || [];
	const slots = row.map(n => Number(n) || 0);
	const cast = {
		cantrips: progressionAt(cls.cantripProgression, level),
		spells: progressionAt(cls.spellsKnownProgression ?? cls.preparedSpellsProgression, level),
		slots: slots.slice(0, slots.findLastIndex(n => n > 0) + 1),
	};
	return cast.cantrips || cast.spells || cast.slots.length ? cast : null;
}

/** "At 15th level, ..." is about this level only when it names it. */
function countsAt (sentence, level) {
	if (!/^(?:starting )?at \d+(?:st|nd|rd|th) level\b/i.test(sentence)) return true;
	return [...sentence.matchAll(/\b(\d+)(?:st|nd|rd|th)\b/g)].some(m => Number(m[1]) === level);
}

const named = (text, names) => names.filter(name => new RegExp(`\\b${name}\\b`, "i").test(text));

/** [sentence, (match, sentence) => decision]. */
const CHOICES = [
	[/\bproficiency in (\w+)(?: of the following)? saving throws? of your choice\b(.*)/i, ([, n, rest]) => {
		const from = ABILITIES.filter((_, i) => named(rest, ABILITY_NAMES).includes(ABILITY_NAMES[i]));
		return {kind: "saves", count: numberOf(n), from: from.length ? from : ABILITIES};
	}],
	[/\bproficiency in (\w+)(?: of the following)? skills? of your choice\b(.*)/i, ([, n, rest]) => {
		const from = named(rest.split(/, and it gains\b/)[0], Object.keys(SKILLS));
		return {kind: "skills", count: numberOf(n), from: from.length ? from : Object.keys(SKILLS)};
	}],
	[/(?:^|, )choose (\w+)(?: more)? of [^.]*\bskill proficiencies\b/i, ([, n]) => ({kind: "expertise", count: numberOf(n)})],
	[/\bincreases? one ability score of your choice by (\d)\b/i, ([, n]) => ({kind: "scores", count: Number(n)})],
	[/^choose one school of magic\b/i, () => ({kind: "option", count: 1, from: SCHOOLS})],
];

/** Bonuses that always count. A sentence with a condition has another form. */
const bonusOf = (text, re) => sentences(text).reduce((sum, sentence) => sum + Number(re.exec(sentence)?.[1] || 0), 0);
const attackOf = text => bonusOf(text, /^the \w+ gains a \+(\d) bonus to (?:all )?(?:its )?attack rolls\.$/i);
const acOf = text => bonusOf(text, /^the \w+['’]s armor class increases by (\d)\.$/i);

/** The entries of a feature without the line that only names its level and class. */
const bodyOf = entries => (typeof entries[0] === "string" && /^\{@i [^{}]*\}$/.test(entries[0].trim()) ? entries.slice(1) : entries);

/** The decision between named items of a list. `options` has the texts to choose from. */
function optionDecision (items) {
	const options = items.map(item => ({name: stripTags(item.name), entries: [item.entry ?? item.entries ?? []].flat()}));
	return {kind: "option", count: 1, from: options.map(option => option.name), options};
}

/**
 * What a level of a class gives: {level, notes, features, decisions, cast}. `notes` are texts about the class itself, such as what
 * a creature needs for it. A decision is {id, kind, feature, count, from}, and "option" has `options` with the texts to choose from.
 * "role" has `roles`, and "ability" is the question for the score of the spells when the app cannot read the roles.
 */
export function levelPlan (idx, cls, level) {
	const plan = {level, notes: [], features: [], decisions: [], cast: castOf(cls, level)};
	for (const ref of cls.classFeatures) {
		const f = getClassFeature(idx, isObj(ref) ? ref.classFeature : ref);
		if (f?.level !== level || !Array.isArray(f.entries)) continue;
		const entries = bodyOf(f.entries);
		if (f.type === "inset") {
			plan.notes.push(...entries);
			continue;
		}
		const at = plan.features.push({name: f.name, entries}) - 1;
		const add = d => d.count && plan.decisions.push({id: `${at}-${plan.decisions.length}`, feature: at, ...d});
		const all = textsOf(entries).flatMap(sentences).filter(s => countsAt(s, level));
		for (const s of all) for (const [re, read] of CHOICES) if (re.test(s)) add(read(re.exec(s)));
		const [options] = listsOf(entries);
		if (options && all.some(s => /^choose one of the following\b/i.test(s))) add(optionDecision(options));
		const roles = plan.cast ? rolesOf(entries) : [];
		if (roles.length) add({kind: "role", count: 1, from: roles.map(r => r.name), roles});
		else if (plan.cast && /^spellcasting\b/i.test(f.name)) add({kind: "ability", count: 1, from: ["int", "wis", "cha"]});
	}
	return plan;
}

// --- The choices of a level --------------------------------------------------------------------------------

/** The decisions of a level for this NPC: only what it does not have yet, and not more than there is. */
function decisionsFor (npc, plan, answers) {
	const chosen = kind => plan.decisions.filter(d => d.kind === kind).flatMap(d => answers[d.id] || []);
	const isNewSkill = k => !(k in npc.skill) && chosen("skills").includes(k);
	const roomOf = a => Math.max(0, 20 - npc[a]);
	return plan.decisions.map(d => {
		switch (d.kind) {
			case "saves": return {...d, from: d.from.filter(a => !npc.prof.save[a])};
			case "skills": return {...d, from: d.from.filter(k => !(k in npc.skill))};
			case "expertise": return {...d, from: Object.keys(SKILLS).filter(k => npc.prof.skill[k] === 1 || isNewSkill(k))};
			case "scores": return {...d, room: Object.fromEntries(ABILITIES.map(a => [a, roomOf(a)])), from: ABILITIES.filter(a => roomOf(a) > 0)};
			case "ability": return sidekickCasting(npc) ? {...d, from: []} : d; // a later text about the same spells
			default: return d;
		}
	}).map(d => ({...d, count: Math.min(d.count, d.kind === "scores" ? Object.values(d.room).reduce((a, b) => a + b) : d.from.length)})).filter(d => d.count);
}

/** The answers that fit a decision. A score can get more than one point, up to 20. */
function valid (d, answer = []) {
	const taken = new Map();
	return answer.slice(0, d.count).filter(x => {
		const n = taken.get(x) || 0;
		taken.set(x, n + 1);
		return d.from.includes(x) && n < (d.room ? d.room[x] : 1);
	});
}

/** The stored level from the answers of the DM. */
function levelFrom (npc, plan, decisions, answers) {
	const level = {hp: answers.hp ?? null, scores: {}, saves: [], skills: [], expertise: [], attack: 0, ac: 0, features: [], cast: plan.cast};
	const features = [...plan.features];
	for (const d of decisions) {
		const picks = valid(d, answers[d.id]);
		if (d.kind === "scores") for (const a of picks) level.scores[a] = (level.scores[a] || 0) + 1;
		else if (d.kind === "role" || d.kind === "ability") {
			if (!picks.length) continue;
			// The stat block has the spells in the place of the text that says how to choose them.
			const {name, ability, classes} = d.roles?.[d.from.indexOf(picks[0])] || {name: "", ability: picks[0], classes: []};
			level.role = {name, ability, classes, title: plan.features[d.feature].name};
			features[d.feature] = null;
		} else if (d.kind !== "option") level[d.kind].push(...picks);
		else if (picks.length) {
			const {name, entries} = plan.features[d.feature];
			features[d.feature] = {name: `${name}: ${picks[0]}`, entries: d.options?.[d.from.indexOf(picks[0])].entries || entries};
		}
	}
	// An option counts only when the DM has chosen it. Until then, its text is in a list, and textsOf leaves it out.
	for (const text of features.filter(Boolean).flatMap(f => textsOf(f.entries))) {
		level.attack += attackOf(text);
		level.ac += acOf(text);
	}
	const before = JSON.stringify((npc.sidekick?.levels || []).flatMap(x => x.features || []));
	level.features = features.filter(f => f && !before.includes(JSON.stringify(f)));
	return level;
}

// --- The attacks and the save DCs -------------------------------------------------------------------------

/** The attacks with fields: [key, attack], and the key is "action.0". */
const attacksOf = npc => Object.keys(NPC_LISTS).flatMap(list => npc[list].map((x, i) => [`${list}.${i}`, x]).filter(([, x]) => x.attack));

/** A spell attack uses a score of the mind, a weapon Strength or Dexterity. */
const abilitiesOf = kind => (/s/.test(kind) ? ["int", "wis", "cha"] : ["str", "dex"]);

/** The scores that an attack can use: the ones whose modifier gives its bonus. */
function fitting (npc, {kind, toHit, ability}) {
	if (ability) return [ability];
	return abilitiesOf(kind).filter(a => abilityMod(npc[a]) + npc.pb + attackBonus(npc.sidekick) === toHit);
}

/** The attacks that need the answer of the DM: a score that they can use changes its modifier, and it is not clear which one they use. */
function unclearAttacks (npc, changed) {
	return attacksOf(npc).map(([key, {name, attack}]) => ({key, name, from: abilitiesOf(attack.kind), fits: fitting(npc, attack)}))
		.filter(x => x.fits.length !== 1 && x.from.some(a => changed.includes(a)));
}

/** The damage with a higher modifier, when the modifier is in it. */
function damageOf (dice, mod, more) {
	const [, head, sign, n] = /^(?:(.*?d\d+(?: [+-] \d+d\d+)*)(?: ([+-]) (\d+))?|\d+)$/.exec(dice) || [];
	const now = head ? Number(n || 0) * (sign === "-" ? -1 : 1) : Number(dice);
	if (Number.isNaN(now) || now < mod) return dice;
	const next = now + more;
	return head ? `${head}${next ? ` ${next < 0 ? "-" : "+"} ${Math.abs(next)}` : ""}` : String(Math.max(0, next));
}

const SAVE = "(?:[Ss]aving [Tt]hrow|[Ss]ave)";
const DC = "\\{@dc (\\d+)\\}";
/** What stands before the DC of a save or of an escape, and what stands after the DC of a save. */
const BEFORE_DC = `${SAVE}[^.{}]{0,20}|\\{@actSave \\w+\\},? *|[Ee]scape `;
const AFTER_DC = ` (?:\\{@\\w+ )?(?:[A-Z][a-z]+,? (?:or )?)*${SAVE}`;
const SAVE_DC = new RegExp(`(${BEFORE_DC})${DC}(?! plus\\b)|${DC}(?=${AFTER_DC})`, "g");
/**
 * The entries with other save DCs. A DC of the rules or of a check stays, and so does one that grows with something else:
 * "DC 5 plus the damage".
 */
function moveDc (node, more) {
	if (typeof node === "string") return node.replace(SAVE_DC, (_, before = "", a, b) => `${before}{@dc ${Math.max(1, Number(a ?? b) + more)}}`);
	if (Array.isArray(node)) return node.map(x => moveDc(x, more));
	if (!isObj(node)) return node;
	// Other fields with a text, such as `type`, have a code.
	const isCode = (k, v) => typeof v === "string" && k !== "entry" && k !== "name";
	return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, isCode(k, v) ? v : moveDc(v, more)]));
}
/** An attack in free text does not change at all, because the app does not know its parts. */
const isFreeAttack = x => !x.attack && /\{@(?:atkr?|hit) /.test(JSON.stringify(x.entries));

// --- One step ---------------------------------------------------------------------------------------------

/** The hit dice with `n` more dice and another modifier. The computed ones need only the number. */
function moveDice (formula, n, more) {
	return formula.replace(/(\d+)(d\d+)/i, (_, count, die) => `${Math.max(1, Number(count) + n)}${die}`).replace(/\s*([+-])\s*(\d+)$|$/, (_, sign, c) => {
		const next = Number(c || 0) * (sign === "-" ? -1 : 1) + more;
		return next ? ` ${next < 0 ? "-" : "+"} ${Math.abs(next)}` : "";
	});
}

/** The NPC with `sidekick` in the place of its old one. `level` is the difference, and `sign` is 1 or -1. */
function move (npc, sidekick, level, sign) {
	const next = {...structuredClone(npc), sidekick};
	const drop = (kind, k) => {
		delete next[kind][k];
		delete next.prof[kind][k];
		next.own = next.own.filter(x => x !== `${kind}.${k}`);
	};
	// A value of the DM stays, from before the level or from later.
	const dropSave = a => (next.own.includes(`save.${a}`) ? delete next.prof.save[a] : drop("save", a));
	for (const [a, n] of Object.entries(level.scores || {})) next[a] = Math.max(0, npc[a] + sign * n);
	for (const a of level.saves || []) sign > 0 ? next.prof.save[a] = 1 : dropSave(a);
	for (const k of level.skills || []) {
		if (sign > 0) [next.skill[k], next.prof.skill[k]] = ["+0", 1];
		else drop("skill", k);
	}
	for (const k of level.expertise || []) if (k in next.prof.skill) next.prof.skill[k] = sign > 0 ? 2 : 1;
	if (level.ac) next.ac = npc.ac.map(a => (typeof a === "number" ? a + sign * level.ac : a.ac == null ? a : {...a, ac: a.ac + sign * level.ac}));

	const count = hitDiceCount(npc.hp.formula);
	if (count) {
		const dice = Math.max(1, count + sign);
		next.hp.formula = moveDice(npc.hp.formula, dice - count, dice * abilityMod(next.con) - count * abilityMod(npc.con));
	}
	if (npc.own.includes("hp") && npc.hp.average != null) {
		const hp = x => (count ? computedValue(x, "hp") : levelHp(x.sidekick?.levels || [], hitDie(x), abilityMod(x.con)));
		next.hp.average = Math.max(1, npc.hp.average + hp(next) - hp(npc));
	}

	const pb = parseNpc(next).pb - npc.pb;
	const mod = a => (a === "none" ? 0 : abilityMod(next[a]) - abilityMod(npc[a]));
	for (const list of Object.keys(NPC_LISTS)) {
		next[list] = npc[list].map(x => {
			if (!x.attack) return isFreeAttack(x) ? x : {...x, entries: moveDc(x.entries, pb)};
			const {attack} = x;
			const fits = fitting(npc, attack);
			const [ability] = fits.length === 1 ? fits : ["none"];
			const more = mod(ability);
			return {...x, attack: {
				...attack, toHit: attack.toHit + pb + more + sign * (level.attack || 0), extra: moveDc(attack.extra, pb),
				damage: more ? attack.damage.map((d, i) => (i ? d : {...d, dice: damageOf(d.dice, abilityMod(npc[ability]), more)})) : attack.damage,
				// Now it is clear which score the attack uses. After a change of the scores, two of them can fit.
				...(fits.length === 1 ? {ability} : {}),
			}};
		});
	}
	return parseNpc(next);
}

/** The NPC with the scores that the DM has named for its unclear attacks: {"action.0": "str"}. */
function withScores (npc, unclear, answers = {}) {
	const out = {...npc};
	for (const {key} of unclear) {
		const [list, i] = key.split(".");
		if (answers[key]) out[list] = out[list].map((x, j) => (j === Number(i) ? {...x, attack: {...x.attack, ability: answers[key]}} : x));
	}
	return out;
}

/** The scores whose modifier changes with a level. */
const movedScores = (npc, level, sign) => Object.keys(level.scores || {}).filter(a => abilityMod(npc[a] + sign * level.scores[a]) !== abilityMod(npc[a]));

/**
 * Gives an NPC its next levels up to `to`. An NPC without a class gets `cls`. `answers` is {levels: {4: {hp, "0-0": ["str", "str"]}},
 * attacks: {"action.0": "str"}}. A new role brings its recommended spells. A missing answer changes nothing and stands in
 * `missing`, so a preview always works.
 * @returns {{npc: object, steps: object[], missing: number}} a step is {level, notes, features, decisions, attacks, faces}
 */
export function takeSteps (npc, {idx, cls, to, answers = {}, parties = []}) {
	const steps = [];
	let now = npc;
	let missing = 0;
	for (let n = (npc.sidekick?.levels.length || 0) + 1; n <= Math.min(to, MAX_SIDEKICK_LEVEL); n++) {
		const plan = levelPlan(idx, cls, n);
		const mine = answers.levels?.[n] || {};
		const decisions = decisionsFor(now, plan, mine);
		const level = levelFrom(now, plan, decisions, mine);
		const attacks = unclearAttacks(now, movedScores(now, level, 1));
		missing += decisions.reduce((sum, d) => sum + d.count - valid(d, mine[d.id]).length, 0) + attacks.filter(x => !answers.attacks?.[x.key]).length;
		steps.push({...plan, decisions, attacks, faces: hitDie(now)});
		const sidekick = now.sidekick || {class: {key: entKey(cls.name, cls.source), name: cls.name}, levels: [], spells: [], parties};
		now = move(withScores(now, attacks, answers.attacks), {...sidekick, levels: [...sidekick.levels, level]}, level, 1);
		if (level.role && !sidekick.spells.length) now = {...now, sidekick: {...now.sidekick, spells: recommendedSpells(idx, now)}};
	}
	return {npc: now, steps, missing};
}

/** Takes the last level back. Without a level, the NPC is no sidekick any more. `attacks` need an answer as in takeSteps. */
export function takeBack (npc, answers = {}) {
	const {levels, ...sidekick} = npc.sidekick;
	const level = levels.at(-1);
	const attacks = unclearAttacks(npc, movedScores(npc, level, -1));
	const rest = levels.slice(0, -1);
	return {
		npc: move(withScores(npc, attacks, answers.attacks), rest.length ? {...sidekick, levels: rest} : null, level, -1),
		attacks, missing: attacks.filter(x => !answers.attacks?.[x.key]).length,
	};
}

// --- Old and new values -----------------------------------------------------------------------------------

const dcs = x => JSON.stringify(x.attack ? x.attack.extra : x.entries).match(/\{@dc \d+\}/g)?.map(s => s.slice(5, -1)).join(", ");

/**
 * The values that differ: [{id, name, from, to, own}]. `id` is the key of a value (npc-values.js), "ac", a score such as
 * "str", "attack:action.0" with the fields of an attack, or "dc:action.0" with a text. `own` marks a value that would follow,
 * but the DM has overwritten it. The spells of a sidekick have "dc" and "toHit", "cantrips", "spells" and "slots".
 */
export function changedValues (before, after) {
	const rows = [];
	const add = (id, from, to, more) => JSON.stringify(from) !== JSON.stringify(to) && rows.push({id, from, to, ...more});
	const text = x => [x.hp.average ?? x.hp.special ?? null, x.hp.formula ?? null];
	const wouldFollow = key => after.own.includes(key) && canCompute(key) && computedValue(before, key) !== computedValue(after, key);
	add("hp", text(before), text(after));
	add("ac", before.ac, after.ac);
	for (const a of ABILITIES) add(a, before[a], after[a]);
	for (const key of valueKeys({skill: {...before.skill, ...after.skill}})) {
		const [kind, k] = key.split(".");
		if (kind === "hp" || kind === "hpDice" || (kind === "save" && !(k in before.save) && !(k in after.save))) continue;
		// A save or a skill without proficiency is the plain modifier.
		const value = npc => valueOf(npc, key) ?? computedValue({...npc, prof: {save: {}, skill: {}, initiative: 0}, pb: 0}, key);
		const [from, to] = [value(before), value(after)];
		if (from !== to) add(key, from, to);
		else if (wouldFollow(key)) rows.push({id: key, from, to, own: true});
	}
	for (const list of Object.keys(NPC_LISTS)) {
		after[list].forEach((x, i) => {
			const old = before[list][i];
			const plain = a => a && {toHit: a.toHit, damage: a.damage};
			add(`attack:${list}.${i}`, plain(old.attack), plain(x.attack), {name: x.name});
			add(`dc:${list}.${i}`, dcs(old), dcs(x), {name: x.name});
		});
	}
	const [old, now] = [sidekickCasting(before), sidekickCasting(after)];
	for (const id of ["dc", "toHit", "cantrips", "spells"]) add(id, old?.[id] ?? null, now?.[id] ?? null);
	add("slots", old?.slots ?? [], now?.slots ?? []);
	return rows;
}

// --- The spells of a sidekick -----------------------------------------------------------------------------

const levelOf = spell => (Number.isInteger(spell?.level) ? spell.level : 0);
/** A spell of the data for the list of the sidekick. */
export const spellEntry = spell => ({name: spell.name, source: spell.source, level: levelOf(spell)});

/** Whether the sidekick can choose a spell: one of its role, and a cantrip or a level with slots. */
export function canChoose ({role, maxLevel, cantrips}, spell) {
	const classes = [...(spell._classes || []), ...(spell._classVariants || [])].map(k => k.split("|")[0]);
	return (levelOf(spell) ? levelOf(spell) <= maxLevel : cantrips > 0) && (!role.classes.length || role.classes.some(c => classes.includes(c)));
}

/** The spell in the rules version: a print with the same name, else the spell itself, else any print. Undefined when no book has it. */
function spellIn (idx, ruleset, key) {
	const own = idx.spells.get(key);
	if (own && spellFitsRuleset(idx, own, ruleset)) return own;
	const prints = [...idx.spells.values()].filter(spell => entKey(spell.name, "") === `${key.split("|")[0]}|`);
	return prints.find(spell => spellFitsRuleset(idx, spell, ruleset)) || own || prints[0];
}

/** The spells that the class recommends for the role and that the list does not have: only as many as the level still allows. */
export function recommendedSpells (idx, npc) {
	const {role, maxLevel} = sidekickCasting(npc) || {};
	const cls = role && sidekickClass(idx, npc.sidekick.class.key);
	if (!cls) return [];
	const at = npc.sidekick.levels.findLastIndex(x => x.role) + 1;
	const keys = levelPlan(idx, cls, at).decisions.flatMap(d => d.roles || []).find(r => r.name === role.name)?.spells || [];
	const have = new Set(npc.sidekick.spells.map(s => entKey(s.name, s.source)));
	const left = missingSpells(npc);
	return keys.map(key => spellIn(idx, npc.ruleset, key)).filter(Boolean).map(spellEntry).filter(({name, source, level}) => {
		const key = entKey(name, source);
		if (have.has(key) || level > maxLevel || left[level ? "spells" : "cantrips"]-- <= 0) return false;
		have.add(key);
		return true;
	});
}
