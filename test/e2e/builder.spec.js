// The builder: decisions, equipment and level-up.
import {expect, test} from "@playwright/test";
import {chip, flow, importCharacter, listRow, openList, page, pickFromList, saved, selectMarked, startBuilder} from "../helpers/flows.mjs";
import {DEVICES, shoot} from "../helpers/shots.mjs";

flow();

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
	await expect(page.getByTestId("level-changes")).toContainText(/Hit points: \d+ → \d+/);
	// The fighter can replace the fighting style. A replacement that is only begun holds the level back.
	const swap = page.getByTestId("level-swap");
	await expect(swap).toHaveCount(1);
	await swap.getByRole("combobox").first().selectOption({index: 1});
	await expect(page.locator(".btn-primary", {hasText: "Level up"})).toBeDisabled();
	const style = await swap.getByRole("combobox").nth(1).locator("option").nth(1).textContent();
	await swap.getByRole("combobox").nth(1).selectOption({index: 1});
	// A new class names what it needs, also before it is chosen.
	await expect(page.locator("select option", {hasText: "Wizard (TST) — INT 13"})).toHaveCount(1);
	await page.locator(".btn-primary", {hasText: "Level up"}).click();
	const box = page.locator(".choice").first();
	await expect(box).toBeVisible();
	const before = await page.locator(".choice").count();
	await box.locator("select").first().selectOption({label: "Ability Score Improvement (TST)"});
	// The box stays (it is no longer marked as open), and the feat's own decision is added.
	await expect(page.locator(".choice").first()).toBeVisible();
	await expect(page.locator(".choice").first().locator("select").first()).toHaveValue(/ability score improvement/i);
	expect(await page.locator(".choice").count()).toBeGreaterThanOrEqual(before);
	await page.getByRole("button", {name: "Done"}).click();
	await page.getByRole("tab", {name: "Features"}).click();
	await expect(page.locator("details.feature .name", {hasText: style.replace(/ \(.*/, "")}).first()).toBeVisible();
});

test("level-up: the hit points grow as much as the maximum, also through a decision of the new level", async () => {
	const headers = {"Content-Type": "application/json", "X-Requested-With": "ledger"};
	const data = {
		name: "Hurt Hero", ruleset: "2024", abilities: {method: "manual", base: {str: 15, dex: 13, con: 14, int: 8, wis: 12, cha: 10}},
		levels: [1, 2, 3].map(() => ({class: "fighter|tst", hp: null})), state: {hp: {current: 5, temp: 0}},
	};
	const {character: {id}} = await (await page.request.post("/api/characters", {headers, data: {data, summary: {}}})).json();
	const hitPoints = async () => (await (await page.request.get(`/api/characters/${id}`)).json()).character.data.state.hp.current;
	await page.goto(`/#/c/${id}/levelup`);
	await page.locator(".btn-primary", {hasText: "Level up"}).click();
	await expect.poll(hitPoints).toBe(5 + 8);
	const box = page.getByTestId("levelup-new").locator(".choice");
	await box.first().locator("select").first().selectOption({label: "Ability Score Improvement (TST)"});
	// Two more in Constitution are one hit point more for each of the four levels.
	const increase = box.filter({hasText: "Ability score increases"});
	await increase.getByRole("button", {name: "1× +2"}).click();
	await increase.getByRole("button", {name: "CON"}).click();
	await expect.poll(hitPoints).toBe(5 + 8 + 4);
});

test("level-up: the decisions of the new level stand apart from the older open ones", async () => {
	await page.goto("/#/");
	// A fighter of level 3 with nothing chosen, so that several decisions are open already.
	const id = await page.evaluate(async () => {
		const data = {name: "Late Chooser", ruleset: "2024", abilities: {method: "manual", base: {str: 15, dex: 13, con: 14, int: 8, wis: 12, cha: 10}}, levels: [1, 2, 3].map(() => ({class: "fighter|tst", hp: null}))};
		const res = await fetch("/api/characters", {method: "POST", headers: {"Content-Type": "application/json", "X-Requested-With": "ledger"}, body: JSON.stringify({data, summary: {}})});
		return (await res.json()).character.id;
	});
	await page.goto(`/#/c/${id}/levelup`);
	await page.locator(".btn-primary", {hasText: "Level up"}).click();
	const fresh = page.getByTestId("levelup-new");
	const older = page.getByTestId("levelup-older");
	// Level 4 brings the Ability Score Improvement. The older decisions wait in a closed part below it.
	await expect(fresh.locator(".choice").first().locator("select").first()).toBeVisible();
	const newCount = await fresh.locator(".choice").count();
	await expect(older.locator("> summary")).toContainText(/^Still open from before \(\d+\)$/);
	await expect(older).not.toHaveAttribute("open", /.*/);
	await expect(older.locator(".choice").first()).toBeHidden();
	await older.locator("> summary").click();
	await expect(older.locator(".choice").first()).toBeVisible();
	await expect(older).toContainText("Skills");
	await expect(fresh).not.toContainText("Fighter 1");
	// A choice made here brings its own decision into the same part, and a reload keeps the two parts.
	await fresh.locator(".choice").first().locator("select").first().selectOption({label: "Ability Score Improvement (TST)"});
	await expect.poll(() => fresh.locator(".choice").count()).toBeGreaterThanOrEqual(newCount);
	await saved();
	await page.reload();
	await expect(fresh.locator(".choice").first()).toBeVisible();
	await expect(older.locator("> summary")).toBeVisible();
	await page.screenshot({path: "test-results/levelup-split.png", fullPage: true});
	await page.getByRole("button", {name: "Done"}).click();
	await page.evaluate(async c => fetch(`/api/characters/${c}`, {method: "DELETE", headers: {"X-Requested-With": "ledger"}}), id);
	await page.goto("/#/");
});

