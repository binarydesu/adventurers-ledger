// What the DM prepares: encounters and roll tables.
import {newCharacter} from "../../shared/character.js";
import {expect, test} from "@playwright/test";
import {shoot} from "../helpers/shots.mjs";
import {flow, heroJoins, page, partyPage} from "../helpers/flows.mjs";
import {allRules} from "../helpers/rules-chip.mjs";

flow({hero: true, party: true});

test("encounters: suggest monsters, read the difficulty, keep loot, and send the fight to the initiative", async () => {
	await heroJoins();
	await page.goto("/#/parties");
	await page.getByRole("link", {name: "Friday Group"}).click();
	await partyPage("Prepare").click();
	const panel = page.getByRole("region", {name: "Encounters", exact: true});
	// A form without a name says so itself, in the words of the app and not in those of the browser.
	const nameField = panel.getByLabel("Name of the new encounter");
	await panel.getByRole("button", {name: "New encounter"}).click();
	await expect(panel.getByRole("alert")).toHaveText("Fill in this field.");
	await expect(nameField).toBeFocused();
	await expect(nameField).toHaveAccessibleDescription("Fill in this field.");
	await shoot(page, "field-message");
	await nameField.fill("   ");
	await expect(panel.getByRole("alert")).toHaveCount(0);
	await panel.getByRole("button", {name: "New encounter"}).click();
	await expect(panel.getByRole("alert")).toHaveText("Fill in this field.");
	await nameField.fill("Bridge fight");
	await panel.getByRole("button", {name: "New encounter"}).click();
	const card = panel.getByRole("region", {name: "Bridge fight"});
	await expect(card.getByText("Low: up to")).toBeVisible();

	// The filters of the monster list: ranges, and the words of the stat blocks.
	await card.getByRole("button", {name: "+ Add monsters"}).click();
	const dialog = page.getByRole("dialog");
	const names = () => dialog.locator(".flist__name").allTextContents();
	await allRules(dialog);
	await dialog.getByRole("button", {name: "Filter", exact: true}).click();
	const filters = page.getByRole("dialog", {name: "Filters"});
	await filters.getByRole("combobox", {name: "CR: From"}).selectOption({label: "1/2"});
	await filters.getByRole("combobox", {name: "CR: To"}).selectOption({label: "1"});
	await filters.getByRole("button", {name: /^Show results/}).click();
	expect(await names()).toEqual(["Mock Bear", "Mock Crocodile", "Mock Eagle", "Mock Imp"]);
	await dialog.getByRole("button", {name: "CR: 1/2 – 1 ✕"}).click();
	await dialog.getByRole("button", {name: "Filter", exact: true}).click();
	await filters.getByRole("spinbutton", {name: "Average hit points: From"}).fill("100");
	await filters.getByRole("button", {name: /^Show results/}).click();
	expect(await names()).toEqual(["Test Dragon"]);
	await dialog.getByRole("button", {name: "Reset"}).click();
	await allRules(dialog);
	// Favorites of the DM stay in this browser.
	await dialog.getByRole("button", {name: "Add Test Goblin to the favorites"}).click();
	await dialog.getByRole("button", {name: "Only favorites (1)"}).click();
	expect(await names()).toEqual(["Test Goblin"]);
	await dialog.getByRole("button", {name: "Remove Test Goblin from the favorites"}).click();

	// By hand: two goblins from the monster list. The dialog stays open and counts them.
	await dialog.getByPlaceholder("Search monsters...").fill("test goblin");
	const row = dialog.locator("tr", {hasText: "Test Goblin"});
	await row.getByRole("button", {name: "+ Add"}).click();
	await expect(dialog.locator(".picker__chosen")).toHaveText("1× Test Goblin");
	await row.getByRole("button", {name: "+ Add"}).click();
	await expect(dialog.locator(".picker__chosen")).toHaveText("2× Test Goblin");
	await dialog.getByRole("button", {name: "Done"}).click();
	const goblin = card.locator(".enc-monsters tr", {hasText: "Test Goblin"});
	await goblin.getByRole("button", {name: "One more: Test Goblin"}).click();
	await expect(goblin.locator(".enc-count b")).toHaveText("3");
	await expect(card.locator(".loot__head")).toContainText("Monsters: 3");
	await expect(card.locator(".loot__head .pill")).toBeVisible();
	// The stat block of a monster in the plan, first with a server that is busy.
	const busy = route => route.fulfill({status: 503, json: {error: "data_unavailable", message: "Data is still loading"}});
	await page.route("**/api/data/monster?*", busy);
	await page.reload();
	await goblin.getByRole("button", {name: "Test Goblin", exact: true}).click();
	const stat = page.getByRole("dialog", {name: "Test Goblin"});
	await expect(stat).toContainText("The stat block did not load.");
	await page.unroute("**/api/data/monster?*", busy);
	await stat.getByRole("button", {name: "Try again"}).click();
	await expect(stat).toContainText("Only you see the rolls from this stat block.");
	await page.keyboard.press("Escape");
	await expect(card.getByText("Benchmark: the challenge ratings add up to 0.75.")).toBeVisible();

	// A guest makes the group stronger, and an idea goes into the note.
	const limits = card.locator(".enc-scale .row");
	const before = await limits.textContent();
	await card.getByLabel("Not in the app:").selectOption("5");
	await card.locator(".enc-group__add").getByRole("button", {name: "Add"}).click();
	await expect(card.getByRole("button", {name: "Remove the guest of level 5"})).toBeVisible();
	expect(await limits.textContent()).not.toBe(before);
	await card.getByRole("button", {name: "Add an idea"}).click();
	await expect(card.getByLabel("Place and notes")).not.toHaveValue("");

	// Suggested loot becomes a normal loot drop with the name of the encounter.
	await card.getByRole("button", {name: "Suggest loot"}).click();
	await card.getByRole("button", {name: "Keep as prepared loot"}).click();
	await card.getByRole("button", {name: "Show the loot"}).click();
	const drop = page.locator(".loot").getByRole("region", {name: "Bridge fight"}).filter({has: page.getByRole("button", {name: "Drop all"})});
	await expect(drop.getByRole("group", {name: "Coins of this loot drop"})).toBeVisible();
	await expect(drop.locator("tbody tr").first()).toBeVisible();
	await drop.getByRole("button", {name: "Delete Bridge fight"}).click();
	await page.getByRole("dialog").getByRole("button", {name: "Delete"}).click();
	await expect(drop).toHaveCount(0);

	// All of it is still there after a reload.
	await page.reload();
	await partyPage("Prepare").click();
	await expect(goblin.locator(".enc-count b")).toHaveText("3");
	await expect(card.getByRole("button", {name: "Suggest loot"})).toBeVisible();

	// The fight goes to the initiative list, with the characters of the group.
	await card.getByRole("button", {name: "Show to players in initiative"}).click();
	const list = page.locator(".init-list");
	for (const name of ["Test Goblin 1", "Test Goblin 2", "Test Goblin 3", "Ser Test"]) await expect(list.getByText(name, {exact: true})).toBeVisible();
	await page.getByRole("button", {name: "Empty the list"}).click();
	await page.getByRole("dialog").getByRole("button", {name: "Empty the list"}).click();
	await expect(list.getByText("Test Goblin 1", {exact: true})).toHaveCount(0);

	await page.goto("/#/parties");
	await page.getByRole("link", {name: "Friday Group"}).click();
	await partyPage("Prepare").click();
	await card.getByRole("button", {name: "Delete Bridge fight"}).click();
	await page.getByRole("dialog").getByRole("button", {name: "Delete"}).click();
	await expect(card).toHaveCount(0);
});

