// A new id for an inventory entry.
let counter = 0;

export function newItemId () {
	counter = (counter + 1) % 1e6;
	const random = Math.random().toString(36).slice(2, 8);
	return `i${Date.now().toString(36)}${counter.toString(36)}${random}`;
}