test("abilities: own roll formula, and the class suggestion closes the step", async () => {
	await page.goto("/#/new");
	await page.fill("#nc-name", "Roller");
	await page.getByRole("button", {name: "Create", exact: true}).click();
	await listRow("Fighter").click();
	await selectMarked();
	await page.locator(".steps a", {hasText: "Ability Scores"}).click();
	await page.getByRole("button", {name: "Roll dice"}).click();
	await expect(page.locator(".steps a", {hasText: "Ability Scores"}).locator(".badge-open")).toBeVisible();
	await page.getByLabel("Dice per score").fill("2d6+6");
	// The field and its button are on one line.
	const middle = async locator => {
		const box = await locator.boundingBox();
		return box.y + box.height / 2;
	};
	expect(Math.abs(await middle(page.getByLabel("Dice per score")) - await middle(page.getByRole("button", {name: "Roll all six"})))).toBeLessThan(1);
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
	await startBuilder("Backgrounds");
	await page.locator(".steps a", {hasText: "Background"}).click();
	await expect(page.locator(".ld__row").first()).toContainText("Custom Background");
	await page.locator(".ld__row").first().click();
	const detail = page.locator(".ld__detail");
	await expect(detail).toContainText("2 skills of your choice");
	await expect(detail).toContainText("1 tool of your choice");
	// A name that ends with a colon gets no period behind it.
	await expect(detail).toContainText("Ability Scores: Choose three abilities");
	await selectMarked();
	await expect(page.getByLabel("Name of your background")).toBeVisible();
	await page.getByLabel("Name of your background").fill("Monster Hunter");
	await expect(page.locator(".builder > .preview")).toContainText("Monster Hunter");
});

test("builder list: a header names the columns, and the details say which class is a variant", async () => {
	await startBuilder("Columns");
	const head = page.locator(".ld__head");
	await expect(head).toHaveText("NameHit DieSource");
	const row = listRow("Brawler");
	await expect(row).not.toContainText("variant");
	await expect(row.locator(".ld__value")).toHaveText("d10");
	// Each label ends where the values of its column end.
	for (const column of [".ld__value", ".src-badge"]) {
		const right = el => el.evaluate(node => Math.round(node.getBoundingClientRect().right));
		expect(await right(head.locator(column))).toBe(await right(row.locator(column)));
	}
	await row.click();
	await expect(page.locator(".ld__detail")).toContainText("Variant ofFighter");
	await page.locator(".steps a", {hasText: "Background"}).click();
	await expect(head).toHaveText("NameSource");
});

test("builder list: a name stays on one line, and the note beside it is cut first", async () => {
	// A small laptop: the list has its smallest width, 260 px.
	const before = page.viewportSize();
	await page.setViewportSize({width: 1170, height: 800});
	await startBuilder("Narrow list");
	await page.locator(".steps a", {hasText: "Background"}).click();
	const row = listRow("Custom Background");
	const lines = await row.locator(".ld__name").evaluate(name => Math.round(name.offsetHeight / parseFloat(getComputedStyle(name).lineHeight)));
	expect(lines).toBe(1);
	const cut = await row.locator(".ld__meta").evaluate(meta => meta.scrollWidth > meta.clientWidth);
	expect(cut).toBe(true);
	await page.setViewportSize(before);
});

