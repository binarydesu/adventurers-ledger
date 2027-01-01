// What the sheet opens for the name of a bonus or a penalty: the entry of the feature, the item, the condition or the
// spell with this name that the character has now.
import {itemLabel, resolveItem} from "@shared/engine/items.js";
import {activeSpellEffects} from "@shared/engine/spell-effects.js";
import {aboutFeature} from "@shared/engine/text-numbers.js";
import {exhaustionName} from "@shared/engine/roll-mods.js";
import {lc} from "@shared/util.js";

function featureOf (name, {features, sheet}) {
	const feature = features.find(f => lc(f.name) === lc(name));
	return feature ? {kind: "feature", entity: feature, about: aboutFeature(feature, sheet)} : null;
}

function itemOf (name, {char, idx, sheet}) {
	for (const entry of Array.isArray(char.inventory) ? char.inventory : []) {
		const item = resolveItem(idx, entry);
		if (item && lc(itemLabel(item)) === lc(name)) return {kind: "item", entity: item, about: aboutFeature({}, sheet)};
	}
	return null;
}

/** The condition that is on, in the version that the player switched on. */
function conditionOf (name, {char, idx}) {
	const {conditions, exhaustion} = char.state || {};
	const keys = [...(Array.isArray(conditions) ? conditions : [])];
	if (exhaustion >= 1 && name === exhaustionName(exhaustion)) {
		const key = [...(idx.conditions?.keys() || [])].find(one => one.startsWith("exhaustion|") && one.endsWith("|xphb") === (char.ruleset === "2024"));
		if (key) keys.push(key);
		name = "Exhaustion";
	}
	const entity = keys.map(key => idx.conditions?.get(key)).find(one => one && lc(one.name) === lc(name));
	return entity ? {kind: "condition", entity} : null;
}

function spellOf (name, {char, idx}) {
	const effect = activeSpellEffects(char.state, idx).find(one => lc(one.name) === lc(name));
	return effect ? {kind: "spell", entity: idx.spells.get(effect.key)} : null;
}

/** `(name)` gives the popover for the name, or null. */
export function sourceFinder (of) {
	const finders = [featureOf, itemOf, conditionOf, spellOf];
	return name => {
		for (const finder of finders) {
			const details = finder(name, of);
			if (details) return details;
		}
		return null;
	};
}
