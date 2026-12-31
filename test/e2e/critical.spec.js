// The rule for the damage of a critical hit: the character has it without a party, and in a party the DM chooses it for all.
import {expect, test} from "@playwright/test";
import {fixDice, flow, importCharacter, page, priestCharacter, send} from "../helpers/flows.mjs";
import {DEVICES, shoot} from "../helpers/shots.mjs";

flow();

const tab = name => page.getByRole("tab", {name}).click();
const lastRoll = () => page.locator(".dice-panel .roll").first();
const row = name => page.locator(".actions-panel tr", {hasText: name}).first();
const critical = (scope, text) => scope.getByRole("button", {name: text});

test("critical hits: a character without a party chooses the rule, and weapons, Sneak Attack, spells and companions follow", async () => {
	const priest = priestCharacter("Critical Priest", ["wizard|tst"], {"spells:wizard|tst:cantrips": ["spark|tst"]});
	await importCharacter({
		...priest, inventory: [{id: "d", ref: "dagger|tst", qty: 1, equipped: true}],
		companions: [{id: "c1", monster: "mock wolf|tst", name: "Rex", hpMax: null}],
	});
	await tab("Modifiers");
	const rule = page.getByLabel("Critical hits", {exact: true});
	await expect(rule).toHaveValue("");
	await rule.selectOption({label: "Perkins crits"});
	await tab("Main");
	await fixDice(20);
	const dagger = row("Dagger");
	await dagger.locator(".action-cols__hit .rollable").click();
	const button = critical(dagger, /^Perkins critical 4\+1d4/);
	await expect(button).toBeVisible();
	const sneak = critical(page.getByTestId("class-dice"), "Sneak Attack: Perkins critical 12+2d6");
	for (const [name, size] of Object.entries(DEVICES)) {
		await page.setViewportSize(size);
		await button.evaluate(node => node.scrollIntoView({block: "center"}));
		await shoot(page, `critical-${name}`);
	}
	await sneak.click();
	await expect(sneak).toHaveCount(0);
	await expect(lastRoll()).toContainText("12+2d6");
	await button.click();
	await expect(button).toHaveCount(0);
	await expect(lastRoll()).toContainText("4+1d4");

	await tab("Modifiers");
	await page.getByTestId("critical-rule").scrollIntoViewIfNeeded();
	await shoot(page, "critical-settings");
	await rule.selectOption({label: "Crits double everything"});
	await tab("Main");
	const spark = row("Spark");
	await spark.locator(".action-cols__hit .rollable").click();
	await page.setViewportSize(DEVICES.tablet);
	await shoot(page, "critical-double-tablet");
	await page.setViewportSize(DEVICES.computer);
	await expect(critical(page.getByTestId("class-dice"), /critical/i), "Sneak Attack needs a weapon").toHaveCount(0);
	await critical(spark, /^Critical, all doubled \(\d+d10\) × 2/).click();
	await expect(lastRoll()).toContainText("× 2");
	await expect(critical(dagger, /^Critical/)).toHaveCount(0);

	await tab("Companions");
	const wolf = page.getByTestId("companion-card");
	await wolf.locator(".mon-actions .rollable").first().click();
	await critical(wolf, /^Critical, all doubled/).first().click();
	await expect(lastRoll()).toContainText("× 2");
	// The full stat block rolls with the same rule.
	await wolf.getByRole("button", {name: "Full entry"}).first().click();
	const block = page.locator(".modal");
	await block.locator(".mon-entry .rd__roller", {hasText: /^\+/}).first().click();
	await shoot(page, "critical-monster");
	await critical(block, /^Critical, all doubled/).first().click();
	await expect(critical(block, /^Critical/)).toHaveCount(0);

	// The rule of the party comes first. The standard rules are a choice of the DM too.
	const id = page.url().match(/\/c\/([^/]+)/)[1];
	const {party} = await send("post", "/api/parties", {name: "Critical Group", ruleset: "2024"});
	await send("post", "/api/parties/join", {partyId: party.id, characterId: id});
	await page.reload();
	await tab("Modifiers");
	const panel = page.getByTestId("critical-rule");
	await expect(panel).toContainText("Standard rules. The DM chooses the rule");
	// The DM changes the rule in another window. The open sheet follows, without a reload.
	const window = await page.context().browser().newContext({storageState: await page.context().storageState()});
	const settings = await window.newPage();
	await settings.goto(`/#/party/${party.id}/settings`);
	await settings.getByLabel("Critical hits", {exact: true}).selectOption({label: "Perkins crits"});
	await expect(settings.getByText("Saved", {exact: true})).toBeVisible();
	await shoot(settings, "critical-party");
	await expect(panel).toContainText("Perkins crits. The DM chooses the rule");
	await window.close();
});
