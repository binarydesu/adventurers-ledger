// End-to-end flows in a real browser against synthetic data. Run: npm run build && npm run test:e2e
import {test, expect} from "@playwright/test";

test.describe.configure({mode: "serial"});

let page;
test.beforeAll(async ({browser}) => {
	page = await browser.newPage();
	page.on("pageerror", e => {
		throw e;
	});
});

/** The Filter button of a list, the group of a filter in the dialog, and the Done button of the dialog. */
const filterButton = scope => scope.getByRole("button", {name: /^Filter\b/});
const groupChip = (group, value) => page.locator(".flist__group", {hasText: group}).getByRole("button", {name: value, exact: true});
const doneButton = () => page.getByRole("button", {name: "Done", exact: true});

/** A row of a class, species or background list, by its exact name. */
const listRow = name => page.locator(".ld__row").filter({has: page.locator(".ld__name", {hasText: new RegExp(`^${name}$`)})});

test("first run: create the admin account", async () => {
	await page.goto("/");
	await expect(page.getByText("Welcome!")).toBeVisible();
	await page.fill("#su", "gamemaster");
	await page.fill("#sp", "correct horse battery staple");
	await page.getByRole("button", {name: "Create account"}).click();
	await expect(page.getByText("Your characters")).toBeVisible();
});

test("quick build produces a ready-to-play character", async () => {
	await page.getByRole("button", {name: "New character"}).click();
	await page.locator("button.method", {hasText: "Quick build"}).click();
	await page.selectOption("select[aria-label='Class']", {label: "Fighter (TST)"});
	await page.selectOption("select[aria-label='Species']", {label: "Testling (TST)"});
	await page.selectOption("select[aria-label='Background']", {label: "Sentinel (TST)"});
	await page.fill("#nc-name", "Ser Test");
	await page.fill("#nc-level", "5");
	await page.getByRole("button", {name: "Create", exact: true}).click();
	await expect(page.locator(".sheet-name")).toHaveText("Ser Test");
	await expect(page.getByText(/decisions are still open/)).toHaveCount(0);
	await expect(page.locator(".stat", {hasText: "Armor Class"}).locator(".value")).not.toHaveText("");
});

test("damage and healing update hit points", async () => {
	const hp = page.locator(".hp-box .value");
	const before = await hp.textContent();
	const max = Number(before.split("/")[1]);
	await page.fill("input[aria-label='Damage / heal']", "5");
	await page.getByRole("button", {name: "Damage"}).click();
	await expect(hp).toContainText(`${max - 5}`);
	await page.fill("input[aria-label='Damage / heal']", "5");
	await page.getByRole("button", {name: "Heal"}).click();
	await expect(hp).toContainText(`${max} `);
});

test("dice rolls appear in the log", async () => {
	await page.locator("button.stat--btn", {hasText: "Initiative"}).click();
	await expect(page.locator(".dice-panel .roll").first()).toBeVisible();
});

test("sheet: whole boxes roll, and the roll mode works without modifier keys", async () => {
	await page.locator("button.ability-box--btn").first().click();
	await expect(page.locator(".dice-panel .roll").first()).toContainText("Strength check");
	await page.locator(".roll-mode").getByRole("button", {name: "Advantage", exact: true}).click();
	await page.locator("button.roll-row", {hasText: "Athletics"}).click();
	await expect(page.locator(".dice-panel .roll").first()).toContainText("Athletics (Advantage)");
	await page.locator(".roll-mode").getByRole("button", {name: "Normal", exact: true}).click();
	await page.locator("button.roll-row", {hasText: "Perception"}).click();
	await expect(page.locator(".dice-panel .roll").first()).not.toContainText("(Advantage)");
});

test("sheet: change the character picture", async () => {
	// An 8×8 PNG. The browser converts it to WebP or JPEG before the upload.
	// Without a picture the sheet shows the crest of the character, and the roster card shows it too.
	await expect(page.locator(".sheet-head svg.crest")).toBeVisible();
	const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGM4YaOBFTEMLQkAdntLARs7+acAAAAASUVORK5CYII=", "base64");
	await page.locator(".sheet-head .portrait-picker input[type=file]").setInputFiles({name: "me.png", mimeType: "image/png", buffer: png});
	await expect(page.locator(".sheet-head img.card__portrait")).toBeVisible();
	await page.waitForTimeout(1500); // the sheet saves after a short delay
	await page.reload();
	await expect(page.locator(".sheet-head img.card__portrait")).toBeVisible();
	await page.locator(".sheet-head .portrait-picker").getByRole("button", {name: "Remove"}).click();
	await expect(page.locator(".sheet-head img.card__portrait")).toHaveCount(0);
	await expect(page.locator(".sheet-head svg.crest")).toBeVisible();
});

