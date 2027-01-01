// The filter and the texts of the 5etools site in the lists and dialogs of the Ledger. "fake-filter.js" stands in for the site.
// Without these parts of the site, all other tests of this folder run with the filter and the texts of the Ledger.
import fs from "node:fs/promises";
import path from "node:path";
import {test, expect} from "@playwright/test";
import {EVENINGS, importHero, openBrowser} from "../helpers/evening.mjs";

const fakes = (await Promise.all(["fake-hover.js", "fake-filter.js"].map(file => fs.readFile(path.join(import.meta.dirname, file), "utf8")))).join("\n");
const script = body => route => route.fulfill({contentType: "text/javascript", body});
/** The site with the filter and the texts. `entries` are its own entries, `missing` is a script that it does not have. */
const withSite = ({entries = {}, missing} = {}) => ({prepare: async context => {
	await context.addInitScript(list => {
		globalThis.testEntries = list;
	}, entries);
	await context.route("**/js/render.js", script(fakes));
	await context.route("**/js/filter-*.js", script(""));
	if (missing) await context.route(missing, route => route.fulfill({status: 404}));
}});

const CROWN = {head: {filename: "crown.json"}, body: {
	_meta: {sources: [{json: "HBCrown", full: "Book of Crowns", abbreviation: "CROWN"}]},
	item: [{name: "Word Crown", source: "HBCrown", type: "G", rarity: "legendary", entries: ["A crown with words."]}],
}};
const list = page => page.locator(".flist");
const siteWindow = page => page.locator("#site-filter");
const pill = (page, group, name) => siteWindow(page).getByRole("region", {name: group, exact: true}).getByRole("button", {name, exact: true});

async function openItems (browser, ruleset, site) {
	const page = await openBrowser(browser, [...EVENINGS[ruleset].brew, CROWN], withSite(site));
	await importHero(page, EVENINGS[ruleset].heroes[0]);
	await page.getByRole("tab", {name: "Inventory"}).click();
	await page.getByRole("button", {name: "Add item"}).click();
	return page;
}

for (const ruleset of ["2014", "2024"]) test(`${ruleset}: "Filter" opens the filter of the site, with the rules and with homebrew`, async ({browser}) => {
	const page = await openItems(browser, ruleset);
	const button = list(page).getByRole("button", {name: /^Filter/});
	await expect(button).toHaveText("Filter (1)");
	await button.click();
	await expect(siteWindow(page)).toBeVisible();
	await expect(page.getByRole("dialog")).toHaveCount(0);
	await pill(page, "Rarity", "legendary").click();
	await siteWindow(page).getByRole("button", {name: "Save"}).click();
	await expect(button).toHaveText("Filter (2)");
	await expect(list(page).getByRole("row", {name: /Word Crown/})).toBeVisible();
	await expect(list(page).getByRole("row", {name: /Longsword/})).toHaveCount(0);
	await expect(list(page).locator(".site-part")).toHaveText(`legendary, ${ruleset}`);
	// The eye takes the summary away and brings it back.
	await list(page).locator(".flist__sumbtn").click();
	await expect(list(page).locator(".site-part")).toHaveCount(0);
	await list(page).locator(".flist__sumbtn").click();
	await expect(list(page).locator(".site-part")).toHaveText(`legendary, ${ruleset}`);
	// "Reset" goes back to the start: the rules of the character, and nothing else.
	await list(page).getByRole("button", {name: "Reset"}).click();
	await expect(button).toHaveText("Filter (1)");
	await expect(list(page).locator(".site-part")).toHaveText(ruleset);
});

test("when the site lacks the script of a filter, the same click opens the filter of the Ledger", async ({browser}) => {
	const page = await openItems(browser, "2024", {missing: "**/js/filter-items.js"});
	await list(page).getByRole("button", {name: /^Filter/}).click();
	await expect(page.getByRole("dialog", {name: "Filter"})).toBeVisible();
	await expect(siteWindow(page)).toHaveCount(0);
});

test("over a dialog of the Ledger, the keys belong to the window of the site", async ({browser}) => {
	const page = await openBrowser(browser, EVENINGS[2014].brew, withSite());
	await importHero(page, EVENINGS[2014].heroes[2]);
	await page.getByTestId("ws-assume").click();
	const picker = page.getByRole("dialog");
	await picker.getByRole("button", {name: /^Filter/}).click();
	await expect(pill(page, "Type", "beast")).toBeVisible();
	await page.keyboard.press("Escape");
	await page.keyboard.press("Shift+Tab");
	await expect(picker).toBeVisible();
	await expect(siteWindow(page).locator(":focus")).toHaveCount(1);
	await siteWindow(page).getByRole("button", {name: "Save"}).click();
	const [limits, all] = [picker.locator(".flist__preset button").first(), picker.locator(".flist__preset button").last()];
	await expect(limits).toHaveAttribute("aria-pressed", "true");
	await all.click();
	await expect(all).toHaveAttribute("aria-pressed", "true");
	await limits.click();
	await expect(limits).toHaveAttribute("aria-pressed", "true");
	await page.keyboard.press("Escape");
	await expect(picker).toHaveCount(0);
});

const roll = JSON.stringify({type: "dice", toRoll: "3d6", subType: "damage"});
const BOLT = {name: "Bolt", source: "TST", siteText: `The site says <span data-packed-dice='${roll}'>3d6</span>, `
	+ "<a href='items.html#word%20crown_hbcrown' data-vet-page='items.html' data-vet-hash='word%20crown_hbcrown'>the crown</a>."};

test("the text of a spell is the one of the site, and its rolls and links stay in the Ledger", async ({browser}) => {
	const page = await openBrowser(browser, [CROWN], withSite({entries: {"spells.html": [BOLT]}}));
	await importHero(page, EVENINGS[2024].heroes[2]);
	await page.getByRole("tab", {name: "Spells"}).click();
	await page.getByRole("button", {name: "Bolt", exact: true}).first().click();
	const text = page.getByRole("dialog").locator(".site-text");
	await expect(text).toContainText("The site says 3d6");
	await text.getByText("3d6").click();
	await expect(page.locator(".out-roll").last()).toContainText("3d6");
	await text.getByRole("link", {name: "the crown"}).click();
	await expect(page.getByRole("dialog").last()).toContainText("A crown with words.");
	await expect(page).toHaveURL(/ledger\.html/);
});

test("an entry that the site does not have shows the text of the Ledger", async ({browser}) => {
	const page = await openBrowser(browser, [], withSite());
	await importHero(page, EVENINGS[2024].heroes[2]);
	await page.getByRole("tab", {name: "Spells"}).click();
	await page.getByRole("button", {name: "Bolt", exact: true}).first().click();
	await expect(page.getByRole("dialog").locator(".stats--rules")).toBeVisible();
	await expect(page.locator(".site-text")).toHaveCount(0);
});