test("encounters: monsters that arrive in a later round wait, and the DM adds them", async () => {
	const headers = {"X-Requested-With": "ledger"};
	const {party} = await (await page.request.post("/api/parties", {headers, data: {name: "Second Wave", ruleset: "2024"}})).json();
	const monsters = [{key: "test goblin|tst", name: "Test Goblin", cr: "1/4", count: 1}, {key: "mock bear|tst", name: "Mock Bear", cr: "1", count: 2}];
	await page.request.post(`/api/parties/${party.id}/encounters`, {headers, data: {name: "Ford", monsters, guests: [3]}});
	const names = () => page.locator(".init-row .init-row__who b").allTextContents();
	const later = page.getByRole("region", {name: "Later"});
	const message = page.locator(".init-arriving");
	const next = page.getByRole("button", {name: /^Next turn/});
	try {
		await page.goto(`/#/party/${party.id}/prepare`);
		const card = page.getByRole("region", {name: "Ford"});
		// The advice for many monsters shows that the difficulty is there.
		await expect(card.getByText("Let some of them arrive later.")).toBeVisible();
		await expect(card.getByText("those that arrive later")).toHaveCount(0);
		const round = card.getByLabel("Arrives in round: Mock Bear");
		await round.fill("2");
		await round.press("Enter");
		await expect(card.getByText("The difficulty counts all monsters, also those that arrive later: 2.")).toBeVisible();
		await card.getByRole("button", {name: "Show to players in initiative"}).click();
		await expect.poll(names).toEqual(["Test Goblin"]);
		await expect(later).toContainText("2× Mock Bear");
		await page.getByLabel("Players without a character in the app").fill("Anna");
		await page.getByRole("button", {name: "Add names"}).click();
		await page.getByLabel("Initiative: Anna", {exact: true}).fill("12");
		await page.getByLabel("Initiative: Test Goblin", {exact: true}).fill("8");
		await page.keyboard.press("Enter");
		await page.getByRole("button", {name: "Start the fight"}).click();
		await next.click();
		await expect(message).toHaveCount(0);
		await next.click();
		await expect(message).toContainText("Round 2. These monsters arrive now: 2× Mock Bear.");
		await expect.poll(names).toEqual(["Anna", "Test Goblin"]);
		// The message comes once for a round. A new round gives a new one.
		await message.getByRole("button", {name: "Not now"}).click();
		await expect(message).toHaveCount(0);
		await next.click();
		await next.click();
		await expect(page.getByText("Round 3", {exact: true})).toBeVisible();
		await expect(message).toHaveCount(0);
		// A fight runs, so the planner asks before the players see more monsters.
		await page.goto(`/#/party/${party.id}/prepare`);
		await card.getByRole("button", {name: "Show to players in initiative"}).click();
		const question = page.getByRole("dialog");
		await expect(question).toContainText("A fight is running. Add Ford to it?");
		await question.getByRole("button", {name: "Cancel"}).click();
		await page.goto(`/#/party/${party.id}/initiative`);
		await expect.poll(names).toEqual(["Anna", "Test Goblin"]);
		await later.getByLabel("Arrives in round: 2× Mock Bear").fill("4");
		await page.keyboard.press("Enter");
		await next.click();
		await next.click();
		await message.getByRole("button", {name: "Add now"}).click();
		await expect.poll(names).toEqual(["Anna", "Test Goblin", "Mock Bear 1", "Mock Bear 2"]);
		await expect(page.locator(".init-row.current")).toContainText("Anna");
		await expect(page.getByText("Round 4", {exact: true})).toBeVisible();
		await expect(later).toHaveCount(0);
		await page.locator(".init-undo").click();
		await expect(later).toContainText("2× Mock Bear");
		await page.getByRole("button", {name: "End the fight"}).click();
		await page.getByRole("dialog").getByRole("button", {name: "End the fight"}).click();
		await expect(later).toHaveCount(0);
		await expect.poll(names).toEqual(["Anna"]);
	} finally {
		await page.request.delete(`/api/parties/${party.id}`, {headers});
	}
});

