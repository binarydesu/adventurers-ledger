// Drag and drop for the inventory: an item goes into a bag, into another one, or out of all bags.
// Pointer events serve mouse, pen and touch (HTML drag and drop does not work on touch). A drag starts on a handle
// (`data-drag-id`) or anywhere on a row (`data-drag-row`), but not on its fields. A mouse drags after a short move.
// A finger on a row drags after a short rest, so that a swipe still scrolls. Only the handle has
// `touch-action: none`.
// A place to drop has `data-drop-bag`: the id of a bag, or "" for "not in a bag". During a drag, this component writes
// `data-drop` ("valid" or "over") on the places itself, so the long table does not render again while the pointer moves.
import {useEffect, useLayoutEffect, useRef, useState} from "react";
import {createPortal} from "react-dom";
import {pageScroller, portalRoot} from "../../lib/page.js";

const START_DISTANCE = 5; // px. A shorter move is a tap.
const HOLD_MS = 350; // How long a finger rests on a row before the row moves with it.
const HOLD_SLOP = 10; // px. A finger that moves more during that time scrolls.
const SCROLL_ZONE = 70; // px from an edge, where the page scrolls by itself
const SCROLL_SPEED = 1100; // px per second at the edge

/**
 * `canDrop(id, bagId)` says whether a move works, `onDrop(id, bagId)` makes it. An empty `bagId` means "in no bag".
 * `nameOf(id)` and `placeLabel(bagId)` give the texts that follow the pointer.
 */
