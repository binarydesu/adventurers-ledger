// The roster: cards, files of Foundry VTT, the trash, and characters in a party.
import {newCharacter} from "../../shared/character.js";
import {expect, test} from "@playwright/test";
import fs from "node:fs/promises";
import {chooseCharacterFile} from "../helpers/character-file.mjs";
import {addCharacter, cardMenu, flow, listRow, page} from "../helpers/flows.mjs";

flow({hero: true, party: true});

test("roster: the whole card opens the sheet, and the rare actions are in a menu", async () => {
	await page.goto("/#/");
	const card = page.locator(".card", {hasText: "Ser Test"});
	for (const name of ["Sheet", "Build", "Party"]) await expect(card.getByRole("button", {name, exact: true})).toBeVisible();
	await expect(card.getByRole("button", {name: "Delete", exact: true})).toHaveCount(0);
	for (const name of ["Print", "Clone", "Save as a file", "Export for Foundry VTT…", "Delete"]) {
		const entry = await cardMenu(card, name);
		await expect(entry).toBeVisible();
		// The menu lies over the cards after it.
		expect(await entry.evaluate(el => {
			const box = el.getBoundingClientRect();
			return el.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
		})).toBe(true);
		await page.keyboard.press("Escape");
		await expect(entry).toHaveCount(0);
	}
	await card.click({position: {x: 12, y: 12}});
	await expect(page.locator(".sheet-name")).toHaveText("Ser Test");
});

test("roster: the labels and the buttons of the cards in one row are on one line", async () => {
	const size = page.viewportSize();
	const card = (id, name, species) => ({id, name, ruleset: "2024", version: 1, summary: {species, classes: "Fighter 1", pending: 0}});
	await page.route("**/api/characters", route => route.fulfill({json: {characters: [card("a", "Short", "Human"), card("b", "Long", "A species with a very long name that needs more than one line on its card")]}}));
	try {
		await page.goto("/#/");
		await page.reload();
		const cards = page.locator(".card");
		await expect(cards).toHaveCount(2);
		const lines = await cards.evaluateAll(list => list.map(el => [el, el.querySelector(".card__sub"), el.querySelector(".pill"), el.querySelector(".card__actions")].map(x => x.getBoundingClientRect())).map(([box, sub, label, buttons]) => ({top: box.y, text: sub.height, label: label.y, buttons: buttons.y})));
		expect(lines[1].top).toBe(lines[0].top);
		expect(lines[1].text).toBeGreaterThan(lines[0].text);
		expect(Math.abs(lines[1].label - lines[0].label)).toBeLessThan(1);
		expect(Math.abs(lines[1].buttons - lines[0].buttons)).toBeLessThan(1);
		// The four buttons of a card are on one line, also where one more card fits next to the others.
		await page.unroute("**/api/characters");
		await page.route("**/api/characters", route => route.fulfill({json: {characters: Array.from({length: 6}, (_, i) => card(`c${i}`, `Hero ${i}`, "Human"))}}));
		await page.reload();
		await expect(cards).toHaveCount(6);
		for (let width = 360; width <= 1560; width += 40) {
			await page.setViewportSize({width, height: 800});
			const tops = await cards.locator(".card__actions").evaluateAll(list => list.map(el => new Set([...el.children].map(x => Math.round(x.getBoundingClientRect().y))).size));
			expect(Math.max(...tops), `lines of buttons at ${width} px`).toBe(1);
		}
	} finally {
		await page.setViewportSize(size);
		await page.unroute("**/api/characters");
		await page.reload();
	}
});

