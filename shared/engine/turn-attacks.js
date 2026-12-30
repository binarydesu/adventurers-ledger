// The attack that a feature gives with a bonus action or a reaction, such as a riposte. The data has no field for it, so
// the module reads sentences of a fixed form and takes the values from the rows of the attacks. A text that is not
// clear gives no values: a missing value is better than a wrong one.
import {findForm} from "./feature-blocks.js";
import {isWeapon} from "./items.js";
import {fullDie} from "./natural-weapon-forms.js";
import {averageOf, withMod} from "./sheet/attacks.js";
import {sentences} from "./text-grants.js";
import {lc} from "../util.js";

const MAX_DEPTH = 8;
const MAX_SENTENCE = 600;

const ACTIONS = {bonus: /\bbonus action\b/, reaction: /\breaction\b/};
/** "one", "one additional", "another" */
const COUNT = "(?:an?|another|one|two|three|1|2|3)(?: (?:single|second|additional|extra|special|bonus|more|final))*";
const KIND = "(?:(?<kind>melee or ranged|ranged or melee|melee|ranged) )?";
/** What the character does. The sentence goes on after it, for example with the weapon. */
const FORMS = [
	// "make one unarmed strike"
	`make ${COUNT} (?<strike>unarmed (?:strikes?|attacks?))\\b(?! to (?:shove|grapple))`,
	// "make one bite attack"
	`make ${COUNT} (?<own>bite|claws?|horns?|gore|hoof|hooves|tail|talons?|slam|sting|tusks?|beak) attacks?\\b`,
	// "make the special attack twice"
	"make the (?<special>special attack)(?: twice)?\\b",
	// "make an opportunity attack"
	"make an (?<opportunity>opportunity attack)\\b",
	// "make one melee weapon attack", but not "make an attack action"
	`make ${COUNT} ${KIND}(?:weapon )?attacks?(?: rolls?)?\\b(?! (?:action|or damage))`,
	// "attack with a weapon"
	"attack (?=with an? )",
	// "use your reaction to attack that creature"
	"(?<=\\bto )attack (?:that|the) (?:creature|attacker|target)\\b",
].map(form => new RegExp(`\\b${form}`, "g"));
/** Before the attack: the character itself does it, and it is no condition. */
const YOU_CAN = /^.*\byou (?:can|may) (?!see\b|hear\b)([^;:]*)$/;
/** "As a bonus action, make one attack", without "you can" */
const COMMAND = /^(?:as (?:a|an|your) (?:bonus action|reaction), |(?:bonus action|reaction): )(?:you )?$/;
/** Such a word between "you can" and the attack: somebody else attacks, or it is a condition. */
const OF_ANOTHER = /\b(?:can|may|must|when|whenever|if|while|until|instead|rather|before|after|allow|let|command|direct|order|cause|force|compel|have|is|are|about|it|they|them)\b/;

