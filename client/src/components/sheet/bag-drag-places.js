// The places of the inventory that take a dragged item. A place has `data-drop-bag`: the id of a bag, or "" for "not in a
// bag". These functions write `data-drop` on the places themselves, so the long table does not render again during a drag.

const placesIn = root => root.querySelectorAll("[data-drop-bag]");

/**
 * Marks each bag that takes the item, as `takes(bag)` says. The one under the pointer (`target`) lights up with its
 * contents.
 */
export function paintPlaces (root, takes, target) {
	const works = new Map(); // one question for each bag, which has several places
	for (const el of placesIn(root)) {
		const bag = el.getAttribute("data-drop-bag");
		if (!bag) continue; // "Not in a bag" shows in the box at the bottom.
		if (!works.has(bag)) works.set(bag, takes(bag));
		let state = null;
		if (works.get(bag)) {
			if (bag === target) state = "over";
			else if (el.hasAttribute("data-bag-head")) state = "valid";
		}
		if (state) el.setAttribute("data-drop", state);
		else el.removeAttribute("data-drop");
	}
}

export function clearPlaces (root) {
	for (const el of placesIn(root)) el.removeAttribute("data-drop");
}

/** The bag under the point {x, y} that takes the item, or null. `extra` is a place outside of `root`. */
export function placeAt ({x, y}, root, extra, takes) {
	// The sheet below the pointer. The layer with the cursor lies on top of it.
	const under = document.elementsFromPoint(x, y).find(e => !e.classList.contains("bag-drag-veil"));
	const el = under?.closest("[data-drop-bag]");
	if (!el || !(root.contains(el) || el === extra)) return null;
	const bag = el.getAttribute("data-drop-bag");
	return takes(bag) ? bag : null;
}
