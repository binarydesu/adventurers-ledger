// The attack that a feature gives with a bonus action or a reaction, such as a riposte. The data has no field for it, so
// the module reads sentences of a fixed form and takes the values from the rows of the attacks. A text that is not
// clear gives no values: a missing value is better than a wrong one.
import {attackIn} from "./attack-sentence.js";
import {allowedAttacks} from "./attack-weapon.js";
import {averageOf, withMod} from "./damage-text.js";
import {DIE as PLAIN_DIE, TYPES} from "./damage-words.js";
import {ABILITY} from "./ability-words.js";
import {blocksOf, findForm, READING} from "./feature-text.js";
import {isMagicWeapon, isWeapon, propertyCodes} from "./items.js";
import {fullDie} from "./level-dice.js";
import {lc} from "../util.js";

/** "While electrified, the target takes 1d4 lightning damage at the start of each of its turns": not the damage of the attack. */
const LATER_DAMAGE = /\bat the (?:start|end) of (?:each of )?(?:its|their|your|the)\b/;

const ACTIONS = {bonus: /\bbonus action\b/, reaction: /\breaction\b/};

const DIE = `(?:an? )?${PLAIN_DIE}\\b`;
/** "The damage die for this attack is a d4", "the attack's damage die is a d4" */
const OWN_DIE = [
	`\\bdamage die (?:for|of) (?:this|that|the) (?:bonus |extra |additional )?attack (?:is|becomes) ${DIE}`,
	`\\b(?:this|that|the) (?:bonus |extra |additional )?attack's damage die (?:is|becomes) ${DIE}`,
].map(form => new RegExp(form));
/** A strike with fangs that are there for a time: "you can deal piercing damage equal to 1d6 + your Strength modifier". */
const STRIKE_DIE = [
	`\\byou (?:can )?deals? (?:[a-z]+ )?damage equal to ${DIE} ?(?:\\+|plus) your strength modifier\\b`,
	// "On a hit, you can roll 1d8 in place of the normal damage of your unarmed strike"
	`\\byou (?:can|may) (?:roll|use) ${DIE} in place of (?:the )?normal damage\\b`,
].map(form => new RegExp(form));
/** "and it deals bludgeoning damage", in the sentence with the die */
const OWN_TYPE = new RegExp(`\\bdeals? (${TYPES}) damage\\b`);
/** Values that differ from the ones of the weapon in a way that the module does not read. */
const OTHER_WEAPON = /\b(?:different|other|another) weapon\b|\bother hand\b(?! is free)/;
/** Not "one extra die of damage", "its normal damage", or "before the attack deals damage" */
const NOT_MORE = "(?!(?:an?|one) (?:extra|additional|bonus)|(?:its|the|your) (?:normal|usual|regular)|extra|additional|bonus|damage\\b(?! equal))";
const OTHER_DAMAGE = new RegExp([
	`\\b(?:(?:attack|strike|weapon|it)s? (?:only )?deals?|you (?:can )?deal) ${NOT_MORE}[^.]*\\bdamage\\b`,
	// "The beam deals 1d6 radiant damage", "the creature takes damage equal to 2d10"
	`\\bthe [a-z' -]{1,40} (?:deals?|takes?) ${NOT_MORE}[^.]*\\d*d\\d`,
	// "use Dexterity for these unarmed strikes, which deal 1d4 bludgeoning damage"
	"\\bstrikes?,? (?:which|that) deals? [^.]*\\d*d\\d",
	"\\binstead of (?:its|the|your) (?:normal|usual) damage\\b",
	"\\binstead of (?:rolling|dealing) damage\\b",
	// "dealing poison damage equal to your level"
	"\\bdealing [a-z]+ damage equal to your\\b",
	"\\binstead of (?:adding )?(?:your|the) ability modifier\\b",
	// "This attack uses your Charisma modifier for the attack and damage roll"
	`\\buses? your (?:${ABILITY})(?: modifier)? for (?:the|its|this) attack\\b`,
	"\\bdouble the\\b",
	"\\bhalf (?:the |its )?(?:normal )?damage\\b",
	"\\bno damage\\b",
].join("|"));

