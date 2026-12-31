// The spells of the free rules in the 5etools format.
import {entriesOf} from "./markdown.mjs";
import {SPELL_TABLES, SPELL_TEXTS} from "./spell-texts.mjs";
import {SCALED_DICE, SPELL_CORRECTIONS} from "./corrections.mjs";

const SCHOOLS = {abjuration: "A", conjuration: "C", divination: "D", enchantment: "E", evocation: "V", illusion: "I", necromancy: "N", transmutation: "T"};
const ABILITIES = ["strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"];
const DAMAGE = ["acid", "bludgeoning", "cold", "fire", "force", "lightning", "necrotic", "piercing", "poison", "psychic", "radiant", "slashing", "thunder"];
const CONDITIONS = [
	"blinded", "charmed", "deafened", "frightened", "grappled", "incapacitated", "invisible", "paralyzed", "petrified", "poisoned", "prone",
	"restrained", "stunned", "unconscious",
];
const AREAS = {cone: "N", cube: "C", cylinder: "Y", line: "L", sphere: "S", emanation: "E"};
const WORDS = {one: 1, two: 2, three: 3, four: 4};

const some = (key, list) => (list.length ? {[key]: list} : {});

function timeOf ({casting_time: time, reaction_condition: condition}) {
	if (time === "bonus-action") return {number: 1, unit: "bonus", ...(condition ? {condition} : {})};
	if (time === "reaction") return {number: 1, unit: "reaction", ...(condition ? {condition} : {})};
	const [, number, unit] = time.match(/^(\d*)([a-z]+?)s?$/);
	return {number: Number(number) || 1, unit};
}

function rangeOf (spell, text) {
	const point = distance => ({type: "point", distance});
	const range = spell.range_text.toLowerCase();
	if (range === "special") return {type: "special"};
	if (range !== "self") {
		const [, amount, unit] = range.match(/^(\d+) (feet|miles?)$/) || [];
		return point(amount ? {type: unit === "feet" ? "feet" : "miles", amount: Number(amount)} : {type: range});
	}
	// "Self (60-foot cone)": the source has the area only in the text.
	const area = text.match(
		/\b(?<feet>\d+)-foot(?:-long)?[ -](?:[^.]{0,20}? )?(?<form>cone|line|emanation)\b/i
	) || text.match(/\b(?<form>line|cone)[^.]{0,30}? (?<feet>\d+) feet long/i);
	return area ? {type: area.groups.form.toLowerCase(), distance: {type: "feet", amount: Number(area.groups.feet)}} : point({type: "self"});
}

function durationOf ({duration, concentration}) {
	const more = concentration ? {concentration: true} : {};
	if (duration === "instantaneous") return {type: "instant"};
	if (duration === "special") return {type: "special"};
	if (duration.startsWith("until dispelled")) return {type: "permanent", ends: duration.includes("triggered") ? ["dispel", "trigger"] : ["dispel"]};
	const [, amount, type] = duration.match(/^(\d+) ([a-z]+?)s?$/);
	return {type: "timed", duration: {type, amount: Number(amount)}, ...more};
}

/** The material: a text, or {text, cost, consume} when it has a price. The price is in copper pieces. */
function materialOf (text) {
	const plain = text.replace(/\.$/, "").replace(/^[A-Z](?=[a-z ])/, c => c.toLowerCase()).replace(/(\d)gp/g, "$1 gp");
	const cost = plain.match(/([\d,]+)\+? gp/i);
	if (!cost) return plain;
	return {text: plain, cost: Number(cost[1].replace(/,/g, "")) * 100, ...(/\bconsume/.test(plain) ? {consume: true} : {})};
}

const componentsOf = s => ({
	...(s.verbal ? {v: true} : {}),
	...(s.somatic ? {s: true} : {}),
	...(s.material ? {m: materialOf(s.material_specified)} : {}),
});

/** The damage of a cantrip at the levels 1, 5, 11 and 17, when its text has the dice. */
function cantripDice (spell, text) {
	const steps = [...text.matchAll(/(?:level|levels)? ?(5|11|17)(?:th level)? \((\d+d\d+)\)/g)].map(m => [m[1], m[2]]);
	const first = text.match(/(\d+d\d+) ([A-Za-z]+) damage/);
	if (spell.level || steps.length < 3 || !first) return {};
	return {scalingLevelDice: {label: `${first[2]} damage`, scaling: {1: first[1], ...Object.fromEntries(steps)}}};
}

/** "increases by 1d6 for each slot level above 3rd", with the dice of the spell, as the 5etools format wants it. */
function scaled (text, bases, level) {
	const mark = /\b(?:damage|\w+ damage)\b/i.test(text) ? "scaledamage" : "scaledice";
	let n = 0;
	return text.replace(/((?:increases? by|additional) )(\d+d\d+)( for (?:each (?:spell )?slot level|every two (?:spell )?slot levels) above)/g, (_, before, step, after) => {
		const slots = after.includes("every two") ? [2, 4, 6, 8].filter(l => l >= level).join(",") : `${level}-9`;
		return `${before}{@${mark} ${bases[Math.min(n++, bases.length - 1)]}|${slots}|${step}}${after}`;
	});
}

function higherLevels (spell, text, year) {
	if (!spell.higher_level) return {};
	const [base] = text.match(/\d+d\d+(?=[^.]{0,30}damage)/) || text.match(/\d+d\d+/) || [];
	const bases = SCALED_DICE[year][spell.name] || [base];
	let name = year === "2024" ? "Using a Higher-Level Spell Slot" : "At Higher Levels";
	if (!spell.level) name = "Cantrip Upgrade";
	const entries = entriesOf(spell.higher_level).map(e => (typeof e === "string" && bases[0] ? scaled(e, bases, spell.level) : e));
	return {entriesHigherLevel: [{type: "entries", name, entries}]};
}

