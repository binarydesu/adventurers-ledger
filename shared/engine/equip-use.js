// Whether it makes a difference that an item is equipped. The sheet offers "Equipped" only there, so a lamp or a day of
// rations has no such button. In doubt the answer is yes: the texts of homebrew say more than the app can read.
import {featureActions} from "./actions.js";
import {AMMO_TYPES} from "./consumables.js";
import {formValues} from "./form-values.js";
import {itemValues, ownCriticalRanges} from "./item-values.js";
import {isArmor, isShield, isWeapon, itemTypeCode} from "./items.js";

/** The fields of the data that count only while the item is in use. All the fields that start with "bonus" do too. */
const WORN_FIELDS = ["resist", "immune", "vulnerable", "conditionImmune", "ability", "modifySpeed", "attachedSpells", "extraDamage", "charges"];
const hasWornField = item => Object.keys(item).some(key => key.startsWith("bonus") || (WORN_FIELDS.includes(key) && item[key]));

/** What somebody drinks, reads or shoots is never worn or held, unless a field or a text of it says so. */
const USED_UP = new Set(["P", "SC", ...AMMO_TYPES]);
const isMagic = item => Boolean(item.wondrous) || !["none", "unknown", "", undefined, null].includes(item.rarity);

/** Whether the text gives a value while the item is in use. */
function hasWornValue (item) {
	const {texts: _texts, rolls, armorClass, canUse, ...lists} = itemValues(item);
	return Boolean(armorClass || canUse) || Object.values(lists).some(list => list.length) || rolls.changes.length > 0 || rolls.notes.length > 0
		|| ownCriticalRanges(item).length > 0 || Boolean(formValues({entries: item.entries || []}));
}

/** Whether the text has an action, which the sheet shows while the item is in the hand, such as throwing a flask. */
const hasAction = item => featureActions([{name: item.name, entries: item.entries || [], classKey: "item", whole: true}]).length > 0;

export function canEquip (item) {
	if (isWeapon(item) || isArmor(item) || isShield(item) || item.reqAttune || item.rules || hasWornField(item)) return true;
	if (USED_UP.has(itemTypeCode(item))) return hasWornValue(item);
	return isMagic(item) || hasWornValue(item) || hasAction(item);
}
