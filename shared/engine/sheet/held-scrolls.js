// What the sheet shows for the spell scrolls in the inventory, and for the other items that hold a spell of choice.
import {scrollInfo, scrollLevel} from "../scrolls.js";
import {holderInfo, spellHolder} from "../spell-holders.js";
import {itemSpellNumbers} from "../spell-list.js";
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
 * Map of the id of an inventory entry to its scroll, or to the spell of choice that another item holds. `blocks` are the classes
 * of the spellcasting, and `arcana` is the
 * bonus of the skill: {bonus, dice?}.
 */
export function heldScrolls (facts, blocks, arcana) {
	const {idx, ruleset, features, inventory, isUsableSpell} = facts;
	const holders = new Map(inventory.filter(i => spellHolder(i.item)).map(({entry, item}) => [
		entry.id, holderInfo(entry, item, key => idx.spells.get(key), itemSpellNumbers(item.entries)),
	]));
	const held = inventory.filter(i => scrollLevel(i.item) !== null);
	if (!held.length) return holders;
	const context = {
		casters: scrollCasters(facts, blocks),
		ruleset,
		features,
		arcana,
		checkBonus: ability => castingCheck(facts, ability),
		usable: isUsableSpell,
	};
	return new Map([...holders, ...held.map(({entry, item}) => [entry.id, scrollInfo(idx, {...context, entry, item})])]);
}
