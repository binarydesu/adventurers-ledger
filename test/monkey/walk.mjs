// One walk of the monkey: a start, then steps. After each step, the checks must hold.
import {chanceOf, seedPage} from "./chance.mjs";
import {badText, firstDifference, look} from "./checks.mjs";
import {DEVICES, goToStart} from "./start.mjs";
import {addressOf, closeDialog, nextStep, offers, useTarget, waitForRest} from "./steps.mjs";

const HANGS_AFTER = 20_000;
const LOOK_AGAIN = 500; // ms. A text that shows only for a moment, while the page draws, is no problem.
/** The browser reports each answer with an error status. The checks count only those of the server itself, below. */
const EXPECTED_ERRORS = [
	/^Failed to load resource/,
	/Failed to execute 'setLocalDescription'/, // Chromium refuses a connection now and then. The app then tries again.
];

/** A rule of the monkey that does not hold. */
class Problem extends Error {
	constructor (rule, message) {
		super(message);
		this.rule = rule;
	}
}

const isLocal = url => ["127.0.0.1", "localhost"].includes(new URL(url).hostname) || !/^(http|ws)/.test(url);

/** A browser of its own for one person at the table. It reaches only the test server. */
async function openPage (browser, server, start, seed, problems) {
	// Playwright cannot emulate a phone in Firefox. There, a phone is a narrow window with a touch screen.
	const {isMobile, ...device} = DEVICES[start.device];
	const context = await browser.newContext({...device, ...(browser.browserType().name() === "firefox" ? {} : {isMobile}), serviceWorkers: "block"});
	context.setDefaultTimeout(15_000);
	await context.route(url => !isLocal(url.href), route => route.abort());
	await server.joinNet?.(context);
	await context.addInitScript(seedPage, seed);
	const page = await context.newPage();
	context.on("page", other => other.close().catch(() => {}));
	page.on("pageerror", e => problems.push(new Problem("error on the page", `${e.message}\n${e.stack || ""}`)));
	page.on("console", m => {
		if (m.type() === "error" && !EXPECTED_ERRORS.some(pattern => pattern.test(m.text()))) problems.push(new Problem("error in the console", m.text()));
	});
	page.on("response", r => {
		if (r.status() >= 500 && isLocal(r.url())) problems.push(new Problem("error of the server", `${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`));
	});
	// "Leave the page?" comes when a change is not saved yet.
	page.on("dialog", dialog => dialog.accept().catch(() => {}));
	page.on("download", download => download.cancel().catch(() => {}));
	return page;
}

const inTime = (promise, what) => {
	let timer;
	const late = new Promise((_, reject) => {
		timer = setTimeout(() => reject(new Problem("the page hangs", what)), HANGS_AFTER);
	});
	return Promise.race([promise, late]).finally(() => clearTimeout(timer));
};

