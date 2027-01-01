// The page of a party: group, treasury, notes, clocks, signals and levels.
import {newCharacter, newState} from "../../shared/character.js";
import {expect, test} from "@playwright/test";
import {flow, heroJoins, importCharacter, page, partyPage, saved, send} from "../helpers/flows.mjs";
import {HEADERS} from "../helpers/server.mjs";

flow({hero: true, party: true});

test("party notes: the DM adds a note, hides it and shows it", async () => {
	await page.goto("/#/parties");
	await page.getByRole("link", {name: "Friday Group"}).click();
	await partyPage("Notes").click();
	await expect(page.getByText("No notes yet.")).toBeVisible();
	expect(await page.locator("summary", {hasText: "New note"}).evaluate(el => getComputedStyle(el, "::before").content)).toContain("▸");
	await page.getByText("New note", {exact: true}).click();
	await page.getByLabel("Title").fill("Recap <i>one</i>");
	await page.getByLabel("Text").fill("You met in a tavern.");
	await page.getByRole("button", {name: "Add note"}).click();
	const note = page.locator(".party-note", {hasText: "Recap <i>one</i>"});
	await expect(note).toContainText("You met in a tavern.");
	await expect(note.locator(".pill")).toHaveText("Hidden");
	await note.getByRole("button", {name: "Show to players"}).click();
	await expect(note.locator(".pill")).toHaveText("Visible");
	await page.reload();
	await expect(page.locator(".party-note", {hasText: "Recap <i>one</i>"}).locator(".pill")).toHaveText("Visible");
});

test("clocks: the DM makes, moves, shows and deletes them, and the player sees the visible ones live", async ({browser}) => {
	const call = (p, url, body, method = "POST") => p.evaluate(async ([u, b, m]) => (await fetch(u, {method: m, headers: {"Content-Type": "application/json", "X-Requested-With": "ledger"}, body: b && JSON.stringify(b)})).json(), [url, body, method]);
	const {party} = await call(page, "/api/parties", {name: "Clock watchers", ruleset: "2024"});
	const {tempPassword} = await call(page, "/api/admin/users", {username: "watcher"});
	const context = await browser.newContext();
	const p = await context.newPage();
	await p.goto("/#/");
	await call(p, "/api/login", {username: "watcher", password: tempPassword});
	await call(p, "/api/account/password", {current: tempPassword, next: "watcher has a long passphrase"});
	const {character} = await call(p, "/api/characters", {data: newCharacter({ruleset: "2024", name: "Wanda Watch"})});
	await call(p, "/api/parties/join", {code: party.inviteCode, characterId: character.id});
	await p.goto(`/#/party/${party.id}`);
	await p.reload();
	await expect(p.locator(".crew-row")).toHaveCount(1);
	const shown = p.getByRole("list", {name: "Clocks"});

	await page.goto(`/#/party/${party.id}/notes`);
	const box = page.getByRole("region", {name: "Clocks"});
	const line = name => box.getByRole("listitem").filter({hasText: name});
	const add = async (name, steps) => {
		await box.getByLabel("Name of the clock").fill(name);
		await box.getByLabel("Steps").selectOption(String(steps));
		await box.getByRole("button", {name: "Add clock"}).click();
		await expect(line(name)).toContainText(`0 of ${steps}`);
	};
	await add("The coup", 4);
	await add("The ritual", 3);
	await expect(box.getByLabel("Name of the clock")).toHaveValue("");
	await expect(line("The ritual").locator(".pill")).toHaveText("Hidden");
	await expect(line("The ritual").locator(".clock__face path")).toHaveCount(3);
	await expect(box.getByRole("button", {name: "One step less: The ritual"})).toBeDisabled();
	await expect(shown).toHaveCount(0);

	await box.getByRole("button", {name: "Show to players: The ritual"}).click();
	await expect(shown).toHaveText("The ritual0 of 3");
	// Fast clicks count each, and a full clock says so and goes no further.
	const more = box.getByRole("button", {name: "One step more: The ritual"});
	await more.dblclick();
	await expect(shown).toContainText("2 of 3");
	await more.click();
	await expect(shown).toContainText("3 of 3 · full");
	await expect(shown.locator(".clock--full .clock__on")).toHaveCount(3);
	await expect(more).toBeDisabled();
	await box.getByRole("button", {name: "One step less: The ritual"}).click();
	await expect(shown).toContainText("2 of 3");
	await expect(shown.locator(".clock--full")).toHaveCount(0);

	await box.getByRole("button", {name: "Edit: The ritual"}).click();
	const form = box.locator(".clock-line form");
	await expect(form.getByLabel("Name of the clock")).toBeFocused();
	await form.getByLabel("Name of the clock").fill("The summoning");
	await form.getByLabel("Steps").selectOption("8");
	await expect(form.getByRole("status")).toHaveText("Saved");
	await form.getByRole("button", {name: "Done"}).click();
	await expect(shown).toHaveText("The summoning2 of 8");

	// The page "Notes" of the player has the clock without a control. The page "Group" of the DM shows the same as the players see.
	await p.goto(`/#/party/${party.id}/notes`);
	await expect(shown).toHaveText("The summoning2 of 8");
	await expect(p.getByRole("button", {name: /One step|Add clock/})).toHaveCount(0);
	await expect(p.locator("main")).not.toContainText("The coup");
	await page.goto(`/#/party/${party.id}`);
	await expect(page.getByRole("list", {name: "Clocks"})).toHaveText("The summoning2 of 8");

	await page.goto(`/#/party/${party.id}/notes`);
	await box.getByRole("button", {name: "Hide from players: The summoning"}).click();
	await expect(shown).toHaveCount(0);
	await box.getByRole("button", {name: "Delete: The summoning"}).click();
	await page.getByRole("dialog").getByRole("button", {name: "Delete"}).click();
	await expect(line("The summoning")).toHaveCount(0);
	await page.reload();
	await expect(line("The coup")).toContainText("0 of 4");
	await expect(box.getByRole("listitem")).toHaveCount(1);
	await context.close();
});

