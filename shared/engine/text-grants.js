// What a feature gives only in its text. 5etools has fields for proficiencies, resistances and senses, but homebrew often
// leaves them empty and writes "You have proficiency in the Stealth skill", and this module reads a small set of fixed
// sentences in feats, optional features and traits. A sentence with another form gives nothing: a missing bonus is better
// than a wrong one. fixed-values.js does the same for the features of classes and subclasses.
import {sentences} from "./feature-text.js";
import {fixedValues} from "./fixed-values.js";
import {numberOf} from "./number-words.js";
import {DAMAGE_TYPES, SKILLS, lc} from "../util.js";

const DAMAGE = new Set(DAMAGE_TYPES);

/** "If you take this trait twice, ..." stands before the effect of a second pick. */
const AGAIN = /^if you (?:take|choose|select|gain) this (?:trait|feature|option|boon) (twice|again|a second time|multiple times|more than once), /i;

const TOOL = "((?:[a-z][a-z']*s?['’]?s? )(?:tools|supplies|utensils|kit))";
/** [sentence, (match, out) => void]. Every expression starts at the start of a sentence. */
const RULES = [
	[/^you (?:have|gain) proficiency (?:in|with) the ([a-z ]+?) skill\.$/i, (m, out) => {
		if (SKILLS[lc(m[1])]) add(out, "skillProficiencies", {[lc(m[1])]: true});
	}],
	[new RegExp(`^you (?:have|gain) proficiency with ${TOOL}(?:\\.|, and you )`, "i"), (m, out) => {
		add(out, "toolProficiencies", {[lc(m[1]).replace("’", "'")]: true});
	}],
	[/^choose an? artisan's tools?\.$/i, (m, out) => {
		out.artisan = true;
	}],
	[/^you (?:have|gain) proficiency with that tool\.$/i, (m, out) => {
		if (out.artisan) add(out, "toolProficiencies", {anyArtisansTool: 1});
	}],
	[/^you (?:have|gain) proficiency with (?:(\w+) )?(?:new )?(?:musical )?instruments?(?: of your choice| each time)\.$/i, (m, out) => {
		add(out, "toolProficiencies", {anyMusicalInstrument: numberOf(m[1]) || 1});
	}],
	[/^you (?:have|gain) proficiency with (\w+) (?:new )?weapons(?: of your choice| each time)\.$/i, (m, out) => {
		if (numberOf(m[1])) add(out, "weaponProficiencies", {choose: {fromFilter: "type=simple weapon;martial weapon", count: numberOf(m[1])}});
	}],
	[/^you learn (\w+) (?:new )?languages?(?: of your choice| each time)\.$/i, (m, out) => {
		if (numberOf(m[1])) add(out, "languageProficiencies", {any: numberOf(m[1])});
	}],
	[/^you (?:have|gain) (?:training|proficiency) with (light|medium|heavy) armor(?: and (?:with )?(shields))?\.$/i, (m, out) => {
		add(out, "armorProficiencies", {[lc(m[1])]: true, ...(m[2] ? {shield: true} : {})});
	}],
	[/^you have resistance to ([a-z]+) damage\.$/i, (m, out) => {
		if (DAMAGE.has(lc(m[1]))) (out.resist ||= []).push(lc(m[1]));
	}],
	[/^you have resistance to one of the following damage types of your choice: ([a-z, ]+)\.$/i, (m, out) => {
		const from = lc(m[1]).split(/,\s*(?:or )?|\s+or\s+/).map(x => x.trim()).filter(Boolean);
		if (from.length > 1 && from.every(x => DAMAGE.has(x))) (out.resist ||= []).push({choose: {from}});
	}],
	[/^you can see in dim light within (\d+) feet of you as if it were bright light, and in darkness/i, (m, out) => {
		out.darkvision = Number(m[1]);
	}],
	[/^you have darkvision (?:out to|with a range of|to) (?:a range of )?(\d+) feet\.$/i, (m, out) => {
		out.darkvision = Number(m[1]);
	}],
	[/^(?:the range of )?your darkvision increases to (\d+) feet\.$/i, (m, out) => {
		out.darkvision = Number(m[1]);
	}],
	[/^you have a (climb|swim|fly|burrow) speed equal to your speed\.$/i, (m, out) => (out.speeds ||= []).push(lc(m[1]))],
	[/^your speed increases by (?:another )?(\d+) feet(?:\.|, for a total increase of \d+ feet\.)$/i, (m, out) => rule(out, {speed: Number(m[1])})],
	[/^your hit points? maximum increases by (\d+), and it increases by \1 each time you gain a level\.$/i, (m, out) => rule(out, {hpPerLevel: Number(m[1])})],
	[/^your hit points? maximum increases by (\d+) instead of (\d+), and it increases by \1 each time you gain a level\.$/i, (m, out) => rule(out, {hpPerLevel: Number(m[1]) - Number(m[2])})],
	[/^you add your proficiency(?: bonus)? to your initiative rolls\.$/i, (m, out) => rule(out, {initiative: c => c.pb})],
	[/^(?:when|while) you (?:are not|aren't) wearing (?:any )?armor, your (?:ac|armor class|base armor class|base ac) (?:is equal to|is|equals) (\d+) (?:\+|plus) your (strength|dexterity|constitution) modifier\.$/i, (m, out) => {
		out.armorClass = {base: Number(m[1]), abilities: [lc(m[2]).slice(0, 3)], shield: true};
	}],
	[/^your unarmed strikes? deals? damage equal to (\d+d\d+) (?:\+|plus) your strength (or dexterity )?modifier\.$/i, (m, out) => {
		out.unarmed = {die: m[1], dex: Boolean(m[2])};
	}],
	[/^you have expertise on ability checks made using the chosen proficiency\.$/i, (m, out) => add(out, "expertise", {anyProficientSkill: 1})],
	[/^you learn one cantrip of your choice from any spell list\b/i, (m, out) => {
		out.listSpell = {levels: "0"};
	}],
	[/^you select a different cantrip each time, or you can select a level 1 spell from the same list as a cantrip you have previously chosen\.$/i, (m, out) => {
		out.listSpell = {levels: "0;1"};
	}],
];

