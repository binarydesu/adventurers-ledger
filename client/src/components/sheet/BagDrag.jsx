// Drag and drop for the inventory: an item goes into a bag, into another one, or out of all bags.
// Pointer events serve mouse, pen and touch (HTML drag and drop does not work on touch). A drag starts on a handle
// (`data-drag-id`) or anywhere on a row (`data-drag-row`), but not on its fields. A mouse drags after a short move.
// A finger on a row drags after a short rest, so that a swipe still scrolls. Only the handle has
// `touch-action: none`.
// A place to drop has `data-drop-bag` (see bag-drag-places.js).
import {useEffect, useLayoutEffect, useRef, useState} from "react";
import {createPortal} from "react-dom";
import {portalRoot} from "../../lib/page.js";
import {pressedItem, startDrag} from "./bag-drag-session.js";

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
		/** The label stays 4 px inside of the window. */
		const inside = (at, room) => Math.round(Math.max(4, Math.min(at, room - 4)));
		el.style.transform = `translate(${inside(left, document.documentElement.clientWidth - width)}px, ${inside(top, window.innerHeight - height)}px)`;
	};
	// A new label or a new text in it has another size, so it needs a place again, before the browser paints it.
	useLayoutEffect(placeGhost);

	const start = down => {
		const press = pressedItem(down.target);
		if (!press || disabled || stop.current || !down.isPrimary || down.button !== 0) return;
		if (press.handle) down.preventDefault(); // no text selection
		// With marked text on the page, the browser would drag this text in place of the item.
		window.getSelection()?.removeAllRanges();
		const end = () => {
			dragging.current = false;
			stop.current = null;
			setDrag(null);
			setOver(null);
		};
		const show = label => {
			dragging.current = true;
			setDrag(label);
		};
		stop.current = startDrag({
			down, press, root: down.currentTarget, pointer, bar, calls: () => latest.current, onStart: show, onOver: setOver, onMove: placeGhost, onEnd: end,
		});
	};
	// The drag of the browser would end the one of this component.
	const noDragOfTheBrowser = e => {
		if (stop.current) e.preventDefault();
	};
	// A long press on a handle or on a row must not open the menu of the browser.
	const noMenu = e => {
		if (stop.current || e.target.closest?.("[data-drag-id]")) e.preventDefault();
	};

	return <div ref={area} onPointerDown={start} onDragStart={noDragOfTheBrowser} onContextMenu={noMenu}>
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