function attacksOf (text) {
	const kinds = [...text.matchAll(/\b(melee|ranged) spell attack/gi)].map(m => m[1][0].toUpperCase());
	return [...new Set(kinds)];
}

const beams = text => Object.keys(WORDS).some(word => new RegExp(`\\b${word} beams`).test(text));

/** The short codes for the filters: healing, light, summoning and others. */
function miscTags (spell, text) {
	const heals = text.replace(/temporary hit points|can't regain hit points|hit points equal to your hit point maximum/gi, "");
	const tests = {
		HL: /(?:regains?|restores?) (?:[^.]{0,60} )?hit points?|hit points? (?:maximum )?(?:and current hit points )?(?:increase|restored)|(?:to life|revives) with (?:1|all)\b[^.]{0,20} hit points?/i,
		THP: /temporary hit points/i,
		SGT: /that you can see|you can see/i,
		SCL: spell.level ? /$^/ : /\b(?:5th level|levels? 5)\b/i,
		TP: /\bteleport/i,
		LGT: /\b(?:bright|dim) light\b/i,
		OBJ: /\bobjects?\b/i,
		DFT: /difficult terrain/i,
		SMN: /\bstat block\b|you (?:conjure|summon)/i,
	};
	return Object.entries(tests).filter(([tag, test]) => test.test(tag === "HL" ? heals : text)).map(([tag]) => tag);
}

const areaTags = (spell, text) => {
	const areas = Object.entries(AREAS).filter(([name]) => new RegExp(`(?:foot|mile)[- ](?:[a-z-]+ ){0,3}${name}\\b`, "i").test(text)).map(([, tag]) => tag);
	return areas.length ? areas : [beams(text) ? "MT" : "ST"];
};

/** The conditions that the text gives. */
function conditionsOf (text) {
	return CONDITIONS.filter(name => new RegExp(`(?:be|is|are|becomes?|have the|has the|knocked|fall|falls|or|and) ${name}\\b`, "i").test(text));
}

/** Open5e has some tables in one line: "Table: Wind | Stage | Condition | |---|---| | 1 | Calm |". */
const unfolded = text => text.replace(/ (Table: [^|\n]+?) \|(?=.*\|-)/g, "\n$1\n|").replace(/\| (?=\|)/g, "|\n");

/** And one table has its rows in bold: "**01-04** Dragonborn **05-13** Dwarf, hill". */
const ROWS = /(?:\*\*[\d-]+\*\* [^*\n]+){3,}/;
const withRows = text => text.replace(
	ROWS, all => `\n| d100 | Result |\n${all.trim().replace(/\s*\*\*([\d-]+)\*\* ([^*]+)/g, (_, roll, result) => `| ${roll} | ${result.trim()} |\n`)}`
);

/** The text of the source, or the text of the second source where the first one has gaps. */
function textOf ({name, desc}, year) {
	const text = SPELL_TEXTS[year][name] || withRows(unfolded(desc));
	return [text, year === "2014" && SPELL_TABLES[name]].filter(Boolean).join("\n");
}

function spellOf (row, edition, mark) {
	const spell = {...row, desc: textOf(row, edition.year)};
	// The 2014 rules have the higher levels of a cantrip in its text.
	const inText = edition.year === "2014" && !spell.level && spell.higher_level;
	const text = inText ? `${spell.desc}\n\n${spell.higher_level}` : spell.desc;
	const all = `${text} ${inText ? "" : spell.higher_level}`;
	const saves = ABILITIES.filter(a => new RegExp(`\\b${a} (?:saving throw|save)`, "i").test(text));
	const damage = DAMAGE.filter(type => new RegExp(`\\d+(?:d\\d+)?[^.]{0,60}\\b${type}\\b[^.]{0,40}\\bdamage\\b`, "i").test(all));
	const made = {
		name: spell.name, source: edition.player, [edition.year === "2024" ? "srd52" : "srd"]: true,
		level: spell.level, school: SCHOOLS[spell.school],
		time: [timeOf(spell)], range: rangeOf(spell, text), components: componentsOf(spell), duration: [durationOf(spell)],
		...(spell.ritual ? {meta: {ritual: true}} : {}),
		entries: mark(entriesOf(text)), ...(inText ? {} : mark(higherLevels(spell, text, edition.year))), ...cantripDice(spell, all),
		...some("damageInflict", damage), ...some("savingThrow", saves), ...some("spellAttack", attacksOf(text)),
		...some("conditionInflict", conditionsOf(text)),
		...some("miscTags", miscTags(spell, all)), areaTags: areaTags(spell, all),
	};
	const {classes = spell.classes.map(key => capital(key.slice(edition.prefix.length))), ...more} = SPELL_CORRECTIONS[edition.year][spell.name] || {};
	return {...corrected(made, more), classes: {fromClassList: classes.map(name => ({name, source: edition.player}))}};
}

/** A correction with the value null takes the field away. */
const corrected = (made, more) => Object.fromEntries(Object.entries({...made, ...more}).filter(([, value]) => value !== null));

const capital = word => word[0].toUpperCase() + word.slice(1);

export const spellsOf = (edition, mark) => edition.rows("Spell").map(row => spellOf(row, edition, mark)).sort((a, b) => a.name.localeCompare(b.name, "en"));