test("builder: a chosen tool shows what it does, with a button for the full entry", async () => {
	await startBuilder("Tooler");
	await pickFromList("Fighter");
	await page.locator(".steps a", {hasText: "Background"}).click();
	await pickFromList("Sentinel");
	// The way to increase the ability scores and the abilities share one box.
	const box = page.locator("[data-choice^='bg:ability']");
	await expect(box).toHaveCount(1);
	await chip(box, "+2/+1").click();
	await expect(box).toHaveCount(1);
	await expect(box.locator("select")).toHaveCount(2);
	await chip(box, "+1/+1/+1").click();
	await expect(box).toContainText("+1 Strength, +1 Constitution, +1 Wisdom");
	await expect(box.locator("select")).toHaveCount(0);
	await expect(box.getByText("Open", {exact: true})).toHaveCount(0);
	const tool = page.locator(".choice[data-choice='bg:tool:0']");
	await expect(tool).toBeVisible();
	await chip(tool, "Test Dice Set").click();
	await expect(tool.locator(".choice__options")).toContainText("dice for games of chance");
	await tool.getByRole("button", {name: "Details: Test Dice Set"}).click();
	await expect(page.getByRole("dialog")).toContainText("dice for games of chance");
	await page.keyboard.press("Escape");
	await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("languages: those of a homebrew world have a part of their own", async () => {
	await page.route("**/api/data/compendium", async route => {
		const response = await route.fetch();
		const bundle = await response.json();
		bundle.sources.push({id: "MOSSBOOK", name: "Book of Moss", group: "homebrew", edition: "2024"});
		bundle.sources.push({id: "SKYBOOK", name: "Book of Sky", group: "core", edition: "2024"});
		bundle.language.push({name: "Moss Speech", source: "MOSSBOOK", type: "standard"}, {name: "Sky Sign", source: "SKYBOOK", type: "standard"});
		await route.fulfill({response, json: bundle});
	});
	await page.goto("/#/new");
	await page.reload();
	await startBuilder("Linguist");
	await page.locator(".steps a", {hasText: "Background"}).click();
	await pickFromList("Sentinel");
	const box = page.locator("[data-choice='origin:languages']");
	await expect(chip(box.getByRole("group", {name: "Standard languages"}), "Elvish")).toBeVisible();
	await expect(box.getByRole("button", {name: "Common", exact: false}).first()).toBeDisabled();
	await expect(box).toContainText("Your character already has: Common (every character)");
	const homebrew = box.getByRole("group", {name: "Homebrew languages"});
	await expect(box.locator(".choice__group", {hasText: "Homebrew languages"}).locator(".src-badge")).toHaveAttribute("title", "Book of Moss");
	await expect(homebrew.getByRole("button")).toHaveText(["Moss Speech"]);
	// A part with more than one book has no book in its label. Each of its languages names its own book.
	const standard = box.getByRole("group", {name: "Standard languages"});
	await expect(box.locator(".choice__group", {hasText: "Standard languages"}).locator(".src-badge")).toHaveCount(0);
	await expect(standard.locator(".src-badge")).toHaveCount(await standard.locator(".chip:not(.chip--granted)").count());
	await expect(chip(standard, "Sky Sign").locator(".src-badge")).toHaveAttribute("title", "Book of Sky");
	// A part of one book names it in its label only.
	await expect(homebrew.locator(".src-badge")).toHaveCount(0);
	await chip(homebrew, "Moss Speech").click();
	await expect(chip(box, "Moss Speech")).toHaveAttribute("aria-pressed", "true");
	await page.unroute("**/api/data/compendium");
	await page.reload();
});

test("builder details: the name field keeps the focus while the player types", async () => {
	await page.goto("/#/new");
	await page.fill("#nc-name", "Typist");
	await page.getByRole("button", {name: "Create", exact: true}).click();
	await listRow("Wizard").click();
	await selectMarked();
	await page.locator(".steps a", {hasText: "Details"}).click();
	const name = page.locator("#d-name");
	await name.fill("");
	const text = "Aethelstan Ironwood the Third";
	await name.pressSequentially(text, {delay: 0});
	await expect(name).toHaveValue(text);
	await expect(name).toBeFocused();
	// The same holds for the other text fields of the step.
	const age = page.locator("#d-age");
	await age.pressSequentially("1234567890", {delay: 0});
	await expect(age).toHaveValue("1234567890");
	await expect(age).toBeFocused();
});

test("guided builder shows steps and open decisions", async () => {
	await page.goto("/#/new");
	await page.fill("#nc-name", "Guided");
	await page.getByRole("button", {name: "Create", exact: true}).click();
	await expect(page.locator(".steps")).toBeVisible();
	// "Next" does not drop a class that is only highlighted.
	const next = page.locator(".action-bar").getByRole("button", {name: /Next/});
	await listRow("Wizard").click();
	// The bar says at once that a click in the list only shows the class, and it has the button to select it.
	await expect(page.getByTestId("not-selected")).toHaveText("Wizard is not selected yet.Compare");
	await expect(page.locator(".btn-open")).toHaveCount(0);
	// "Select" has the place of "Next". A double click selects, and does not go on.
	const select = page.locator(".action-bar").getByRole("button", {name: "Select Wizard"});
	await expect(next).toHaveCount(0);
	await select.dblclick();
	await expect(page.locator(".builder > .preview")).toContainText("Wizard 1");
	await expect(page.getByTestId("not-selected")).toHaveCount(0);
	await expect(next).toBeVisible();
	await expect(page.locator(".action-bar__hint")).toHaveCount(0);
	// With a selected class, "Keep" closes the list, and "Next" is there again.
	await page.getByRole("button", {name: "Change", exact: true}).click();
	await listRow("Brawler").click();
	await expect(next).toHaveCount(0);
	await page.locator(".action-bar").getByRole("button", {name: "Keep Wizard"}).click();
	await expect(page.locator(".chosen-summary")).toContainText("Wizard");
	await expect(next).toBeVisible();
	await expect(page.locator(".builder > .preview")).toContainText("Wizard 1");
	await expect(page).toHaveURL(/build\/class/);
	// The skills of the class are still open, so "Next" shows them first.
	await next.click();
	await expect(page.locator(".action-bar__hint")).toContainText("Decisions are still open");
	await page.locator(".steps a", {hasText: "Review"}).click();
	await expect(page.getByText(/decisions are still open/)).toBeVisible();
	await expect(page.locator(".checklist")).toContainText("Equipment: the starting equipment is not added");
	await expect(page.getByRole("button", {name: "Open character sheet"})).toHaveCount(1);
	await page.getByRole("button", {name: /Fill all open decisions randomly/}).click();
	await expect(page.getByText("Everything is decided")).toBeVisible({timeout: 10_000});
	await expect(page.locator(".steps .badge-open")).toHaveCount(0);
	// The step shows the finished character, and each part leads back to its step.
	const overview = page.getByTestId("review-overview");
	await expect(overview.locator(".review__numbers")).toContainText("Hit Points");
	await expect(overview.locator(".review__numbers")).toContainText("Armor Class");
	await expect(overview.locator(".review__abilities .ability-box")).toHaveCount(6);
	await expect(overview.locator(".review__steps")).toContainText("Wizard 1");
	await expect(page.locator(".preview:visible")).toHaveCount(0);
	for (const [name, device] of Object.entries(DEVICES)) {
		await page.setViewportSize(device);
		expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), name).toBeLessThanOrEqual(0);
		await overview.scrollIntoViewIfNeeded();
		await shoot(page, `review-${name}`);
	}
	await page.setViewportSize(DEVICES.computer);
	await overview.getByRole("link", {name: "Class"}).click();
	await expect(page).toHaveURL(/build\/class$/);
	// The random equipment is starting equipment: the step offers to replace it, not to add more.
	await page.locator(".steps a", {hasText: "Equipment"}).click();
	await expect(page.getByTestId("equipment-count")).not.toHaveText("0 items");
	await expect(page.getByRole("button", {name: "Replace starting equipment"})).toBeVisible();
	// After a change on an earlier step, "Finish" opens the sheet without a walk through the other steps.
	await page.locator(".steps a", {hasText: "Class"}).click();
	await page.locator(".action-bar").getByRole("button", {name: "Finish", exact: true}).click();
	await expect(page).toHaveURL(/\/sheet$/);
});