test("inventory: 5etools-style list with filters adds items", async () => {
	await page.getByRole("tab", {name: "Inventory"}).click();
	await page.getByRole("button", {name: "+ Add item"}).click();
	await filterButton(page.locator(".flist")).click();
	await groupChip("Rarity", "uncommon").click();
	await doneButton().click();
	await expect(page.locator(".flist__table tbody tr")).toHaveCount(1);
	await page.locator(".flist__table tbody tr", {hasText: "Cloak of Testing"}).getByRole("button", {name: "+ Add"}).click();
	await expect(page.getByRole("status").filter({hasText: "Added: Cloak of Testing"})).toBeVisible();
	await expect(page.locator("table", {has: page.locator("th", {hasText: "Qty"})})).toContainText("Cloak of Testing");
	// The summary shows the active filter. A second click in the dialog hides uncommon items instead.
	await expect(page.locator(".flist__pills")).toContainText("uncommon");
	await filterButton(page.locator(".flist")).click();
	await groupChip("Rarity", "uncommon").click();
	await doneButton().click();
	await expect(page.locator(".flist__table tbody tr", {hasText: "Cloak of Testing"})).toHaveCount(0);
	await page.locator(".flist").getByRole("button", {name: "Reset", exact: true}).click();
	await page.getByRole("tab", {name: "Main"}).click();
});

test("level-up decisions stay visible after they are made", async () => {
	await page.goto("/#/");
	await page.getByRole("button", {name: "New character"}).click();
	await page.locator("button.method", {hasText: "Quick build"}).click();
	await page.selectOption("select[aria-label='Class']", {label: "Fighter (TST)"});
	await page.selectOption("select[aria-label='Species']", {label: "Testling (TST)"});
	await page.selectOption("select[aria-label='Background']", {label: "Sentinel (TST)"});
	await page.fill("#nc-name", "Leveler");
	await page.fill("#nc-level", "3");
	await page.getByRole("button", {name: "Create", exact: true}).click();
	await expect(page.locator(".sheet-name")).toHaveText("Leveler");
	await page.getByRole("button", {name: "Level up"}).click();
	await expect(page.getByText("Level up to 4")).toBeVisible();
	await page.locator(".btn-primary", {hasText: "Level up"}).click();
	const box = page.locator(".choice").first();
	await expect(box).toBeVisible();
	const before = await page.locator(".choice").count();
	await box.locator("select").first().selectOption({label: "Ability Score Improvement (TST)"});
	// The box stays (it is no longer marked as open), and the feat's own decision is added.
	await expect(page.locator(".choice").first()).toBeVisible();
	await expect(page.locator(".choice").first().locator("select").first()).toHaveValue(/ability score improvement/i);
	expect(await page.locator(".choice").count()).toBeGreaterThanOrEqual(before);
});

test("abilities: own roll formula, and the class suggestion closes the step", async () => {
	await page.goto("/#/new");
	await page.fill("#nc-name", "Roller");
	await page.getByRole("button", {name: "Create", exact: true}).click();
	await listRow("Fighter").click();
	await page.getByRole("button", {name: "Select"}).click();
	await page.locator(".steps a", {hasText: "Ability Scores"}).click();
	await page.getByRole("button", {name: "Roll dice"}).click();
	await expect(page.locator(".steps a", {hasText: "Ability Scores"}).locator(".badge-open")).toBeVisible();
	await page.getByLabel("Dice per score").fill("2d6+6");
	await page.getByRole("button", {name: "Suggested for Fighter"}).click();
	await expect(page.locator(".steps a", {hasText: "Ability Scores"}).locator(".badge-done")).toBeVisible();
	for (const v of await page.locator(".ability-grid select").evaluateAll(els => els.map(e => Number(e.value)))) {
		expect(v).toBeGreaterThanOrEqual(8);
		expect(v).toBeLessThanOrEqual(18);
	}
	// The navigation bar stays at the bottom of the window.
	await expect(page.locator(".action-bar")).toBeInViewport();
	await expect(page.locator(".action-bar")).toContainText("Step");
});

test("background: the custom background comes first", async () => {
	await page.locator(".steps a", {hasText: "Background"}).click();
	await expect(page.locator(".ld__row").first()).toContainText("Custom Background");
	await page.locator(".ld__row").first().click();
	await page.getByRole("button", {name: "Select"}).click();
	await expect(page.getByLabel("Name of your background")).toBeVisible();
	await page.getByLabel("Name of your background").fill("Monster Hunter");
	await expect(page.locator(".builder > .preview")).toContainText("Monster Hunter");
});

