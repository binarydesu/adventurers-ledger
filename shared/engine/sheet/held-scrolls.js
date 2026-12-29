// What the sheet shows for the spell scrolls in the inventory.
import {scrollInfo, scrollLevel} from "../scrolls.js";
import {castingCheck} from "./checks.js";
import {wholeSpellList} from "./class-spells.js";

/**
 * The classes with a spell list, as `scrollInfo` reads them. A class without spellcasting at its level (2014 paladin 1)
 * has its list too.
 */
function scrollCasters (facts, blocks) {
	const casters = facts.classes.map(({key, cls}) => ({key, cls, block: blocks.find(b => b.classKey === key)}));
	return casters.filter(({cls, block}) => block?.ability || cls?.spellcastingAbility).map(({key, cls, block}) => ({
		classKey: key,
		className: cls.name,
		ability: block?.ability || cls.spellcastingAbility,
		maxLevel: block?.maxLevel || 0,
		spells: wholeSpellList(facts, key, block?.listKey ?? key),
		book: block?.book ? new Set(block.spellbook) : null,
	}));
}

/**
 * Map of the id of an inventory entry to its scroll. `blocks` are the classes of the spellcasting, and `arcana` is the
 * bonus of the skill: {bonus, dice?}.
 */
export function heldScrolls (facts, blocks, arcana) {
	const {idx, ruleset, features, inventory, isUsableSpell} = facts;
	const held = inventory.filter(i => scrollLevel(i.item) !== null);
	if (!held.length) return new Map();
	const context = {
		casters: scrollCasters(facts, blocks),
		ruleset,
		features,
		arcana,
		checkBonus: ability => castingCheck(facts, ability),
		usable: isUsableSpell,
	};
	return new Map(held.map(({entry, item}) => [entry.id, scrollInfo(idx, {...context, entry, item})]));
}
