// The charges of a wand, a staff and the like. They are a resource of the sheet with the id of the inventory entry,
// so that the spent ones stay with the item when it moves into a bag. The data is untrusted.
import {stripTags} from "../util.js";
import {parseDice} from "../dice.js";

export const chargeId = entryId => `item:${entryId}`;

/** When the data says that an item gets charges back. Dawn, dusk and midnight come once a day. */
const RECHARGE = new Map([["dawn", "day"], ["dusk", "day"], ["midnight", "day"], ["restShort", "short"], ["restLong", "long"]]);

/** What an item gets back: a number as text, a dice expression, or null for all charges. */
export function rechargeAmount (raw) {
	if (raw == null) return null;
	const text = stripTags(String(raw)).replace(/\s+/g, "").toLowerCase();
	if (/^\d{1,3}$/.test(text)) return text;
	if (!/d/.test(text)) return null;
	try {
		parseDice(text);
		return text;
	} catch {
		return null;
	}
}

/**
 * The charges of an inventory entry: {max, recharge, amount}, or null. An item that needs attunement has them only
 * while it is attuned. `recharge` is "day", "short", "long" or "none" (the player counts them back).
 */
export function itemCharges (entry, item) {
	const max = item?.charges;
	if (!Number.isInteger(max) || max < 1 || max > 999) return null;
	if (item.reqAttune && !entry?.attuned) return null;
	if (!(Number(entry?.qty ?? 1) > 0)) return null;
	const recharge = RECHARGE.get(item.recharge) || "none";
	return {max, recharge, amount: recharge === "day" ? rechargeAmount(item.rechargeAmount) : null};
}