test("builder: the button for the end of the way shows the open decisions first", async () => {
	await page.goto("/#/new");
	await page.fill("#nc-name", "Finisher");
	await page.getByRole("button", {name: "Create", exact: true}).click();
	// The button says where it leads. "Finish" comes when nothing is open.
	await expect(page.locator(".action-bar").getByRole("button", {name: "Finish", exact: true})).toHaveCount(0);
	await page.locator(".action-bar").getByRole("button", {name: "Review", exact: true}).click();
	await expect(page).toHaveURL(/build\/review$/);
	await expect(page.getByText(/decisions are still open/)).toBeVisible();
	await expect(page.locator(".action-bar").getByRole("button", {name: "Review", exact: true})).toHaveCount(0);
});

test("builder: after a pick the list folds away, and open decisions are easy to find", async () => {
	await page.goto("/#/new");
	await page.fill("#nc-name", "Pathfinder");
	await page.getByRole("button", {name: "Create", exact: true}).click();
	await listRow("Fighter").click();
	await selectMarked();
	await expect(page.locator(".chosen-summary")).toContainText("Fighter");
	await expect(page.locator(".ld")).toHaveCount(0);
	await expect(page.locator(".choice.missing").first()).toContainText("Open");
	// The bottom bar shows the open decisions; "Next" shows them first, a second click goes on.
	await expect(page.locator(".action-bar .btn-open")).toContainText("to do");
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
	await page.getByRole("button", {name: "Keep Fighter"}).first().click();
	await expect(page.locator(".chosen-summary")).toBeVisible();
});

test("builder: the start level adds all levels at once, and their decisions open", async () => {
	await startBuilder("High Start");
	await pickFromList("Fighter");
	const level = page.getByLabel("Level of Fighter");
	await expect(level).toHaveValue("1");
	await expect(page.locator(".choice[data-choice='L4:asi']")).toHaveCount(0);
	await level.selectOption("5");
	await expect(page.locator(".builder__levels")).toContainText("5 of 20");
	await expect(page.locator(".choice[data-choice='L4:asi']")).toBeVisible();
	await expect(page.getByRole("button", {name: "Remove Fighter"})).toHaveCount(0);
	await level.selectOption("3");
	await expect(page.locator(".choice[data-choice='L4:asi']")).toHaveCount(0);
	// The level is saved with the character.
	await saved();
	await page.reload();
	await expect(page.getByLabel("Level of Fighter")).toHaveValue("3");
});

test("builder: several classes with their own levels, and the answers move when a class goes", async () => {
	await startBuilder("Two Paths");
	await pickFromList("Fighter");
	const add = page.getByLabel("Add a class (multiclass)");
	const answers = async () => (await saved(), page.evaluate(async () => {
		const id = /\/c\/([^/]+)/.exec(location.hash)[1];
		return (await (await fetch(`/api/characters/${id}`)).json()).character.data;
	}));
	await add.selectOption("wizard|tst");
	await expect(page.getByTestId("multiclass-warning").first()).toContainText("Multiclass requirements for");
	await page.getByLabel("Level of Wizard").selectOption("2");
	await page.getByLabel("Level of Fighter").selectOption("4");
	await expect(page.locator(".builder__levels")).toContainText("6 of 20");
	await page.locator(".choice[data-choice='L6:asi'] select").first().selectOption({label: "Tough (TST)"});
	await page.locator(".builder__levels summary").click();
	await page.getByLabel("Hit points of level 6").selectOption("9");
	await page.getByRole("button", {name: "Remove Wizard"}).click();
	await expect(page.locator(".builder__levels")).toContainText("4 of 20");
	await expect(page.locator(".choice[data-choice='L4:asi'] select").first()).toHaveValue("tough|tst");
	const {levels, choices} = await answers();
	expect(levels.map(l => l.hp)).toEqual([null, null, null, 9]);
	expect(Object.keys(choices)).not.toContain("L6:asi");
});

test("level-up: an own roll counts, and the main button is in view on a phone too", async () => {
	await startBuilder("Dice Roller");
	await pickFromList("Fighter");
	const size = page.viewportSize();
	await page.setViewportSize({width: 390, height: 844});
	await page.goto(page.url().replace(/build.*/, "levelup"));
	const main = page.locator(".btn-primary", {hasText: "Level up"});
	await expect(main).toBeInViewport({ratio: 1});
	const roll = page.getByLabel("Own roll");
	await roll.fill("11");
	await expect(main).toBeDisabled();
	await expect(page.getByText("The die shows 1 to 10.")).toBeVisible();
	await roll.fill("9");
	await expect(page.getByTestId("level-changes")).toContainText(/Hit points: \d+ → \d+/);
	await main.click();
	await expect(page.getByRole("button", {name: "Done"})).toBeInViewport({ratio: 1});
	await page.setViewportSize(size);
	await page.getByRole("button", {name: "Done"}).click();
	await page.goto(page.url().replace(/sheet.*/, "build/class"));
	await page.locator(".builder__levels summary").click();
	await expect(page.getByLabel("Hit points of level 2")).toHaveValue("9");
});