/** Runs in the page: its address without ids, and the title of the open dialog. */
const placeOf = () => [
	window.location.hash.replace(/^#/, "").replace(/\?.*/, "").replace(/[a-z0-9]{12,}|[A-Z0-9.]{40,}/g, ":id"),
	[...document.querySelectorAll(".modal h3")].at(-1)?.innerText.replace(/\d+/g, "#").slice(0, 40),
].filter(Boolean).join(" > ");

/** Asks the page. A step can load the page again, and then the question goes to the new one. */
async function ask (question, tries = 3) {
	try {
		return await question();
	} catch (e) {
		if (tries <= 1 || !/Execution context was destroyed|navigation/i.test(e.message)) throw e;
		await new Promise(resolve => setTimeout(resolve, 200));
		return ask(question, tries - 1);
	}
}

/**
 * When the page is about to close, the app saves at once and says whether a change waits. Gives false for an open form, which
 * saves only with its button.
 */
async function allSaved (page) {
	for (let quiet = 0, tries = 0; quiet < 3; tries++) {
		if (tries > 100 && await page.locator(".modal").count()) return false;
		if (tries > 100) throw new Problem("a change is not saved", await page.evaluate(() => window.location.hash));
		quiet = await page.evaluate(() => window.dispatchEvent(new Event("beforeunload", {cancelable: true}))) ? quiet + 1 : 0;
		await page.waitForTimeout(40);
	}
	return true;
}

/** Runs in the page: the open tab of a sheet and all that it shows, without the messages that come and go. Null on another page. */
function openSheet () {
	const tab = document.querySelector(".sheet-tabs [role=tab][aria-selected=true]")?.innerText;
	if (!tab || document.querySelector(".modal")) return null;
	const passes = el => !el.closest(".alert, .banner, .sheet-tabs"); // the bar with the tabs has more on it after a scroll
	const texts = [];
	const walker = document.createTreeWalker(document.querySelector("main"), NodeFilter.SHOW_TEXT);
	for (let node = walker.nextNode(); node; node = walker.nextNode()) if (node.data.trim() && passes(node.parentElement)) texts.push(node.data.trim());
	const fields = [...document.querySelectorAll("main input[type=number], main input[type=checkbox]")].filter(passes);
	return {tab, texts, fields: fields.map(el => `${el.getAttribute("aria-label") || el.labels?.[0]?.innerText || el.id}: ${el.type === "checkbox" ? el.checked : el.value}`)};
}

/** Opens the sheet again on this tab. So the text does not depend on what is folded out, only on the character. */
async function openTab (page, address, tab) {
	await page.evaluate(() => {
		window.location.hash = "/parties";
	});
	await waitForRest(page);
	await page.evaluate(to => {
		window.location.hash = to;
	}, address);
	// Not a click of the mouse: the dice log can lie over the tabs, until the user scrolls or closes it.
	await page.locator(".sheet-tabs").getByRole("tab", {name: tab, exact: true}).dispatchEvent("click");
	await waitForRest(page);
	await page.waitForTimeout(300);
	return page.evaluate(openSheet);
}

/**
 * The stored characters when all is saved. At a table, it waits until both browsers have the same. Null when that
 * is not possible: a form is open, or the connection is away and the reload brings the changes of the other one.
 */
async function savedCharacters (page, server, pages) {
	for (const one of pages) if (!await allSaved(one)) return null;
	const byId = async one => Object.fromEntries((await server.stored(one)).characters.map(c => [c.id, c.data]));
	for (let tries = 0; tries < 20; tries++) {
		const [mine, ...others] = await Promise.all([page, ...pages.filter(one => one !== page)].map(byId));
		const differs = others.some(theirs => Object.keys(mine).some(id => id in theirs && firstDifference(mine[id], theirs[id])));
		if (!differs) return mine;
		await page.waitForTimeout(200);
	}
	return null;
}

/** Loads the page again when all is saved. The characters must be the same, and the sheet must show the same. */
async function reloadAndCompare (page, server, pages) {
	const before = await savedCharacters(page, server, pages);
	await waitForRest(page);
	if (!before) return void await page.reload();
	const address = new URL(page.url()).hash.slice(1);
	const tab = (await page.evaluate(openSheet))?.tab;
	const shown = tab && await openTab(page, address, tab);
	await page.reload();
	await waitForRest(page);
	const after = Object.fromEntries((await server.stored(page)).characters.map(c => [c.id, c.data]));
	const different = firstDifference(before, after);
	if (different) throw new Problem("another character after a reload", different);
	if (!tab) return;
	let other = firstDifference(shown, await openTab(page, address, tab));
	// Some parts load after the page, for example the values of a companion.
	for (let tries = 0; other && tries < 30; tries++) {
		await page.waitForTimeout(100);
		other = firstDifference(shown, await page.evaluate(openSheet));
	}
	if (other) throw new Problem("another sheet after a reload", other);
}

async function take (page, step, server, pages) {
	const touch = Boolean(server.touch);
	switch (step.do) {
		case "click": case "fill": case "select": return useTarget(page, step, touch);
		case "close": {
			const problem = await closeDialog(page, step.how, touch);
			if (problem) throw new Problem("a dialog does not close", problem);
			return true;
		}
		case "go": {
			const address = addressOf(step, await server.stored(page));
			if (!address) return false;
			await page.evaluate(to => {
				window.location.hash = to;
			}, address);
			return true;
		}
		case "reload": return step.at === "once" ? page.reload() : reloadAndCompare(page, server, pages);
		case "back": case "forward": {
			const before = page.url();
			// Not at once: a step to another document can end the page before the call has its answer.
			await page.evaluate(way => void setTimeout(() => window.history[way]()), step.do);
			await page.waitForTimeout(100);
			await page.waitForLoadState();
			// Behind the first page of the app is an empty one, or the data page of the start.
			if (!page.url().startsWith(server.home)) await page.goto(before);
			return true;
		}
		default: throw new Error(`Unknown step: ${step.do}`);
	}
}

async function check (page) {
	await ask(() => waitForRest(page));
	const problemOf = ({texts, empty, loading, ranText}) => {
		if (ranText) return new Problem("a text ran as code", "A typed text became a part of the page");
		if (empty) return new Problem("the page is empty", "No text in the page");
		if (loading) return new Problem("the page does not load", "It still loads after 10 seconds");
		const bad = badText(texts);
		return bad ? new Problem("a wrong text", bad) : null;
	};
	if (!problemOf(await ask(() => page.evaluate(look)))) return;
	await page.waitForTimeout(LOOK_AGAIN);
	const problem = problemOf(await ask(() => page.evaluate(look)));
	if (problem) throw problem;
}

/**
 * Walks from `start`. With `steps`, it plays these. Without, it finds `length` steps with the chance of the seed. Gives the
 * steps that it took, the places that it saw, how many steps found nothing to do, and the first problem as {rule, message,
 * address} or null.
 */
export async function walk (browser, server, {seed, start, steps = null, length = 60, picture = null}) {
	const problems = [];
	const taken = [];
	const places = new Set();
	let missed = 0;
	const count = start.page === "table" ? 2 : 1;
	const pages = [];
	const chance = chanceOf(seed + 1);
	const used = new Map();
	const touch = Boolean(DEVICES[start.device].hasTouch);
	let page;
	const step = async next => {
		page = pages[next.who || 0] || pages[0];
		if (await inTime(take(page, next, {...server, touch}, pages), `${next.do} ${next.name || next.to || ""}`) === false) missed++;
		for (const one of pages) await inTime(check(one), "after the step");
		places.add(await ask(() => page.evaluate(placeOf)));
		if (problems.length) throw problems[0];
	};
	try {
		for (let i = 0; i < count; i++) pages.push(await openPage(browser, server, start, seed + i, problems));
		await goToStart(pages, server, start);
		page = pages[0];
		await check(page);
		if (problems.length) throw problems[0];
		for (let i = 0; i < (steps ? steps.length : length); i++) {
			let next = steps?.[i];
			if (!next) {
				const who = chance.rand(count) - 1;
				const found = await ask(() => pages[who].evaluate(offers));
				next = nextStep(found, {chance, used, avoid: server.avoid});
				if (who) next.who = who;
			}
			taken.push(next);
			await step(next);
		}
		return {steps: taken, places, missed, problem: null};
	} catch (e) {
		if (picture) await (page || pages.at(-1))?.screenshot({path: picture}).catch(() => {});
		const rule = e instanceof Problem ? e.rule : taken.length ? "the walk stopped" : "the start failed";
		return {steps: taken, places, missed, problem: {rule, message: e.message, address: page?.url().split("#")[1] || ""}};
	} finally {
		await Promise.all(pages.map(one => one.context().close().catch(() => {})));
	}
}
