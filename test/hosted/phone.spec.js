// The pages of the hosted edition on a phone and a tablet. See test/helpers/phone-pages.mjs.
import {test, expect} from "@playwright/test";
import {BREW, LATER_PARTS, LONG, TABLETS, WIDTHS, device, json, openOnPhone, openPhone, walkDemo, walkDialogs, walkPages} from "../helpers/phone-pages.mjs";

const PAGE = "./";
const DATA = `http://127.0.0.1:${Number(process.env.E2E_PORT || 8096) + 1}/5etools/`;
/** A name that stands in a list is as long as the one of a real homebrew book. */
const small = i => ({_meta: {sources: [{json: `HBS${i}`, full: `Small ${i}`, abbreviation: `HBS${i}`}]}, feat: [{name: `Small ${i}`, source: `HBS${i}`, entries: ["A test."]}]});

for (const width of [...WIDTHS, ...TABLETS]) {
	test(`every page on ${device(width)}: no text is cut off or on top of other text`, async ({browser}) => {
		test.setTimeout(60_000);
		const {page, check, done} = await openPhone(browser, width);
		await page.goto(PAGE);
		await expect(page.getByLabel("Address of the 5etools copy")).toBeVisible();
		await check("first page");
		await walkDemo(page, check, async () => {
			// The menu is one row, also with the switch of the night mode. A phone of 320 px has no room for that.
			if (width >= 360) expect((await page.locator(".app-nav").boundingBox()).height).toBeLessThan(60);
		});
		// A file with the address of the rules data, behind a login.
		await page.getByTestId("local-backup").locator("input[type=file]").setInputFiles(json("backup", {
			app: "adventurers-ledger", kind: "backup", characters: [], gameData: {address: {url: `https://data.example/${LONG.replaceAll(" ", "-")}/`, login: true}},
		}));
		await expect(page.getByTestId("address-of-file")).toBeVisible();
		await check("the address of a file");
		await page.getByLabel("Address of the 5etools copy").fill(DATA);
		await page.getByRole("button", {name: "Use this data"}).click();
		await expect(page.getByText("No characters yet.")).toBeVisible();
		if (width >= 360) expect((await page.locator(".app-nav").boundingBox()).height).toBeLessThan(60);
		await openOnPhone(page, page.getByRole("button", {name: "More pages"}));
		await expect(page.locator(".app-nav").getByRole("link", {name: "Game data"})).toBeVisible();
		await check("empty roster, menu");
		await page.keyboard.press("Escape");
		await check("empty roster");

		await page.goto(`${PAGE}#/data`);
		const brews = page.getByTestId("homebrew");
		await brews.locator("input[type=file]").setInputFiles([json(`The Handbook ${LONG}`, BREW), json("Dungeons of Testheim In Search of the Smuggler's Secrets", small(1)), json("Testlands Sagas", small(2))]);
		await expect(brews.getByRole("button", {name: /^Delete ./})).toHaveCount(3);
		await expect(brews.getByRole("button", {name: "Add homebrew files"})).toBeEnabled();
		await check("game data");
		await brews.getByLabel("Select all (3)").check();
		await brews.getByRole("button", {name: "Delete", exact: true}).click();
		await expect(page.getByRole("dialog").locator("li")).toHaveCount(3);
		await check("delete homebrew files");
		await page.getByRole("dialog").getByRole("button", {name: "Cancel"}).click();

		// The part about the characters in the browser is small. A dialog has the rest.
		await page.goto(PAGE);
		const box = page.getByTestId("local-backup");
		await expect(box).toContainText("Your characters are only in this browser.");
		expect((await box.boundingBox()).height).toBeLessThan(130);
		await box.getByRole("button", {name: "How to keep them safe"}).click();
		await expect(page.getByRole("dialog")).toContainText("If you clear the data of the browser");
		await check("keep the characters safe");
		await page.keyboard.press("Escape");

		await walkPages(page, check, PAGE);
		await done();
	});
}

for (const width of WIDTHS) {
	test(`every dialog on a phone of ${width} px`, async ({browser}) => {
		test.setTimeout(60_000);
		const {page, check, done} = await openPhone(browser, width);
		await page.goto(PAGE);
		await page.getByLabel("Address of the 5etools copy").fill(DATA);
		await page.getByRole("button", {name: "Use this data"}).click();
		await expect(page.getByText("No characters yet.")).toBeVisible();
		await walkDialogs(page, check, PAGE);
		await done();
	});

	test(`a page and a dialog that do not load, on a phone of ${width} px`, async ({browser}) => {
		const {page, check, done} = await openPhone(browser, width, {serviceWorkers: "block"});
		await page.route(LATER_PARTS, route => route.abort());
		await page.goto(`${PAGE}?demo#/`);
		await page.locator(".app-nav").getByRole("link", {name: "Parties"}).click();
		await expect(page.getByText("This part of the app did not load.")).toBeVisible();
		await check("a page that does not load");
		await page.goto(`${PAGE}?demo#/c/demo-mara/sheet`);
		await page.getByRole("button", {name: "Change the picture of the character"}).click();
		await expect(page.getByRole("dialog")).toContainText("This part of the app did not load.");
		await check("a dialog that does not load");
		await done();
	});
}

test("the tabs of the sheet stay at their place while the page scrolls", async ({browser}) => {
	const {page, done} = await openPhone(browser, 360);
	await page.goto(`${PAGE}?demo#/c/demo-mara/sheet`);
	const tabs = page.getByRole("tab");
	await expect(tabs.first()).toBeVisible();
	const places = () => tabs.evaluateAll(all => all.map(tab => Math.round(tab.getBoundingClientRect().left)));
	const before = await places();
	const scrollTo = async y => {
		await page.evaluate(top => window.scrollTo(0, top), y);
		await page.waitForTimeout(100); // time for what the page does after it scrolled
	};
	// First only the hit points leave the window. Then the bar stays at the top of the window.
	const {y, height} = await page.locator(".sheet-vitals").boundingBox();
	await scrollTo(y + height + 20);
	expect(await places()).toEqual(before);
	await scrollTo(100_000);
	expect(await places()).toEqual(before);
	expect((await page.locator(".sheet-tabs").boundingBox()).y).toBe(0);
	await done();
});
