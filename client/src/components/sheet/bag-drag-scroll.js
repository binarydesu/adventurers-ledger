// The page scrolls by itself while a dragged item is near the top or the bottom of the window.
import {pageScroller} from "../../lib/page.js";

const SCROLL_ZONE = 70; // px from an edge, where the page scrolls by itself
const SCROLL_SPEED = 1100; // px per second at the edge

/**
 * Starts the scrolling of one drag. `from` is where the drag started, `pointerY()` is where the pointer is, and `boxAtBottom()`
 * is the box at the bottom that is a target. `onScroll` runs after each step. Returns the function that stops it.
 */
export function startEdgeScroll ({from, pointerY, boxAtBottom, onScroll}) {
	// An edge scrolls only after the pointer was away from it, or moved towards it. A drag can start near an edge.
	const armed = {up: false, down: false};
	let last = 0;
	let frame = 0;
	const scroll = now => {
		frame = requestAnimationFrame(scroll);
		const seconds = Math.min(50, now - (last || now)) / 1000;
		last = now;
		const y = pointerY();
		const top = Math.max(0, document.querySelector(".app-nav")?.getBoundingClientRect().bottom || 0) + SCROLL_ZONE;
		// The box at the bottom is a target: the zone is above it, and the page stands still while the pointer is on it.
		const box = boxAtBottom()?.getBoundingClientRect();
		const edge = box ? box.top : window.innerHeight;
		const bottom = edge - SCROLL_ZONE;
		if (y >= top || y < from.y - 24) armed.up = true;
		if (y <= bottom || y > from.y + 24) armed.down = true;
		let depth = 0;
		if (armed.up && y < top) depth = -Math.min(1, (top - y) / SCROLL_ZONE);
		else if (armed.down && y > bottom && (!box || y < edge)) depth = Math.min(1, (y - bottom) / SCROLL_ZONE);
		if (!depth || !seconds) return;
		const page = pageScroller();
		const before = page.scrollTop;
		page.scrollBy({top: Math.sign(depth) * Math.max(1, Math.round(Math.abs(depth) * SCROLL_SPEED * seconds)), behavior: "instant"});
		if (page.scrollTop !== before) onScroll();
	};
	frame = requestAnimationFrame(scroll);
	return () => cancelAnimationFrame(frame);
}