test("spells: 5etools-style list with search, filters and selection", async () => {
	await page.goto("/#/new");
	await page.fill("#nc-name", "Spellbook");
	await page.getByRole("button", {name: "Create", exact: true}).click();
	await listRow("Wizard").click();
	await page.getByRole("button", {name: "Select"}).click();
	await page.locator(".steps a", {hasText: "Spells"}).click();
	const list = page.locator(".flist").first();
	await expect(list).toBeVisible();
	await filterButton(list).click();
	await groupChip("Ritual", "Yes").click();
	await doneButton().click();
	await expect(list.locator(".flist__table tbody tr")).toHaveCount(4);
	await list.locator(".flist__table tbody tr", {hasText: "Practice Spell A"}).getByRole("button", {name: "Select"}).click();
	await expect(page.locator(".chip.on", {hasText: "Practice Spell A"})).toBeVisible();
	await list.getByRole("button", {name: "Reset", exact: true}).click();
	await list.getByRole("searchbox").fill("practice");
	await expect(list.locator(".flist__table tbody tr")).toHaveCount(10);
	await list.getByRole("button", {name: /^Name/}).click(); // sort by name
	await expect(list.locator(".flist__table tbody tr").first()).toContainText("Practice Spell A");
	await list.getByRole("button", {name: /^Name/}).click(); // the second click reverses the order
	await expect(list.locator(".flist__table tbody tr").first()).toContainText("Practice Spell J");
});

test("filter dialog: group buttons, combine switch, hide and the summary pills", async () => {
	await page.goto("/#/new");
	await page.fill("#nc-name", "Filterer");
	await page.getByRole("button", {name: "Create", exact: true}).click();
	await listRow("Wizard").click();
	await page.getByRole("button", {name: "Select"}).click();
	await page.locator(".steps a", {hasText: "Spells"}).click();
	const list = page.locator(".flist").first();
	const count = async () => Number((await list.locator(".flist__count").textContent()).split("/")[0]);
	const total = Number((await list.locator(".flist__count").textContent()).split("/")[1]);
	expect(await count()).toBe(total);
	await filterButton(list).click();
	await expect(page.getByRole("dialog", {name: "Filters"})).toBeVisible();
	// The groups come from the data of the list.
	await expect(groupChip("Casting time", "Action")).toBeVisible();
	await expect(groupChip("Duration", "Instantaneous")).toBeVisible();
	await expect(groupChip("Components", "V")).toBeVisible();
	// Two groups with AND: fewer rows than with the first group alone.
	await groupChip("Level", "1").click();
	const level1 = await page.evaluate(() => Number(document.querySelector(".flist__count").textContent.split("/")[0]));
	await groupChip("School", "Evocation").click();
	await expect.poll(count).toBeLessThan(level1);
	const both = await count();
	expect(both).toBeGreaterThan(0);
	// OR shows more rows than AND. Every Evocation spell of this list is also level 1, so OR gives the level 1 rows.
	await page.getByRole("button", {name: "AND", exact: true}).click();
	await expect.poll(count).toBeGreaterThan(both);
	expect(await count()).toBe(level1);
	await page.getByRole("button", {name: "OR", exact: true}).first().click();
	await expect.poll(count).toBe(both);
	// Hide a group: its values go away and come back with Show.
	const levelGroup = page.locator(".flist__group", {hasText: "Level"});
	await levelGroup.getByRole("button", {name: "Hide"}).click();
	await expect(groupChip("Level", "1")).toHaveCount(0);
	await levelGroup.getByRole("button", {name: "Show"}).click();
	await expect(groupChip("Level", "1")).toBeVisible();
	await doneButton().click();
	// The summary lists both filters, and a click on a pill removes it.
	await expect(list.locator(".flist__pills .fchip")).toHaveCount(2);
	// The eye button hides and shows the summary.
	const summaryButton = list.getByRole("button", {name: "Show or hide the summary of the active filters"});
	await summaryButton.click();
	await expect(list.locator(".flist__pills")).toHaveCount(0);
	await summaryButton.click();
	await expect(list.locator(".flist__pills .fchip")).toHaveCount(2);
	await list.locator(".flist__pills .fchip", {hasText: "School"}).click();
	await expect(list.locator(".flist__pills .fchip")).toHaveCount(1);
	await expect.poll(count).toBe(level1);
	// None excludes every value of a group, Clear resets the group.
	await filterButton(list).click();
	await page.locator(".flist__group", {hasText: "Ritual"}).getByRole("button", {name: "None", exact: true}).click();
	await expect.poll(count).toBe(0);
	await page.locator(".flist__group", {hasText: "Ritual"}).getByRole("button", {name: "Clear", exact: true}).click();
	await expect.poll(count).toBe(level1);
	// A quick button of the source group selects the sources of its kind.
	await page.locator(".flist__group", {hasText: "Source"}).getByRole("button", {name: "Core/Supplements"}).click();
	await expect(groupChip("Source", "TST")).toHaveAttribute("aria-pressed", "true");
	await expect(page.locator(".flist__group", {hasText: "Source"}).getByRole("button", {name: "Homebrew"})).toHaveCount(0);
	await page.getByRole("dialog").getByRole("button", {name: "Reset", exact: true}).click();
	await expect.poll(count).toBe(total);
	await doneButton().click();
});

