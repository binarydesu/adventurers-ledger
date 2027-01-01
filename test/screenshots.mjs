// Makes the pictures of the README and of the guide (docs/screenshots) and the picture in the preview of a link
// (client/preview.png). All pictures show the static edition in night mode. The data is the free rules of the demo
// (client/demo/srd), so no picture has other content of a book. Run: npm run build:static && node test/screenshots.mjs
import {spawn} from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {chromium} from "@playwright/test";
import {demoStart} from "../client/demo/start.mjs";

const PORT = 8196;
const PAGE = `http://127.0.0.1:${PORT}/ledger.html`;
const ROOT = path.resolve(import.meta.dirname, "..");
const OUT = path.join(ROOT, "docs/screenshots");
const SHARP = 1.5;
const DESK = {viewport: {width: 1280, height: 860}, deviceScaleFactor: SHARP};
const PHONE = {viewport: {width: 390, height: 844}, deviceScaleFactor: SHARP, hasTouch: true, isMobile: true};

// The stand-in for the 5etools site gets its data from this folder.
const data = await fs.mkdtemp(path.join(os.tmpdir(), "ledger-pictures-"));
await fs.cp(path.join(ROOT, "client/demo/srd"), path.join(data, "data"), {recursive: true});
const server = spawn(process.execPath, [path.join(ROOT, "test/static/site-server.mjs"), "stand-in", data], {env: {...process.env, E2E_PORT: String(PORT)}, stdio: ["ignore", "pipe", "inherit"]});
process.on("exit", () => server.kill());
const browser = await chromium.launch({channel: process.env.PW_CHANNEL || undefined});
const rows = await demoStart();

/** A browser of its own, in night mode, with the characters and the party of the demo. */
async function open (options) {
	const context = await browser.newContext({...options, colorScheme: "dark"});
	await context.addInitScript(() => document.addEventListener("DOMContentLoaded", () => {
		document.documentElement.classList.add("ve-night-mode");
		// The stand-in has no margin around the app, and no text must touch the edge of a picture.
		document.head.insertAdjacentHTML("beforeend", "<style>#ledger-app { padding: 0 16px; }</style>");
	}));
	const page = await context.newPage();
	page.setDefaultTimeout(10_000);
	await page.goto(`${PAGE}#/`);
	await page.getByText("No characters yet.").waitFor();
	await page.evaluate(store, rows);
	await page.reload();
	await page.getByText("Mara Tidewell").first().waitFor();
	return page;
}

/** Runs in the page: writes the rows into the database of the app (client/src/backend/static/db.js). */
async function store (docs) {
	const db = await new Promise((resolve, reject) => {
		const request = indexedDB.open("adventurers-ledger");
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});
	const tx = db.transaction("rows", "readwrite");
	const table = tx.objectStore("rows");
	for (const row of docs) table.put({...row, rev: 2});
	table.put({key: "#rev", value: 2});
	await new Promise(resolve => {
		tx.oncomplete = resolve;
	});
	db.close();
}

/** Only the app is in the picture, not the frame of the stand-in. The messages at the edge are gone, and nothing moves. */
async function shot (page, file, {height = 860} = {}) {
	await page.mouse.move(0, 0);
	await page.locator(".toasts > *").first().waitFor({state: "detached"});
	await page.evaluate(() => document.fonts.ready);
	const box = await page.locator("#ledger-app").boundingBox();
	await page.screenshot({path: path.resolve(OUT, file), animations: "disabled", fullPage: true, clip: {x: box.x, y: box.y, width: box.width, height: Math.min(box.height, height)}});
	console.log(file);
}

async function go (page, address, ready) {
	await page.goto(`${PAGE}#${address}`);
	await page.locator(ready).first().waitFor();
}

try {
	await new Promise(resolve => server.stdout.once("data", resolve));
	const page = await open(DESK);

	await go(page, "/new", "button.method");
	await page.locator("button.method", {hasText: "Guided"}).click();
	await page.fill("#nc-name", "New Hero");
	await page.getByRole("button", {name: "Create", exact: true}).click();
	await page.getByText("Fighter", {exact: true}).first().click();
	await page.getByRole("button", {name: "Select Fighter"}).waitFor();
	await shot(page, "1-builder.png");

	await go(page, "/c/demo-mara/sheet", ".sheet-name");
	await shot(page, "2-sheet.png");
	await shot(page, "../../client/preview.png", {height: 630});

	await go(page, "/parties", ".party-nav, a[href*='demo-party']");
	await page.locator("a[href*='demo-party']").first().click();
	await page.locator(".party-head__name").waitFor();
	await shot(page, "3-party-table.png");
	for (const [link, file] of [["Initiative", "5-initiative.png"], ["Treasury", "6-treasury.png"], ["Notes", "7-notes.png"], ["Prepare", "8-prepare.png"]]) {
		await page.locator(".party-nav").getByRole("link", {name: new RegExp(`^${link}`)}).click();
		await page.waitForTimeout(500);
		await shot(page, file);
	}

	const phone = await open(PHONE);
	await go(phone, "/c/demo-mara/sheet", ".sheet-name");
	await shot(phone, "4-phone-night.png", {height: 844});
} finally {
	await browser.close();
	server.kill();
	await fs.rm(data, {recursive: true, force: true});
}
