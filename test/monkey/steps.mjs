// The steps of the monkey: which ones a page offers, and how to take one. A step is plain data, so a file can keep it.

/** Pages that the monkey opens by their address. ":c" is a character and ":p" a party. */
const PLACES = [
	"/", "/new", "/parties", "/c/:c/sheet", "/c/:c/sheet", "/c/:c/build/class", "/c/:c/build/abilities", "/c/:c/build/spells", "/c/:c/build/equipment",
	"/c/:c/build/review", "/c/:c/levelup", "/c/:c/plan", "/c/:c/print", "/party/:p", "/party/:p/initiative", "/party/:p/treasury", "/party/:p/notes",
	"/party/:p/prepare", "/party/:p/settings",
];
const NUMBERS = ["", "0", "-1", "1", "7", "20", "99999", "1.5", "+3", "-5"];
const TEXTS = ["", "Ada", "   ", "test", "0", "1d6+2", "Zoë \"Bo\" O'Neill & Co. 🐉", "constructor", "<img src=x onerror=\"window.monkeyRan=1\">", "A long name without an end ".repeat(12)];
const LONG_WAIT = 10_000;

/** Runs in the page: what a person could use now. A dialog lies over the page, so only the top one counts. */
export function offers () {
	const dialogs = [...document.querySelectorAll(".modal")].filter(el => el.checkVisibility());
	const top = dialogs.at(-1) || document.body;
	const seen = new Map();
	const list = [];
	window.monkeyTargets = [];
	for (const el of top.querySelectorAll("a[href^='#'], button, input, select, textarea, summary, [role=button], [role=tab]")) {
		if (el.disabled || el.type === "file" || el.type === "color" || !el.checkVisibility({visibilityProperty: true})) continue;
		const box = el.getBoundingClientRect();
		if (box.width < 2 || box.height < 2) continue;
		const tag = el.tagName.toLowerCase();
		const field = tag === "textarea" || (tag === "input" && !["checkbox", "radio", "range", "button"].includes(el.type));
		const label = el.getAttribute("aria-label") || (field || tag === "select" ? el.labels?.[0]?.innerText || el.placeholder || el.id : el.innerText || el.labels?.[0]?.innerText) || el.title || el.className;
		const name = `${tag} ${String(label).trim().replace(/\s+/g, " ").slice(0, 60)}`;
		const nth = seen.get(name) || 0;
		seen.set(name, nth + 1);
		window.monkeyTargets.push(el);
		const options = tag === "select" ? [...el.options].filter(o => !o.disabled).length : 0;
		list.push({name, nth, kind: field ? "fill" : tag === "select" ? "select" : "click", number: el.type === "number" || el.inputMode === "numeric", options});
	}
	return {dialogs: dialogs.length, list};
}

/** The next step. `used` counts how often the walk used each name, so that it does not press the same button all the time. */
export function nextStep ({dialogs, list}, {chance, used, avoid}) {
	const targets = list.filter(({name}) => !avoid.some(pattern => pattern.test(name)));
	const kind = chance.weighted(dialogs
		? [[70, "use"], [22, "close"], [4, "back"], [4, "reload"]]
		: [[84, "use"], [5, "back"], [1, "forward"], [5, "reload"], [5, "go"]]);
	if (kind === "close") return {do: "close", how: chance.one(["Escape", "button", "outside"])};
	if (kind === "go" || (kind === "use" && !targets.length && !dialogs)) return {do: "go", to: chance.one(PLACES), n: chance.rand(4) - 1};
	if (kind === "reload") return {do: "reload", at: chance.one(["rest", "rest", "once"])};
	if (kind !== "use" || !targets.length) return {do: kind === "use" ? "back" : kind};
	const target = chance.weighted(targets.map(t => [Math.max(1, Math.round(60 / (1 + (used.get(t.name) || 0)) ** 2)), t]));
	used.set(target.name, (used.get(target.name) || 0) + 1);
	const step = {do: target.kind, name: target.name, ...(target.nth ? {nth: target.nth} : {})};
	if (target.kind === "fill") return {...step, text: chance.one(target.number ? NUMBERS : TEXTS), then: chance.one(["Enter", "Tab", "Tab", "nothing"])};
	if (target.kind === "select") return {...step, option: chance.rand(Math.max(1, target.options)) - 1};
	return chance.often(4) ? {...step, twice: true} : step;
}

/** Waits until the page stands still: no change for a short time, and nothing loads. */
export function rest (longest) {
	return new Promise(resolve => {
		const start = performance.now();
		let last = start;
		const observer = new MutationObserver(() => {
			last = performance.now();
		});
		observer.observe(document.documentElement, {childList: true, subtree: true, attributes: true, characterData: true});
		const timer = setInterval(() => {
			const now = performance.now();
			const busy = document.querySelector("main .spinner:not(.flist__more *)") || !document.querySelector("main")?.innerText.trim();
			if (now - start < longest && (now - last < 40 || busy) && (busy || now - start < 1500)) return;
			clearInterval(timer);
			observer.disconnect();
			resolve();
		}, 15);
	});
}