test("list: random entry, the j and k keys, and the Hide button", async () => {
	await page.goto("/#/new");
	await page.fill("#nc-name", "Keys");
	await page.getByRole("button", {name: "Create", exact: true}).click();
	await listRow("Wizard").click();
	await page.getByRole("button", {name: "Select"}).click();
	await page.locator(".steps a", {hasText: "Spells"}).click();
	const list = page.locator(".flist").first();
	const rows = list.locator(".flist__table tbody tr");
	// On a narrow list the text opens in a window.
	await list.getByRole("button", {name: "Show a random entry of the list"}).click();
	await expect(page.getByRole("dialog")).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(page.getByRole("dialog")).toHaveCount(0);
	// On a wide screen the text shows beside the list.
	await page.setViewportSize({width: 1900, height: 900});
	await expect(list.locator(".flist__detail")).toBeVisible();
	await list.getByRole("button", {name: "Show a random entry of the list"}).click();
	await expect(list.locator(".flist__row--focus")).toHaveCount(1);
	await expect(list.locator(".flist__detail")).not.toContainText("Click a name");
	// j goes down, k goes up, and the detail follows.
	await list.locator(".flist__name").first().click();
	await expect(rows.nth(0)).toHaveClass(/flist__row--focus/);
	await page.keyboard.press("j");
	await expect(rows.nth(1)).toHaveClass(/flist__row--focus/);
	await expect(rows.nth(1).locator(".flist__name")).toBeFocused();
	await page.keyboard.press("k");
	await expect(rows.nth(0)).toHaveClass(/flist__row--focus/);
	await page.keyboard.press("k");
	await expect(rows.nth(0)).toHaveClass(/flist__row--focus/, {timeout: 1000});
	// Typing in the search box does not move the focus.
	await list.getByRole("searchbox").fill("jk");
	await expect(list.getByRole("searchbox")).toHaveValue("jk");
	await list.getByRole("searchbox").fill("");
	// Hide removes the list and leaves the text.
	await list.getByRole("button", {name: "Hide list"}).click();
	await expect(list.locator(".flist__table-wrap")).toBeHidden();
	await expect(list.locator(".flist__detail")).toBeVisible();
	await list.getByRole("button", {name: "Show list"}).click();
	await expect(list.locator(".flist__table-wrap")).toBeVisible();
	await page.setViewportSize({width: 1280, height: 720});
});

test("guided builder shows steps and open decisions", async () => {
	await page.goto("/#/new");
	await page.fill("#nc-name", "Guided");
	await page.getByRole("button", {name: "Create", exact: true}).click();
	await expect(page.locator(".steps")).toBeVisible();
	await listRow("Wizard").click();
	await page.getByRole("button", {name: "Select"}).click();
	await expect(page.locator(".builder > .preview")).toContainText("Wizard 1");
	await page.locator(".steps a", {hasText: "Review"}).click();
	await expect(page.getByText(/decisions are still open/)).toBeVisible();
	await page.getByRole("button", {name: /Fill all open decisions randomly/}).click();
	await expect(page.getByText("Everything is decided")).toBeVisible({timeout: 10_000});
});

test("roster: the whole card opens the sheet, and the actions are named icon buttons", async () => {
	await page.goto("/#/");
	const card = page.locator(".card", {hasText: "Ser Test"});
	for (const name of ["Sheet", "Build", "Level up", "Print", "Clone", "Export (JSON file)", "Delete"]) await expect(card.getByRole("button", {name, exact: true})).toBeVisible();
	await card.click({position: {x: 12, y: 12}});
	await expect(page.locator(".sheet-name")).toHaveText("Ser Test");
});

test("builder: after a pick the list folds away, and open decisions are easy to find", async () => {
	await page.goto("/#/new");
	await page.fill("#nc-name", "Pathfinder");
	await page.getByRole("button", {name: "Create", exact: true}).click();
	await listRow("Fighter").click();
	await page.getByRole("button", {name: "Select"}).click();
	await expect(page.locator(".chosen-summary")).toContainText("Fighter");
	await expect(page.locator(".ld")).toHaveCount(0);
	await expect(page.locator(".choice.missing").first()).toContainText("Open");
	// The bottom bar shows the open decisions; "Next" shows them first, a second click goes on.
	await expect(page.locator(".action-bar .btn-open")).toContainText("open");
	await page.locator(".action-bar").getByRole("button", {name: /Next/}).click();
	await expect(page.locator(".action-bar__hint")).toBeVisible();
	await expect(page).toHaveURL(/build\/class/);
	await page.locator(".action-bar").getByRole("button", {name: /Next/}).click();
	await expect(page).toHaveURL(/build\/background/);
	// "Change" opens the list again, with keyboard support; "Keep" folds it away.
	await page.locator(".steps a", {hasText: "Class"}).click();
	await page.getByRole("button", {name: "Change"}).click();
	const list = page.getByRole("listbox", {name: "Class"});
	await list.focus();
	await page.keyboard.press("End");
	await expect(list.locator("[role=option]").last()).toHaveAttribute("aria-selected", "true");
	await page.getByRole("button", {name: "Keep Fighter"}).click();
	await expect(page.locator(".chosen-summary")).toBeVisible();
});