test("level-up: the rule stands beside the decision on a wide screen, and folded at it on a phone", async () => {
	await startBuilder("Rule Reader");
	await pickFromList("Fighter");
	await page.getByLabel("Level of Fighter").selectOption("3");
	const size = page.viewportSize();
	await page.setViewportSize({width: 1280, height: 800});
	await page.goto(page.url().replace(/build.*/, "levelup"));
	await page.locator(".btn-primary", {hasText: "Level up"}).click();
	const column = page.getByTestId("levelup-rules");
	await expect(column.getByRole("heading", {name: "Rule: Ability Score Improvement"})).toBeVisible();
	const fold = page.locator(".choice[data-choice='L4:asi'] .choice__rule");
	await expect(fold).toBeHidden();
	await page.setViewportSize({width: 390, height: 844});
	await expect(column).toBeHidden();
	await fold.locator("summary").click();
	await expect(fold.locator(".body")).toBeVisible();
	await page.setViewportSize(size);
});

const skillChoice = () => page.locator(".choice[data-choice='L1:class:skill:0']");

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
	await selectMarked();
	await page.locator(".steps a", {hasText: "Equipment"}).click();
	await expect(page.getByText("No equipment yet")).toBeVisible();
	await page.getByLabel("Arcane Focus").selectOption({label: "Test Wand"});
	// The button has the place of "Next" until the equipment is there. A double click does not go on.
	const bar = page.locator(".action-bar");
	await expect(bar.getByRole("button", {name: /Next/})).toHaveCount(0);
	const box = await bar.getByRole("button", {name: "Add starting equipment"}).boundingBox();
	const spot = [box.x + 40, box.y + box.height / 2];
	await page.mouse.click(...spot);
	await expect(page.getByText("No equipment yet")).toHaveCount(0);
	// The bar is narrower now, so another button can be at this place. The bar changes a moment after the page.
	await expect.poll(() => page.evaluate(([x, y]) => document.elementFromPoint(x, y).closest("button")?.textContent, spot)).toBe("Review");
	await page.mouse.down({clickCount: 2});
	await page.mouse.up({clickCount: 2});
	await page.waitForTimeout(100); // time for a step that must not come
	await expect(page).toHaveURL(/build\/equipment/);
	await expect(bar.getByRole("button", {name: /Next/})).toBeVisible();
	await page.goto(page.url().replace(/\/build.*$/, "/sheet"));
	await page.getByRole("tab", {name: "Inventory"}).click();
	await expect(page.locator("table", {has: page.locator("th", {hasText: "Qty"})})).toContainText("Test Wand");
});

test("equipment: an item that the player did not name shows its field first", async () => {
	await page.goto("/#/new");
	await page.fill("#nc-name", "Unarmed");
	await page.selectOption("#nc-rules", "2014");
	await page.getByRole("button", {name: "Create", exact: true}).click();
	await listRow("Barbarian").click();
	await selectMarked();
	await page.locator(".steps a", {hasText: "Equipment"}).click();
	const bar = page.locator(".action-bar");
	const add = bar.getByRole("button", {name: "Add starting equipment"});
	const count = page.getByTestId("equipment-count");
	await page.locator(".builder__main").getByRole("button", {name: "Option b"}).click();
	const field = page.locator(".builder__main li select");
	// Also a double click only shows the field.
	await add.dblclick();
	await expect(bar).toContainText("One item is not chosen yet.");
	await expect(page.locator(".builder__main li.flash select")).toBeVisible();
	await expect(count).toHaveText("0 items");
	await field.selectOption({label: "Old Club"});
	await expect(bar).not.toContainText("One item is not chosen yet.");
	await add.click();
	await expect(count).toHaveText("2 items");
});

test("builder: the starting equipment replaces itself, and the shop follows it", async () => {
	await startBuilder("Gearhead");
	await pickFromList("Fighter");
	await page.locator(".steps a", {hasText: "Equipment"}).click();
	await page.getByRole("button", {name: "Add starting equipment"}).click();
	const count = page.getByTestId("equipment-count");
	await expect(count).not.toHaveText("0 items");
	const first = await count.textContent();
	await page.getByRole("button", {name: "Replace starting equipment"}).click();
	await expect(count).toHaveText(first);
	await page.getByRole("button", {name: "Open the shop"}).click();
	await expect(page.locator(".shop .flist__table tbody tr").first()).toBeVisible();
	// The builder has no money panel, so the shop brings its own coin fields.
	await expect(page.locator(".shop").getByLabel("Coins: GP")).toBeVisible();
});