export function BagDrag ({children, canDrop, onDrop, nameOf, placeLabel, outLabel, disabled}) {
	const [drag, setDrag] = useState(null); // {name, out} while an item is on the move
	const [over, setOver] = useState(null); // the place under the pointer that takes the item
	// A drag lives longer than one render: it always calls the newest functions.
	const latest = useRef(null);
	latest.current = {canDrop, onDrop, nameOf};
	const stop = useRef(null);
	const ghost = useRef(null);
	const bar = useRef(null);
	const pointer = useRef({x: 0, y: 0, touch: false});
	useEffect(() => () => stop.current?.(), []);
	// Whether a drag is on its way. During one, a finger must not scroll the page.
	const dragging = useRef(false);
	const area = useRef(null);
	// This listener is there before the touch starts: a browser asks only those whether it may scroll.
	useEffect(() => {
		const hold = e => {
			if (dragging.current && e.cancelable) e.preventDefault();
		};
		const box = area.current;
		box.addEventListener("touchmove", hold, {passive: false});
		return () => box.removeEventListener("touchmove", hold);
	}, []);

	/** Move the label to the pointer. A finger would hide it, so on touch it sits above the finger. */
	const placeGhost = () => {
		const el = ghost.current;
		if (!el) return;
		const {x, y, touch} = pointer.current;
		const width = el.offsetWidth;
		const height = el.offsetHeight;
		const left = touch ? x - width / 2 : x + 14;
		const top = touch ? y - height - 36 : y + 14;
		el.style.transform = `translate(${Math.round(Math.max(4, Math.min(left, document.documentElement.clientWidth - width - 4)))}px, ${Math.round(Math.max(4, Math.min(top, window.innerHeight - height - 4)))}px)`;
	};
	// A new label or a new text in it has another size, so it needs a place again, before the browser paints it.
	useLayoutEffect(placeGhost);

	const start = down => {
		const handle = down.target.closest?.("[data-drag-id]");
		// The fields of a row keep their own meaning.
		const whole = handle || down.target.closest?.("input, select, textarea, label") ? null : down.target.closest?.("[data-drag-row]");
		if ((!handle && !whole) || disabled || stop.current || !down.isPrimary || down.button !== 0) return;
		if (handle) down.preventDefault(); // no text selection
		// With marked text on the page, the browser would drag this text in place of the item.
		window.getSelection()?.removeAllRanges();
		const root = down.currentTarget;
		const id = handle ? handle.getAttribute("data-drag-id") : whole.getAttribute("data-drag-row");
		const row = whole || handle.closest("tr");
		// A finger on a row scrolls the page, unless it rests there first.
		const rests = Boolean(whole) && down.pointerType === "touch";
		let timer = 0;
		const {pointerId, pointerType} = down;
		const from = {x: down.clientX, y: down.clientY};
		pointer.current = {...from, touch: pointerType !== "mouse"};
		let active = false;
		let target = null;
		let frame = 0;
		let last = 0;
		// An edge scrolls only after the pointer was away from it, or moved towards it. A drag can start near an edge.
		const armed = {up: false, down: false};

		const places = () => root.querySelectorAll("[data-drop-bag]");
		const paint = () => {
			const works = new Map();
			for (const el of places()) {
				const bag = el.getAttribute("data-drop-bag");
				if (!bag) continue; // "Not in a bag" shows in the box at the bottom.
				if (!works.has(bag)) works.set(bag, latest.current.canDrop(id, bag));
				// Each bag shows that it takes the item. The one under the pointer lights up with its contents.
				const state = !works.get(bag) ? null : bag === target ? "over" : el.hasAttribute("data-bag-head") ? "valid" : null;
				if (state) el.setAttribute("data-drop", state);
				else el.removeAttribute("data-drop");
			}
		};
		const targetAt = () => {
			// The sheet below the pointer. The layer with the cursor lies on top of it.
			const under = document.elementsFromPoint(pointer.current.x, pointer.current.y).find(x => !x.classList.contains("bag-drag-veil"));
			const el = under?.closest("[data-drop-bag]");
			if (!el || !(root.contains(el) || el === bar.current)) return null;
			const bag = el.getAttribute("data-drop-bag");
			return latest.current.canDrop(id, bag) ? bag : null;
		};
		const aim = () => {
			const next = targetAt();
			if (next === target) return;
			target = next;
			paint();
			setOver(next);
		};
		const scroll = now => {
			frame = requestAnimationFrame(scroll);
			const seconds = Math.min(50, now - (last || now)) / 1000;
			last = now;
			const {y} = pointer.current;
			const top = Math.max(0, document.querySelector(".app-nav")?.getBoundingClientRect().bottom || 0) + SCROLL_ZONE;
			// The box at the bottom is a target: the zone is above it, and the page stands still while the pointer is on it.
			const box = bar.current?.getBoundingClientRect();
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
			if (page.scrollTop !== before) aim();
		};
		const begin = () => {
			active = true;
			dragging.current = true;
			row?.setAttribute("data-dragged", "");
			paint();
			setDrag({name: latest.current.nameOf(id), out: latest.current.canDrop(id, "")});
			frame = requestAnimationFrame(scroll);
		};
		const finish = drop => {
			const place = drop && active ? targetAt() : null;
			clearTimeout(timer);
			dragging.current = false;
			// The release after a drag is no click on the name or a button below the pointer.
			if (active) {
				const swallow = e => {
					e.preventDefault();
					e.stopPropagation();
				};
				window.addEventListener("click", swallow, {capture: true, once: true});
				setTimeout(() => window.removeEventListener("click", swallow, {capture: true}), 0);
			}
			cancelAnimationFrame(frame);
			for (const [type, listener, options] of listeners) window.removeEventListener(type, listener, options);
			if (root.hasPointerCapture?.(pointerId)) root.releasePointerCapture(pointerId);
			row?.removeAttribute("data-dragged");
			for (const el of places()) el.removeAttribute("data-drop");
			stop.current = null;
			setDrag(null);
			setOver(null);
			if (place !== null) latest.current.onDrop(id, place);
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
			placeGhost();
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
		// A finger sends its events to the handle. The list can change during a drag, so the box around it takes them.
		// A mouse needs no capture: the window gets its events, and the layer on top can show its cursor.
		if (pointerType !== "mouse") {
			try {
				root.setPointerCapture(pointerId);
			} catch {
				// The pointer is gone already. Then the events of the window are enough.
			}
		}
		stop.current = () => finish(false);
		if (rests) {
			timer = setTimeout(() => {
				begin();
				navigator.vibrate?.(10);
				aim();
			}, HOLD_MS);
		}
	};

	return <div ref={area} onPointerDown={start} onDragStart={e => {
		// The drag of the browser would end the one of this component.
		if (stop.current) e.preventDefault();
	}} onContextMenu={e => {
		// A long press on a handle or on a row must not open the menu of the browser.
		if (stop.current || e.target.closest?.("[data-drag-id]")) e.preventDefault();
	}}>
		{children}
		{drag ? createPortal(<>
			{/* A layer for the cursor. A class on the body would style the whole page again, which is slow with a long list. */}
			<div className="bag-drag-veil" aria-hidden="true" />
			{drag.out ? <div ref={bar} className="bag-drag-bar" data-drop-bag="" data-drop={over === "" ? "over" : "valid"}>{outLabel}</div> : null}
			<div ref={ghost} className="bag-drag-ghost" aria-hidden="true">
				<div className="bag-drag-ghost__name">{drag.name}</div>
				{over === null ? null : <div className="bag-drag-ghost__target">{"→ "}{placeLabel(over)}</div>}
			</div>
		</>, portalRoot()) : null}
	</div>;
}