test("own items with rules: a player makes a weapon, and the DM puts one into the treasury that works after the claim", async () => {
	const headers = {"X-Requested-With": "ledger"};
	const {party} = await (await page.request.post("/api/parties", {headers, data: {name: "Forge Guild", ruleset: "2024"}})).json();
	await importCharacter({
		...newCharacter({ruleset: "2024", name: "Forger Fay"}), abilities: {method: "manual", base: {str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10}},
		levels: [{class: "fighter|tst", hp: null}], state: newState(),
	});
	const id = page.url().split("/c/")[1].split("/")[0];
	const dialog = page.getByRole("dialog", {name: "New own item"});
	const fillRules = async name => {
		// The kind comes first. The template is optional, and it fills the fields of the weapon.
		await dialog.getByLabel("What is it?").selectOption({label: "Melee weapon"});
		await dialog.getByLabel("Template (optional)").fill("longsw");
		await dialog.getByRole("button", {name: "Longsword", exact: true}).click();
		await expect(dialog).toContainText("Template: Longsword");
		await expect(dialog.getByLabel("Name", {exact: true})).toHaveValue("Longsword");
		await expect(dialog.getByLabel("With two hands")).toHaveValue("1d10");
		// Another kind takes the template and its name away.
		await dialog.getByLabel("What is it?").selectOption({label: "Shield"});
		await expect(dialog.getByLabel("Name", {exact: true})).toHaveValue("");
		await expect(dialog.getByLabel("Base armor class")).toHaveValue("2");
		await dialog.getByLabel("What is it?").selectOption({label: "Melee weapon"});
		await dialog.getByLabel("Template (optional)").fill("longsw");
		await dialog.getByRole("button", {name: "Longsword", exact: true}).click();
		await dialog.getByLabel("Name", {exact: true}).fill(name);
		await dialog.locator("summary", {hasText: "Magic"}).click();
		await dialog.getByLabel("Attack and damage").fill("one");
		await expect(dialog.getByRole("alert")).toHaveText("Write a whole number from −10 to +10, or leave the field empty.");
		await expect(dialog.getByRole("button", {name: "Add item"})).toBeDisabled();
		await dialog.getByLabel("Attack and damage").fill("1");
		await dialog.getByRole("button", {name: "+ Add damage"}).click();
		await dialog.getByLabel("Extra damage 1: dice").fill("1d6");
		await dialog.getByRole("button", {name: "+ Add an ability"}).click();
		await dialog.getByLabel("Strength: bonus or fixed score").selectOption("set");
		await dialog.getByLabel("Strength: value").fill("19");
		await dialog.getByLabel("It needs attunement").check();
		await dialog.getByLabel("Charges", {exact: true}).fill("3");
		await dialog.getByRole("button", {name: "Add item"}).click();
		await expect(dialog).toHaveCount(0);
	};
	const strength = page.locator(".ability-card", {hasText: "Strength"});
	const weapon = name => page.locator(".actions-panel .action-cols__row", {hasText: name});
	const wear = async name => {
		await page.getByRole("tab", {name: "Inventory"}).click();
		const row = page.locator(".inv-table tbody tr", {hasText: name});
		await row.getByRole("button", {name: "Equipped"}).click();
		await expect(strength).toContainText("16");
		await row.getByRole("button", {name: "Attuned"}).click();
		await expect(strength).toContainText("19");
		await expect(row.getByRole("group", {name: `Charges of ${name}`}).locator(".pip")).toHaveCount(3);
		await row.getByRole("button", {name, exact: true}).click();
		await expect(page.getByRole("dialog")).toContainText("+1 to attack and damage · +1d6 fire damage · Strength at least 19 · 3 charges, back each day");
		await page.keyboard.press("Escape");
		await page.getByRole("tab", {name: "Main"}).click();
		// Strength 19 is +4, the proficiency is +2 and the weapon is +1.
		await expect(weapon(name).locator(".action-cols__hit")).toHaveText("+7");
		await expect(weapon(name).locator(".action-cols__damage")).toContainText("1d8+5");
		await weapon(name).getByRole("button", {name: `${name}: 1d6 fire`}).click();
		await expect(page.locator(".dice-panel .roll").first()).toContainText("1d6");
	};
	try {
		await page.getByRole("tab", {name: "Inventory"}).click();
		await page.getByRole("button", {name: "+ Own item"}).click();
		await fillRules("Emberfang");
		await wear("Emberfang");
		await saved();
		// The dialog has the rules again, and an empty one takes them away.
		await page.getByRole("tab", {name: "Inventory"}).click();
		await page.getByRole("button", {name: "Edit Emberfang"}).click();
		const edit = page.getByRole("dialog", {name: "Edit Emberfang"});
		await expect(edit.getByLabel("Extra damage 1: dice")).toHaveValue("1d6");
		await edit.getByRole("button", {name: "Remove Strength"}).click();
		await edit.getByRole("button", {name: "Done"}).click();
		await expect(strength).toContainText("16");
		await page.locator(".inv-table tbody tr", {hasText: "Emberfang"}).getByRole("button", {name: "Remove"}).click();
		await saved();

		// The DM: the same dialog in the treasury. The search also finds the magic form of a common item.
		await page.request.post("/api/parties/join", {headers, data: {partyId: party.id, characterId: id}});
		await page.goto(`/#/party/${party.id}/treasury`);
		const treasury = page.locator(".treasury");
		await treasury.getByRole("button", {name: "+ Own item"}).click();
		await fillRules("Frostfang");
		const row = treasury.locator("tr", {hasText: "Frostfang"});
		await row.getByRole("button", {name: "Frostfang", exact: true}).click();
		await expect(page.getByRole("dialog")).toContainText("+1d6 fire damage");
		await page.keyboard.press("Escape");
		await treasury.getByRole("textbox", {name: "Item", exact: true}).fill("longsword +1");
		await treasury.locator(".treasury__matches").getByRole("button", {name: "+1 Longsword", exact: true}).click();
		await treasury.getByRole("button", {name: "Add loot"}).click();
		const plus = treasury.locator("tr", {hasText: "+1 Longsword"});
		for (const item of [row, plus]) {
			await item.getByRole("button", {name: /^Claim/}).click();
			await expect(item).toHaveCount(0);
		}
		await page.goto(`/#/c/${id}/sheet`);
		await wear("Frostfang");
		await page.getByRole("tab", {name: "Inventory"}).click();
		await expect(page.locator(".inv-table tbody tr", {hasText: "+1 Longsword"})).toHaveCount(1);
	} finally {
		await page.request.delete(`/api/parties/${party.id}`, {headers});
	}
});

