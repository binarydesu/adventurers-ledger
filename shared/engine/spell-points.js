// The variant "spell points": one pool of points takes the place of the slots of the Spellcasting feature. Pact Magic
// keeps its slots. The pool and the costs come from the spell slots, so each caster and each edition has its own.
//
// The play state is `state.spellPoints`: {used, high}. `used` is the number of spent points. `high` has the levels from
// 6 up whose slot was made since the last long rest. Without this field, the spent slots give both numbers. So the
// first use of the variant starts with what is left, and `state.slotsUsed` stays for the time after it. A long rest
// removes the field. In all functions, `slots` is `sheet.spellcasting.slots`.

/** From this level on, a character can make one slot of each level for each long rest. */
export const HIGH_LEVEL = 6;

/** What a slot of this level costs. */
export const pointCost = level => Math.round((4 * level + 2) / 3);

/** The pool of a caster: {max, level}, where `level` is the highest slot that the points can make. null without slots. */
export function pointPool (slots) {
	const max = slots.reduce((sum, n, i) => sum + n * pointCost(i + 1), 0);
	return max > 0 ? {max, level: slots.findLastIndex(n => n > 0) + 1} : null;
}

/** The spent part of the pool: {used, high, left}. */
export function spentPoints (state, slots) {
	const max = pointPool(slots)?.max || 0;
	const gone = slots.map((n, i) => Math.min(n, Math.max(0, state?.slotsUsed?.[i] || 0)));
	const own = state?.spellPoints;
	const used = Math.min(max, Math.max(0, own ? own.used || 0 : gone.reduce((sum, n, i) => sum + n * pointCost(i + 1), 0)));
	const high = own ? [...(own.high || [])] : gone.flatMap((n, i) => (n && i + 1 >= HIGH_LEVEL ? [i + 1] : []));
	return {used, high, left: max - used};
}

/** Whether the points can make a slot of this level now. */
export function canMakeSlot (state, slots, level) {
	const {left, high} = spentPoints(state, slots);
	return level <= (pointPool(slots)?.level || 0) && left >= pointCost(level) && !high.includes(level);
}

/** Set the number of spent points. It changes the state. */
export function setPoints (state, slots, used, high = spentPoints(state, slots).high) {
	const max = pointPool(slots)?.max || 0;
	state.spellPoints = {used: Math.min(max, Math.max(0, used)), high: [...high].sort((a, b) => a - b)};
}

/** Make a slot of this level and use it. Nothing happens when the points cannot make it. */
export function makeSlot (state, slots, level) {
	if (!canMakeSlot(state, slots, level)) return;
	const {used, high} = spentPoints(state, slots);
	setPoints(state, slots, used + pointCost(level), level >= HIGH_LEVEL ? [...high, level] : high);
}

/** Whether a slot of this level can come back: some points are spent, and from level 6 on this slot was made. */
export function canReturnSlot (state, slots, level) {
	const {used, high} = spentPoints(state, slots);
	return used > 0 && (level < HIGH_LEVEL || high.includes(level));
}

/** Get a slot of this level back, as points. A feature such as Arcane Recovery does this. */
export function returnSlot (state, slots, level) {
	if (!canReturnSlot(state, slots, level)) return;
	const {used, high} = spentPoints(state, slots);
	setPoints(state, slots, used - pointCost(level), high.filter(n => n !== level));
}