test.describe("from the builder to the trash", () => {
	test.describe.configure({mode: "serial"});

	test("a new character: Discard deletes it, and after the sheet the button is gone", async () => {
		const make = async name => {
			await page.goto("/#/new");
			await page.fill("#nc-name", name);
			await page.getByRole("button", {name: "Create", exact: true}).click();
			await expect(page.locator(".steps")).toBeVisible();
		};
		const discard = page.locator(".builder").getByRole("button", {name: "Discard"});
		const card = name => page.locator(".card", {hasText: name});
		await make("Short Lived");
		await listRow("Wizard").dblclick(); // this change is not saved yet when the character goes
		await discard.click();
		await page.getByRole("dialog").getByRole("button", {name: "Cancel"}).click();
		await expect(discard).toBeVisible();
		const saves = [];
		page.on("request", r => r.method() === "PATCH" && saves.push(r.url()));
		await discard.click();
		await page.getByRole("dialog").getByRole("button", {name: "Discard"}).click();
		await expect(page).toHaveURL(/#\/$/);
		await expect(page.locator(".card").first()).toBeVisible();
		await expect(card("Short Lived")).toHaveCount(0);
		saves.length = 0;
		await page.waitForTimeout(1000);
		expect(saves).toEqual([]);

		await make("Long Lived");
		await page.reload();
		await expect(discard).toBeVisible();
		const builder = page.url();
		await page.goto(builder.replace(/build.*/, "sheet"));
		await expect(page.locator(".sheet-name")).toHaveText("Long Lived");
		await page.goto(builder);
		await expect(page.locator(".steps")).toBeVisible();
		await expect(discard).toHaveCount(0);
		await page.evaluate(async c => fetch(`/api/characters/${c}`, {method: "DELETE", headers: {"X-Requested-With": "ledger"}}), builder.match(/\/c\/([^/]+)/)[1]);
		await page.goto("/#/");
	});

	test("foundry: export an actor file, import it again as a new character, then delete the copy", async () => {
		await page.goto("/#/");
		const card = page.locator(".card", {hasText: "Ser Test"});
		await (await cardMenu(card, "Export for Foundry VTT…")).click();
		const dialog = page.getByRole("dialog", {name: "Export for Foundry VTT"});
		const [download] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("button", {name: "Download actor file"}).click()]);
		expect(download.suggestedFilename()).toBe("Ser Test.foundry-actor.json");
		const actor = JSON.parse(await fs.readFile(await download.path(), "utf8"));
		expect(actor.type).toBe("character");
		expect(actor.items.find(i => i.type === "class").name).toBe("Fighter");
		expect(actor.items.every(i => i.img.startsWith("icons/"))).toBe(true);
		await dialog.getByRole("button", {name: "Copy macro"}).click();
		await expect(page.getByText("The macro is copied.")).toBeVisible();
		await expect(dialog.getByRole("textbox", {name: "Text of the macro"})).toHaveValue(/^\/\/ Adventurer's Ledger: complete an imported character/);
		await dialog.getByRole("button", {name: "Close"}).first().click();
		actor.name = "Foundry Copy";
		await page.goto("/#/new");
		await chooseCharacterFile(page, {name: "actor.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(actor))});
		await expect(page.locator(".sheet-name")).toHaveText("Foundry Copy");
		await expect(page.getByText("Imported from Foundry VTT.")).toBeVisible();
		await page.goto("/#/");
		await (await cardMenu(page.locator(".card", {hasText: "Foundry Copy"}), "Delete")).click();
		await page.locator(".modal").getByRole("button", {name: "Delete", exact: true}).click();
		await expect(page.locator(".card", {hasText: "Foundry Copy"})).toHaveCount(0);
	});

	test("trash: a deleted character comes back with one click, or goes for good", async () => {
		const card = page.locator(".card", {hasText: "Foundry Copy"});
		const line = page.getByTestId("trash");
		const toggle = line.getByRole("button", {name: /^Deleted characters/});
		await page.goto("/#/");
		await toggle.click();
		const row = line.locator("li", {hasText: "Foundry Copy"});
		await expect(row).toContainText(`Gone for good on ${new Date(Date.now() + 30 * 86400e3).toISOString().slice(0, 7)}`);
		await expect(line).not.toContainText("Short Lived"); // "Discard" in the builder needs no trash
		await row.getByRole("button", {name: "Restore"}).click();
		await expect(page.getByText("Foundry Copy is back.")).toBeVisible();
		await expect(card).toHaveCount(1);
		await expect(row).toHaveCount(0);

		await (await cardMenu(card, "Delete")).click();
		await expect(page.getByRole("dialog")).toContainText("The character stays in the trash for 30 days");
		await page.getByRole("dialog").getByRole("button", {name: "Delete", exact: true}).click();
		await expect(card).toHaveCount(0);
		await expect(row).toBeVisible().catch(() => toggle.click());
		await row.getByRole("button", {name: "Delete for good"}).click();
		await expect(page.getByRole("dialog")).toContainText("This cannot be undone.");
		await page.getByRole("dialog").getByRole("button", {name: "Delete for good"}).click();
		await expect(row).toHaveCount(0);
		await page.reload();
		await expect(page.locator(".card").first()).toBeVisible();
		await expect(page.getByText("Foundry Copy")).toHaveCount(0);
	});
});

test("foundry: the actor file has only what the allowed sources of the party leave on the sheet", async () => {
	const call = (url, body, method = "POST") => page.evaluate(async ([u, b, m]) => (await fetch(u, {method: m, headers: {"Content-Type": "application/json", "X-Requested-With": "ledger"}, body: b && JSON.stringify(b)})).json(), [url, body, method]);
	const pools = {"spells:priest|tst:cantrips": ["holy flicker|tst"], "spells:priest|tst:prepared": ["mend wounds|tst", "quick word|tst"]};
	const {character} = await call("/api/characters", {data: {...newCharacter({ruleset: "2024", name: "Export Test"}), species: {key: "testling|tst"}, levels: [1, 2].map(() => ({class: "priest|tst", hp: null})), pools}});
	const {party} = await call("/api/parties", {name: "Export Party", ruleset: "2024"});
	const card = page.locator(".card", {hasText: "Export Test"});
	const spellsIn = async click => {
		await click();
		const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("dialog").getByRole("button", {name: "Download actor file"}).click()]);
		await page.keyboard.press("Escape");
		const actor = JSON.parse(await fs.readFile(await download.path(), "utf8"));
		return actor.items.filter(i => i.type === "spell").length;
	};
	const fromRoster = async () => {
		await page.goto("/#/parties");
		await page.goto("/#/");
		return spellsIn(async () => (await cardMenu(card, "Export for Foundry VTT…")).click());
	};
	const fromSheet = async () => {
		await page.goto(`/#/c/${character.id}/sheet`);
		await page.reload();
		await expect(page.locator(".sheet-name")).toHaveText("Export Test");
		await page.getByRole("button", {name: "More"}).click();
		return spellsIn(() => page.getByRole("button", {name: "Export for Foundry…", exact: true}).click());
	};
	try {
		expect([await fromRoster(), await fromSheet()]).toEqual([3, 3]);
		await call("/api/parties/join", {code: party.inviteCode, characterId: character.id});
		await call(`/api/parties/${party.id}`, {sourcePolicy: {mode: "blacklist", list: ["TST"]}}, "PUT");
		expect([await fromRoster(), await fromSheet()]).toEqual([0, 0]);
	} finally {
		await call(`/api/parties/${party.id}`, null, "DELETE");
		await call(`/api/characters/${character.id}`, null, "DELETE");
	}
});

test("roster: an existing character can join a party later and leave it again", async () => {
	await addCharacter({name: "Pathfinder"});
	await page.goto("/#/");
	const card = page.locator(".card", {hasText: "Pathfinder"});
	await expect(card).toBeVisible();
	await expect(card.locator(".pill", {hasText: "In party"})).toHaveCount(0);
	await card.getByRole("button", {name: "Party", exact: true}).click();
	const dialog = page.getByRole("dialog");
	await expect(dialog).toContainText("Party of Pathfinder");
	await dialog.getByRole("combobox", {name: "Add to one of your parties"}).selectOption({label: "Friday Group"});
	await dialog.getByRole("button", {name: "Add", exact: true}).click();
	await expect(card.locator(".pill", {hasText: "In party"})).toBeVisible();
	// The same window now offers to leave the party.
	await card.getByRole("button", {name: "Party", exact: true}).click();
	await expect(page.getByRole("dialog")).toContainText("In the party Friday Group");
	await page.getByRole("dialog").getByRole("button", {name: "Leave the party"}).click();
	await expect(card.locator(".pill", {hasText: "In party"})).toHaveCount(0);
});
