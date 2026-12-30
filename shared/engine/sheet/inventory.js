// The inventory of the sheet: a row for each entry, the bags, the weight and the attunement.
import {bagWeightLimit, isContainerItem, isWeightlessBag} from "../bags.js";
import {healingDice} from "../consumables.js";
import {chargeId} from "../counters.js";
import {attunementLimit, isWeapon, itemLabel, itemTypeCode} from "../items.js";
import {clampInt, sum} from "../numbers.js";
import {packParts} from "../packs.js";
import {isProficientWeapon} from "../weapon-proficiency.js";

/** How much a creature carries, by its size. The size comes from the data. `__proto__: null` keeps "constructor" and the like out. */
const SIZE_LOADS = {__proto__: null, T: 0.5, S: 1, M: 1, L: 2, H: 4, G: 8};
const SIZES = Object.keys(SIZE_LOADS);
const POUNDS_PER_STRENGTH = 15;

const round = n => Math.round(n * 100) / 100;
const quantityOf = entry => clampInt(entry.qty, 0, 9999, 1);
const weightOf = ({entry, item}) => (Number(item.weight) || 0) * quantityOf(entry);
const weightOfAll = list => round(sum(list.map(weightOf)));

/** What the character can carry, and the weight of the inventory. */
export function carriedWeight ({inventory, size, scores, effects}) {
	// The contents of a Bag of Holding and the like add nothing. A bag with quantity 0 is not there.
	const weightless = new Set(inventory.filter(i => i.bag && isWeightlessBag(i.item) && quantityOf(i.entry) > 0).map(i => i.entry.id));
	const largest = SIZES.length - 1;
	const larger = Math.max(0, ...effects.map(({rule}) => rule.carrySizes || 0));
	const own = SIZES.includes(size) ? SIZES.indexOf(size) : SIZES.indexOf("M");
	const load = SIZE_LOADS[SIZES[Math.min(largest, own + larger)]];
	const times = effects.reduce((all, {rule}) => all * (rule.carryTimes || 1), 1);
	return {
		capacity: scores.str * POUNDS_PER_STRENGTH * load * times,
		weight: weightOfAll(inventory.filter(i => !weightless.has(i.container))),
	};
}

/** The attuned items and their limit: {count, max}. */
export const attunement = ({attunedCount, named}) => ({count: attunedCount, max: attunementLimit(named.map(n => n.feature))});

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
