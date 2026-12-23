// The static edition in a real browser, as the page "ledger.html" of a stand-in for a 5etools site with synthetic data.
// Run: npm run build:static && npm run test:static
import fs from "node:fs/promises";
import {test, expect} from "@playwright/test";

test.describe.configure({mode: "serial"});

let page;
const requests = [];
test.beforeAll(async ({browser}) => {
	page = await browser.newPage();
	page.on("pageerror", e => {
		throw e;
	});
	page.on("request", r => requests.push(new URL(r.url())));
});

test("the app starts without a login and without a server", async () => {
	await page.goto("/ledger.html");
	await expect(page.getByText("Your characters are only in this browser.")).toBeVisible();
	await expect(page.getByText("No characters yet.")).toBeVisible();
	for (const name of ["Parties", "Tools", "Homebrew", "Admin", "Users", "Sign out", "Night mode"]) await expect(page.locator(".app-nav").getByText(name, {exact: true})).toHaveCount(0);
	await expect(page.getByRole("button", {name: "Save all to a file"})).toBeDisabled();
});

test("the header and the menu of the site stay, and its styles do not reach the app", async () => {
	await expect(page.locator("#navbar").getByText("Home")).toBeVisible();
	await expect(page.locator("h1")).toHaveCount(1);
	await expect(page.locator(".page__header")).toHaveCSS("background-color", "rgb(0, 107, 196)");
	const button = page.getByRole("button", {name: "New character"});
	await expect(button).not.toHaveCSS("padding-top", "40px");
	await expect(button).not.toHaveCSS("background-color", "rgb(255, 0, 0)");
	await expect(page.getByTestId("local-backup")).toHaveCSS("display", "flex");
	await expect(page.getByTestId("local-backup")).toHaveCSS("margin-left", "0px");
	expect(await page.getByTestId("local-backup").evaluate(el => getComputedStyle(el, "::before").content)).toBe("none");
	// The app has the whole width of a phone.
	const size = page.viewportSize();
	await page.setViewportSize({width: 390, height: 800});
	expect(await page.locator("#ledger-app").evaluate(el => el.getBoundingClientRect().width)).toBe(390);
	expect(await page.evaluate(() => document.querySelector(".viewport-wrapper").scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
	await page.setViewportSize(size);
	// The app follows the night mode of the site.
	const app = page.locator("#ledger-app");
	await expect(app).toHaveCSS("color", "rgb(51, 51, 51)");
	await page.evaluate(() => document.documentElement.classList.add("ve-night-mode"));
	await expect(app).toHaveCSS("color", "rgb(187, 187, 187)");
	await page.evaluate(() => document.documentElement.classList.remove("ve-night-mode"));
});

test("quick build makes a character", async () => {
	await page.getByRole("button", {name: "New character"}).click();
	await expect(page.locator("#nc-party")).toHaveCount(0);
	await page.locator("button.method", {hasText: "Quick build"}).click();
	await page.selectOption("select[aria-label='Class']", {label: "Fighter (TST)"});
	await page.selectOption("select[aria-label='Species']", {label: "Testling (TST)"});
	await page.selectOption("select[aria-label='Background']", {label: "Sentinel (TST)"});
	await page.fill("#nc-name", "Ser Static");
	await page.fill("#nc-level", "5");
	await page.getByRole("button", {name: "Create", exact: true}).click();
	await expect(page.locator(".sheet-name")).toHaveText("Ser Static");
});

test("a change of the sheet is still there after a reload", async () => {
	const cur = page.getByLabel("Current", {exact: true});
	const max = Number((await page.locator(".hp-max").textContent()).replace("/", "").trim());
	await cur.fill("-5");
	await cur.press("Enter");
	await expect(cur).toHaveValue(`${max - 5}`);
	await expect.poll(() => page.evaluate(() => new Promise(resolve => {
		const open = indexedDB.open("adventurers-ledger");
		open.onsuccess = () => {
			const all = open.result.transaction("characters").objectStore("characters").getAll();
			all.onsuccess = () => {
				open.result.close();
				resolve(all.result[0].version);
			};
		};
	}))).toBeGreaterThan(1);
	await page.reload();
	await expect(page.getByLabel("Current", {exact: true})).toHaveValue(`${max - 5}`);
});

test("the bestiary loads only when a companion needs it", async () => {
	const bestiary = () => requests.filter(u => u.pathname.startsWith("/data/bestiary/")).length;
	expect(bestiary()).toBe(0);
	await page.getByRole("tab", {name: /Companions/}).click();
	await expect(page.getByRole("button", {name: "Mock Bear"})).toBeVisible();
	expect(bestiary()).toBeGreaterThan(0);
});

test("save all to a file, delete, and load the file again", async () => {
	await page.goto("/ledger.html#/");
	const download = page.waitForEvent("download");
	await page.getByRole("button", {name: "Save all to a file"}).click();
	const file = await (await download).path();
	const saved = JSON.parse(await fs.readFile(file, "utf8"));
	expect(saved.characters.map(c => c.data.name)).toEqual(["Ser Static"]);

	const input = page.getByTestId("local-backup").locator("input[type=file]");
	const load = buffer => input.setInputFiles({name: "backup.json", mimeType: "application/json", buffer});
	await load(Buffer.from(JSON.stringify(saved)));
	await expect(page.getByText("0 added, 0 updated, 1 kept as they are.")).toBeVisible();

	await page.locator(".card").getByRole("button", {name: "Delete"}).click();
	await page.getByRole("dialog").getByRole("button", {name: "Delete", exact: true}).click();
	await expect(page.getByText("No characters yet.")).toBeVisible();
	await load(Buffer.from(JSON.stringify(saved)));
	await expect(page.getByText("1 added, 0 updated, 0 kept as they are.")).toBeVisible();
	await expect(page.locator(".card__name")).toHaveText("Ser Static");

	await load(Buffer.from("{}"));
	await expect(page.getByText("This is not a backup file of this app").first()).toBeVisible();
	await expect(page.locator(".card__name")).toHaveText("Ser Static");
});

test("a page of the server edition is not there", async () => {
	for (const name of ["admin", "tools"]) {
		await page.goto("/ledger.html#/");
		await expect(page.getByTestId("local-backup")).toBeVisible();
		await page.goto(`/ledger.html#/${name}`);
		await expect(page.getByText("Not found.")).toBeVisible();
	}
});

test("the app asks only the site for files, and never an API", async () => {
	const origin = new URL(page.url()).origin;
	expect(requests.length).toBeGreaterThan(10);
	expect(requests.filter(u => (u.origin !== origin && u.protocol !== "blob:" && u.protocol !== "data:") || u.pathname.startsWith("/api/")).map(String)).toEqual([]);
});