/** "You don't add your ability modifier to the damage of the bonus attack." */
const NO_ABILITY = /\b(?:don't|do not|doesn't|does not|without) add(?:ing)?\b[^.]*\bmodifier\b[^.]*\bdamage\b/;
/** "Make an attack with it", "with this weapon": the weapon of the feature itself, if it gives one */
const OWN_WEAPON = /^(?:it|them|(?:this|the) weapon)$/;
const NO_HIT = new RegExp([
	// "You must use the Grapple option", "choosing an option other than Damage"
	"\\b(?:grapple|shove) option\\b", "\\boption other than (?:the )?damage\\b",
	// "If your roll is higher, the attack misses": the roll only stops an attack.
	"\\b(?:higher|exceeds?|greater|beats?|equal to or)\\b[^.]*\\b(?:attack|it|spell) "
		+ "(?:automatically )?(?:misses|is (?:deflected|parried|negated|blocked)|has no effect|fails)\\b",
	// "If you succeed, the spell has no effect", "make a weapon attack against the projectile"
	"\\bthe spell has no effect\\b", "\\battacks? (?:roll )?(?:with [a-z' ]{1,40} )?against the (?:[a-z]+'s )?(?:spell|projectile|missile)\\b",
].join("|"));
/** "without using your reaction", "instead of using your bonus action", "no reaction required": the attack takes no such action. */
const NOT_USED = /\b(?:without|instead of) (?:using|taking|spending|expending) (?:a|your) (?:reaction|bonus action)\b|\bno (?:reaction|bonus action) (?:is )?required\b/g;
/** The text gives the strike a die in words that no form knows: "Your unarmed strikes deal a d6", "a d6 in place of" */
const UNREAD_DIE = new RegExp([
	"\\bunarmed strikes?\\b[^.]*\\b(?:deals?|damage)\\b[^.]*\\d*d\\d",
	// "Your unarmed strike uses a d4 for damage", "unarmed strikes use the following damage dice", "deal damage equal to your Song Die"
	"\\bunarmed strikes? uses? (?:an? \\d*d\\d|the following damage dice)", "\\bunarmed strikes? deals? damage equal to [^.]*\\bdie\\b",
	"\\d*d\\d[^.]*\\b(?:in place of|instead of) (?:the |your )?(?:normal |usual )?(?:damage|unarmed)",
].join("|"));
/** "That extra attack must be made with a light weapon" */
const MUST_USE = /\b(?:attack|it) must be made with (?<words>an? [a-z' -]{1,60}weapon)\b/;
/** "Melee attacks made in this way must be done using a weapon with the finesse property": the ranged ones stay free. */
const MELEE_MUST_USE = /\bmelee attacks (?:made )?(?:in )?this way must be (?:done|made) (?:using|with) (?<words>an? [a-z' -]{1,60}?)(?=[.,;]|$)/;
/** A sentence behind the action that makes the attack: "If you do, make one attack", "Make one melee attack against it." */
const GOES_ON = /^(?:(?:if|when) (?:you do|(?:the|that|this) (?:triggering )?attack misses(?: you)?), )?(?:then )?(?:you can (?:then |also |immediately )?)?make\b/;
/** The sentence before is about the action of another creature, or this one is about a later attack. */
const OF_ANOTHER_ACTION = /\b(?:its|their|his|her) (?:reaction|bonus action)\b/;
const LATER = /\battack action\b|\bnext\b|\bfor the duration\b/;

/** The texts of a row, each as its sentences. A block with a row of its own is not one of them. */
function textsOf (entries, others) {
	const hasOwnRow = ({name}) => name && others.has(lc(name).replace(/[.:]\s*$/, ""));
	return blocksOf("", entries, READING.turns, hasOwnRow).flatMap(block => block.texts);
}

/** The attack with another die, and with another damage type where the text gives one. */
function withDie (attack, die, type) {
	const full = fullDie(die);
	// The unarmed strike without a die has only a number.
	const damage = attack.unarmed ? withMod(full, attack.bonus) : attack.damage?.replace(/^\d+d\d+/, full);
	return {
		...attack,
		damage,
		damageType: type || attack.damageType,
		versatile: null,
		thrownDamage: null,
	};
}

/** The attack without the ability modifier on the damage. A negative modifier stays. `damageAbility` is null for none. */
function withoutAbility (attack, mod) {
	const {ability, damageAbility = ability} = attack;
	const [, die, bonus = 0] = /^(\d+d\d+)([+-]\d+)?$/.exec(attack.damage || "") || [];
	if (!die) return attack.unarmed ? {...attack, damage: "1", damageAbility: null} : attack;
	const added = Math.max(0, mod[damageAbility] || 0);
	return {...attack, damage: withMod(die, Number(bonus) - added), ...(added ? {damageAbility: null} : {}), versatile: null, thrownDamage: null};
}

/** The unarmed strikes with the die that the text gives them. A better die of the character stays. */
function strikesWithDie (strikes, {die}, type) {
	const isBetter = attack => averageOf(/^\d+d\d+/.exec(attack.damage)?.[0] || "1d1") > averageOf(die);
	return strikes.map(attack => (isBetter(attack) ? attack : withDie(attack, die, type)));
}

/** The attacks without the melee weapons that the text does not allow. `words` name the ones that it allows, if it has a limit. */
function withMeleeLimit (attacks, words, facts) {
	if (!words) return attacks;
	const fitting = allowedAttacks({line: "", kind: "melee", words}, facts);
	return attacks.filter(attack => attack.reach == null || fitting.includes(attack));
}

/** The attacks for the first attack of a text. `about` has its sentence and the two behind it, which can change the damage. */
function attacksFor (attack, about, row, facts) {
	// The special attack is the one that the feature itself gives.
	if (attack.special) return facts.known.filter(a => a.isOption && a.feature === row.name);
	const typeIn = text => OWN_TYPE.exec(text)?.[1];
	const own = findForm(about, OWN_DIE);
	const ofBody = attack.strike && !own ? findForm(about, STRIKE_DIE) : null;
	if (ofBody) return strikesWithDie(facts.known.filter(a => a.unarmed), ofBody.groups, typeIn(ofBody[0]));
	if (about.some(text => NO_HIT.test(text))) return [];
	const isUnclear = OTHER_WEAPON.test(attack.line) || (!own && about.some(text => OTHER_DAMAGE.test(text) && !LATER_DAMAGE.test(text)));
	if (isUnclear) return [];
	const must = findForm(about, [MUST_USE])?.groups.words;
	const ofFeature = OWN_WEAPON.test(attack.words) ? facts.known.filter(a => a.feature === row.name) : [];
	const allowed = ofFeature.length ? ofFeature : allowedAttacks({...attack, words: must || attack.words}, facts);
	const found = withMeleeLimit(allowed, findForm(about, [MELEE_MUST_USE])?.groups.words, facts);
	const withOwnDie = own ? found.map(a => withDie(a, own.groups.die, typeIn(own.input))) : found;
	const hasDie = attack => /d\d/.test(attack.damage || "");
	const isUnread = facts.texts.flat().some(text => UNREAD_DIE.test(text));
	const values = about.some(text => NO_ABILITY.test(text)) ? withOwnDie.map(a => withoutAbility(a, facts.mod)) : withOwnDie;
	return isUnread && !own ? values.filter(a => !(a.unarmed || a.asStrike) || hasDie(a)) : values;
}

/** Whether a sentence is about this action: "You take a reaction and teleport. You can then make one melee attack." */
function isAbout (action, sentence, before = "") {
	const [line, lineBefore] = [sentence, before].map(text => text.replace(NOT_USED, ""));
	if (action.test(line)) return true;
	return action.test(lineBefore) && !OF_ANOTHER_ACTION.test(lineBefore) && GOES_ON.test(line) && !LATER.test(line);
}

/**
 * The attacks that a row of the action list allows, with the values for this row. Without a clear text it is an empty
 * list. `others` has the names of the parts of the feature that have rows of their own.
 */
export function turnAttacks (row, facts, others = new Set()) {
	const action = ACTIONS[row.type];
	if (!action || row.spell || row.manual) return [];
	const texts = textsOf(row.entries, others);
	for (const lines of texts) {
		for (const [i, line] of lines.entries()) {
			const attack = isAbout(action, line, lines[i - 1]) ? attackIn(line) : null;
			if (attack) return attacksFor(attack, lines.slice(i, i + 3), row, {...facts, texts, itemId: row.itemId});
		}
	}
	return [];
}

/** What `turnAttacks` needs to know: the attacks, the ability modifiers, the rules, and the names of the weapons. */
export function attackFacts (attacks, inventory, idx, {mod, ruleset}) {
	const items = new Map(inventory.map(({entry, item}) => [entry.id, item]));
	const baseName = item => lc(item.baseItem).split("|")[0];
	const isFirearm = item => Boolean(item.firearm) || propertyCodes(item).includes("AF");
	const namesOf = item => [baseName(item), lc(item.name), ...(isFirearm(item) ? ["firearm"] : [])].filter(Boolean);
	let names = null;
	return {
		// A weapon that only its own bonus action uses is no weapon for other features.
		known: attacks.filter(a => !a.action),
		mod,
		ruleset,
		namesOf: ({id}) => (items.has(id) ? namesOf(items.get(id)) : []),
		isMagic: ({id}) => items.has(id) && isMagicWeapon(items.get(id)),
		isSimple: ({id}) => items.get(id)?.weaponCategory === "simple",
		isWeaponName: word => (names ||= new Set([...idx.baseitems.values()].filter(isWeapon).map(item => lc(item.name)))).has(word),
	};
}

/**
 * The part of a row that shows its attack: {attack, attackWith}. `attackWith` has the weapons of which the player picks one,
 * as [{id, name, when?}], and it is there only for more than one. `picked` is the id of the attack that the player took.
 */
export function rowAttack (row, options, picked) {
	const used = options.find(a => a.id === picked) || options[0];
	if (!used) return {};
	const {inRow: _inRow, ...values} = used;
	return {
		attack: {...values, id: row.id, name: row.name, offhand: null, with: {id: used.id, name: used.name}},
		...(options.length > 1 ? {attackWith: options.map(({id, name, when}) => ({id, name, ...(when ? {when} : {})}))} : {}),
	};
}
