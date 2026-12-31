// The attacks of an NPC as fields, and the sentence of the stat block that they make. The 2014 and the 2024 rules write
// the sentence in different forms, so the fields have no form. `readAttack` takes only a sentence that `writeAttack` can
// write again with the same words. All other attacks stay free text, and no number changes.
import {DICE_LIMITS, parseDice} from "../dice.js";
import {DAMAGE_TYPES} from "../util.js";
import {ruleFor} from "../engine/rule-differences.js";

/** Melee or ranged, with a weapon or a spell, as in the tags of 5etools. The 2024 form does not name the weapon or spell. */
export const ATTACK_KINDS = ["mw", "rw", "mw,rw", "ms", "rs", "ms,rs"];
/** The score that an attack uses, for a sidekick whose scores rise. "none" is an attack that uses no score. */
export const ATTACK_SCORES = ["str", "dex", "con", "int", "wis", "cha", "none"];
export const MAX_DAMAGE = 3;
export const RANGE_RE = /^\d{1,4}(\/\d{1,4})?$/;
const TARGET = "one target"; // what the 2014 form says without another text

const isNumber = dice => /^\d+$/.test(dice);

/** Dice in the form of the books, "2d6 + 3". Null for a text that is no dice and no number. */
export function tidyDice (text) {
	const dice = String(text).trim().toLowerCase().replace(/−/g, "-").replace(/\s*([+-])\s*/g, " $1 ").trim();
	if (isNumber(dice)) return Number(dice) <= DICE_LIMITS.maxConstant ? String(Number(dice)) : null;
	if (/[+-] *([+-]|$)/.test(dice)) return null; // parseDice does not mind a sign too many
	try {
		return parseDice(dice).some(x => x.type === "dice") ? dice : null;
	} catch {
		return null;
	}
}

/** The average of dice with its fraction. Throws for a text that is no dice. */
export const unroundedAverage = dice => parseDice(dice).reduce((sum, x) => sum + x.sign * (x.type === "dice" ? x.count * (x.faces + 1) / 2 : x.value), 0);

/** The average of dice as the books write it. */
export const average = dice => Math.max(0, Math.floor(unroundedAverage(dice)));

/** The text behind the damage: a new sentence, or the rest of the same one. */
function joined (sentence, extra) {
	if (!extra) return `${sentence}.`;
	if (/^[,;:.]/.test(extra)) return sentence + extra;
	return /^[a-z(]/.test(extra) ? `${sentence} ${extra}` : `${sentence}. ${extra}`;
}

/** One part of the damage, such as "5 ({@damage 1d6 + 2}) Piercing damage". The type has a capital letter since 2024. */
function damagePart ({dice, type}, old) {
	const amount = isNumber(dice) ? dice : `${average(dice)} ({@damage ${dice}})`;
	if (!type) return `${amount} damage`;
	return `${amount} ${old ? type : type[0].toUpperCase() + type.slice(1)} damage`;
}

/** The entries of an attack for a stat block of these rules. */
export function writeAttack ({kind, toHit, reach, range, target, damage, extra}, ruleset) {
	const old = ruleFor(ruleset, "attackText") === "long";
	const far = [reach != null && `reach ${reach} ft.`, range && `range ${range} ft.`].filter(Boolean).join(" or ");
	const who = target || (old ? TARGET : "");
	const head = old ? `{@atk ${kind}} {@hit ${toHit}} to hit` : `{@atkr ${kind.replace(/[ws]/g, "")}} {@hit ${toHit}}`;
	const where = [head, far, who].filter(Boolean).join(", ");
	const hits = damage.map(part => damagePart(part, old)).join(" plus ");
	const [first = "", ...more] = extra;
	const inline = typeof first === "string" ? first : "";
	return [`${where}${where.endsWith(".") ? "" : "."} {@h}${hits ? joined(hits, inline) : inline}`, ...(inline || first === "" ? more : [first, ...more])];
}

const HEAD_RE = /^\{@(atkr?) ([mrws,]+)\} \{@hit \+?(-?\d+)\}(?: to hit)?(?:, reach (\d+) ft\.?)?(?:,? (?:or |and )?ranged? (\d+(?:\/\d+)?) ft\.?)?(?:, ([^{}.]+|[^.]*\{@condition [^.]+))?\.? \{@h\}/;
const DAMAGE_RE = /^(?:,? (?:plus|and) )?(\d+)(?: \(\{@damage ([^{}|]+)\}\))?(?: ([A-Za-z]+))? damage(?=[^a-z]|$)/;

/** What two ways to write the same sentence have in common. */
const plain = text => text
	.replace(/\s+/g, " ")
	.replace(/\{@(damage|hit) ([^{}|]*)\}/g, (m, tag, x) => `{@${tag} ${x.replace(/[\s+]*([+-]) */g, "$1").replace(/^\+/, "")}}`)
	.replace(/\branged (?=\d)/, "range ").replace(/ ft\./g, " ft").replace(/ ft,? (?:or|and) range /, " ft or range ")
	.replace(/,? (?:plus|and) (?=\d+ (?:\(\{@damage|[A-Za-z]+ damage))/g, " plus ")
	.replace(/^(\{@atkr [^}]+\} \{@hit [^}]+\}) to hit/, "$1").replace(/([.]) *$/, "$1").trim().toLowerCase();

/** The fields of an attack from the entries of a stat block, or null when they do not fit. */
export function readAttack (entries) {
	const [first, ...more] = Array.isArray(entries) ? entries : [];
	if (typeof first !== "string") return null;
	const text = first.replace(/\s+/g, " ").trim();
	const head = HEAD_RE.exec(text);
	if (!head) return null;
	const [all, tag, code, toHit, reach, range, target] = head;
	const kind = tag === "atk" ? code : code.split(",").map(x => `${x}w`).join(",");
	if (!ATTACK_KINDS.includes(kind)) return null;
	let rest = text.slice(all.length);
	const damage = [];
	while (damage.length < MAX_DAMAGE) {
		const m = DAMAGE_RE.exec(rest);
		const type = (m?.[3] || "").toLowerCase();
		const dice = m && tidyDice(m[2] || m[1]);
		if (!dice || (type && !DAMAGE_TYPES.includes(type))) break;
		damage.push({dice, type});
		rest = rest.slice(m[0].length);
	}
	const tail = rest.trim();
	const attack = {
		kind,
		toHit: Number(toHit),
		reach: reach ? Number(reach) : null,
		range: range || null,
		target: !target || target === TARGET ? "" : target.trim(),
		damage,
		extra: [damage.length ? tail.replace(/^\.\s*(?=[^a-z(,;:.\s])|^\.$/, "") : tail, ...more],
	};
	if (attack.extra.length === 1 && !attack.extra[0]) attack.extra = [];
	const same = writeAttack(attack, tag === "atk" ? "2014" : "2024");
	return plain(same[0]) === plain(text) ? attack : null;
}