export const waitForRest = page => page.evaluate(rest, LONG_WAIT);

/** Runs in the page: brings the target into view. Gives the point for the click, or null when something lies over it. */
function pointOf (at) {
	const el = window.monkeyTargets[at];
	el.scrollIntoView({block: "center", inline: "center", behavior: "instant"});
	const box = el.getClientRects()[0];
	if (!box) return null;
	const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
	const hit = document.elementFromPoint(x, y);
	return hit && (el.contains(hit) || hit.contains(el) || [...el.labels || []].some(l => l.contains(hit))) ? {x, y} : null;
}

async function press (page, {x, y}, {touch, twice}) {
	for (let i = twice ? 2 : 1; i > 0; i--) await (touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
}

/** Takes a step that uses a part of the page. Gives false when the page has no such part, as in a shortened walk. */
export async function useTarget (page, step, touch) {
	const {list} = await page.evaluate(offers);
	const at = list.findIndex(({name, nth}) => name === step.name && nth === (step.nth || 0));
	if (at < 0) return false;
	if (step.do === "select") {
		const el = (await page.evaluateHandle(i => window.monkeyTargets[i], at)).asElement();
		const value = await el.evaluate((select, n) => [...select.options].filter(o => !o.disabled)[n]?.index, step.option);
		if (value === undefined) return false;
		await el.selectOption({index: value}, {timeout: 3000});
		return true;
	}
	const point = await page.evaluate(pointOf, at);
	if (!point) return false;
	await press(page, point, {touch, twice: step.twice});
	if (step.do !== "fill") return true;
	await page.keyboard.press("ControlOrMeta+A");
	await page.keyboard.press("Delete");
	if (step.text) await page.keyboard.insertText(step.text);
	if (step.then !== "nothing") await page.keyboard.press(step.then);
	return true;
}

/** Runs in the page: the number of dialogs, the title of the top one, and the point of its button "Close" or null. */
function topDialog () {
	const all = [...document.querySelectorAll(".modal")].filter(el => el.checkVisibility());
	const box = all.at(-1);
	if (!box) return null;
	window.monkeyDialog = box;
	const {left, top, width, height} = (box.querySelector(".modal__close") || box).getBoundingClientRect();
	const [x, y] = [left + width / 2, top + height / 2];
	const hit = document.elementFromPoint(x, y);
	return {title: box.querySelector("h3")?.innerText || "", point: hit?.closest(".modal__close") ? {x, y} : null};
}

/** Closes the top dialog. Gives a problem as text when it stays, else null. */
export async function closeDialog (page, how, touch) {
	const dialog = await page.evaluate(topDialog);
	if (!dialog) return null;
	if (how === "button") {
		if (!dialog.point) return `The button "Close" is not on the screen: ${dialog.title}`;
		await press(page, dialog.point, {touch});
	} else if (how === "outside") await press(page, {x: 2, y: 2}, {touch});
	else await page.keyboard.press("Escape");
	await waitForRest(page);
	// A question such as "Discard the changes" can lie over it now.
	const stays = await page.evaluate(() => window.monkeyDialog && [...document.querySelectorAll(".modal")].filter(el => el.checkVisibility()).at(-1) === window.monkeyDialog);
	// A click beside a dialog that fills the window of a phone hits the dialog.
	return stays && how !== "outside" ? `It stays after ${how === "button" ? "a click on \"Close\"" : how}: ${dialog.title}` : null;
}

/** The address for a step "go", or null when there is no such character or party. */
export function addressOf ({to, n}, {characters, parties}) {
	const one = list => list[n % list.length]?.id;
	const [character, party] = [one(characters), one(parties)];
	if ((to.includes(":c") && !character) || (to.includes(":p") && !party)) return null;
	return to.replace(":c", character).replace(":p", party);
}

/** A step in words, for a person who repeats it by hand. */
export function sayStep (step) {
	const who = step.who ? "The player: " : "";
	const which = step.nth ? ` (number ${step.nth + 1})` : "";
	const [, tag, label] = /^(\w+) ?(.*)$/s.exec(step.name || "none") || [];
	switch (step.do) {
		case "click": return `${who}${step.twice ? "double click" : "click"} on ${tag} "${label}"${which}`;
		case "fill": return `${who}type ${JSON.stringify(step.text)} into "${label}"${which}${step.then === "nothing" ? "" : `, then ${step.then}`}`;
		case "select": return `${who}choose option ${step.option + 1} of "${label}"${which}`;
		case "close": return `${who}close the dialog with ${step.how}`;
		case "go": return `${who}open ${step.to} (number ${step.n + 1})`;
		case "reload": return `${who}reload${step.at === "once" ? " at once" : " when all is saved"}`;
		default: return `${who}${step.do}`;
	}
}
