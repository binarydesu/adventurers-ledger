// One drag of an item, from the press of the pointer to its release. A mouse drags after a short move, and a finger on a row
// after a short rest, so that a swipe still scrolls.
import {clearPlaces, paintPlaces, placeAt} from "./bag-drag-places.js";
import {startEdgeScroll} from "./bag-drag-scroll.js";

const START_DISTANCE = 5; // px. A shorter move is a tap.
const HOLD_MS = 350; // How long a finger rests on a row before the row moves with it.
const HOLD_SLOP = 10; // px. A finger that moves more during that time scrolls.

/** What a press on the element takes: the handle or else the whole row. Null when it takes nothing. */
export function pressedItem (element) {
	const handle = element.closest?.("[data-drag-id]");
	// The fields of a row keep their own meaning.
	const whole = handle || element.closest?.("input, select, textarea, label") ? null : element.closest?.("[data-drag-row]");
	if (!handle && !whole) return null;
	const id = handle ? handle.getAttribute("data-drag-id") : whole.getAttribute("data-drag-row");
	return {id, row: whole || handle.closest("tr"), handle: Boolean(handle)};
}

/** The release after a drag is no click on the name or a button below the pointer. */
function swallowNextClick () {
	const swallow = e => {
		e.preventDefault();
		e.stopPropagation();
	};
	window.addEventListener("click", swallow, {capture: true, once: true});
	setTimeout(() => window.removeEventListener("click", swallow, {capture: true}), 0);
}

/** A finger sends its events to the handle. The list can change during a drag, so the box around it takes them. */
function capturePointer (root, pointerId) {
	try {
		root.setPointerCapture(pointerId);
	} catch {
		// The pointer is gone already. Then the events of the window are enough.
	}
}

/**
 * Follows the pointer of `down` until it is released. `press` is what pressedItem gave, `root` the box of the list, and
 * `pointer` and `bar` are refs to the place of the pointer and to the box at the bottom. `calls()` gives the newest
 * `canDrop`, `onDrop` and `nameOf`. `onStart` gets {name, out}, `onOver` the bag under the pointer, `onMove` runs for each
 * move, and `onEnd` at the end. Returns the function that gives the drag up.
 */
export function startDrag ({down, press, root, pointer, bar, calls, onStart, onOver, onMove, onEnd}) {
	const {id, row} = press;
	// A finger on a row scrolls the page, unless it rests there first.
	const rests = !press.handle && down.pointerType === "touch";
	let timer = 0;
	const {pointerId, pointerType} = down;
	const from = {x: down.clientX, y: down.clientY};
	pointer.current = {...from, touch: pointerType !== "mouse"};
	let active = false;
	let target = null;
	let stopScroll = null;

	const takes = bag => calls().canDrop(id, bag);
	const paint = () => paintPlaces(root, takes, target);
	const targetAt = () => placeAt(pointer.current, root, bar.current, takes);
	const aim = () => {
		const next = targetAt();
		if (next === target) return;
		target = next;
		paint();
		onOver(next);
	};
	const begin = () => {
		active = true;
		row?.setAttribute("data-dragged", "");
		paint();
		onStart({name: calls().nameOf(id), out: calls().canDrop(id, "")});
		stopScroll = startEdgeScroll({from, pointerY: () => pointer.current.y, boxAtBottom: () => bar.current, onScroll: aim});
	};
	const finish = drop => {
		const place = drop && active ? targetAt() : null;
		clearTimeout(timer);
		if (active) swallowNextClick();
		stopScroll?.();
		for (const [type, listener, options] of listeners) window.removeEventListener(type, listener, options);
		if (root.hasPointerCapture?.(pointerId)) root.releasePointerCapture(pointerId);
		row?.removeAttribute("data-dragged");
		clearPlaces(root);
		onEnd();
		if (place !== null) calls().onDrop(id, place);
	};
	const follow = e => {
		pointer.current.x = e.clientX;
		pointer.current.y = e.clientY;
	};
	const move = e => {
		if (e.pointerId !== pointerId) return;
		// The release of the button got lost, for example below a system dialog.
		if (e.pointerType === "mouse" && !(e.buttons & 1)) return finish(false);
		follow(e);
		if (!active) {
			const moved = Math.hypot(e.clientX - from.x, e.clientY - from.y);
			// A finger that moves before its rest is over scrolls: the row stays.
			if (rests) return moved > HOLD_SLOP ? finish(false) : undefined;
			if (moved < START_DISTANCE) return;
			begin();
		}
		onMove();
		aim();
	};
	const up = e => {
		if (e.pointerId !== pointerId) return;
		follow(e);
		finish(true);
	};
	const cancel = e => {
		if (e.pointerId === pointerId) finish(false);
	};
	const key = e => {
		if (e.key !== "Escape") return;
		e.preventDefault();
		e.stopPropagation();
		finish(false);
	};
	const leave = () => finish(false);
	const wheel = () => {
		if (active) aim();
	};
	const listeners = [
		["pointermove", move], ["pointerup", up], ["pointercancel", cancel], ["keydown", key, true], ["blur", leave], ["scroll", wheel, {passive: true}],
	];
	for (const [type, listener, options] of listeners) window.addEventListener(type, listener, options);
	// A mouse needs no capture: the window gets its events, and the layer on top can show its cursor.
	if (pointerType !== "mouse") capturePointer(root, pointerId);
	if (rests) {
		timer = setTimeout(() => {
			begin();
			navigator.vibrate?.(10);
			aim();
		}, HOLD_MS);
	}
	return () => finish(false);
}