test("encounters: the DM splits a row, and the numbers go on over both waves", async () => {
	const headers = {"X-Requested-With": "ledger"};
	const {party} = await (await page.request.post("/api/parties", {headers, data: {name: "Two Waves", ruleset: "2024"}})).json();
	await page.request.post(`/api/parties/${party.id}/encounters`, {headers, data: {name: "Ford", monsters: [{key: "test goblin|tst", name: "Test Goblin", cr: "1/4", count: 6}], guests: [3]}});
	try {
		await page.goto(`/#/party/${party.id}/prepare`);
		const card = page.getByRole("region", {name: "Ford"});
		const rows = card.locator(".enc-monsters tbody tr");
		const numbers = () => rows.locator(".enc-count b").allTextContents();
		const xp = await card.locator(".enc-sum").textContent();
		await card.getByRole("button", {name: "Split: Test Goblin"}).click();
		await expect.poll(numbers).toEqual(["3", "3"]);
		expect(await card.locator(".enc-sum").textContent()).toBe(xp);
		await expect(card).toContainText("Monsters: 6");
		const round = card.getByLabel("Arrives in round: Test Goblin, round 2");
		await round.fill("3");
		await round.press("Enter");
		await card.getByRole("button", {name: "One less: Test Goblin, round 3"}).click();
		await expect.poll(numbers).toEqual(["3", "2"]);
		await card.getByRole("button", {name: "Show to players in initiative"}).click();
		await expect.poll(() => page.locator(".init-row .init-row__who b").allTextContents()).toEqual(["Test Goblin 1", "Test Goblin 2", "Test Goblin 3"]);
		await expect(page.getByRole("region", {name: "Later"})).toContainText("2× Test Goblin");
		const {initiative} = await (await page.request.get(`/api/parties/${party.id}/initiative`)).json();
		expect(initiative.waiting.map(c => [c.name, c.arrives])).toEqual([["Test Goblin 4", 3], ["Test Goblin 5", 3]]);
		// Nothing gets the number of a monster that is gone, or of one that waits.
		const own = page.locator(".init-own");
		for (const [gone, now] of [["Test Goblin 1", ["Test Goblin 2", "Test Goblin 3", "Test Goblin 6"]], ["Test Goblin 6", ["Test Goblin 2", "Test Goblin 3", "Test Goblin 7"]]]) {
			await page.getByRole("button", {name: `Remove: ${gone}`}).click();
			await own.getByLabel("Name").fill("Test Goblin");
			await own.getByRole("button", {name: "Add"}).click();
			await expect.poll(() => page.locator(".init-row .init-row__who b").allTextContents()).toEqual(now);
		}
		// The same round makes one row again.
		await partyPage("Prepare").click();
		await card.getByLabel("Arrives in round: Test Goblin, round 3").fill("");
		await page.keyboard.press("Enter");
		await expect.poll(numbers).toEqual(["5"]);
		await expect(card.getByLabel("Arrives in round: Test Goblin")).toHaveValue("");
	} finally {
		await page.request.delete(`/api/parties/${party.id}`, {headers});
	}
});

