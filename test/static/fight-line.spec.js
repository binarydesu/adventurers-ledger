// The line of the sheet about the running fight, with the DM and a player in two browsers: a player who comes late, a
// hidden monster, a lost connection and a closed table.
import {test, expect} from "@playwright/test";
import {EVENINGS, fightLineOf, hpField, importHero, join, loseNetwork, openBrowser, openPage, openTable, startParty} from "../helpers/evening.mjs";

test("a player who joins in the middle of a fight follows it on the sheet, also after a lost connection", async ({browser}) => {
	test.setTimeout(120_000);
	const {brew, heroes: [hero]} = EVENINGS["2024"];
	const [dm, player] = [await openBrowser(browser, brew), await openBrowser(browser, brew)];
	const {id, link} = await startParty(dm, "2024", "Late guest");
	const line = fightLineOf(player);
	const nextTurn = () => dm.getByRole("button", {name: /^Next turn/}).click();

	// The fight runs already: two goblins with one value, and the second one is hidden.
	await openPage(dm, `/party/${id}/initiative`);
	await dm.getByLabel("How many").fill("2");
	await dm.getByPlaceholder("Search monsters...").fill("test gob");
	await dm.locator("li", {hasText: "Test Goblin"}).getByRole("button", {name: "Add"}).click();
	const value = name => dm.getByLabel(`Initiative: ${name}`, {exact: true});
	await value("Test Goblin 1").fill("15");
	await value("Test Goblin 1").press("Enter");
	await dm.locator(".init-row", {hasText: "Test Goblin 2"}).getByRole("button", {name: /^Hide/}).click();
	await dm.getByRole("button", {name: "Start the fight"}).click();

	const heroId = await importHero(player, hero);
	await join(player, link, "Paul");
	await openPage(player, `/c/${heroId}/sheet`);
	await expect(line).toContainText("Turn: Test Goblin 1");
	await expect(line).toContainText("Your initiative is missing");
	// The line leads to the field for the value.
	await line.click();
	await player.locator(".init-mine input").fill("12");
	await player.locator(".init-mine").getByRole("button", {name: "Send"}).click();
	await expect(value(hero.name)).toHaveValue("12");
	await openPage(player, `/c/${heroId}/sheet`);
	await expect(line).toContainText("You are next");

	// The hidden goblin has its turn. The player reads only that the fight goes on.
	await nextTurn();
	await expect(line).toContainText("A fight runs");
	await expect(line).not.toContainText("Goblin");
	await nextTurn();
	await expect(line).toContainText("Your turn");
	await nextTurn();
	await expect(line).toContainText("Turn: Test Goblin 1");
	await expect(line).toContainText("Round 2");

	// Without a connection, the line says so and does not call to a turn. Afterwards it catches up.
	await nextTurn();
	await nextTurn();
	await expect(line).toContainText("Your turn");
	const back = await loseNetwork(player);
	await expect(line).toContainText("No connection to the fight");
	await expect(line).not.toContainText("Your turn");
	await nextTurn();
	await back();
	await expect(line).toContainText("Round 3", {timeout: 45_000});
	await expect(line).toContainText("Turn: Test Goblin 1");

	// A sheet that opens while the table is closed says nothing about a fight of before.
	await openPage(dm, `/party/${id}`);
	await dm.getByRole("button", {name: "Close the table"}).click();
	await expect(line).toContainText("No connection to the fight");
	await player.reload();
	await expect(hpField(player)).toBeVisible();
	await player.waitForTimeout(1500);
	await expect(line).toHaveCount(0);
	await openTable(dm);
	await expect(line).toContainText("Turn: Test Goblin 1", {timeout: 45_000});

	await openPage(dm, `/party/${id}/initiative`);
	await dm.getByRole("button", {name: "End the fight"}).click();
	await dm.getByRole("dialog").getByRole("button", {name: "End the fight"}).click();
	await expect(line).toHaveCount(0);
	for (const page of [dm, player]) await page.context().close();
});
