// What is on a character for some turns only: the time in its label, the dialog that changes it, and what is over. By hand and
// at the table. The rules: test/unit/timers.test.js.
import {expect, test} from "@playwright/test";
import {flow, heroJoins, noSideScrollNow, page, saved, send} from "../helpers/flows.mjs";

flow({hero: true, party: true});

const onYou = () => page.getByTestId("on-you");
const dialog = () => page.getByRole("dialog", {name: "How long it lasts"});
const shot = async name => (process.env.SHOTS ? page.screenshot({path: `${process.env.SHOTS}/${name}.png`}) : null);

async function wobble (time) {
	await onYou().getByRole("button", {name: "+ Condition"}).click();
	await page.getByRole("dialog", {name: "Conditions"}).getByRole("button", {name: "Test Wobble"}).click();
	await page.getByRole("dialog", {name: "Conditions"}).getByRole("button", {name: "Done"}).click();
	await onYou().getByRole("button", {name: "Durations"}).click();
	await dialog().getByRole("combobox", {name: "Test Wobble"}).selectOption({label: time});
}

test("by hand: New turn counts down, what is over goes off, and it can come back", async () => {
	for (const [name, width, height] of [["computer", 1280, 800], ["tablet", 820, 1180], ["phone", 390, 844]]) {
		await page.setViewportSize({width, height});
		await wobble("2 rounds");
		await shot(`durations-dialog-${name}`);
		await noSideScrollNow();
		await dialog().getByRole("button", {name: "Done"}).click();
		await expect(onYou()).toContainText("2 rounds");
		await noSideScrollNow();
		await page.getByRole("button", {name: "New turn"}).click();
		await expect(onYou()).toContainText("until your next turn");
		await shot(`durations-label-${name}`);
		await page.getByRole("button", {name: "New turn"}).click();
		await expect(page.getByTestId("ended")).toContainText("Test Wobble: the time is over.");
		await expect(onYou().getByRole("button", {name: "End Test Wobble"})).toHaveCount(0);
		await shot(`durations-over-${name}`);
		await noSideScrollNow();
		await page.getByRole("button", {name: "Test Wobble: on again"}).click();
		await expect(page.getByTestId("ended")).toHaveCount(0);
		await onYou().getByRole("button", {name: "End Test Wobble"}).click();
	}
});

test("at the table: the initiative counts the own turns, also after a reload", async () => {
	await heroJoins();
	const {parties: [{id}]} = await send("get", "/api/parties");
	const {party} = await send("get", `/api/parties/${id}`);
	const hero = {id: "aaaaaaaaaaaaaaaa", kind: "pc", name: "Ser Test", characterId: party.members[0].characterId, init: 20};
	const wolf = {id: "bbbbbbbbbbbbbbbb", kind: "npc", name: "Grey Wolf", init: 10};
	const fight = (started, round, turn) => send("put", `/api/parties/${id}/initiative`, {initiative: {started, round, turn, combatants: [hero, wolf]}});
	await page.reload();
	await fight(true, 1, 0);
	await expect(page.getByTestId("fight-line")).toContainText("Your turn");
	await wobble("Until your next turn ends");
	await expect(dialog()).toContainText("The fight of your party counts your turns.");
	await dialog().getByRole("button", {name: "Done"}).click();
	await saved();
	await fight(true, 1, 1);
	await expect(page.getByTestId("fight-line")).toContainText("Grey Wolf");
	await expect(onYou()).toContainText("until your next turn ends");
	await page.reload();
	await fight(true, 2, 0);
	await expect(onYou()).toContainText("until this turn ends");
	// "New turn" only clears the used actions while the fight counts.
	await page.getByRole("button", {name: "New turn"}).click();
	await expect(onYou()).toContainText("until this turn ends");
	await fight(true, 2, 1);
	await expect(page.getByTestId("ended")).toContainText("Test Wobble: the time is over.");
	await fight(true, 3, 0);
	await expect(page.getByTestId("ended")).toHaveCount(0);
	await fight(false, 1, 0);
});