test("party treasury: the DM adds coins and loot, and a character claims them", async () => {
	await page.goto("/#/parties");
	await page.getByRole("link", {name: "Friday Group"}).click();
	const code = (await page.getByTestId("invite-code").textContent()).trim();
	await page.goto("/#/parties");
	await page.locator("summary", {hasText: "Join party"}).click();
	await page.fill("#pj-code", code);
	const serTest = await page.locator("#pj-char option", {hasText: "Ser Test"}).first().getAttribute("value");
	await page.selectOption("#pj-char", serTest);
	await page.locator("form", {has: page.locator("#pj-code")}).getByRole("button", {name: "Join party"}).click();
	// The party allows only the core books. The dialog names what it switches off.
	await expect(page.getByRole("dialog")).toContainText("(TST)"); // the subclass of the quick build is random
	await page.getByRole("button", {name: "Stay in the party"}).click();
	const treasury = page.locator(".treasury");
	await partyPage("Treasury").click();
	await expect(treasury).toBeVisible();
	const gold = treasury.locator("[data-testid='treasury-gp']");
	await expect(gold).toHaveText("0");
	await treasury.getByRole("group", {name: "Coins in the treasury and amounts to move"}).getByLabel("GP amount").fill("50");
	await treasury.getByRole("button", {name: "Add coins"}).click();
	await expect(gold).toHaveText("50");
	await treasury.getByRole("textbox", {name: "Item", exact: true}).fill("Silver chalice");
	await treasury.getByRole("button", {name: "Add loot"}).click();
	const row = treasury.locator("tr", {hasText: "Silver chalice"});
	await expect(row).toBeVisible();
	await treasury.getByRole("group", {name: "Coins in the treasury and amounts to move"}).getByLabel("GP amount").fill("20");
	await treasury.getByRole("button", {name: "Claim coins"}).click();
	await expect(gold).toHaveText("30");
	await row.getByRole("button", {name: "Claim", exact: true}).click();
	await expect(row).toHaveCount(0);
	await expect(treasury.locator(".treasury__line", {hasText: "took 1 x Silver chalice"})).toBeVisible();
	// A pack from the treasury comes as single items.
	await treasury.getByRole("textbox", {name: "Item", exact: true}).fill("Test Pack");
	await treasury.locator(".treasury__matches").getByRole("button", {name: "Test Pack", exact: true}).click();
	await treasury.getByRole("button", {name: "Add loot"}).click();
	const pack = treasury.locator("tr", {hasText: "Test Pack"});
	const unpacked = page.waitForResponse(r => r.request().method() === "PATCH" && r.url().includes("/api/characters/") && r.ok());
	await pack.getByRole("button", {name: "Claim", exact: true}).click();
	await unpacked;
	await expect(pack).toHaveCount(0);
	await expect(treasury.locator(".treasury__line", {hasText: "took 20 gp"})).toBeVisible();
	// The claim reached the character document.
	await page.goto("/#/");
	await page.locator(".card", {hasText: "Ser Test"}).click();
	await page.getByRole("tab", {name: "Inventory"}).click();
	await expect(page.locator("tr", {hasText: "Silver chalice"})).toBeVisible();
	await expect(page.locator("tr", {hasText: "Ten feet of string"})).toBeVisible();
	await expect(page.getByRole("button", {name: "Unpack Test Pack"})).toHaveCount(0);
	// A quick build may start with some gold: the 20 gp from the claim are on top of it.
	const gp = Number(await page.locator("label", {hasText: "GP"}).locator("input").inputValue());
	expect(gp).toBeGreaterThanOrEqual(20);
});

test("party page: one row for each character, and tabs that hold the group too on a phone", async () => {
	await heroJoins();
	await page.goto("/#/parties");
	// The list shows the pictures of the characters.
	await expect(page.locator(".card", {hasText: "Friday Group"}).locator(".party-faces canvas, .party-faces svg, .party-faces img")).toHaveCount(1);
	await page.getByRole("link", {name: "Friday Group"}).click();
	const row = page.getByRole("article", {name: "Ser Test"});
	await expect(row.getByTitle("Armor class")).toContainText(/AC\d+/);
	// Half filled fields keep their text while another page of the party is open. "Back" and an address lead to a page.
	const item = page.locator(".treasury").getByRole("textbox", {name: "Item", exact: true});
	await partyPage("Treasury").click();
	await expect(row).toHaveCount(0);
	await item.fill("Half a na");
	await partyPage("Notes").click();
	await expect(partyPage("Notes")).toHaveAttribute("aria-current", "page");
	await expect(page.locator(".app-nav").getByRole("link", {name: "Parties"})).toHaveClass("active");
	await expect(page.locator(".treasury")).toBeHidden();
	await page.goBack();
	await expect(item).toHaveValue("Half a na");
	await page.reload();
	await expect(item).toBeVisible();
	// Each page of the party has the same row of links.
	for (const name of ["Group", "Initiative", "Treasury", "Notes", "Prepare", "Settings"]) {
		await partyPage(name).click();
		await expect(page.locator(".party-nav a"), name).toHaveText(["Group", "Initiative", "Treasury", "Notes", "Prepare", "Settings"]);
	}
	// A phone shows every page of the party without scrolling.
	const size = page.viewportSize();
	for (const width of [320, 390]) {
		await page.setViewportSize({width, height: 800});
		await expect(page.locator(".party-nav a")).toHaveText(["Group", "Initiative", "Treasury", "Notes", "Prepare", "Settings"]);
		for (const link of await page.locator(".party-nav a").all()) {
			const {x, width: w} = await link.boundingBox();
			expect(x).toBeGreaterThanOrEqual(0);
			expect(x + w).toBeLessThanOrEqual(width);
		}
	}
	await page.setViewportSize(size);
	await partyPage("Group").click();
	await expect(row).toBeVisible();
	// The menu of a row asks before it removes the character. A new code asks too.
	await row.getByRole("button", {name: "More for Ser Test"}).click();
	await row.getByRole("button", {name: "Remove from party"}).click();
	await page.getByRole("dialog").getByRole("button", {name: "Cancel"}).click();
	await expect(row).toBeVisible();
	const code = page.getByTestId("invite-code");
	const old = await code.textContent();
	await page.getByRole("button", {name: "More", exact: true}).click();
	await page.getByRole("button", {name: "New invite code"}).click();
	await expect(code).toHaveText(old);
	await page.getByRole("dialog").getByRole("button", {name: "New invite code"}).click();
	await expect(code).not.toHaveText(old);
});

