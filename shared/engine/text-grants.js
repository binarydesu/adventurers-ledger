// What an optional feature gives only in its text. 5etools has fields for proficiencies, resistances and senses, but
// homebrew often leaves them empty and writes "You have proficiency in the Stealth skill". This module reads a small
// set of fixed sentences. A sentence with another form gives nothing: a missing bonus is better than a wrong one.
import {ABILITIES, SKILLS, stripTags} from "../util.js";

const lc = s => String(s ?? "").toLowerCase();
const NUMBERS = new Map(["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"].map((w, i) => [w, i + 1]));
const DAMAGE = new Set(["acid", "bludgeoning", "cold", "fire", "force", "lightning", "necrotic", "piercing", "poison", "psychic", "radiant", "slashing", "thunder"]);

/** "eight" or "8" as a number. An unknown word gives 0. */
export const numberOf = word => NUMBERS.get(lc(word)) || (/^\d+$/.test(word || "") ? Number(word) : 0);

/** "If you take this trait twice, ..." stands before the effect of a second pick. */
const AGAIN = /^if you (?:take|choose|select|gain) this (?:trait|feature|option|boon) (twice|again|a second time|multiple times|more than once), /i;

const sentences = text => stripTags(text).split(/(?<=[.!?])\s+/).map(s => s.trim()).filter(Boolean);

const TOOL = "((?:[a-z][a-z']*s?['’]?s? )(?:tools|supplies|utensils|kit))";
/** [sentence, (match, out) => void]. Every expression starts at the start of a sentence. */
const RULES = [
	[/^you (?:have|gain) proficiency (?:in|with) the ([a-z ]+?) skill\.$/i, (m, out) => {
		if (SKILLS[lc(m[1])]) add(out, "skillProficiencies", {[lc(m[1])]: true});
	}],
	[new RegExp(`^you (?:have|gain) proficiency with ${TOOL}(?:\\.|, and you )`, "i"), (m, out) => add(out, "toolProficiencies", {[lc(m[1]).replace("’", "'")]: true})],
	[/^choose an? artisan's tools?\.$/i, (m, out) => {
		out.artisan = true;
	}],
	[/^you (?:have|gain) proficiency with that tool\.$/i, (m, out) => {
		if (out.artisan) add(out, "toolProficiencies", {anyArtisansTool: 1});
	}],
	[/^you (?:have|gain) proficiency with (?:(\w+) )?(?:new )?(?:musical )?instruments?(?: of your choice| each time)\.$/i, (m, out) => add(out, "toolProficiencies", {anyMusicalInstrument: numberOf(m[1]) || 1})],
	[/^you (?:have|gain) proficiency with (\w+) (?:new )?weapons(?: of your choice| each time)\.$/i, (m, out) => {
		if (numberOf(m[1])) add(out, "weaponProficiencies", {choose: {fromFilter: "type=simple weapon;martial weapon", count: numberOf(m[1])}});
	}],
	[/^you learn (\w+) (?:new )?languages?(?: of your choice| each time)\.$/i, (m, out) => {
		if (numberOf(m[1])) add(out, "languageProficiencies", {any: numberOf(m[1])});
	}],
	[/^you (?:have|gain) (?:training|proficiency) with (light|medium|heavy) armor(?: and (?:with )?(shields))?\.$/i, (m, out) => add(out, "armorProficiencies", {[lc(m[1])]: true, ...(m[2] ? {shield: true} : {})})],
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
		out.armorClass = {base: Number(m[1]), ability: lc(m[2]).slice(0, 3)};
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
	for (const line of lines) for (const [expr, apply] of RULES) {
		const m = expr.exec(line);
		if (m) apply(m, out);
	}
	delete out.artisan;
	return out;
}

const cache = new WeakMap();
/**
 * {first, again, times}: what the first pick gives, what each further pick adds, and how often a player can take the
 * entry. `first` and `again` have the fields of 5etools, and `rules`, `speeds`, `armorClass`, `unarmed` and `listSpell`
 * (a spell from the list of any class, which also sets the spellcasting ability).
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
	if (/\beach time\b/i.test(more[0] || "") && !Object.keys(again).length) Object.assign(again, first);
	hit = {first, again, times};
	cache.set(ent, hit);
	return hit;
}

const ABILITY_BONUS = /^(?:(?:while|when) [^,]{1,100}, )?your (strength|dexterity|constitution|intelligence|wisdom|charisma)(?: score)? increases by (\w+), to a maximum of (\d+)(?=[.,]| while |$)/i;
/**
 * The maximum that the text of an item names for its bonus to an ability score, for example "Your Strength score
 * increases by 2, to a maximum of 20." The data has no field for it. Infinity when no sentence has this form.
 */
export function abilityMaximum (entries, ability, amount) {
	const found = [];
	const walk = (node, depth) => {
		if (typeof node === "string") {
			for (const line of sentences(node)) {
				const m = ABILITY_BONUS.exec(line);
				if (m && ABILITIES.find(ab => lc(m[1]).startsWith(ab)) === ability && numberOf(m[2]) === amount) found.push(Number(m[3]));
			}
		} else if (node && typeof node === "object" && depth < 8) for (const child of Object.values(node)) walk(child, depth + 1);
	};
	walk(entries, 0);
	return found.length ? Math.max(...found) : Infinity;
}