/** Start a blank character in the guided builder. */
async function startBuilder (name) {
	await page.goto("/#/new");
	await page.fill("#nc-name", name);
	await page.getByRole("button", {name: "Create", exact: true}).click();
	await expect(page.locator(".steps")).toBeVisible();
}

/** Pick a class, species or background from its list. `change` first opens the list again after an earlier pick. */
async function pickFromList (name, {change = false} = {}) {
	if (change) await page.getByRole("button", {name: "Change"}).click();
	await listRow(name).click();
	await page.getByRole("button", {name: "Select"}).click();
	await expect(page.locator(".chosen-summary")).toContainText(name);
}

const skillChoice = () => page.locator(".choice[data-choice='L1:class:skill:0']");
const chip = (scope, name) => scope.getByRole("button", {name, exact: true});

test("builder: a class change deletes the answers of the old class", async () => {
	await startBuilder("Switcher");
	await pickFromList("Fighter");
	// Both class skill lists offer History and Insight, so an old Answer would match the new list by accident.
	for (const skill of ["History", "Insight"]) await chip(skillChoice(), skill).click();
	await expect(chip(skillChoice(), "History")).toHaveAttribute("aria-pressed", "true");
	await expect(chip(skillChoice(), "Insight")).toHaveAttribute("aria-pressed", "true");
	await expect(skillChoice()).not.toHaveClass(/missing/);
	await pickFromList("Wizard", {change: true});
	await expect(page.locator(".builder > .preview")).toContainText("Wizard 1");
	await expect(skillChoice()).toHaveClass(/missing/);
	for (const skill of ["History", "Insight"]) await expect(chip(skillChoice(), skill)).toHaveAttribute("aria-pressed", "false");
	// The old Answers do not come back when the player returns to the first class.
	await pickFromList("Fighter", {change: true});
	await expect(skillChoice()).toHaveClass(/missing/);
	await expect(chip(skillChoice(), "History")).toHaveAttribute("aria-pressed", "false");
});

test("builder: the dice button fills one decision and rolls it again", async () => {
	await startBuilder("Dicer");
	await pickFromList("Wizard");
	const dice = () => skillChoice().getByRole("button", {name: /Random/});
	await expect(skillChoice()).toHaveClass(/missing/);
	await dice().click();
	await expect(skillChoice()).not.toHaveClass(/missing/);
	const pressed = () => skillChoice().locator("button.chip[aria-pressed=true]");
	await expect(pressed()).toHaveCount(2);
	// Each roll replaces the Answer and keeps the Decision complete.
	const seen = new Set();
	for (let i = 0; i < 6; ++i) {
		await dice().click();
		await expect(pressed()).toHaveCount(2);
		seen.add((await pressed().allTextContents()).sort().join("+"));
	}
	expect(seen.size).toBeGreaterThan(1);
	await expect(skillChoice()).not.toHaveClass(/missing/);
});

test("builder: a pool fills with the dice button, loses a pick on a click, and is empty after a class round trip", async () => {
	await startBuilder("Pooler");
	await pickFromList("Fighter");
	await page.locator(".steps a", {hasText: "Spells"}).click();
	const mastery = () => page.locator(".choice", {has: page.locator(".choice__label", {hasText: "Weapon Mastery"})});
	const count = async () => {
		const [n, limit] = (await mastery().locator(".pill").textContent()).split("/").map(s => Number(s.trim()));
		return {n, limit};
	};
	await expect(mastery()).toHaveClass(/missing/);
	await mastery().getByRole("button", {name: /Random/}).click();
	await expect(mastery()).not.toHaveClass(/missing/);
	const full = await count();
	expect(full.limit).toBeGreaterThan(0);
	expect(full.n).toBe(full.limit);
	// A click on a chosen weapon removes it, and the pool is open again.
	await mastery().locator(".chips--reserved .chip.on").first().click();
	await expect(mastery()).toHaveClass(/missing/);
	expect((await count()).n).toBe(full.limit - 1);
	await mastery().getByRole("button", {name: /Random/}).click();
	await expect(mastery()).not.toHaveClass(/missing/);
	// The Wizard has no weapon mastery. Back to the Fighter, the pool starts empty.
	await page.locator(".steps a", {hasText: "Class"}).click();
	await pickFromList("Wizard", {change: true});
	await page.locator(".steps a", {hasText: "Spells"}).click();
	await expect(mastery()).toHaveCount(0);
	await page.locator(".steps a", {hasText: "Class"}).click();
	await pickFromList("Fighter", {change: true});
	await page.locator(".steps a", {hasText: "Spells"}).click();
	await expect(mastery()).toHaveClass(/missing/);
	expect((await count()).n).toBe(0);
});

