// The browser loads the rare pages and dialogs only when somebody needs them (client/src/lib/parts.jsx).
import {test, expect} from "@playwright/test";
import {LATER_PARTS as PARTS} from "../helpers/phone-pages.mjs";

// The service worker has all files of a version, so these tests go without it.
test.use({serviceWorkers: "block"});

const openDemo = async page => {
	await page.goto("./?demo#/");
	await expect(page.getByRole("link", {name: "Mara Tidewell"})).toBeVisible();
};
const toParties = page => page.locator(".app-nav").getByRole("link", {name: "Parties"}).click();

test("a part that does not load says so, and a new try brings it", async ({page}) => {
	await page.route(PARTS, route => route.abort());
	await openDemo(page);
	await toParties(page);
	await expect(page.getByText("This part of the app did not load.")).toBeVisible();
	await page.unroute(PARTS);
	// Not every browser asks a second time for a file that failed. Then the second click loads the page again.
	const again = page.getByRole("button", {name: "Try again"});
	const party = page.getByText("The Lowbridge Crossing").first();
	await again.click();
	await expect(again.or(party)).toBeVisible();
	if (await again.isVisible()) await again.click();
	await expect(party).toBeVisible();
});

test("a dialog that does not load can close", async ({page}) => {
	await page.route(PARTS, route => route.abort());
	await openDemo(page);
	await page.getByRole("link", {name: "Mara Tidewell"}).click();
	await page.getByRole("button", {name: "Change the picture of the character"}).click();
	const dialog = page.getByRole("dialog");
	await expect(dialog).toContainText("This part of the app did not load.");
	await dialog.getByRole("button", {name: "Close"}).first().click();
	await expect(dialog).toHaveCount(0);
	await expect(page.locator(".sheet-name")).toHaveText("Mara Tidewell");
});

test("an open page gets all parts by itself, so an update of the web server does not hurt it", async ({page}) => {
	const seen = new Set();
	page.on("requestfinished", r => PARTS.test(r.url()) && seen.add(r.url()));
	await openDemo(page);
	await expect.poll(() => [...seen].some(url => url.includes("/Party-")) && [...seen].some(url => url.includes("/OfficialSheetDialog-")), {timeout: 20_000}).toBe(true);
	await expect.poll(async () => {
		const before = seen.size;
		await page.waitForTimeout(500);
		return seen.size === before;
	}).toBe(true);
	await page.route(PARTS, route => route.abort());
	await toParties(page);
	await expect(page.getByText("The Lowbridge Crossing").first()).toBeVisible();
	await page.goto("./?demo#/c/demo-wick/build/class");
	await expect(page.locator("nav.steps").first()).toBeVisible();
});
