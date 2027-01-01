// The rule for the damage of a critical hit in a running fight, with the DM and a player in two browsers: a party without a
// choice, a choice in the middle of the fight, and another one while the buttons of a critical hit are on the page.
import {test, expect} from "@playwright/test";
import {EVENINGS, fightLineOf, importHero, join, openBrowser, openPage, startParty} from "../helpers/evening.mjs";

/** Every die shows its highest number. The browser that rolls can be the one of the DM or the one of the player. The ids stay random. */
const fixDice = page => page.addInitScript(() => {
	const random = crypto.getRandomValues.bind(crypto);
	crypto.getRandomValues = list => (list instanceof Uint32Array ? list.fill(19) : random(list));
});
const critical = (scope, text) => scope.getByRole("button", {name: text});
const lastRoll = page => page.locator(".rollbox .ledger-roll").last();

for (const ruleset of ["2014", "2024"]) {
	test(`the rule of the party counts for the hero and the monster in a running fight (${ruleset})`, async ({browser}) => {
		test.setTimeout(120_000);
		const {brew, heroes: [hero]} = EVENINGS[ruleset];
		const [dm, player] = [await openBrowser(browser, brew), await openBrowser(browser, brew)];
		for (const page of [dm, player]) await fixDice(page);
		const {id, link} = await startParty(dm, ruleset, "Sharp Table");
		// The hero had an own rule before it came to the party.
		const heroId = await importHero(player, {...hero, criticalRule: "double"});
		await join(player, link, "Paul");

		const chooseRule = async label => {
			await openPage(dm, `/party/${id}/settings`);
			await dm.getByLabel("Critical hits", {exact: true}).selectOption({label});
			await expect(dm.getByText("Saved", {exact: true}).first()).toBeVisible();
		};
		const sword = player.locator(".actions-panel tr", {hasText: "Longsword"}).first();
		const heroHits = () => sword.locator(".action-cols__hit .rollable").click();
		const monsterHits = async () => {
			await openPage(dm, `/party/${id}/initiative`);
			await dm.locator(".init-row__who").getByRole("button", {name: "Test Goblin", exact: true}).click();
			const block = dm.getByRole("dialog");
			await block.getByRole("button", {name: "+4"}).click();
			return block;
		};

		await openPage(dm, `/party/${id}/initiative`);
		await dm.getByRole("button", {name: "Add the party"}).click();
		await dm.getByPlaceholder("Search monsters...").fill("test gob");
		await dm.locator("li", {hasText: "Test Goblin"}).getByRole("button", {name: "Add"}).click();
		for (const [name, value] of [[hero.name, "20"], ["Test Goblin", "5"]]) {
			await dm.getByLabel(`Initiative: ${name}`, {exact: true}).fill(value);
			await dm.getByLabel(`Initiative: ${name}`, {exact: true}).press("Enter");
		}
		await dm.getByRole("button", {name: "Start the fight"}).click();
		await openPage(player, `/c/${heroId}/sheet`);
		await expect(fightLineOf(player)).toContainText("Your turn");

		// A party without a choice has the standard rules, also for a hero with an own rule.
		await heroHits();
		await expect(critical(sword, /^Critical 2d8\+/)).toBeVisible();
		await expect(critical(await monsterHits(), /^Critical 2d6\+2/)).toBeVisible();

		// The choice of the DM reaches the open sheet, and the button of the last hit has the new damage.
		await chooseRule("Perkins crits");
		await expect(critical(sword, /^Perkins critical 8\+1d8\+/)).toBeVisible();
		await critical(sword, /^Perkins critical 8\+1d8\+/).click();
		await expect(lastRoll(player)).toContainText("8+1d8+");
		const block = await monsterHits();
		await critical(block, /^Perkins critical 6\+1d6\+2/).click();
		await expect(critical(block, /critical/i)).toHaveCount(0);

		// Another change in the same fight, and back to the standard rules.
		await heroHits();
		await expect(critical(sword, /^Perkins critical 8\+1d8\+/)).toBeVisible();
		await chooseRule("Crits double everything");
		await critical(sword, /^Critical, all doubled \(1d8\+\d+\) × 2/).click();
		await expect(lastRoll(player)).toContainText("× 2");
		await expect(critical(await monsterHits(), /^Critical, all doubled \(1d6\+2\) × 2/)).toBeVisible();
		await chooseRule("Standard rules");
		await heroHits();
		await expect(critical(sword, /^Critical 2d8\+/)).toBeVisible();
		await expect(fightLineOf(player)).toContainText("Your turn");
		for (const page of [dm, player]) await page.context().close();
	});
}