test("builder: a background change deletes the answers of the old background", async () => {
	await startBuilder("Backgrounder");
	await pickFromList("Fighter");
	await page.locator(".steps a", {hasText: "Background"}).click();
	await pickFromList("Sentinel");
	await expect(page.locator(".choice.missing").first()).toBeVisible();
	// Decide everything at once, then come back to the background step.
	await page.locator(".steps a", {hasText: "Review"}).click();
	await page.getByRole("button", {name: /Fill all open decisions randomly/}).click();
	await expect(page.getByText("Everything is decided")).toBeVisible({timeout: 10_000});
	await page.locator(".steps a", {hasText: "Background"}).click();
	await expect(page.locator(".choice").first()).toBeVisible();
	await expect(page.locator(".choice.missing")).toHaveCount(0);
	await pickFromList("Custom Background", {change: true});
	await pickFromList("Sentinel", {change: true});
	await expect(page.locator(".choice.missing").first()).toBeVisible();
});

test("equipment: an item group (arcane focus) lets the player pick the item", async () => {
	await page.goto("/#/new");
	await page.fill("#nc-name", "Focus Test");
	await page.getByRole("button", {name: "Create", exact: true}).click();
	await listRow("Wizard").click();
	await page.getByRole("button", {name: "Select"}).click();
	await page.locator(".steps a", {hasText: "Equipment"}).click();
	await expect(page.getByText("No equipment yet")).toBeVisible();
	await page.getByLabel("Arcane Focus").selectOption({label: "Test Wand"});
	await page.getByRole("button", {name: "Add starting equipment"}).click();
	await expect(page.getByText("No equipment yet")).toHaveCount(0);
	await page.goto(page.url().replace(/\/build.*$/, "/sheet"));
	await page.getByRole("tab", {name: "Inventory"}).click();
	await expect(page.locator("table", {has: page.locator("th", {hasText: "Qty"})})).toContainText("Test Wand");
});

test("homebrew: browse the repository and load a file (repository mocked)", async () => {
	const repo = "https://raw.githubusercontent.com/TheGiddyLimit/homebrew/master/";
	const brewPath = "spell/Tester; Practice Magic.json";
	const brew = {
		_meta: {sources: [{json: "PRMAG", abbreviation: "PRM", full: "Practice Magic", authors: ["Tester"], version: "1.0"}]},
		spell: [{name: "Practice Glow", source: "PRMAG", level: 0, school: "V", time: [{number: 1, unit: "action"}], range: {type: "point", distance: {type: "feet", amount: 30}}, components: {v: true}, duration: [{type: "instant"}], entries: ["A test glow."]}],
	};
	const files = {
		"_generated/index-meta.json": {"Tester; Practice Magic.json": {n: ["Practice Magic"], a: ["PRMAG"], e: 1}, "Tester; Only Adventure.json": {n: ["Only Adventure"], a: ["ONLYADV"], e: 0}},
		"_generated/index-props.json": {spell: {[brewPath]: "spell"}, adventure: {"adventure/Tester; Only Adventure.json": "adventure"}},
		"_generated/index-sources.json": {PRMAG: brewPath},
		"_generated/index-timestamps.json": {[brewPath]: {a: 1700000000, m: 1760000000}, "adventure/Tester; Only Adventure.json": {a: 1700000000, m: 1760000000}},
		[brewPath]: brew,
	};
	await page.route(`${repo}**`, route => {
		const rel = decodeURIComponent(route.request().url().slice(repo.length));
		const body = files[rel];
		return route.fulfill(body
			? {status: 200, contentType: "application/json", headers: {"Access-Control-Allow-Origin": "*"}, body: JSON.stringify(body)}
			: {status: 404, headers: {"Access-Control-Allow-Origin": "*"}, body: "not found"});
	});
	try {
		await page.goto("/#/homebrew");
		await page.getByRole("tab", {name: /Browse/}).click();
		const row = page.locator(".flist__table tbody tr", {hasText: "Practice Magic"});
		await expect(row).toBeVisible();
		await expect(page.locator(".flist__table tbody tr", {hasText: "Only Adventure"})).toHaveCount(0);
		await row.getByRole("button", {name: "Load"}).click();
		await expect(page.getByText("Loaded: Practice Magic")).toBeVisible();
		await expect(row.getByRole("button", {name: "On this server"})).toBeDisabled();
		await page.getByRole("tab", {name: /On this server/}).click();
		await expect(page.locator("table")).toContainText("Practice Magic");
		// Switch the file off and on again: it stays in the list and keeps its entries.
		const installed = page.locator("table tr", {hasText: "Practice Magic"});
		await installed.getByRole("button", {name: "Switch off"}).click();
		await expect(installed.locator(".tag-off")).toHaveText("Off");
		await expect(installed).toContainText("1 entries");
		await installed.getByRole("button", {name: "Switch on"}).click();
		await expect(installed.locator(".tag-off")).toHaveCount(0);
		await expect(installed.getByRole("button", {name: "Switch off"})).toBeVisible();
	} finally {
		await page.unroute(`${repo}**`);
	}
});