test("group signals: the DM calls for a rest and a new level, and the sheet changes only after a confirmation", async () => {
	await heroJoins();
	await page.goto("/#/parties");
	await page.getByRole("link", {name: "Friday Group"}).click();
	const partyUrl = page.url();
	const openSheet = async () => {
		await page.goto("/#/");
		await page.locator(".card", {hasText: "Ser Test"}).getByRole("button", {name: "Sheet"}).click();
	};
	const signal = page.getByTestId("party-signal");
	await page.getByRole("button", {name: "Tell the group"}).click();
	await page.getByRole("button", {name: "Long rest"}).click();
	await openSheet();
	await expect(signal).toContainText("Your DM calls for a long rest.");
	const hp = page.getByLabel("Current", {exact: true});
	const full = await hp.inputValue();
	await hp.fill("-3");
	await hp.press("Enter");
	await expect(hp).not.toHaveValue(full);
	await signal.getByRole("button", {name: "Open the rest"}).click();
	await page.getByRole("dialog").getByRole("button", {name: "Cancel"}).click();
	await expect(hp).not.toHaveValue(full);
	await signal.getByRole("button", {name: "Open the rest"}).click();
	await page.getByRole("dialog").getByRole("button", {name: "Take long rest"}).click();
	await expect(hp).toHaveValue(full);
	await expect(signal).toHaveCount(0);

	// An open sheet shows a new signal at once.
	const status = await page.evaluate(async id => (await fetch(`/api/parties/${id}/signal`, {method: "POST", headers: {"Content-Type": "application/json", "X-Requested-With": "ledger"}, body: JSON.stringify({kind: "level"})})).status, new URL(partyUrl).hash.split("/")[2]);
	expect(status).toBe(201);
	await expect(signal.getByRole("link", {name: "Level up"})).toBeVisible();
	await signal.getByRole("button", {name: "Dismiss"}).click();
	await page.waitForTimeout(800);
	await page.reload();
	await expect(page.locator(".sheet-name")).toHaveText("Ser Test");
	await expect(signal).toHaveCount(0);
});

test("levels: the DM opens a level, the button of the player lights up, and the plan goes into the character", async ({browser}) => {
	const call = (p, url, body, method = "POST") => p.evaluate(async ([u, b, m]) => (await fetch(u, {method: m, headers: {"Content-Type": "application/json", "X-Requested-With": "ledger"}, body: b && JSON.stringify(b)})).json(), [url, body, method]);
	const {party} = await call(page, "/api/parties", {name: "Climbers", ruleset: "2024"});
	const {tempPassword} = await call(page, "/api/admin/users", {username: "climber"});
	const context = await browser.newContext();
	const p = await context.newPage();
	await p.goto("/#/");
	await call(p, "/api/login", {username: "climber", password: tempPassword});
	await call(p, "/api/account/password", {current: tempPassword, next: "climber has a long passphrase"});
	const {character} = await call(p, "/api/characters", {data: {...newCharacter({ruleset: "2024", name: "Pia Test"}), species: {key: "forkling; ember legacy|tst"}, levels: [1, 2].map(() => ({class: "fighter|tst", hp: null}))}});
	await call(p, "/api/parties/join", {code: party.inviteCode, characterId: character.id});

	// The DM chooses milestones. The player cannot level up, but plan.
	await page.goto(`/#/party/${party.id}`);
	await page.getByRole("button", {name: "Levels", exact: true}).click();
	const dialog = page.getByRole("dialog", {name: "Levels of the party"});
	await dialog.getByRole("radio", {name: /By milestone/}).click();
	await expect(dialog.getByLabel("Highest open level: Pia Test")).toHaveValue("2");
	await p.goto(`/#/c/${character.id}/sheet`);
	await p.reload();
	const up = p.locator(".sheet-actions").getByRole("button", {name: "Level up"});
	await expect(up).not.toHaveClass(/btn-glow/);
	await up.click();
	await expect(p.getByTestId("level-locked")).toContainText("Your DM has not released level 3 yet.");
	await p.getByRole("link", {name: "Plan levels"}).click();
	await p.getByRole("button", {name: "Plan level 3"}).click();
	const subclass = p.locator(".choice", {hasText: "Subclass"}).getByRole("combobox");
	await subclass.selectOption({label: "Champion (TST)"});
	await p.getByRole("button", {name: "+ Level 4"}).click();
	await expect(p.getByRole("button", {name: /^Level 4/})).toHaveAttribute("aria-pressed", "true");
	await expect(subclass).toHaveCount(0);
	// The character itself did not change, and the DM does not see the plan.
	const stored = async (who = p) => (await call(who, `/api/characters/${character.id}`, undefined, "GET")).character.data;
	await expect.poll(async () => (await stored()).plan?.levels.length).toBe(4);
	expect((await stored()).levels).toHaveLength(2);
	expect((await stored(page)).plan).toBeUndefined();

	// The release arrives on the open sheet.
	await p.getByRole("link", {name: "Open character sheet"}).click();
	await expect(p.locator(".sheet-name")).toHaveText("Pia Test");
	await dialog.getByRole("button", {name: "Release the next level for all"}).click();
	await expect(up).toHaveClass(/btn-glow/);
	await up.click();
	await expect(p.getByTestId("plan-note").getByRole("checkbox")).toBeChecked();
	await p.getByRole("button", {name: "Level up", exact: true}).click();
	await expect(p.getByTestId("levelup-new").getByRole("combobox").first()).toHaveValue("fighter|tst|champion|tst");
	await p.getByRole("button", {name: "Done"}).click();
	await expect(p.locator(".sheet-head")).toContainText("Fighter 3 (Champion)");
	await expect(up).not.toHaveClass(/btn-glow/);

	// Experience points open the next level.
	await dialog.getByRole("radio", {name: /By experience points/}).click();
	await dialog.getByRole("spinbutton", {name: "XP", exact: true}).fill("1000");
	await dialog.getByRole("button", {name: "Give XP"}).click();
	await expect(p.getByTestId("xp-line")).toContainText("3,000");
	await expect(up).toHaveClass(/btn-glow/);
	await page.keyboard.press("Escape");
	await expect(page.getByRole("article", {name: "Pia Test"})).toContainText("New level open");

	// A typed number offers the damage types that the character resists.
	const hp = p.getByLabel("Current", {exact: true});
	const full = Number(await hp.inputValue());
	await expect(p.locator(".hp-hits")).toHaveCount(0);
	await hp.fill("9");
	await p.getByRole("button", {name: "Fire: −4"}).click();
	await expect(hp).toHaveValue(String(full - 4));
	await context.close();
});

