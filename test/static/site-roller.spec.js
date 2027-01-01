// The rolls of the app in the dice roller of the 5etools site. "fake-roller.js" stands in for the one of the site.
import {test, expect} from "@playwright/test";
import {EVENINGS, importHero, join, openBrowser, openPage, startParty} from "../helpers/evening.mjs";

const {brew, heroes: [hero]} = EVENINGS[2024];
const box = page => page.locator(".rollbox");
const rolls = page => box(page).locator(".ledger-roll");
const rollSave = page => page.getByRole("button", {name: /^Strength saving throw/}).first().click();
/** The names and the rolls from the oldest to the newest one. The site has them the other way round in its elements. */
const names = page => box(page).locator(".out-roll-id").allTextContents().then(list => list.reverse());

async function openHero (browser, prepare) {
	const page = await openBrowser(browser, brew, {prepare});
	const id = await importHero(page, hero);
	await openPage(page, `/c/${id}/sheet`);
	return page;
}

test("the rolls stand in the roller of the site, and the app has no own panel", async ({browser}) => {
	const page = await openHero(browser);
	await expect(box(page)).toBeHidden();
	await rollSave(page);
	await expect(box(page)).toBeVisible();
	await expect(rolls(page)).toHaveCount(1);
	await expect(rolls(page)).toContainText(/Strength save: \d+ 1d20/);
	await expect(page.locator(".dice-panel")).toHaveCount(0);
	expect(await names(page)).toEqual([hero.name]);
	await expect(page.getByRole("button", {name: /^Strength saving throw/}).first()).toBeFocused();

	// The button of the app, the Escape key and the buttons of the site open and close the same roller.
	const button = page.getByRole("button", {name: "Dice log"});
	await expect(button).toHaveAttribute("aria-expanded", "true");
	await button.click();
	await expect(box(page)).toBeHidden();
	await page.locator(".rollbox-min").click();
	await expect(button).toHaveAttribute("aria-expanded", "true");
	await page.keyboard.press("Escape");
	await expect(box(page)).toBeHidden();
	await button.click();
	await box(page).locator(".head-roll").click();
	await expect(button).toHaveAttribute("aria-expanded", "false");

	// The rolls stay over a reload, and the roller stays closed. The command of the site clears them for good.
	await page.reload();
	await expect(rolls(page)).toHaveCount(1);
	await expect(box(page)).toBeHidden();
	await button.click();
	await box(page).locator(".ipt-roll").fill("/clear");
	await box(page).locator(".ipt-roll").press("Enter");
	await expect(rolls(page)).toHaveCount(0);
	await page.reload();
	await expect(button).toBeVisible();
	await rollSave(page);
	await expect(rolls(page)).toHaveCount(1);
});

test("without a party, the site rolls what the user types", async ({browser}) => {
	const page = await openHero(browser);
	await page.getByRole("button", {name: "Dice log"}).click();
	await box(page).locator(".ipt-roll").fill("2d6+3");
	await box(page).locator(".ipt-roll").press("Enter");
	await expect(box(page).locator(".out-roll-item")).toHaveText("2d6+3");
	await expect(rolls(page)).toHaveCount(0);
});

test("on a phone, a roll shows a message and leaves the roller closed", async ({browser}) => {
	const page = await openHero(browser);
	await page.setViewportSize({width: 390, height: 800});
	await rollSave(page);
	await expect(page.locator(".toast").last()).toContainText("Strength save");
	await expect(rolls(page)).toHaveCount(1);
	await expect(box(page)).toBeHidden();
});

test("the players of a table share their rolls, and the DM can roll in secret and show it later", async ({browser}) => {
	test.setTimeout(90_000);
	const [dm, player] = [await openBrowser(browser, brew), await openBrowser(browser, brew)];
	const {id, link} = await startParty(dm, "2024", "Dice Table");
	await importHero(player, {...hero, name: "<img src=x onerror=window.broken=1> & Co"});
	await join(player, link, "Paul");
	for (const page of [dm, player]) await openPage(page, `/party/${id}`);

	await dm.getByRole("button", {name: "Dice log"}).click();
	await expect(box(dm)).toContainText("Rolls are shared with: Dice Table");
	await box(dm).getByLabel("Secret").check();
	await expect(box(dm)).toContainText("Only you see your rolls.");
	const input = box(dm).locator(".ipt-roll");
	await input.fill("Trap: 2d6+3");
	await input.press("Enter");
	await expect(input).toHaveValue("");
	await expect(rolls(dm)).toContainText("Trap (secret)");

	// What the site rolls alone does not reach the others.
	await input.fill("4d6dl1");
	await input.press("Enter");
	await expect(box(dm).locator(".out-roll-item").filter({hasText: "4d6dl1"})).toBeVisible();

	// The roll of a player comes to the DM. The roller of the player is closed, and another one's roll does not open it.
	await openPage(player, "/");
	await player.locator("a[href*='/sheet']").first().click();
	await rollSave(player);
	await expect(rolls(dm)).toHaveCount(2);
	await expect(box(dm).locator(".out-roll-id").first()).toContainText("& Co");
	expect(await dm.evaluate(() => window.broken)).toBeUndefined();
	await expect(rolls(player)).toHaveCount(1);
	await expect(box(player)).toBeVisible(); // it opens a moment after the roll is in it, and takes the key only then
	await player.keyboard.press("Escape");
	await expect(box(player)).toBeHidden();

	await rolls(dm).getByRole("button", {name: "Show to the players: Trap"}).click();
	await expect(rolls(dm).first()).not.toContainText("secret");
	await expect(rolls(player)).toHaveCount(2);
	await expect(rolls(player).filter({hasText: "Trap"})).toHaveCount(1);
	await expect(box(player)).toBeHidden();
});

const ROLLER = "**/js/render-dice.js";
for (const [what, prepare] of [
	["has no dice roller", page => page.route(ROLLER, route => route.fulfill({contentType: "text/javascript", body: ""}))],
	["has a dice roller that takes no roll", page => page.route(ROLLER, async route => {
		const response = await route.fetch();
		await route.fulfill({response, body: `${await response.text()}\nRenderer.dice.addRoll = () => { throw new Error("another version"); };`});
	})],
]) {
	test(`the app shows its own panel when the site ${what}`, async ({browser}) => {
		const page = await openHero(browser, prepare);
		await rollSave(page);
		await expect(page.locator(".dice-panel .roll")).toContainText("Strength save");
		await expect(box(page)).toHaveCount(what.includes("no dice roller") ? 0 : 1);
	});
}