test("party with live dashboard and initiative tracker", async () => {
	await page.goto("/#/parties");
	await page.fill("#pc-name", "Friday Group");
	await page.locator("form", {has: page.locator("#pc-name")}).getByRole("button", {name: "Create party"}).click();
	await expect(page.getByText("Allowed sources")).toBeVisible();
	await page.getByRole("button", {name: "Save"}).click();
	await page.goto("/#/parties");
	await page.getByRole("link", {name: "Friday Group"}).click();
	await expect(page.locator(".alert", {hasText: "Invite code"})).toBeVisible();
	await page.getByRole("link", {name: "Initiative"}).click();
	await page.fill("input[placeholder='Search monsters...']", "test");
	await page.locator("li", {hasText: "Test Goblin"}).getByRole("button", {name: "Add"}).click();
	await expect(page.locator(".init-row", {hasText: "Test Goblin"})).toBeVisible();
	await page.getByRole("button", {name: /Next turn/}).click();
	await expect(page.getByText("Round 2")).toBeVisible();
});

test("Wild Shape: limits from the class table, a separate hit point pool, carry-over and Revert", async () => {
	await page.goto("/#/");
	await page.getByRole("button", {name: "New character"}).click();
	await page.locator("button.method", {hasText: "Quick build"}).click();
	await page.selectOption("#nc-rules", "2014");
	await page.selectOption("select[aria-label='Class']", {label: "Druid (TS1)"});
	await page.selectOption("select[aria-label='Species']", {label: "Oldling (TS1)"});
	await page.selectOption("select[aria-label='Background']", {label: "Clerk (TS1)"});
	await page.fill("#nc-name", "Dru Test");
	await page.fill("#nc-level", "5");
	await page.getByRole("button", {name: "Create", exact: true}).click();
	await expect(page.locator(".sheet-name")).toHaveText("Dru Test");
	const panel = page.getByTestId("wild-shape");
	await expect(panel).toContainText("maximum CR 1/2");
	await expect(panel).toContainText("no flying speed");
	const ownMax = Number((await page.locator(".hp-box .value").textContent()).split("/")[1]);

	await panel.getByRole("button", {name: "Assume a form..."}).click();
	const dialog = page.locator(".modal");
	await expect(dialog.getByRole("row", {name: /Mock Wolf/})).toBeVisible();
	await expect(dialog.getByRole("row", {name: /Mock Crocodile/})).toBeVisible();
	await expect(dialog.getByRole("row", {name: /Mock Eagle/})).toHaveCount(0);
	await expect(dialog.getByRole("row", {name: /Mock Bear/})).toHaveCount(0);
	await dialog.getByLabel("Show all monsters").check();
	await dialog.getByRole("searchbox").fill("eagle");
	await expect(dialog.getByRole("row", {name: /Mock Eagle/})).toContainText("flying speed");
	await dialog.getByLabel("Show all monsters").uncheck();
	await dialog.getByRole("searchbox").fill("wolf");
	await dialog.getByRole("row", {name: /Mock Wolf/}).getByRole("button", {name: "Select"}).click();
	await dialog.getByRole("button", {name: "Assume form"}).click();

	await expect(page.getByTestId("form-hp")).toContainText("11 / 11");
	await expect(page.locator(".stat", {hasText: "Armor Class"}).locator(".value")).toHaveText("13");
	await expect(panel).toContainText("Bite");
	await page.fill("input[aria-label='Damage / heal']", "4");
	await page.getByTestId("form-hp-box").getByRole("button", {name: "Damage"}).click();
	await expect(page.getByTestId("form-hp")).toContainText("7 / 11");
	await page.fill("input[aria-label='Damage / heal']", "10");
	await page.getByTestId("form-hp-box").getByRole("button", {name: "Damage"}).click();
	// 10 damage: 7 end the form, 3 carry over to the own hit points.
	await expect(page.getByTestId("form-hp-box")).toHaveCount(0);
	await expect(page.locator(".hp-box .value")).toContainText(`${ownMax - 3} `);
	await expect(panel.getByRole("button", {name: "Assume a form..."})).toBeVisible();

	await panel.getByRole("button", {name: "Assume a form..."}).click();
	await page.locator(".modal").getByRole("searchbox").fill("rat");
	await page.locator(".modal").getByRole("row", {name: /Mock Rat/}).getByRole("button", {name: "Select"}).click();
	await page.locator(".modal").getByRole("button", {name: "Assume form"}).click();
	await expect(page.getByTestId("form-hp")).toContainText("2 / 2");
	await page.getByTestId("ws-revert").click();
	await expect(page.getByTestId("form-hp-box")).toHaveCount(0);
	await expect(page.locator(".hp-box .value")).toContainText(`${ownMax - 3} `);
});

