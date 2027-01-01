// What changes a character in the game: rests, effects, conditions, companions and Wild Shape.
import {newCharacter, newState} from "../../shared/character.js";
import {modeCharacter, modeData} from "../fixtures/mode-fixtures.mjs";
import {play2014} from "../helpers/rules-2014.mjs";
import {expect, test} from "@playwright/test";
import {doneButton, fixDice, flow, importCharacter, noSideScrollNow, page, priestCharacter, saved} from "../helpers/flows.mjs";
import {allRules} from "../helpers/rules-chip.mjs";

flow({hero: true});

test("a character of the 2014 rules: build, level up, exhaustion and rests", async () => {
	await page.goto("/#/");
	await play2014(page);
});

test("Wild Shape: limits from the class table, a separate hit point pool, carry-over and Revert", async () => {
	await page.goto("/#/");
	await page.getByRole("button", {name: "New character"}).click();
	await page.locator("button.method", {hasText: "Quick build"}).click();
	await page.selectOption("#nc-rules", "2014");
	await page.selectOption("select[aria-label='Class']", {label: "Druid (TS1)"});
	await page.selectOption("select[aria-label='Race']", {label: "Oldling (TS1)"});
	await page.selectOption("select[aria-label='Background']", {label: "Clerk (TS1)"});
	await page.fill("#nc-name", "Dru Test");
	await page.fill("#nc-level", "5");
	await page.getByRole("button", {name: "Create", exact: true}).click();
	await expect(page.locator(".sheet-name")).toHaveText("Dru Test");
	const panel = page.getByTestId("wild-shape");
	await expect(panel).toContainText("maximum CR 1/2");
	await expect(panel).toContainText("no flying speed");
	const ownMax = Number((await page.locator(".hp-box .hp-max").textContent()).replace("/", "").trim());

	await panel.getByRole("button", {name: "Assume a form..."}).click();
	const dialog = page.locator(".modal");
	// A druid of the 2014 rules does not see the beasts of a book of the 2024 rules, until the filter is off.
	await expect(dialog.getByTestId("rules-hint")).toContainText("Only in the 2024 rules");
	await allRules(dialog);
	await expect(dialog.getByRole("row", {name: /Mock Wolf/})).toBeVisible();
	await expect(dialog.getByRole("row", {name: /Mock Crocodile/})).toBeVisible();
	await expect(dialog.getByRole("row", {name: /Mock Eagle/})).toHaveCount(0);
	await expect(dialog.getByRole("row", {name: /Mock Bear/})).toHaveCount(0);
	await expect(dialog.getByRole("row", {name: /Mock Imp/})).toHaveCount(0);
	// The limits of the level are filters that the player sees, and one button brings them back.
	const pills = dialog.getByRole("group", {name: "Active filters"});
	await expect(pills).toContainText("Type: Beast");
	await expect(pills).toContainText("CR: ≤ 1/2");
	await expect(pills).toContainText("− Movement: Fly");
	const mine = dialog.getByRole("button", {name: "My limits"});
	await expect(mine).toHaveAttribute("aria-pressed", "true");
	await dialog.getByRole("button", {name: "Show all monsters"}).click();
	await expect(mine).toHaveAttribute("aria-pressed", "false");
	await expect(dialog.getByRole("row", {name: /Mock Imp/})).toContainText("not a beast");
	await dialog.getByRole("searchbox").fill("eagle");
	await expect(dialog.getByRole("row", {name: /Mock Eagle/})).toContainText("flying speed");
	await mine.click();
	await expect(mine).toHaveAttribute("aria-pressed", "true");
	await allRules(dialog);
	await expect(dialog.getByRole("row", {name: /Mock Eagle/})).toHaveCount(0);
	// One limit off by hand: the flyer shows again, still marked.
	await pills.getByRole("button", {name: /Movement: Fly/}).click();
	await expect(dialog.getByRole("row", {name: /Mock Eagle/})).toContainText("flying speed");
	await expect(mine).toHaveAttribute("aria-pressed", "false");
	await mine.click();
	await allRules(dialog);
	await dialog.getByRole("searchbox").fill("wolf");
	// In a low window the button stays in sight, before and after a form is selected.
	const size = page.viewportSize();
	await page.setViewportSize({width: 1000, height: 380});
	const assume = dialog.getByRole("button", {name: "Assume form"});
	await expect(assume).toBeInViewport();
	await expect(assume).toBeDisabled();
	await dialog.getByRole("row", {name: /Mock Wolf/}).getByRole("button", {name: "Select"}).click();
	await expect(assume).toBeEnabled();
	await expect(assume).toBeInViewport();
	await expect(dialog.getByRole("searchbox")).toBeInViewport();
	await expect(dialog.getByLabel("Form HP")).toBeInViewport();
	await expect(dialog.getByRole("row", {name: /Mock Wolf/})).toBeInViewport();
	// Only the list scrolls: the body of the dialog has no second scroll bar around it.
	expect(await dialog.locator(".modal__body").evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
	await page.setViewportSize(size);
	// A click anywhere in a row selects the form and shows its stat block.
	await dialog.getByRole("searchbox").fill("");
	await dialog.getByRole("row", {name: /Mock Crocodile/}).locator("td.col-cr").click();
	await expect(dialog.locator(".picker__name")).toContainText("Mock Crocodile");
	await expect(dialog.getByLabel("Form HP")).toHaveValue("19");
	await expect(dialog.locator(".flist__detail")).toContainText("Sharp Nose");
	await dialog.getByRole("row", {name: /Mock Wolf/}).locator("td.col-cr").click();
	await expect(dialog.locator(".picker__name")).toContainText("Mock Wolf");
	await assume.click();

	// The form has its own typed field, as the own hit points: "-4" is damage.
	const formBox = page.getByTestId("form-hp-box");
	const formField = formBox.getByLabel("Current", {exact: true});
	await expect(formField).toHaveValue("11");
	await expect(formBox).toContainText("/ 11");
	await expect(page.locator(".stat", {hasText: "Armor Class"}).locator(".value")).toHaveText("13");
	// The attacks of the form stay in the Wild Shape box, in columns, and the own attacks stay in the box "Actions".
	const actions = panel.locator("table.mon-actions");
	await expect(actions.locator("thead")).toContainText("To hit");
	await expect(actions.locator("thead")).toContainText("Range");
	const bite = actions.locator("tbody tr", {hasText: "Bite"});
	await expect(bite.locator("button.rollable").first()).toBeVisible();
	await expect(bite.locator("td").nth(3)).toContainText("ft.");
	// An effect of the character counts in the form too.
	const effects = page.getByTestId("on-you");
	await effects.getByRole("button", {name: "+ Effect"}).click();
	await page.getByRole("dialog", {name: "Add an effect"}).getByRole("button", {name: "New effect"}).click();
	const effect = page.getByRole("dialog", {name: "New effect"});
	await effect.getByLabel("Name").fill("Warded");
	await effect.getByLabel("Change 1: bonus").fill("+1d4");
	for (const [i, target, value] of [[2, "ac", "2"], [3, "speed", "10"]]) {
		await effect.getByRole("button", {name: "+ Add a change"}).click();
		await effect.getByLabel(`Change ${i}: what`).selectOption(target);
		await effect.getByLabel(`Change ${i}: bonus`).fill(value);
	}
	const speed = page.locator(".stat-strip .stat", {hasText: "Speed"}).locator(".value");
	const slow = Number(await speed.textContent());
	await effect.getByRole("button", {name: "Save"}).click();
	await expect(page.locator(".stat", {hasText: "Armor Class"}).locator(".value")).toHaveText("15");
	await expect(speed).toHaveText(String(slow + 10));
	await expect(bite.locator("button.rollable").first()).toContainText("+1d4");
	await bite.locator("button.rollable").first().click();
	await expect(page.locator(".dice-panel .roll").first()).toContainText("(Warded)");
	await effects.getByRole("button", {name: "End Warded"}).click();
	await expect(bite.locator("button.rollable").first()).not.toContainText("1d4");
	const ownAttacks = page.locator(".actions-panel");
	await expect(ownAttacks.locator(".action-cols__row", {hasText: "Unarmed Strike"})).toBeVisible();
	await expect(ownAttacks).not.toContainText("Bite");
	// The boxes stand below each other, so the name, the to-hit value and the damage start at the same place.
	const edges = cells => cells.evaluateAll(all => all.slice(0, 3).map(c => Math.round(c.getBoundingClientRect().x)));
	expect(await edges(ownAttacks.locator(".action-cols__row").first().locator("td"))).toEqual(await edges(actions.locator("thead th")));
	await formField.fill("-4");
	await formField.press("Enter");
	await expect(formField).toHaveValue("7");
	// 10 damage: 7 end the form, 3 carry over to the own hit points.
	await formField.fill("-10");
	await formField.press("Enter");
	await expect(formBox).toHaveCount(0);
	const own = page.getByLabel("Current", {exact: true});
	await expect(own).toHaveValue(`${ownMax - 3}`);
	await expect(panel.getByRole("button", {name: "Assume a form..."})).toBeVisible();

	await panel.getByRole("button", {name: "Assume a form..."}).click();
	// The dialog opens with the limits again.
	await expect(page.locator(".modal").getByRole("button", {name: "My limits"})).toHaveAttribute("aria-pressed", "true");
	await allRules(page.locator(".modal"));
	await page.locator(".modal").getByRole("searchbox").fill("rat");
	// The star does not select the row. It makes the form a favorite for later.
	await page.locator(".modal").getByRole("button", {name: "Add Mock Rat to the favorites"}).click();
	await expect(page.locator(".modal").getByRole("button", {name: "Assume form"})).toBeDisabled();
	await page.locator(".modal").getByRole("row", {name: /Mock Rat/}).getByRole("button", {name: "Select"}).click();
	await page.locator(".modal").getByRole("button", {name: "Assume form"}).click();
	await expect(formField).toHaveValue("2");
	await expect(formBox).toContainText("/ 2");
	await page.getByTestId("ws-revert").click();
	await expect(page.getByTestId("form-hp-box")).toHaveCount(0);
	await expect(own).toHaveValue(`${ownMax - 3}`);

	// One click assumes a favorite form. The star at the button removes it.
	const favorite = panel.getByRole("button", {name: "Assume the form Mock Rat"});
	// Both uses are gone, and the box says so. A rest gives them back.
	await expect(favorite).toBeDisabled();
	await expect(panel).toContainText("No use of Wild Shape is left.");
	await page.getByRole("button", {name: "Long rest"}).click();
	await page.getByRole("dialog").getByRole("button", {name: "Long rest"}).click();
	await favorite.click();
	await expect(formField).toHaveValue("2");
	await page.getByTestId("ws-revert").click();
	await panel.getByRole("button", {name: "Remove Mock Rat from the favorites"}).click();
	await expect(favorite).toHaveCount(0);
	await expect(panel).toContainText("Tip: mark a form with the star");
});

test("companions: the stat block takes the armor class and the hit points from the character", async () => {
	await page.getByRole("tab", {name: "Companions"}).click();
	const browser = page.getByTestId("add-companion");
	await browser.getByRole("combobox", {name: "Kind of companion"}).selectOption("Summoned creature");
	const search = browser.getByRole("searchbox", {name: "Search monsters..."});
	await allRules(browser);
	await search.fill("ink spirit");
	const spirit = browser.getByRole("row", {name: /Mock Ink Spirit/});
	await spirit.locator("td.col-cr").click();
	await expect(browser.locator(".flist__detail")).toContainText("13 (10 + the spell's level + 1 (Blue only))");
	await spirit.getByRole("button", {name: "+ Add"}).click();
	const card = page.getByTestId("companion-card").filter({hasText: "Mock Ink Spirit"});
	await expect(card).toContainText("Choose a variant.");
	await card.getByLabel("Variant").selectOption("blue");
	await expect(card.getByLabel("Max HP")).toHaveValue("25");
	await card.getByLabel("Spell level").selectOption("5");
	await expect(card.getByLabel("Max HP")).toHaveValue("45");
	await expect(card.getByLabel("Current: Mock Ink Spirit")).toHaveValue("45");
	await expect(card.locator(".mon-mini__row")).toContainText("AC 16");
	const attack = card.getByRole("row", {name: /Ink Splash/});
	await expect(attack).toContainText("1d8+7");
	await expect(attack.locator(".mon-actions__or")).toContainText("+ 1d6 cold");
	await expect(attack.locator(".mon-actions__or")).toContainText("If the target is wet");
	// An own number stays until the player takes the calculated one again.
	await card.getByLabel("Max HP").fill("50");
	await card.getByRole("button", {name: "Use 45 from the stat block"}).click();
	await expect(card.getByLabel("Max HP")).toHaveValue("45");
	await card.getByRole("button", {name: "Full entry"}).click();
	await expect(page.locator(".modal")).toContainText("16 (10 + the spell's level + 1 (Blue only))");
	await expect(page.locator(".modal")).toContainText("45 (25 (Blue and Green only)");
	await page.locator(".modal .modal__close").click();
	await saved();
	await page.reload();
	await page.getByRole("tab", {name: "Companions"}).click();
	await expect(card.getByLabel("Max HP")).toHaveValue("45");
	await card.getByRole("button", {name: "Remove: Mock Ink Spirit"}).click();
	await expect(card).toHaveCount(0);
	await saved();
	await page.reload();
});

test("companions: add from the monster browser, hit points, full entry, and they stay after a reload", async () => {
	await page.getByRole("tab", {name: "Companions"}).click();
	// Without a companion the browser is open. For a familiar it starts with the forms of a familiar, which this raven is.
	const browser = page.getByTestId("add-companion");
	const kind = browser.getByRole("combobox", {name: "Kind of companion"});
	await allRules(browser);
	await expect(browser.getByRole("row", {name: /Mock Raven/})).toBeVisible();
	await expect(browser.getByRole("row", {name: /Mock Bear/})).toHaveCount(0);
	// The filter can go, and the other kinds of a companion do not have it.
	await browser.getByRole("button", {name: "Show all monsters"}).click();
	await expect(browser.getByRole("row", {name: /Mock Bear/})).toBeVisible();
	await browser.getByRole("button", {name: "Fit for a familiar"}).click();
	await expect(browser.getByRole("row", {name: /Mock Bear/})).toHaveCount(0);
	await kind.selectOption("Mount");
	await expect(browser.getByRole("button", {name: "Show all monsters"})).toHaveCount(0);
	await allRules(browser);
	await expect(browser.getByRole("row", {name: /Mock Bear/})).toBeVisible();
	// A filter of the filter window: only monsters that can fly.
	await browser.getByRole("button", {name: "Filter", exact: true}).click();
	await page.locator(".modal [data-group='move']").getByRole("button", {name: "Fly", exact: true}).click();
	await doneButton().click();
	await expect(browser.getByRole("row", {name: /Mock Wolf/})).toHaveCount(0);
	await browser.getByRole("searchbox", {name: "Search monsters..."}).fill("raven");
	const raven = browser.getByRole("row", {name: /Mock Raven/});
	// A click on the row shows the stat block, and the button of the row adds the companion.
	await raven.locator("td.col-cr").click();
	await expect(browser.locator(".flist__detail")).toContainText("Sharp Nose");
	await expect(page.getByTestId("companion-card")).toHaveCount(0);
	await raven.getByRole("button", {name: "+ Add"}).click();
	await expect(browser.getByRole("status")).toContainText("Added: Mock Raven");
	const card = page.getByTestId("companion-card");
	await expect(card).toHaveCount(1);
	await expect(card).toContainText("Beak");
	await card.getByLabel("Name of the companion").fill("Poe");
	const birdHp = card.getByLabel("Current: Poe");
	await expect(birdHp).toHaveValue("1");
	await birdHp.fill("-1");
	await birdHp.press("Enter");
	await expect(birdHp).toHaveValue("0");
	await card.getByRole("button", {name: "Full entry"}).click();
	await expect(page.locator(".modal")).toContainText("Mock Raven");
	await expect(page.locator(".modal")).toContainText("Sharp Nose");
	await page.locator(".modal .modal__close").click();
	await saved();
	await page.reload();
	await page.getByRole("tab", {name: "Companions"}).click();
	await expect(page.getByTestId("companion-card").getByLabel("Name of the companion")).toHaveValue("Poe");
	await expect(page.getByTestId("companion-card").getByLabel("Current: Poe")).toHaveValue("0");

	// A server that is busy: the card and the dialog offer a new try, and do not say that the monster is missing.
	const busy = route => route.fulfill({status: 503, json: {error: "data_unavailable", message: "Data is still loading"}});
	await page.route("**/api/data/monster?*", busy);
	try {
		await page.reload();
		await page.getByRole("tab", {name: "Companions"}).click();
		await expect(card).toContainText("The stat block did not load.");
		await card.getByRole("button", {name: "Full entry"}).click();
		const dialog = page.getByRole("dialog", {name: "Poe"});
		await expect(dialog).toContainText("The stat block did not load.");
		await page.unroute("**/api/data/monster?*", busy);
		await dialog.getByRole("button", {name: "Try again"}).click();
		await expect(dialog).toContainText("Sharp Nose");
		await page.keyboard.press("Escape");
		await card.getByRole("button", {name: "Try again"}).click();
		await expect(card).toContainText("Beak");
	} finally {
		await page.unroute("**/api/data/monster?*", busy);
	}
});

test("rests: the dialog shows what changes, nothing happens before the confirmation, and the rest can be undone", async () => {
	const tired = {...priestCharacter("Tired Priest"), state: {hp: {current: 5, temp: 3}, slotsUsed: [2, 1, 0, 0, 0, 0, 0, 0, 0], exhaustion: 1, concentration: "smite ward|tst"}};
	await importCharacter(tired);
	await page.getByRole("tab", {name: "Main"}).click();
	const hp = page.locator(".hp-box").getByLabel("Current", {exact: true});
	const dialog = page.getByRole("dialog");
	const changes = dialog.getByTestId("rest-changes");
	const undo = page.getByTestId("rest-undo");
	const longRest = page.getByRole("button", {name: "Long rest", exact: true});

	await longRest.click();
	await expect(changes).toContainText(/Hit points: 5 → \d+/);
	await expect(changes).toContainText("Temporary hit points: 3 → 0");
	await expect(changes).toContainText("1st-level spell slots that return: 2");
	await expect(changes).toContainText("2nd-level spell slots that return: 1");
	await expect(changes).toContainText("Exhaustion: 1 → 0");
	await expect(changes).toContainText("Your concentration on Smite Ward ends");
	await expect(hp).toHaveValue("5");
	await dialog.getByRole("button", {name: "Cancel"}).click();
	await expect(hp).toHaveValue("5");
	await expect(undo).toHaveCount(0);

	await longRest.click();
	const saved = page.waitForResponse(r => r.request().method() === "PATCH" && /\/api\/characters\/[^/]+$/.test(r.url()) && r.ok());
	await dialog.getByRole("button", {name: "Take long rest"}).click();
	await expect(hp).not.toHaveValue("5");
	const full = await hp.inputValue();
	await expect(undo).toContainText("Long rest taken.");
	// The undo stays after a reload, and it brings back the whole play state.
	await saved;
	await page.reload();
	await expect(undo).toBeVisible();
	await undo.getByRole("button", {name: "Undo the rest"}).click();
	await expect(hp).toHaveValue("5");
	await expect(page.locator(".hp-box").getByLabel("Temp", {exact: false}).first()).toHaveValue("3");
	await expect(undo).toHaveCount(0);
	await page.getByRole("tab", {name: "Spells"}).click();
	await expect(page.getByTestId("concentration-banner")).toContainText("Smite Ward");
	await page.getByRole("tab", {name: "Main"}).click();

	// The message goes when the player closes it, and by itself some time after the rest.
	await longRest.click();
	await dialog.getByRole("button", {name: "Take long rest"}).click();
	await undo.getByRole("button", {name: "Dismiss"}).click();
	await expect(undo).toHaveCount(0);
	await expect(hp).toHaveValue(full);
	const wound = async () => {
		await hp.fill("=5");
		await hp.press("Enter");
		await longRest.click();
		await dialog.getByRole("button", {name: "Take long rest"}).click();
		await expect(undo).toBeVisible();
	};
	/** As if the rest was so many seconds ago. */
	const age = seconds => page.evaluate(ms => {
		const key = `rest-undo:${location.hash.split("/")[2]}`;
		sessionStorage.setItem(key, JSON.stringify({...JSON.parse(sessionStorage.getItem(key)), at: Date.now() - ms}));
	}, seconds * 1000);
	await wound();
	await age(56);
	await page.reload();
	await page.mouse.move(1, 1); // The message waits while the pointer is on it.
	await expect(undo).toBeVisible();
	await expect(undo).toHaveCount(0, {timeout: 15000});
	await wound();
	await age(300);
	await page.reload();
	await expect(hp).toHaveValue(full);
	await expect(undo).toHaveCount(0);

	// A change after the rest takes the undo away, so that it cannot overwrite that change.
	await longRest.click();
	await dialog.getByRole("button", {name: "Take long rest"}).click();
	await expect(undo).toBeVisible();
	await hp.fill("-1");
	await hp.press("Enter");
	await expect(undo).toHaveCount(0);

	// A short rest: the die button opens the dialog, and the rolled die counts with the confirmation only.
	await expect(hp).toHaveValue(String(Number(full) - 1));
	await hp.fill("=3");
	await hp.press("Enter");
	const diceLeft = page.locator(".hitdice-group", {hasText: "d8"});
	await expect(diceLeft).toContainText("3/3");
	await page.getByRole("button", {name: "Spend d8 hit dice in a short rest"}).click();
	await dialog.getByRole("button", {name: "Roll d8+2"}).click();
	await expect(dialog.locator(".rest-rolled li")).toHaveCount(1);
	await expect(dialog).toContainText("d8: 2 of 3 free");
	await expect(hp).toHaveValue("3");
	await dialog.getByRole("button", {name: "Take short rest"}).click();
	await expect(diceLeft).toContainText("2/3");
	await expect(hp).not.toHaveValue("3");
	await page.setViewportSize({width: 390, height: 844});
	// A phone has the rests in the menu.
	await page.getByRole("button", {name: "More", exact: true}).click();
	await longRest.click();
	await expect(dialog.getByRole("button", {name: "Take long rest"})).toBeInViewport();
	await noSideScrollNow();
	await dialog.getByRole("button", {name: "Cancel"}).click();
	await page.setViewportSize({width: 1280, height: 720});
});

test("a Mode: the sheet has the values of the picked armor model only, and a rest names the choice", async () => {
	const headers = {"X-Requested-With": "ledger"};
	const res = await page.request.post("/api/homebrew", {headers, data: {name: "Plate Book", json: JSON.stringify({_meta: {sources: [{json: "PlateBook", abbreviation: "PLA", full: "Plate Book"}], edition: "one"}, ...modeData("PlateBook")})}});
	expect(res.status()).toBe(201);
	const {id} = (await res.json()).homebrew;
	const model = page.getByTestId("mode").getByRole("combobox", {name: "Armor Model"});
	const tab = name => page.getByRole("tab", {name, exact: true}).click();
	const speed = page.locator(".stat", {hasText: "Speed"}).locator(".value");
	const counters = page.locator(".panel", {has: page.getByRole("heading", {name: "Resources", exact: true})});
	const dialog = page.getByRole("dialog");
	const rest = async name => {
		await tab("Main");
		await page.getByRole("button", {name, exact: true}).click();
	};
	/** Do something, and wait until the server has it. */
	const saved = async act => {
		const answer = page.waitForResponse(r => r.request().method() === "PATCH" && /\/api\/characters\/[^/]+$/.test(r.url()) && r.ok());
		await act();
		await answer;
	};
	try {
		await expect.poll(async () => (await page.request.get(`/api/homebrew/${id}/findings`)).status()).toBe(200);
		await page.goto("/#/");
		await page.reload();
		await importCharacter({...newCharacter({ruleset: "2024", name: "Plated Hero"}), ...modeCharacter("PlateBook", 5), species: {key: "human|tst"}});
		await expect(speed).toHaveText("30");
		await tab("Features");
		await expect(model).toHaveValue("");
		await saved(() => model.selectOption("Shade"));
		await expect(speed).toHaveText("35");
		await saved(() => model.selectOption("Bulwark"));
		await expect(speed).toHaveText("30");
		await page.reload();
		await tab("Features");
		await expect(model).toHaveValue("bulwark");
		// The name opens the text of the feature, and the search finds the Mode.
		await page.getByTestId("mode").getByRole("button", {name: /^Armor Model/}).click();
		await expect(dialog).toContainText("choose one of the following models");
		await page.keyboard.press("Escape");
		await page.getByLabel("Search features by name").fill("armor mod");
		await expect(model).toBeVisible();
		await page.getByLabel("Search features by name").fill("nothing");
		await expect(model).toHaveCount(0);
		await page.getByLabel("Search features by name").fill("");

		// A rest names the choice. It counts with the confirmation only, and the undo brings the old one back.
		await tab("Main");
		await expect(counters).toContainText("Bulwark: Shove Field");
		await expect(counters).not.toContainText("Perfected Armor: Shade");
		await rest("Long rest");
		await expect(dialog).toContainText("You can change after this rest");
		await dialog.getByRole("combobox", {name: "Armor Model"}).selectOption("Shade");
		await dialog.getByRole("button", {name: "Cancel"}).click();
		await expect(speed).toHaveText("30");
		await rest("Long rest");
		await expect(dialog.getByRole("combobox", {name: "Armor Model"})).toHaveValue("bulwark");
		await dialog.getByRole("combobox", {name: "Armor Model"}).selectOption("Shade");
		await dialog.getByRole("button", {name: "Take long rest"}).click();
		await expect(speed).toHaveText("35");
		await expect(counters).toContainText("Perfected Armor: Shade");
		await expect(counters).not.toContainText("Shove Field");
		await page.getByTestId("rest-undo").getByRole("button", {name: "Undo the rest"}).click();
		await expect(speed).toHaveText("30");
		// The undo also takes away a pick that the rest brought.
		await tab("Features");
		await saved(() => model.selectOption({label: "Not chosen"}));
		await rest("Short rest");
		await dialog.getByRole("combobox", {name: "Armor Model"}).selectOption("Shade");
		await dialog.getByRole("button", {name: "Take short rest"}).click();
		await expect(speed).toHaveText("35");
		await page.getByTestId("rest-undo").getByRole("button", {name: "Undo the rest"}).click();
		await expect(speed).toHaveText("30");
		await tab("Features");
		await expect(model).toHaveValue("");
		await saved(() => model.selectOption("Shade"));

		// Somebody who only reads the sheet sees the Mode as text.
		await page.route(/\/api\/characters\/[^/]+$/, async route => {
			const response = await route.fetch();
			const {character} = await response.json();
			await route.fulfill({response, json: {character: {...character, access: "partymember"}}});
		});
		await page.reload();
		await expect(page.getByText("Read-only view")).toBeVisible();
		await tab("Features");
		await expect(page.getByTestId("mode")).toContainText("Shade");
		await expect(model).toHaveCount(0);
	} finally {
		await page.unroute(/\/api\/characters\/[^/]+$/);
		await page.request.delete(`/api/homebrew/${id}`, {headers});
	}
});

test("class dice: the sheet shows the die of the class level and the extra damage of a hit below the attacks, and a click rolls it", async () => {
	await importCharacter(priestCharacter("Sneaky Priest"));
	await page.getByRole("tab", {name: "Main"}).click();
	const box = page.getByTestId("class-dice");
	await box.getByRole("button", {name: "Sneak Attack 2d6"}).click();
	await expect(page.locator(".dice-panel")).toContainText("Sneak Attack");
	await expect(page.locator(".dice-panel")).toContainText("2d6");
	const hits = page.getByTestId("hit-damage");
	await expect(hits).toContainText("once per turn");
	await hits.getByRole("button", {name: "1d8 radiant"}).click();
	await expect(page.locator(".dice-panel .roll").first()).toContainText("Dawn");
	await hits.getByRole("button", {name: "Dawn", exact: true}).click();
	await expect(page.getByRole("dialog")).toContainText("Once per turn when you hit");
	await page.keyboard.press("Escape");
	// A character whose classes have no such column has no box.
	await page.goto("/#/");
	await page.locator(".card", {hasText: "Ser Test"}).getByRole("button", {name: "Sheet"}).click();
	await expect(page.locator(".actions-panel .action-cols__hit").first()).toBeVisible();
	await expect(box).toHaveCount(0);
});

test("effects and conditions: the numbers and rolls follow, a critical hit doubles the dice, and death saves count", async () => {
	await importCharacter({
		...newCharacter({ruleset: "2024", name: "Blessed Bron"}), species: {key: "testling|tst"},
		abilities: {method: "manual", base: {str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10}},
		levels: [1, 2, 3].map(() => ({class: "fighter|tst", hp: null})),
		inventory: [{id: "d", ref: "dagger|tst", qty: 2, equipped: true}],
		state: {...newState(), conditions: ["poisoned|tst"]},
	});
	await page.getByRole("tab", {name: "Main"}).click();
	const panel = page.getByTestId("on-you");
	const lastRoll = page.locator(".dice-panel .roll").first();
	const ac = page.locator(".stat", {hasText: "Armor Class"}).locator(".value");
	const before = Number(await ac.textContent());

	await panel.getByRole("button", {name: "+ Effect"}).click();
	const picker = page.getByRole("dialog", {name: "Add an effect"});
	await picker.getByRole("button", {name: "New effect"}).click();
	const dialog = page.getByRole("dialog", {name: "New effect"});
	await expect(dialog.getByRole("button", {name: "Save"})).toBeDisabled();
	await dialog.getByLabel("Name").fill("Blessed");
	await dialog.getByLabel("Change 1: bonus").fill("+1d4");
	await dialog.getByRole("button", {name: "+ Add a change"}).click();
	await dialog.getByLabel("Change 2: what").selectOption("ac");
	await dialog.getByLabel("Change 2: bonus").fill("+1d4");
	await expect(dialog.getByRole("button", {name: "Save"})).toBeDisabled();
	await dialog.getByLabel("Change 2: bonus").fill("2");
	await dialog.getByLabel("It ends").selectOption("long");
	await dialog.getByRole("button", {name: "Save"}).click();
	await expect(ac).toHaveText(String(before + 2));
	await expect(panel).toContainText("Blessed +1d4 weapon attacks · +2 armor class");
	// One line needs no small form. A narrow window does, and each mark says what it is.
	const fold = panel.getByRole("button", {name: "Show what is on you in one line"});
	await expect(fold).toHaveCount(0);
	const size = page.viewportSize();
	await page.setViewportSize({width: 390, height: 844});
	await fold.click();
	await expect(panel.getByRole("button", {name: "Blessed: +1d4 weapon attacks · +2 armor class"})).toHaveText("Bl");
	await expect(panel.getByRole("button", {name: "Poisoned: disadvantage on attack rolls, ability checks"})).toHaveText("Po");
	await expect(panel.getByRole("button", {name: "+ Effect"})).toHaveCount(0);
	await page.setViewportSize(size);
	await expect(panel.getByRole("button", {name: "+ Effect"})).toBeVisible();
	await page.setViewportSize({width: 390, height: 844});
	await panel.getByRole("button", {name: "Show what is on you with its values"}).click();
	await expect(panel).toContainText("Blessed +1d4 weapon attacks");
	await page.setViewportSize(size);

	// The attack has the die and the disadvantage of the condition, and the label names both.
	await fixDice(20);
	const row = page.locator(".actions-panel tr", {hasText: "Dagger"}).first();
	await expect(page.locator(".actions-panel .action-cols__type--bonus tr", {hasText: "Dagger"}).first()).toContainText("Off-hand");
	await expect(row.locator(".action-cols__hit")).toHaveText("+5+1d4▼");
	await expect(page.locator(".action-cols__why").first()).toContainText("Disadvantage: Poisoned");
	await row.locator(".rollable").first().click();
	await expect(lastRoll).toContainText("+1d4");
	await expect(lastRoll).toContainText("Blessed, Poisoned");
	await expect(lastRoll).toContainText("disadvantage", {ignoreCase: true});
	await row.getByRole("button", {name: /^Critical/}).click();
	await expect(lastRoll).toContainText("2d4+3");
	await expect(row.getByRole("button", {name: /^Critical/})).toHaveCount(0);

	// The next roll can ignore the conditions.
	await page.getByRole("button", {name: "Ignore conditions"}).click();
	await row.locator(".rollable").first().click();
	await expect(lastRoll).not.toContainText("Poisoned");
	await expect(page.getByRole("button", {name: "Ignore conditions"})).toHaveAttribute("aria-pressed", "false");
	await panel.getByRole("button", {name: "End Blessed"}).click();
	await expect(ac).toHaveText(String(before));
	// The own effect stays in the dialog, where it goes on again, changes and goes away.
	await panel.getByRole("button", {name: "+ Effect"}).click();
	await picker.getByRole("button", {name: "Add Blessed"}).click();
	await expect(ac).toHaveText(String(before + 2));
	await panel.getByRole("button", {name: "+ Effect"}).click();
	await picker.getByRole("button", {name: "Change Blessed"}).click();
	const change = page.getByRole("dialog", {name: "Change the effect"});
	await change.getByLabel("Change 2: bonus").fill("3");
	await change.getByRole("button", {name: "Done"}).click();
	await expect(ac).toHaveText(String(before + 3));
	await panel.getByRole("button", {name: "+ Effect"}).click();
	await picker.getByRole("button", {name: "Remove: Blessed"}).click();
	await picker.getByRole("button", {name: "Close"}).last().click();
	await expect(ac).toHaveText(String(before));
	await expect(panel).not.toContainText("Blessed");

	// Death saves: a success, two failures for a natural 1, and 1 hit point for a natural 20.
	const hp = page.getByRole("textbox", {name: "Current"});
	await hp.fill("=0");
	await hp.press("Enter");
	const saves = page.locator(".stat", {hasText: "Death saves"});
	const rollSave = saves.getByRole("button", {name: "Roll a death save"});
	await fixDice(12);
	await rollSave.click();
	await expect(saves.locator(".pip.used")).toHaveCount(1);
	await fixDice(1);
	await rollSave.click();
	await expect(saves.locator(".pip.used")).toHaveCount(3);
	await fixDice(20);
	await rollSave.click();
	await expect(hp).toHaveValue("1");
	await expect(saves).toHaveCount(0);
	await page.reload();
});

test("ready-made effects: a cast puts Bless on the caster, the concentration ends it, and the DM switches an effect of a player", async ({browser}) => {
	const headers = {"X-Requested-With": "ledger"};
	const charm = {name: "Charm of Test Blessings", source: "TestCharm", rarity: "rare", wondrous: true, attachedSpells: {will: ["bless|xphb"]}, entries: ["A test charm."]};
	const json = JSON.stringify({_meta: {sources: [{json: "TestCharm", abbreviation: "CHARM", full: "Test Charm"}], edition: "one"}, item: [charm]});
	const res = await page.request.post("/api/homebrew", {headers, data: {json, name: "Charm"}});
	expect(res.status()).toBe(201);
	const {id} = (await res.json()).homebrew;
	const context = await browser.newContext();
	try {
		await page.goto("/#/");
		await page.reload();
		await importCharacter({...priestCharacter("Blessing Priest"), inventory: [
			{id: "charm", ref: "charm of test blessings|testcharm", qty: 1, equipped: true}, {id: "sword", ref: "longsword|tst", qty: 1, equipped: true},
		]});
		await page.getByRole("tab", {name: "Main"}).click();
		const box = page.locator(".actions-panel");
		const line = page.getByTestId("on-you");
		const dialog = page.getByRole("dialog");
		const hit = box.locator(".action-cols__row", {hasText: "Unarmed Strike"}).locator(".action-cols__hit");
		const save = page.locator(".ability-card", {hasText: "Wisdom"}).locator(".ability-save");
		await expect(hit).toHaveText("+2");
		await box.getByRole("button", {name: /^Bless /}).click();
		await dialog.getByRole("button", {name: "Cast", exact: true}).click();
		await expect(dialog.getByRole("button", {name: "Put it on me"})).toHaveCount(0);
		await dialog.getByRole("button", {name: "Cast", exact: true}).click();
		await dialog.getByRole("button", {name: "Put it on me"}).click();
		await expect(dialog.getByTestId("on-me")).toHaveText("Bless is on you: +1d4 attacks, saves.");
		await dialog.locator(".modal__foot").getByRole("button", {name: "Close"}).click();
		await expect(line).toContainText("Bless +1d4 attacks, saves");
		await expect(hit).toHaveText("+2+1d4");
		await expect(save).toContainText("+1d4");
		await expect(page.locator(".stat", {hasText: "Spell attack"})).toContainText("+1d4");
		await expect(page.locator(".stat", {hasText: "Initiative"})).not.toContainText("d4");

		// An effect that needs a choice waits for it. It is not from the own concentration, so it stays below.
		await line.getByRole("button", {name: "+ Effect"}).click();
		await dialog.getByLabel("Search effects").fill("guid");
		await expect(dialog.locator(".effect-row")).toHaveCount(1);
		await expect(dialog.getByRole("button", {name: "Add Guidance"})).toBeDisabled();
		await dialog.getByLabel("Skill for Guidance").selectOption({label: "Stealth"});
		await dialog.getByRole("button", {name: "Add Guidance"}).click();
		await expect(line).toContainText("Guidance +1d4 Stealth");
		await expect(page.locator(".skill-list li", {hasText: "Stealth"})).toContainText("+1d4");
		await expect(page.locator(".skill-list li", {hasText: "Arcana"})).not.toContainText("+1d4");

		// A spell on a weapon waits for the weapon and for the option.
		const sword = box.locator(".action-cols__row", {hasText: "Longsword"}).locator(".action-cols__hit");
		const plain = await sword.textContent();
		const better = plain.replace(/\d+/, bonus => Number(bonus) + 1);
		await line.getByRole("button", {name: "+ Effect"}).click();
		await dialog.getByLabel("Search effects").fill("magic weapon");
		await dialog.getByLabel("Choice for Magic Weapon").selectOption("plus-1");
		await expect(dialog.getByRole("button", {name: "Add Magic Weapon"})).toBeDisabled();
		await dialog.getByLabel("Weapon for Magic Weapon").selectOption({label: "Longsword"});
		await dialog.getByRole("button", {name: "Add Magic Weapon"}).click();
		await expect(line).toContainText("Magic Weapon Longsword");
		await expect(sword).toHaveText(better);
		await line.getByRole("button", {name: "End Magic Weapon"}).click();
		await expect(sword).toHaveText(plain);

		// Another concentration spell ends the own Bless, and the effect of another character stays.
		await box.getByRole("button", {name: /^Smite Ward /}).click();
		await dialog.getByRole("button", {name: "Cast", exact: true}).click();
		await dialog.getByRole("button", {name: "Cast", exact: true}).click();
		await expect(dialog).toHaveCount(0); // the cast leaves nothing to do
		await expect(line).not.toContainText("Bless");
		await expect(line).toContainText("Guidance");
		await expect(hit).toHaveText("+2");
		await saved();
		await page.reload();
		await expect(line).toContainText("Guidance +1d4 Stealth");
		await line.getByRole("button", {name: "End Guidance"}).click();
		await expect(line).not.toContainText("Guidance");

		// The DM puts an effect on the character of a player and takes it off again. The player sees both.
		const call = (p, url, body, method = "POST") => p.evaluate(async ([u, b, m]) => (await fetch(u, {method: m, headers: {"Content-Type": "application/json", "X-Requested-With": "ledger"}, body: b && JSON.stringify(b)})).json(), [url, body, method]);
		const {party} = await call(page, "/api/parties", {name: "Blessed ones", ruleset: "2024"});
		const {tempPassword} = await call(page, "/api/admin/users", {username: "blessedone"});
		const p = await context.newPage();
		await p.goto("/#/");
		await call(p, "/api/login", {username: "blessedone", password: tempPassword});
		await call(p, "/api/account/password", {current: tempPassword, next: "blessedone has a long passphrase"});
		const {character} = await call(p, "/api/characters", {data: {...newCharacter({ruleset: "2024", name: "Bea Blessed"}), levels: [{class: "fighter|tst", hp: null}], effects: [{id: "own1", name: "Lucky", until: null, changes: [{target: "ac", value: 1}]}]}});
		await call(p, "/api/parties/join", {code: party.inviteCode, characterId: character.id});
		await p.goto(`/#/c/${character.id}/sheet`);
		await p.reload();
		await page.goto(`/#/c/${character.id}/sheet`);
		await expect(page.locator(".sheet-name")).toHaveText("Bea Blessed");
		await line.getByRole("button", {name: "+ Effect"}).click();
		await expect(dialog.getByRole("button", {name: "New effect"})).toHaveCount(0);
		await dialog.getByRole("button", {name: "Add Lucky"}).click();
		await line.getByRole("button", {name: "+ Effect"}).click();
		await dialog.getByRole("button", {name: "Add Bless"}).click();
		await expect(p.getByTestId("on-you")).toContainText("Bless +1d4 attacks, saves", {timeout: 15000});
		await expect(p.getByTestId("on-you")).toContainText("Lucky +1 armor class");
		await line.getByRole("button", {name: "End Bless"}).click();
		await expect(p.getByTestId("on-you")).not.toContainText("Bless", {timeout: 15000});
	} finally {
		await context.close();
		await page.request.delete(`/api/homebrew/${id}`, {headers});
	}
});

test("roll tables: the die in the head rolls, marks the line, and the log has its text", async () => {
	const headers = {"X-Requested-With": "ledger"};
	const {party} = await (await page.request.post("/api/parties", {headers, data: {name: "Table Rollers", ruleset: "2024"}})).json();
	await page.setViewportSize({width: 390, height: 500});
	try {
		await importCharacter({
			...newCharacter({ruleset: "2024", name: "Lucky Lou"}), species: {key: "testling|tst"}, levels: Array.from({length: 5}, () => ({class: "fighter|tst", hp: null})),
		});
		const joined = await page.request.post("/api/parties/join", {headers, data: {code: party.inviteCode, characterId: page.url().match(/\/c\/([^/]+)/)[1]}});
		expect(joined.ok()).toBe(true);
		await page.reload();
		await page.getByRole("tab", {name: "Features"}).click();
		await page.locator("details.feature", {hasText: "Test Finds"}).locator("summary").click();
		// The app cannot read a table with a gap. It has no button, and looks as before.
		const gaps = page.locator(".rd__table", {hasText: "Test Gaps"});
		await expect(gaps).toBeVisible();
		await expect(gaps.getByRole("button")).toHaveCount(0);
		await expect(gaps.locator("th").first()).toHaveText("d4");
		const finds = page.locator(".rd__table", {hasText: "Test Finds"});
		const die = finds.getByRole("button", {name: "Roll d4: Test Finds"});
		const seen = new Set();
		for (let i = 0; i < 6; i++) {
			const answer = page.waitForResponse(r => r.request().method() === "POST" && r.url().endsWith("/rolls"));
			await die.press("Enter");
			const {roll} = await (await answer).json();
			const [line, text] = roll.result.total < 3 ? ["1-2", "A copper lamp"] : roll.result.total === 3 ? ["3", "A wet map"] : ["4", "Nothing at all"];
			expect([roll.label, roll.text]).toEqual(["Test Finds", text]);
			const hit = finds.locator("tr[aria-current]");
			await expect(hit).toHaveCount(1);
			await expect(hit).toHaveText(line + text);
			await expect(hit).toBeInViewport({ratio: 1});
			await expect(page.getByRole("status").filter({hasText: `Result ${roll.result.total}: ${text}`})).toHaveCount(1);
			await expect(die).toBeFocused();
			seen.add(text);
		}
		await page.goto(`/#/party/${party.id}`);
		const newest = page.locator(".roll-log__row").first();
		await expect(newest).toContainText("Lucky Lou");
		await expect(newest).toContainText("Test Finds");
		await expect(newest.locator(".roll-log__text")).toHaveText([...seen].length === 1 ? [...seen][0] : /A copper lamp|A wet map|Nothing at all/);
	} finally {
		await page.setViewportSize({width: 1280, height: 720});
		await page.request.delete(`/api/parties/${party.id}`, {headers});
	}
});

test("custom resistances: added on the Modifiers tab, they change the damage, stand on paper, and go again", async () => {
	await importCharacter({
		...newCharacter({ruleset: "2024", name: "Hardy Hana"}), species: {key: "testling|tst"}, levels: [{class: "fighter|tst", hp: null}],
	});
	const sheet = page.url();
	await page.getByRole("tab", {name: "Modifiers"}).click();
	const panel = page.locator(".panel", {hasText: "Custom resistances, immunities and vulnerabilities"});
	const add = async (kind, value, note) => {
		await panel.getByLabel("Resistance, immunity or vulnerability").selectOption(kind);
		await panel.getByLabel("Damage type or condition").selectOption(value);
		await panel.getByLabel("Reason").fill(note);
		await panel.getByRole("button", {name: "Add"}).click();
	};
	await add("Resistance", "Cold", "From the land");
	await add("Immunity to damage", "Acid", "");
	await add("Immunity to a condition", "Poisoned", "");
	await expect(panel.getByRole("listitem")).toHaveText([/^Resistance: Cold \(From the land\)/, /^Immunity to damage: Acid/, /^Immunity to a condition: Poisoned/]);
	await panel.getByLabel("Resistance, immunity or vulnerability").selectOption("Resistance");
	await expect(panel.getByLabel("Damage type or condition").getByRole("option", {name: "Cold"})).toHaveCount(0);

	const hp = page.getByLabel("Current", {exact: true});
	const full = Number(await hp.inputValue());
	await hp.fill("5");
	await page.getByRole("button", {name: "Cold: −2"}).click();
	await expect(hp).toHaveValue(String(full - 2));

	await page.goto(sheet.replace(/\/sheet.*$/, "/print"));
	await expect(page.locator(".print")).toContainText("Resistances: cold");
	await expect(page.locator(".print")).toContainText("Immunities: acid, poisoned");
	await page.goto(sheet);
	await expect(page.locator(".skills-panel")).toContainText("Resistances: Cold");
	await page.getByRole("tab", {name: "Modifiers"}).click();
	await panel.getByRole("button", {name: "Remove: Resistance: Cold"}).click();
	await expect(panel.getByRole("listitem")).toHaveCount(2);
	await expect(page.locator(".skills-panel")).not.toContainText("Resistances:");
	await expect(page.locator(".skills-panel")).toContainText("Immunities: Acid (Added by hand), Poisoned (Added by hand)");
});