test("loot drops and the shop: a player sees neither, and a dropped bag opens in the treasury", async ({browser}) => {
	await heroJoins();
	// A second account, for a player. The temporary password and the new one exist only in this test.
	await page.goto("/#/users");
	await page.getByPlaceholder("Username").fill("player-one");
	await page.getByRole("button", {name: "Add user"}).click();
	const temporary = await page.locator("tr", {hasText: "player-one"}).getByTestId("temp-password").locator("code").textContent();

	await page.goto("/#/parties");
	await page.getByRole("link", {name: "Friday Group"}).click();
	const code = (await page.getByTestId("invite-code").textContent()).trim();
	const partyId = new URL(page.url()).hash.split("/")[2];

	// The game master prepares a drop: coins, an item and a bag with an item in it.
	const loot = page.locator(".loot");
	const openTab = name => partyPage(name).click();
	await openTab("Prepare");
	await loot.getByLabel("Name of the new loot drop").fill("Goblin ambush");
	await loot.getByRole("button", {name: "New loot drop"}).click();
	const drop = loot.getByRole("region", {name: "Goblin ambush"});
	const dropGold = drop.getByRole("group", {name: "Coins of this loot drop"}).getByLabel("GP amount");
	await dropGold.pressSequentially("25");
	await dropGold.press("ControlOrMeta+a");
	await dropGold.pressSequentially("25");
	await dropGold.press("Enter");
	await expect(drop.getByRole("button", {name: "Drop the coins"})).toBeEnabled();
	await expect(dropGold).toHaveValue("25");
	const entryForm = drop.getByRole("form", {name: "New entry for Goblin ambush"});
	await entryForm.getByRole("textbox", {name: "Item", exact: true}).fill("Ruby");
	await entryForm.getByLabel("Quantity", {exact: true}).fill("2");
	await entryForm.getByRole("button", {name: "Add item"}).click();
	await expect(drop.locator("tr", {hasText: "Ruby"})).toBeVisible();
	await entryForm.getByRole("textbox", {name: "Item", exact: true}).fill("Pouch");
	await entryForm.getByRole("button", {name: "Add as bag"}).click();
	const bagForm = drop.getByRole("form", {name: "New item in the bag Pouch"});
	await bagForm.getByRole("textbox", {name: "Item", exact: true}).fill("Silver key");
	await bagForm.getByRole("button", {name: "Put into the bag"}).click();
	await expect(drop.getByRole("button", {name: "Close Pouch"})).toContainText("1 inside");

	// The player joins with an own character.
	const other = await browser.newContext();
	const player = await other.newPage();
	player.on("pageerror", e => {
		throw e;
	});
	await player.goto("/");
	await player.fill("#u", "player-one");
	await player.fill("#p", temporary);
	await player.getByRole("button", {name: "Sign in"}).click();
	await player.fill("#cur", temporary);
	await player.fill("#new", "a player password for the test");
	await player.getByRole("button", {name: "Save"}).click();
	await player.getByRole("button", {name: "New character"}).click();
	await player.locator("button.method", {hasText: "Quick build"}).click();
	await player.selectOption("select[aria-label='Class']", {label: "Fighter (TST)"});
	await player.selectOption("select[aria-label='Species']", {label: "Testling (TST)"});
	await player.selectOption("select[aria-label='Background']", {label: "Sentinel (TST)"});
	await player.fill("#nc-name", "Pim Player");
	await player.getByRole("button", {name: "Create", exact: true}).click();
	await expect(player.locator(".sheet-name")).toHaveText("Pim Player");
	const charId = new URL(player.url()).hash.split("/")[2];

	// No shop for the player, on the sheet and in the builder.
	await player.getByRole("tab", {name: "Inventory"}).click();
	await expect(player.getByTestId("money-panel")).toBeVisible();
	await expect(player.getByRole("button", {name: "Open the shop"})).toHaveCount(0);
	await player.goto(`/#/c/${charId}/build/equipment`);
	await expect(player.locator(".steps a.active")).toContainText("Equipment");
	await expect(player.getByRole("button", {name: "Open the shop"})).toHaveCount(0);

	await player.goto("/#/parties");
	await player.fill("#pj-code", code);
	await player.selectOption("#pj-char", charId);
	await player.locator("form", {has: player.locator("#pj-code")}).getByRole("button", {name: "Join party"}).click();
	await player.getByRole("button", {name: "Stay in the party"}).click();
	const theirs = player.locator(".treasury");
	await expect(player.locator(".party-nav")).toBeVisible();
	const theirParty = player.url();
	await expect(partyPage("Prepare", player)).toHaveCount(0);
	await partyPage("Treasury", player).click();
	await expect(theirs).toBeVisible();

	// Initiative: the player types the total from the table, and the game master sees it at once.
	const fight = `/${new URL(theirParty).hash}/initiative`;
	const masterContext = await browser.newContext({storageState: await page.context().storageState()});
	const master = await masterContext.newPage();
	await master.goto(fight);
	await master.getByRole("button", {name: /Add the party/}).click();
	await player.goto(fight);
	await expect(player.getByText("Before the fight")).toBeVisible();
	await player.getByLabel(/Your total from the table/).fill("18");
	await player.getByRole("button", {name: "Send", exact: true}).click();
	await expect(player.locator(".init-row", {hasText: "Pim Player"}).locator(".init-row__number")).toHaveText("18");
	await expect(master.getByLabel("Initiative: Pim Player")).toHaveValue("18");
	await master.getByRole("button", {name: "Start the fight"}).click();
	// The other characters have no value yet.
	await master.getByRole("dialog").getByRole("button", {name: "Start without them"}).click();
	await expect(player.locator(".init-row.current")).toContainText("Pim Player");
	// In the fight, the form of a player with a value is folded.
	await expect(player.getByRole("button", {name: /Roll in the app/})).toBeHidden();
	await player.getByText("Pim Player: initiative 18. Change it").click();
	await player.getByRole("button", {name: /Roll in the app/}).click();
	await expect(player.locator(".init-mine")).toContainText(/Sent: -?\d+/);
	// Only the DM has the stat block of a monster. The player sees the name as text.
	await master.getByPlaceholder("Search monsters...").fill("test gob");
	await master.locator("li", {hasText: "Test Goblin"}).getByRole("button", {name: "Add"}).click();
	await expect(master.locator(".init-row__who").getByRole("button", {name: "Test Goblin", exact: true})).toBeVisible();
	await expect(player.locator(".init-row", {hasText: "Test Goblin"})).toBeVisible();
	await expect(player.locator(".init-row").getByRole("button")).toHaveCount(0);
	expect(await (await player.request.get(`/api/parties/${partyId}/initiative`)).text()).not.toContain("monsterKey");
	// A roll from the stat block is secret. The player sees it when the DM shows it, and has no switch for own rolls.
	await player.goto(`${theirParty}`);
	const playerLog = player.locator(".roll-log");
	await expect(playerLog).toBeVisible();
	await master.locator(".init-row__who").getByRole("button", {name: "Test Goblin", exact: true}).click();
	await master.getByRole("dialog").getByRole("button", {name: "+4"}).click();
	await expect(master.locator(".toast")).toContainText(/Test Blade: \d+ \(secret\)/);
	await master.keyboard.press("Escape");
	await player.getByRole("button", {name: /^Dice/}).first().click();
	await player.locator(".dice-panel").getByPlaceholder("e.g. 2d6+3").fill("1d4");
	await player.locator(".dice-panel").getByRole("button", {name: "Roll", exact: true}).click();
	await expect(playerLog.locator(".roll-log__row").first()).toContainText("1d4");
	await expect(player.locator("body")).not.toContainText("Test Blade");
	await expect(player.getByLabel("Secret")).toHaveCount(0);
	await master.locator(".dice-panel").getByRole("button", {name: "Show all"}).click();
	await master.locator(".dice-panel").getByRole("button", {name: "Show to the players: Test Blade"}).click();
	await expect(playerLog.locator(".roll-log__row").nth(1)).toContainText("Test Blade");
	await expect(player.getByRole("button", {name: /Show to the players/})).toHaveCount(0);
	await masterContext.close();
	await player.goto(`${theirParty}/treasury`);
	await expect(theirs).toBeVisible();

	// Nothing of the prepared drop reaches the player: not on the page, and not from the server.
	await expect(player.locator(".loot")).toHaveCount(0);
	await expect(player.locator("body")).not.toContainText("Silver key");
	const answers = await player.evaluate(async id => {
		const call = async (path, options) => {
			const res = await fetch(path, options);
			return {status: res.status, text: await res.text()};
		};
		const post = {method: "POST", headers: {"Content-Type": "application/json", "X-Requested-With": "ledger"}, body: "{\"name\":\"mine\"}"};
		return {
			list: await call(`/api/parties/${id}/loot`),
			create: await call(`/api/parties/${id}/loot`, post),
			party: await call(`/api/parties/${id}`),
			treasury: await call(`/api/parties/${id}/treasury`),
		};
	}, partyId);
	expect(answers.list.status).toBe(403);
	expect(answers.create.status).toBe(403);
	for (const {text} of Object.values(answers)) {
		for (const secret of ["Goblin ambush", "Ruby", "Pouch", "Silver key"]) expect(text).not.toContain(secret);
	}

	// "Drop all": the loot appears at the player without a reload.
	const mine = page.locator(".treasury");
	// The columns for the quantity and the buttons are as wide in the treasury as in the drop. An empty treasury
	// has no table, so it gets an item first.
	const edges = table => table.locator("thead th").evaluateAll(cells => cells.map(c => Math.round(c.getBoundingClientRect().width)));
	const dropEdges = await edges(drop.locator("table").first());
	await openTab("Treasury");
	await mine.getByRole("textbox", {name: "Item", exact: true}).fill("Lantern");
	await mine.getByRole("button", {name: "Add loot"}).click();
	await expect(mine.locator("tr", {hasText: "Lantern"})).toBeVisible();
	expect((await edges(mine.locator("table").first())).slice(1)).toEqual(dropEdges.slice(1));
	const gold = mine.locator("[data-testid='treasury-gp']");
	const before = Number(await gold.textContent());
	await openTab("Prepare");
	await drop.getByRole("button", {name: "Drop all"}).click();
	await expect(drop).toHaveCount(0);
	await openTab("Treasury");
	await expect(gold).toHaveText(String(before + 25));
	await expect(mine.locator(".treasury__line", {hasText: "dropped loot: 2 x Ruby, Pouch (1 inside), 25 gp"})).toBeVisible();
	await expect(theirs.locator("tr", {hasText: "Pouch"})).toBeVisible();
	await expect(theirs).not.toContainText("Silver key");

	// A typed quantity with two digits arrives as typed.
	const quantity = mine.getByLabel("Quantity of Ruby", {exact: true});
	await quantity.press("ControlOrMeta+a");
	const stored = page.waitForResponse(r => r.request().method() === "PATCH" && r.ok());
	await quantity.pressSequentially("25");
	await quantity.press("Enter");
	await stored;
	await expect(quantity).toHaveValue("25");
	await expect(theirs.locator("tr", {hasText: "Ruby"})).toContainText("25");

	// The player opens the bag, takes the key out, and then takes the bag itself.
	await theirs.getByRole("button", {name: "Open Pouch"}).click();
	const key = theirs.locator("tr", {hasText: "Silver key"});
	await key.getByRole("button", {name: "Claim", exact: true}).click();
	await expect(key).toHaveCount(0);
	await expect(theirs.getByText("The bag is empty.")).toBeVisible();
	await theirs.getByRole("button", {name: "Take Pouch with everything in it"}).click();
	await expect(theirs.locator("tr", {hasText: "Pouch"})).toHaveCount(0);
	await player.goto(`/#/c/${charId}/sheet`);
	await player.getByRole("tab", {name: "Inventory"}).click();
	// The bag lists in other rows have the bag name too, so a row is found by the button with its name.
	const sheetRow = name => player.locator("tr", {has: player.getByRole("button", {name, exact: true})});
	await expect(sheetRow("Silver key")).toBeVisible();
	await expect(sheetRow("Pouch")).toBeVisible();
	// The pouch arrived as a bag. The key left it before, so it is loose and the bag is empty.
	await expect(sheetRow("Pouch")).toContainText("0 inside");
	await expect(sheetRow("Silver key")).not.toHaveClass("inv-row--inside");
	// The owner can drag the key. The game master only reads this sheet: no handle and no bag list.
	await expect(sheetRow("Silver key").locator(".inv-drag")).toHaveCount(1);
	const partyAddress = page.url();
	await page.goto(`/#/c/${charId}/sheet`);
	await page.getByRole("tab", {name: "Inventory"}).click();
	await expect(page.getByText("Read-only view")).toBeVisible();
	await expect(page.locator(".inventory").getByRole("button", {name: "Silver key", exact: true})).toBeVisible();
	await expect(page.locator(".inventory").locator(".inv-drag, select")).toHaveCount(0);
	await page.goto(partyAddress);

	// The player puts the key back for the others: it leaves the sheet and shows in the treasury.
	await player.goto(`${theirParty}/treasury`);
	await theirs.getByRole("button", {name: "Put an item in"}).click();
	const giveDialog = player.getByRole("dialog", {name: "Put an item into the treasury"});
	const putKey = giveDialog.getByRole("button", {name: "Put Silver key into the treasury"});
	await putKey.click();
	await expect(giveDialog.getByRole("button", {name: "Put Pouch into the treasury"})).toBeEnabled();
	await expect(putKey).toHaveCount(0);
	await giveDialog.getByRole("button", {name: "Close"}).last().click();
	await expect(theirs.locator("tr", {hasText: "Silver key"})).toBeVisible();
	await expect(mine.locator(".treasury__line", {hasText: "put 1 x Silver key of Pim Player in"})).toBeVisible();

	// The game master keeps players from adding items on their sheet. The switch is on by default.
	const addSwitch = page.getByLabel("Players may add items to their characters themselves");
	const setSwitch = async on => {
		await page.goto(`/#/party/${partyId}/settings`);
		await expect(addSwitch).toBeChecked({checked: !on});
		const saved = page.waitForResponse(r => r.request().method() === "PUT" && r.ok());
		await addSwitch.setChecked(on);
		await saved;
	};
	await setSwitch(false);
	await player.goto(`/#/c/${charId}/sheet`);
	await player.reload();
	await player.getByRole("tab", {name: "Inventory"}).click();
	await expect(player.getByTestId("add-item-off")).toBeVisible();
	await expect(player.getByRole("button", {name: "+ Add item"})).toHaveCount(0);
	// A quantity goes down, and back up to what it was, but no higher.
	const pouches = sheetRow("Pouch").getByLabel("Quantity of Pouch");
	await expect(pouches).toHaveAttribute("max", "1");
	await pouches.fill("5");
	await expect(pouches).toHaveAttribute("aria-invalid", "true");
	await pouches.blur();
	await expect(pouches).toHaveValue("1");
	await setSwitch(true);
	await player.reload();
	await player.getByRole("tab", {name: "Inventory"}).click();
	await expect(player.getByRole("button", {name: "+ Add item"})).toBeVisible();
	await page.goto(partyAddress);
	await other.close();
});