test("companions: add from the monster list, hit points, full entry, and they stay after a reload", async () => {
	await page.getByRole("tab", {name: "Companions"}).click();
	await page.getByRole("searchbox", {name: "Search monsters..."}).fill("raven");
	await page.locator("li", {hasText: "Mock Raven"}).getByRole("button", {name: "Add"}).click();
	const card = page.getByTestId("companion-card");
	await expect(card).toHaveCount(1);
	await expect(card.getByTestId("companion-hp")).toHaveText("1");
	await expect(card).toContainText("Beak");
	await card.getByLabel("Name of the companion").fill("Poe");
	await card.getByLabel("Damage / heal: Poe").fill("1");
	await card.getByRole("button", {name: "Damage"}).click();
	await expect(card.getByTestId("companion-hp")).toHaveText("0");
	await card.getByRole("button", {name: "Full entry"}).click();
	await expect(page.locator(".modal")).toContainText("Mock Raven");
	await expect(page.locator(".modal")).toContainText("Sharp Nose");
	await page.locator(".modal .modal__close").click();
	await page.waitForTimeout(1500); // the sheet saves after a short delay
	await page.reload();
	await page.getByRole("tab", {name: "Companions"}).click();
	await expect(page.getByTestId("companion-card").getByLabel("Name of the companion")).toHaveValue("Poe");
	await expect(page.getByTestId("companion-hp")).toHaveText("0");
});

test("print view renders", async () => {
	await page.goto("/#/");
	await page.locator(".card", {hasText: "Ser Test"}).getByRole("button", {name: "Print"}).click();
	await expect(page.locator(".print .stats__name").first()).toContainText("Ser Test");
});

test("mobile: pages fit a phone screen", async () => {
	await page.setViewportSize({width: 390, height: 844});
	const noSideScroll = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
	await page.goto("/#/");
	await expect(page.getByText("Your characters")).toBeVisible();
	await noSideScroll();
	await page.locator(".card", {hasText: "Ser Test"}).getByRole("button", {name: "Sheet"}).click();
	await expect(page.locator(".sheet-name")).toHaveText("Ser Test");
	await noSideScroll();
	await page.getByRole("tab", {name: "Inventory"}).click();
	await noSideScroll();
	await page.goto("/#/");
	await page.locator(".card", {hasText: "Spellbook"}).getByRole("button", {name: "Build"}).click();
	await page.locator(".steps a", {hasText: "Spells"}).click();
	await expect(page.locator(".flist").first()).toBeVisible();
	await noSideScroll();
	await expect(page.locator(".action-bar")).toBeInViewport();
	await expect(page.locator(".preview-fold")).toBeVisible();
	await page.screenshot({path: "test-results/mobile-spells.png", fullPage: false});
	await page.setViewportSize({width: 1280, height: 720});
});

test("admin: block an entry for the whole server", async () => {
	await page.goto("/#/admin");
	const panel = page.locator(".panel", {hasText: "Content for the whole server"});
	await expect(panel).toBeVisible();
	await panel.getByPlaceholder("Search entries").fill("Practice Spell B");
	await panel.locator("li", {hasText: "Practice Spell B"}).getByRole("button", {name: "Block"}).click();
	await panel.getByRole("button", {name: "Save"}).click();
	await expect(page.getByText("Saved. The data is being rebuilt.")).toBeVisible();
	// After the rebuild, the spell is gone from the lists.
	await page.waitForTimeout(4000);
	await page.goto("/#/");
	await page.reload();
	await page.locator(".card", {hasText: "Spellbook"}).getByRole("button", {name: "Build"}).click();
	await page.locator(".steps a", {hasText: "Spells"}).click();
	const list = page.locator(".flist").first();
	await list.getByRole("searchbox").fill("Practice Spell");
	await expect(list.locator(".flist__table tbody tr")).toHaveCount(9);
	await expect(list.locator(".flist__table tbody tr", {hasText: "Practice Spell B"})).toHaveCount(0);
});