test("prepare: a list of the DM that did not load says so, and \"Try again\" loads it", async () => {
	const headers = {"X-Requested-With": "ledger"};
	const {party} = await (await page.request.post("/api/parties", {headers, data: {name: "No Signal", ruleset: "2024"}})).json();
	const lists = [/\/api\/npcs$/, /\/api\/roll-tables$/, /\/api\/parties\/[^/]+\/encounters$/, /\/api\/parties\/[^/]+\/loot$/];
	const off = route => route.abort("internetdisconnected");
	const panel = name => page.getByRole("region", {name, exact: true});
	try {
		for (const url of lists) await page.route(url, off);
		await page.goto(`/#/party/${party.id}/prepare`);
		await page.reload();
		for (const name of ["Encounters", "NPCs", "Roll tables", "Prepared loot"]) await expect(panel(name).getByRole("alert")).toContainText("The list did not load.");
		for (const url of lists) await page.unroute(url, off);
		for (const name of ["Encounters", "NPCs", "Roll tables", "Prepared loot"]) {
			await panel(name).getByRole("button", {name: "Try again"}).click();
			await expect(panel(name).getByRole("alert")).toHaveCount(0);
		}
		await expect(panel("Roll tables").getByRole("button", {name: "New roll table"})).toBeEnabled();
		// The encounters have the NPCs too, for their rows and for the dialog that adds monsters.
		await page.route(lists[0], off);
		await page.reload();
		await expect(panel("Encounters").getByRole("alert")).toContainText("The list of the NPCs did not load.");
		await page.unroute(lists[0], off);
		await panel("Encounters").getByRole("button", {name: "Try again"}).click();
		await expect(panel("Encounters").getByRole("alert")).toHaveCount(0);
	} finally {
		for (const url of lists) await page.unroute(url, off);
		await page.request.delete(`/api/parties/${party.id}`, {headers});
	}
});

