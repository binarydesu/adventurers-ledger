// The filter groups of the lists of classes, backgrounds and species in the builder, as on the pages of 5etools.
import {choiceGroup} from "./filter-logic.js";
import {ABILITY_ORDER, CASTER_ORDER, SIZE_ORDER, SPEED_ORDER, classFilterValues, backgroundFilterValues, speciesFilterValues} from "./filter-values.js";

const ABILITY = {order: ABILITY_ORDER};
const GROUPS = {
	class: [
		["primary", "filter.primaryAbility", ABILITY], ["die", "filter.hitDie"], ["save", "filter.saveProficiency", ABILITY],
		["caster", "filter.spellcasting", {order: CASTER_ORDER}],
	],
	background: [["abilityBonus", "filter.abilityBonus", ABILITY], ["skill", "filter.skill"], ["tool", "filter.tool"], ["feat", "filter.feat", {folded: true}]],
	species: [
		["abilityBonus", "filter.abilityBonus", ABILITY], ["size", "filter.size", {order: SIZE_ORDER}], ["speed", "filter.speed", {order: SPEED_ORDER}],
		["trait", "filter.trait"], ["guard", "filter.guard"], ["creature", "filter.creatureType"], ["language", "filter.language", {folded: true}],
	],
};
const VALUES = {class: classFilterValues, background: backgroundFilterValues, species: speciesFilterValues};

/** The filter values of an entry. `kind` is "class", "background" or "species". */
export const originValues = (kind, entity) => ({source: entity.source, ...VALUES[kind](entity)});

/** The filter groups for rows with these values. */
export const originFilterDefs = (kind, rows, t) => [
	...GROUPS[kind].flatMap(([id, label, more]) => choiceGroup(rows, id, t(label), more)),
	...choiceGroup(rows, "source", t("filter.source")),
];
