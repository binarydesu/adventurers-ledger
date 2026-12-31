// Makes the pictures in docs/screenshots with the hosted edition and synthetic data. Run: WITH_DEMO=1 npm run build:hosted && node test/screenshots.mjs
import {spawn} from "node:child_process";
import path from "node:path";
import {chromium} from "@playwright/test";
import {useBroker} from "./hosted/broker.mjs";

const PORT = 8196;
const PAGE = `http://127.0.0.1:${PORT}/adventurers-ledger/`;
const OUT = path.resolve(import.meta.dirname, "../docs/screenshots");
const SHARP = 1.5;
const DESK = {viewport: {width: 1280, height: 860}, deviceScaleFactor: SHARP};
const PHONE = {viewport: {width: 390, height: 844}, deviceScaleFactor: SHARP, hasTouch: true, isMobile: true};

const server = spawn(process.execPath, [path.resolve(import.meta.dirname, "hosted/hosted-server.mjs")], {env: {...process.env, E2E_PORT: String(PORT)}, stdio: ["ignore", "pipe", "inherit"]});
process.on("exit", () => server.kill());
const browser = await chromium.launch({channel: process.env.PW_CHANNEL || undefined});

/** A browser of its own, with the data and with the pictures of the characters. */
async function open (options) {
	const context = await browser.newContext(options);
	await useBroker(context);
	const page = await context.newPage();
	page.setDefaultTimeout(10_000);
	await page.goto(PAGE);
	await page.getByLabel("Address of the 5etools copy").fill(`http://127.0.0.1:${PORT + 1}/5etools/`);
	await page.getByRole("button", {name: "Use this data"}).click();
	await page.getByText("No characters yet.").waitFor();
	return page;
}
async function build (page, name, cls, background, level) {
	await page.goto(`${PAGE}#/new`);
	await page.locator("button.method", {hasText: "Quick build"}).click();
	await page.selectOption("select[aria-label='Class']", {label: cls});
	await page.selectOption("select[aria-label='Species']", {label: "Testling (TST)"});
	await page.selectOption("select[aria-label='Background']", {label: background});
	await page.fill("#nc-name", name);
	await page.fill("#nc-level", String(level));
	await page.getByRole("button", {name: "Create", exact: true}).click();
	await page.locator(".sheet-name", {hasText: name}).waitFor();
}
/** The messages at the edge of the window are not in the picture, and nothing moves. */
async function shot (page, name, options) {
	await page.mouse.move(0, 0);
	await page.locator(".toasts > *").first().waitFor({state: "detached"});
	await page.evaluate(() => document.fonts.ready);
	await page.screenshot({path: path.join(OUT, name), animations: "disabled", ...options});
	console.log(name);
}
async function join (page, link, who) {
	await page.goto(link);
	await page.selectOption("#pj-char", {index: 1});
	await page.fill("#player-name", who);
	await page.getByRole("button", {name: "Join party"}).click();
	await page.locator(".party-head .live-dot").waitFor();
}

try {
	await new Promise(resolve => server.stdout.once("data", resolve));

	const [dm, fighter, wizard] = await Promise.all([open(DESK), open(DESK), open(DESK)]);
	await dm.goto(`${PAGE}#/new`);
	await dm.locator("button.method", {hasText: "Guided"}).click();
	await dm.fill("#nc-name", "New Hero");
	await dm.getByRole("button", {name: "Create", exact: true}).click();
	await dm.getByText("Fighter", {exact: true}).first().click();
	await dm.getByText("Test feature Weapon Mastery.").first().waitFor();
	await shot(dm, "1-builder.png");

	await build(fighter, "Ser Example", "Fighter (TST)", "Sentinel (TST)", 5);
	await shot(fighter, "2-sheet.png");
	await build(wizard, "Mage Sample", "Wizard (TST)", "Sentinel (TST)", 4);

	await dm.goto(`${PAGE}#/parties`);
	await dm.fill("#player-name", "Mira");
	await dm.fill("#pc-name", "The Testers");
	await dm.getByRole("button", {name: "Create party"}).click();
	// A new party allows only the official books, and the synthetic data is in none of them.
	await dm.locator(".tabs").getByText("Settings", {exact: true}).click();
	await dm.getByRole("combobox", {name: "Allowed sources"}).selectOption("all");
	await dm.getByText("Saved", {exact: true}).first().waitFor();
	await dm.getByText("Saved", {exact: true}).first().waitFor();
	await dm.locator(".tabs").getByText("Group", {exact: true}).click();
	await dm.getByRole("button", {name: "Open the table"}).click();
	const link = await dm.getByLabel("Invite link").inputValue();
	await join(fighter, link, "Paul");
	await join(wizard, link, "Kim");
	await dm.getByText("Players connected: 2").waitFor();
	const invite = dm.getByRole("button", {name: "Invite link"});
	if (await invite.getAttribute("aria-expanded") === "true") await invite.click();
	await shot(dm, "3-party-table.png", {clip: {x: 0, y: 0, width: 1280, height: 550}});

	// The picture in the preview of a link to the hosted edition: the demo, because it has only the free rules.
	const demo = await (await browser.newContext({viewport: {width: 1200, height: 630}})).newPage();
	await demo.goto(`${PAGE}?demo#/c/demo-mara/sheet`);
	await demo.locator(".sheet-name").waitFor();
	await shot(demo, "../../client/preview.png");

	const phone = await open(PHONE);
	await phone.getByRole("button", {name: "More pages"}).click();
	await phone.getByRole("button", {name: "Night mode"}).click();
	await build(phone, "Ser Example", "Fighter (TST)", "Sentinel (TST)", 5);
	await shot(phone, "4-phone-night.png");
} finally {
	await browser.close();
	server.kill();
}