test("roll tables: the DM pastes a list, rolls in secret and shows the result", async ({browser}) => {
	const call = (p, url, body, method = "POST") => p.evaluate(async ([u, b, m]) => (await fetch(u, {method: m, headers: {"Content-Type": "application/json", "X-Requested-With": "ledger"}, body: b && JSON.stringify(b)})).json(), [url, body, method]);
	// The DM is an account of its own, because an account can make only some parties in an hour.
	const contexts = [];
	const signIn = async username => {
		const {tempPassword} = await call(page, "/api/admin/users", {username});
		contexts.push(await browser.newContext());
		const p = await contexts.at(-1).newPage();
		await p.goto("/#/");
		await call(p, "/api/login", {username, password: tempPassword});
		await call(p, "/api/account/password", {current: tempPassword, next: `${username} has a long passphrase`});
		return p;
	};
	const [dm, p] = [await signIn("rumormonger"), await signIn("listener")];
	const {party} = await call(dm, "/api/parties", {name: "Rumor mill", ruleset: "2024"});
	const {party: second} = await call(dm, "/api/parties", {name: "Second mill", ruleset: "2014"});
	const {character} = await call(p, "/api/characters", {data: newCharacter({ruleset: "2024", name: "Lina Listen"})});
	await call(p, "/api/parties/join", {code: party.inviteCode, characterId: character.id});
	await p.goto(`/#/party/${party.id}`);
	await p.reload();
	await expect(p.locator(".crew-row")).toHaveCount(1);

	await dm.goto(`/#/party/${party.id}/prepare`);
	await dm.reload();
	const box = dm.getByRole("region", {name: "Roll tables"});
	const form = dm.getByRole("dialog", {name: /roll table/});
	const save = form.getByRole("button", {name: "Save"});
	await expect(box).toContainText("you find them in each of your parties");
	await expect(box).toContainText("No roll tables yet");
	await box.getByRole("button", {name: "New roll table"}).click();
	await expect(form.getByLabel("Name")).toBeFocused();
	await expect(save).toBeDisabled();
	await dm.keyboard.type("Rumors");
	const results = form.getByLabel("Results");
	await results.fill("The well\nThe well\nThe well\n\nThe well\nThe well\nThe well\n");
	await expect(form).toContainText("This table rolls a d6. Each line counts once.");

	// A gap and an overlap have a message, and the form does not save them.
	await results.fill("1-3 The well\n5-8 The well");
	await expect(form.getByRole("status")).toHaveText("No line has the number 4.");
	await expect(save).toBeDisabled();
	await results.fill("1-4 The well\n4-8 The well");
	await expect(form.getByRole("status")).toHaveText("Lines 1 and 2 both have the number 4.");
	await results.fill("1-4 The well\n5-8 The well");
	await expect(form.getByRole("status")).toHaveText("This table rolls a d8. The lines have their own numbers.");
	// Escape does not lose the text.
	await dm.keyboard.press("Escape");
	const question = dm.getByRole("dialog", {name: "Discard the changes"});
	await question.getByRole("button", {name: "Cancel"}).click();
	await save.click();
	await expect(form).toHaveCount(0);

	await box.getByRole("button", {name: "Roll d8: Rumors"}).click();
	const line = box.getByRole("listitem").filter({hasText: "Rumors"});
	await expect(line.locator(".rtab__result")).toContainText("The well");
	await expect(p.locator(".roll-log")).toHaveCount(1);
	expect(JSON.stringify(await call(p, `/api/parties/${party.id}/log`, undefined, "GET"))).not.toMatch(/Rumors|The well/);
	await expect(p.locator("main")).not.toContainText("The well");
	await line.getByRole("button", {name: "Show to the players: Rumors"}).click();
	await expect(line).toContainText("The players see this");
	await expect(p.locator(".roll-log__row").first()).toContainText("The well");
	// On a phone, the message after the roll has the text of the line, and not only the number.
	const wide = dm.viewportSize();
	await dm.setViewportSize({width: 390, height: 800});
	await box.getByRole("button", {name: "Roll d8: Rumors"}).click();
	await expect(dm.locator(".toast").last()).toHaveText(/^Rumors: \d \(secret\) · The well$/);
	await dm.setViewportSize(wide);
	await p.goto(`/#/party/${party.id}/prepare`);
	await expect(p.locator("main")).toContainText("Only the DM");
	await expect(p.getByRole("region", {name: "Roll tables"})).toHaveCount(0);

	// The other party of this DM has the table too. A change in another tab stops the save, and the DM decides which state counts.
	await dm.goto(`/#/party/${second.id}/prepare`);
	await box.getByRole("button", {name: "Edit: Rumors"}).click();
	await expect(results).toHaveValue("1-4 The well\n5-8 The well");
	const [table] = (await call(dm, "/api/roll-tables", undefined, "GET")).rollTables;
	await call(dm, `/api/roll-tables/${table.id}`, {...table, name: "Gossip"}, "PUT");
	await results.fill("3 wolves\n2 bears");
	await expect(form).toContainText("This table rolls a d2. Each line counts once.");
	await expect(form.getByRole("alert")).toContainText("changed in another tab");
	await expect(box.locator(".rtab__name")).toHaveText("Gossip");
	await form.getByRole("button", {name: "Replace with mine"}).click();
	await expect(form.getByText("Saved", {exact: true})).toBeVisible();
	await form.getByRole("button", {name: "Done"}).click();
	await expect(form).toHaveCount(0);
	await expect(box.locator(".rtab__name")).toHaveText("Rumors");
	await expect(box.getByRole("button", {name: "Roll d2: Rumors"})).toBeVisible();

	await box.getByRole("button", {name: "Delete Rumors"}).click();
	await dm.getByRole("dialog").getByRole("button", {name: "Delete"}).click();
	await expect(box).toContainText("No roll tables yet");
	for (const context of contexts) await context.close();
});
