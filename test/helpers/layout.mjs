// Finds text that a person cannot read on a page: text on top of other text, text on top of a button, and text that a box
// cuts off or that needs a scroll to the side. Rule R13 of docs/UI-CHECKLIST.md.

/** Bars that scroll to the side on purpose. */
const SIDE_SCROLL = ".tabs, .steps";

/** The problems of the page as lines of text. An empty list is good. The whole page counts, not only the visible part. */
export const layoutProblems = page => page.evaluate(sideScroll => {
	const problems = new Set();
	const say = el => `"${(el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 60)}" (${el.tagName.toLowerCase()}${el.classList.length ? `.${[...el.classList].join(".")}` : ""})`;
	const extra = document.documentElement.scrollWidth - window.innerWidth;
	if (extra > 1) problems.add(`the page scrolls ${extra} px to the side`);

	/** The part of a rectangle that the boxes around it show, or null. */
	const visible = (rect, el) => {
		let {left, top, right, bottom} = rect;
		for (let box = el; box && box !== document.documentElement; box = box.parentElement) {
			const style = getComputedStyle(box);
			if (style.position === "fixed") break;
			if (box === document.body || (style.overflowX === "visible" && style.overflowY === "visible")) continue;
			const b = box.getBoundingClientRect();
			if (b.width <= 1 || b.height <= 1) return null; // a text for screen readers only
			if (left < b.left - 1.5 || right > b.right + 1.5) {
				const dots = style.textOverflow === "ellipsis" || style.webkitLineClamp !== "none";
				if (!dots && !box.matches(sideScroll)) problems.add(`cut off at the side: ${say(el)}`);
			}
			left = Math.max(left, b.left);
			right = Math.min(right, b.right);
			top = Math.max(top, b.top);
			bottom = Math.min(bottom, b.bottom);
			if (right - left < 1 || bottom - top < 1) return null;
		}
		if (left < -1.5 || right > window.innerWidth + 1.5) problems.add(`outside the window: ${say(el)}`);
		return {left, top, right, bottom};
	};
	/** Bars and dialogs lie over the page on purpose, so only things of the same layer count. */
	const layerOf = el => {
		for (let box = el; box; box = box.parentElement) if (["fixed", "sticky"].includes(getComputedStyle(box).position)) return box;
		return null;
	};
	const shown = el => el.checkVisibility({opacityProperty: true, visibilityProperty: true});

	const things = [];
	const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
	for (let node = walker.nextNode(); node; node = walker.nextNode()) {
		const el = node.parentElement;
		if (!node.data.trim() || el.closest("svg, option, script, style") || !shown(el)) continue;
		const range = document.createRange();
		range.selectNodeContents(node);
		for (const rect of range.getClientRects()) {
			const part = rect.width > 1 && rect.height > 1 ? visible(rect, el) : null;
			if (part) things.push({...part, el, text: true, layer: layerOf(el)});
		}
	}
	for (const el of document.querySelectorAll(".btn, .icon-btn")) {
		const part = shown(el) ? visible(el.getBoundingClientRect(), el) : null;
		if (part) things.push({...part, el, text: false, layer: layerOf(el)});
	}
	things.sort((a, b) => a.top - b.top);
	things.forEach((a, i) => {
		for (let k = i + 1; k < things.length && things[k].top < a.bottom; k++) {
			const b = things[k];
			if (a.layer !== b.layer || a.el === b.el || a.el.contains(b.el) || b.el.contains(a.el)) continue;
			const wide = Math.min(a.right, b.right) - Math.max(a.left, b.left);
			// The box of a glyph is a little higher than the line of a tight text.
			const high = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
			if (wide > 2 && high > 4) problems.add(`on top of each other: ${say(a.el)} and ${say(b.el)}`);
		}
	});
	return [...problems];
}, SIDE_SCROLL);

/**
 * Text that comes too close to the side of its box, as lines of text. An empty list is good. A box is the nearest element
 * with a border at a side, or a cell of the values of a fight. Rule R27 of docs/UI-CHECKLIST.md. `scope` is a selector.
 */
export const tightText = (page, scope, min = 3) => page.evaluate(({scope, min}) => {
	const problems = new Set();
	const isBox = el => el.matches(".stat-strip > .stat") || ["Left", "Right"].some(side => {
		const style = getComputedStyle(el);
		return parseFloat(style[`border${side}Width`]) > 0 && !style[`border${side}Color`].endsWith(", 0)");
	});
	for (const root of document.querySelectorAll(scope)) {
		const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
		for (let node = walker.nextNode(); node; node = walker.nextNode()) {
			const el = node.parentElement;
			const text = node.data.trim();
			if (!text || el.closest("svg, option") || !el.checkVisibility({opacityProperty: true, visibilityProperty: true})) continue;
			let box = el;
			while (box !== root && !isBox(box)) box = box.parentElement;
			const edge = box.getBoundingClientRect();
			const range = document.createRange();
			range.selectNodeContents(node);
			for (const rect of range.getClientRects()) {
				if (rect.width <= 1) continue;
				const gap = Math.min(rect.left - edge.left, edge.right - rect.right);
				if (gap < min) problems.add(`${Math.round(gap * 10) / 10} px: "${text.slice(0, 40)}" in .${[...box.classList].join(".")}`);
			}
		}
	}
	return [...problems];
}, {scope, min});
