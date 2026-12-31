// The line of the sheet about the running fight: its place in the window. What it says: test/unit/fight-line.test.js.
import {expect, test} from "@playwright/test";
import {flow, heroJoins, page, send} from "../helpers/flows.mjs";

flow({hero: true, party: true});

const SIZES = [["computer", 1280, 800], ["tablet", 820, 1180], ["phone", 390, 844]];

/** The place of each button and link of the sheet. The foot of the page lies below the line. */
const places = () => page.locator("main").evaluate(main => [...main.querySelectorAll("button, a:not(.fight-line)")]
	.filter(el => el.checkVisibility() && !el.closest(".app-foot")).map(el => `${el.textContent.trim()} ${Math.round(el.getBoundingClientRect().x)} ${Math.round(el.getBoundingClientRect().y)}`));

test("the line shows without a scroll, moves nothing on the sheet, and leads to the initiative", async () => {
	const sheet = page.url();
	await heroJoins();
	const {parties: [{id}]} = await send("get", "/api/parties");
	const {party} = await send("get", `/api/parties/${id}`);
	const hero = {id: "aaaaaaaaaaaaaaaa", kind: "pc", name: "Ser Test", characterId: party.members[0].characterId, init: 10};
	const wolf = {id: "bbbbbbbbbbbbbbbb", kind: "npc", name: "Grey Wolf", init: 20};
	const fight = (started, turn) => send("put", `/api/parties/${id}/initiative`, {initiative: {started, round: 2, turn, combatants: [wolf, hero]}});
	const line = page.getByTestId("fight-line").getByRole("link");
	await page.reload();
	await expect(page.getByRole("link", {name: "Party: Friday Group"})).toBeVisible();

	for (const [name, width, height] of SIZES) {
		await page.setViewportSize({width, height});
		await expect(line).toHaveCount(0);
		await page.evaluate(() => window.scrollTo(0, 0));
		const before = await places();
		expect(before.length).toBeGreaterThan(20);
		await fight(true, 0);
		await expect(line).toContainText("Turn: Grey Wolf");
		await expect(line).toContainText("You are next");
		await expect(line).toBeInViewport({ratio: 0.98}); // a part of a pixel can be missing
		// Nothing lies on top of it, such as the tabs of a phone.
		expect(await line.evaluate(el => {
			const {left, width, top, bottom} = el.getBoundingClientRect();
			return [top + 3, bottom - 3].every(y => el.contains(document.elementFromPoint(left + width / 2, y)));
		}), name).toBe(true);
		expect(await places(), name).toEqual(before);
		await fight(true, 1);
		await expect(line).toContainText("Your turn");
		expect(await places(), name).toEqual(before);

		// The dice log lies above the line. At the end of the page, the line covers nothing.
		await page.evaluate(() => window.scrollTo(0, 0));
		await page.getByRole("button", {name: /^Dice/}).first().click();
		const panel = await page.locator(".dice-panel").boundingBox();
		expect(panel.y + panel.height).toBeLessThanOrEqual((await line.boundingBox()).y);
		await page.locator(".dice-panel").getByRole("button", {name: "Close"}).click();
		await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
		const end = await page.locator(".sheet-grid").boundingBox();
		expect(end.y + end.height).toBeLessThanOrEqual((await line.boundingBox()).y);
		await fight(false, 0);
		await expect(line).toHaveCount(0);
	}

	await fight(true, 1);
	await line.click();
	await expect(page.locator(".init-row.current")).toContainText("Ser Test");
	await page.goto(sheet);
	await expect(line).toContainText("Your turn");
});