test("builder: a species from a list of traits, and options from the game master", async () => {
	const headers = {"X-Requested-With": "ledger"};
	const trait = (name, text) => ({name, source: "KinBook", featureType: ["KIN"], entries: [text]});
	const optionalfeature = [
		trait("Quiet Feet", "You have proficiency in the Stealth skill."), trait("Stone Hide", "When you are not wearing armor, your AC is equal to 15 + your Dexterity modifier."), trait("Far Step", "Your Speed increases by 10 feet."),
		{name: "Ash Crown", source: "KinBook", featureType: ["ASH"], entries: ["You have resistance to fire damage."]},
	];
	const race = [{name: "Mirefolk", source: "KinBook", edition: "one", size: ["M"], speed: 30, entries: [
		{type: "inset", name: "Usual Mirefolk Traits", entries: [{type: "list", items: ["{@optfeature Quiet Feet|KinBook}", "{@optfeature Far Step|KinBook}"]}]},
		{type: "entries", name: "Trait Selection", entries: ["You can swap them for {@filter any of the traits|optionalfeatures|source=KinBook|feature type=KIN}, building your character around any two traits."]},
	]}];
	const json = JSON.stringify({_meta: {sources: [{json: "KinBook", abbreviation: "KIN", full: "Kin Book"}], edition: "one", optionalFeatureTypes: {KIN: "Kin Trait", ASH: "Ash Boon"}}, race, optionalfeature});
	const res = await page.request.post("/api/homebrew", {headers, data: {json, name: "Kin Book"}});
	expect(res.status()).toBe(201);
	const {id} = (await res.json()).homebrew;
	try {
		await expect.poll(async () => (await page.request.get(`/api/homebrew/${id}/findings`)).status()).toBe(200);
		await page.goto("/#/");
		await page.reload();
		await importCharacter({schema: 1, name: "Moss Kin", ruleset: "2024", species: {key: "mirefolk|kinbook"}, background: {key: "sentinel|tst"}, levels: [{class: "fighter|tst", hp: 10}]});
		const sheet = page.url();
		await page.goto(sheet.replace(/\/sheet.*$/, "/build/species"));
		const traits = page.locator(".choice[data-choice='species:traits']");
		await expect(traits).toContainText("0 / 2");
		await traits.getByRole("button", {name: "Take the usual traits"}).click();
		await expect(traits).toContainText("2 / 2");
		await expect(page.locator(".builder")).toContainText("40 ft.");
		await chip(traits, "Far Step ✕").click();
		await expect(traits.getByRole("button", {name: "Take the usual traits"})).toBeVisible();
		await chip(traits, "Stone Hide").click();
		await expect(traits).toContainText("2 / 2");

		await page.goto(sheet.replace(/\/sheet.*$/, "/build/spells"));
		const extras = page.getByTestId("extras");
		await openList("Boons, transformations and other options", extras);
		await chip(extras, "Ash Crown").click();
		await expect(chip(extras, "Ash Crown ✕")).toBeVisible();
		await saved();

		await page.goto(sheet);
		await page.reload();
		await page.getByRole("tab", {name: "Features"}).click();
		for (const name of ["Quiet Feet", "Stone Hide", "Ash Crown"]) await expect(page.getByText(name, {exact: true}).first()).toBeVisible();
		await expect(page.getByText("Usual Mirefolk Traits")).toHaveCount(0);
	} finally {
		await page.request.delete(`/api/homebrew/${id}`, {headers});
	}
});

test("builder: a sign at the options that need something else, and a note at the one that the player takes", async () => {
	const headers = {"X-Requested-With": "ledger"};
	const option = (name, prerequisite) => ({name, source: "HexBook", featureType: ["HEX"], prerequisite, entries: ["A trick."]});
	const json = JSON.stringify({
		_meta: {sources: [{json: "HexBook", abbreviation: "HEX", full: "Hex Book"}], edition: "one", optionalFeatureTypes: {HEX: "Hex"}},
		optionalfeature: [option("Pact of the Lantern"), option("Plain Trick"), option("Bright Trick", [{pact: "Lantern"}]), option("Late Trick", [{level: {level: 5, class: {name: "Hexer", source: "HexBook"}}}])],
		class: [{name: "Hexer", source: "HexBook", edition: "one", hd: {number: 1, faces: 8}, proficiency: ["wis", "cha"], startingProficiencies: {}, classFeatures: [], optionalfeatureProgression: [{name: "Tricks", featureType: ["HEX"], progression: {1: 2}}]}],
	});
	const res = await page.request.post("/api/homebrew", {headers, data: {json, name: "Hex Book"}});
	expect(res.status()).toBe(201);
	const {id} = (await res.json()).homebrew;
	try {
		await expect.poll(async () => (await page.request.get(`/api/homebrew/${id}/findings`)).status()).toBe(200);
		await page.goto("/#/");
		await page.reload();
		await importCharacter({schema: 1, name: "Hexa", ruleset: "2024", species: {key: "testling|tst"}, background: {key: "sentinel|tst"}, levels: [{class: "hexer|hexbook", hp: null}]});
		await page.goto(page.url().replace(/\/sheet.*$/, "/build/spells"));
		const tricks = page.locator(".choice", {hasText: "Tricks"});
		const signed = tricks.getByRole("button", {name: /Prerequisites not met/});
		await expect(signed).toHaveText([/Bright Trick/, /Late Trick/]);
		await tricks.getByRole("button", {name: /^Bright Trick/}).click();
		await expect(tricks).toContainText("You do not meet the prerequisites: Bright Trick (Pact of the Lantern).");
		await chip(tricks, "Pact of the Lantern").click();
		await expect(tricks).not.toContainText("You do not meet the prerequisites:");
		await expect(signed).toHaveText([/Late Trick/]);
	} finally {
		await page.request.delete(`/api/homebrew/${id}`, {headers});
	}
});