test("dice on the page of a party: after a character leaves, the rolls are from the other one of the player", async ({browser}) => {
	const {party} = await send("post", "/api/parties", {name: "Two heroes", ruleset: "2024"});
	const {tempPassword} = await send("post", "/api/admin/users", {username: "swapper"});
	const context = await browser.newContext();
	const player = await context.newPage();
	const call = async (url, data) => (await player.request.post(url, {headers: HEADERS, data})).json();
	await call("/api/login", {username: "swapper", password: tempPassword});
	await call("/api/account/password", {current: tempPassword, next: "swapper has a long passphrase"});
	const ids = [];
	for (const name of ["First Hero", "Second Hero"]) {
		const {character} = await call("/api/characters", {data: newCharacter({ruleset: "2024", name})});
		await call("/api/parties/join", {code: party.inviteCode, characterId: character.id});
		ids.push(character.id);
	}
	await player.goto(`/#/party/${party.id}`);
	await expect(player.locator(".crew-row")).toHaveCount(2);
	await send("post", `/api/parties/${party.id}/leave`, {characterId: ids[0]});
	await expect(player.locator(".crew-row")).toHaveCount(1);
	await player.getByRole("button", {name: "Dice log"}).click();
	const panel = player.locator(".dice-panel");
	const field = panel.getByRole("textbox", {name: "e.g. 2d6+3"});
	await field.fill("1d20");
	await field.press("Enter");
	await expect(panel.locator(".roll").first()).toContainText("Second Hero");
	await context.close();
});

