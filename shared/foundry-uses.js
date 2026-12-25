// The counters of a sheet and the field `system.uses` of Foundry items, in both directions. Export and import use the
// same rule for the item of a counter, so the file needs no own field for it. See docs/FOUNDRY.md.

const lc = s => String(s ?? "").toLowerCase();

/** What Foundry does at a rest. It takes the first entry that fits, and at a long rest it also reads "sr". */
const RECOVERY = new Map([
	["short", [{period: "sr", type: "recoverAll"}]],
	["short1", [{period: "lr", type: "recoverAll"}, {period: "sr", type: "formula", formula: "1"}]],
	["long", [{period: "lr", type: "recoverAll"}]],
]);

/** The subtypes of a "feat" item that can have a counter of this origin. An own counter fits each subtype. */
const SUBTYPES = new Map([
	["class", ["class", "subclass"]], ["subclass", ["class", "subclass"]], ["optionalfeature", ["class", "subclass"]],
	["species", ["race"]], ["background", ["background"]], ["feat", ["feat"]],
]);

/** The spent uses of a counter. The state can have more than there are, for example after a lost level. */
export function spentUses (char, counter) {
	return Math.max(0, Math.min(counter.max, Math.trunc(Number(char.state?.resourcesUsed?.[counter.id])) || 0));
}

/** `system.uses` of an item for a counter. */
export function usesField (counter, spent) {
	return {max: String(counter.max), spent, recovery: (RECOVERY.get(counter.recharge) || []).map(r => ({...r}))};
}

/** True when a feature has the name of a counter or of its origin. "Rages" of the class table is the counter of Rage. */
function namesFeature (counter, feature) {
	const name = lc(counter.name).replace(/\s*\(.*\)$/, "");
	return feature === name || `${feature}s` === name || feature === `${name}s` || feature === lc(counter.origin?.name);
}

/**
 * The item of each counter: [counter, item] pairs. An item gets one counter, the first of the sheet. A counter without
 * an item is left out, and so are charges and counters without a limit. `items` have {name, type, system} as Foundry
 * stores them. They can come from any file.
 */
export function placeCounters (counters, items) {
	const features = [];
	const spells = new Map(); // name -> spell item that takes no spell slot
	for (const item of items) {
		if (item.type === "feat") features.push({item, name: lc(item.name), subtype: item.system.type?.value});
		else if (item.type === "spell" && item.system.method === "innate" && !spells.has(lc(item.name))) spells.set(lc(item.name), item);
	}
	const taken = new Set();
	const out = [];
	for (const counter of counters) {
		const origin = counter.origin || {};
		if (counter.unlimited || origin.type === "item") continue;
		// Foundry spends a use of a spell item at each cast. A spell that the character also casts with slots gets none.
		const spell = origin.spell ? spells.get(lc(origin.spell).split("|")[0]) : null;
		const subtypes = SUBTYPES.get(origin.type);
		const item = spell && !taken.has(spell) ? spell
			: features.find(f => !taken.has(f.item) && (!subtypes || !f.subtype || subtypes.includes(f.subtype)) && namesFeature(counter, f.name))?.item;
		if (!item) continue;
		taken.add(item);
		out.push([counter, item]);
	}
	return out;
}
