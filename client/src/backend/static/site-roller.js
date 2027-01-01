// The dice roller of the 5etools site, in the lower corner of each of its pages. The Ledger puts its rolls there, so the
// page has one dice log and not two. All that this file expects of the site is in the table of docs/STATIC.md.

/** The name stands in the HTML of the site, and the one of another player comes from outside. */
const safeName = name => name.replace(/</g, "‹").replace(/>/g, "›");

/** The dice roller, or null when this site has none that the Ledger knows. Ask after the scripts of the site have run. */
export function siteRoller (site = globalThis) {
	const dice = site.Renderer?.dice;
	const box = typeof dice?.addRoll === "function" && typeof dice.getRoller === "function" ? dice.getRoller() : null;
	const opener = site.document?.querySelector(".rollbox-min");
	const [head, list, input] = [".head-roll", ".out-roll", ".ipt-roll"].map(name => box?.querySelector(name));
	if (!opener || !head || !list || !input) return null;

	const isOpen = () => site.getComputedStyle(box).display !== "none";
	const close = () => {
		if (isOpen()) head.click();
	};
	/** The site moves the focus to its field. Here it stays: a roll must not move it, and a phone would show its keyboard. */
	const open = () => {
		if (isOpen()) return;
		const focused = site.document.activeElement;
		opener.click();
		input.blur();
		focused?.focus?.({preventScroll: true});
	};

	/** Put a roll at the end. A closed roller stays closed. Gives the function that takes the roll out again. */
	const add = (name, node) => {
		const wasOpen = isOpen();
		dice.addRoll({rolledBy: {name: safeName(name)}, ele: node});
		if (!list.contains(node)) throw new Error("The dice roller of the site did not take the roll");
		if (!wasOpen) close();
		return () => remove(node);
	};

	/** A line between the rolls and the field. */
	const addLine = node => {
		input.before(node);
		return () => node.remove();
	};

	/** `take(text)` gets what the user types. It returns true when the site must not roll it. */
	const onEnter = take => {
		const onKey = e => {
			if (e.key !== "Enter" || e.target !== input || !take(input.value)) return;
			e.preventDefault();
			e.stopPropagation();
			input.value = "";
		};
		box.addEventListener("keypress", onKey, true); // before the listener of the site
		return () => box.removeEventListener("keypress", onKey, true);
	};

	/** `onOpen(isOpen)` after each change, and `onClear()` after the command "/clear" of the site. */
	const watch = ({onOpen, onClear}) => {
		let was = isOpen();
		const shown = new site.MutationObserver(() => {
			if (isOpen() === was) return;
			was = !was;
			onOpen(was);
		});
		shown.observe(box, {attributes: true});
		const cleared = new site.MutationObserver(() => {
			if (!list.childElementCount) onClear();
		});
		cleared.observe(list, {childList: true});
		return () => [shown, cleared].forEach(one => one.disconnect());
	};

	return {open, close, add, addLine, onEnter, watch};
}

/**
 * Take a roll out. The site has one group for the rolls of one name in a row, with the name after it. An empty group goes
 * too, but not the newest one: the site still adds to it.
 */
function remove (node) {
	const item = node.closest(".out-roll-item") || node;
	const group = item.parentElement;
	item.remove();
	if (!group?.matches(".out-roll-wrp") || group.childElementCount || !group.previousElementSibling) return;
	if (group.nextElementSibling?.matches(".out-roll-id")) group.nextElementSibling.remove();
	group.remove();
}