test("builder: on the step of the spells, the class comes first and only the first open list is unfolded", async () => {
	await page.goto("/#/");
	const species = {key: "oldling|ts1"};
	const choices = {"species:subrace": "oldling (high)|ts1"};
	await importCharacter({schema: 1, name: "Folded Lists", ruleset: "2024", species, choices, levels: [{class: "wizard|tst", hp: null}]});
	await page.goto(page.url().replace(/\/sheet.*$/, "/build/spells"));
	const boxes = page.locator(".builder__main > .choices > .choice");
	await expect(boxes.locator(".choice__label")).toHaveText([/^Cantrips/, /^Spellbook/, /^Prepared/, /^Cantrip from .*Oldling/]);
	const unfolded = boxes.locator(".choice__head button[aria-expanded=true]");
	await expect(unfolded).toHaveCount(1);
	await expect(boxes.first().locator(".choice__head button[aria-expanded=true]")).toBeVisible();
});

test("builder: on a phone, the current step is in the middle of the list of the steps", async () => {
	const before = page.viewportSize();
	await page.setViewportSize({width: 390, height: 844});
	try {
		await page.goto("/#/");
		await importCharacter({schema: 1, name: "Step List", ruleset: "2024", levels: [{class: "wizard|tst", hp: null}]});
		await page.goto(page.url().replace(/\/sheet.*$/, "/build/class"));
		for (const name of ["Equipment", "Spells", "Review", "Class"]) {
			const link = page.locator(".steps a", {hasText: name});
			await link.click();
			await expect(link).toHaveAttribute("aria-current", "step");
			// At the ends of the list, the step cannot reach the middle.
			await expect(link).toBeInViewport({ratio: 0.98}); // a part of a pixel can be outside
			const off = await link.evaluate(a => {
				const [step, list] = [a, a.parentElement].map(e => e.getBoundingClientRect());
				const {scrollLeft, scrollWidth, clientWidth} = a.parentElement;
				const atEnd = scrollLeft < 1 || scrollLeft + clientWidth > scrollWidth - 1;
				return atEnd ? 0 : Math.abs((step.left + step.right) / 2 - (list.left + list.right) / 2);
			});
			expect(off, name).toBeLessThan(2);
		}
	} finally {
		await page.setViewportSize(before);
	}
});

test("builder: \"Randomize\" asks before it replaces an own choice, and does not ask about its own result", async () => {
	await page.goto("/#/");
	await importCharacter({schema: 1, name: "Own Choice", ruleset: "2024", levels: [{class: "wizard|tst", hp: null}]});
	await page.goto(page.url().replace(/\/sheet.*$/, "/build/class"));
	const box = page.locator(".choice", {hasText: "Skills (choose 2)"});
	const chosen = box.locator("[aria-pressed=true]");
	const dice = box.getByRole("button", {name: "Randomize"});
	const dialog = page.getByRole("dialog");
	for (const name of ["Arcana", "History"]) await box.getByRole("button", {name, exact: true}).click();
	await dice.click();
	await expect(dialog).toContainText("This replaces your own choice in \"Skills (choose 2)\".");
	await dialog.getByRole("button", {name: "Cancel"}).click();
	await expect(chosen).toHaveText(["Arcana", "History"]);
	await dice.click();
	await dialog.getByRole("button", {name: "Randomize"}).click();
	await expect(dialog).toHaveCount(0);
	await dice.click();
	await expect(dialog).toHaveCount(0);
	await expect(chosen).toHaveCount(2);
});

test("builder: one click on \"Randomize\" answers the way to increase the ability scores and the abilities", async () => {
	await page.goto("/#/");
	await importCharacter({schema: 1, name: "One Click", ruleset: "2024", levels: [{class: "wizard|tst", hp: null}], background: {key: "sentinel|tst"}});
	await page.goto(page.url().replace(/\/sheet.*$/, "/build/background"));
	const box = page.locator("[data-choice^='bg:ability']");
	await expect(box).toHaveClass(/missing/);
	await box.getByRole("button", {name: "Randomize"}).click();
	await expect(box).toHaveCount(1);
	await expect(box).toHaveAttribute("data-choice", "bg:ability");
	await expect(box).not.toHaveClass(/missing/);
	// The answer came from the app, so the next click does not ask.
	await box.getByRole("button", {name: "Randomize"}).click();
	await expect(page.getByRole("dialog")).toHaveCount(0);
	await expect(box).not.toHaveClass(/missing/);
});

test("equipment: a weapon with several reload numbers is one entry, with the number beside it", async () => {
	await page.goto("/#/new");
	await page.fill("#nc-name", "Repeater");
	await page.selectOption("#nc-rules", "2014");
	await page.getByRole("button", {name: "Create", exact: true}).click();
	await pickFromList("Barbarian");
	await page.locator(".steps a", {hasText: "Equipment"}).click();
	await page.getByRole("button", {name: "Option B"}).click();
	const weapon = page.getByRole("combobox", {name: "simple weapon"});
	await expect(weapon.locator("option", {hasText: "Test Repeater"})).toHaveText(["Test Repeater"]);
	await expect(page.getByRole("combobox", {name: "Reload of Test Repeater"})).toHaveCount(0);
	await weapon.selectOption({label: "Test Repeater"});
	const reload = page.getByRole("combobox", {name: "Reload of Test Repeater"});
	await expect(reload).toHaveValue("test repeater (2)|ts1");
	await reload.selectOption({label: "Reload 3"});
	await expect(weapon).toHaveValue("test repeater (3)|ts1");
	for (const [name, device] of Object.entries(DEVICES)) {
		await page.setViewportSize(device);
		expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), name).toBeLessThanOrEqual(0);
		await reload.scrollIntoViewIfNeeded();
		await shoot(page, `equipment-reload-${name}`);
	}
	await page.setViewportSize(DEVICES.computer);
});

