// The defenses that a feature gives only in armor: "While wearing heavy armor, you have resistance to ...".
import {itemTypeCode} from "../items.js";
import {DEFENSE_KINDS} from "../own-defenses.js";
import {defensesInArmor} from "../fixed-values.js";

const KINDS = {LA: "light", MA: "medium", HA: "heavy"};

/** The kinds of the armor that the character wears. A form does not wear the armor. */
function wornKinds ({char}, {rows}) {
	if (char.state?.wildShape) return [];
	return rows.filter(({entry}) => entry.equipped).map(({item}) => KINDS[itemTypeCode(item)]).filter(Boolean);
}

/** Gives the defenses of the features that the worn armor allows to the collector LastingValues. */
export function addArmorDefenses ({rules, features, values}, inventory) {
	const worn = wornKinds(rules, inventory);
	if (!worn.length) return;
	for (const feature of features.all) {
		for (const {kinds, values: given} of defensesInArmor(feature)) {
			if (!kinds.some(kind => worn.includes(kind))) continue;
			for (const kind of DEFENSE_KINDS) for (const value of given[kind]) values.addDefense(kind, value, feature.name);
		}
	}
}
