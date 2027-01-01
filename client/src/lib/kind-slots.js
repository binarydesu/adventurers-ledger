// The slots of a Choice between kinds, such as a skill, a tool or a language. Each slot asks for the kind first and
// then for the value.

/** The order of the kinds in the list of a slot. */
const KINDS = ["skill", "tool", "language"];

/** The kind of a value such as "language:elvish". */
export const kindOfValue = value => String(value).split(":")[0];

/** The kinds that the options have. A kind without an option is not offered. */
export const kindsOf = options => KINDS.filter(kind => options.some(o => kindOfValue(o.value) === kind));

/**
 * The stored Answer in `count` slots. A value stays in the slot that it has in `slots`, so that a slot does not move
 * while the player fills the others. A new value takes the first free slot.
 */
export function placeSlots (slots, value, count) {
	const left = [...value];
	const placed = Array.from({length: count}, (_, i) => {
		const at = slots[i] ? left.indexOf(slots[i]) : -1;
		return at < 0 ? "" : left.splice(at, 1)[0];
	});
	return placed.map(v => v || left.shift() || "");
}
