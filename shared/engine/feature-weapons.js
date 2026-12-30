// The attacks that a feature creates and that no item of the inventory has: a blade of psychic energy, the weapon of an
// armor model, claws during a rage, a bolt of light. They stand only in the text. The module reads sentences of a fixed
// form, like natural-weapons.js, and never the name of a feature. The data is untrusted, so the walk has limits.
import {cellValue} from "./class-dice.js";
import {attackAction} from "./attack-action.js";
import {hasCondition, timeOf} from "./attack-time.js";
import {dieAtLevel, laterParagraphs} from "./natural-weapon-forms.js";
import {ABILITIES, DAMAGE_TYPES, stripTags, lc} from "../util.js";
import {sentences} from "./text-grants.js";

const MAX_DEPTH = 6;
const MAX_NAME = 80;
const MAX_WEAPONS = 12;
/** A longer sentence has no known form. */
const MAX_SENTENCE = 400;

const TYPE = `(?<type>${DAMAGE_TYPES.join("|")})`;
const DIE = "(?<die>\\d{0,2}d\\d{1,3})";
const ABILITY = "(?<ability>strength|dexterity|constitution|intelligence|wisdom|charisma)";

// "It counts as a simple melee weapon for you", "This magic blade is a simple melee weapon with the finesse property."
const KIND = /\b(?:counts? as|considered|is|are|as) an? (?<category>simple|martial) (?<reach>melee|ranged) weapons?\b/i;
const DAMAGE = [
	new RegExp(`\\b(?:deals?|does|dealing) ${DIE} ${TYPE} damage\\b`, "i"),
	new RegExp(`\\bdeals? ${TYPE} damage equal to ${DIE} (?:\\+|plus) (?:the ability|your [a-z ]{1,40}) modifier\\b`, "i"),
];
/** "You can add your Intelligence modifier, instead of Strength or Dexterity, to the attack and damage rolls." */
const OWN_ABILITY = [
	new RegExp(`\\byou (?<can>can )?(?:add|use) your ${ABILITY} modifier\\b[^.]{0,80}\\b(?:attack and damage|attack rolls and damage) rolls\\b`, "i"),
];
const IS_PROFICIENT = /\b(?:with which you are|you are|you're|you have) proficien(?:t|cy)\b|\bweapon for you\b|\bfor you, /i;
const PROPERTIES = new Map([["finesse", "F"], ["light", "L"], ["thrown", "T"], ["reach", "R"], ["heavy", "H"], ["two-handed", "2H"]]);
const PROPERTY = `(?:${[...PROPERTIES.keys()].join("|")})\\b(?: \\([^)]{1,30}\\))?`;
const HAS_PROPERTIES = new RegExp(`\\b(?:with|has|have|and) the (${PROPERTY}(?:(?:, and |, | and )${PROPERTY}){0,5}),? (?:propert(?:y|ies)|traits?)\\b`, "i");
const RANGE = [
	/\bnormal range of (\d{1,4}) feet(?:[^.]{0,20}\blong range of (\d{1,4}) feet)?/i,
	/\brange (?:of )?(\d{1,4})\/(\d{1,4})\b/i,
	/\bthrown \((?:range )?(\d{1,4})\/(\d{1,4})/i,
];

// "The special attack is a ranged spell attack with a range of 30 feet."
const SPECIAL = /\bspecial attack is an? (?<reach>melee|ranged) (?<kind>spell|weapon) attack with an? (?:range|reach) of (?<feet>\d{1,3}) feet\b/i;
const SPECIAL_ABILITY = new RegExp(`\\byou (?<can>can )?add your ${ABILITY} modifier to (?:its|the) attack and damage rolls\\b`, "i");
const SPECIAL_DAMAGE = new RegExp(`\\bits damage is ${TYPE}, and its damage die is an? ${DIE}\\b`, "i");
const GROWS_WITH_CLASS = /\bthis die changes as you gain [a-z]+ levels, as shown in the ([a-z ]{1,40}) column\b/i;

// "The unarmed strikes you make with the arms can use your Wisdom modifier in place of …, and their damage type is force."
const LIMBS = new RegExp(
	`\\bunarmed strikes you make with (?:the|these|your) [a-z' ]{1,40} (?<can>can )?use your ${ABILITY} modifier`
	+ ` in place of your strength or dexterity modifier for the attack and damage rolls, and their damage type is ${TYPE}\\b`, "i",
);
const LONGER_REACH = /\byour reach for it is (\d{1,2}) feet greater than normal\b/i;

// "When you deal damage with an Unarmed Strike, you can deal Bludgeoning damage equal to a roll of your … die plus …"
const STRIKE_DIE = "(?:(?<die>\\d{1,2}d\\d{1,3})|(?:a roll of |one roll of )?your (?<column>[a-z' ]{1,40}?) die)";
const STRIKE_ABILITY = "your (?<ability>strength|dexterity)(?<both> or dexterity)? modifier";
const STRIKE_TYPE = `(?:${TYPE} )?`;
const WITH_STRIKE = "^(?:if|when(?:ever)?) you (?:deal damage|hit) (?:(?:a|the) (?:target|creature) )?with (?:an|your) unarmed strikes?(?: and deal damage)?,"
	+ " you (?:can )?deal ";
/** "…, instead of the normal damage", or the end of the sentence. */
const NOT_NORMAL = "(?:,? instead of (?:the )?(?:strike's |bludgeoning )?normal damage\\b|(?=\\.))";
const BETTER_STRIKES = [
	`${WITH_STRIKE}${STRIKE_TYPE}damage equal to ${STRIKE_DIE} (?:\\+|plus) ${STRIKE_ABILITY}${NOT_NORMAL}`,
	`${WITH_STRIKE}${STRIKE_DIE} (?:\\+|plus) ${STRIKE_ABILITY} ${STRIKE_TYPE}damage${NOT_NORMAL}`,
	`^your unarmed strikes? (?:can )?deals? ${STRIKE_TYPE}damage equal to ${STRIKE_DIE} (?:\\+|plus) ${STRIKE_ABILITY}(?: on (?:a )?hit)?(?:\\.|, and )`,
	`^your unarmed strikes? (?:can )?deals? (?<die>\\d{1,2}d\\d{1,3})(?: (?:\\+|plus) ${STRIKE_ABILITY})? ${TYPE} damage(?: on a hit)?(?:\\.|,? and )`,
	"^your unarmed strikes? uses? an? (?<die>\\d{0,2}d\\d{1,3}) for damage\\b",
	`^your damage (?:for|with) (?:an|your) unarmed strikes? is (?<die>\\d{1,2}d\\d{1,3}) ${TYPE} damage\\b`,
	"^the damage die (?:of|for) your unarmed strikes? (?:is|becomes) an? (?<die>\\d{0,2}d\\d{1,3})(?:\\.|$)",
	`^you can (?:roll|use) (?:an? )?(?:(?<die>\\d{0,2}d\\d{1,3})|your (?<column>[a-z' ]{1,40}?) die)`
		+ ` in place of the normal damage (?:of|for) your unarmed strikes?\\b`,
].map(form => new RegExp(form, "i"));

/** "If you aren't wielding any weapons or a shield when you make the attack roll, the d6 becomes a d8." */
const EMPTY_HANDS = /^if you (?:aren't|are not) (?:holding|wielding) any weapons or a shield when you make the attack roll, the d\d{1,3} becomes an? (?<die>d\d{1,3})\b/i;
const WITH_DEXTERITY = /\b(?:use|using) (?:your )?dexterity (?:modifier )?(?:instead of|in place of) (?:your )?strength (?:modifier )?for the attack and damage rolls of your unarmed strikes?\b/i;

/** A block with such a name describes the weapon of the feature around it. */
const PLAIN_NAME = /^(?:statistics?|stats|offen[sc]e|attacks?|weapons?|damage|melee|ranged|propert(?:y|ies)|traits?|activation|range)$/i;
/** The player took one of these options for good, and the text does not say which. */
const PICK = /\b(?:choose|choice of) (?:one|two|an?)\b|\bone of the following\b/i;
/** The player can choose again and again, so all options count. */
const PICK_AGAIN = /\b(?:each|every) time\b|\bwhenever\b/i;
/** Somebody else attacks. */
const OF_ANOTHER = /\b(?:your|the) (?:companion|familiar|dragon|beast|pet|construct|servant|turret|creature|homunculus)(?:'s)? (?:is|has|gains?|can|makes?|deals?)\b/i;

const plain = text => sentences(text).map(line => line.replace(/’/g, "'")).filter(line => line.length <= MAX_SENTENCE);
const abilityOf = word => ABILITIES.find(ability => lc(word).startsWith(ability)) || null;
const find = (lines, exprs) => {
	for (const line of lines) for (const expr of exprs) if (expr.test(line)) return expr.exec(line);
	return null;
};
const dieOf = die => (/^d/i.test(die) ? `1${die}` : die);

/**
 * The blocks of a text: [{name, lines, above, items}]. A block without a name belongs to the one around it. `above` has
 * the sentences before the block, and `items` the references to items in it.
 */
function blocksOf (name, entries) {
	const blocks = [];
	const walk = (node, block, depth) => {
		if (node == null || depth > MAX_DEPTH || blocks.length > 40) return;
		if (typeof node === "string") return void block.lines.push(...plain(node));
		if (Array.isArray(node)) return node.forEach(child => walk(child, block, depth));
		if (typeof node !== "object") return;
		if (node.type === "statblock") return void (node.tag === "item" && block.items.push(node));
		if (![undefined, "entries", "section", "list", "item", "options"].includes(node.type)) return;
		let inner = block;
		if (typeof node.name === "string" && node.name && node.type !== "list") {
			const own = stripTags(node.name).replace(/\s*[.:]\s*$/, "");
			inner = {name: PLAIN_NAME.test(own) ? block.name : own, lines: [], above: [...block.above, ...block.lines], items: []};
			blocks.push(inner);
		}
		walk(node.entries ?? node.items ?? node.entry, inner, depth + 1);
	};
	const own = {name, lines: [], above: [], items: []};
	blocks.push(own);
	walk(entries, own, 0);
	return blocks;
}

const readAbility = (lines, exprs = OWN_ABILITY) => {
	const {ability, can} = find(lines, exprs)?.groups || {};
	return ability ? {ability: abilityOf(ability), optional: Boolean(can)} : null;
};

/** The sentences of a block up to the one that has a form of `exprs`, with the sentences above it. */
const until = ({lines, above}, exprs) => [...above, ...lines.slice(0, lines.findIndex(line => exprs.some(expr => expr.test(line))) + 1)];

/** The sentences that say how the character gets the weapon of a block. */
const wordsBefore = (block, {special, limbs}) => {
	if (special) return until(block, [SPECIAL]);
	return until(block, limbs ? [LIMBS] : DAMAGE);
};

/** The weapon of a block as an item of the data, with the ability that its text gives, or null. */
function readWeapon ({name, lines, above}, shared) {
	const all = [...above, ...lines];
	const kind = find(lines, [KIND]) || find(above, [KIND]);
	const damage = kind && find(lines, DAMAGE)?.groups;
	if (!damage) return null;
	const words = HAS_PROPERTIES.exec(lines.join(" "))?.[1] || "";
	const property = [...PROPERTIES].filter(([word]) => new RegExp(`\\b${word}\\b`, "i").test(words)).map(([, code]) => code);
	const isLong = /\breach of 10 feet\b/i.test(lines.join(" ")) && !property.includes("R");
	const range = find(lines, RANGE);
	const {category, reach} = kind.groups;
	return {
		item: {
			name, type: lc(reach) === "ranged" ? "R" : "M", weaponCategory: lc(category), dmg1: dieOf(damage.die), dmgType: lc(damage.type),
			property: [...property, ...(isLong ? ["R"] : [])], ...(range ? {range: range[2] ? `${range[1]}/${range[2]}` : range[1]} : {}),
		},
		own: readAbility(all) || shared,
		proficient: IS_PROFICIENT.test(all.join(" ")),
	};
}

function readSpecial ({name, lines}) {
	const [special, damage] = [find(lines, [SPECIAL])?.groups, find(lines, [SPECIAL_DAMAGE])?.groups];
	const own = readAbility(lines, [SPECIAL_ABILITY]);
	if (!special || !damage || !own) return null;
	return {
		special: {
			name, ability: own.ability, die: dieOf(damage.die), type: lc(damage.type), column: find(lines, [GROWS_WITH_CLASS])?.[1] || null,
			isRanged: lc(special.reach) === "ranged", isSpell: lc(special.kind) === "spell", feet: Number(special.feet),
		},
	};
}

function readLimbs ({name, lines}) {
	const limbs = find(lines, [LIMBS])?.groups;
	if (!limbs) return null;
	return {limbs: {name, ability: abilityOf(limbs.ability), type: lc(limbs.type), reach: Number(find(lines, [LONGER_REACH])?.[1] || 0)}};
}

/** The weapon that a text shows as the entry of an item. The text says that the character attacks with it. */
function itemWeapon ({items, lines}, findItem) {
	if (!/\bmake (?:the|an) attack with\b/i.test(lines.join(" "))) return null;
	const item = items.map(({name, source}) => findItem(name, source)).find(it => it?.dmg1 && it.weaponCategory);
	return item ? {item, own: null, proficient: false, known: true} : null;
}

/** The ability for a weapon can stand in the feature that has the weapon as an option: "When you attack with that weapon, …" */
function sharedAbility ({classKey, feature}, named) {
	if (!feature?.nested || !classKey) return null;
	const isParent = n => n.classKey === classKey && !n.feature?.nested && /special weapon/i.test(JSON.stringify(n.entries ?? ""));
	const parent = named.find(isParent);
	return parent ? readAbility(blocksOf(parent.name, parent.entries).flatMap(b => b.lines)) : null;
}

/**
 * The attacks that the texts of the named features give: [{feature, classKey, …}] with one of these:
 * - `item`: a weapon in the form of the data, with `own` {ability, optional} or null, `proficient`, and `known` for an
 *   entry of the data
 * - `special`: an attack that is no weapon
 * - `limbs`: unarmed strikes in another form
 * A weapon that exists only for a time counts, and `when` says for which one (attack-time.js). `action` is there when only a
 * bonus action or a reaction makes the attack. `findItem(name, source)` gives an entry of the data.
 */
export function featureWeapons (named, findItem) {
	const found = [];
	const seen = new Set();
	for (const one of named) {
		if (!Array.isArray(one.entries)) continue;
		const shared = sharedAbility(one, named);
		for (const block of blocksOf(one.name, one.entries)) {
			const isOption = block.above.some(line => PICK.test(line)) && !block.above.some(line => PICK_AGAIN.test(line));
			if (isOption || OF_ANOTHER.test(block.lines.join(" "))) continue;
			const weapon = itemWeapon(block, findItem) || readSpecial(block) || readLimbs(block) || readWeapon(block, shared);
			const name = String((weapon?.item || weapon?.special || weapon?.limbs)?.name || "").slice(0, MAX_NAME);
			if (!name || seen.has(lc(name)) || found.length >= MAX_WEAPONS) continue;
			seen.add(lc(name));
			const feature = one.of || one.name;
			const before = wordsBefore(block, weapon);
			const when = timeOf(before, block.lines.filter(line => !before.includes(line)), feature);
			const action = attackAction([...before, ...block.lines]);
			found.push({...weapon, name, feature, classKey: one.classKey, ...(when ? {when} : {}), ...(action ? {action} : {})});
		}
	}
	return found;
}

/** The die in a column of the table of a class: "martial arts", or the "bardic die" for "bardic inspiration". */
export function columnDie (classes, name) {
	const labels = [lc(name), `${lc(name)} die`, `${lc(name)} dice`, lc(name).replace(/ inspiration$/, " die")];
	for (const {cls, level} of classes) {
		for (const group of cls?.classTableGroups || []) {
			const column = (group.colLabels || []).findIndex(label => labels.includes(stripTags(String(label)).toLowerCase().trim()));
			const cell = column >= 0 ? cellValue(group.rows?.[level - 1]?.[column]) : null;
			if (cell?.dice) return cell.value;
		}
	}
	return null;
}

/**
 * Better unarmed strikes: [{die, abilities, type}]. `abilities` are the ones that the player can use, and `type` is the
 * type of the damage or null. `isArmored`: the character wears armor or a shield. A feature that counts only without armor gives nothing with it.
 * `level` is the level of the character, because a die can grow with it.
 */
export function betterStrikes (named, classes, {isArmored, hasEmptyHands = false}, level = 1) {
	const out = [];
	for (const {entries, feature} of named) {
		const state = feature?.state;
		if (!Array.isArray(entries) || (state && (state !== "unarmored" || isArmored))) continue;
		for (const {lines, above} of blocksOf("", entries)) {
			const at = lines.findIndex(line => BETTER_STRIKES.some(expr => expr.test(line)));
			const before = [...above, ...lines.slice(0, at)];
			if (at < 0 || before.some(line => hasCondition(line) || PICK.test(line)) || timeOf(before, [], "")) continue;
			const {die, column, ability, both, type} = find([lines[at]], BETTER_STRIKES).groups;
			const isFree = both || (!column && lines.some(line => WITH_DEXTERITY.test(line)));
			const larger = hasEmptyHands ? find(lines.slice(at + 1), [EMPTY_HANDS])?.groups.die : null;
			const grown = dieAtLevel(laterParagraphs(lines.slice(at + 1)), level);
			const value = larger || grown || die || columnDie(classes, column);
			if (value) out.push({die: dieOf(value), abilities: [abilityOf(ability || "strength"), ...(isFree ? ["dex"] : [])], type: type ? lc(type) : null});
		}
	}
	return out;
}
