// A thing that exists saves itself: clocks, notes, own items and own effects. NPCs and roll tables: npcs.spec.js and
// prepare.spec.js.
import {expect, test} from "@playwright/test";
import {flow, page, send} from "../helpers/flows.mjs";

flow({hero: true, party: true});

const partyId = async () => (await send("get", "/api/parties")).parties.find(p => p.name === "Friday Group").id;

test("a clock and a note save themselves, wait with a wrong field, and can be taken back", async () => {
	const id = await partyId();
	await send("post", `/api/parties/${id}/clocks`, {name: "The ritual", steps: 6, visible: false});
	await send("post", `/api/parties/${id}/notes`, {title: "Session 1", date: "2027-01-01", text: "We met.", visible: false});
	const clocks = async () => (await send("get", `/api/parties/${id}/clocks`)).clocks[0];
	const note = async () => (await send("get", `/api/parties/${id}/notes`)).notes[0];
	await page.goto(`/#/party/${id}/notes`);

	const box = page.getByRole("region", {name: "Clocks"});
	await box.getByRole("button", {name: "Edit: The ritual"}).click();
	const clock = box.locator(".clock-line form");
	await expect(clock.getByRole("button", {name: "Save"})).toHaveCount(0);
	await clock.getByLabel("Name of the clock").fill("");
	await expect(clock.getByRole("status")).toHaveText("Not saved: Enter a name for the clock.");
	await clock.getByLabel("Steps").selectOption("8");
	await expect.poll(async () => (await clocks()).steps).toBe(8);
	expect((await clocks()).name).toBe("The ritual");
	await clock.getByLabel("Name of the clock").fill("The summoning");
	await expect.poll(async () => (await clocks()).name).toBe("The summoning");
	await expect(clock.getByRole("status")).toHaveText("Saved");
	await clock.getByRole("button", {name: "Undo changes"}).click();
	await expect.poll(async () => `${(await clocks()).name} ${(await clocks()).steps}`).toBe("The ritual 6");
	await clock.getByRole("button", {name: "Done"}).click();
	await expect(clock).toHaveCount(0);

	const card = page.locator(".party-note", {hasText: "Session 1"});
	await card.getByRole("button", {name: "Edit"}).click();
	await card.getByLabel("Text").fill("We met in a tavern.");
	await expect.poll(async () => (await note()).text).toBe("We met in a tavern.");
	// Typed text goes out when the DM closes the form before the wait is over.
	await card.getByLabel("Text").fill("We met at the gate.");
	await card.getByRole("button", {name: "Done"}).click();
	await expect.poll(async () => (await note()).text).toBe("We met at the gate.");
	await page.reload();
	await expect(card).toContainText("We met at the gate.");
});

test("an own item and an own effect save themselves, and can be taken back", async () => {
	await page.goto("/");
	await page.getByRole("link", {name: /Ser Test/}).first().click();
	await page.getByRole("tab", {name: "Inventory"}).click();
	const row = name => page.locator(".inv-table tbody tr", {hasText: name});
	const dialog = page.getByRole("dialog");
	await page.getByRole("button", {name: "Add item"}).first().click();
	await page.getByRole("button", {name: "Own item"}).click();
	await dialog.getByLabel("Name", {exact: true}).fill("Lucky coin");
	await dialog.getByRole("button", {name: "Add item"}).click();

	await row("Lucky coin").getByRole("button", {name: "Edit Lucky coin"}).click();
	await expect(dialog.getByRole("button", {name: "Save"})).toHaveCount(0);
	await dialog.getByLabel("Name", {exact: true}).fill("Unlucky coin");
	await expect(row("Unlucky coin")).toHaveCount(1);
	await dialog.getByRole("button", {name: "Undo changes"}).click();
	await expect(row("Lucky coin")).toHaveCount(1);
	await dialog.getByLabel("Name", {exact: true}).fill("Old coin");
	await dialog.locator(".modal__close").click();
	await expect(row("Old coin")).toHaveCount(1);

	await page.getByRole("tab", {name: "Main"}).click();
	const panel = page.getByTestId("on-you");
	const add = () => panel.getByRole("button", {name: "+ Effect"}).click();
	await add();
	await dialog.getByRole("button", {name: "New effect"}).click();
	await dialog.getByLabel("Name").fill("Warded");
	await dialog.getByRole("button", {name: "Save"}).click();
	await add();
	await dialog.getByRole("button", {name: "Change Warded"}).click();
	await dialog.getByLabel("Name").fill("Shielded");
	await expect(panel).toContainText("Shielded");
	await dialog.getByRole("button", {name: "Undo changes"}).click();
	await expect(panel).toContainText("Warded");
	await dialog.getByRole("button", {name: "Done"}).click();
	await expect(dialog).toHaveCount(0);
});
