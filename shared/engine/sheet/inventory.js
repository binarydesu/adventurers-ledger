// The inventory of the sheet: a row for each entry, the bags, the weight and the attunement.
import {bagWeightLimit, isContainerItem, isWeightlessBag} from "../bags.js";
import {healingDice} from "../consumables.js";
import {chargeId} from "../counters.js";
import {isWeapon, itemLabel, itemTypeCode} from "../items.js";
import {canEquip} from "../equip-use.js";
import {clampInt, sum} from "../numbers.js";
import {packParts} from "../packs.js";
import {isProficientWeapon} from "../weapon-proficiency.js";

const round = n => Math.round(n * 100) / 100;
const quantityOf = entry => clampInt(entry.qty, 0, 9999, 1);
const weightOf = ({entry, item}) => (Number(item.weight) || 0) * quantityOf(entry);
const weightOfAll = list => round(sum(list.map(weightOf)));

/** The weight of the inventory. The contents of a Bag of Holding and the like add nothing. A bag with quantity 0 is not there. */
export function inventoryWeight (inventory) {
	const weightless = new Set(inventory.filter(i => i.bag && isWeightlessBag(i.item) && quantityOf(i.entry) > 0).map(i => i.entry.id));
	return weightOfAll(inventory.filter(i => !weightless.has(i.container)));
}

/** How many magic items a character can attune to without a feature that gives more. */
const ATTUNEMENT = 3;
/** The attuned items and their limit: {count, max}. */
export const attunement = ({attunedCount, effects}) => (
	{count: attunedCount, max: Math.max(ATTUNEMENT, ...effects.map(({rule}) => rule.attuneTo || 0))}
);

/** A bag has its load and the limit that the data names. Over the limit is a mark only. */
function bagFields ({entry, item}, inventory) {
	const contentWeight = weightOfAll(inventory.filter(i => i.container && i.container === entry.id));
	const weightLimit = bagWeightLimit(item, quantityOf(entry));
	return {
		contentWeight,
		weightLimit,
		overLimit: weightLimit !== null && contentWeight > weightLimit,
		weightless: isWeightlessBag(item),
		dataBag: isContainerItem(item),
	};
}

/** The rows of the inventory. `counters` are the ones of the sheet, and `scrolls` come from `heldScrolls`. */
export function inventoryRows ({idx, inventory, prof}, {counters, scrolls}) {
	return inventory.map(({entry, item, active, bag, container}) => {
		const charges = chargeId(entry.id);
		const ownCounters = counters.filter(c => c.origin?.entryId === entry.id).map(c => c.id);
		return {
			id: entry.id,
			name: itemLabel(item),
			dataName: item.displayName ? item.name : null,
			note: entry.custom ? null : entry.notes || null,
			packSize: (entry.qty ?? 1) > 0 ? packParts(idx, item)?.length || 0 : 0,
			source: item.source,
			qty: quantityOf(entry),
			equipped: Boolean(entry.equipped),
			// An item that is equipped already keeps its button, so that the player can change it.
			canEquip: Boolean(entry.equipped) || canEquip(item),
			attuned: Boolean(entry.attuned),
			reqAttune: Boolean(item.reqAttune),
			active,
			weight: item.weight || 0,
			type: itemTypeCode(item),
			entries: item.entries || [],
			custom: Boolean(item.custom),
			bag,
			container,
			chargeId: ownCounters.includes(charges) ? charges : null,
			counterIds: ownCounters,
			healing: healingDice(item),
			...(isWeapon(item) ? {proficient: isProficientWeapon(prof, item)} : {}),
			...(bag ? bagFields({entry, item}, inventory) : {}),
			...(scrolls.has(entry.id) ? {scroll: scrolls.get(entry.id)} : {}),
		};
	});
}
