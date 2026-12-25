// A rule for all data: a class has no spell of a level that its spell slots do not reach.

/** The spells that a class gets from its data although it has no slots of their level: ["fireball (level 3, slots 2)"]. */
export function spellsAboveSlots (result, idx) {
	return result.sheet.spellcasting.classes.flatMap(block => [...block.alwaysPrepared, ...block.bonusKnown].flatMap(key => {
		const level = idx.spells.get(key)?.level || 0;
		return level > block.maxLevel ? [`${key.split("|")[0]} (level ${level}, slots ${block.maxLevel})`] : [];
	}));
}