function add (out, field, grant) {
	(out[field] ||= [{}])[0] = {...out[field][0], ...grant};
}
const rule = (out, r) => (out.rules ||= []).push(r);

function read (lines) {
	const out = {};
	for (const line of lines) {
		for (const [expr, apply] of RULES) {
			const m = expr.exec(line);
			if (m) apply(m, out);
		}
	}
	delete out.artisan;
	return out;
}

const HIT_POINT_RULES = ["hpPerLevel", "hpPerClassLevel", "hpFlat"];
const isAbout = (rule, fields) => fields.some(field => rule[field] !== undefined);

/** What a further pick gives when it has the same effect as the first one, with the values of `fixedValues`. */
function withFixedValues (first, ent) {
	const {rules, speeds} = fixedValues(ent);
	const hasInitiative = first.rules?.some(({initiative}) => initiative);
	const bonuses = rules.filter(({initiative, saveBonus, ac}) => (initiative && !hasInitiative) || saveBonus || ac);
	const likeWalking = speeds.filter(({mode, feet}) => feet === null && !first.speeds?.includes(mode)).map(({mode}) => mode);
	return {
		...first,
		...(bonuses.length ? {rules: [...(first.rules || []), ...bonuses]} : {}),
		...(likeWalking.length ? {speeds: [...(first.speeds || []), ...likeWalking]} : {}),
	};
}

/** The first pick without the bonuses that `fixedValues` reads too. Its caller adds those, and each one counts once. */
function withoutFixedValues (first, ent) {
	const {rules, walk, armorClass} = fixedValues(ent);
	const known = [
		...(walk ? [["speed"]] : []), ...(rules.some(rule => rule.initiative) ? [["initiative"]] : []),
		...(rules.some(rule => isAbout(rule, HIT_POINT_RULES)) ? [HIT_POINT_RULES] : []),
	];
	const left = first.rules?.filter(rule => !known.some(fields => isAbout(rule, fields)));
	const {rules: _rules, armorClass: way, ...others} = first;
	return {...others, ...(left?.length ? {rules: left} : {}), ...(way && !armorClass ? {armorClass: way} : {})};
}

const needsMore = entry => typeof entry?.entries?.[0] === "string" && AGAIN.test(entry.entries[0]);
/** The effect of a further pick without "If you take this trait twice": the character has it. */
function asTaken (entry) {
	const [first, ...others] = entry.entries;
	const effect = first.replace(AGAIN, "");
	return {...entry, entries: [effect.charAt(0).toUpperCase() + effect.slice(1), ...others]};
}

const byPicks = new WeakMap();
/** The texts of an entry as [for the first pick, with the blocks that need a further pick]. Both are the same object each time. */
export function entriesByPick (ent) {
	if (!byPicks.has(ent)) {
		const entries = Array.isArray(ent.entries) ? ent.entries : [];
		const has = entries.some(needsMore);
		byPicks.set(ent, has ? [entries.filter(one => !needsMore(one)), entries.map(one => (needsMore(one) ? asTaken(one) : one))] : [entries, entries]);
	}
	return byPicks.get(ent);
}

const cache = new WeakMap();
/**
 * {first, again, times}: what the first pick gives, what each further pick adds, and how often a player can take the
 * entry. `first` and `again` have the fields of 5etools, and `rules`, `speeds`, `armorClass`, `unarmed` and `listSpell`
 * (a spell from the list of any class, which also sets the spellcasting ability). `first` leaves out the bonuses that
 * `fixedValues` reads from the same text.
 */
export function textGrants (ent) {
	if (!ent || typeof ent !== "object") return {first: {}, again: {}, times: 1};
	let hit = cache.get(ent);
	if (hit) return hit;
	const own = [];
	const more = [];
	let times = 1;
	for (const e of ent.entries || []) {
		if (typeof e === "string") own.push(...sentences(e));
		const inner = Array.isArray(e?.entries) && typeof e.entries[0] === "string" ? sentences(e.entries[0]) : [];
		const m = AGAIN.exec(inner[0] || "");
		if (!m) continue;
		const rest = inner[0].slice(m[0].length);
		more.push(rest.charAt(0).toUpperCase() + rest.slice(1), ...inner.slice(1));
		times = /multiple|more/i.test(m[1]) ? 8 : 2;
	}
	const first = read(own);
	const again = read(more);
	// "a new tool each time", "its benefit for a new skill proficiency each time": the same as the first pick.
	if (/\beach time\b/i.test(more[0] || "") && !Object.keys(again).length) Object.assign(again, withFixedValues(first, ent));
	hit = {first: withoutFixedValues(first, ent), again, times};
	cache.set(ent, hit);
	return hit;
}
