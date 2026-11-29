// Bags and other containers in the inventory. There is one level only: a bag never goes into a bag.
// An entry is in a bag when `entry.container` holds the id of the entry of that bag.
// An entry is a bag when the data gives its item a containerCapacity, or when `entry.bag` is true
// (a custom item that the user marked, or a bag from the party treasury).
// All functions return a new list. They never change what they get.

const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);

// The data gives vessels for liquids a capacity too, and it does not separate them: a chest has only a volume,
// and a vial has a weight limit. So they are named here. Nobody packs gear into a waterskin.
const LIQUID_VESSELS = new Set(["barrel", "bucket", "flask", "glass bottle", "iron pot", "jug", "vial", "waterskin"]);

export const isContainerItem = item => isObj(item?.containerCapacity) && !LIQUID_VESSELS.has(String(item.name).toLowerCase());
export const isBag = (entry, item) => entry?.bag === true || isContainerItem(item);
export const isWeightlessBag = item => item?.containerCapacity?.weightless === true;

/** The entry without a reference to a bag. */
function unpacked (entry) {
	if (!Object.hasOwn(entry, "container")) return entry;
	const {container, ...rest} = entry;
	return rest;
}

/**
 * Drop the references that cannot hold: to a missing entry or to the entry itself, from a marked bag, and from
 * an entry that holds others. No entry gets lost. This needs no item data: `evaluate` ignores a reference to
 * something that is no bag, and one from a bag that only the data makes a bag.
 */
export function repairContainers (inventory) {
	const ids = new Set(inventory.map(e => e.id));
	const first = inventory.map(e => (e.container != null && (e.bag === true || e.container === e.id || !ids.has(e.container)) ? unpacked(e) : e));
	const holders = new Set(first.map(e => e.container).filter(c => c != null));
	return first.map(e => (holders.has(e.id) ? unpacked(e) : e));
}

/** Remove entries. The contents of a removed bag move out of it. */
export function removeEntries (inventory, ids) {
	const gone = new Set(ids);
	return inventory.filter(e => !gone.has(e.id)).map(e => (gone.has(e.container) ? unpacked(e) : e));
}

/** Put an entry into the bag `bagId`, or take it out (`bagId` empty). A move that cannot work leaves it out of all bags. */
export function moveEntry (inventory, id, bagId) {
	return repairContainers(inventory.map(e => (e.id !== id ? e : bagId ? {...e, container: bagId} : unpacked(e))));
}

/** Mark an entry as a bag, or remove the mark. A new bag leaves its bag. Without the mark, the contents move out. */
export function setBagMark (inventory, id, on) {
	return inventory.map(e => {
		if (e.id === id) {
			if (on) return {...unpacked(e), bag: true};
			const {bag, ...rest} = e;
			return rest;
		}
		return !on && e.container === id ? unpacked(e) : e;
	});
}
