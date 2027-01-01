// The parts of the 5etools site that the app uses besides the data and the dice roller: the hover windows, the windows for
// the homebrew, the lists of the Bestiary and the DM Screen. The files of "site-server.mjs" stand in for the site.
import {test, expect} from "@playwright/test";
import {EVENINGS, importHero, openBrowser, openPage, startParty} from "../helpers/evening.mjs";

const {heroes: [hero]} = EVENINGS[2024];
const STONE = {head: {filename: "stone.json"}, body: {
	_meta: {sources: [{json: "HBStone", full: "Book of Stones", abbreviation: "STONE"}]},
	item: [{name: "Word Stone", source: "HBStone", type: "G", rarity: "none", entries: [
		"{@spell bolt|tst}, {@creature test goblin|tst}, {@skill Stealth} and {@skill Gone}.",
	]}],
}};
const holder = {...hero, inventory: [{id: "stone", ref: "word stone|hbstone", qty: 1}]};
const windows = page => page.locator(".ve-hwin");

/** The text of the stone in a dialog of the app. */
async function openStone (browser, options) {
	const page = await openBrowser(browser, [STONE], options);
	await importHero(page, holder);
	await page.getByRole("tab", {name: "Inventory"}).click();
	await page.getByRole("button", {name: "Word Stone", exact: true}).click();
	const text = page.getByRole("dialog").locator(".rd");
	await expect(text).toContainText("Stealth");
	return {page, text};
}

test("the mouse on an entry shows the window of the site, and a click does what it did before", async ({browser}) => {
	const {page, text} = await openStone(browser);
	await text.getByRole("button", {name: "bolt"}).hover();
	await expect(windows(page)).toHaveText("spells.html#bolt_tst");
	await text.getByRole("link", {name: "test goblin"}).hover();
	await expect(windows(page)).toHaveText("creatures.html#test goblin_tst");
	await expect(text.getByRole("link", {name: "test goblin"})).toHaveAttribute("href", /bestiary\.html#test%20goblin_tst$/);
	await text.getByRole("button", {name: "bolt"}).hover();
	await text.getByRole("button", {name: "bolt"}).click();
	await expect(page.getByRole("dialog").last()).toContainText("Bolt");
	await expect(windows(page)).toHaveCount(0);
});

test("an entry that only the site has opens its window with a click, and with the keyboard", async ({browser}) => {
	const {page, text} = await openStone(browser);
	const skill = text.getByRole("button", {name: "Stealth"});
	await skill.focus();
	await page.keyboard.press("Enter");
	await page.mouse.move(1, 1);
	await expect(windows(page)).toHaveText("skills.html#stealth_phb");
	await expect(windows(page)).toHaveAttribute("data-stays", "true");
	await text.getByRole("button", {name: "Gone"}).click();
	await expect(page.locator(".toast").last()).toContainText("no entry for Gone");
});

test("without the windows of the site, the texts are as before", async ({browser}) => {
	const {page, text} = await openStone(browser, {prepare: context => context.route("**/js/render.js", route => route.fulfill({contentType: "text/javascript", body: ""}))});
	await expect(text.getByRole("button", {name: "Stealth"})).toHaveCount(0);
	await text.getByRole("link", {name: "test goblin"}).hover();
	await text.getByRole("button", {name: "bolt"}).click();
	await expect(page.getByRole("dialog").last()).toContainText("Bolt");
});

test("the buttons for the content open the windows of the site, or its page", async ({browser}) => {
	const page = await openBrowser(browser, []);
	await openPage(page, "/");
	const content = page.locator(".site-manage");
	await content.getByRole("link", {name: "Homebrew"}).click();
	await expect(page.locator("#site-window")).toHaveText("homebrew");
	await content.getByRole("link", {name: "Prerelease content"}).click();
	await expect(page.locator("#site-window").last()).toHaveText("prerelease");
	await expect(content.getByRole("link", {name: "Blocklist"})).toHaveAttribute("href", "blocklist.html");

	await page.route("**/utils-brew-ui-manage.js", route => route.fulfill({status: 404}));
	await page.reload();
	await content.getByRole("link", {name: "Homebrew"}).click();
	await expect(page).toHaveTitle("Homebrew stand-in");
});

test("the DM makes an encounter from a list of the Bestiary", async ({browser}) => {
	const page = await openBrowser(browser, []);
	const {id} = await startParty(page, "2024", "Listeners");
	await openPage(page, `/party/${id}/prepare`);
	await page.getByRole("button", {name: "From the Bestiary"}).click();
	const dialog = page.getByRole("dialog");
	await expect(dialog).toContainText("The Bestiary has no list with monsters.");
	await page.keyboard.press("Escape");

	await page.evaluate(() => StorageUtil.pSet("listSaveManager_bestiary.html", {state: {saves: [{id: "1", entity: {
		name: "Bridge fight", saveId: "a", manager_isSaved: true, items: [{h: "test%20goblin_tst", c: "3"}, {h: "test%20dragon_tst", c: 1, customHashId: "test dragon__tst__5"}, {h: "ghost_xyz", c: 1}],
	}}]}}));
	await page.getByRole("button", {name: "From the Bestiary"}).click();
	await expect(dialog).toContainText("3× Test Goblin, 1× Test Dragon");
	await expect(dialog).toContainText("Not in the rules data, so they stay out: ghost (XYZ).");
	await expect(dialog).toContainText("Without the changed challenge rating: Test Dragon.");
	await dialog.getByRole("button", {name: "Use Bridge fight"}).click();
	await expect(dialog).toHaveCount(0);
	const rows = page.getByRole("region", {name: "Bridge fight"}).locator(".enc-monsters tbody tr");
	await expect(rows).toHaveCount(2);
	await page.reload();
	await expect(rows).toHaveCount(2);
});

test("in the DM Screen, the page has no header and no menu of its own", async ({browser}) => {
	const page = await openBrowser(browser, []);
	await page.goto("/dmscreen.html");
	const ledger = page.frameLocator("iframe");
	await expect(ledger.getByText("No characters yet.")).toBeVisible();
	await expect(ledger.locator("#navigation")).toBeHidden();
	await expect(ledger.locator(".page__header")).toBeHidden();
	await openPage(page, "/");
	await expect(page.locator("#navigation")).toBeVisible();
});