test("equipment: a long list of items opens the large window, with the rules of the character", async () => {
	await page.route("**/api/data/compendium", async route => {
		const response = await route.fetch();
		const bundle = await response.json();
		const club = (name, source, more) => ({name, source, type: "M", rarity: "none", weaponCategory: "simple", weapon: true, dmg1: "1d4", dmgType: "B", entries: [`The text of ${name}.`], ...more});
		for (let n = 1; n <= 12; ++n) bundle.baseitem.push(club(`Club ${n}`, "TS1", {edition: "classic"}));
		bundle.baseitem.push(club("Newer Club", "TST"));
		await route.fulfill({response, json: bundle});
	});
	await page.goto("/#/new");
	await page.reload();
	await page.fill("#nc-name", "Long List");
	await page.selectOption("#nc-rules", "2014");
	await page.getByRole("button", {name: "Create", exact: true}).click();
	await pickFromList("Barbarian");
	await page.locator(".steps a", {hasText: "Equipment"}).click();
	await page.getByRole("button", {name: "Option B"}).click();
	const open = page.getByRole("button", {name: /^simple weapon: /});
	await expect(open).toHaveText("Pick an item");
	await expect(page.getByRole("combobox", {name: "simple weapon"})).toHaveCount(0);
	await open.click();
	const window = page.getByRole("dialog", {name: "Pick: simple weapon"});
	await window.getByRole("searchbox").fill("Club");
	await expect(window.getByRole("row", {name: /Club 7/})).toBeVisible();
	// The 2024 rules come after a click, as in the other lists.
	await expect(window.getByRole("row", {name: /Newer Club/})).toHaveCount(0);
	await expect(window.getByTestId("rules-hint")).toBeVisible();
	await window.getByRole("searchbox").fill("Repeater");
	await window.getByRole("row", {name: /Test Repeater/}).getByRole("button", {name: "Select"}).click();
	await expect(window).toHaveCount(0);
	await expect(open).toHaveText("Test Repeater");
	const reload = page.getByRole("combobox", {name: "Reload of Test Repeater"});
	await reload.selectOption({label: "Reload 3"});
	await shoot(page, "equipment-picked-computer");
	await page.setViewportSize(DEVICES.phone);
	await shoot(page, "equipment-picked-phone");
	await page.setViewportSize(DEVICES.computer);
	await open.click();
	await window.getByRole("searchbox").fill("Repeater");
	await expect(window.getByRole("button", {name: "Selected"})).toHaveCount(1);
	for (const [name, device] of Object.entries(DEVICES)) {
		await page.setViewportSize(device);
		await expect(window.getByRole("button", {name: "Selected"})).toBeInViewport();
		expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), name).toBeLessThanOrEqual(0);
		await shoot(page, `equipment-window-${name}`);
	}
	await page.setViewportSize(DEVICES.computer);
	await page.keyboard.press("Escape");
	await expect(window).toHaveCount(0);
	await page.unroute("**/api/data/compendium");
});

test("2014 custom background: the kind comes first, and a long list of features has search and filters", async () => {
	await page.route("**/api/data/compendium", async route => {
		const response = await route.fetch();
		const bundle = await response.json();
		bundle.background.push({name: "Custom Background", source: "PHB", edition: "classic", skillProficiencies: [{any: 2}], entries: ["Invented."]});
		const feature = name => ({type: "entries", name: `Feature: ${name}`, entries: ["Invented."]});
		for (let n = 1; n <= 14; ++n) {
			bundle.background.push({name: `Past ${n}`, source: "TS1", edition: "classic", entries: [feature(`Knack ${n}`)]});
		}
		bundle.item.push({name: "Old Lute", source: "TS1", edition: "classic", type: "INS", rarity: "none", entries: ["A lute for old songs."]});
		await route.fulfill({response, json: bundle});
	});
	await page.goto("/#/new");
	await page.reload();
	await page.fill("#nc-name", "Two Steps");
	await page.selectOption("#nc-rules", "2014");
	await page.getByRole("button", {name: "Create", exact: true}).click();
	await page.locator(".steps a", {hasText: "Background"}).click();
	await pickFromList("Custom Background");

	const mixed = page.locator("[data-choice='bg:stl:0']");
	await expect(mixed).toContainText("Tools or languages (choose 2)");
	const kind = mixed.getByLabel(/2: type$/);
	const value = mixed.getByLabel("Tools or languages (choose 2) 2", {exact: true});
	await expect(kind.locator("option")).toHaveText(["Type", "Tool", "Language"]);
	await expect(value).toBeDisabled();
	// The second slot stays the second one while the first is empty.
	await kind.selectOption("tool");
	await value.selectOption({label: "Old Lute"});
	await expect(value).toHaveValue("tool:old lute");
	await expect(mixed.locator(".choice__options")).toContainText("A lute for old songs.");
	await expect(mixed.getByText("Open", {exact: true})).toBeVisible();
	await mixed.getByLabel(/1: type$/).selectOption("language");
	await mixed.getByLabel("Tools or languages (choose 2) 1", {exact: true}).selectOption({index: 1});
	await expect(mixed.getByText("Open", {exact: true})).toHaveCount(0);
	// Another kind empties the slot.
	await kind.selectOption("language");
	await expect(value).toHaveValue("");
	await expect(mixed.getByText("Open", {exact: true})).toBeVisible();

	const features = page.locator("[data-choice='bg:featureFrom']");
	await features.getByRole("searchbox").fill("Knack 7");
	const row = features.getByRole("row", {name: /Knack 7/});
	await expect(row).toContainText("Past 7");
	await row.getByRole("button", {name: "Select"}).click();
	await expect(features.locator(".chip")).toContainText("Knack 7 (Past 7)");
});