/** "with a weapon", up to the words that say when or whom. */
const PHRASE_END = " (?:as|against|at|on|before|after|immediately|when|if|during|provided|to|for|later|in place) ";
const WITH = new RegExp(`\\b(?:with|using) ((?:(?!${PHRASE_END})[^.,;:()])+)`, "g");
/** What follows "with" and says nothing about the weapon. */
const NO_WEAPON = /^(?:(?:dis)?advantage|proficiency|(?:a|an|your|this|that|the same) (?:bonus action|reaction)|a [+-]?\d+ )/;
/** "a weapon you are holding", "a weapon that you're proficient with" */
const HELD = "(?: (?:that )?(?:you are|you're) (?:holding|wielding|proficient with))?";
/** "a weapon that has the light property" */
const PROPERTY = "(?: (?:that has|with) the (?<property>finesse|light|thrown|reach|heavy) property)?";
/** "a weapon", "a light melee weapon", "the melee weapon you are holding" */
const ANY_WEAPON = new RegExp(`^(?:an?|any|one|your|the) (?:(?<adjective>finesse|light|heavy|thrown) )?(?:(?<kind>melee|ranged) )?weapon${HELD}${PROPERTY}$`);
/** "a monk weapon or an unarmed strike", in both orders */
const WEAPON_OR_STRIKE = /^(?:an? (?:(?<kind>melee|ranged) )?(?<monk>monk )?weapon or (?:an )?unarmed strike|(?:an )?unarmed strike or an? (?<monk2>monk )?weapon)$/;
/** "with the same weapon", "with the opposite end of the weapon" */
const SAME_WEAPON = /^(?:the same|that|that same) weapon$|^the opposite (?<end>end) of (?:the|that|your) weapon$/;
/** "a weapon that has the heavy and reach properties" */
const LONG_WEAPON = /\bthe heavy and reach properties\b/;
/** In the text of an item: "with it", "with this magic weapon" */
const THIS_ITEM = /^(?:it|(?:this|the) (?:magic )?[a-z' -]{1,40})$/;
/** "your bite", "the second blade": the name of an attack or of a weapon */
const NAMED = new RegExp(`^(?:the|your|an?) (?:second )?(?<name>[a-z' -]{1,40}?)${HELD}$`);
const PROPERTY_CODES = {finesse: "F", light: "L", thrown: "T", reach: "R", heavy: "H"};

const DIE = "(?:an? )?(?<die>\\d{0,2}d\\d{1,3})\\b";
/** "The damage die for this attack is a d4", "the attack's damage die is a d4" */
const OWN_DIE = [
	`\\bdamage die (?:for|of) (?:this|that|the) (?:bonus |extra |additional )?attack (?:is|becomes) ${DIE}`,
	`\\b(?:this|that|the) (?:bonus |extra |additional )?attack's damage die (?:is|becomes) ${DIE}`,
].map(form => new RegExp(form));
/** A strike with fangs that are there for a time: "you can deal piercing damage equal to 1d6 + your Strength modifier". */
const STRIKE_DIE = new RegExp(`\\byou (?:can )?deals? (?:[a-z]+ )?damage equal to ${DIE} ?(?:\\+|plus) your strength modifier\\b`);
/** "and it deals bludgeoning damage", in the sentence with the die */
const OWN_TYPE = /\bdeals? (acid|bludgeoning|cold|fire|force|lightning|necrotic|piercing|poison|psychic|radiant|slashing|thunder) damage\b/;
/** Values that differ from the ones of the weapon in a way that the module does not read. */
const OTHER_WEAPON = /\b(?:different|other|another) weapon\b|\bother hand\b(?! is free)/;
const NOT_MORE = "(?!an? (?:extra|additional)|(?:its|the|your) (?:normal|usual|regular)|extra|additional)";
const OTHER_DAMAGE = new RegExp([
	"\\b(?:don't|do not|doesn't|does not|without) add(?:ing)?\\b[^.]*\\bmodifier\\b",
	`\\b(?:(?:attack|strike|weapon|it)s? (?:only )?deals?|you (?:can )?deal) ${NOT_MORE}[^.]*\\bdamage\\b`,
	"\\binstead of (?:its|the|your) (?:normal|usual) damage\\b",
	"\\bhalf (?:the |its )?(?:normal )?damage\\b",
	"\\bno damage\\b",
].join("|"));

const plain = text => sentences(text).map(line => lc(line).replace(/’/g, "'").replace(/\s+/g, " ")).filter(line => line.length <= MAX_SENTENCE);
const singular = name => lc(name).replace(/(?<=[a-z]{2})s$/, "");
const isSame = (a, b) => singular(a) === singular(b) || singular(a).endsWith(` ${singular(b)}`);

/** The texts of a row, each as its sentences. A block with a row of its own is not one of them. */
function textsOf (entries, others) {
	const texts = [];
	const walk = (node, depth) => {
		if (node == null || depth > MAX_DEPTH) return;
		if (typeof node === "string") return void texts.push(plain(node));
		if (Array.isArray(node)) return node.forEach(child => walk(child, depth));
		if (typeof node !== "object" || (node.name && others.has(lc(node.name).replace(/[.:]\s*$/, "")))) return;
		walk(node.entries ?? node.items ?? node.entry, depth + 1);
	};
	walk(entries, 0);
	return texts;
}

/** The words after "with" or "using" that name the weapon, or null when the sentence names none. */
function weaponWords (rest) {
	for (const [, words] of rest.matchAll(WITH)) {
		if (!NO_WEAPON.test(`${words} `)) return words.trim();
	}
	return null;
}

/** "When you hit with a light weapon, you can make another attack": the property of the first weapon counts for both. */
function sameProperty (before, attack) {
	const words = /\banother\b/.test(attack) ? weaponWords(before) : null;
	const {adjective, property} = ANY_WEAPON.exec(words || "")?.groups || {};
	return adjective || property ? words : null;
}

/** The words for the weapon of an attack. "The weapon" is the one from before, if the text says there what it is. */
function wordsOfWeapon (before, attack, after) {
	const words = weaponWords(after);
	return words && words !== "the weapon" ? words : sameProperty(before, attack) || words;
}

/** Whether the character itself makes the attack behind these words, and not only under a condition. */
function isOwnAttack (before) {
	const way = YOU_CAN.exec(before)?.[1];
	return way === undefined ? COMMAND.test(before) : !OF_ANOTHER.test(way);
}

/** The first attack of a sentence that the character makes: {kind, strike, special, words}, or null. */
function attackIn (line) {
	for (const form of FORMS) {
		const match = [...line.matchAll(form)].find(({index}) => isOwnAttack(line.slice(0, index)));
		if (!match) continue;
		const {kind, strike, own, opportunity, special} = match.groups || {};
		const [before, after] = [line.slice(0, match.index), line.slice(match.index + match[0].length)];
		return {
			kind: opportunity ? "melee" : kind || null,
			strike: Boolean(strike),
			special: Boolean(special),
			words: own ? `your ${own}` : wordsOfWeapon(before, match[0], after),
		};
	}
	return null;
}

/** Whether an attack is "melee" or "ranged". Every attack is of the kind "melee or ranged", and of no kind (null). */
const ofKind = kind => attack => {
	if (kind === "melee") return attack.reach != null;
	if (kind === "ranged") return attack.range != null;
	return true;
};
/** The unarmed strike, and natural weapons that count as one. */
const isStrike = attack => attack.unarmed || attack.asStrike;

/**
 * "Attack with a quarterstaff, a spear, or a weapon that has the heavy and reach properties", and later "with the same
 * weapon": only the weapons of this list, when there is one. A weapon with two ends is always one of a list, which can
 * stand in another sentence.
 */
function ofSameWeapon (weapons, words, line, {texts, namesOf, isWeaponName}) {
	const {end} = SAME_WEAPON.exec(words).groups;
	const wordsOf = text => text.split(/[^a-z']+/);
	const isList = LONG_WEAPON.test(line) || wordsOf(line).some(word => isWeaponName(word) || isWeaponName(singular(word)));
	if (!isList && !end) return weapons;
	const list = isList ? line : texts.flat().join(" ");
	const isInList = name => new RegExp(`\\b${name.replace(/[^a-z' -]/g, ".")}s?\\b`).test(list);
	const isLong = attack => ["H", "R"].every(code => attack.properties.includes(code));
	return weapons.filter(attack => namesOf(attack).some(isInList) || (LONG_WEAPON.test(list) && isLong(attack)));
}

/**
 * The attacks that a sentence allows. `known` has the attacks of the sheet, `namesOf(attack)` gives the names of its
 * weapon, and `isWeaponName` says whether a word is the name of a weapon in the data.
 */
function allowed ({kind, strike, words}, line, facts) {
	const {known, itemId, namesOf} = facts;
	const usual = known.filter(a => !a.isOption);
	// The unarmed strike comes first, because the first attack is the one that the row shows.
	if (strike) return words ? [] : [...usual.filter(a => a.unarmed), ...usual.filter(a => a.asStrike)];
	const fitting = usual.filter(ofKind(kind));
	if (!words) return fitting;

	const both = WEAPON_OR_STRIKE.exec(words)?.groups;
	if (both) {
		const onlyMonk = both.monk || both.monk2;
		return fitting.filter(ofKind(both.kind)).filter(a => isStrike(a) || !onlyMonk || a.monk);
	}
	const weapons = fitting.filter(a => !isStrike(a));
	const any = ANY_WEAPON.exec(words)?.groups;
	// In the text of an item, "the weapon" is this item.
	if (any && !(itemId && words.startsWith("the "))) {
		const code = PROPERTY_CODES[any.property || any.adjective];
		return weapons.filter(ofKind(any.kind)).filter(a => !code || a.properties.includes(code));
	}
	if (SAME_WEAPON.test(words)) return ofSameWeapon(weapons.filter(ofKind(kind || "melee")), words, line, facts);
	if (itemId && THIS_ITEM.test(words)) return weapons.filter(a => a.id === itemId);
	const name = NAMED.exec(words)?.groups.name;
	return name ? fitting.filter(a => [a.name, ...namesOf(a)].some(own => isSame(own, name))) : [];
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

/** The unarmed strikes with the die that the text gives them. A better die of the character stays. */
function strikesWithDie (strikes, {die}, type) {
	const isBetter = attack => averageOf(/^\d+d\d+/.exec(attack.damage)?.[0] || "1d1") > averageOf(die);
	return strikes.map(attack => (isBetter(attack) ? attack : withDie(attack, die, type)));
}

/** The attacks for the first attack of a text. `about` has its sentence and the two behind it, which can change the damage. */
function attacksFor (attack, about, row, facts) {
	const [line] = about;
	// The special attack is the one that the feature itself gives.
	if (attack.special) return facts.known.filter(a => a.isOption && a.feature === row.name);
	const typeIn = text => OWN_TYPE.exec(text)?.[1];
	const own = findForm(about, OWN_DIE);
	const ofBody = attack.strike && !own ? findForm(about, [STRIKE_DIE]) : null;
	if (ofBody) return strikesWithDie(facts.known.filter(a => a.unarmed), ofBody.groups, typeIn(ofBody[0]));
	const isUnclear = OTHER_WEAPON.test(line) || (!own && about.some(text => OTHER_DAMAGE.test(text)));
	if (isUnclear) return [];
	const found = allowed(attack, line, facts);
	return own ? found.map(a => withDie(a, own.groups.die, typeIn(own.input))) : found;
}

/** Whether a sentence is about this action: "You take a reaction and teleport. You can then make one melee attack." */
const isAbout = (action, line, lineBefore = "") => action.test(line) || (/^you can then make\b/.test(line) && action.test(lineBefore));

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

/** What `turnAttacks` needs to know: the attacks, and the names of their weapons. */
export function attackFacts (attacks, inventory, idx) {
	const items = new Map(inventory.map(({entry, item}) => [entry.id, item]));
	const baseName = item => lc(item.baseItem).split("|")[0];
	let names = null;
	return {
		// A weapon that only its own bonus action uses is no weapon for other features.
		known: attacks.filter(a => !a.action),
		namesOf: ({id}) => (items.has(id) ? [baseName(items.get(id)), lc(items.get(id).name)].filter(Boolean) : []),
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
