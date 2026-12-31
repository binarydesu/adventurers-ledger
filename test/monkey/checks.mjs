// What must be true after each step of the monkey.

/** Text that a page must never show, and what it means. */
const BAD_TEXT = [
	[/\bNaN\b/, "a number that is none"],
	[/\bundefined\b/, "a missing value"],
	[/\bnull\b/, "an empty value"],
	[/\bInfinity\b/, "a number without end"],
	[/\[object /, "an object in place of a text"],
	[/\{@\w+/, "a tag of the data"],
	[/\{\w+\}/, "a place in a text that nothing filled"],
	[/^[a-z]+(?:\.[a-z]\w*)+$/i, "the key of a text"],
];

/** The first problem in a list of texts, or null. */
export function badText (texts) {
	for (const text of texts) {
		for (const [pattern, meaning] of BAD_TEXT) {
			const found = pattern.exec(text);
			if (found) return `${meaning}: "${text.slice(Math.max(0, found.index - 40), found.index + 40).trim()}"`;
		}
	}
	return null;
}

/** Two problems with the same key are the same one: the numbers and the ids in the message do not count. */
export const problemKey = ({rule, message}) => `${rule}: ${message.replace(/\b[a-z0-9]{12,}\b/gi, "…").replace(/\d+/g, "#")}`.slice(0, 200);

/** Where two values differ first, as "path: before -> after", or null. */
export function firstDifference (before, after, path = "") {
	if (Object.is(before, after)) return null;
	const both = [before, after];
	if (both.every(v => v && typeof v === "object") && Array.isArray(before) === Array.isArray(after)) {
		for (const key of new Set(both.flatMap(Object.keys))) {
			const found = firstDifference(before[key], after[key], path ? `${path}.${key}` : key);
			if (found) return found;
		}
		return null;
	}
	return `${path}: ${JSON.stringify(before)} -> ${JSON.stringify(after)}`.slice(0, 300);
}

/** Runs in the page: all texts that a person can see or hear, and what else the checks need. */
export function look () {
	const texts = [];
	const shown = el => el.checkVisibility({visibilityProperty: true});
	const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
	for (let node = walker.nextNode(); node; node = walker.nextNode()) {
		const el = node.parentElement;
		if (node.data.trim() && !el.closest("script, style, textarea") && shown(el)) texts.push(node.data.trim());
	}
	for (const el of document.querySelectorAll("[aria-label], [title], [data-tip], input[placeholder]")) {
		if (shown(el)) for (const name of ["aria-label", "title", "data-tip", "placeholder"]) if (el.getAttribute(name)) texts.push(el.getAttribute(name));
	}
	for (const el of document.querySelectorAll("input:not([type=checkbox], [type=radio])")) if (shown(el) && el.value) texts.push(el.value);
	const main = document.querySelector("main");
	return {
		texts,
		empty: !main?.innerText.trim(),
		loading: Boolean(document.querySelector("main .spinner:not(.flist__more *)")),
		ranText: Boolean(window.monkeyRan),
	};
}
