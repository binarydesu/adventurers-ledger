// The lists of the app: filters, search and the choice of an entry.
import {newCharacter} from "../../shared/character.js";
import {expect, test} from "@playwright/test";
import {chooseCharacterFile} from "../helpers/character-file.mjs";
import {doneButton, filterButton, flow, groupChip, listRow, openList, page, selectMarked} from "../helpers/flows.mjs";

flow({hero: true});

test("species: one decision for the variant, large pictures, and a comparison", async ({browser}) => {
	const context = await browser.newContext({storageState: await page.context().storageState()});
	const p = await context.newPage();
	await p.goto("/#/new");
	await chooseCharacterFile(p, {name: "c.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(newCharacter({ruleset: "2024", name: "Fork Test"})))});
	await expect(p.locator(".sheet-name")).toHaveText("Fork Test");
	await p.goto(`/#/c/${new URL(p.url()).hash.split("/")[2]}/build/species`);
	const list = p.getByRole("listbox");
	await expect(list.getByRole("option", {name: /Forkling/})).toHaveCount(1);
	await list.getByRole("option", {name: /Forkling/}).click();
	await expect(p.locator(".ld__detail .picture--large .picture__open img")).toBeVisible();
	await expect(p.locator(".picture__more button")).toHaveCount(2);
	// Pictures of different shapes have the same room, so a change of the picture does not move the page.
	const room = p.locator(".ld__detail .picture--large .picture__open");
	const before = await room.boundingBox();
	expect(before.height).toBeGreaterThan(150);
	await p.route("**/Forkling2.png*", route => route.fulfill({contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="120"/>'}));
	await p.getByRole("button", {name: "Picture 2", exact: true}).click();
	await expect.poll(() => room.locator("img").evaluate(img => img.getAttribute("src"))).toContain("Forkling2");
	expect(await room.boundingBox()).toEqual(before);
	await p.getByRole("button", {name: "Show the picture in full size: Forkling"}).click();
	await expect(p.getByRole("dialog", {name: "Forkling"}).locator("img")).toBeVisible();
	await p.keyboard.press("Escape");
	// Two species side by side, and a choice from there.
	await p.locator(".action-bar").getByRole("button", {name: "Compare"}).click();
	const window = p.getByRole("dialog", {name: /^Compare/});
	await window.getByLabel("Entry in column 2").selectOption({label: "Testling (TST)"});
	await expect(window.locator(".compare")).toContainText("You are hard to test.");
	await window.locator("thead th").first().getByRole("button", {name: "Select"}).click();
	await expect(window).toHaveCount(0);
	await expect(p.locator(".chosen-summary__name")).toHaveText("Forkling");
	await expect(p.locator(".chosen-summary .picture--card img")).toBeVisible();
	// One question, not three.
	await expect(p.locator("[data-choice^='species:']")).toHaveCount(1);
	const variant = p.locator("[data-choice='species:version']");
	await expect(variant).toContainText("Legacy");
	await variant.getByRole("button", {name: "Compare"}).click();
	await expect(window.locator(".compare")).toContainText("You resist cold.");
	await expect(window.locator(".compare")).not.toContainText("You speak twice.");
	await window.getByLabel(/Hide what is the same/).uncheck();
	await expect(window.locator(".compare")).toContainText("You speak twice.");
	await window.locator("thead th").nth(1).getByRole("button", {name: "Select"}).click();
	await expect(variant.getByRole("button", {name: "Frost"})).toHaveAttribute("aria-pressed", "true");
	await expect(p.locator("[data-choice^='species:']")).toHaveCount(1);
	await context.close();
});

test("lists: a long list opens at once, and the rest appears while you scroll, without a button", async () => {
	// Many extra items, added to the data on the way to the browser.
	await page.route("**/api/data/compendium", async route => {
		const response = await route.fetch();
		const bundle = await response.json();
		for (let i = 0; i < 700; ++i) bundle.item.push({name: `Bulk Item ${String(i).padStart(3, "0")}`, source: "TST", type: "G|TST", rarity: "none", weight: 1, value: 1});
		await route.fulfill({response, json: bundle});
	});
	await page.reload();
	await page.getByRole("tab", {name: "Inventory"}).click();
	await page.getByRole("button", {name: "+ Add item"}).click();
	const rows = page.locator(".flist__table tbody tr");
	// The list waits for a word, a filter or a click.
	await expect(page.getByText("Type a name, or choose a filter.")).toBeVisible();
	await expect(rows).toHaveCount(0);
	await page.getByRole("button", {name: /^Show all \d+$/}).click();
	await expect(rows.first()).toBeVisible();
	// Only the first part is drawn. The count still names every entry.
	expect(await rows.count()).toBeLessThan(400);
	expect(Number((await page.locator(".flist__count").textContent()).split("/")[1])).toBeGreaterThan(700);
	await expect(page.locator(".flist").getByRole("button", {name: /more/i})).toHaveCount(0);
	// Scrolling to the end of the list brings the rest, step by step.
	const wrap = page.locator(".flist__table-wrap");
	await expect(async () => {
		await wrap.evaluate(el => el.scrollTo(0, el.scrollHeight));
		await expect(rows.filter({hasText: "Bulk Item 699"})).toHaveCount(1, {timeout: 500});
	}).toPass();
	await expect(page.locator(".flist__more")).toHaveCount(0);
	// The search works on every entry, also on one that is not drawn yet.
	const search = page.locator(".flist").getByRole("searchbox");
	await search.fill("Bulk Item 69");
	await expect(rows).toHaveCount(10);
	await search.fill("");
	await expect.poll(() => rows.count()).toBeLessThan(400);
	await search.fill("Bulk Item 699");
	await expect(rows).toHaveCount(1);
	await page.unroute("**/api/data/compendium");
	await page.reload();
});

test("lists: the button of a row stays inside the box, also with long homebrew source ids", async () => {
	// A homebrew source id without a place to break, and a long name, as many homebrew files have them.
	await page.route("**/api/data/compendium", async route => {
		const response = await route.fetch();
		const bundle = await response.json();
		bundle.item.push({name: "Wide Item With A Very Long Descriptive Homebrew Name", source: "RyokoGuideToTheVeryLongYokaiRealmsOfEverything2024", type: "G|TST", rarity: "none", weight: 1, value: 123456});
		await route.fulfill({response, json: bundle});
	});
	await page.reload();
	await page.setViewportSize({width: 1100, height: 800});
	await page.getByRole("tab", {name: "Inventory"}).click();
	await page.getByRole("button", {name: "+ Add item"}).click();
	await page.locator(".flist").getByRole("searchbox").fill("Wide Item");
	await expect(page.locator(".flist__table tbody tr")).toHaveCount(1);
	const outside = () => page.evaluate(() => {
		const box = document.querySelector(".flist__table-wrap").getBoundingClientRect();
		const button = document.querySelector(".flist__action button").getBoundingClientRect();
		return Math.round(button.right - box.right);
	});
	for (const width of [1100, 390]) {
		await page.setViewportSize({width, height: 800});
		await expect.poll(outside, {message: `button inside the box at ${width} px`}).toBeLessThanOrEqual(0);
		// No sideways scrolling: a narrow list leaves columns out and shows the source below the name.
		await expect.poll(() => page.evaluate(() => {
			const wrap = document.querySelector(".flist__table-wrap");
			return wrap.scrollWidth - wrap.clientWidth;
		}), {message: `no sideways scrolling at ${width} px`}).toBeLessThanOrEqual(0);
		await expect(page.locator(".flist__table tbody tr").first()).toContainText("1234 gp");
	}
	await page.setViewportSize({width: 1280, height: 720});
	await page.unroute("**/api/data/compendium");
	await page.reload();
});

test("spells: 5etools-style list with search, filters and selection", async () => {
	await page.goto("/#/new");
	await page.fill("#nc-name", "Spellbook");
	await page.getByRole("button", {name: "Create", exact: true}).click();
	await listRow("Wizard").click();
	await selectMarked();
	await page.locator(".steps a", {hasText: "Spells"}).click();
	// Only the first open list is unfolded: the cantrips.
	await openList("Spellbook");
	const list = page.locator(".flist").first();
	await expect(list).toBeVisible();
	await filterButton(list).click();
	await groupChip("Components", "Ritual").click();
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

test("spells: the whole row of a list opens and closes it, and a full list stays open", async () => {
	await page.goto("/#/new");
	await page.fill("#nc-name", "Folder");
	await page.getByRole("button", {name: "Create", exact: true}).click();
	await listRow("Wizard").click();
	await selectMarked();
	await page.locator(".steps a", {hasText: "Spells"}).click();
	const cantrips = page.locator("[data-choice]", {hasText: "Cantrips"}).first();
	const book = page.locator("[data-choice]", {hasText: "Spellbook"}).first();
	const chill = cantrips.getByRole("button", {name: "Chill", exact: true});
	const prepared = page.locator("[data-choice]", {hasText: "Prepared spells"});
	// The first list with an open choice is open, the others are closed.
	await expect(chill).toBeVisible();
	await expect(book.locator(".flist")).toHaveCount(0);
	// A box without entries has nothing to open.
	await expect(prepared.locator("button.fold-bar")).toHaveCount(0);
	// The row is as wide as the box, without the buttons beside it.
	const row = book.locator(".fold-bar");
	await expect(row).toHaveAttribute("aria-expanded", "false");
	expect((await row.boundingBox()).width).toBeGreaterThan((await book.boundingBox()).width * .8);
	// A click at its far end opens the list, and the keyboard closes it.
	const {width, height} = await row.boundingBox();
	await row.click({position: {x: width - 8, y: height / 2}});
	await expect(book.locator(".flist")).toBeVisible();
	await row.press("Enter");
	await expect(book.locator(".flist")).toHaveCount(0);
	// A list does not close by itself when the choice is complete.
	await openList("Spellbook");
	await cantrips.getByRole("button", {name: "Randomize"}).click();
	await expect(cantrips.locator(".pill--ok")).toBeVisible();
	await expect(chill).toBeVisible();
	await expect(book.locator(".flist")).toBeVisible();
	// Closed, it still names the chosen spells.
	await cantrips.locator(".fold-bar").click();
	await expect(chill).toHaveCount(0);
	await expect(cantrips.locator(".chip.on")).toHaveCount(3);
});

test("filter dialog: group buttons, combine switch, hide and the summary pills", async () => {
	await page.goto("/#/new");
	await page.fill("#nc-name", "Filterer");
	await page.getByRole("button", {name: "Create", exact: true}).click();
	await listRow("Wizard").click();
	await selectMarked();
	await page.locator(".steps a", {hasText: "Spells"}).click();
	// Only the first open list is unfolded: the cantrips.
	await openList("Spellbook");
	const list = page.locator(".flist").first();
	const count = async () => Number((await list.locator(".flist__count").textContent()).split("/")[0]);
	const total = Number((await list.locator(".flist__count").textContent()).split("/")[1]);
	expect(await count()).toBe(total);
	await filterButton(list).click();
	await expect(page.getByRole("dialog", {name: "Filters"})).toBeVisible();
	// The groups come from the data of the list.
	await expect(groupChip("Components", "Ritual")).toBeVisible();
	// All spells of this list have the same casting time, so this group could not split the list.
	await expect(page.locator("[data-group=time]")).toHaveCount(0);
	// Two groups with AND: fewer rows than with the first group alone.
	await groupChip("Components", "Ritual").click();
	await expect.poll(count).toBeLessThan(total);
	const rituals = await count();
	await groupChip("School", "Abjuration").click();
	await expect.poll(count).toBeLessThan(rituals);
	const both = await count();
	expect(both).toBeGreaterThan(0);
	// OR shows more rows than AND, and also those that only have the school.
	await page.getByRole("button", {name: "AND", exact: true}).click();
	await expect.poll(count).toBeGreaterThan(both);
	expect(await count()).toBeGreaterThan(rituals);
	await page.getByRole("button", {name: "OR", exact: true}).first().click();
	await expect.poll(count).toBe(both);
	// Hide a group: its values go away and come back with Show.
	const schoolGroup = page.locator("[data-group=school]");
	await schoolGroup.getByRole("button", {name: "Hide"}).click();
	await expect(groupChip("School", "Abjuration")).toHaveCount(0);
	await schoolGroup.getByRole("button", {name: "Show"}).click();
	await expect(groupChip("School", "Abjuration")).toBeVisible();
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
	await expect.poll(count).toBe(rituals);
	// None excludes every value of a group, Clear resets the group.
	await filterButton(list).click();
	await schoolGroup.getByRole("button", {name: "None", exact: true}).click();
	await expect.poll(count).toBe(0);
	await schoolGroup.getByRole("button", {name: "Clear", exact: true}).click();
	await expect.poll(count).toBe(rituals);
	await page.getByRole("dialog").getByRole("button", {name: "Reset", exact: true}).click();
	await expect.poll(count).toBe(total);
	await doneButton().click();
});

test("builder lists: they have the filters too, and one place for the choice", async () => {
	await page.goto("/#/new");
	await page.fill("#nc-name", "Chooser");
	await page.getByRole("button", {name: "Create", exact: true}).click();
	const list = page.locator(".ld__list");
	await expect(listRow("Brawler")).toBeVisible();
	const all = await list.locator(".ld__row").count();
	// The bar has the order of 5etools: the filters, the search with the number of entries, then a random entry.
	const left = async part => (await part.boundingBox()).x;
	expect(await left(filterButton(list))).toBeLessThan(await left(list.getByRole("searchbox")));
	await expect(list.getByText(`${all}/${all}`)).toBeVisible();
	// The keys j and k move through the list, as on 5etools.
	await list.locator(".ld__row").first().click();
	await page.keyboard.press("j");
	await expect(list.locator(".ld__row").nth(1)).toHaveClass(/selected/);
	await page.keyboard.press("k");
	await expect(list.locator(".ld__row").first()).toHaveClass(/selected/);
	await filterButton(list).click();
	// A quick button of the source group selects the sources of its kind.
	const source = page.locator("[data-group=source]");
	await source.getByRole("button", {name: "Core/Supplements"}).click();
	await expect(groupChip("Source", "TST")).toHaveAttribute("aria-pressed", "true");
	await expect(source.getByRole("button", {name: "Homebrew"})).toHaveCount(0);
	await source.getByRole("button", {name: "Clear", exact: true}).click();
	// Two clicks exclude a value. The button that closes the window says what is left.
	await groupChip("Source", "TSW").click();
	await groupChip("Source", "TSW").click();
	await expect(doneButton()).toHaveText(`Show results (${all - 1})`);
	await doneButton().click();
	await expect(list.locator(".ld__row")).toHaveCount(all - 1);
	await list.getByRole("button", {name: /^− Source/}).click();
	await expect(list.locator(".ld__row")).toHaveCount(all);
	// The buttons for the marked entry are in the bar, and nowhere else.
	await listRow("Brawler").click();
	await expect(page.locator(".ld__detail").getByRole("button", {name: /Select|Compare/})).toHaveCount(0);
	await page.locator(".action-bar").getByRole("button", {name: "Compare"}).click();
	await expect(page.getByRole("dialog", {name: /^Compare/}).getByLabel("Entry in column 1")).toHaveValue(/brawler/i);
	await page.keyboard.press("Escape");
	await selectMarked();
	await expect(page.locator(".chosen-summary")).toContainText("Brawler");
});

test("list: random entry, the j and k keys, and the Hide button", async () => {
	await page.goto("/#/new");
	await page.fill("#nc-name", "Keys");
	await page.getByRole("button", {name: "Create", exact: true}).click();
	await listRow("Wizard").click();
	await selectMarked();
	await page.locator(".steps a", {hasText: "Spells"}).click();
	// Only the first open list is unfolded: the cantrips.
	await openList("Spellbook");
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
	// A click anywhere in a row shows the entry. The action button does not change the shown entry.
	await rows.nth(2).locator("td").nth(1).click();
	await expect(rows.nth(2)).toHaveClass(/flist__row--focus/);
	await rows.nth(3).getByRole("button", {name: /Select/}).click();
	await expect(rows.nth(2)).toHaveClass(/flist__row--focus/);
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

test("list of sources: the search and the filters make it short, and a box selects what they show", async () => {
	const list = page.getByRole("group", {name: "List of sources"});
	const box = id => list.locator(`label[title="${id}"] input`);
	const all = list.getByRole("checkbox", {name: /^Select all/});
	const rows = list.locator("label[title]");
	await page.goto("/#/new");
	await page.getByTestId("own-sources").locator("summary").click();
	const mode = page.getByRole("combobox", {name: "Allowed sources"});
	await mode.selectOption("whitelist");
	await page.getByTestId("own-sources").getByRole("button", {name: "Clear", exact: true}).click();
	const total = await rows.count();
	expect(total).toBeGreaterThan(2);

	// The search finds the abbreviation, in any case. A selection goes only to the rows that show.
	await list.getByRole("searchbox").fill("tsw");
	await expect(box("TSW")).toBeVisible();
	expect(await rows.count()).toBeLessThan(total);
	const found = await rows.count();
	await all.click();
	await expect(page.getByText(`${found} selected`, {exact: true})).toBeVisible();
	await list.getByRole("button", {name: "Clear filters"}).click();
	await expect(rows).toHaveCount(total);
	await expect(list.locator("label[title] input:checked")).toHaveCount(found);
	expect(await all.evaluate(el => el.indeterminate), "some of the sources are selected").toBe(true);

	await list.getByRole("checkbox", {name: "Only selected"}).check();
	await expect(rows).toHaveCount(found);
	await list.getByRole("button", {name: "Clear filters"}).click();
	await list.getByRole("combobox", {name: "Rules version"}).selectOption("2014");
	await expect(rows.filter({hasText: /· 2024/})).toHaveCount(0);
	await list.getByRole("searchbox").fill("no such book");
	await expect(list).toContainText("No source matches the search and filters.");
	await expect(all).toBeDisabled();

	// The content settings of the server have the same list. Nothing is saved before "Save".
	await page.goto("/#/admin");
	await list.getByRole("searchbox").fill("tsw");
	await expect(rows).toHaveCount(found);
	await box("TSW").check();
	await expect(page.getByText(/1 source blocked/)).toBeVisible();
	await page.reload();
	await expect(box("TSW")).not.toBeChecked();
});