test("two windows: each field keeps its newest value, and the player reads which value got lost", async ({browser}) => {
	await heroJoins();
	const second = await browser.newContext({storageState: await page.context().storageState()});
	const other = await second.newPage();
	const open = async p => {
		await p.goto("/#/");
		await p.locator(".card", {hasText: "Ser Test"}).getByRole("button", {name: "Sheet"}).click();
		await expect(p.locator(".sheet-name")).toHaveText("Ser Test");
	};
	const hp = p => p.getByLabel("Current", {exact: true});
	const temp = p => p.getByLabel("Temp", {exact: true});
	const type = async (field, text) => {
		await field.fill(text);
		await field.press("Enter");
	};
	try {
		await open(page);
		await open(other);
		await type(hp(page), "=8");
		await expect(hp(other)).toHaveValue("8");

		// The first window has no connection. Both windows change the hit points, and each changes one more field.
		await page.route(/\/api\/characters\/[^/]+$/, route => (route.request().method() === "PATCH" ? route.abort() : route.continue()));
		await type(hp(page), "=5");
		await type(temp(page), "4");
		await expect(page.getByText("Not saved yet")).toBeVisible();
		await type(hp(other), "=7");
		await other.getByRole("button", {name: "Heroic Inspiration"}).click();
		await expect(other.getByRole("button", {name: "Heroic Inspiration"})).toHaveAttribute("aria-pressed", "true");
		await other.waitForTimeout(600);
		await page.unroute(/\/api\/characters\/[^/]+$/);

		const conflicts = page.getByTestId("save-conflicts");
		await expect(conflicts).toContainText("Hit points: 7 is newer than your value 5, so 7 stays.", {timeout: 15000});
		await expect(hp(page)).toHaveValue("7");
		await expect(temp(page)).toHaveValue("4");
		await expect(page.getByText("Not saved yet")).toHaveCount(0);
		await expect(page.getByRole("button", {name: "Heroic Inspiration"})).toHaveAttribute("aria-pressed", "true");
		await expect(temp(other)).toHaveValue("4");
		await expect(other.getByTestId("save-conflicts")).toHaveCount(0);
		await page.screenshot({path: "test-results/save-conflicts.png"});
		await conflicts.getByRole("button", {name: "Dismiss"}).click();
		await expect(conflicts).toHaveCount(0);
		await page.reload();
		await expect(hp(page)).toHaveValue("7");
		await expect(temp(page)).toHaveValue("4");
	} finally {
		await second.close();
	}
});

