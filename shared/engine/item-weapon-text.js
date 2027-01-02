// The weapon that an item is by its text alone: "this +1 dagger can detect water", "The key transforms into a magic longsword", "The rod
// functions as a morningstar". The data of such an item has no weapon. The sheet then takes the values of the weapon that the text names.
import {allTexts, sentences} from "./feature-text.js";
import {isCoreBook} from "./core-books.js";
import {bookVersion, fitsRuleset, markedVersion} from "./rules-version.js";
import {lc} from "../util.js";

const KIND = "(?:(?:magic|magical|ordinary|mundane|nonmagical|single|massive|metallic) )*";
/** The words in front of the name of the weapon. The first list says what the item always is, so it wins over a form for a time. */
const ALWAYS = [`\\bthis ([+]\\d) `, `\\bfunctions as an? ${KIND}`];
const FORMS = [`(?<!such |back )\\b(?:into|as|form of) an? ${KIND}(?:([+]\\d) )?`, `\\b(?:weapon|blade|gazer|shard) is an? ${KIND}`];
/** The text gives the weapon another damage, which the values of the plain weapon do not have. */
const OWN_DAMAGE = /\bthe (?:weapon|hammer|blade|sword|dagger) deals \d/;
const A_NUMBER = /[+]\d/;
const BONUS = /([+]\d) bonus to attack (?:rolls )?and damage rolls (?:made )?with (?:it|this weapon|the weapon)\b/;

const byIndex = new WeakMap();
/** The plain weapons of the data: {byName, names}. `names` is the part of a pattern that finds each of them. */
function weaponsOf (idx) {
	if (byIndex.has(idx)) return byIndex.get(idx);
	const byName = new Map();
	for (const item of idx.baseitems.values()) {
		if (!item.weaponCategory || !item.dmg1) continue;
		byName.set(lc(item.name), [...(byName.get(lc(item.name)) || []), item]);
	}
	const names = [...byName.keys()].sort((a, b) => b.length - a.length).map(name => name.replace(/[^\w ,-]/g, "."));
	const patternOf = form => new RegExp(`${form}(${names.join("|")})(?![\\w-]| bullet)`, "g");
	const found = {byName, always: ALWAYS.map(patternOf), forms: FORMS.map(patternOf)};
	byIndex.set(idx, found);
	return found;
}

/** The names that these patterns find in the text, each with the bonus in front of it: Map name -> "+1" or null. */
function namesIn (text, patterns) {
	const names = new Map();
	for (const match of patterns.flatMap(pattern => [...text.matchAll(pattern)])) {
		names.set(match.at(-1), match.slice(1, -1).find(part => A_NUMBER.test(part || "")) || names.get(match.at(-1)) || null);
	}
	return names;
}

/** The weapon of the same rules version as the item, of a core book or of the book of the item, or null. */
function weaponFor (idx, item, weapons) {
	const version = (markedVersion(item) || bookVersion(idx, item.source)) === "2024" ? "2024" : "2014";
	const known = weapons.filter(({source}) => isCoreBook(source) || source === item.source);
	return known.find(weapon => fitsRuleset(weapon, version)) || known[0] || null;
}

const cache = new WeakMap();
/**
 * The weapon that the text of an item names: {base, bonusWeapon}, or null. An item with two forms gives none, because nobody can say which
 * one the character holds.
 */
export function weaponInText (idx, item) {
	if (!item.entries || item.weaponCategory || item.dmg1 || !idx.baseitems) return null;
	if (cache.has(item)) return cache.get(item);
	const {byName, always, forms} = weaponsOf(idx);
	const text = byName.size ? sentences(allTexts(item.entries).join("\n")).join("\n").toLowerCase() : "";
	const first = namesIn(text, always);
	const names = first.size ? first : namesIn(text, forms);
	let found = null;
	if (names.size === 1 && !OWN_DAMAGE.test(text)) {
		const [[name, bonus]] = names;
		const base = weaponFor(idx, item, byName.get(name));
		found = base && {base, bonusWeapon: bonus || BONUS.exec(text)?.[1] || null};
	}
	cache.set(item, found);
	return found;
}
