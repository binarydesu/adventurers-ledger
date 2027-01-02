// Weapon Mastery: the player picks kinds of weapons, and each weapon of these kinds has its mastery property.
import {entKey, lc, stripTags} from "../util.js";
import {allTexts} from "./feature-text.js";
import {isRangedWeapon, masteryWeapons, weaponKinds} from "./items.js";
import {numberOf} from "./number-words.js";
import {ruleFor} from "./rule-differences.js";
import {isProficientWeapon} from "./weapon-proficiency.js";

const keyOf = weapon => entKey(weapon.name, weapon.source);

/** The names of the mastery properties of a weapon, such as ["Vex"]. */
export const masteryNames = weapon => (weapon.mastery || []).map(m => String(m?.uid || m).split("|")[0]);

/** "You can use the mastery properties of two kinds of Simple or Martial Melee weapons of your choice" */
const GIVES = new RegExp("\\buse the (?:weapon )?mastery propert(?:y|ies) of (one|two|three|four|five|six|\\d) (?:more )?(?:kinds? of )?"
	+ "([^.,]{0,40}?\\bweapons?) of your choice\\b", "i");
/** The kinds of weapons that a text gives for Weapon Mastery: {count, meleeOnly, rangedOnly}, or null. */
export function masteriesIn (entries) {
	const [, number, kinds] = allTexts(entries || []).map(text => GIVES.exec(stripTags(text))).find(Boolean) || [];
	return number ? {count: numberOf(lc(number)), meleeOnly: /\bmelee\b/i.test(kinds), rangedOnly: /\branged\b/i.test(kinds)} : null;
}
/** What the features besides "Weapon Mastery" and the feat "Weapon Master" give. Both are counted with their class and as a feat. */
const COUNTED = /^weapon mastery?$/i;
const ofFeatures = named => named.filter(({name}) => !COUNTED.test(name)).map(({entries}) => masteriesIn(entries)).filter(Boolean);

const NO_MASTERY = {names: [], has: () => false};

/**
 * Opens the Pool and returns {names, has(weapon)}. `shares` are what each class gives, {count, meleeOnly, rangedOnly}, `named` are
 * the features with their texts, and `more` is what feats add. `stored` are the Answers. With `isOff`, the party plays without
 * masteries. `warn` gets the note about too many ranged weapons.
 */
export function pickMasteries ({idx, ruleset, isOff, prof, shares: ofClasses, named = [], more, stored, allowSource}, {addPool, warn}) {
	if (isOff || !ruleFor(ruleset, "hasWeaponMasteries")) return NO_MASTERY;
	const shares = [...ofClasses, ...ofFeatures(named)];
	const countOf = list => list.reduce((n, share) => n + share.count, 0);
	const limit = countOf(shares) + more;
	if (limit <= 0) return NO_MASTERY;
	// The share of a class that allows melee weapons only cannot go to a ranged weapon.
	const rangedMost = limit - countOf(shares.filter(share => share.meleeOnly));

	const rangedOnly = !more && shares.every(share => share.rangedOnly);
	const weapons = masteryWeapons(idx, ruleset);
	const ranged = new Set(weapons.filter(isRangedWeapon).map(keyOf));
	// Mastery goes to a kind of weapon: a silvered copy is no choice of its own. An answer from before stays.
	const before = new Set(stored);
	const copies = weaponKinds(weapons.filter(w => allowSource(w.source)));
	const isOffered = weapon => {
		if (!isProficientWeapon(prof, weapon)) return false;
		if (before.has(keyOf(weapon))) return true;
		if (rangedOnly && !isRangedWeapon(weapon)) return false;
		return allowSource(weapon.source) && !copies.has(keyOf(weapon)) && (rangedMost > 0 || !isRangedWeapon(weapon));
	};
	const options = weapons.filter(isOffered).map(w => ({value: keyOf(w), label: w.name, source: w.source, hint: masteryNames(w).join(", ")}));
	// A cap holds a group of options to a smaller number than the limit of the Pool.
	const capped = rangedMost > 0 && rangedMost < limit;
	const caps = capped ? [{values: options.map(o => o.value).filter(v => ranged.has(v)), limit: rangedMost}] : [];
	const value = addPool({id: "mastery", kind: "mastery", labelKey: "pool.mastery", limit, options, caps, meleeOnly: rangedMost === 0});
	if (value.filter(v => ranged.has(v)).length > rangedMost) warn("warn.masteryRanged", {limit: rangedMost});

	const kinds = weaponKinds(weapons);
	const kindName = weapon => lc((kinds.get(keyOf(weapon)) || weapon).name);
	const names = new Set(value.map(v => idx.baseitems.get(v)).filter(Boolean).flatMap(w => [lc(w.name), kindName(w)]));
	return {names: [...names], has: weapon => names.has(lc(weapon.name)) || names.has(kindName(weapon))};
}