test("a sheet shows a change of another window that comes while the sheet opens", async ({browser}) => {
	await heroJoins();
	const second = await browser.newContext({storageState: await page.context().storageState()});
	const other = await second.newPage();
	const hp = p => p.getByLabel("Current", {exact: true});
	const change = async value => {
		const answer = other.waitForResponse(r => r.request().method() === "PATCH" && /\/api\/characters\/[^/]+$/.test(r.url()));
		await hp(other).fill(`=${value}`);
		await hp(other).press("Enter");
		expect((await answer).ok()).toBe(true);
	};
	try {
		await other.goto("/#/");
		await other.locator(".card", {hasText: "Ser Test"}).getByRole("button", {name: "Sheet"}).click();
		await expect(other.locator(".sheet-name")).toHaveText("Ser Test");
		await change(9);

		// The first answer has the hit points from before the change, and no live event runs yet.
		let first = true;
		await page.goto("/#/");
		await page.route(/\/api\/characters\/[^/?]+$/, async route => {
			if (!first || route.request().method() !== "GET") return route.continue();
			first = false;
			const response = await route.fetch();
			await change(6);
			return route.fulfill({response});
		});
		await page.locator(".card", {hasText: "Ser Test"}).getByRole("button", {name: "Sheet"}).click();
		await expect(hp(page)).toHaveValue("6");
		expect(first).toBe(false);
	} finally {
		await page.unrouteAll({behavior: "wait"});
		await second.close();
	}
});

test("join a party: the form names the party and offers only the characters of its rules version", async () => {
	const headers = {"X-Requested-With": "ledger"};
	for (const [ruleset, other] of [["2014", "2024"], ["2024", "2014"]]) {
		const {party} = await (await page.request.post("/api/parties", {headers, data: {name: `Rules ${ruleset}`, ruleset}})).json();
		const ids = [];
		for (const version of [ruleset, other]) {
			const data = {name: `Joiner ${version}`, ruleset: version, levels: []};
			ids.push((await (await page.request.post("/api/characters", {headers, data: {data, summary: {}}})).json()).character.id);
		}
		try {
			await page.goto("/#/");
			await page.goto("/#/parties");
			const form = page.locator("details", {has: page.locator("#pj-code")});
			if (await form.getAttribute("open") === null) await form.locator("summary").click();
			await page.fill("#pj-code", party.inviteCode);
			await expect(form.getByTestId("invite-line")).toHaveText(new RegExp(`^\\S+ invites you to the party Rules ${ruleset}\\. ${ruleset} rules, all sources\\.$`));
			await expect(form.locator(`#pj-char option[value="${ids[0]}"]`)).toHaveCount(1);
			await expect(form.locator(`#pj-char option[value="${ids[1]}"]`)).toHaveCount(0);
			await expect(form).toContainText(`The party plays by the ${ruleset} rules.`);
		} finally {
			await page.request.delete(`/api/parties/${party.id}`, {headers});
			for (const id of ids) await page.request.delete(`/api/characters/${id}`, {headers});
		}
	}
});

// test/monkey found this: the question waited in the document and came again.
test("new character for a party: no pick gets lost while the rules of the party are on their way", async () => {
	for (const ruleset of ["2024", "2014"]) {
		const {party} = await send("post", "/api/parties", {name: `Slow table ${ruleset}`, ruleset});
		let answer;
		const asked = new Promise(resolve => {
			answer = resolve;
		});
		await page.route(`**/api/parties/${party.id}`, async route => {
			await asked;
			await route.continue();
		});
		await page.goto("/#/");
		await page.goto("/#/new");
		await page.locator("button.method", {hasText: "Quick build"}).click();
		await page.locator("#nc-party").selectOption(party.id);
		for (const id of ["#nc-cls", "#nc-species", "#nc-bg"]) await expect(page.locator(id)).toBeDisabled();
		answer();
		for (const id of ["#nc-cls", "#nc-species", "#nc-bg"]) await page.locator(id).selectOption({index: 1});
		await expect(page.getByRole("button", {name: "Create", exact: true})).toBeEnabled();
		// Another party can have other options, so the picks go at once.
		await page.locator("#nc-party").selectOption({label: "Friday Group (2024)"});
		await expect(page.locator("#nc-cls")).toHaveValue("");
		await page.unroute(`**/api/parties/${party.id}`);
	}
});

test("after \"Back\" from the question about deleting the party, it does not come again", async () => {
	const {party} = await send("post", "/api/parties", {name: "Way back", ruleset: "2024"});
	await page.goto(`/#/party/${party.id}/notes`);
	await partyPage("Settings").click();
	await page.getByRole("button", {name: "Delete party"}).click();
	await expect(page.getByRole("dialog")).toBeVisible();
	await page.goBack();
	await expect(page.getByText("No notes yet.")).toBeVisible();
	await partyPage("Settings").click();
	await expect(page.getByRole("button", {name: "Delete party"})).toBeVisible();
	await expect(page.getByRole("dialog")).toHaveCount(0);
	await send("delete", `/api/parties/${party.id}`);
});
