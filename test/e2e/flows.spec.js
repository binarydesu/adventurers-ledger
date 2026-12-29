// End-to-end flows in a real browser against synthetic data. Run: npm run build && npm run test:e2e
import fs from "node:fs/promises";
import {test, expect} from "@playwright/test";
import {play2014} from "../helpers/rules-2014.mjs";
import {newCharacter, newState} from "../../shared/character.js";
import {makeFieldsPdf} from "../fixtures/make-form-pdf.mjs";
import {modeCharacter, modeData} from "../fixtures/mode-fixtures.mjs";
import {casterData, sidekickData} from "../fixtures/sidekick-fixtures.mjs";
import {FIELDS, templateFields} from "../../shared/pdf/sheet-template.js";
import {readPdfForm} from "../../shared/pdf/pdf-form.js";
import {longSpell} from "../fixtures/spell-fixtures.mjs";
import {wordsOfEntries, wordsOfText} from "../helpers/spell-words.mjs";
import {openPhone} from "../helpers/phone-pages.mjs";

test.describe.configure({mode: "serial"});

let page;
let saving = 0; // the saves of a character that wait for the answer of the server
test.beforeAll(async ({browser}) => {
	page = await browser.newPage();
	const isSave = r => r.method() === "PATCH" && /\/api\/characters\/[^/]+$/.test(r.url());
	page.on("request", r => isSave(r) && saving++);
	for (const end of ["requestfinished", "requestfailed"]) page.on(end, r => isSave(r) && saving--);
	page.on("pageerror", e => {
		throw e;
	});
});

/**
 * Waits until the server has every change of the open sheet. A sheet saves after a short delay. When the page is about to
 * close, it saves at once and says whether a change waits.
 */
const saved = async () => {
	let quiet = 0;
	await expect.poll(async () => {
		const waits = await page.evaluate(() => !window.dispatchEvent(new Event("beforeunload", {cancelable: true})));
		quiet = waits || saving ? 0 : quiet + 1;
		return quiet;
	}, {intervals: [50]}).toBeGreaterThan(1);
};

/** The Filter button of a list, the group of a filter in the dialog, and the button that closes the dialog. */
const filterButton = scope => scope.getByRole("button", {name: /^Filter\b/});
const groupChip = (group, value) => page.locator(".flist__group", {hasText: group}).getByRole("button", {name: value, exact: true});
const doneButton = () => page.getByRole("button", {name: /^Show results/});
/** The button of the builder that chooses the marked entry of the list. */
const selectMarked = () => page.locator(".action-bar").getByRole("button", {name: /^Select /}).click();

/** An entry in the "More" menu of a character on the roster. */
const cardMenu = async (card, name) => {
	await card.getByRole("button", {name: /^More for/}).click();
	return card.locator(".more-menu__list").getByRole("button", {name, exact: true});
};

/** A row of a class, species or background list, by its exact name. */
const listRow = name => page.locator(".ld__row").filter({has: page.locator(".ld__name", {hasText: new RegExp(`^${name}$`)})});

/** The link to a page of the open party. */
const partyPage = (name, p = page) => p.locator(".party-nav").getByRole("link", {name: new RegExp(`^${name}`)});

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
	// The current field takes -5 (damage, temporary HP first), +5 (healing) or a plain number (set). Temporary HP has its own field.
	const cur = page.getByLabel("Current", {exact: true});
	const temp = page.getByLabel("Temp", {exact: true});
	const max = Number((await page.locator(".hp-max").textContent()).replace("/", "").trim());
	await cur.fill("-5");
	await cur.press("Enter");
	await expect(cur).toHaveValue(`${max - 5}`);
	await cur.fill("+5");
	await cur.press("Enter");
	await expect(cur).toHaveValue(`${max}`);
	await temp.fill("3");
	await temp.press("Tab");
	await expect(temp).toHaveValue("3");
	// Damage takes temporary HP first, so the current value stays.
	await cur.fill("-2");
	await cur.press("Enter");
	await expect(temp).toHaveValue("1");
	await expect(cur).toHaveValue(`${max}`);
	// Damage above the temporary HP reaches the current HP.
	await cur.fill("-4");
	await cur.press("Enter");
	await expect(temp).toHaveValue("0");
	await expect(cur).toHaveValue(`${max - 3}`);
	await cur.fill(`${max}`);
	await cur.press("Enter");
	await expect(cur).toHaveValue(`${max}`);
	// Text that is no number marks the field and changes nothing; Escape restores the value.
	await cur.fill("abc");
	await cur.press("Enter");
	await expect(cur).toHaveAttribute("aria-invalid", "true");
	await cur.press("Escape");
	await expect(cur).toHaveValue(`${max}`);
});

test("sheet: inspiration is a button that lights up", async () => {
	const star = page.locator("button.stat--inspiration");
	await expect(star).toHaveAttribute("aria-pressed", "false");
	await star.click();
	await expect(star).toHaveAttribute("aria-pressed", "true");
	await star.click();
	await expect(star).toHaveAttribute("aria-pressed", "false");
});

test("dice rolls appear in the log", async () => {
	await page.locator("button.stat--btn", {hasText: "Initiative"}).click();
	await expect(page.locator(".dice-panel .roll").first()).toBeVisible();
});

test("the dice panel shows the newest roll, and the log stays over a reload", async () => {
	const panel = page.locator(".dice-panel");
	await page.locator("button.stat--btn", {hasText: "Initiative"}).click();
	await page.locator("button.stat--btn", {hasText: "Initiative"}).click();
	await expect(panel.locator(".roll")).toHaveCount(1);
	// The page keeps 170 px free for the panel and its margin of 12 px. A natural 1 or 20 adds a line to the roll.
	expect((await panel.boundingBox()).height).toBeLessThan(170 - 12);
	await panel.getByRole("button", {name: "Show all"}).click();
	await expect(panel.locator(".roll")).toHaveCount(3);
	await page.keyboard.press("Escape");
	await expect(panel).toHaveCount(0);
	await page.reload();
	await page.getByRole("button", {name: "Dice log"}).click();
	await expect(panel.locator(".roll")).toHaveCount(3);
	// With a dialog open, Escape closes the dialog only.
	await page.locator(".sheet-actions").getByRole("button", {name: "Short rest"}).click();
	await expect(page.getByRole("dialog")).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(page.getByRole("dialog")).toHaveCount(0);
	await expect(panel).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(panel).toHaveCount(0);
});

test("sheet: the values of an attack look like the other values that roll", async () => {
	const look = locator => locator.evaluate(el => getComputedStyle(el).color);
	const hit = page.locator(".actions-panel .action-cols__hit .rollable").first();
	expect(await look(hit)).toBe(await look(page.locator(".ability-save b").first()));
	const box = await hit.boundingBox();
	expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(24);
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

test("sheet: an ability card also rolls the saving throw, and the sign buttons change the hit points", async () => {
	await page.getByRole("button", {name: /^Strength saving throw/}).click();
	await expect(page.locator(".dice-panel .roll").first()).toContainText("Strength save");
	const cur = page.getByLabel("Current", {exact: true});
	const max = Number(await cur.inputValue());
	const damage = page.getByRole("button", {name: "Take damage", exact: true});
	const heal = page.getByRole("button", {name: "Heal", exact: true});
	// A click changes the value at once, also while the field has the focus.
	await damage.click();
	await expect(cur).toHaveValue(`${max - 1}`);
	await damage.click();
	await expect(cur).toHaveValue(`${max - 2}`);
	await cur.click();
	await heal.click();
	await expect(cur).toHaveValue(`${max - 1}`);
	// With a number in the field, the click uses it. The number alone would set the value.
	await cur.click();
	await cur.press("7");
	await damage.click();
	await expect(cur).toHaveValue(`${max - 8}`);
	// The button decides the direction, also against a typed sign.
	await cur.click();
	await cur.pressSequentially("-8");
	await heal.click();
	await expect(cur).toHaveValue(`${max}`);
	await expect(cur).toHaveAttribute("aria-invalid", "false");
});

test("sheet on a phone: the values fit above the tabs, and the tabs stay in view", async () => {
	const close = page.locator(".dice-panel").getByRole("button", {name: "Close"});
	if (await close.count()) await close.click();
	await page.setViewportSize({width: 390, height: 800});
	await page.evaluate(() => window.scrollTo(0, 0));
	const tabs = page.getByRole("tablist");
	await expect(tabs).toBeInViewport({ratio: 1});
	const boxes = await page.locator(".ability-card").evaluateAll(els => els.map(el => el.getBoundingClientRect().top));
	expect(new Set(boxes).size).toBe(1);
	const mini = page.getByRole("button", {name: /hit points, armor class/});
	await expect(mini).toHaveCount(0);
	await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
	// Chrome 161 puts a sticky bar on whole pixels of its parent, so up to half a pixel of the 44 can be outside.
	await expect(tabs).toBeInViewport({ratio: 43.5 / 44});
	await expect(mini).toBeVisible();
	// The skills have their own tab. It starts at its top.
	await page.getByRole("tab", {name: "Skills"}).click();
	await expect(page.locator(".skills-panel").getByRole("heading", {name: "Skills"})).toBeInViewport();
	await noSideScrollNow();
	await mini.click();
	await expect(mini).toHaveCount(0);
	// The menu has the actions that a wide window shows as buttons.
	const more = page.getByRole("button", {name: "More", exact: true});
	await expect(page.getByRole("button", {name: "Long rest", exact: true})).toHaveCount(0);
	await more.click();
	for (const name of ["Short rest", "Long rest", "Level up", "Edit build", "Print", "Export for Foundry…"]) await expect(page.getByRole("button", {name, exact: true})).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(more).toHaveAttribute("aria-expanded", "false");
	// A wide window has no tab for the skills, because they stand beside the tabs.
	await page.setViewportSize({width: 1280, height: 720});
	await expect(page.getByRole("tab", {name: "Skills"})).toHaveCount(0);
	await expect(page.getByRole("tab", {name: "Main"})).toHaveAttribute("aria-selected", "true");
	await expect(page.locator(".skills-panel")).toBeVisible();
});

test("sheet: change the character picture", async () => {
	// Without a choice, the sheet shows a drawn character.
	const head = page.locator(".sheet-head");
	const drawn = head.locator("canvas.avatar");
	const pixels = place => place.evaluate(c => c.toDataURL());
	await expect(drawn).toBeVisible();
	const automatic = await pixels(drawn);
	const change = head.getByRole("button", {name: "Change the picture of the character"});
	const dialog = page.getByRole("dialog", {name: "Picture of the character"});
	const kind = name => dialog.getByRole("group", {name: "Kind of picture"}).getByRole("button", {name, exact: true});
	const use = async () => {
		await dialog.getByRole("button", {name: "Use this picture"}).click();
		await expect(dialog).toHaveCount(0);
	};
	// The player picks two parts, and the dice change the others.
	await change.click();
	await dialog.getByRole("button", {name: "Clothes", exact: true}).click();
	await dialog.getByRole("group", {name: "On the head"}).getByRole("button", {name: "Crown"}).click();
	await dialog.getByRole("group", {name: "First color"}).getByRole("button", {name: "Teal"}).click();
	for (let i = 0; i < 3; i++) await dialog.getByRole("button", {name: "Roll a new look"}).click();
	await dialog.getByRole("button", {name: "Idea 3"}).click();
	await expect(dialog.getByRole("group", {name: "On the head"}).getByRole("button", {name: "Crown"})).toHaveAttribute("aria-pressed", "true");
	await expect(dialog.getByRole("group", {name: "First color"}).getByRole("button", {name: "Teal"})).toHaveAttribute("aria-pressed", "true");
	const chosen = await pixels(dialog.locator("canvas.crest-edit__big"));
	await use();
	expect(await pixels(drawn)).toBe(chosen);
	expect(chosen).not.toBe(automatic);
	await saved();
	await page.reload();
	await expect(drawn).toBeVisible();
	expect(await pixels(drawn)).toBe(chosen);

	// An uploaded picture: an 8×8 PNG. The browser converts it to WebP or JPEG before the upload.
	const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGM4YaOBFTEMLQkAdntLARs7+acAAAAASUVORK5CYII=", "base64");
	await change.click();
	await kind("Own picture").click();
	await expect(dialog.getByRole("button", {name: "Use this picture"})).toBeDisabled();
	await dialog.locator("input[type=file]").setInputFiles({name: "me.png", mimeType: "image/png", buffer: png});
	await use();
	await expect(head.locator("img.card__portrait")).toBeVisible();
	await saved();
	await page.reload();
	await expect(head.locator("img.card__portrait")).toBeVisible();

	// The crest. The drawn character and the uploaded picture stay for later.
	await change.click();
	await kind("Crest").click();
	await dialog.getByRole("combobox", {name: "Figure", exact: true}).selectOption("owl");
	await dialog.locator("[data-part=color1]").getByRole("button", {name: "Teal"}).click();
	await dialog.getByRole("button", {name: "Roll a new crest"}).click();
	await dialog.getByRole("button", {name: "Idea 3"}).click();
	await expect(dialog.getByRole("combobox", {name: "Figure", exact: true})).toHaveValue("owl");
	const top = await dialog.getByRole("combobox", {name: "On the shield"}).inputValue();
	await use();
	await saved();
	await page.reload();
	await expect(head.locator("svg.crest")).toBeVisible();
	await change.click();
	await expect(kind("Crest")).toHaveAttribute("aria-pressed", "true");
	await expect(dialog.getByRole("combobox", {name: "On the shield"})).toHaveValue(top);
	await kind("Own picture").click();
	await expect(dialog.getByRole("img", {name: "Own picture"})).toBeVisible();
	await dialog.getByRole("button", {name: "Remove"}).click();
	await kind("Character").click();
	expect(await pixels(dialog.locator("canvas.crest-edit__big"))).toBe(chosen);
	await dialog.getByRole("button", {name: "Back to the automatic picture"}).click();
	await use();
	expect(await pixels(drawn)).toBe(automatic);
	await saved();
	// The list of all characters shows the same picture.
	const sheet = page.url();
	await page.goto("/#/");
	await expect(page.locator(".cards canvas.avatar").first()).toBeVisible();
	await page.goto(sheet);
	await expect(drawn).toBeVisible();
});

test("species: one decision for the variant, large pictures, and a comparison", async ({browser}) => {
	const context = await browser.newContext({storageState: await page.context().storageState()});
	const p = await context.newPage();
	await p.goto("/#/new");
	await p.locator("input[type=file]").setInputFiles({name: "c.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(newCharacter({ruleset: "2024", name: "Fork Test"})))});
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

test("a spell that the data does not have stands on the Spells tab with its reason", async ({browser}) => {
	const context = await browser.newContext({storageState: await page.context().storageState()});
	const p = await context.newPage();
	await p.goto("/#/new");
	const char = {...newCharacter({ruleset: "2014", name: "Moss Test"}), species: {key: "forkling|ts1"}, levels: [{class: "fighter|tst", hp: null}]};
	await p.locator("input[type=file]").setInputFiles({name: "c.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(char))});
	await expect(p.locator(".sheet-name")).toHaveText("Moss Test");
	await expect(p.getByText("Song of Moss").first()).toBeVisible();
	await expect(p.getByText("(Spell, Long rest)")).toBeVisible();
	await p.getByRole("tab", {name: "Spells"}).click();
	const box = p.getByTestId("missing-spells");
	await expect(box).toContainText("Song of Moss");
	await expect(box).toContainText("Forkling");
	await expect(box).toContainText("ZZZ");
	await context.close();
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

test("inventory: the money comes first, with a coin picture for each currency", async () => {
	await page.getByRole("tab", {name: "Inventory"}).click();
	const first = page.locator(".sheet-tabs ~ .panel").first();
	await expect(first).toHaveAttribute("data-testid", "money-panel");
	for (const coin of ["cp", "sp", "ep", "gp", "pp"]) await expect(first.locator(`label .coin--${coin}`)).toHaveCount(1);
	// The pictures are decoration: the fields keep their names, and the amounts keep their text.
	await expect(first.locator(".coin").first()).toHaveAttribute("aria-hidden", "true");
	await expect(first.locator("label", {hasText: "GP"}).locator("input")).toHaveCount(1);
	await page.getByRole("button", {name: "+ Add item"}).click();
	await expect(page.locator(".flist__table tbody tr", {hasText: "Longsword"}).first().locator(".coin--gp")).toHaveCount(1);
	await page.getByRole("button", {name: "Close", exact: true}).click();
	await page.getByRole("tab", {name: "Main"}).click();
});

/** Where an item is, read from the table: "In: <bag>" or "Not in a bag". */
const bagOfRow = row => row.evaluate(tr => {
	const bag = tr.getAttribute("data-drop-bag");
	if (!bag) return "Not in a bag";
	return `In: ${tr.closest(".inventory").querySelector(`tr[data-bag-head][data-drop-bag="${bag}"] .rd__ref`)?.textContent}`;
});

/** Create an own item with a name only, through the dialog. */
async function addOwnItem (name) {
	await page.getByRole("button", {name: "+ Own item"}).click();
	const dialog = page.getByRole("dialog", {name: "New own item"});
	await dialog.getByLabel("Name", {exact: true}).fill(name);
	await dialog.getByLabel("Name", {exact: true}).press("Enter");
	await expect(dialog).toHaveCount(0);
}

/** Drag an item by its handle onto a row, or without a row onto the box "not in a bag". */
async function dragItem (row, to = null) {
	const centre = async locator => {
		const box = await locator.boundingBox();
		return [box.x + box.width / 2, box.y + box.height / 2];
	};
	const handle = row.locator(".inv-drag");
	await handle.scrollIntoViewIfNeeded();
	const [x, y] = await centre(handle);
	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x + 12, y, {steps: 3});
	await expect(page.locator(".bag-drag-ghost")).toBeVisible();
	await page.mouse.move(...await centre(to || page.locator(".bag-drag-bar")), {steps: 8});
	await page.mouse.up();
	await expect(page.locator(".bag-drag-ghost")).toHaveCount(0);
}

test("inventory: items go into bags, with the right weight, and stay when a bag goes", async () => {
	await page.getByRole("tab", {name: "Inventory"}).click();
	const table = page.locator(".inventory");
	// A row by the name of its item. The bag lists in other rows have the bag names too, so text is not enough.
	const row = name => table.locator("tbody tr", {has: page.getByRole("button", {name, exact: true})});
	const names = () => table.locator("tbody tr .rd__ref").allTextContents();
	const weight = async () => Number((await page.getByText(/^Carrying [\d.]+ \//).textContent()).match(/Carrying ([\d.]+)/)[1]);
	await expect(table.locator("tbody tr").first()).toBeVisible();
	const namesBefore = await names();
	const start = await weight();
	// Without a bag, no row has a drag handle.
	await expect(table.locator(".inv-drag")).toHaveCount(0);

	await page.getByRole("button", {name: "+ Add item"}).click();
	const search = page.locator(".flist").getByRole("searchbox");
	for (const name of ["Test Backpack", "Test Sack of Holding", "Test Orb"]) {
		await search.fill(name);
		await page.locator(".flist__table tbody tr", {hasText: name}).getByRole("button", {name: "+ Add"}).click();
	}
	await search.fill("");
	for (const name of ["Saddlebags", "Lucky pebble"]) await addOwnItem(name);
	await page.getByRole("button", {name: "Close", exact: true}).click();
	await expect.poll(weight).toBe(start + 5 + 15 + 3);

	// The data makes two bags. An own item becomes one in its dialog.
	await expect(row("Test Backpack")).toContainText("0 inside · 0 / 30 lb.");
	await expect(row("Test Backpack").getByRole("combobox")).toHaveCount(0);
	await expect(row("Saddlebags")).not.toContainText(/custom|bag$/i);
	const useAsBag = page.getByRole("dialog").getByLabel("It is a bag that holds other items");
	for (const on of [true, false, true]) {
		await row("Saddlebags").getByRole("button", {name: "Edit Saddlebags"}).click();
		await expect(useAsBag).toBeChecked({checked: !on});
		await useAsBag.setChecked(on);
		await page.getByRole("dialog").getByRole("button", {name: "Save"}).click();
		await expect(row("Saddlebags").getByRole("button", {name: "Close Saddlebags"})).toHaveCount(on ? 1 : 0);
	}
	await row("Test Backpack").getByRole("button", {name: "Edit Test Backpack"}).click();
	await expect(useAsBag).toHaveCount(0);
	await page.getByRole("dialog").getByRole("button", {name: "Cancel"}).click();

	// Into a bag, into another one, and out again. Items move by dragging only: no row has a list of bags.
	await expect(table.locator("select")).toHaveCount(0);
	const orbBag = () => bagOfRow(row("Test Orb"));
	// A tall window: the drags need no scrolling.
	await page.setViewportSize({width: 1280, height: 1600});
	await dragItem(row("Test Orb"), row("Test Backpack"));
	await expect(row("Test Backpack")).toContainText("1 inside · 3 / 30 lb.");
	await expect(row("Test Orb")).toHaveClass("inv-row--inside");
	const order = await names();
	expect(order.indexOf("Test Orb")).toBe(order.indexOf("Test Backpack") + 1);
	await expect.poll(weight).toBe(start + 23);
	await dragItem(row("Test Orb"), row("Test Sack of Holding"));
	await expect(row("Test Sack of Holding")).toContainText("1 inside · 3 / 500 lb., not counted");
	await expect(row("Test Backpack")).toContainText("0 inside · 0 / 30 lb.");
	await expect.poll(weight).toBe(start + 20);
	await page.getByRole("button", {name: "Close Test Sack of Holding"}).click();
	await expect(row("Test Orb")).toHaveCount(0);
	await expect.poll(weight).toBe(start + 20);
	await page.getByRole("button", {name: "Open Test Sack of Holding"}).click();
	await dragItem(row("Test Orb"));
	await expect(row("Test Orb")).not.toHaveClass("inv-row--inside");
	await expect.poll(weight).toBe(start + 23);

	await dragItem(row("Test Orb"), row("Saddlebags"));
	await dragItem(row("Lucky pebble"), row("Test Backpack"));
	await saved();
	await page.reload();
	await page.getByRole("tab", {name: "Inventory"}).click();
	await expect(row("Saddlebags")).toContainText("1 inside · 3 lb.");
	await expect.poll(orbBag).toBe("In: Saddlebags");

	// The bags fit a wide screen and a phone, with nothing to scroll sideways.
	for (const [width, height] of [[1500, 1000], [390, 844]]) {
		await page.setViewportSize({width, height});
		await expect(row("Test Orb")).toBeVisible();
		const outside = await table.evaluate(el => {
			const box = el.closest(".panel").getBoundingClientRect();
			const controls = [...el.querySelectorAll("select, input, button")].map(c => c.getBoundingClientRect().right);
			return {page: document.documentElement.scrollWidth - window.innerWidth, controls: Math.round(Math.max(...controls) - box.right), table: Math.round(box.width - el.getBoundingClientRect().width)};
		});
		expect(outside.page, `${width} px: sideways scroll`).toBeLessThanOrEqual(1);
		expect(outside.controls, `${width} px: control outside the box`).toBeLessThanOrEqual(0);
		expect(outside.table, `${width} px: the row lines reach the sides`).toBeLessThanOrEqual(24);
		await table.locator("xpath=ancestor::div[contains(@class, 'panel')][1]").screenshot({path: `test-results/bags-${width}.png`});
	}
	await page.setViewportSize({width: 1280, height: 720});

	// A bag that goes leaves its contents behind.
	await row("Saddlebags").getByRole("button", {name: "Remove"}).click();
	await expect(row("Saddlebags")).toHaveCount(0);
	await expect(row("Test Orb")).toHaveCount(1);
	await expect.poll(orbBag).toBe("Not in a bag");
	for (const name of ["Test Backpack", "Test Sack of Holding", "Test Orb", "Lucky pebble"]) await row(name).getByRole("button", {name: "Remove"}).click();
	await expect.poll(names).toEqual(namesBefore);
	await expect.poll(weight).toBe(start);
	await saved();
	await page.getByRole("tab", {name: "Main"}).click();
});

test("inventory: a pointer drag moves items into a bag and out again, and a bag shows load and limit", async () => {
	await page.getByRole("tab", {name: "Inventory"}).click();
	const table = page.locator(".inventory");
	const row = name => table.locator("tbody tr", {has: page.getByRole("button", {name, exact: true})});
	const names = () => table.locator("tbody tr .rd__ref").allTextContents();
	await expect(table.locator("tbody tr").first()).toBeVisible();
	const namesBefore = await names();
	const added = ["Test Backpack", "Test Sack of Holding", "Test Wand", "Test Orb"];
	await page.getByRole("button", {name: "+ Add item"}).click();
	const search = page.locator(".flist").getByRole("searchbox");
	for (const name of added) {
		await search.fill(name);
		await page.locator(".flist__table tbody tr", {hasText: name}).first().getByRole("button", {name: "+ Add"}).click();
	}
	await search.fill("");
	await page.getByRole("button", {name: "Close", exact: true}).click();

	// A bag shows its load and its limit. A bag has no handle, each other item has one.
	await expect(row("Test Backpack")).toContainText("0 inside · 0 / 30 lb.");
	await expect(row("Test Sack of Holding")).toContainText("0 inside · 0 / 500 lb., not counted");
	await expect(row("Test Backpack").locator(".inv-drag")).toHaveCount(0);
	await expect(row("Test Orb").locator(".inv-drag")).toHaveCount(1);

	const ghost = page.locator(".bag-drag-ghost");
	const noBag = page.locator(".bag-drag-bar");
	const placeOf = name => bagOfRow(row(name));
	const centre = async locator => {
		const box = await locator.boundingBox();
		return [box.x + box.width / 2, box.y + box.height / 2];
	};
	/** Press on the handle of an item and move the pointer a little, so that the drag starts. */
	const pickUp = async name => {
		const handle = row(name).locator(".inv-drag");
		await handle.scrollIntoViewIfNeeded();
		const [x, y] = await centre(handle);
		await page.mouse.move(x, y);
		await page.mouse.down();
		await page.mouse.move(x + 12, y, {steps: 3});
		await expect(ghost).toContainText(name);
	};
	const moveOver = async locator => page.mouse.move(...await centre(locator), {steps: 8});
	// A tall window: the drags need no scrolling. Scrolling has its own check below.
	await page.setViewportSize({width: 1280, height: 1600});

	// Into a bag. The bags are marked as targets, and the ghost names the target.
	await pickUp("Test Orb");
	await expect(row("Test Backpack")).toHaveAttribute("data-drop", "valid");
	await expect(row("Test Sack of Holding")).toHaveAttribute("data-drop", "valid");
	await expect(noBag).toHaveCount(0); // The item is in no bag.
	await moveOver(row("Test Backpack"));
	await expect(row("Test Backpack")).toHaveAttribute("data-drop", "over");
	await expect(ghost).toContainText("→ In: Test Backpack");
	expect(await page.evaluate(() => String(window.getSelection())), "a drag marks no text").toBe("");
	await page.mouse.up();
	await expect(ghost).toHaveCount(0);
	await expect(table.locator("[data-drop]")).toHaveCount(0);
	await expect(row("Test Orb")).toHaveClass("inv-row--inside");
	await expect(row("Test Backpack")).toContainText("1 inside · 3 / 30 lb.");
	await expect.poll(() => placeOf("Test Orb")).toBe("In: Test Backpack");

	// Its own bag is no target. A release there changes nothing.
	await pickUp("Test Orb");
	await expect(row("Test Backpack")).not.toHaveAttribute("data-drop", /./);
	await moveOver(row("Test Backpack"));
	await expect(ghost).not.toContainText("→");
	await page.mouse.up();
	await expect.poll(() => placeOf("Test Orb")).toBe("In: Test Backpack");

	// From one bag into another one.
	await pickUp("Test Orb");
	await moveOver(row("Test Sack of Holding"));
	await page.mouse.up();
	await expect(row("Test Sack of Holding")).toContainText("1 inside · 3 / 500 lb., not counted");
	await expect(row("Test Backpack")).toContainText("0 inside · 0 / 30 lb.");

	// Marked text on the page does not take part: the browser would drag the text in place of the item.
	await page.evaluate(() => window.getSelection().selectAllChildren(document.body));
	const gap = await row("Test Orb").locator(".inv-cell").boundingBox();
	await page.mouse.move(gap.x + gap.width - 12, gap.y + gap.height / 2);
	await page.mouse.down();
	await moveOver(row("Test Backpack"));
	await expect(ghost).toContainText("→ In: Test Backpack");
	await page.mouse.up();
	await expect(row("Test Backpack")).toContainText("1 inside");
	expect(await page.evaluate(() => String(window.getSelection()))).toBe("");
	await pickUp("Test Orb");
	await moveOver(row("Test Sack of Holding"));
	await page.mouse.up();

	// Escape stops the drag without a change.
	await pickUp("Test Orb");
	await moveOver(row("Test Backpack"));
	await page.keyboard.press("Escape");
	await expect(ghost).toHaveCount(0);
	await expect(table.locator("[data-drop]")).toHaveCount(0);
	await page.mouse.up();
	await expect.poll(() => placeOf("Test Orb")).toBe("In: Test Sack of Holding");

	// Out of the bag, to the target at the bottom of the window.
	await pickUp("Test Orb");
	await expect(noBag).toContainText("Drop here: not in a bag");
	await moveOver(noBag);
	await expect(noBag).toHaveAttribute("data-drop", "over");
	await expect(ghost).toContainText("→ Not in a bag");
	await page.mouse.up();
	await expect(noBag).toHaveCount(0);
	await expect(row("Test Orb")).not.toHaveClass("inv-row--inside");
	await expect.poll(() => placeOf("Test Orb")).toBe("Not in a bag");

	// More than the limit: text and a symbol say so, and the item stays in the bag. 31 wands weigh 31 lb.
	const wands = row("Test Wand").getByLabel("Quantity of Test Wand");
	await wands.fill("31");
	await wands.press("Enter");
	await pickUp("Test Wand");
	await expect(ghost).toContainText("Test Wand × 31");
	await moveOver(row("Test Backpack"));
	await page.mouse.up();
	await expect(row("Test Backpack")).toContainText("1 inside · 31 / 30 lb. ⚠ Over the limit");
	await expect(row("Test Sack of Holding")).not.toContainText("Over the limit");
	// A drop on a loose row also takes an item out of its bag.
	await pickUp("Test Wand");
	await moveOver(row("Test Orb"));
	await expect(noBag).toHaveAttribute("data-drop", "over");
	await page.mouse.up();
	await expect.poll(() => placeOf("Test Wand")).toBe("Not in a bag");
	await expect(row("Test Backpack")).not.toContainText("Over the limit");

	// The box at the bottom hides no row for good. At the end of the page, the whole list is above it.
	await pickUp("Test Wand");
	await moveOver(row("Test Backpack"));
	await page.mouse.up();
	// On a phone, the list is the end of the page.
	await page.setViewportSize({width: 390, height: 600});
	await pickUp("Test Wand");
	await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
	const lastRow = await table.locator("tbody tr").last().boundingBox();
	expect(lastRow.y + lastRow.height).toBeLessThanOrEqual((await noBag.boundingBox()).y);
	await page.keyboard.press("Escape");
	await page.mouse.up();
	await page.setViewportSize({width: 1280, height: 1600});
	await pickUp("Test Wand");
	await moveOver(noBag);
	await page.mouse.up();

	// Near the edge of a low window, the page scrolls by itself.
	await page.setViewportSize({width: 1280, height: 420});
	await pickUp("Test Orb");
	await page.evaluate(() => window.scrollTo(0, 0));
	await page.mouse.move(600, 200, {steps: 4});
	await page.mouse.move(600, 412, {steps: 8});
	await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(60);
	await page.keyboard.press("Escape");
	await page.mouse.up();
	await expect.poll(() => placeOf("Test Orb")).toBe("Not in a bag");

	// Touch, on a phone. These are real touch events of the browser, so that "touch-action" counts.
	await page.setViewportSize({width: 390, height: 1400});
	const cdp = await page.context().newCDPSession(page);
	const touch = (type, point) => cdp.send("Input.dispatchTouchEvent", {type, touchPoints: point ? [{x: point[0], y: point[1]}] : []});
	const slide = async (a, b) => {
		for (let i = 1; i <= 8; ++i) await touch("touchMove", [a[0] + (b[0] - a[0]) * i / 8, a[1] + (b[1] - a[1]) * i / 8]);
	};
	const touchDrag = async (name, target, end) => {
		await row(name).locator(".inv-drag").scrollIntoViewIfNeeded();
		const a = await centre(row(name).locator(".inv-drag"));
		await touch("touchStart", a);
		await slide(a, [a[0] + 20, a[1]]);
		await expect(ghost).toContainText(name);
		await slide([a[0] + 20, a[1]], await centre(target));
		await expect(ghost).toContainText("→ In: Test Backpack");
		await touch(end);
		await expect(ghost).toHaveCount(0);
	};
	// A touch that the browser cancels changes nothing.
	await touchDrag("Test Orb", row("Test Backpack"), "touchCancel");
	await expect.poll(() => placeOf("Test Orb")).toBe("Not in a bag");
	await touchDrag("Test Orb", row("Test Backpack"), "touchEnd");
	await expect.poll(() => placeOf("Test Orb")).toBe("In: Test Backpack");
	await cdp.detach();
	const longName = "A very long name of an heirloom that cannot fit on one line of a phone";
	await page.getByRole("button", {name: "+ Add item"}).click();
	await addOwnItem(longName);
	await page.getByRole("button", {name: "Close", exact: true}).click();
	const grip = await row(longName).locator(".inv-drag").boundingBox();
	const text = await row(longName).getByRole("button", {name: longName, exact: true}).boundingBox();
	expect(grip.x + grip.width, "the name is beside the handle").toBeLessThanOrEqual(text.x + 1);
	expect(Math.abs(grip.y + grip.height / 2 - (text.y + 10)), "the handle is beside the first line of the name").toBeLessThanOrEqual(8);
	await expect(row(longName).getByRole("button", {name: longName, exact: true})).toHaveCSS("text-align", "left");
	await row(longName).getByRole("button", {name: "Remove"}).click();
	expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), "390 px: sideways scroll").toBeLessThanOrEqual(1);
	await page.setViewportSize({width: 1280, height: 720});

	// The drag saves like the list does.
	await saved();
	await page.reload();
	await page.getByRole("tab", {name: "Inventory"}).click();
	await expect.poll(() => placeOf("Test Orb")).toBe("In: Test Backpack");

	for (const name of added) await row(name).getByRole("button", {name: "Remove"}).click();
	await expect.poll(names).toEqual(namesBefore);
	await saved();
	await page.getByRole("tab", {name: "Main"}).click();
});

test("shop: buy with the character's coins, and return for the full price", async () => {
	// The shop is only in the character editor. The Inventory tab keeps "Add item".
	const sheet = page.url();
	await page.getByRole("tab", {name: "Inventory"}).click();
	await expect(page.getByRole("button", {name: "+ Add item"})).toBeVisible();
	await expect(page.getByRole("button", {name: "Open the shop"})).toHaveCount(0);
	await page.goto(`/#/c/${new URL(sheet).hash.split("/")[2]}/build/equipment`);
	await page.getByRole("button", {name: "Open the shop"}).click();
	const shop = page.locator(".shop");
	const money = shop.getByTestId("shop-money");
	const field = coin => shop.getByLabel(`Coins: ${coin}`);
	const before = {};
	for (const coin of ["CP", "SP", "EP", "GP", "PP"]) {
		before[coin] = await field(coin).inputValue();
		await field(coin).fill(coin === "GP" ? "20" : "0");
	}
	await expect(money).toHaveText("20 gp");
	const row = name => shop.locator(".flist__table tbody tr", {has: page.locator(".flist__name", {hasText: new RegExp(`^${name}$`)})});
	const buyIn = name => row(name).getByRole("button", {name: "Buy", exact: true});
	await expect(buyIn("Chain Mail")).toBeDisabled();
	// Magic items stay out until the player asks for them.
	await expect(row("Cloak of Testing")).toHaveCount(0);
	// The filters have the groups of the data: here a martial weapon with a property, by its full name.
	await shop.getByRole("button", {name: "Filter", exact: true}).click();
	const filters = page.getByRole("dialog");
	await filters.locator("[data-group=weapon]").getByRole("button", {name: "Martial"}).click();
	await filters.locator("[data-group=property]").getByRole("button", {name: "Versatile"}).click();
	await filters.getByRole("button", {name: /^Show results/}).click();
	await expect(shop.locator(".flist__name")).toHaveText(["Longsword"]);
	await shop.getByRole("button", {name: "Reset", exact: true}).click();
	// The price stands above the list: a button for the own money, a field for an exact price, and a track with two handles.
	const price = side => shop.getByRole("spinbutton", {name: `Price: ${side}`});
	await expect(row("Chain Mail")).toHaveCount(1);
	await shop.getByRole("button", {name: "Up to my money"}).click();
	await expect(price("To")).toHaveValue("20");
	await expect(row("Chain Mail")).toHaveCount(0);
	await expect(row("Longsword")).toHaveCount(1);
	await price("From").fill("15");
	await expect(row("Dagger")).toHaveCount(0);
	await expect(row("Longsword")).toHaveCount(1);
	await expect(shop.getByRole("button", {name: "Filter (1)"})).toBeVisible();
	await price("From").fill("");
	// The keyboard moves a handle to the next price of the list. At the end the side is open again.
	await shop.getByRole("slider", {name: "Price: To"}).focus();
	await page.keyboard.press("End");
	await expect(price("To")).toHaveValue("");
	await expect(row("Chain Mail")).toHaveCount(1);
	await page.keyboard.press("ArrowLeft");
	await expect(price("To")).not.toHaveValue("");
	await page.keyboard.press("End");
	// The mouse drags the nearer handle, also from beside it. The two handles do not pass each other.
	const track = await shop.locator(".frange__slider").boundingBox();
	const at = part => [track.x + track.width * part, track.y + track.height / 2];
	await page.mouse.move(...at(0.9));
	await page.mouse.down();
	await page.mouse.move(...at(0.5), {steps: 4});
	await page.mouse.up();
	const most = Number(await price("To").inputValue());
	expect(most).toBeGreaterThan(0);
	await page.mouse.move(...at(0.05));
	await page.mouse.down();
	await page.mouse.move(...at(1), {steps: 4});
	await page.mouse.up();
	await expect(price("From")).toHaveValue(String(most));
	await shop.getByRole("button", {name: "Reset", exact: true}).click();
	await buyIn("Longsword").click();
	await expect(money).toHaveText("5 gp");
	await expect(buyIn("Longsword")).toBeDisabled();
	await buyIn("Dagger").click();
	await buyIn("Dagger").click();
	await expect(money).toHaveText("1 gp");
	const bought = shop.locator(".shop__bought");
	await expect(bought.locator("tr", {hasText: "Dagger"}).locator("td").nth(1)).toHaveText("2");
	for (const name of ["Dagger", "Longsword", "Dagger"]) await bought.getByRole("button", {name: `Return one: ${name}`}).click();
	await expect(money).toHaveText("20 gp");
	await expect(bought).toHaveCount(0);
	for (const [coin, value] of Object.entries(before)) await field(coin).fill(value);
	await page.getByRole("button", {name: "Close the shop"}).click();
	await saved();
	await page.goto(sheet);
	await page.getByRole("tab", {name: "Main"}).click();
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
	await expect(older.locator("summary")).toContainText(/^Still open from before \(\d+\)$/);
	await expect(older).not.toHaveAttribute("open", /.*/);
	await expect(older.locator(".choice").first()).toBeHidden();
	await older.locator("summary").click();
	await expect(older.locator(".choice").first()).toBeVisible();
	await expect(older).toContainText("Skills");
	await expect(fresh).not.toContainText("Fighter 1");
	// A choice made here brings its own decision into the same part, and a reload keeps the two parts.
	await fresh.locator(".choice").first().locator("select").first().selectOption({label: "Ability Score Improvement (TST)"});
	await expect.poll(() => fresh.locator(".choice").count()).toBeGreaterThanOrEqual(newCount);
	await saved();
	await page.reload();
	await expect(fresh.locator(".choice").first()).toBeVisible();
	await expect(older.locator("summary")).toBeVisible();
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
	await page.locator(".steps a", {hasText: "Background"}).click();
	await expect(page.locator(".ld__row").first()).toContainText("Custom Background");
	await page.locator(".ld__row").first().click();
	await selectMarked();
	await expect(page.getByLabel("Name of your background")).toBeVisible();
	await page.getByLabel("Name of your background").fill("Monster Hunter");
	await expect(page.locator(".builder > .preview")).toContainText("Monster Hunter");
});

test("spells: 5etools-style list with search, filters and selection", async () => {
	await page.goto("/#/new");
	await page.fill("#nc-name", "Spellbook");
	await page.getByRole("button", {name: "Create", exact: true}).click();
	await listRow("Wizard").click();
	await selectMarked();
	await page.locator(".steps a", {hasText: "Spells"}).click();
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

test("filter dialog: group buttons, combine switch, hide and the summary pills", async () => {
	await page.goto("/#/new");
	await page.fill("#nc-name", "Filterer");
	await page.getByRole("button", {name: "Create", exact: true}).click();
	await listRow("Wizard").click();
	await selectMarked();
	await page.locator(".steps a", {hasText: "Spells"}).click();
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
	// The part names the book of most of its languages, and only the language of another book names its own.
	const standard = box.getByRole("group", {name: "Standard languages"});
	await expect(box.locator(".choice__group", {hasText: "Standard languages"}).locator(".src-badge")).toHaveCount(1);
	await expect(standard.locator(".src-badge")).toHaveCount(1);
	await expect(chip(standard, "Sky Sign").locator(".src-badge")).toHaveAttribute("title", "Book of Sky");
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
	// The random equipment is starting equipment: the step offers to replace it, not to add more.
	await page.locator(".steps a", {hasText: "Equipment"}).click();
	await expect(page.getByTestId("equipment-count")).not.toHaveText("0 items");
	await expect(page.getByRole("button", {name: "Replace starting equipment"})).toBeVisible();
	// After a change on an earlier step, "Finish" opens the sheet without a walk through the other steps.
	await page.locator(".steps a", {hasText: "Class"}).click();
	await page.locator(".action-bar").getByRole("button", {name: "Finish", exact: true}).click();
	await expect(page).toHaveURL(/\/sheet$/);
});

test("builder: \"Finish\" shows the open decisions on the review step", async () => {
	await page.goto("/#/new");
	await page.fill("#nc-name", "Finisher");
	await page.getByRole("button", {name: "Create", exact: true}).click();
	await page.locator(".action-bar").getByRole("button", {name: "Finish", exact: true}).click();
	await expect(page).toHaveURL(/build\/review$/);
	await expect(page.getByText(/decisions are still open/)).toBeVisible();
	await expect(page.locator(".action-bar").getByRole("button", {name: "Finish", exact: true})).toHaveCount(0);
});

test("roster: the whole card opens the sheet, and the rare actions are in a menu", async () => {
	await page.goto("/#/");
	const card = page.locator(".card", {hasText: "Ser Test"});
	for (const name of ["Sheet", "Build", "Party"]) await expect(card.getByRole("button", {name, exact: true})).toBeVisible();
	await expect(card.getByRole("button", {name: "Delete", exact: true})).toHaveCount(0);
	for (const name of ["Print", "Clone", "Export (JSON file)", "Export for Foundry VTT…", "Delete"]) {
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
	await page.locator("input[type=file]").setInputFiles({name: "actor.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(actor))});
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
	await selectMarked();
	await expect(page.locator(".chosen-summary")).toContainText(name);
}

const skillChoice = () => page.locator(".choice[data-choice='L1:class:skill:0']");
const chip = (scope, name) => scope.getByRole("button", {name, exact: true});

test("builder: the start level adds all levels at once, and their decisions open", async () => {
	await startBuilder("High Start");
	await pickFromList("Fighter");
	const level = page.getByLabel("Level of the character");
	await expect(level).toHaveValue("1");
	await expect(page.locator(".choice[data-choice='L4:asi']")).toHaveCount(0);
	await level.selectOption("5");
	await expect(page.locator(".builder__levels")).toContainText("Fighter 5");
	await expect(page.locator(".choice[data-choice='L4:asi']")).toBeVisible();
	await expect(page.getByRole("button", {name: "Remove last level"})).toHaveCount(0);
	await level.selectOption("3");
	await expect(page.locator(".choice[data-choice='L4:asi']")).toHaveCount(0);
	// The level is saved with the character.
	await saved();
	await page.reload();
	await expect(page.getByLabel("Level of the character")).toHaveValue("3");
});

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
	await expect.poll(() => page.evaluate(([x, y]) => document.elementFromPoint(x, y).closest("button")?.textContent, spot)).toBe("Finish");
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

test("homebrew: load all partner content in one step (repository mocked)", async () => {
	const repo = "https://raw.githubusercontent.com/TheGiddyLimit/homebrew/master/";
	const brewFile = (abbr, spell, dependencies) => ({
		_meta: {sources: [{json: abbr, abbreviation: abbr, full: spell, authors: ["Tester"], version: "1.0"}], edition: "one", ...(dependencies ? {dependencies: {spell: dependencies}} : {})},
		spell: [{name: spell, source: abbr, level: 0, school: "V", time: [{number: 1, unit: "action"}], range: {type: "point", distance: {type: "self"}}, components: {v: true}, duration: [{type: "instant"}], entries: ["A test spell."]}],
	});
	// Two partner files, one of which needs a third file, and a file that is no partner content. A broken
	// partner file must not stop the others.
	const paths = {one: "spell/Tester; Partner One.json", two: "spell/Tester; Partner Two.json", base: "spell/Tester; Partner Base.json", other: "spell/Tester; Not A Partner.json", broken: "spell/Tester; Partner Broken.json"};
	// As in the real index, the short name ("GH:PG'24") differs from the source id ("GrimHollowPG24").
	const meta = (title, id, partner) => [`Tester; ${title}.json`, {n: [title], a: [`${id}:short`], e: 1, ...(partner ? {p: 1} : {})}];
	const files = {
		"_generated/index-meta.json": Object.fromEntries([meta("Partner One", "PONE", true), meta("Partner Two", "PTWO", true), meta("Partner Base", "PBASE", false), meta("Not A Partner", "NOPE", false), meta("Partner Broken", "PBRK", true)]),
		"_generated/index-props.json": {spell: Object.fromEntries(Object.values(paths).map(p => [p, "spell"]))},
		"_generated/index-sources.json": {PONE: paths.one, PTWO: paths.two, PBASE: paths.base},
		"_generated/index-timestamps.json": Object.fromEntries(Object.values(paths).map(p => [p, {a: 1700000000, m: 1760000000}])),
		[paths.one]: brewFile("PONE", "Partner One Spell", ["PBASE"]),
		[paths.two]: brewFile("PTWO", "Partner Two Spell"),
		[paths.base]: brewFile("PBASE", "Partner Base Spell"),
		[paths.other]: brewFile("NOPE", "Other Spell"),
		[paths.broken]: {_meta: {sources: []}},
	};
	await page.route(`${repo}**`, route => {
		const body = files[decodeURIComponent(route.request().url().slice(repo.length))];
		return route.fulfill(body
			? {status: 200, contentType: "application/json", headers: {"Access-Control-Allow-Origin": "*"}, body: JSON.stringify(body)}
			: {status: 404, headers: {"Access-Control-Allow-Origin": "*"}, body: "not found"});
	});
	try {
		await page.goto("/#/");
		await page.goto("/#/homebrew");
		await page.getByRole("tab", {name: /Browse/}).click();
		await page.getByRole("button", {name: "Load all partner content (3)"}).click();
		await page.locator(".modal").getByRole("button", {name: "Load", exact: true}).click();
		await expect(page.getByText("Partner content: 2 of 3 files loaded.")).toBeVisible({timeout: 15_000});
		await expect(page.getByText(/Could not load Partner Broken/)).toBeVisible();
		await expect(page.getByRole("button", {name: "Load all partner content (1)"})).toBeVisible();
		await page.getByRole("tab", {name: /On this server/}).click();
		for (const name of ["Partner One", "Partner Two", "Partner Base"]) await expect(page.locator("table")).toContainText(name);
		await expect(page.locator("table")).not.toContainText("Not A Partner");
	} finally {
		await page.unroute(`${repo}**`);
	}
});

test("homebrew: the data check tells the uploader and the player what the app cannot apply", async () => {
	const headers = {"X-Requested-With": "ledger"};
	const race = {name: "Riderfolk", source: "CheckBook", edition: "one", size: ["M"], speed: 30, skillProficiencies: [{riding: true, stealth: true}], entries: [{type: "entries", name: "Rider", entries: ["You ride well."]}]};
	const json = JSON.stringify({_meta: {sources: [{json: "CheckBook", abbreviation: "CHK", full: "Check Book"}], edition: "one"}, race: [race], feat: [{name: "Elsewhere Feat", source: "OtherBook", entries: ["x"]}]});
	const res = await page.request.post("/api/homebrew", {headers, data: {json, name: "Check Book"}});
	expect(res.status()).toBe(201);
	const {id} = (await res.json()).homebrew;
	try {
		await expect.poll(async () => (await (await page.request.get(`/api/homebrew/${id}/findings`)).json()).total).toBe(2);
		await page.goto("/#/");
		await page.goto("/#/homebrew");
		await page.reload();
		await page.locator(".brew-table tr", {hasText: "Check Book"}).getByRole("button", {name: "2 findings of the data check"}).click();
		const list = page.getByTestId("findings");
		await expect(list.locator("li")).toHaveCount(2);
		await expect(list).toContainText("Skills: the app does not know \"riding\".");
		await expect(list).toContainText("Species: Riderfolk");
		await expect(list).toContainText("Elsewhere Feat");
		await page.getByRole("dialog").getByRole("button", {name: "Close"}).last().click();

		// The admin page counts the findings of the 5etools data, and names the ones of homebrew.
		await page.goto("/#/admin");
		await expect(page.getByRole("link", {name: "Homebrew: 2"})).toBeVisible();

		// The player reads it on the Features tab and in the notes of the builder.
		await importCharacter({schema: 1, name: "Check Rider", ruleset: "2024", species: {key: "riderfolk|checkbook"}, background: {key: "sentinel|tst"}, levels: [{class: "fighter|tst", hp: 10}]});
		// A banner says it until the player confirms it.
		const banner = page.getByTestId("not-applied-banner");
		await expect(banner).toContainText("The app does not apply all parts of this character");
		await expect(banner).toContainText("the app does not know \"riding\"");
		await banner.getByRole("button", {name: "Got it"}).click();
		await expect(banner).toHaveCount(0);
		await page.reload();
		await expect(page.locator(".sheet-name")).toHaveText("Check Rider");
		await expect(banner).toHaveCount(0);
		await page.getByRole("tab", {name: "Features"}).click();
		await expect(page.getByTestId("not-applied")).toContainText("Riderfolk");
		await expect(page.getByTestId("not-applied")).toContainText("the app does not know \"riding\"");
		const sheet = page.url();
		await page.goto(sheet.replace(/\/sheet.*$/, "/build/review"));
		await expect(page.getByText("Riderfolk: Skills: the app does not know \"riding\".")).toBeVisible();
	} finally {
		await page.request.delete(`/api/homebrew/${id}`, {headers});
	}
});

// The tests of the variants share one party, because an account can make only ten of them in an hour. The last test deletes it.
let sharedParty = null;
async function variantParty (name) {
	const headers = {"X-Requested-With": "ledger"};
	const res = sharedParty
		? await page.request.put(`/api/parties/${sharedParty.id}`, {headers, data: {name, variants: null}})
		: await page.request.post("/api/parties", {headers, data: {name, ruleset: "2024"}});
	({party: sharedParty} = await res.json());
	expect(sharedParty.members).toEqual([]);
	return sharedParty;
}

test("party settings: the DM chooses a variant of the rules, and every sheet of the party follows", async () => {
	const headers = {"X-Requested-With": "ledger"};
	const call = async (method, path, data) => (await page.request[method](`/api${path}`, {headers, data})).json();
	const skill = [["Old Lore", "int"], ["Riddle", "int"], ["Explore", "wis"], ["Hunting", "wis"], ["Travel", "wis"]].map(([name, ability]) => ({name, source: "TLotRR", ability, entries: ["x"]}));
	const {homebrew} = await call("post", "/homebrew", {name: "Ring Test", json: JSON.stringify({_meta: {sources: [{json: "TLotRR", abbreviation: "RT", full: "Ring Test"}], edition: "one"}, skill, race: [{name: "Ringfolk", source: "TLotRR", edition: "one", size: ["M"], speed: 30, entries: ["x"]}]})});
	const party = await variantParty("Ring Group");
	const {character} = await call("post", "/characters", {data: {schema: 1, name: "Ring Hero", ruleset: "2024", species: {key: "testling|tst"}, levels: [{class: "fighter|tst", hp: 10}]}});
	await call("post", "/parties/join", {partyId: party.id, characterId: character.id});
	const skills = page.locator(".skill-list li");
	try {
		await expect.poll(async () => (await (await page.request.get("/api/data/compendium")).text()).includes("Old Lore")).toBe(true);
		await page.goto(`/#/c/${character.id}/sheet`);
		await page.reload();
		await expect(page.locator(".sheet-name")).toHaveText("Ring Hero");
		await expect(skills.filter({hasText: "History"})).toBeVisible();
		await expect(skills.filter({hasText: "Old Lore"})).toHaveCount(0);
		await page.goto(`/#/party/${party.id}/settings`);
		await page.getByLabel("Skills", {exact: true}).selectOption({label: "The Lord of the Rings Roleplaying"});
		await page.getByRole("button", {name: "Save", exact: true}).click();
		await expect(page.getByText("Saved").first()).toBeVisible();
		await page.goto(`/#/party/${party.id}`);
		await expect(page.getByTestId("party-variants")).toHaveText("The Lord of the Rings Roleplaying");
		await page.goto(`/#/c/${character.id}/sheet`);
		await expect(skills.filter({hasText: "Old Lore"})).toBeVisible();
		await expect(skills.filter({hasText: "History"})).toHaveCount(0);
	} finally {
		await page.request.delete(`/api/homebrew/${homebrew.id}`, {headers});
		await page.request.delete(`/api/characters/${character.id}`, {headers});
	}
});

test("proficiency dice: the sheet shows the die and rolls it, and the DM sees it for initiative", async () => {
	const headers = {"X-Requested-With": "ledger"};
	const call = async (method, path, data) => (await page.request[method](`/api${path}`, {headers, data})).json();
	const party = await variantParty("Dice Group");
	const levels = Array.from({length: 5}, () => ({class: "fighter|tst", hp: 8}));
	const base = {str: 16, dex: 14, con: 12, int: 10, wis: 8, cha: 10};
	const {character} = await call("post", "/characters", {data: {schema: 1, name: "Dice Hero", ruleset: "2024", species: {key: "testling|tst"}, abilities: {method: "manual", base}, levels, pools: {"extra:feats": ["alert|tst"]}}});
	await call("post", "/parties/join", {partyId: party.id, characterId: character.id});
	const save = page.getByRole("button", {name: /^Strength saving throw/});
	const initiative = page.locator(".stat-strip button", {hasText: "Initiative"});
	try {
		await page.goto(`/#/c/${character.id}/sheet`);
		await page.reload();
		await expect(page.locator(".sheet-name")).toHaveText("Dice Hero");
		await expect(save).toContainText("+6");
		await page.goto(`/#/party/${party.id}/settings`);
		await page.getByLabel("Proficiency bonus", {exact: true}).selectOption({label: "Proficiency dice"});
		// The page loads the party again. This answer has the old values and comes after the live event with the new ones.
		const saved = page.waitForResponse(r => r.request().method() === "PATCH" && r.url().endsWith(`/api/characters/${character.id}`));
		let held = 0;
		await page.route(`**/api/parties/${party.id}`, async route => {
			if (route.request().method() !== "GET") return route.continue();
			const response = await route.fetch();
			await saved;
			await new Promise(done => setTimeout(done, 300));
			await route.fulfill({response});
			held++;
		});
		await page.getByRole("button", {name: "Save", exact: true}).click();
		await expect.poll(() => held).toBeGreaterThan(0);
		await page.unroute(`**/api/parties/${party.id}`);
		// The DM gets the new values without a change of the player.
		await page.goto(`/#/party/${party.id}`);
		await expect(page.locator(".crew-stats")).toContainText("+2+1d6");
		await page.goto(`/#/c/${character.id}/sheet`);
		await expect(save).toContainText("+3+1d6");
		await expect(initiative).toContainText("+2+1d6");
		await expect(page.locator(".stat-strip .stat", {hasText: "Proficiency"})).toContainText("1d6");
		await page.getByRole("button", {name: "Advantage", exact: true}).click();
		const [request] = await Promise.all([page.waitForRequest(r => /\/roll/.test(r.url()) && r.method() === "POST"), save.click()]);
		expect(request.postDataJSON()).toMatchObject({expression: "1d20+3+1d6", mode: "advantage"});
		await page.goto(`/#/party/${party.id}`);
		await expect(page.locator(".roll-log")).toContainText("1d20+3+1d6 · advantage");
	} finally {
		await page.request.delete(`/api/characters/${character.id}`, {headers});
	}
});

test("a variant for the rests: the dialog shows the time and the spell slots that return", async () => {
	const headers = {"X-Requested-With": "ledger"};
	const call = async (method, path, data) => (await page.request[method](`/api${path}`, {headers, data})).json();
	const party = await variantParty("Rest Group");
	await call("put", `/parties/${party.id}`, {variants: {rests: "heroic"}});
	const {character} = await call("post", "/characters", {data: {schema: 1, name: "Rest Hero", ruleset: "2024", species: {key: "testling|tst"}, levels: [{class: "wizard|tst", hp: 6}, {class: "wizard|tst", hp: 4}, {class: "wizard|tst", hp: 4}], state: {slotsUsed: [3, 1, 0, 0, 0, 0, 0, 0, 0]}}});
	await call("post", "/parties/join", {partyId: party.id, characterId: character.id});
	const rest = name => page.getByRole("button", {name, exact: true}).first();
	const dialog = page.getByRole("dialog");
	try {
		await page.goto(`/#/c/${character.id}/sheet`);
		await page.reload();
		await expect(page.locator(".sheet-name")).toHaveText("Rest Hero");
		await rest("Short rest").click();
		await expect(page.getByTestId("rest-time")).toHaveText("Epic heroism: a short rest takes 5 minutes.");
		await dialog.getByRole("button", {name: "Cancel"}).click();
		await rest("Long rest").click();
		await expect(page.getByTestId("rest-time")).toContainText("1 hour");
		await expect(page.getByTestId("rest-changes")).toContainText("1st-level spell slots that return: 2");
		await dialog.getByRole("checkbox", {name: /8 hours/}).check();
		await expect(page.getByTestId("rest-changes")).toContainText("1st-level spell slots that return: 3");
		await dialog.getByRole("button", {name: "Cancel"}).click();
		await page.goto(`/#/party/${party.id}`);
		await page.getByRole("button", {name: "Tell the group"}).click();
		await page.getByRole("button", {name: "Long rest (1 hour)"}).click();
		await page.goto(`/#/c/${character.id}/sheet`);
		await expect(page.getByTestId("party-signal")).toContainText("It takes 1 hour.");
		await call("put", `/parties/${party.id}`, {variants: null});
		await page.reload();
		await rest("Long rest").click();
		await expect(page.getByTestId("rest-changes")).toContainText("1st-level spell slots that return: 3");
		await expect(page.getByTestId("rest-time")).toHaveCount(0);
		await dialog.getByRole("button", {name: "Cancel"}).click();
	} finally {
		await page.request.delete(`/api/characters/${character.id}`, {headers});
	}
});

test("party settings: Honor and Sanity are abilities of each character, from the builder to the list of the DM", async () => {
	const headers = {"X-Requested-With": "ledger"};
	const call = async (method, path, data) => (await page.request[method](`/api${path}`, {headers, data})).json();
	const party = await variantParty("Honor Group");
	const base = {str: 15, dex: 13, con: 14, int: 8, wis: 12, cha: 10};
	const {character} = await call("post", "/characters", {data: {schema: 1, name: "Honor Hero", ruleset: "2024", abilities: {method: "standard", base}, species: {key: "testling|tst"}, levels: [{class: "fighter|tst", hp: 10}]}});
	await call("post", "/parties/join", {partyId: party.id, characterId: character.id});
	const card = name => page.locator(".ability-card", {hasText: name});
	const setVariant = async (label, value) => {
		await page.goto(`/#/party/${party.id}/settings`);
		await page.getByLabel(label, {exact: true}).selectOption({label: value});
		const saved = page.waitForResponse(r => r.request().method() === "PATCH" && r.url().includes(character.id));
		await page.getByRole("button", {name: "Save", exact: true}).click();
		expect((await saved).status()).toBe(200);
	};
	try {
		await page.goto(`/#/c/${character.id}/sheet`);
		await page.reload();
		await expect(page.locator(".ability-card")).toHaveCount(6);
		await setVariant("Honor", "Honor score");
		await setVariant("Sanity", "Sanity score");
		// The DM sees the score that counts until the player answers.
		const row = page.locator(".crew-row", {hasText: "Honor Hero"});
		await page.goto(`/#/party/${party.id}`);
		await expect(row).toContainText(/HON\s*11/i);
		await expect(row).toContainText(/SAN\s*11/i);

		await page.goto(`/#/c/${character.id}/build/abilities`);
		await expect(page.getByText("New in your party: Honor, Sanity.")).toBeVisible();
		await page.getByRole("button", {name: "Keep 11 for Honor"}).click();
		await expect(page.getByText("New in your party: Sanity.")).toBeVisible();
		await page.getByRole("combobox", {name: "Sanity"}).selectOption("15");
		await expect(page.getByText(/New in your party/)).toHaveCount(0);
		await expect(page.getByRole("combobox", {name: "Strength"})).toHaveValue("11");

		await page.goto(`/#/c/${character.id}/sheet`);
		await expect(page.locator(".ability-card")).toHaveCount(8);
		await expect(card("Sanity")).toContainText("15");
		await page.getByRole("button", {name: "Advantage", exact: true}).click();
		await card("Sanity").getByTitle(/ability check/i).click();
		await expect(page.getByText(/Sanity check/).first()).toBeVisible();
		await card("Honor").locator(".ability-save").click();
		await expect(page.getByText(/Honor save/i).first()).toBeVisible();
		await page.getByRole("button", {name: "Sanity - 1"}).click();
		await expect(card("Sanity")).toContainText("14");
		await expect(card("Sanity").getByRole("group")).toContainText("−1");
		await expect.poll(async () => (await call("get", `/characters/${character.id}`)).character.data.state.scoreChange).toEqual({san: -1});

		// Without Honor, its score stays in the document. Later the DM takes it back in.
		await setVariant("Honor", "None - the standard rules");
		await page.goto(`/#/c/${character.id}/sheet`);
		await expect(page.locator(".ability-card")).toHaveCount(7);
		expect((await call("get", `/characters/${character.id}`)).character.data.abilities.more).toEqual({hon: 11, san: 15});
	} finally {
		await page.request.delete(`/api/characters/${character.id}`, {headers});
	}
});

test("party settings: with spell points, a cast spends points, and without them the spell slots are back", async () => {
	const headers = {"X-Requested-With": "ledger"};
	const call = async (method, path, data) => (await page.request[method](`/api${path}`, {headers, data})).json();
	const party = await variantParty("Points Group");
	const priest = priestCharacter("Points Priest");
	const {character} = await call("post", "/characters", {data: {...priest, state: {...priest.state, slotsUsed: [1, 0, 0, 0, 0, 0, 0, 0, 0]}}});
	await call("post", "/parties/join", {partyId: party.id, characterId: character.id});
	const panel = page.getByTestId("spell-points");
	const dialog = page.getByRole("dialog");
	const setVariant = async label => {
		await page.goto(`/#/party/${party.id}/settings`);
		await page.getByLabel("Spell slots", {exact: true}).selectOption({label});
		await page.getByRole("button", {name: "Save", exact: true}).click();
		await expect(page.getByText("Saved").first()).toBeVisible();
	};
	const openSpells = async () => {
		await page.goto(`/#/c/${character.id}/sheet`);
		await expect(page.locator(".sheet-name")).toHaveText("Points Priest");
		await page.getByRole("tab", {name: "Spells"}).click();
	};
	try {
		await setVariant("Spell points");
		await openSpells();
		// Level 3 has 14 points. The spent slot of level 1 counts as 2 of them.
		await expect(panel.locator(".counter")).toContainText("12 / 14");
		await expect(page.getByRole("heading", {name: "Spell slots"})).toHaveCount(0);
		await page.getByRole("button", {name: "Cast Quick Word", exact: true}).click();
		await expect(dialog.getByText("1st-level slot: 2 spell points (12 of 14 left)")).toBeVisible();
		await dialog.getByText("2nd-level slot: 3 spell points").click();
		await dialog.getByRole("button", {name: "Cast", exact: true}).click();
		await expect(dialog.getByRole("status")).toContainText("Cast at 2nd level for 3 spell points.");
		await dialog.getByRole("button", {name: "Close", exact: true}).last().click();
		await expect(panel.locator(".counter")).toContainText("9 / 14");
		await panel.getByRole("button", {name: "Give a 1st-level spell slot back"}).click();
		await expect(panel.locator(".counter")).toContainText("11 / 14");
		// Without enough points, the cast is off.
		const change = panel.getByLabel("Spell points change");
		await change.fill("=1");
		await change.press("Enter");
		await expect(panel.getByRole("button", {name: "Use a 1st-level spell slot"})).toBeDisabled();
		await page.getByRole("button", {name: "Cast Quick Word", exact: true}).click();
		await expect(dialog.getByTestId("cast-no-slot")).toContainText("cannot make a slot of level 1 or higher");
		await expect(dialog.getByRole("button", {name: "Cast", exact: true})).toBeDisabled();
		await dialog.getByRole("button", {name: "Cancel"}).click();
		await expect.poll(async () => (await call("get", `/characters/${character.id}`)).character.data.state.spellPoints).toEqual({used: 13, high: []});
		await page.goto(`/#/party/${party.id}`);
		await expect(page.locator(".crew-row")).toContainText("Spell points 1/14");
		// Without the variant, the slots are as they were.
		await setVariant("None - the standard rules");
		await openSpells();
		await expect(panel).toHaveCount(0);
		await expect(page.getByRole("group", {name: "1st slots"}).locator(".pip.used")).toHaveCount(1);
	} finally {
		await page.request.delete(`/api/characters/${character.id}`, {headers});
	}
});

test("party settings: a book adds its skills to every sheet, and a new character takes one in the place of another", async () => {
	const headers = {"X-Requested-With": "ledger"};
	const call = async (method, path, data) => (await page.request[method](`/api${path}`, {headers, data})).json();
	const skill = [["Cooking", "wis"], ["Harvesting", "dex"]].map(([name, ability]) => ({name, source: "Arcadia11", ability, entries: ["x"]}));
	const {homebrew} = await call("post", "/homebrew", {name: "Kitchen Test", json: JSON.stringify({_meta: {sources: [{json: "Arcadia11", abbreviation: "KT", full: "Kitchen Test"}], edition: "one"}, skill})});
	const party = await variantParty("Kitchen Group");
	const {character} = await call("post", "/characters", {data: {schema: 1, name: "Kitchen Hero", ruleset: "2024", species: {key: "testling|tst"}, background: {key: "sentinel|tst"}, levels: [{class: "fighter|tst", hp: 10}]}});
	await call("post", "/parties/join", {partyId: party.id, characterId: character.id});
	const skills = page.locator(".skill-list li");
	try {
		await expect.poll(async () => (await (await page.request.get("/api/data/compendium")).text()).includes("Harvesting")).toBe(true);
		await page.goto(`/#/party/${party.id}/settings`);
		await page.reload();
		const list = page.getByLabel("Skills", {exact: true});
		await expect(list.locator("option")).toHaveText(["None - the standard rules", "Arcadia Issue 11"]);
		await list.selectOption({label: "Arcadia Issue 11"});
		await page.getByRole("button", {name: "Save", exact: true}).click();
		await expect(page.getByText("Saved").first()).toBeVisible();
		await page.goto(`/#/c/${character.id}/sheet`);
		await expect(skills.filter({hasText: "Cooking"})).toBeVisible();
		await expect(skills.filter({hasText: "Athletics"}).getByTitle("Proficient")).toHaveCount(1);
		await page.goto(`/#/c/${character.id}/build/background`);
		await page.locator(".choice[data-choice='bg:skill:swap:athletics']").getByRole("button", {name: "Cooking"}).click();
		await page.goto(`/#/c/${character.id}/sheet`);
		await expect(skills.filter({hasText: "Cooking"}).getByTitle("Proficient")).toHaveCount(1);
		await expect(skills.filter({hasText: "Athletics"}).getByTitle("Proficient")).toHaveCount(0);
	} finally {
		await page.request.delete(`/api/homebrew/${homebrew.id}`, {headers});
		await page.request.delete(`/api/parties/${party.id}`, {headers});
		await page.request.delete(`/api/characters/${character.id}`, {headers});
	}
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
		await extras.getByRole("button", {name: "Add: Boons, transformations and other options"}).click();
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

test("app: a page that opens while the server builds the data waits for them", async () => {
	const states = ["loading", "error", "refreshing"];
	await page.route("**/api/session", async route => {
		const response = await route.fetch();
		const data = states.shift();
		await route.fulfill({response, json: data ? {...await response.json(), data} : await response.json()});
	});
	let loads = 0;
	const count = request => (loads += request.url().endsWith("/api/data/compendium") ? 1 : 0);
	page.on("request", count);
	try {
		await page.goto("/#/");
		await page.reload();
		await expect(page.getByText("Loading rules data...")).toBeVisible();
		await expect(page.getByText("The server could not load the rules data.")).toBeVisible();
		await page.getByRole("button", {name: "Try again"}).click();
		await expect(page.locator(".cards").first()).toBeVisible();
		// The data from before the refresh first, and then the new ones.
		await expect.poll(() => loads).toBe(2);
	} finally {
		page.off("request", count);
		await page.unroute("**/api/session");
	}
});

test("homebrew: a feature whose text names itself shows once", async () => {
	const headers = {"X-Requested-With": "ledger"};
	const ref = {type: "refClassFeature", classFeature: "Echo|Fighter|TST|1|LoopBook"};
	const json = JSON.stringify({
		_meta: {sources: [{json: "LoopBook", abbreviation: "LOO", full: "Loop Book"}], edition: "one"},
		classFeature: [{name: "Echo", source: "LoopBook", className: "Fighter", classSource: "TST", level: 1, entries: ["The echo answers.", ref]}],
		feat: [{name: "Echo Feat", source: "LoopBook", edition: "one", entries: ["You hear it.", ref]}],
	});
	const res = await page.request.post("/api/homebrew", {headers, data: {json, name: "Loop Book"}});
	expect(res.status()).toBe(201);
	const {id} = (await res.json()).homebrew;
	try {
		await expect.poll(async () => (await page.request.get(`/api/homebrew/${id}/findings`)).status()).toBe(200);
		await page.goto("/#/");
		await page.reload();
		await importCharacter({schema: 1, name: "Echo Hero", ruleset: "2024", levels: [{class: "fighter|tst", hp: 10}], pools: {"extra:feats": ["echo feat|loopbook"]}});
		await page.getByRole("tab", {name: "Features"}).click();
		await page.getByText("Echo Feat").first().click();
		await expect(page.getByText("The echo answers.")).toHaveCount(1);
		await expect(page.getByRole("tab", {name: "Features"})).toBeVisible();
	} finally {
		await page.request.delete(`/api/homebrew/${id}`, {headers});
	}
});

test("homebrew: select several files, switch them off and on, and delete them in one step", async () => {
	// Own files for this test. The files of the tests above stay: later tests use them.
	const headers = {"X-Requested-With": "ledger"};
	const ids = {};
	for (const key of ["Alpha", "Beta", "Gamma"]) {
		const json = JSON.stringify({_meta: {sources: [{json: `BulkBook${key}`, abbreviation: `BB:${key[0]}`, full: `Bulk ${key}`}]}, feat: [{name: `Bulk Feat ${key}`, source: `BulkBook${key}`, entries: ["A test feat."]}]});
		const res = await page.request.post("/api/homebrew", {headers, data: {json, name: `Bulk ${key}`}});
		expect(res.status()).toBe(201);
		ids[key] = (await res.json()).homebrew.id;
	}
	const changes = [];
	const record = request => {
		if (request.method() !== "GET" && request.url().includes("/api/homebrew")) changes.push(`${request.method()} ${new URL(request.url()).pathname}`);
	};
	page.on("request", record);
	try {
		await page.goto("/#/");
		await page.goto("/#/homebrew");
		const row = name => page.locator(".brew-table tr", {hasText: name});
		const bar = page.getByRole("group", {name: "Selected files"});
		const search = page.getByRole("searchbox", {name: "Search the files"});
		await expect(row("Practice Magic")).toBeVisible();
		await expect(bar.getByRole("button", {name: "Delete"})).toBeDisabled();

		// "Select all" takes the files that the search shows, and no others.
		await search.fill("bulk");
		await expect(page.locator(".brew-table tr")).toHaveCount(3);
		await bar.getByRole("checkbox", {name: "Select all shown (3)"}).check();
		await expect(bar).toContainText("3 selected");
		await expect(bar.getByRole("button", {name: "Switch on"})).toBeDisabled();
		await bar.getByRole("button", {name: "Switch off"}).click();
		await expect(page.getByText("Files switched off: 3")).toBeVisible();
		await expect(page.locator(".brew-table .tag-off")).toHaveCount(3);
		await expect(bar).toContainText("0 selected");
		await search.fill("");
		await expect(row("Practice Magic").locator(".tag-off")).toHaveCount(0);

		await search.fill("bulk");
		await bar.getByRole("checkbox", {name: "Select all shown (3)"}).check();
		await bar.getByRole("button", {name: "Switch on"}).click();
		await expect(page.locator(".brew-table .tag-off")).toHaveCount(0);

		// A selection stays when the search hides it, and the bar says so. A click on the name selects too.
		await search.fill("");
		await row("Bulk Alpha").getByRole("checkbox", {name: "Select Bulk Alpha"}).check();
		await row("Bulk Beta").getByText("Bulk Beta", {exact: true}).click();
		await row("Bulk Gamma").getByRole("checkbox", {name: "Select Bulk Gamma"}).check();
		await expect(bar.getByRole("checkbox")).toHaveJSProperty("indeterminate", true);
		await search.fill("alpha");
		await expect(bar).toContainText("3 selected, 2 not shown by the search");

		// One dialog names every file, also the hidden ones. "Cancel" deletes nothing.
		await bar.getByRole("button", {name: "Delete"}).click();
		const dialog = page.getByRole("dialog");
		await expect(dialog.locator("li")).toContainText(["Bulk Alpha", "Bulk Beta", "Bulk Gamma"]);
		await dialog.getByRole("button", {name: "Cancel"}).click();
		await search.fill("");
		await expect(bar).toContainText("3 selected");

		// The bar stays in reach at the end of a long list, and nothing scrolls sideways.
		for (const [width, height] of [[1500, 420], [390, 560]]) {
			await page.setViewportSize({width, height});
			await page.locator(".brew-table tr").last().evaluate(el => el.scrollIntoView({block: "end"}));
			await expect(bar.getByRole("button", {name: "Delete"}), `the bar at ${width} px`).toBeInViewport({ratio: 1});
			const covered = await page.evaluate(() => document.querySelector(".page__nav").getBoundingClientRect().bottom - document.querySelector(".brew-bar").getBoundingClientRect().top);
			expect(covered, `the page menu does not cover the bar at ${width} px`).toBeLessThanOrEqual(1);
			// One line for the check boxes, and one for "Select all" and the names.
			const lefts = selector => page.locator(selector).evaluateAll(els => [...new Set(els.map(el => Math.round(el.getBoundingClientRect().left)))]);
			expect(await lefts(".brew-bar input[type=checkbox], .brew-table input[type=checkbox]"), `check boxes in one line at ${width} px`).toHaveLength(1);
			expect(await lefts(".brew-bar .brew-check span, .brew-table .brew-name"), `names in one line at ${width} px`).toHaveLength(1);
			const sideways = await page.evaluate(() => Math.max(
				document.documentElement.scrollWidth - document.documentElement.clientWidth,
				document.querySelector(".brew-table").scrollWidth - document.querySelector(".brew-table").clientWidth,
			));
			expect(sideways, `no sideways scrolling at ${width} px`).toBeLessThanOrEqual(0);
		}
		await page.setViewportSize({width: 1280, height: 720});

		// Another window removes one file first. The others are still deleted, and the message names that file.
		expect((await page.request.delete(`/api/homebrew/${ids.Gamma}`, {headers})).status()).toBe(200);
		await bar.getByRole("button", {name: "Delete"}).click();
		changes.length = 0;
		await dialog.getByRole("button", {name: "Delete files (3)"}).click();
		const failure = page.locator(".brew-failed");
		await expect(failure).toContainText("Bulk Gamma: already removed");
		await expect(failure.locator("li")).toHaveCount(1);
		await expect(page.getByText("Files deleted: 2")).toBeVisible();
		expect(changes).toEqual(["POST /api/homebrew/bulk"]);
		for (const name of ["Bulk Alpha", "Bulk Beta", "Bulk Gamma"]) await expect(row(name)).toHaveCount(0);
		await expect(row("Practice Magic")).toBeVisible();
		await expect(row("Partner One")).toBeVisible();
		await expect(bar).toContainText("0 selected");
		await failure.getByRole("button", {name: "Close"}).click();
		await expect(failure).toHaveCount(0);

		// A failure stays in sight also when the list is empty afterwards. The server answers are fake here.
		let files = [{id: "0123456789abcdef0123456789abcdef", name: "Last File", uploadedBy: "gamemaster", count: 1, sources: [{json: "LastBook", abbreviation: "LB", full: "Last File"}], mine: true, disabled: false, quarantined: null}];
		await page.route(/\/api\/homebrew$/, route => route.fulfill({json: {homebrew: files}}));
		await page.route("**/api/homebrew/bulk", route => {
			const answer = {done: [], failed: [{id: files[0].id, name: files[0].name, reason: "failed"}]};
			files = [];
			return route.fulfill({json: answer});
		});
		await page.goto("/#/");
		await page.goto("/#/homebrew");
		await bar.getByRole("checkbox", {name: "Select all (1)"}).check();
		await bar.getByRole("button", {name: "Delete"}).click();
		await dialog.getByRole("button", {name: "Delete files (1)"}).click();
		await expect(page.getByText("No homebrew uploaded yet.")).toBeVisible();
		await expect(failure).toContainText("Last File: the server could not save the change");
	} finally {
		await page.unroute(/\/api\/homebrew$/);
		await page.unroute("**/api/homebrew/bulk");
		page.off("request", record);
		await page.setViewportSize({width: 1280, height: 720});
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
	await expect(page.getByTestId("invite-code")).toHaveText(/^[A-Z0-9]{8}$/);
	await partyPage("Initiative").click();
	const rows = page.locator(".init-row");
	const names = () => rows.locator(".init-row__who b").allTextContents();
	const value = name => page.getByLabel(`Initiative: ${name}`, {exact: true});
	// The table: names without a character, and every value typed.
	await page.getByLabel("Players without a character in the app").fill("Anna, Ben");
	await page.getByRole("button", {name: "Add names"}).click();
	await page.getByLabel("How many").fill("2");
	await page.fill("input[placeholder='Search monsters...']", "test");
	await page.locator("li", {hasText: "Test Goblin"}).getByRole("button", {name: "Add"}).click();
	await expect(rows).toHaveCount(4);
	await expect(page.getByText("0 of 4 have a value")).toBeVisible();
	// Without values, the start asks first.
	await page.getByRole("button", {name: "Start the fight"}).click();
	await expect(page.getByRole("dialog")).toContainText("No value yet: 4 of 4.");
	await expect(page.getByRole("dialog").getByRole("button", {name: "Roll them and start"})).toBeVisible();
	await page.getByRole("dialog").getByRole("button", {name: "Cancel"}).click();
	await expect(page.getByText("Before the fight")).toBeVisible();
	await value("Anna").fill("12");
	await value("Anna").press("Enter");
	await expect(value("Ben")).toBeFocused();
	await page.keyboard.type("19");
	await page.keyboard.press("Enter");
	// One value counts for both goblins.
	await page.keyboard.type("15");
	await page.keyboard.press("Enter");
	await expect(value("Test Goblin 2")).toHaveValue("15");
	await page.getByRole("button", {name: "Start the fight"}).click();
	await expect.poll(names).toEqual(["Ben", "Test Goblin 1", "Test Goblin 2", "Anna"]);
	// A late figure without hit points comes in at its place, and the turn stays where it is.
	await page.getByLabel("How many").fill("1");
	const own = page.locator(".init-own");
	await own.getByLabel("Name").fill("Shadow");
	await own.getByLabel("Initiative").fill("25");
	await own.getByRole("button", {name: "Add"}).click();
	await expect.poll(names).toEqual(["Shadow", "Ben", "Test Goblin 1", "Test Goblin 2", "Anna"]);
	await expect(page.locator(".init-row.current")).toContainText("Ben");
	// The app rolls for one of them.
	await page.getByRole("button", {name: "Roll in the app: Shadow"}).click();
	await expect(value("Shadow")).not.toHaveValue("");
	const hp = page.getByLabel("Hit points: Test Goblin 1");
	const full = Number(await hp.inputValue());
	await hp.fill("-3");
	await hp.press("Enter");
	await expect(hp).toHaveValue(String(full - 3));
	for (let i = 0; i < 5; i++) await page.getByRole("button", {name: /^Next turn/}).click();
	await expect(page.getByText("Round 2")).toBeVisible();
	await page.waitForTimeout(1000);
	await page.reload();
	await expect(page.getByText("Round 2")).toBeVisible();
	await expect(hp).toHaveValue(String(full - 3));
	// Without a connection the list goes on, and it is sent later.
	await page.context().setOffline(true);
	await page.getByRole("button", {name: "End the fight"}).click();
	await page.getByRole("dialog").getByRole("button", {name: "End the fight"}).click();
	await expect(rows).toHaveCount(2);
	await expect(page.getByText("The server does not answer.")).toBeVisible();
	await page.context().setOffline(false);
	await expect(page.getByText("The server does not answer.")).toHaveCount(0, {timeout: 15000});
	await page.reload();
	await expect.poll(names).toHaveLength(2);
	await expect(value("Anna")).toHaveValue("");
});

test("initiative: the DM sets conditions with the mouse and the keyboard, and a character has those of its sheet", async () => {
	const headers = {"X-Requested-With": "ledger"};
	const json = JSON.stringify({_meta: {sources: [{json: "HBDizzy", full: "Book of Dizzy", abbreviation: "DIZ"}], edition: "one"}, condition: [{name: "Moss Dizzy", source: "HBDizzy", entries: ["You turn in circles."]}]});
	const {homebrew} = await (await page.request.post("/api/homebrew", {headers, data: {json, name: "Book of Dizzy"}})).json();
	const {party} = await (await page.request.post("/api/parties", {headers, data: {name: "Dizzy Walk", ruleset: "2024"}})).json();
	const {character} = await (await page.request.post("/api/characters", {headers, data: {data: {...newCharacter({ruleset: "2024", name: "Wobbly Wim"}), state: {...newState(), conditions: ["poisoned|tst"], exhaustion: 2}}}})).json();
	await page.request.post("/api/parties/join", {headers, data: {partyId: party.id, characterId: character.id}});
	const row = name => page.locator(".init-row", {hasText: name});
	const labels = name => row(name).locator(".cond-chip");
	const dialog = name => page.getByRole("dialog", {name: `Conditions: ${name}`});
	try {
		await expect.poll(async () => (await (await page.request.get("/api/data/compendium")).text()).includes("Moss Dizzy")).toBe(true);
		await page.goto(`/#/party/${party.id}/initiative`);
		await page.reload(); // the data now has the homebrew
		await page.getByRole("button", {name: "Add the party"}).click();
		await page.getByLabel("Players without a character in the app").fill("Anna");
		await page.getByRole("button", {name: "Add names"}).click();
		await page.locator(".init-own").getByLabel("Name").fill("Shadow");
		await page.locator(".init-own").getByRole("button", {name: "Add"}).click();
		await expect(labels("Wobbly Wim")).toHaveText(["Poisoned", "Exhaustion 2"]);
		await expect(row("Wobbly Wim").getByRole("button", {name: "Conditions: Wobbly Wim"})).toHaveCount(0);
		await row("Shadow").getByRole("button", {name: "Conditions: Shadow"}).click();
		// The rules of the party and the homebrew, but not the conditions of the old rules.
		await expect(dialog("Shadow").locator(".chip")).toHaveText(["Moss Dizzy", "Test Wobble"]);
		await dialog("Shadow").getByRole("button", {name: "Test Wobble", exact: true}).click();
		await dialog("Shadow").getByRole("button", {name: "Moss Dizzy", exact: true}).click();
		await dialog("Shadow").getByRole("button", {name: "Done"}).click();
		await expect(labels("Shadow")).toHaveText(["Test Wobble", "Moss Dizzy"]);
		await labels("Shadow").last().click();
		await expect(page.getByRole("dialog")).toContainText("You turn in circles.");
		await page.keyboard.press("Escape");
		// The keyboard, for a player without a character in the app.
		await row("Anna").getByRole("button", {name: "Conditions: Anna"}).press("Enter");
		await dialog("Anna").getByRole("button", {name: "Test Wobble", exact: true}).press("Space");
		await page.keyboard.press("Escape");
		await expect(row("Anna").getByRole("button", {name: "Conditions: Anna"})).toBeFocused();
		await expect(labels("Anna")).toHaveText(["Test Wobble"]);
		await row("Shadow").getByRole("button", {name: "Conditions: Shadow"}).click();
		await dialog("Shadow").getByRole("button", {name: "Moss Dizzy", exact: true}).click();
		await page.keyboard.press("Escape");
		await expect(labels("Shadow")).toHaveText(["Test Wobble"]);
		await expect.poll(async () => (await (await page.request.get(`/api/parties/${party.id}/initiative`)).json()).initiative.combatants.map(c => c.conditions)).toEqual([[], ["test wobble|xphb"], ["test wobble|xphb"]]);
	} finally {
		await page.request.delete(`/api/parties/${party.id}`, {headers});
		await page.request.delete(`/api/characters/${character.id}`, {headers});
		await page.request.delete(`/api/homebrew/${homebrew.id}`, {headers});
	}
});

test("initiative: the DM takes steps back, and the value of a player stays", async () => {
	const headers = {"X-Requested-With": "ledger"};
	const {party} = await (await page.request.post("/api/parties", {headers, data: {name: "Second Thoughts", ruleset: "2024"}})).json();
	const {character} = await (await page.request.post("/api/characters", {headers, data: {data: newCharacter({ruleset: "2024", name: "Hasty Hal"})}})).json();
	await page.request.post("/api/parties/join", {headers, data: {partyId: party.id, characterId: character.id}});
	const names = () => page.locator(".init-row .init-row__who b").allTextContents();
	const undo = page.locator(".init-undo");
	const takeBack = async step => {
		await expect(undo).toHaveAccessibleName(`Undo: ${step}`);
		await undo.click();
	};
	try {
		await page.goto(`/#/party/${party.id}/initiative`);
		await expect(undo).toBeDisabled();
		await page.getByRole("button", {name: "Add the party"}).click();
		const own = page.locator(".init-own");
		for (const [name, value] of [["Shadow", "15"], ["Lurker", "8"]]) {
			await own.getByLabel("Name").fill(name);
			await own.getByLabel("Initiative").fill(value);
			await own.getByLabel("HP").fill("20");
			await own.getByRole("button", {name: "Add"}).click();
		}
		await page.getByRole("button", {name: "Start the fight"}).click();
		await page.getByRole("dialog").getByRole("button", {name: "Start without them"}).click();
		await expect.poll(names).toEqual(["Shadow", "Lurker", "Hasty Hal"]);
		const hp = page.getByLabel("Hit points: Shadow");
		await hp.fill("-7");
		await hp.press("Enter");
		await page.getByRole("button", {name: "Remove: Lurker"}).click();
		await page.getByRole("button", {name: /^Next turn/}).click();
		await expect(page.locator(".init-row.current")).toContainText("Hasty Hal");
		await expect(undo).toContainText("Next turn");
		// The player is faster than the undo. The steps stay while the DM looks at another page.
		await expect.poll(async () => (await (await page.request.get(`/api/parties/${party.id}/initiative`)).json()).initiative.turn).toBe(1);
		await page.request.post(`/api/parties/${party.id}/initiative/submit`, {headers, data: {characterId: character.id, value: 18}});
		await expect.poll(names).toEqual(["Hasty Hal", "Shadow"]);
		await partyPage("Notes").click();
		await partyPage("Initiative").click();
		await takeBack("Next turn");
		await expect(page.locator(".init-row.current")).toContainText("Shadow");
		await takeBack("Lurker: removed");
		await expect.poll(names).toEqual(["Hasty Hal", "Shadow", "Lurker"]);
		await expect(hp).toHaveValue("13");
		await takeBack("Shadow: 7 damage");
		await expect(hp).toHaveValue("20");
		await page.getByRole("button", {name: "End the fight"}).click();
		await page.getByRole("dialog").getByRole("button", {name: "End the fight"}).click();
		await expect.poll(names).toEqual(["Hasty Hal"]);
		await takeBack("End the fight");
		await expect.poll(names).toEqual(["Hasty Hal", "Shadow", "Lurker"]);
		await expect(page.getByLabel("Initiative: Hasty Hal", {exact: true})).toHaveValue("18");
		await expect.poll(async () => (await (await page.request.get(`/api/parties/${party.id}/initiative`)).json()).initiative.combatants.map(c => [c.name, c.init, c.hp])).toEqual([["Hasty Hal", 18, undefined], ["Shadow", 15, 20], ["Lurker", 8, 20]]);
	} finally {
		await page.request.delete(`/api/parties/${party.id}`, {headers});
		await page.request.delete(`/api/characters/${character.id}`, {headers});
	}
});

test("initiative: a change without a connection stays when the DM leaves the page, and a newer one on the server is safe", async () => {
	const headers = {"X-Requested-With": "ledger"};
	const {party} = await (await page.request.post("/api/parties", {headers, data: {name: "Bad Weather", ruleset: "2024"}})).json();
	const url = `/api/parties/${party.id}/initiative`;
	const stored = async () => (await (await page.request.get(url)).json()).initiative;
	const figure = (id, name, init) => ({id, kind: "npc", name, init, hp: 20, hpMax: 20});
	const hp = name => page.getByLabel(`Hit points: ${name}`);
	const damage = async (name, n) => {
		await hp(name).fill(`-${n}`);
		await hp(name).press("Enter");
	};
	const question = page.getByRole("dialog", {name: "Leave the page"});
	const clash = page.getByRole("alert").filter({hasText: "These values also changed on the server"});
	const leave = async () => {
		await partyPage("Notes").click();
		await question.getByRole("button", {name: "Leave the page"}).click();
		await expect(page.locator(".init-bar")).toHaveCount(0);
	};
	try {
		await page.request.put(url, {headers, data: {initiative: {started: true, round: 1, turn: 0, combatants: [figure("shadow-0001", "Shadow", 15), figure("lurker-0001", "Lurker", 8)]}}});
		await page.goto(`/#/party/${party.id}/initiative`);
		// With a connection, nothing asks, also right after a change.
		await damage("Shadow", 1);
		await partyPage("Notes").click();
		await expect(page.locator(".init-bar")).toHaveCount(0);
		await expect(question).toHaveCount(0);
		expect((await stored()).combatants[0].hp).toBe(19);
		await partyPage("Initiative").click();
		await expect(hp("Shadow")).toHaveValue("19");
		// Without one, the page asks. "Cancel" stays here, and the change is still there after the DM left.
		await page.context().setOffline(true);
		await damage("Shadow", 7);
		await partyPage("Notes").click();
		await expect(question).toContainText("not on the server yet");
		await question.getByRole("button", {name: "Cancel"}).click();
		await expect(page).toHaveURL(/\/initiative$/);
		await leave();
		await partyPage("Initiative").click();
		await expect(hp("Shadow")).toHaveValue("12");
		await leave();
		await page.context().setOffline(false);
		await partyPage("Initiative").click();
		await expect(hp("Shadow")).toHaveValue("12");
		await expect.poll(async () => (await stored()).combatants.map(c => c.hp)).toEqual([12, 20]);
		// The same value changes on the server too, for example on the phone of the DM.
		await page.context().setOffline(true);
		await damage("Lurker", 5);
		await expect(page.getByText("The server does not answer.")).toBeVisible();
		await leave();
		const now = await stored();
		await page.request.put(url, {headers, data: {version: now.version, initiative: {...now, combatants: now.combatants.map(c => (c.name === "Lurker" ? {...c, hp: 3} : c))}}});
		await page.context().setOffline(false);
		await partyPage("Initiative").click();
		await expect(clash).toContainText("Lurker");
		await expect(hp("Lurker")).toHaveValue("15");
		await page.waitForTimeout(600);
		expect((await stored()).combatants[1].hp).toBe(3);
		await clash.getByRole("button", {name: "Discard my changes"}).click();
		await expect(hp("Lurker")).toHaveValue("3");
		await expect(clash).toHaveCount(0);
		await partyPage("Notes").click();
		await expect(page.locator(".init-bar")).toHaveCount(0);
	} finally {
		await page.context().setOffline(false);
		await page.request.delete(`/api/parties/${party.id}`, {headers});
	}
});

test("initiative: the name of a monster opens its stat block for the DM", async () => {
	const headers = {"X-Requested-With": "ledger"};
	const monster = {name: "Moss Lurker", source: "HBMoss", size: ["M"], type: "plant", ac: [12], hp: {average: 9, formula: "2d8"}, dex: 12, cr: "1/2", action: [{name: "Moss Slap", entries: ["A test."]}]};
	const json = JSON.stringify({_meta: {sources: [{json: "HBMoss", full: "Book of Moss", abbreviation: "MOSS"}], edition: "one"}, monster: [monster]});
	const {homebrew} = await (await page.request.post("/api/homebrew", {headers, data: {json, name: "Book of Moss"}})).json();
	const {party} = await (await page.request.post("/api/parties", {headers, data: {name: "Moss Walk", ruleset: "2024"}})).json();
	try {
		await page.goto(`/#/party/${party.id}/initiative`);
		await page.getByLabel("Players without a character in the app").fill("Anna");
		await page.getByRole("button", {name: "Add names"}).click();
		const own = page.locator(".init-own");
		await own.getByLabel("Name").fill("Shadow");
		await own.getByRole("button", {name: "Add"}).click();
		for (const [search, name] of [["test gob", "Test Goblin"], ["moss", "Moss Lurker"]]) {
			await page.getByPlaceholder("Search monsters...").fill(search);
			await page.locator("li", {hasText: name}).getByRole("button", {name: "Add"}).click();
		}
		const nameOf = name => page.locator(".init-row__who").getByRole("button", {name, exact: true});
		const dialog = page.getByRole("dialog");
		await expect(page.locator(".init-row")).toHaveCount(4);
		// A player and a monster that the DM typed have no stat block.
		await expect(page.locator(".init-row__who").getByRole("button")).toHaveCount(2);
		await nameOf("Test Goblin").click();
		await expect(dialog.locator(".stats__name")).toContainText("Test Goblin");
		await page.keyboard.press("Escape");
		await expect(dialog).toHaveCount(0);
		await expect(nameOf("Test Goblin")).toBeFocused();
		// Homebrew works too, and with the keyboard.
		await nameOf("Moss Lurker").press("Enter");
		await expect(dialog).toContainText("Moss Slap");
		await dialog.getByRole("button", {name: "Close"}).click();
		await expect(nameOf("Moss Lurker")).toBeFocused();
		// The list keeps a monster that the data does not have any more.
		await expect.poll(async () => (await (await page.request.get(`/api/parties/${party.id}/initiative`)).json()).initiative.combatants.length).toBe(4);
		await page.request.delete(`/api/homebrew/${homebrew.id}`, {headers});
		await expect.poll(async () => (await page.request.get("/api/data/monster?k=moss%20lurker%7Chbmoss")).status()).toBe(404);
		await page.reload();
		await nameOf("Moss Lurker").click();
		await expect(dialog).toContainText("The data has no entry for this monster.");
		await expect(dialog.getByRole("heading", {name: "Moss Lurker"})).toBeVisible();
		await expect(dialog.getByRole("button", {name: "Try again"})).toHaveCount(0);
		await page.keyboard.press("Escape");
		await expect(nameOf("Moss Lurker")).toBeFocused();
		// Without a connection, the monster is not missing. The stat block comes when the connection is back.
		await page.context().setOffline(true);
		await nameOf("Test Goblin").click();
		await expect(dialog.getByRole("alert")).toContainText("The stat block did not load.");
		await expect(dialog.getByRole("heading", {name: "Test Goblin"})).toBeVisible();
		await dialog.getByRole("button", {name: "Try again"}).click();
		await expect(dialog.getByRole("alert")).toContainText("The stat block did not load.");
		await page.context().setOffline(false);
		await dialog.getByRole("button", {name: "Try again"}).click();
		await expect(dialog.locator(".stats__name")).toContainText("Test Goblin");
		await expect(dialog.getByRole("alert")).toHaveCount(0);
		await page.keyboard.press("Escape");
	} finally {
		await page.context().setOffline(false);
		await page.request.delete(`/api/homebrew/${homebrew.id}`, {headers});
		await page.request.delete(`/api/parties/${party.id}`, {headers});
	}
});

test("a roll from an action with a long name is in the log of the party, with a cut label", async () => {
	const headers = {"X-Requested-With": "ledger"};
	const name = "Very long name of an action ".repeat(5).slice(0, 120).trim();
	const {npc} = await (await page.request.post("/api/npcs", {headers, data: {data: {name: "Wordy", ruleset: "2024", action: [{name, entries: ["{@hit 5} to hit."]}]}}})).json();
	const {party} = await (await page.request.post("/api/parties", {headers, data: {name: "Long Words", ruleset: "2024"}})).json();
	try {
		await page.request.put(`/api/parties/${party.id}/initiative`, {headers, data: {initiative: {round: 1, turn: 0, started: false, combatants: [{id: "wordyaaaaaaa", kind: "npc", name: "Wordy", npcId: npc.id}]}}});
		await page.goto(`/#/party/${party.id}/initiative`);
		await page.locator(".init-row__who").getByRole("button", {name: "Wordy", exact: true}).click();
		await page.getByRole("dialog").getByRole("button", {name: "+5", exact: true}).click();
		await expect.poll(async () => (await (await page.request.get(`/api/parties/${party.id}/log`)).json()).log.map(e => e.label)).toEqual([expect.stringMatching(/^Very long name of an action .*…$/)]);
		await page.keyboard.press("Escape");
		// The next test starts with a closed dice log.
		await page.locator(".dice-panel").getByRole("button", {name: "Close"}).click();
	} finally {
		await page.request.delete(`/api/parties/${party.id}`, {headers});
		await page.request.delete(`/api/npcs/${npc.id}`, {headers});
	}
});

test("secret rolls: the switch of the DM, the stat blocks, and the log of the party", async () => {
	const headers = {"X-Requested-With": "ledger"};
	const {party} = await (await page.request.post("/api/parties", {headers, data: {name: "Quiet Dice", ruleset: "2024"}})).json();
	const log = async () => (await (await page.request.get(`/api/parties/${party.id}/log`)).json()).log.map(e => [e.label, e.secret]);
	const panel = page.locator(".dice-panel");
	const rows = page.locator(".roll-log__row");
	const dice = page.locator(".app-nav").getByRole("button", {name: /^Dice/});
	const rollInPanel = async text => {
		await panel.getByPlaceholder("e.g. 2d6+3").fill(text);
		await panel.getByRole("button", {name: "Roll", exact: true}).click();
	};
	try {
		await page.goto(`/#/party/${party.id}`);
		await expect(page.locator(".party-head__name")).toHaveText("Quiet Dice");
		if (!await panel.isVisible()) await dice.click();
		await rollInPanel("1d4+1");
		await expect(rows).toHaveCount(1);
		await panel.getByLabel("Secret").check();
		await expect(panel).toContainText("Only you see your rolls.");
		await rollInPanel("1d4+2");
		await expect(rows.first()).toContainText("Secret (DM only)");
		expect(await log()).toEqual([["1d4+1", false], ["1d4+2", true]]);
		// The switch stays over a reload, and the button of the dice log says it while the panel is closed.
		await page.reload();
		await expect(dice.getByRole("img", {name: "Your rolls are secret"})).toBeVisible();
		await rows.first().getByRole("button", {name: "Show to the players: 1d4+2"}).click();
		await expect(rows.first()).not.toContainText("Secret (DM only)");
		await expect(rows.getByRole("button")).toHaveCount(0);
		expect(await log()).toEqual([["1d4+1", false], ["1d4+2", false]]);

		// A stat block has its own choice. While the switch is on, all rolls are secret.
		await partyPage("Initiative").click();
		await page.getByPlaceholder("Search monsters...").fill("test gob");
		await page.locator("li", {hasText: "Test Goblin"}).getByRole("button", {name: "Add"}).click();
		const openStat = () => page.locator(".init-row__who").getByRole("button", {name: "Test Goblin", exact: true}).click();
		const stat = page.getByRole("dialog");
		await openStat();
		await expect(stat.getByLabel("Secret rolls")).toBeChecked();
		await expect(stat.getByLabel("Secret rolls")).toBeDisabled();
		await page.keyboard.press("Escape");
		if (!await panel.isVisible()) await dice.click();
		await panel.getByLabel("Secret").uncheck();
		await openStat();
		await expect(stat).toContainText("Only you see the rolls from this stat block.");
		await stat.getByRole("button", {name: "+4"}).click();
		await expect.poll(async () => (await log()).at(-1)).toEqual(["Test Blade", true]);
		await stat.getByLabel("Secret rolls").uncheck();
		await expect(stat).toContainText("The players see the rolls from this stat block.");
		await stat.getByRole("button", {name: "1d6 + 2"}).click();
		await expect.poll(log).toHaveLength(4);
		expect((await log()).at(-1)).toEqual(["Test Blade", false]);
		await page.keyboard.press("Escape");
		// The choice stays in this browser, also for the planner of encounters.
		await page.reload();
		await openStat();
		await expect(stat.getByLabel("Secret rolls")).not.toBeChecked();
		await stat.getByLabel("Secret rolls").check();
		// On a phone, the short message says it.
		await page.setViewportSize({width: 390, height: 844});
		await stat.getByRole("button", {name: "+4"}).click();
		await expect(page.locator(".toast").last()).toContainText(/Test Blade: \d+ \(secret\)/);
		await page.keyboard.press("Escape");
	} finally {
		await page.setViewportSize({width: 1280, height: 720});
		await page.request.delete(`/api/parties/${party.id}`, {headers});
	}
});

test("roster: an existing character can join a party later and leave it again", async () => {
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

test("journal: add an entry on the sheet and find it again after a reload", async () => {
	await page.goto("/#/");
	await page.locator(".card", {hasText: "Ser Test"}).getByRole("button", {name: "Sheet"}).click();
	await page.getByRole("tab", {name: "Journal"}).click();
	await expect(page.getByText("The journal has no entries yet.")).toBeVisible();
	await page.getByRole("button", {name: "New entry"}).click();
	await page.getByLabel("Title").fill("The bridge <b>fight</b>");
	await page.getByLabel("Text").fill("We crossed the bridge.\nSecond line.");
	await saved();
	await page.reload();
	await page.getByRole("tab", {name: "Journal"}).click();
	await expect(page.getByLabel("Title")).toHaveValue("The bridge <b>fight</b>");
	await expect(page.getByLabel("Text")).toHaveValue("We crossed the bridge.\nSecond line.");
	await page.getByLabel("Search the journal").fill("no such words");
	await expect(page.getByText("No entry matches.")).toBeVisible();
});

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
	await form.getByRole("button", {name: "Save"}).click();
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
		await edit.getByRole("button", {name: "Save"}).click();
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

test("encounters: suggest monsters, read the difficulty, keep loot, and send the fight to the initiative", async () => {
	await page.goto("/#/parties");
	await page.getByRole("link", {name: "Friday Group"}).click();
	await partyPage("Prepare").click();
	const panel = page.getByRole("region", {name: "Encounters", exact: true});
	await panel.getByLabel("Name of the new encounter").fill("Bridge fight");
	await panel.getByRole("button", {name: "New encounter"}).click();
	const card = panel.getByRole("region", {name: "Bridge fight"});
	await expect(card.getByText("Low: up to")).toBeVisible();

	// The filters of the monster list: ranges, and the words of the stat blocks.
	await card.getByRole("button", {name: "+ Add monsters"}).click();
	const dialog = page.getByRole("dialog");
	const names = () => dialog.locator(".flist__name").allTextContents();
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

test("initiative: the end of a fight becomes a hidden note, and only on a click", async () => {
	const headers = {"X-Requested-With": "ledger"};
	const {party} = await (await page.request.post("/api/parties", {headers, data: {name: "Long Night", ruleset: "2024"}})).json();
	const row = name => page.locator(".init-row", {hasText: name});
	const dialog = page.getByRole("dialog", {name: "End the fight"});
	const notes = async () => (await (await page.request.get(`/api/parties/${party.id}/notes`)).json()).notes;
	try {
		await page.goto(`/#/party/${party.id}/initiative`);
		await page.getByLabel("Players without a character in the app").fill("Anna");
		await page.getByRole("button", {name: "Add names"}).click();
		const own = page.locator(".init-own");
		for (const [name, hp] of [["Brute", "20"], ["Scout", "20"], ["Shade", ""]]) {
			await own.getByLabel("Name").fill(name);
			await own.getByLabel("HP").fill(hp);
			await own.getByRole("button", {name: "Add"}).click();
			await expect(row(name)).toBeVisible();
		}
		await row("Shade").getByRole("button", {name: "Hide from the players: Shade"}).click();
		await page.getByRole("button", {name: "Start the fight"}).click();
		await page.getByRole("button", {name: "Start without them"}).click();
		await row("Brute").getByLabel("Hit points: Brute").fill("0");
		await page.keyboard.press("Enter");
		await row("Scout").getByRole("button", {name: "Remove: Scout"}).click();
		await page.getByRole("button", {name: "End the fight"}).click();
		await dialog.getByRole("button", {name: "Cancel"}).click();
		await expect(row("Brute")).toBeVisible();
		await page.getByRole("button", {name: "End the fight"}).click();
		await dialog.getByRole("button", {name: "Save as a note"}).click();
		await expect(page.getByLabel("Text")).toHaveValue("Rounds: 1\n\nCharacters:\n- Anna\n\nMonsters:\n- Brute: defeated\n- Shade: not defeated (hidden from the players)\n- Scout: removed");
		await expect(page.getByRole("checkbox")).not.toBeChecked();
		// The app keeps nothing before the DM saves it.
		expect(await notes()).toEqual([]);
		await page.getByLabel("Title").fill("The long night");
		await page.getByRole("button", {name: "Add note"}).click();
		await expect(page.locator(".party-note")).toContainText("Brute: defeated");
		expect((await notes()).map(n => [n.title, n.visible])).toEqual([["The long night", false]]);
		await expect(page.getByLabel("Text")).toBeHidden();
		// A fight without a note.
		await partyPage("Initiative").click();
		await expect(page.locator(".init-row")).toHaveCount(1);
		await page.getByRole("button", {name: "Start the fight"}).click();
		await page.getByRole("button", {name: "Start without them"}).click();
		await page.getByRole("button", {name: "End the fight"}).click();
		await dialog.getByRole("button", {name: "End the fight"}).click();
		await partyPage("Notes").click();
		await expect(page.locator(".party-note")).toHaveCount(1);
		await expect(page.getByLabel("Text")).toBeHidden();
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

	// The other party of this DM has the table too. A change in another tab stops the first save, and the next one replaces it.
	await dm.goto(`/#/party/${second.id}/prepare`);
	await box.getByRole("button", {name: "Edit: Rumors"}).click();
	await expect(results).toHaveValue("1-4 The well\n5-8 The well");
	const [table] = (await call(dm, "/api/roll-tables", undefined, "GET")).rollTables;
	await call(dm, `/api/roll-tables/${table.id}`, {...table, name: "Gossip"}, "PUT");
	await results.fill("3 wolves\n2 bears");
	await expect(form).toContainText("This table rolls a d2. Each line counts once.");
	await save.click();
	await expect(form.getByRole("alert")).toContainText("changed in another tab");
	await expect(box.locator(".rtab__name")).toHaveText("Gossip");
	await save.click();
	await expect(form).toHaveCount(0);
	await expect(box.locator(".rtab__name")).toHaveText("Rumors");
	await expect(box.getByRole("button", {name: "Roll d2: Rumors"})).toBeVisible();

	await box.getByRole("button", {name: "Delete Rumors"}).click();
	await dm.getByRole("dialog").getByRole("button", {name: "Delete"}).click();
	await expect(box).toContainText("No roll tables yet");
	for (const context of contexts) await context.close();
});

test("NPCs: the DM copies a monster, changes the copy, and does not lose a change", async ({browser}) => {
	const npcs = page.getByRole("region", {name: "NPCs", exact: true});
	const form = page.locator(".modal--npc");
	const save = form.getByRole("button", {name: "Save", exact: true});
	const prepare = async () => {
		await page.goto("/#/parties");
		await page.getByRole("link", {name: "Friday Group"}).click();
		await partyPage("Prepare").click();
	};
	await prepare();
	await expect(npcs).toContainText("you find them in each of your parties");
	await expect(npcs).toContainText("No NPCs yet");
	await npcs.getByRole("button", {name: "New NPC"}).click();
	await npcs.getByRole("button", {name: "From a monster"}).click();
	const picker = page.getByRole("dialog", {name: "New NPC: choose the monster to copy"});
	await picker.getByPlaceholder("Search monsters...").fill("mock eagle");
	await picker.locator("tr", {hasText: "Mock Eagle"}).first().getByRole("button", {name: "Copy"}).click();

	// The stat block beside the form follows each key.
	const stat = form.locator(".npc-stat");
	await expect(form.getByLabel("Name", {exact: true})).toHaveValue("Mock Eagle");
	await form.getByLabel("Name", {exact: true}).fill("Snik the Sly");
	await form.getByLabel("Private note").fill("Works for the mayor");
	await form.getByLabel("DEX", {exact: true}).fill("18");
	await form.getByLabel("Armor class", {exact: true}).fill("17 (chain mail)");
	await form.getByLabel("Add a skill").selectOption("arcana");
	await expect(stat).toContainText("Snik the Sly");
	await expect(stat).toContainText("17 (chain mail)");
	await expect(stat).toContainText("Arcana -2");
	await form.getByRole("button", {name: "Remove Arcana"}).click();
	await expect(stat).not.toContainText("mayor");
	await form.getByRole("button", {name: "Add a trait"}).click();
	await expect(form.locator(".npc-entry").getByLabel("Name", {exact: true})).toBeFocused();
	await page.keyboard.type("Sneaky");
	await form.getByLabel("Text", {exact: true}).fill("Deals [2d6] extra damage.");
	await expect(stat.getByRole("button", {name: "2d6"})).toBeVisible();

	// The copy has its attack in fields. A changed field changes the sentence.
	const entry = form.locator(".npc-entry").filter({has: page.getByRole("button", {name: /^Talons/})});
	await entry.getByRole("button", {name: /^Talons/}).click();
	await entry.getByLabel("To hit").fill("9");
	// The message of a wrong field appears when the DM leaves it, and does not take the click away from the button below.
	await entry.getByLabel("Range (ft.)").fill("far");
	await entry.getByRole("button", {name: "Add damage"}).click();
	await expect(entry.getByText("The range is a number")).toBeVisible();
	await entry.getByRole("button", {name: "Remove damage 2"}).click();
	await entry.getByLabel("Range (ft.)").fill("30");
	await entry.getByLabel("Dice of damage 1").fill("2x6");
	await save.click();
	await expect(entry.getByText("The damage is dice such as 1d8 + 3, or a number")).toBeVisible();
	await expect(entry.getByLabel("Dice of damage 1")).toBeFocused();
	await entry.getByLabel("Dice of damage 1").fill("2d6+3");
	await entry.getByRole("button", {name: "Add damage"}).click();
	await expect(entry.getByLabel("Dice of damage 2")).toBeFocused();
	await expect(entry.getByText("The damage is dice such as")).toHaveCount(0);
	await page.keyboard.type("1d4");
	await entry.getByLabel("Type of damage 2").selectOption("fire");
	await entry.getByLabel("Extra").fill(", and the target is afraid.");
	const attack = stat.locator(".mon-entry", {hasText: "Talons"});
	const sentence = /\+9 to hit, reach 5 ft\. or range 30 ft\., one target\. Hit: 10 \(2d6 \+ 3\) slashing damage plus 2 \(1d4\) fire damage, and the target is afraid\./;
	await expect(attack).toContainText(sentence);
	await entry.getByRole("button", {name: "Change to free text"}).click();
	await expect(entry.getByLabel("Extra")).toHaveCount(0);
	await expect(attack).toContainText(sentence);
	await entry.getByRole("button", {name: "Change to an attack"}).click();
	await expect(entry.getByLabel("Range (ft.)")).toHaveValue("30");

	// A wrong field stops the save, and the message is at the field.
	await form.getByLabel("Hit points", {exact: true}).fill("many");
	await save.click();
	await expect(form.locator(".field", {hasText: "Hit points"}).getByText("must be a whole number")).toBeVisible();
	await expect(form.getByLabel("Hit points", {exact: true})).toBeFocused();
	await form.getByLabel("Hit points", {exact: true}).fill("31");
	await page.keyboard.press("Enter"); // Enter saves
	await expect(form.getByText("Saved", {exact: true})).toBeVisible();

	// "Back", Escape and a reload do not lose a change.
	await form.getByLabel("STR", {exact: true}).fill("19");
	const question = page.getByRole("dialog", {name: "Discard the changes"});
	await page.evaluate(() => window.history.back());
	await question.getByRole("button", {name: "Cancel"}).click();
	await expect(partyPage("Prepare")).toHaveAttribute("aria-current", "page");
	await expect(form.getByLabel("STR", {exact: true})).toHaveValue("19");
	await page.keyboard.press("Escape");
	await expect(question).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(question).toHaveCount(0);

	// A second tab saves first. Then this tab does not overwrite it, and can keep its own state as a new NPC.
	const context = await browser.newContext({storageState: await page.context().storageState()});
	const other = await context.newPage();
	await other.goto(page.url());
	await other.getByRole("region", {name: "NPCs", exact: true}).getByRole("button", {name: "Snik the Sly", exact: true}).click();
	await other.locator(".modal--npc").getByLabel("Name", {exact: true}).fill("Snik the Second");
	await other.locator(".modal--npc").getByRole("button", {name: "Save", exact: true}).click();
	await expect(other.locator(".modal--npc").getByText("Saved", {exact: true})).toBeVisible();
	await context.close();
	await save.click();
	await expect(form.getByRole("alert")).toContainText("changed in another tab");
	await form.getByRole("button", {name: "Save as a new NPC"}).click();
	await expect(form.getByText("Saved", {exact: true})).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(form).toHaveCount(0);
	const row = name => npcs.locator("tbody tr").filter({has: page.getByRole("button", {name, exact: true})});
	await expect(npcs.locator("tbody tr")).toHaveCount(2);
	await expect(row("Snik the Sly")).toContainText("31");

	await npcs.getByRole("button", {name: "Duplicate Snik the Sly"}).click();
	await expect(row("Snik the Sly (2)")).toBeVisible();
	await npcs.getByRole("button", {name: "Delete Snik the Sly", exact: true}).click();
	await page.getByRole("dialog").getByRole("button", {name: "Delete"}).click();
	await expect(row("Snik the Sly")).toHaveCount(0);
	await npcs.getByRole("button", {name: "Snik the Sly (2)", exact: true}).click();
	await expect(form.getByLabel("Private note")).toHaveValue("Works for the mayor");
	await expect(form.locator(".npc-entry", {hasText: "Sneaky"})).toContainText("Deals [2d6] extra damage.");
	// Without a change, a link closes the form and no question comes.
	await page.evaluate(() => window.history.back());
	await expect(form).toHaveCount(0);
	await expect(question).toHaveCount(0);

	// A long list has a search.
	await page.evaluate(async () => {
		for (let i = 1; i <= 8; i++) await fetch("/api/npcs", {method: "POST", headers: {"X-Requested-With": "ledger", "Content-Type": "application/json"}, body: JSON.stringify({data: {name: `Guard ${i}`}})});
	});
	await prepare();
	await page.reload();
	await npcs.getByRole("searchbox", {name: "Search NPCs..."}).fill("guard 7");
	await expect(npcs.locator("tbody tr")).toHaveCount(1);
	await page.evaluate(async () => {
		const headers = {"X-Requested-With": "ledger"};
		for (const {id} of (await (await fetch("/api/npcs", {headers})).json()).npcs) await fetch(`/api/npcs/${id}`, {method: "DELETE", headers});
	});
});

test("NPCs: an empty form computes its values, and the DM overwrites one and takes it back", async () => {
	const npcs = page.getByRole("region", {name: "NPCs", exact: true});
	const form = page.locator(".modal--npc");
	const stat = form.locator(".npc-stat");
	await page.goto("/#/parties");
	await page.getByRole("link", {name: "Friday Group"}).click();
	await partyPage("Prepare").click();
	await npcs.getByRole("button", {name: "New NPC"}).click();
	await npcs.getByRole("button", {name: "Empty", exact: true}).click();
	await expect(form.getByLabel("Name", {exact: true})).toBeFocused();
	await expect(form.getByLabel("Rules", {exact: true})).toHaveValue("2024");

	// The values follow the scores before the NPC has a name.
	await form.getByLabel("DEX", {exact: true}).fill("16");
	await form.getByLabel("CON", {exact: true}).fill("14");
	await form.getByLabel("Number of hit dice").fill("5");
	await form.getByLabel("Challenge rating").selectOption("5");
	await form.getByLabel("Proficient in saving throws of Dexterity").check();
	await form.getByLabel("Add a skill").selectOption("stealth");
	await form.getByLabel("Proficiency in Stealth").selectOption({label: "Expertise"});
	const save = form.getByLabel("Saving throw of Dexterity", {exact: true});
	const stealth = form.getByLabel("Stealth", {exact: true});
	await expect(form.getByLabel("Proficiency bonus", {exact: true})).toHaveValue("+3");
	await expect(save).toHaveValue("+6");
	await expect(stealth).toHaveValue("+9");
	await expect(stat).toContainText("32 (5d8 + 10)");
	await expect(stat).toContainText("Initiative+3");

	await save.fill("+11");
	await form.getByLabel("Passive Perception", {exact: true}).fill("15");
	await expect(form).toContainText("2 values are overwritten");
	await form.getByLabel("DEX", {exact: true}).fill("20");
	await expect(stealth).toHaveValue("+11");
	await expect(save).toHaveValue("+11");
	await expect(stat).toContainText("DEX +11");
	await form.getByRole("button", {name: "Saving throw of Dexterity is overwritten. Compute it again"}).click();
	await expect(save).toHaveValue("+8");
	await expect(save).toBeFocused();
	// An empty field goes back too.
	await form.getByLabel("Passive Perception", {exact: true}).fill("");
	await page.keyboard.press("Tab");
	await expect(form.getByLabel("Passive Perception", {exact: true})).toHaveValue("10");
	await expect(form).toContainText("follow the scores");

	await form.getByRole("button", {name: "Save", exact: true}).click();
	await expect(form.getByText("The name is missing")).toBeVisible();
	await form.getByLabel("Name", {exact: true}).fill("Vess");
	await form.getByLabel("Rules", {exact: true}).selectOption("2014");
	await expect(form).toContainText("Your party uses the 2024 rules.");
	await stealth.fill("+1");
	await form.getByRole("button", {name: "Save", exact: true}).click();
	await expect(form.getByText("Saved", {exact: true})).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(npcs.locator("tbody tr")).toContainText("2014 rules");

	// The mark is there after a reload.
	await page.reload();
	await npcs.getByRole("button", {name: "Vess", exact: true}).click();
	await expect(stealth).toHaveValue("+1");
	await form.getByRole("button", {name: "Stealth is overwritten. Compute it again"}).click();
	await expect(stealth).toHaveValue("+11");
	await form.getByRole("button", {name: "Save", exact: true}).click();
	await expect(form.getByText("Saved", {exact: true})).toBeVisible();
	await page.keyboard.press("Escape");
	await npcs.getByRole("button", {name: "Delete Vess"}).click();
	await page.getByRole("dialog").getByRole("button", {name: "Delete"}).click();
	await expect(npcs).toContainText("No NPCs yet");
});

test("NPCs: another challenge rating shows old and new values, and the DM takes only some", async () => {
	const npcs = page.getByRole("region", {name: "NPCs", exact: true});
	const form = page.locator(".modal--npc");
	const stat = form.locator(".npc-stat");
	const dialog = page.getByRole("dialog", {name: "Change the challenge rating"});
	const row = name => dialog.getByRole("row").filter({hasText: name});
	const open = () => form.getByRole("button", {name: "Change the challenge rating"}).click();
	await npcs.getByRole("button", {name: "New NPC"}).click();
	await npcs.getByRole("button", {name: "From a monster"}).click();
	const picker = page.getByRole("dialog", {name: "New NPC: choose the monster to copy"});
	await picker.getByPlaceholder("Search monsters...").fill("mock imp");
	await picker.locator("tr", {hasText: "Mock Imp"}).first().getByRole("button", {name: "Copy"}).click();
	await expect(form.getByLabel("Name", {exact: true})).toHaveValue("Mock Imp");
	await form.getByRole("button", {name: "Add a trait"}).click();
	await expect(form.locator(".npc-entry").getByLabel("Name", {exact: true})).toBeFocused();
	await page.keyboard.type("Howl");
	await form.getByLabel("Text", {exact: true}).fill("It lasts 1 minute. A foe takes [2d6] thunder damage.");
	// A wrong field comes first.
	await form.getByLabel("STR", {exact: true}).fill("x");
	await open();
	await expect(form.getByText("Correct the marked fields. Then change the challenge rating.")).toBeVisible();
	await expect(form.getByLabel("STR", {exact: true})).toBeFocused();
	await form.getByLabel("STR", {exact: true}).fill("6");

	await open();
	await expect(dialog.getByRole("button", {name: "Apply"})).toBeDisabled();
	await dialog.getByLabel("New challenge rating").selectOption("0");
	await expect(dialog).toContainText("Fewer than 5 monsters have the rating 0. Its averages come from these ratings: 0, 1/4, 1/2.");
	await expect(row("Hit points")).toContainText("10 (3d4 + 3)7 (2d4 + 2)");
	await expect(row("Sting: damage")).toContainText("5 (1d4 + 3) piercing + 10 (3d6) poison");
	await expect(dialog).toContainText("Howl. A foe takes 2d6 thunder damage.");
	await dialog.getByRole("button", {name: "Apply"}).click();
	await expect(form.getByLabel("Challenge rating")).toHaveValue("0");
	await expect(stat).toContainText("7 (2d4 + 2)");
	await expect(form.getByRole("button", {name: "Change the challenge rating"})).toBeFocused();

	// An overwritten value has no check mark. A bonus without a check mark stays, so it becomes an overwritten one.
	await form.getByLabel("Hit points", {exact: true}).fill("30");
	await open();
	await dialog.getByLabel("New challenge rating").selectOption("5");
	await expect(dialog.getByRole("checkbox", {name: "Hit points"})).not.toBeChecked();
	await expect(row("Hit points")).toContainText("Overwritten");
	await dialog.getByRole("checkbox", {name: "Proficiency bonus"}).uncheck();
	await dialog.getByRole("button", {name: "Apply"}).click();
	await expect(form.getByLabel("Challenge rating")).toHaveValue("5");
	await expect(form.getByLabel("Hit points", {exact: true})).toHaveValue("30");
	await expect(form.getByLabel("Proficiency bonus", {exact: true})).toHaveValue("+2");
	await expect(form).toContainText("2 values are overwritten");
	await form.getByRole("button", {name: "Save", exact: true}).click();
	await expect(form.getByText("Saved", {exact: true})).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(npcs.locator("tbody tr")).toContainText(["Mock Imp"]);

	// An empty form gets the averages, and the test data has no other monster for the 2024 rules.
	await npcs.getByRole("button", {name: "New NPC"}).click();
	await npcs.getByRole("button", {name: "Empty", exact: true}).click();
	await form.getByLabel("Private note").fill("No name yet");
	await open();
	await dialog.getByLabel("New challenge rating").selectOption("17");
	await expect(dialog).toContainText("The new values are the averages");
	await dialog.getByRole("button", {name: "Apply"}).click();
	await expect(form.getByLabel("Number of hit dice")).toHaveValue("57");
	await expect(form.getByLabel("Armor class", {exact: true})).toHaveValue("19");
	await expect(form.getByLabel("Proficiency bonus", {exact: true})).toHaveValue("+6");
	await expect(form.getByLabel("Private note")).toHaveValue("No name yet");
	await form.getByRole("button", {name: "Close", exact: true}).last().click();
	await page.getByRole("dialog", {name: "Discard the changes"}).getByRole("button", {name: "Discard the changes"}).click();
	await npcs.getByRole("button", {name: "Delete Mock Imp"}).click();
	await page.getByRole("dialog").getByRole("button", {name: "Delete"}).click();
	await expect(npcs).toContainText("No NPCs yet");
});

test("NPCs: a sidekick gets a class, levels with old and new values, and keeps them without the class", async () => {
	const npcs = page.getByRole("region", {name: "NPCs", exact: true});
	const form = page.locator(".modal--npc");
	const stat = form.locator(".npc-stat");
	const dialog = page.locator(".modal--side");
	const change = name => dialog.locator(".npc-changes tbody tr", {has: page.getByRole("cell", {name, exact: true})});
	const headers = {"X-Requested-With": "ledger"};
	await npcs.getByRole("button", {name: "New NPC"}).click();
	await npcs.getByRole("button", {name: "Empty", exact: true}).click();
	await expect(form.getByLabel("Name", {exact: true})).toBeFocused();
	await expect(form.getByRole("button", {name: "Make it a sidekick"})).toHaveCount(0); // the data has no sidekick class
	await page.keyboard.press("Escape");

	const res = await page.request.post("/api/homebrew", {headers, data: {name: "Lamp Book", json: JSON.stringify({_meta: {sources: [{json: "LampBook", abbreviation: "LAM", full: "Lamp Book"}], edition: "classic"}, ...sidekickData("LampBook")})}});
	expect(res.status()).toBe(201);
	const {id} = (await res.json()).homebrew;
	try {
		await page.reload();
		await npcs.getByRole("button", {name: "New NPC"}).click();
		await npcs.getByRole("button", {name: "Empty", exact: true}).click();
		await form.getByLabel("Name", {exact: true}).fill("Tib");
		await form.getByLabel("Challenge rating").selectOption("1");
		await form.getByLabel("STR", {exact: true}).fill("14");
		await form.getByLabel("DEX", {exact: true}).fill("14");
		await form.getByRole("button", {name: "Add an attack"}).first().click();
		await form.locator(".npc-entry").getByLabel("Name", {exact: true}).fill("Knife");
		await form.getByRole("button", {name: "Make it a sidekick"}).click();
		await expect(dialog).toContainText("You can go on");
		await expect(dialog).toContainText("The creature must like lamps");
		await dialog.getByLabel("Level", {exact: true}).selectOption("4");
		await expect(dialog.getByRole("status")).toHaveText("6 choices are missing. You can go on without them.");
		await dialog.getByLabel("Save proficiency").selectOption("dex");
		await dialog.getByLabel("Skills 1").selectOption("stealth");
		await expect(dialog.getByLabel("Skills 2").locator("option", {hasText: "Stealth"})).toHaveCount(0);
		await dialog.getByLabel("Skills 2").selectOption("nature");
		await dialog.getByLabel("Way of Light").selectOption("Bright");
		await dialog.getByLabel("Expertise").selectOption("stealth");
		await dialog.getByLabel("Ability scores, +1 each 1").selectOption("dex");
		await dialog.getByLabel("Ability scores, +1 each 2").selectOption("dex");
		await expect(dialog.getByRole("status")).toHaveText("1 choice is missing. You can go on without it.");
		await dialog.getByLabel("Score of the attack Knife").selectOption("dex");
		await expect(dialog.getByRole("status")).toHaveText("");
		const roll = dialog.getByLabel("Hit points: roll of the d8").nth(1);
		await roll.fill("9");
		await expect(dialog).toContainText("The roll is a number from 1 to 8");
		await expect(dialog.getByRole("button", {name: "Apply level 4"})).toBeDisabled();
		await roll.fill("8");
		await expect(change("HP")).toContainText("4 (1d8)");
		await expect(change("HP")).toContainText("27 (5d8)");
		await expect(change("Stealth")).toContainText("+7");
		await expect(change("Knife")).toContainText("+7 to hit, 1d6 + 3 slashing");
		await dialog.getByRole("button", {name: "Apply level 4"}).click();
		await expect(dialog).toHaveCount(0);
		await expect(form.getByLabel("DEX", {exact: true})).toHaveValue("16");
		await expect(stat).toContainText("Lantern Bearer, level 4");
		await expect(stat).toContainText("Way of Light: Bright");

		await form.getByRole("button", {name: "Give it level 5"}).click();
		await expect(change("Proficiency bonus")).toContainText("+3");
		await dialog.getByRole("button", {name: "Apply level 5"}).click();
		await expect(form.getByLabel("Proficiency bonus", {exact: true})).toHaveValue("+3");
		await form.getByRole("button", {name: "Save", exact: true}).click();
		await expect(form.getByText("Saved", {exact: true})).toBeVisible();
		await page.keyboard.press("Escape");
		await expect(npcs.locator("tbody tr")).toContainText("Lantern Bearer, level 5");
	} finally {
		await page.request.delete(`/api/homebrew/${id}`, {headers});
	}

	// The source of the class is gone. The sidekick keeps its values, and the last level can go back.
	await page.reload();
	await npcs.getByRole("button", {name: "Tib", exact: true}).click();
	await expect(form).toContainText("The class Lantern Bearer is not in the rules data any more");
	await expect(form.getByRole("button", {name: "Give it level 6"})).toHaveCount(0);
	await expect(stat).toContainText("The helper gains a +2 bonus to all attack rolls.");
	await form.getByRole("button", {name: "Take level 5 back"}).click();
	await expect(change("HP")).toContainText("27 (5d8)");
	await dialog.getByRole("button", {name: "Take level 5 back"}).click();
	await expect(stat).toContainText("Lantern Bearer, level 4");
	await expect(form.getByRole("button", {name: "Change the challenge rating"})).toHaveCount(0); // its level says how strong it is
	await expect(form.getByLabel("Proficiency bonus", {exact: true})).toHaveValue("+2");
	await form.getByRole("button", {name: "Save", exact: true}).click();
	await expect(form.getByText("Saved", {exact: true})).toBeVisible();
	await page.keyboard.press("Escape");
	await npcs.getByRole("button", {name: "Delete Tib"}).click();
	await page.getByRole("dialog").getByRole("button", {name: "Delete"}).click();
	await expect(npcs).toContainText("No NPCs yet");
});

test("NPCs: a sidekick that casts spells gets the numbers of its level and spells of its role", async () => {
	const npcs = page.getByRole("region", {name: "NPCs", exact: true});
	const form = page.locator(".modal--npc");
	const spells = form.locator(".side-spells");
	const dialog = page.locator(".modal--side");
	const picker = page.getByRole("dialog", {name: "Add a spell to Mossy"});
	const find = async text => picker.getByRole("searchbox").fill(text);
	const add = name => picker.locator("tbody tr", {has: page.getByRole("button", {name, exact: true})}).getByRole("button", {name: "Add", exact: true}).click();
	const headers = {"X-Requested-With": "ledger"};
	const res = await page.request.post("/api/homebrew", {headers, data: {name: "Moss Book", json: JSON.stringify({_meta: {sources: [{json: "MossBook", abbreviation: "MOS", full: "Moss Book"}], edition: "classic"}, ...casterData("MossBook")})}});
	expect(res.status()).toBe(201);
	const {id} = (await res.json()).homebrew;
	try {
		await page.reload();
		await npcs.getByRole("button", {name: "New NPC"}).click();
		await npcs.getByRole("button", {name: "Empty", exact: true}).click();
		await form.getByLabel("Name", {exact: true}).fill("Mossy");
		await form.getByLabel("INT", {exact: true}).fill("14");
		await form.getByRole("button", {name: "Make it a sidekick"}).click();
		await dialog.getByLabel("Level", {exact: true}).selectOption("1");
		await dialog.getByLabel("Spellcasting", {exact: true}).selectOption("Dry");
		await expect(dialog).toContainText("Spells: Wizard, Intelligence. The class recommends Bolt, Spark.");
		await expect(dialog.locator(".npc-changes tbody tr", {hasText: "Spell save DC"})).toContainText("12");
		await dialog.getByRole("button", {name: "Apply level 1"}).click();
		// The recommended spells are there. Without them, the form offers them again.
		const clear = async () => {
			for (const name of ["Bolt", "Spark"]) await spells.getByRole("button", {name: `Remove ${name}`}).click();
		};
		await expect(spells).toContainText("Cantrips: 1 of 1. Spells: 1 of 1.");
		await expect(spells.getByRole("status")).toHaveText("");
		await clear();
		await expect(spells).toContainText("The class recommends: Bolt, Spark.");
		await spells.getByRole("button", {name: "Add them"}).click();
		await expect(spells.locator(".side-spell")).toHaveText([/Spark/, /Bolt/]);
		await expect(spells.getByRole("button", {name: "Add them"})).toHaveCount(0);
		await clear();
		await expect(spells).toContainText("Cantrips: 0 of 1. Spells: 0 of 1.");
		await expect(spells.getByRole("status")).toHaveText("Cantrips missing: 1. Spells missing: 1.");

		// Only spells of the role, up to the highest level with slots. The DM can add another one on purpose.
		await spells.getByRole("button", {name: "Add a spell"}).click();
		await find("Mend Wounds");
		await expect(picker.locator("tbody tr")).toHaveCount(0);
		await find("Burst");
		await expect(picker.locator("tbody tr")).toHaveCount(0);
		await find("Spark");
		await add("Spark");
		await expect(picker.locator("tbody tr").first().getByRole("button", {name: "Added"})).toBeDisabled();
		// The numbers of the level are the limit, until the DM ignores them on purpose.
		await find("Chill");
		await expect(picker.locator("tbody tr").first().getByRole("button", {name: "Add"})).toBeDisabled();
		await expect(picker.getByRole("status").filter({hasText: "Cantrips: 1 of 1. Spells: 0 of 1. To add more, remove one"})).toBeVisible();
		await find("Bolt");
		await add("Bolt");
		await find("Leap");
		await expect(picker.locator("tbody tr").first().getByRole("button", {name: "Add"})).toBeDisabled();
		await picker.getByLabel("Show all spells and ignore the limits").check();
		await find("Mend Wounds");
		await add("Mend Wounds");
		await page.keyboard.press("Escape");
		await expect(spells.getByRole("status")).toHaveText("Spells too many: 1.");
		await spells.getByRole("button", {name: "Remove Mend Wounds"}).click();
		await expect(spells.getByRole("status")).toHaveText("");

		const stat = form.locator(".npc-stat");
		await expect(stat).toContainText("Dry. The spellcasting ability is Intelligence (spell save DC 12, +4 to hit with spell attacks).");
		await expect(stat).toContainText("Level 1 (2 slots): Bolt");
		await form.getByLabel("INT", {exact: true}).fill("16");
		await expect(stat).toContainText("spell save DC 13, +5 to hit");
		await stat.getByRole("button", {name: "Bolt"}).click();
		await expect(page.getByRole("dialog", {name: "Bolt"})).toBeVisible();
		await page.keyboard.press("Escape");
		await form.getByRole("button", {name: "Save", exact: true}).click();
		await expect(form.getByText("Saved", {exact: true})).toBeVisible();
		await page.keyboard.press("Escape");
		await npcs.getByRole("button", {name: "Mossy", exact: true}).click();
		await expect(spells).toContainText("Cantrips: 1 of 1. Spells: 1 of 1.");
		await page.keyboard.press("Escape");
		await npcs.getByRole("button", {name: "Delete Mossy"}).click();
		await page.getByRole("dialog").getByRole("button", {name: "Delete"}).click();
		await expect(npcs).toContainText("No NPCs yet");
	} finally {
		await page.request.delete(`/api/homebrew/${id}`, {headers});
	}
});

test("NPCs: the page says when a sidekick is behind the party where it travels, and gives it the next level", async ({browser}) => {
	const call = (p, url, body, method = "POST") => p.evaluate(async ([u, b, m]) => (await fetch(u, {method: m, headers: {"Content-Type": "application/json", "X-Requested-With": "ledger"}, body: b && JSON.stringify(b)})).json(), [url, body, method]);
	const {homebrew} = await call(page, "/api/homebrew", {name: "Hint Book", json: JSON.stringify({_meta: {sources: [{json: "HintBook", abbreviation: "HIN", full: "Hint Book"}], edition: "classic"}, ...sidekickData("HintBook")})});
	// The DM is an account of its own, because an account can make and join only some parties in an hour.
	const {tempPassword} = await call(page, "/api/admin/users", {username: "hinter"});
	const context = await browser.newContext();
	try {
		const dm = await context.newPage();
		await dm.goto("/#/");
		await call(dm, "/api/login", {username: "hinter", password: tempPassword});
		await call(dm, "/api/account/password", {current: tempPassword, next: "hinter has a long passphrase"});
		// Two parties of this DM. The average of the levels 3 and 4 is 3.
		const parties = [];
		for (const [name, levels] of [["Hint Harbor", [3, 4]], ["Hint Hill", [2]]]) {
			const {party} = await call(dm, "/api/parties", {name, ruleset: "2024"});
			parties.push(party.id);
			for (const n of levels) {
				const {character} = await call(dm, "/api/characters", {data: {...newCharacter({ruleset: "2024", name: `Hero ${n}`}), levels: Array.from({length: n}, () => ({class: "wizard|tst", hp: null}))}});
				await call(dm, "/api/parties/join", {partyId: party.id, characterId: character.id});
			}
		}
		const sidekick = {class: {key: "lantern bearer|hintbook", name: "Lantern Bearer"}, levels: [{hp: null}], parties: [{id: parties[0]}]};
		const {npc} = await call(dm, "/api/npcs", {data: {name: "Tib", sidekick}});

		const npcs = dm.getByRole("region", {name: "NPCs", exact: true});
		const row = npcs.locator("tbody tr");
		const hint = npcs.locator(".npcs__hint");
		const form = dm.locator(".modal--npc");
		const dialog = dm.locator(".modal--side");
		await dm.goto(`/#/party/${parties[1]}/prepare`);
		await dm.reload();
		await expect(row).toContainText("Lantern Bearer, level 1");
		await npcs.getByRole("button", {name: "Tib", exact: true}).click();
		await expect(form.getByRole("button", {name: "Give it level 2"})).toBeVisible(); // the rules data is here
		await expect(hint).toHaveCount(0); // it does not travel with this party
		await expect(form.getByLabel("Hint Harbor")).toBeChecked();
		await form.getByLabel("Hint Hill").check();
		await form.getByRole("button", {name: "Save", exact: true}).click();
		await expect(form.getByText("Saved", {exact: true})).toBeVisible();
		await dm.keyboard.press("Escape");
		await expect(hint).toContainText("Hint Hill has an average level of 2.");

		await dm.goto(`/#/party/${parties[0]}/prepare`);
		await expect(hint).toContainText("Hint Harbor has an average level of 3.");
		for (const n of [2, 3]) {
			await npcs.getByRole("button", {name: `Give Tib level ${n}`}).click();
			await expect(dialog.getByLabel("Up to level")).toHaveValue(String(n));
			await dialog.getByRole("button", {name: `Apply level ${n}`}).click();
			await expect(dialog).toHaveCount(0);
			await expect(row).toContainText(`Lantern Bearer, level ${n}`);
		}
		await expect(hint).toHaveCount(0);

		// Another tab changes the sidekick while the dialog is open: the server refuses the level.
		const {npc: now} = await call(dm, `/api/npcs/${npc.id}`, undefined, "GET");
		const one = {...now.data, sidekick: {...now.data.sidekick, levels: now.data.sidekick.levels.slice(0, 1)}};
		const {npc: old} = await call(dm, `/api/npcs/${npc.id}`, {version: now.version, data: one}, "PUT");
		await dm.reload();
		await npcs.getByRole("button", {name: "Give Tib level 2"}).click();
		await expect(dialog).toBeVisible();
		await call(dm, `/api/npcs/${npc.id}`, {version: old.version, data: {...one, name: "Tibor"}}, "PUT");
		await dialog.getByRole("button", {name: "Apply level 2"}).click();
		await expect(dm.getByText("This NPC has changed in the meantime")).toBeVisible();
		await expect(dialog).toHaveCount(0);
		await expect(row).toContainText("Tibor");
		await expect(row).toContainText("Lantern Bearer, level 1");
	} finally {
		await context.close();
		await call(page, `/api/homebrew/${homebrew.id}`, undefined, "DELETE");
	}
});

test("NPCs: a spell goes into a text at the place of the cursor, and the stat block opens it", async () => {
	const npcs = page.getByRole("region", {name: "NPCs", exact: true});
	const form = page.locator(".modal--npc");
	const stat = form.locator(".npc-stat");
	await npcs.getByRole("button", {name: "New NPC"}).click();
	await npcs.getByRole("button", {name: "Empty", exact: true}).click();
	await form.getByLabel("Name", {exact: true}).fill("Vess");
	await form.getByRole("button", {name: "Add a trait"}).click();
	await expect(form.locator(".npc-entry").getByLabel("Name", {exact: true})).toBeFocused();
	await page.keyboard.type("Magic");
	const text = form.getByLabel("Text", {exact: true});
	await text.fill("Casts at will.");
	await text.press("Home");
	for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowRight");
	await page.keyboard.press("Shift+Tab");
	await expect(form.getByRole("button", {name: "Add a spell"})).toBeFocused();
	await page.keyboard.press("Enter");

	// The whole way works with the keyboard. The cursor is behind the spell after it.
	const picker = page.getByRole("dialog", {name: "Add a spell to Magic"});
	await expect(picker).toContainText("The spells of the 2024 rules come first");
	await picker.getByRole("searchbox").focus();
	await page.keyboard.type("bolt");
	const row = picker.locator("tbody tr");
	await expect(row).toHaveCount(1);
	await row.getByRole("button", {name: "Add", exact: true}).focus();
	await page.keyboard.press("Enter");
	await expect(picker).toHaveCount(0);
	await expect(text).toBeFocused();
	await expect(text).toHaveValue("Casts [Bolt] at will.");
	await page.keyboard.type(" and [2d4]");
	await expect(text).toHaveValue("Casts [Bolt] and [2d4] at will.");

	const spell = page.getByRole("dialog", {name: "Bolt"});
	await stat.getByRole("button", {name: "Bolt"}).click();
	await expect(spell).toContainText("Test spell Bolt");
	await page.keyboard.press("Escape");
	await expect(spell).toHaveCount(0);
	await expect(form).toBeVisible();
	await form.getByRole("button", {name: "Save", exact: true}).click();
	await expect(form.getByText("Saved", {exact: true})).toBeVisible();
	await page.keyboard.press("Escape");

	// A spell that the data does not have any more is a plain text in the stat block, and stays readable in the field. It is
	// no link to a 5etools page either.
	await page.route("**/api/session", async route => {
		const res = await route.fetch();
		await route.fulfill({response: res, json: {...await res.json(), fivetoolsUrl: "http://127.0.0.1:9/"}});
	});
	await page.evaluate(async () => {
		const headers = {"X-Requested-With": "ledger", "Content-Type": "application/json"};
		const [{id}] = (await (await fetch("/api/npcs", {headers})).json()).npcs;
		const {npc} = await (await fetch(`/api/npcs/${id}`, {headers})).json();
		npc.data.trait[0].entries.push("Once a day: {@spell Lost Test Spell|GONE}.");
		await fetch(`/api/npcs/${id}`, {method: "PUT", headers, body: JSON.stringify({version: npc.version, data: npc.data})});
	});
	await page.reload();
	await npcs.getByRole("button", {name: "Vess", exact: true}).click();
	await expect(stat.getByRole("button", {name: "Bolt"})).toBeVisible();
	await expect(stat).toContainText("Once a day: Lost Test Spell.");
	await expect(stat.locator("a, button", {hasText: "Lost Test Spell"})).toHaveCount(0);
	await page.unroute("**/api/session");
	await form.getByRole("button", {name: /^Magic/}).click();
	await expect(text).toHaveValue("Casts [Bolt] and [2d4] at will.\nOnce a day: [Lost Test Spell].");
	await text.fill("Casts at will.");
	await expect(stat.getByRole("button", {name: "Bolt"})).toHaveCount(0);
	await form.getByRole("button", {name: "Save", exact: true}).click();
	await expect(form.getByText("Saved", {exact: true})).toBeVisible();
	await page.keyboard.press("Escape");
	await npcs.getByRole("button", {name: "Delete Vess"}).click();
	await page.getByRole("dialog").getByRole("button", {name: "Delete"}).click();
	await expect(npcs).toContainText("No NPCs yet");
});

test("sidekicks: the DM shares one on the page of the group, and a player on a phone reads it and changes its hit points", async ({browser}) => {
	const call = (p, url, body, method = "POST") => p.evaluate(async ([u, b, m]) => (await fetch(u, {method: m, headers: {"Content-Type": "application/json", "X-Requested-With": "ledger"}, body: b && JSON.stringify(b)})).json(), [url, body, method]);
	const signIn = async (p, username) => {
		const {tempPassword} = await call(page, "/api/admin/users", {username});
		await p.goto("/#/");
		await call(p, "/api/login", {username, password: tempPassword});
		await call(p, "/api/account/password", {current: tempPassword, next: `${username} has a long passphrase`});
	};
	const context = await browser.newContext();
	const dm = await context.newPage();
	const {page: p, check, done} = await openPhone(browser, 390);
	await signIn(dm, "caravaneer");
	await signIn(p, "passenger");
	const {party} = await call(dm, "/api/parties", {name: "Caravan", ruleset: "2024"});
	const {character} = await call(p, "/api/characters", {data: newCharacter({ruleset: "2024", name: "Pia Passenger"})});
	await call(p, "/api/parties/join", {code: party.inviteCode, characterId: character.id});
	await call(dm, "/api/npcs", {data: {
		name: "Otto the Smuggler", playersName: "Quiet guide of the long and stony mountain road", note: "He sells the map", ac: [13], hp: {average: 20}, own: ["hp"], action: [{name: "Smuggler's Knife", entries: ["Otto the Smuggler rolls {@damage 1d6}."]}],
		sidekick: {class: {key: "lantern bearer|hintbook", name: "Lantern Bearer"}, levels: [{hp: null}], parties: [{id: party.id}]},
	}});
	const cards = q => q.getByRole("region", {name: "Sidekicks"});
	for (const q of [dm, p]) {
		await q.goto(`/#/party/${party.id}`);
		await q.reload();
		await expect(q.locator(".party-head .live-dot, .crew-row").first()).toBeVisible();
	}
	const share = dm.getByLabel("Shared with: Otto the Smuggler");
	await expect(share).toHaveValue("");
	await expect(cards(p)).toHaveCount(0);
	await expect(share.locator("option")).toHaveText(["Nobody", "All players", "passenger (Pia Passenger)"]);
	await share.selectOption("passenger (Pia Passenger)");
	const row = cards(p).locator(".crew-row");
	await expect(row).toContainText("Quiet guide");
	await expect(row).toContainText("Lantern Bearer, level 1");
	await expect(p.getByLabel(/^Shared with/)).toHaveCount(0);
	const [mine, theirs] = [p, dm].map(q => cards(q).getByRole("textbox"));
	await mine.fill("-7");
	await mine.press("Enter");
	for (const field of [mine, theirs]) await expect(field).toHaveValue("13");
	await cards(dm).getByRole("button", {name: "Heal: Otto the Smuggler"}).click();
	for (const field of [mine, theirs]) await expect(field).toHaveValue("14");
	await check("group, the card of a player");
	await row.getByRole("button", {name: /: stat block$/}).click();
	const stat = p.getByRole("dialog");
	await expect(stat).toContainText("Quiet guide of the long and stony mountain road rolls 1d6");
	await expect(p.locator("body")).not.toContainText(/Otto|Smuggler|sells the map/);
	await check("the stat block of a player");
	await p.keyboard.press("Escape");

	// The planner counts it as a character. In the fight, its hit points are the ones of the card.
	await call(dm, `/api/parties/${party.id}/encounters`, {name: "Toll", monsters: [{key: "test goblin|tst", name: "Test Goblin", cr: "1/4", count: 2}]});
	await dm.goto(`/#/party/${party.id}/prepare`);
	const each = dm.locator(".enc-sum");
	await expect(dm.locator(".enc-group")).toContainText("A sidekick counts as a character of its level.");
	await expect(each).toContainText("80 XP · 40 XP for each character");
	const chip = dm.getByRole("button", {name: "Otto the Smuggler · Sidekick, level 1"});
	await chip.click();
	await expect(chip).toHaveAttribute("aria-pressed", "false");
	await expect(each).toContainText("80 XP · 80 XP for each character");
	await chip.click();
	await expect(each).toContainText("80 XP · 40 XP for each character");
	// The answer with the old, empty list comes late, after the live event with the new one. It must not replace it.
	let [asked, answer] = [];
	const [isAsked, mayAnswer] = [new Promise(res => (asked = res)), new Promise(res => (answer = res))];
	await p.route("**/initiative", async route => {
		const response = await route.fetch();
		asked();
		await mayAnswer;
		await route.fulfill({response});
	});
	await p.goto(`/#/party/${party.id}/initiative`);
	await isAsked;
	const late = p.waitForResponse("**/initiative");
	await dm.getByRole("button", {name: "Show to players in initiative"}).click();
	const seen = p.locator(".init-row", {hasText: "Quiet guide"});
	await expect(seen).toContainText("HP 14/20");
	answer();
	await (await late).finished();
	await p.unroute("**/initiative");
	await p.waitForTimeout(100);
	await expect(p.locator(".init-row")).toHaveCount(4);
	const listed = dm.locator(".init-row", {hasText: "Otto the Smuggler"});
	const hp = listed.getByRole("textbox");
	await hp.fill("-5");
	await hp.press("Enter");
	await expect(hp).toHaveValue("9");
	await expect(seen).toContainText("HP 9/20 · bloodied");
	await dm.locator(".init-undo").click();
	await expect(hp).toHaveValue("14");
	await expect(seen).toContainText("HP 14/20");
	const own = p.locator(".init-mine", {hasText: "Quiet guide"});
	await own.getByRole("spinbutton").fill("16");
	await own.getByRole("button", {name: "Send"}).click();
	await expect(dm.getByLabel("Initiative: Otto the Smuggler", {exact: true})).toHaveValue("16");
	await check("initiative, a sidekick of the player");
	await dm.getByRole("button", {name: "Start the fight"}).click();
	await dm.getByRole("button", {name: "Start without them"}).click();
	await dm.getByRole("button", {name: "End the fight"}).click();
	await dm.getByRole("dialog").getByRole("button", {name: "End the fight"}).click();
	await expect(dm.locator(".init-row")).toHaveCount(2);
	await expect(hp).toHaveValue("14");
	await dm.getByRole("button", {name: "Remove: Otto the Smuggler"}).click();
	await expect(seen).toHaveCount(0);
	await dm.getByRole("button", {name: "Add the party (1)"}).click();
	await expect(seen).toContainText("HP 14/20");
	for (const q of [dm, p]) await q.goto(`/#/party/${party.id}`);
	await row.getByRole("button", {name: /: stat block$/}).click();
	await expect(stat).toBeVisible();

	// The end of the sharing takes the card and the open stat block away.
	await share.selectOption("Nobody");
	await expect(stat).toHaveCount(0);
	await expect(cards(p)).toHaveCount(0);
	await done();
	await context.close();
});

test("NPCs in a fight: the DM plans one and runs it, and the player sees only what the DM shows", async ({browser}) => {
	const call = (p, url, body, method = "POST") => p.evaluate(async ([u, b, m]) => (await fetch(u, {method: m, headers: {"Content-Type": "application/json", "X-Requested-With": "ledger"}, body: b && JSON.stringify(b)})).json(), [url, body, method]);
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
	const [dm, p] = [await signIn("puppeteer"), await signIn("spectator")];
	const {party} = await call(dm, "/api/parties", {name: "Masked Ball", ruleset: "2024"});
	const {character} = await call(p, "/api/characters", {data: newCharacter({ruleset: "2024", name: "Sam Spectator"})});
	await call(p, "/api/parties/join", {code: party.inviteCode, characterId: character.id});
	const npc = {name: "Lady Vesper", ruleset: "2024", note: "The murderer", trait: [{name: "Spells", entries: ["{@spell Bolt|TST}"]}], dex: 16, cr: "2", ac: [14], hp: {average: 30}, action: [{name: "Vesper's Kiss", attack: {kind: "mw", toHit: 5, reach: 5, range: null, target: "", damage: [{dice: "1d6 + 3", type: "piercing"}], extra: []}}]};
	const {npc: vesper} = await call(dm, "/api/npcs", {data: npc});
	await call(dm, "/api/npcs", {data: {...npc, name: "Footman", cr: null}});
	await p.goto(`/#/party/${party.id}/initiative`);
	await p.reload();
	await expect(p.locator(".init-list")).toContainText("Nobody is in the list yet");

	// The planner finds the NPCs between the monsters, and rates them.
	await dm.goto(`/#/party/${party.id}/prepare`);
	await dm.reload();
	await dm.getByLabel("Name of the new encounter").fill("The ball");
	await dm.getByRole("button", {name: "New encounter"}).click();
	const card = dm.getByRole("region", {name: "The ball"});
	await card.getByRole("button", {name: "+ Add monsters"}).click();
	const picker = dm.getByRole("dialog", {name: "Add monsters: The ball"});
	for (const [name, more] of [["Lady Vesper", "NPC"], ["Footman", "NPC"], ["Test Goblin", "TST"]]) {
		await picker.getByPlaceholder("Search monsters...").fill(name);
		const row = picker.locator("tbody tr", {hasText: name}).first();
		await expect(row).toContainText(more);
		await row.getByRole("button", {name: "+ Add"}).click();
	}
	await expect(picker.locator(".picker__chosen")).toHaveText("1× Lady Vesper, 1× Footman, 1× Test Goblin");
	await picker.getByRole("button", {name: "Done"}).click();
	const planned = name => card.locator(".enc-monsters tbody tr", {hasText: name});
	await expect(planned("Lady Vesper")).toContainText("NPC");
	await expect(planned("Lady Vesper").locator(".enc-monsters__cr")).toHaveText("2");
	await expect(planned("Test Goblin")).not.toContainText("NPC");
	await expect(card).toContainText("Monsters without a challenge rating are not in the sum: 1.");
	await planned("Lady Vesper").getByRole("button", {name: "Lady Vesper", exact: true}).click();
	await expect(dm.getByRole("dialog").locator(".stats")).toContainText("Vesper's Kiss");
	const opensSpell = async () => {
		await dm.locator(".stats").getByRole("button", {name: "Bolt", exact: true}).click();
		await expect(dm.getByRole("dialog", {name: "Bolt"})).toContainText("Casting Time");
		await dm.keyboard.press("Escape");
		await expect(dm.getByRole("dialog", {name: "Bolt"})).toHaveCount(0);
	};
	await opensSpell();
	await dm.keyboard.press("Escape");

	// The initiative has a copy of the values. The player sees the figure like a monster.
	await card.getByRole("button", {name: "Show to players in initiative"}).click();
	const row = name => dm.locator(".init-row", {hasText: name});
	await expect(row("Lady Vesper")).toContainText("Init +3 · AC 14");
	await expect(row("Lady Vesper").getByLabel("Hit points: Lady Vesper")).toHaveValue("30");
	await dm.getByPlaceholder("Search monsters...").fill("vesp");
	await expect(dm.locator(".init-add li", {hasText: "Lady Vesper"})).toContainText("CR 2 · AC 14 · HP 30 · Init +3 NPC");
	await dm.locator(".init-add li", {hasText: "Lady Vesper"}).getByRole("button", {name: "Add"}).click();
	await expect(row("Lady Vesper 2")).toBeVisible();
	const seen = p.locator(".init-row", {hasText: "Lady Vesper"});
	await expect(seen).toHaveCount(2);
	await expect(p.locator(".init-row").getByRole("button")).toHaveCount(0);
	expect(JSON.stringify(await call(p, `/api/parties/${party.id}/initiative`, undefined, "GET"))).not.toMatch(new RegExp(`${vesper.id}|npcId`));

	// A change of the NPC shows in the stat block and not in the fight.
	await call(dm, `/api/npcs/${vesper.id}`, {version: 1, data: {...vesper.data, hp: {average: 44}, trait: [{name: "Second mask", entries: ["Casts {@spell Bolt|TST}."]}]}}, "PUT");
	await row("Lady Vesper 2").getByRole("button", {name: "Lady Vesper 2", exact: true}).click();
	const stat = dm.getByRole("dialog", {name: "Lady Vesper 2"});
	await expect(stat).toContainText("Second mask");
	await opensSpell();
	await stat.getByRole("button", {name: "+5"}).click();
	await expect(dm.locator(".toast").last()).toContainText("(secret)");
	await dm.keyboard.press("Escape");
	await expect(row("Lady Vesper 2").getByLabel("Hit points: Lady Vesper 2")).toHaveValue("30");

	// With a name for the players, the player gets the real name only after the click, also in the dice log.
	const npcs = dm.getByRole("region", {name: "NPCs", exact: true});
	const form = dm.locator(".modal--npc");
	await dm.goto(`/#/party/${party.id}/prepare`);
	await npcs.getByRole("button", {name: "Footman", exact: true}).click();
	await form.getByLabel("Name", {exact: true}).fill("Baron Vesper");
	await form.getByLabel("Name for players").fill("Masked guest");
	// The picture comes from a monster of the data. There is no upload and no field for an address.
	const picture = form.getByRole("group", {name: "Picture", exact: true});
	await expect(picture.locator("input")).toHaveCount(0);
	const pictures = dm.getByRole("dialog", {name: "Picture: choose the monster to take it from"});
	const use = async name => {
		await pictures.getByPlaceholder("Search monsters...").fill(name);
		await pictures.locator("tbody tr", {hasText: name}).first().getByRole("button", {name: "Use picture"}).click();
	};
	await picture.getByRole("button", {name: "Choose a monster"}).click();
	await use("Test Dragon");
	await expect(dm.locator(".toast").last()).toContainText("Test Dragon has no picture in your data.");
	await use("Test Goblin");
	await expect(pictures).toHaveCount(0);
	const isShown = async image => {
		await expect(image).toBeVisible();
		await expect.poll(() => image.evaluate(x => x.naturalWidth)).toBeGreaterThan(0);
	};
	await isShown(picture.locator(".token"));
	await expect(picture).toContainText("The players can find the name of the monster in the address of its picture.");
	await form.getByLabel("Name", {exact: true}).fill("Goblin Baron");
	await expect(picture).toContainText("The players get the picture after you show the real name.");
	await form.getByLabel("Name", {exact: true}).fill("Baron Vesper");
	await picture.getByRole("button", {name: "Remove"}).click();
	await expect(picture.locator(".token")).toHaveCount(0);
	await picture.getByRole("button", {name: "Choose a monster"}).click();
	await use("Test Goblin");
	await form.getByRole("button", {name: "Save", exact: true}).click();
	await expect(form.getByText("Saved", {exact: true})).toBeVisible();
	await dm.keyboard.press("Escape");
	await expect(npcs.locator("tr", {hasText: "Baron Vesper"})).toContainText("Players see: Masked guest");
	await isShown(npcs.locator("tr", {hasText: "Baron Vesper"}).locator(".token"));
	await isShown(planned("Baron Vesper").locator(".token"));
	await expect(planned("Lady Vesper").locator(".token")).toHaveCount(0);
	await dm.goto(`/#/party/${party.id}/initiative`);
	await dm.getByPlaceholder("Search monsters...").fill("baron");
	await dm.getByLabel("How many").fill("2");
	await dm.locator(".init-add li", {hasText: "Baron Vesper"}).getByRole("button", {name: "Add"}).click();
	await expect(row("Baron Vesper 2")).toContainText("Players see: Masked guest 2");
	const guests = p.locator(".init-row", {hasText: "Masked guest"});
	await expect(guests).toHaveCount(2);
	await isShown(row("Baron Vesper 2").locator(".token"));
	await isShown(guests.first().locator(".token"));
	await row("Baron Vesper 1").getByRole("button", {name: "Baron Vesper 1", exact: true}).click();
	await dm.getByRole("dialog", {name: "Baron Vesper 1"}).getByRole("button", {name: "+5"}).click();
	await expect(dm.locator(".toast").last()).toContainText("Masked guest's Kiss");
	await dm.keyboard.press("Escape");
	const {log} = await call(dm, `/api/parties/${party.id}/log`, undefined, "GET");
	expect(log.at(-1)).toMatchObject({label: "Masked guest's Kiss", secret: true});
	await call(dm, `/api/parties/${party.id}/rolls/${log.at(-1).id}/show`);
	expect(JSON.stringify([await call(p, `/api/parties/${party.id}/log`, undefined, "GET"), await call(p, `/api/parties/${party.id}/initiative`, undefined, "GET")])).not.toContain("Baron");
	await dm.getByRole("button", {name: "Show the real name: Baron Vesper 2"}).click();
	await expect(p.locator(".init-row", {hasText: "Baron Vesper 2"})).toBeVisible();
	await expect(guests).toHaveCount(1);
	await dm.getByRole("button", {name: "Hide the real name again: Baron Vesper 2"}).click();
	await expect(guests).toHaveCount(2);
	await expect(p.locator("body")).not.toContainText("Baron");
	await dm.getByRole("button", {name: "Undo"}).click(); // the step has a name, and the undo works for the players at once
	await expect(p.locator(".init-row", {hasText: "Baron Vesper 2"})).toBeVisible();

	// The app names the encounters before an NPC goes. Then the encounter keeps it as a deleted one.
	await dm.goto(`/#/party/${party.id}/prepare`);
	await dm.getByRole("button", {name: "Delete Lady Vesper"}).click();
	const question = dm.getByRole("dialog", {name: "Delete"});
	await expect(question).toContainText("These encounters have it: The ball (party Masked Ball).");
	await question.getByRole("button", {name: "Delete"}).click();
	await expect(planned("Lady Vesper")).toContainText("deleted");
	await expect(planned("Lady Vesper").locator(".enc-monsters__cr")).toHaveText("2");
	await expect(card).toContainText("You deleted this NPC: Lady Vesper.");
	await dm.goto(`/#/party/${party.id}/initiative`);
	await row("Lady Vesper 2").getByRole("button", {name: "Lady Vesper 2", exact: true}).click();
	await expect(dm.getByRole("dialog")).toContainText("This NPC is deleted");
	await dm.keyboard.press("Escape");
	await dm.getByRole("button", {name: "Empty the list"}).click();
	await dm.getByRole("dialog").getByRole("button", {name: "Empty the list"}).click();
	await expect(dm.locator(".init-row")).toHaveCount(0);
	await dm.goto(`/#/party/${party.id}/prepare`);
	await card.getByRole("button", {name: "Show to players in initiative"}).click();
	await expect(dm.locator(".init-row")).toHaveCount(3); // the character, the baron and the goblin
	await expect(row("Lady Vesper")).toHaveCount(0);
	for (const context of contexts) await context.close();
});

test("loot drops and the shop: a player sees neither, and a dropped bag opens in the treasury", async ({browser}) => {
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
		await addSwitch.setChecked(on);
		const saved = page.waitForResponse(r => r.request().method() === "PUT" && r.ok());
		await page.getByRole("button", {name: "Save", exact: true}).click();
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
	await page.selectOption("select[aria-label='Species']", {label: "Oldling (TS1)"});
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
	await expect(dialog.getByRole("row", {name: /Mock Eagle/})).toHaveCount(0);
	// One limit off by hand: the flyer shows again, still marked.
	await pills.getByRole("button", {name: /Movement: Fly/}).click();
	await expect(dialog.getByRole("row", {name: /Mock Eagle/})).toContainText("flying speed");
	await expect(mine).toHaveAttribute("aria-pressed", "false");
	await mine.click();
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

test("companions: add from the monster browser, hit points, full entry, and they stay after a reload", async () => {
	await page.getByRole("tab", {name: "Companions"}).click();
	// Without a companion the browser is open, with all monsters.
	const browser = page.getByTestId("add-companion");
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

test("spells: C starts and ends concentration with feedback, and the properties have their own column", async () => {
	// A wizard with a fixed spell list, imported as a character file.
	const wizard = {
		...newCharacter({ruleset: "2024", name: "Spell Table"}),
		species: {key: "testling|tst"},
		abilities: {method: "manual", base: {str: 8, dex: 14, con: 14, int: 16, wis: 12, cha: 10}},
		levels: [1, 2, 3].map(() => ({class: "wizard|tst", hp: null})),
		pools: {
			"spells:wizard|tst:cantrips": ["spark|tst"],
			"spells:wizard|tst:book": ["bolt|tst", "blur test|tst", "practice spell a|tst"],
			"spells:wizard|tst:prepared": ["blur test|tst", "practice spell a|tst"],
		},
	};
	await page.goto("/#/new");
	await page.locator("input[type=file]").setInputFiles({name: "wizard.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(wizard))});
	await expect(page.locator(".sheet-name")).toHaveText("Spell Table");
	await page.getByRole("tab", {name: "Spells"}).click();
	const table = page.locator(".spell-table").first();
	await expect(table.locator("thead")).toContainText("Properties");
	const blur = table.locator("tr", {hasText: "Blur Test"});
	const concentrate = blur.getByRole("button", {name: "Concentrate on Blur Test"});
	const banner = page.getByTestId("concentration-banner");
	await expect(concentrate).toHaveAttribute("aria-pressed", "false");
	await concentrate.click();
	await expect(concentrate).toHaveAttribute("aria-pressed", "true");
	await expect(banner).toContainText("Blur Test");
	// A second click ends it, and so does the button of the banner.
	await concentrate.click();
	await expect(banner).toHaveCount(0);
	await concentrate.click();
	await banner.getByRole("button", {name: "End concentration"}).click();
	await expect(banner).toHaveCount(0);
	await expect(concentrate).toHaveAttribute("aria-pressed", "false");
	// Ritual shows in the same column. It is a mark, not a button.
	const ritual = table.locator("tr", {hasText: "Practice Spell A"});
	await expect(ritual.locator(".spell-prop--r")).toHaveText("R");
	await expect(ritual.getByRole("button", {name: /Concentrate on/})).toHaveCount(0);

	// Damage while concentrating asks for a Constitution save, below the hit points.
	await concentrate.click();
	await page.getByRole("tab", {name: "Main"}).click();
	const hp = page.locator(".hp-box").getByLabel("Current", {exact: true});
	const full = Number(await hp.inputValue());
	const check = page.getByTestId("concentration-check");
	await expect(check).toHaveCount(0);
	await hp.fill("-8");
	await hp.press("Enter");
	await expect(check).toContainText("Concentration on Blur Test");
	await expect(check).toContainText("DC 10");
	await expect(hp).toHaveValue(String(full - 8));
	// A wrong number is corrected in the box. The hit points and the DC follow.
	const damage = check.getByLabel("Damage");
	await damage.fill("26");
	await damage.press("Enter");
	await expect(check).toContainText("DC 13");
	await expect(hp).toHaveValue("0");
	await expect(check).toContainText("At 0 hit points");
	await damage.fill("4");
	await damage.press("Enter");
	await expect(hp).toHaveValue(String(full - 4));
	await expect(check).not.toContainText("At 0 hit points");
	// Two entries for one hit become one. The open save survives a reload.
	await hp.fill("-3");
	await hp.press("Enter");
	await expect(check.getByTestId("concentration-hit")).toHaveCount(2);
	await check.getByRole("button", {name: "These were one hit"}).click();
	await expect(check.getByTestId("concentration-hit")).toHaveCount(1);
	await expect(check.getByLabel("Damage")).toHaveValue("7");
	await saved();
	await page.reload();
	await expect(check.getByLabel("Damage")).toHaveValue("7");
	// Rolling here shows the result, and the player decides.
	await check.getByRole("button", {name: /^Roll /}).click();
	await expect(check).toContainText(/You rolled \d+: (passed|failed)\./);
	await check.getByRole("button", {name: /^Keep (concentration|it anyway)$/}).click();
	await expect(check).toHaveCount(0);
	await page.getByRole("tab", {name: "Spells"}).click();
	await expect(banner).toContainText("Blur Test");
	// A failed save with real dice ends the concentration. Healing asks for nothing.
	await page.reload();
	await hp.fill("+3");
	await hp.press("Enter");
	await expect(check).toHaveCount(0);
	await hp.fill("-2");
	await hp.press("Enter");
	await check.getByRole("button", {name: "Failed"}).click();
	await expect(check).toHaveCount(0);
	await page.getByRole("tab", {name: "Spells"}).click();
	await expect(banner).toHaveCount(0);
});

/** A Priest of level 3 of the Dawn subclass, with a wand and a ring that give spells. */
function priestCharacter (name, extraLevels = [], extraPools = {}) {
	return {
		...newCharacter({ruleset: "2024", name}),
		species: {key: "testling|tst"},
		abilities: {method: "manual", base: {str: 10, dex: 10, con: 14, int: 14, wis: 16, cha: 12}},
		levels: [...[1, 2, 3].map(() => "priest|tst"), ...extraLevels].map(cls => ({class: cls, hp: null})),
		subclasses: {"priest|tst": "priest|tst|dawn|tst"},
		pools: {
			"spells:priest|tst:cantrips": ["kind word|tst"],
			"spells:priest|tst:prepared": ["mend wounds|tst", "quick word|tst", "long prayer|tst", "smite ward|tst", "grow test|tst"],
			...extraPools,
		},
		inventory: [
			{id: "wand", ref: "wand of test sparks|tst", qty: 1, equipped: true, attuned: true},
			{id: "ring", ref: "ring of test veils|tst", qty: 1, equipped: true},
		],
	};
}

async function importCharacter (character) {
	await page.goto("/#/new");
	await page.locator("input[type=file]").setInputFiles({name: "character.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(character))});
	await expect(page.locator(".sheet-name")).toHaveText(character.name);
	await page.getByRole("tab", {name: "Spells"}).click();
}

/**
 * The boxes of every spell table: the header cells, the three places for C, R and M in each row, the row heights,
 * and how far the middle of the marks and buttons of a row is from the middle of its name.
 */
const measureSpellTables = phone => page.evaluate(phone => {
	const round = n => Math.round(n * 10) / 10;
	const box = el => el.getBoundingClientRect();
	const middle = el => box(el).y + box(el).height / 2;
	return [...document.querySelectorAll(".spell-table")].map(table => {
		const rows = [...table.querySelectorAll(".spell-table__row")];
		return {
			heads: [...table.querySelectorAll("thead th")].filter(th => th.getClientRects().length).map(th => [th.textContent, round(box(th).x), round(box(th).width)]),
			slots: rows.map(row => [...row.querySelector(".spell-props").children].map(slot => round(box(slot).x))),
			heights: rows.map(row => round(box(row).height)),
			offsets: rows.map(row => {
				const name = middle(row.querySelector(".col-name button"));
				return Math.max(...[...row.querySelectorAll(`.spell-prop:not(.spell-prop--none), ${phone ? "" : ".col-time .cast, "}.col-roll .spell-nums`)].map(el => Math.abs(middle(el) - name)), 0);
			}),
		};
	});
}, phone);

/**
 * All tables have the same columns, the same places for C, R and M, one row height, and centred rows. On a phone, the time
 * is in the second line, and a long name or origin makes its row higher (test/hosted/phone.spec.js).
 */
async function expectAligned (boxes, {phone = false} = {}) {
	await expect(page.locator(".spell-table")).toHaveCount(boxes);
	const tables = await measureSpellTables(phone);
	for (const table of tables) expect(table.heads).toEqual(tables[0].heads);
	const slots = tables.flatMap(table => table.slots);
	expect(slots[0]).toHaveLength(3);
	expect(slots[1][0]).toBeGreaterThan(0);
	for (const places of slots) expect(places).toEqual(slots[0]);
	const heights = tables.flatMap(table => table.heights);
	if (!phone) expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(0.5);
	expect(Math.max(...tables.flatMap(table => table.offsets))).toBeLessThanOrEqual(2);
}

const noSideScrollNow = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
const spellRows = (scope, name) => scope.locator(".spell-table__row").filter({has: page.locator(".col-name button", {hasText: new RegExp(`^${name}$`)})});

test("spells: with one caster class, granted spells are in the level groups with their origin and casting time", async () => {
	await importCharacter(priestCharacter("Dawn Caster"));
	const box = page.locator(".spell-box");
	await expect(box).toHaveCount(1);
	await expect(box.locator(".spell-table__group th")).toHaveText(["Cantrips", "1st", "2nd", "3rd"]);
	await expect(page.locator(".spells-tab")).not.toContainText("Other spells");
	await expect(box.locator("thead th")).toHaveText(["Cast", "Spell", "Time", "Properties", "Attack", "From", "Source"]);
	// A spell of the player has no mark. A granted one names its origin and how it is used.
	await expect(spellRows(box, "Mend Wounds").locator(".spell-from")).toHaveCount(0);
	await expect(spellRows(box, "Bolt").locator(".spell-from")).toHaveText("Dawn · always prepared");
	await expect(spellRows(box, "Parry Ward").locator(".spell-from")).toHaveText("Dawn · at will");
	await expect(spellRows(box, "Fireflies").locator(".spell-from")).toHaveText("Wand of Test Sparks · 3 charges, cast at level 5");
	await expect(spellRows(box, "Fireflies").locator(".spell-from")).toHaveAttribute("title", /^Item: /);
	// Casting times in words.
	await expect(spellRows(box, "Mend Wounds").locator(".col-time")).toHaveText("Action");
	await expect(spellRows(box, "Quick Word").locator(".col-time")).toHaveText("Bonus action");
	await expect(spellRows(box, "Parry Ward").locator(".col-time")).toHaveText("Reaction");
	await expect(spellRows(box, "Long Prayer").locator(".col-time")).toHaveText("10 min");
	await expect(spellRows(box, "Grow Test").locator(".col-time")).toHaveText("Action or 8 h");
	// The ring uses another ability, so its spell shows its own save DC. The wand names no ability: no number.
	const flicker = spellRows(box, "Holy Flicker");
	await expect(flicker.filter({hasText: "Ring of Test Veils"}).locator(".col-roll")).toHaveText("DC 11CHA");
	await expect(flicker.filter({hasText: "Dawn"}).locator(".col-roll")).toHaveText("");
	await expect(spellRows(box, "Spark").locator(".col-roll")).toHaveText("");
	await expectAligned(1);
});

test("spells: the columns of all boxes line up, on a desktop and on a phone", async () => {
	await importCharacter(priestCharacter("Two Casters", ["wizard|tst"], {
		"spells:wizard|tst:cantrips": ["spark|tst"],
		"spells:wizard|tst:book": ["bolt|tst", "practice spell a|tst", "practice spell b|tst"],
		"spells:wizard|tst:prepared": ["practice spell a|tst"],
	}));
	await expect(page.locator(".spell-box .panel__title")).toHaveText(["Priest", "Wizard", "Other spells"]);
	const other = page.locator(".spell-box").nth(2);
	await expect(other.locator(".spell-table__group th")).toHaveText(["Cantrips", "1st", "3rd"]);
	await expect(spellRows(other, "Veil").first().locator(".spell-from")).toContainText("1/");
	// The wizard attacks with its own bonus. The box of the other spells has no numbers in its head.
	await expect(spellRows(page.locator(".spell-box").nth(1), "Spark").getByRole("button", {name: "Spell attack: Spark"})).toBeVisible();
	await expectAligned(3);
	await page.setViewportSize({width: 390, height: 844});
	await noSideScrollNow();
	await expectAligned(3, {phone: true});
	// Nothing of a table is wider than its box.
	const cut = await page.evaluate(() => [...document.querySelectorAll(".spell-table")].filter(table => table.scrollWidth > table.clientWidth + 1).length);
	expect(cut).toBe(0);
	await page.setViewportSize({width: 1280, height: 720});
});

test("spells: the spellbook lists what a caster could prepare, and its buttons prepare spells", async () => {
	const open = page.getByRole("button", {name: "Spellbook: Priest"});
	// The button is at the top of the tab, right below the tab bar and above every box.
	const top = async locator => (await locator.boundingBox()).y;
	const tabs = page.locator(".tabs").first();
	expect(await top(open) - await top(tabs)).toBeLessThan(160);
	expect(await top(open)).toBeLessThan(await top(page.locator(".spells-tab .panel").first()));
	await open.click();
	const dialog = page.getByRole("dialog", {name: "Spellbook: Priest"});
	await expect(dialog).toContainText("By the rules, you change your prepared spells after a long rest. The buttons in this list work at any time.");
	await expect(dialog).toContainText("Prepared now: 5 of 6");
	await expect(dialog).not.toContainText("only one prepared spell");
	const row = name => dialog.locator(".flist__table tbody tr").filter({has: page.locator(".flist__name", {hasText: new RegExp(`^${name}$`)})});
	const button = name => row(name).locator(".flist__action button");
	await expect(button("Mend Wounds")).toHaveText("✓ Prepared");
	await expect(button("Mend Wounds")).toHaveAttribute("aria-pressed", "true");
	await expect(row("Bolt").locator(".spellbook__marks")).toHaveText("Always prepared");
	await expect(button("Bolt")).toHaveCount(0);
	await expect(row("Short Rite")).toHaveCount(1);
	await expect(row("Short Rite").locator(".spellbook__marks")).toHaveCount(0);
	// No cantrips, nothing above the highest level, and no spell of another class list.
	for (const name of ["Kind Word", "High Rite", "Blur Test"]) await expect(row(name)).toHaveCount(0);
	// The sixth spell fills the limit. Then no further spell can be prepared, but a prepared one can go.
	await button("Short Rite").click();
	await expect(button("Short Rite")).toHaveText("✓ Prepared");
	await expect(dialog).toContainText("Prepared now: 6 of 6");
	await expect(dialog).toContainText("To prepare another spell, remove one first");
	await expect(button("Great Rite")).toBeDisabled();
	await expect(button("Short Rite")).toBeEnabled();
	await button("Short Rite").click();
	await expect(dialog).toContainText("Prepared now: 5 of 6");
	await expect(button("Great Rite")).toBeEnabled();
	await button("Great Rite").click();
	await expect(dialog).toContainText("Prepared now: 6 of 6");
	// The filters of the list work here too.
	await filterButton(dialog).click();
	await groupChip("Status", "Not prepared").click();
	await doneButton().click();
	await expect(row("Short Rite")).toHaveCount(1);
	await expect(row("Mend Wounds")).toHaveCount(0);
	// The sheet and the builder show the same choice.
	await dialog.locator(".modal__close").click();
	await expect(spellRows(page.locator(".spells-tab"), "Great Rite")).toHaveCount(1);
	await open.click();
	await page.setViewportSize({width: 390, height: 640});
	await expect(dialog.locator(".modal__close")).toBeInViewport();
	await expect(dialog.locator(".modal__head")).toBeInViewport();
	await noSideScrollNow();
	const sideways = await dialog.locator(".flist__table-wrap").evaluate(el => el.scrollWidth - el.clientWidth);
	expect(sideways).toBeLessThanOrEqual(1);
	// On a phone, a name opens the spell over the list, and Escape closes only the spell.
	await row("Short Rite").locator(".flist__name").click();
	const spell = page.getByRole("dialog", {name: "Short Rite"});
	await expect(spell.getByText("Test spell Short Rite.")).toBeVisible();
	await expect(spell.locator(".modal__close")).toBeInViewport();
	await expect(page.getByRole("dialog")).toHaveCount(2);
	await page.keyboard.press("Escape");
	await expect(page.getByRole("dialog")).toHaveCount(1);
	await expect(dialog).toBeVisible();
	await page.setViewportSize({width: 1280, height: 720});
	await dialog.locator(".modal__close").click();
	await expect(dialog).toHaveCount(0);

	// A wizard sees the spells of the spellbook.
	await page.getByRole("button", {name: "Spellbook: Wizard"}).click();
	const book = page.getByRole("dialog", {name: "Spellbook: Wizard"});
	await expect(book.locator(".flist__table tbody tr")).toHaveCount(3);
	await expect(book.locator(".flist__action button", {hasText: "✓ Prepared"})).toHaveCount(1);
	await expect(book).toContainText("The list has the spells of your spellbook");
	await book.getByRole("link", {name: "Open Spells & Options"}).click();
	await expect(page).toHaveURL(/\/build\/spells$/);

	// A character without such a class has no spellbook.
	await page.goto("/#/");
	await page.locator(".card", {hasText: "Ser Test"}).getByRole("button", {name: "Sheet"}).click();
	await page.getByRole("tab", {name: "Spells"}).click();
	await expect(page.getByRole("button", {name: /^Spellbook:/})).toHaveCount(0);
});

test("print view: every spell of the character, each once and with what gives it", async () => {
	const lamp = {id: "lamp", ref: "lamp of test light|tst", qty: 1, equipped: true};
	const printed = async character => {
		await importCharacter(character);
		await page.goto(page.url().replace(/\/sheet.*$/, "/print"));
		const spells = page.getByTestId("print-spells");
		await expect(spells).toBeVisible();
		return {spells, rows: await spells.locator("[data-spell]").evaluateAll(els => els.map(e => e.dataset.spell))};
	};
	const wizard = await printed({...priestCharacter("Paper Wizard"), subclasses: {}, inventory: [lamp],
		levels: [1, 2, 3].map(() => ({class: "wizard|tst", hp: null})),
		pools: {"spells:wizard|tst:cantrips": ["spark|tst"], "spells:wizard|tst:book": ["bolt|tst", "blur test|tst"], "spells:wizard|tst:prepared": ["blur test|tst"]}});
	expect(wizard.rows).toEqual(expect.arrayContaining(["spark|tst", "blur test|tst", "bolt|tst"]));
	expect(new Set(wizard.rows).size).toBe(wizard.rows.length);
	await expect(wizard.spells).toContainText("Spellbook");
	await expect(wizard.spells).toContainText("Lamp of Test Light");
	// The spells of the subclass, and a character without a caster class.
	await expect((await printed(priestCharacter("Paper Priest"))).spells).toContainText("Dawn");
	const fighter = await printed({...priestCharacter("Paper Fighter"), subclasses: {}, pools: {}, inventory: [lamp], levels: [{class: "fighter|tst", hp: null}]});
	await expect(fighter.spells).toContainText("Other spells");
	await expect(fighter.spells).not.toContainText("Spell slots");
});

test("print view: spell cards, with the choice of the spells, the count and the whole text", async () => {
	await importCharacter({...priestCharacter("Card Wizard"), subclasses: {}, inventory: [],
		levels: [1, 2, 3].map(() => ({class: "wizard|tst", hp: null})),
		pools: {"spells:wizard|tst:cantrips": ["spark|tst"], "spells:wizard|tst:book": ["bolt|tst", "leap|tst", "practice spell a|tst", "blur test|tst"], "spells:wizard|tst:prepared": ["blur test|tst"]}});
	const url = page.url().replace(/\/sheet.*$/, "/print");
	await page.goto(url);
	const cards = page.locator(".spell-cards:not(.spell-cards--ruler) .spell-card");
	const count = page.locator(".spell-cards-choice").getByRole("status");
	const openCards = async () => {
		await page.getByRole("button", {name: "Spell cards", exact: true}).click();
		await page.locator(".spell-cards-choice summary").click();
	};
	await expect(page.getByRole("button", {name: "Sheet", exact: true})).toHaveAttribute("aria-pressed", "true");
	await openCards();
	// At the start: the cantrip and the prepared spell. The rest of the spellbook has no mark.
	await expect(count).toHaveText("Cards: 2 · Pages: 1");
	await expect(cards.locator("h3")).toHaveText(["Spark", "Blur Test"]);
	await expect(cards.nth(1)).toContainText("2nd-level illusion · Concentration");
	for (const fact of ["Casting Time: 1 action", "Range: 60 feet", "Components: V, S", "Duration: Concentration, 1 minute"]) await expect(cards.nth(1)).toContainText(fact);

	// A long spell needs more cards. All its words are there, in their order.
	await page.getByRole("checkbox", {name: /^Practice Spell A/}).check();
	await expect(cards.filter({hasText: "Practice Spell A"})).toContainText("1st-level conjuration · Ritual");
	await page.getByRole("checkbox", {name: /^Practice Spell A/}).uncheck();
	await page.getByRole("checkbox", {name: /^Bolt/}).check();
	await page.getByRole("checkbox", {name: /^Spark/}).uncheck();
	await expect(count).toHaveText("Cards: 2 · Pages: 1");
	await page.getByRole("checkbox", {name: /^Leap/}).check();
	const leap = cards.filter({has: page.getByRole("heading", {name: "Leap", exact: true})});
	await expect(leap.first()).toContainText("1st-level transmutation");
	const n = await leap.count();
	expect(n).toBeGreaterThan(2);
	await expect(leap.locator(".spell-card__part")).toHaveText(Array.from({length: n}, (_, i) => `${i + 1}/${n}`));
	await expect(count).toHaveText(`Cards: ${n + 2} · Pages: ${Math.ceil((n + 2) / 9)}`);
	const shown = wordsOfText((await leap.locator(".spell-card__body :is(p, h4, td)").allInnerTexts()).join(" "));
	const own = shown.slice(shown.indexOf("leap0"));
	expect(own).toEqual(wordsOfEntries([longSpell.entries, longSpell.entriesHigherLevel]).filter(w => !["d20", "Result"].includes(w)));
	// A table that goes on has its head again.
	for (const table of await leap.locator("table").all()) await expect(table.locator("th")).toHaveText(["d20", "Result"]);

	// On paper: the size of a card, nothing cut off, no small text, black on white in the night mode too, and no cut card.
	await page.evaluate(() => document.documentElement.classList.add("night"));
	await page.emulateMedia({media: "print"});
	const sizes = await cards.evaluateAll(els => els.map(el => {
		const mm = px => Math.round(px / 96 * 254) / 10;
		const box = el.getBoundingClientRect();
		const body = el.querySelector(".spell-card__body");
		const texts = [...el.querySelectorAll("*")].map(x => getComputedStyle(x));
		return {
			size: [mm(box.width), mm(box.height)],
			over: Math.max(0, Math.round(body.firstChild.getBoundingClientRect().height - body.getBoundingClientRect().height), body.scrollWidth - body.clientWidth),
			small: texts.some(s => parseFloat(s.fontSize) < 6.5 / 72 * 96 - .01),
			colors: [...new Set([getComputedStyle(el).backgroundColor, ...texts.map(s => s.color)])],
		};
	}));
	for (const s of sizes) expect(s).toEqual({size: [63, 88], over: 0, small: false, colors: ["rgb(255, 255, 255)", "rgb(0, 0, 0)"]});
	expect(await page.evaluate(() => [getComputedStyle(document.documentElement), getComputedStyle(document.body)].map(s => s.backgroundColor))).toEqual(["rgb(255, 255, 255)", "rgb(255, 255, 255)"]);
	expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe("light");
	for (const format of ["A4", "Letter"]) {
		const pdf = (await page.pdf({format})).toString("latin1");
		expect(pdf.match(/\/Type\s*\/Page\b/g), format).toHaveLength(Math.ceil((n + 2) / 9));
	}
	await page.emulateMedia({media: null});

	// The choice is only for this print. No spell at all gives no card.
	for (const name of [/^Blur Test/, /^Bolt/, /^Leap/]) await page.getByRole("checkbox", {name}).uncheck();
	await expect(count).toHaveText("Choose at least one spell.");
	await expect(cards).toHaveCount(0);
	await page.reload();
	await expect(page.getByTestId("print-spells")).toBeVisible();
	await openCards();
	await expect(cards.locator("h3")).toHaveText(["Spark", "Blur Test"]);

	// A character without spells has no choice.
	await importCharacter({...priestCharacter("Cardless Fighter"), subclasses: {}, pools: {}, inventory: [], levels: [{class: "fighter|tst", hp: null}]});
	await page.goto(page.url().replace(/\/sheet.*$/, "/print"));
	await expect(page.locator(".print-page").first()).toBeVisible();
	await expect(page.getByRole("button", {name: "Spell cards", exact: true})).toHaveCount(0);
});

test("spells: Cast spends the chosen slot, asks before it ends a concentration, and shows the dice", async () => {
	await importCharacter(priestCharacter("Cast Caster", ["wizard|tst", "wizard|tst", "wizard|tst"], {
		"spells:wizard|tst:cantrips": ["spark|tst"],
		"spells:wizard|tst:book": ["bolt|tst", "blur test|tst"],
		"spells:wizard|tst:prepared": ["blur test|tst"],
	}));
	const slots = level => page.locator(".spells-tab .panel", {hasText: "Spell slots"}).locator("li").filter({hasText: level});
	const used = level => slots(level).locator(".pip.used");
	const cast = name => page.getByRole("button", {name: `Cast ${name}`, exact: true}).first();
	const dialog = page.getByRole("dialog");
	const confirm = dialog.getByRole("button", {name: "Cast", exact: true});
	const close = () => dialog.locator(".modal__foot").getByRole("button", {name: "Close"}).click();

	// A spell of level 1 with a slot of level 2.
	await cast("Mend Wounds").click();
	await expect(dialog.getByLabel(/1st-level spell slot \(4 of 4 free\)/)).toBeChecked();
	await dialog.getByLabel(/2nd-level spell slot \(3 of 3 free\)/).check();
	await expect(used("2nd")).toHaveCount(0);
	await confirm.click();
	await expect(dialog.getByRole("status")).toContainText("Cast with a 2nd-level spell slot.");
	await close();
	await expect(used("2nd")).toHaveCount(1);
	await expect(used("1st")).toHaveCount(0);

	// A cantrip asks nothing and spends nothing. Its dice follow the level of the character.
	await cast("Spark").click();
	await expect(dialog.getByRole("status")).toContainText("Cast without cost.");
	await expect(dialog.getByRole("button", {name: /^Spell attack/})).toBeVisible();
	await dialog.getByRole("button", {name: "Fire damage 2d10"}).click();
	await expect(dialog.locator(".cast-results li")).toContainText("Fire damage:");
	await close();
	await expect(used("1st")).toHaveCount(0);
	await expect(used("2nd")).toHaveCount(1);

	// The saving throw, and the damage of the slot level with the text for higher levels.
	await cast("Burst").click();
	await dialog.getByLabel(/3rd-level spell slot/).check();
	await confirm.click();
	await expect(dialog).toContainText(/Saving throw: DC \d+ Dexterity/);
	await expect(dialog.getByRole("button", {name: "Fire damage 4d6"})).toBeVisible();
	await expect(dialog.getByTestId("cast-higher")).toContainText("The damage increases by 1d6.");
	await close();

	// A second concentration spell replaces the first only after the confirmation.
	const banner = page.getByTestId("concentration-banner");
	await cast("Smite Ward").click();
	await expect(dialog.getByRole("alert")).toHaveCount(0);
	await confirm.click();
	await close();
	await expect(banner).toContainText("Smite Ward");
	await cast("Blur Test").click();
	await expect(dialog.getByRole("alert")).toContainText("your concentration on Smite Ward ends");
	await dialog.getByRole("button", {name: "Cancel"}).click();
	await expect(banner).toContainText("Smite Ward");
	// With all slots of level 2 and higher spent, nothing is selected, and only the dice are possible.
	await cast("Burst").click();
	await confirm.click();
	await close();
	await expect(used("2nd")).toHaveCount(3);
	await slots("3rd").locator(".pip").nth(2).click();
	await expect(used("3rd")).toHaveCount(3);
	await cast("Blur Test").click();
	await expect(dialog.getByTestId("cast-no-slot")).toContainText("level 2 or higher");
	await expect(confirm).toBeDisabled();
	await dialog.getByRole("button", {name: "Cancel"}).click();
	await slots("2nd").locator(".pip.used").first().click();
	await cast("Blur Test").click();
	await confirm.click();
	await close();
	await expect(banner).toContainText("Blur Test");

	// On a phone the Cast buttons stay inside the tables.
	await page.setViewportSize({width: 390, height: 844});
	await noSideScrollNow();
	await expectAligned(3, {phone: true});
	await page.setViewportSize({width: 1280, height: 720});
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

test("a Mode: the sheet has the values of the picked armor model only, and a rest names the choice", async ({browser}) => {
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

test("class dice: the sheet shows the die of the class level below the attacks, and a click rolls it", async () => {
	await importCharacter(priestCharacter("Sneaky Priest"));
	await page.getByRole("tab", {name: "Main"}).click();
	const box = page.getByTestId("class-dice");
	await box.getByRole("button", {name: "Sneak Attack 2d6"}).click();
	await expect(page.locator(".dice-panel")).toContainText("Sneak Attack");
	await expect(page.locator(".dice-panel")).toContainText("2d6");
	// A character whose classes have no such column has no box.
	await page.goto("/#/");
	await page.locator(".card", {hasText: "Ser Test"}).getByRole("button", {name: "Sheet"}).click();
	await expect(page.locator(".actions-panel .action-cols__hit").first()).toBeVisible();
	await expect(box).toHaveCount(0);
});

test("item charges: each item has a counter, a new day gives charges back, and a spell of an item spends them", async () => {
	const base = priestCharacter("Charge Bearer");
	await importCharacter({...base, inventory: [
		{id: "wand", ref: "wand of test sparks|tst", qty: 1, equipped: true, attuned: true},
		{id: "lamp", ref: "lamp of test light|tst", qty: 1},
		{id: "pack", ref: "test backpack|tst", qty: 1},
	]});
	const dialog = page.getByRole("dialog");
	await page.getByRole("tab", {name: "Inventory"}).click();
	const row = name => page.locator(".inv-table tbody tr").filter({has: page.locator(".rd__ref", {hasText: new RegExp(`^${name}$`)})});
	const wand = row("Wand of Test Sparks");
	await expect(wand.locator(".inv-charges")).toContainText("Charges: 7 of 7");

	// A cast from the wand spends its charges.
	await page.getByRole("tab", {name: "Spells"}).click();
	await page.getByRole("button", {name: "Cast Fireflies", exact: true}).click();
	await expect(dialog.getByLabel(/Wand of Test Sparks: uses 3 \(7 of 7 left\)/)).toBeChecked();
	await dialog.getByRole("button", {name: "Cast", exact: true}).click();
	await dialog.locator(".modal__foot").getByRole("button", {name: "Close"}).click();
	await page.getByRole("tab", {name: "Inventory"}).click();
	await expect(wand.locator(".inv-charges")).toContainText("Charges: 4 of 7");

	// The spent charges stay with the item in a bag.
	const lamp = row("Lamp of Test Light");
	await lamp.getByRole("button", {name: "Charges of Lamp of Test Light 3"}).click();
	await expect(lamp.locator(".inv-charges")).toContainText("Charges: 2 of 5");
	await dragItem(lamp, row("Test Backpack"));
	await expect(lamp).toHaveAttribute("data-drop-bag", "pack");
	await expect(lamp.locator(".inv-charges")).toContainText("Charges: 2 of 5");

	// The resource box has the same counters. A short rest does not change an item that recharges at dawn.
	await page.getByRole("tab", {name: "Main"}).click();
	const resources = page.locator(".panel", {has: page.locator(".panel__title", {hasText: "Resources"})});
	await expect(resources.locator("li", {hasText: "Wand of Test Sparks"})).toContainText("(New day: +1d4+1)");
	await expect(resources.locator("li", {hasText: "Lamp of Test Light"})).toContainText("(New day: +2)");
	await page.getByRole("button", {name: "Short rest", exact: true}).click();
	await expect(dialog.getByTestId("rest-changes")).not.toContainText("Wand of Test Sparks");
	await expect(dialog.getByLabel(/A new day starts/)).toHaveCount(0);
	await dialog.getByRole("button", {name: "Cancel"}).click();

	// A long rest starts a new day unless the player says otherwise.
	await page.getByRole("button", {name: "Long rest", exact: true}).click();
	const changes = dialog.getByTestId("rest-changes");
	await expect(changes).toContainText("Wand of Test Sparks: gets back 1d4+1 charges (4 of 7 left now)");
	await expect(changes).toContainText("Lamp of Test Light: 2 → 4 left");
	await dialog.getByLabel(/A new day starts/).uncheck();
	await expect(changes).not.toContainText("Lamp of Test Light");
	await expect(changes).not.toContainText("Wand of Test Sparks");
	await dialog.getByLabel(/A new day starts/).check();
	await dialog.getByRole("button", {name: "Take long rest"}).click();
	await expect(dialog).toHaveCount(0);
	await page.getByRole("tab", {name: "Inventory"}).click();
	await expect(lamp.locator(".inv-charges")).toContainText("Charges: 4 of 5");
	// 1d4+1 gives 2 to 5 charges back, so 6 or 7 are there.
	await expect(wand.locator(".inv-charges")).toContainText(/Charges: [67] of 7/);
	await page.setViewportSize({width: 390, height: 844});
	await noSideScrollNow();
	await page.setViewportSize({width: 1280, height: 720});
});

test("item charges: with two equal wands, the player chooses which one pays", async () => {
	const base = priestCharacter("Two Wands");
	const wand = id => ({id, ref: "wand of test sparks|tst", qty: 1, equipped: true, attuned: true});
	await importCharacter({...base, inventory: [wand("a"), wand("b")]});
	const dialog = page.getByRole("dialog");
	const choice = n => dialog.getByLabel(new RegExp(`Wand of Test Sparks \\(${n}\\): uses 3`));
	const cast = page.getByRole("button", {name: "Cast Fireflies", exact: true});
	await expect(cast).toHaveCount(1);
	await cast.click();
	await expect(choice(1)).toBeChecked();
	await choice(2).check();
	await dialog.getByRole("button", {name: "Cast", exact: true}).click();
	await expect(dialog.getByRole("status")).toContainText("Wand of Test Sparks (2)");
	await dialog.locator(".modal__foot").getByRole("button", {name: "Close"}).click();

	// A row of a spell in the Actions box has a named counter for each wand. A spell without a value is a button with the uses.
	await page.getByRole("tab", {name: "Main"}).click();
	await expect(page.locator(".actions-panel .chip", {hasText: "Fireflies"})).toHaveText("Fireflies 7/7 4/7");
	const uses = page.locator(".actions-panel .action-cols__row", {hasText: "Spark"}).locator(".action-use");
	await expect(uses).toHaveCount(2);
	await expect(uses.nth(0)).toContainText("Wand of Test Sparks (1)");
	await expect(uses.nth(0).locator('.pip[aria-pressed="true"]')).toHaveCount(0);
	await expect(uses.nth(1)).toContainText("Wand of Test Sparks (2)");
	await expect(uses.nth(1).locator('.pip[aria-pressed="true"]')).toHaveCount(3);
	await page.setViewportSize({width: 390, height: 844});
	await noSideScrollNow();
	await page.setViewportSize({width: 1280, height: 720});
});

test("inventory: packs unpack, items get own names, and own items have text and weight", async () => {
	await importCharacter({...priestCharacter("Pack Mule"), inventory: [
		{id: "pack", ref: "test pack|tst", qty: 1},
		{id: "sword", ref: "longsword|tst", qty: 1, equipped: true},
	]});
	await page.getByRole("tab", {name: "Inventory"}).click();
	const table = page.locator(".inventory");
	const row = name => table.locator("tbody tr").filter({has: page.locator(".rd__ref", {hasText: new RegExp(`^${name}$`)})});
	await row("Test Pack").getByRole("button", {name: "Unpack Test Pack"}).click();
	await expect(row("Test Pack")).toHaveCount(0);
	await expect(row("Test Backpack")).toContainText("0 inside · 0 / 30 lb.");
	await expect(row("Dagger").getByLabel("Quantity of Dagger")).toHaveValue("3");
	await expect(row("Ten feet of string")).toHaveAttribute("data-drop-bag", "");
	// A new pack comes unpacked.
	await page.getByRole("button", {name: "+ Add item"}).click();
	await page.locator(".flist").getByRole("searchbox").fill("Test Pack");
	await page.locator(".flist__table tbody tr", {hasText: "Test Pack"}).getByRole("button", {name: "+ Add"}).click();
	await expect(row("Test Pack")).toHaveCount(0);
	// Two bags with one name get a number.
	await expect(table.getByRole("button", {name: /^Test Backpack/})).toHaveCount(2);
	await page.locator(".panel__head").getByRole("button", {name: "Close", exact: true}).click();
	await expect(row("Ten feet of string")).toHaveCount(2);
	for (const name of ["Dagger", "Ten feet of string"]) await row(name).last().getByRole("button", {name: "Remove"}).click();
	await table.locator("tbody tr", {has: page.getByRole("button", {name: "Test Backpack (2)", exact: true})}).getByRole("button", {name: "Remove"}).click();
	await expect(row("Test Backpack")).toHaveCount(1);

	// An own name, note and weight for an item of the data. The attack carries the name, and its numbers stay.
	const dialog = page.getByRole("dialog");
	await row("Longsword").getByRole("button", {name: "Edit Longsword"}).click();
	await expect(dialog).toContainText("The rules of this item stay as your data has them.");
	await dialog.getByLabel(/^Name/).fill("Grandma's blade");
	await dialog.getByLabel("Note").fill("Sharp, with a chipped hilt.");
	await dialog.getByLabel(/^Weight/).fill("one");
	await expect(dialog.getByRole("button", {name: "Save"})).toBeDisabled();
	await dialog.getByLabel(/^Weight/).fill("4,5");
	await dialog.getByRole("button", {name: "Save"}).click();
	await expect(row("Grandma's blade")).toContainText("Longsword");
	await expect(row("Grandma's blade").locator(".inv-item__note")).toHaveText("Sharp, with a chipped hilt.");
	await page.getByRole("tab", {name: "Main"}).click();
	await expect(page.locator(".actions-panel")).toContainText("Grandma's blade");
	await page.getByRole("tab", {name: "Inventory"}).click();
	// Empty fields give back what the data has.
	await row("Grandma's blade").getByRole("button", {name: "Edit Grandma's blade"}).click();
	await dialog.getByLabel(/^Name/).fill("");
	await dialog.getByLabel("Note").fill("");
	await dialog.getByLabel(/^Weight/).fill("");
	await dialog.getByRole("button", {name: "Save"}).click();
	await expect(row("Longsword")).toHaveCount(1);
	await expect(row("Longsword").locator(".inv-item__note")).toHaveCount(0);

	// An own item with a description, a weight and a quantity, which can be changed later.
	await page.getByRole("button", {name: "+ Own item"}).click();
	await dialog.getByLabel("Name", {exact: true}).fill("Lucky coin");
	await dialog.getByLabel("Description").fill("From a friend.");
	await dialog.getByLabel(/^Weight/).fill("0.5");
	await dialog.getByLabel("Quantity").fill("4");
	await dialog.getByRole("button", {name: "Add item"}).click();
	await expect(row("Lucky coin").getByLabel("Quantity of Lucky coin")).toHaveValue("4");
	await row("Lucky coin").locator(".rd__ref").click();
	await expect(dialog).toContainText("From a friend.");
	await dialog.locator(".modal__close").click();
	await row("Lucky coin").getByRole("button", {name: "Edit Lucky coin"}).click();
	await expect(dialog.getByLabel("Description")).toHaveValue("From a friend.");
	await dialog.getByLabel("Name", {exact: true}).fill("Unlucky coin");
	await dialog.getByRole("button", {name: "Save"}).click();
	await expect(row("Unlucky coin")).toHaveCount(1);

	// A mouse drags the whole row, here by the name. A click on the name still opens the item.
	const centre = async locator => {
		const box = await locator.boundingBox();
		return [box.x + box.width / 2, box.y + box.height / 2];
	};
	await page.setViewportSize({width: 1280, height: 1600});
	const coin = row("Unlucky coin");
	const [x, y] = await centre(coin.locator(".rd__ref"));
	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x + 12, y, {steps: 3});
	await expect(page.locator(".bag-drag-ghost")).toContainText("Unlucky coin");
	await page.mouse.move(...await centre(row("Test Backpack")), {steps: 8});
	await page.mouse.up();
	await expect(coin).toHaveAttribute("data-drop-bag", /.+/);
	await expect(dialog).toHaveCount(0);
	await coin.locator(".rd__ref").click();
	await expect(dialog).toHaveCount(1);
	await dialog.locator(".modal__close").click();

	// A finger: a swipe over a row starts no drag. A short rest on the row does.
	// An open dice log of an earlier roll would lie over the rows of a narrow window.
	const dice = page.locator(".dice-panel");
	if (await dice.count()) await dice.getByRole("button", {name: "Close"}).click();
	await expect(dice).toHaveCount(0);
	await page.setViewportSize({width: 390, height: 844});
	await noSideScrollNow();
	const cdp = await page.context().newCDPSession(page);
	await cdp.send("Emulation.setTouchEmulationEnabled", {enabled: true});
	const touch = (type, at) => cdp.send("Input.dispatchTouchEvent", {type, touchPoints: at ? [{x: at[0], y: at[1]}] : []});
	const sword = row("Longsword");
	await sword.scrollIntoViewIfNeeded();
	let from = await centre(sword.locator(".inv-cell"));
	await touch("touchStart", from);
	await touch("touchMove", [from[0], from[1] - 60]);
	await page.waitForTimeout(500);
	await expect(page.locator(".bag-drag-ghost")).toHaveCount(0);
	await touch("touchEnd");
	await sword.scrollIntoViewIfNeeded();
	from = await centre(sword.locator(".inv-cell"));
	await touch("touchStart", from);
	await expect(page.locator(".bag-drag-ghost")).toContainText("Longsword");
	const to = await centre(row("Test Backpack").locator(".inv-cell"));
	for (let step = 1; step <= 6; step++) await touch("touchMove", [from[0] + (to[0] - from[0]) * step / 6, from[1] + (to[1] - from[1]) * step / 6]);
	await touch("touchEnd");
	await expect(sword).toHaveAttribute("data-drop-bag", /.+/);
	await expect(dialog).toHaveCount(0);
	await cdp.send("Emulation.setTouchEmulationEnabled", {enabled: false});
	await page.setViewportSize({width: 1280, height: 720});
});

/** A level 3 wizard with spell scrolls. The numbers of the test scrolls make some rolls certain. */
function scrollReader () {
	const scroll = (id, level, spell, extra = {}) => ({id, ref: `test scroll (level ${level})|tst`, qty: 1, ...(spell ? {spell} : {}), ...extra});
	return {
		...newCharacter({ruleset: "2024", name: "Scroll Reader"}),
		species: {key: "testling|tst"},
		abilities: {method: "manual", base: {str: 8, dex: 14, con: 14, int: 16, wis: 12, cha: 10}},
		levels: [1, 2, 3].map(() => ({class: "wizard|tst", hp: null})),
		choices: {"L1:class:skill:0": ["arcana", "history"]},
		pools: {"spells:wizard|tst:book": ["shield wall|tst"], "spells:wizard|tst:prepared": ["shield wall|tst"]},
		currency: {cp: 0, sp: 0, ep: 0, gp: 60, pp: 0},
		inventory: [
			{id: "knife", ref: "dagger|tst", qty: 1},
			{id: "case", custom: {name: "Scroll case"}, bag: true, qty: 1},
			scroll("blank", 1, null, {qty: 2}),
			scroll("high", 3, "fireflies|tst", {container: "case"}),
			scroll("blur", 2, "blur test|tst"),
			scroll("holy", 1, "mend wounds|tst"),
		],
	};
}

const scrollRow = text => page.locator(".inv-table tbody tr").filter({hasText: text});

/** The x positions of the cells of all rows for each table (the loose items, and each bag), and of the names and of the lines of the scrolls below them. */
const measureScrollRows = () => page.evaluate(() => {
	const x = el => Math.round(el.getBoundingClientRect().x * 10) / 10;
	const tables = [...document.querySelectorAll(".inv-table")];
	return {
		tables: tables.map(table => [...table.tBodies[0].rows].filter(row => row.cells.length === 5).map(row => [...row.cells].map(x).join())),
		lines: [...document.querySelectorAll(".inv-scroll")].map(line => {
			const main = line.parentElement;
			return x(line) - x(main.querySelector(":scope > .rd__ref"));
		}),
	};
});

test("spell scrolls: choose the spell of a scroll, and see whether the character can read it", async () => {
	await importCharacter(scrollReader());
	await page.getByRole("tab", {name: "Inventory"}).click();
	const high = scrollRow("Fireflies");
	await expect(high.locator(".inv-scroll .pill")).toHaveText("Ability check: INT DC 30");
	await expect(high.locator(".inv-scroll")).toContainText("Save DC 16 · Attack +8");
	const holy = scrollRow("Mend Wounds");
	await expect(holy.locator(".inv-scroll .pill")).toHaveText("Unreadable");
	await expect(holy.getByRole("button", {name: /^(Use|Copy)/})).toHaveCount(0);
	await expect(scrollRow("Blur Test").locator(".inv-scroll .pill")).toHaveText("Readable");

	const blank = scrollRow("No spell chosen");
	await expect(blank).toHaveCount(1);
	await expect(blank.getByRole("button", {name: /^Use/})).toHaveCount(0);
	await blank.getByRole("button", {name: "Choose spell: Test Scroll (Level 1)"}).click();
	const picker = page.getByRole("dialog", {name: "Spell on the scroll: Test Scroll (Level 1)"});
	const listed = name => picker.locator(".flist__table tbody tr").filter({has: page.locator(".flist__name", {hasText: new RegExp(`^${name}$`)})});
	await expect(listed("Bolt")).toHaveCount(1);
	// Only spells of the level of the scroll, also those of other classes.
	await expect(listed("Mend Wounds")).toHaveCount(1);
	for (const name of ["Fireflies", "Burst", "Spark"]) await expect(listed(name)).toHaveCount(0);
	await picker.getByRole("searchbox").fill("bol");
	await expect(picker.locator(".flist__table tbody tr")).toHaveCount(1);
	await listed("Bolt").getByRole("button", {name: "Choose"}).click();
	await expect(picker).toHaveCount(0);
	const bolt = scrollRow("Bolt");
	await expect(bolt.locator(".inv-scroll .pill")).toHaveText("Readable");
	await expect(bolt.locator(".inv-scroll")).toContainText("Save DC 12 · Attack +4");
	await expect(bolt.getByRole("button", {name: "Use scroll: Bolt"})).toBeVisible();
	await expect(bolt.getByRole("button", {name: "Copy into spellbook: Bolt"})).toBeVisible();

	// The lines do not move a column, and they start below the name. On a phone nothing scrolls sideways.
	for (const width of [1280, 390]) {
		await page.setViewportSize({width, height: 844});
		const measured = await measureScrollRows();
		expect(measured.tables).toHaveLength(2);
		for (const rows of measured.tables) expect(new Set(rows).size, `columns at ${width}`).toBe(1);
		expect(measured.lines).toHaveLength(4);
		expect(measured.lines.every(d => Math.abs(d) <= 0.5), `lines at ${width}: ${measured.lines}`).toBe(true);
		await noSideScrollNow();
	}
	await page.setViewportSize({width: 1280, height: 720});
});

test("spell scrolls: a failed check loses the scroll, and a spell with concentration starts it", async () => {
	await page.getByRole("button", {name: "Use scroll: Fireflies"}).click();
	const dialog = page.getByRole("dialog", {name: "Use scroll: Fireflies"});
	await expect(dialog).toContainText("ability check with Intelligence (+3) against DC 30");
	// The buttons stay in view in a low window.
	await page.setViewportSize({width: 390, height: 420});
	for (const name of ["Cancel", "Roll and use scroll"]) await expect(dialog.getByRole("button", {name, exact: true})).toBeInViewport();
	await noSideScrollNow();
	await page.setViewportSize({width: 1280, height: 720});
	await dialog.getByRole("button", {name: "Cancel"}).click();
	await expect(scrollRow("Fireflies")).toHaveCount(1);

	await page.getByRole("button", {name: "Use scroll: Fireflies"}).click();
	await dialog.getByRole("button", {name: "Roll and use scroll"}).click();
	await expect(dialog.getByRole("status")).toContainText(/You rolled \d+ against DC 30: failure\./);
	await expect(dialog.getByRole("status")).toContainText("It disappeared from the scroll with no other effect.");
	await dialog.getByRole("button", {name: "Close", exact: true}).last().click();
	await expect(dialog).toHaveCount(0);
	await expect(scrollRow("Fireflies")).toHaveCount(0);
	await expect(page.getByText("Scroll: Fireflies (check, DC 30)").first()).toBeAttached();

	await page.getByRole("button", {name: "Use scroll: Blur Test"}).click();
	const blur = page.getByRole("dialog", {name: "Use scroll: Blur Test"});
	await expect(blur).toContainText("the sheet starts your concentration");
	await blur.getByRole("button", {name: "Use scroll", exact: true}).click();
	await expect(blur.getByRole("status")).toContainText("You now concentrate on Blur Test.");
	await blur.getByRole("button", {name: "Close", exact: true}).last().click();
	await expect(scrollRow("Blur Test")).toHaveCount(0);
	await page.getByRole("tab", {name: "Spells"}).click();
	await expect(page.getByTestId("concentration-banner")).toContainText("Blur Test");
});

test("spell scrolls: a wizard copies a scroll into the spellbook and pays for it", async () => {
	await page.getByRole("tab", {name: "Inventory"}).click();
	await page.getByRole("button", {name: "Copy into spellbook: Bolt"}).click();
	const dialog = page.getByRole("dialog", {name: "Copy into spellbook: Bolt"});
	await expect(dialog.locator(".scroll-dialog__facts dd")).toHaveText(["2 h", "50 gp (you have 60 gp)", "Intelligence (Arcana) +5 against DC 2"]);
	await expect(dialog).toContainText("The scroll is destroyed, whether the check succeeds or fails.");
	await dialog.getByRole("button", {name: "Roll and copy"}).click();
	await expect(dialog.getByRole("status")).toContainText("Bolt is in your spellbook now.");
	await expect(dialog.getByRole("status")).toContainText("You paid 50 gp. The copy takes 2 h.");
	await dialog.getByRole("button", {name: "Close", exact: true}).last().click();
	// One scroll of the two is gone. A spell in the book is not offered again.
	const bolt = scrollRow("Bolt");
	await expect(bolt.getByRole("spinbutton")).toHaveValue("1");
	await expect(bolt.getByRole("button", {name: "Use scroll: Bolt"})).toBeVisible();
	await expect(bolt.getByRole("button", {name: /^Copy into spellbook/})).toHaveCount(0);

	await saved();
	await page.reload();
	await page.getByRole("tab", {name: "Inventory"}).click();
	await expect(bolt.getByRole("spinbutton")).toHaveValue("1");
	await expect(bolt.getByRole("button", {name: /^Copy into spellbook/})).toHaveCount(0);
	await expect(page.locator("label", {hasText: "GP"}).locator("input")).toHaveValue("10");
	await page.getByRole("tab", {name: "Spells"}).click();
	await expect(page.locator(".spell-box")).toContainText("Spellbook (Wizard): 2");

	// Too few coins: the dialog says so, and nothing can happen.
	await page.getByRole("tab", {name: "Inventory"}).click();
	await bolt.getByRole("button", {name: "Change spell: Test Scroll (Level 1)"}).click();
	await page.getByRole("dialog").locator(".flist__table tbody tr").filter({has: page.locator(".flist__name", {hasText: /^Veil$/})}).getByRole("button", {name: "Choose"}).click();
	await page.getByRole("button", {name: "Copy into spellbook: Veil"}).click();
	const poor = page.getByRole("dialog", {name: "Copy into spellbook: Veil"});
	await expect(poor).toContainText("You do not have enough coins for the copy.");
	await expect(poor.getByRole("button", {name: "Roll and copy"})).toBeDisabled();
	await poor.getByRole("button", {name: "Cancel"}).click();
	await expect(scrollRow("Veil").getByRole("spinbutton")).toHaveValue("1");
});

/** Every die shows `n`, or its rest for a smaller die. The browser rolls the dice of a character without a party. */
const fixDice = n => page.evaluate(value => {
	crypto.getRandomValues = list => list.fill(value - 1);
}, n);

test("conditions: the sheet has those of the allowed homebrew, and one whose homebrew is gone can go too", async () => {
	const headers = {"X-Requested-With": "ledger"};
	const compendium = async () => (await page.request.get("/api/data/compendium")).text();
	const json = JSON.stringify({_meta: {sources: [{json: "HBSway", full: "Book of Sway", abbreviation: "SWA"}], edition: "one"}, condition: [{name: "Moss Sway", source: "HBSway", entries: ["You lean to one side."]}]});
	const {homebrew} = await (await page.request.post("/api/homebrew", {headers, data: {json, name: "Book of Sway"}})).json();
	const {party} = await (await page.request.post("/api/parties", {headers, data: {name: "Sway Walk", ruleset: "2024"}})).json();
	await expect.poll(async () => (await compendium()).includes("Moss Sway")).toBe(true);
	const line = page.getByTestId("on-you");
	const box = page.getByRole("dialog", {name: "Conditions"});
	const chips = box.locator(".chip");
	const open = () => line.getByRole("button", {name: "+ Condition"}).click();
	try {
		await page.goto("/#/");
		await page.reload(); // the data now has the homebrew
		await importCharacter({...newCharacter({ruleset: "2024", name: "Swaying Sam"}), sourcePolicy: {mode: "blacklist", list: ["HBSway"]}, state: {...newState(), conditions: ["poisoned|tst"]}});
		const id = page.url().split("/c/")[1].split("/")[0];
		await expect(line).toContainText("Poisoned disadvantage on attack rolls, ability checks");
		await open();
		await expect(chips).toHaveText(["Poisoned", "Test Wobble"]);
		// The party allows the homebrew.
		await page.request.post("/api/parties/join", {headers, data: {partyId: party.id, characterId: id}});
		await page.reload();
		await open();
		await expect(chips).toHaveText(["Moss Sway", "Poisoned", "Test Wobble"]);
		await chips.filter({hasText: "Moss Sway"}).click();
		await box.getByRole("button", {name: "Details: Moss Sway"}).click();
		await expect(page.getByRole("dialog").last()).toContainText("You lean to one side.");
		await page.keyboard.press("Escape");
		await box.getByRole("button", {name: "Done"}).click();
		await expect(line).toContainText("Moss Sway");
		await expect.poll(async () => (await (await page.request.get(`/api/parties/${party.id}`)).json()).party.members[0].state.conditions).toEqual(["poisoned|tst", "moss sway|hbsway"]);
		await page.request.delete(`/api/homebrew/${homebrew.id}`, {headers});
		await expect.poll(async () => (await compendium()).includes("Moss Sway")).toBe(false);
		await page.reload();
		await open();
		await expect(chips.filter({hasText: "Moss Sway"})).toHaveAttribute("aria-pressed", "true");
		await page.goto(`/#/party/${party.id}`);
		await expect(page.locator(".crew-row .cond-chip")).toHaveText([/poisoned/i, /moss sway/i]);
		await page.goto(`/#/c/${id}/sheet`);
		await line.getByRole("button", {name: /^End moss sway/i}).click();
		await open();
		await expect(chips).toHaveText(["Poisoned", "Test Wobble"]);
		await box.getByRole("button", {name: "Done"}).click();
	} finally {
		await page.request.delete(`/api/homebrew/${homebrew.id}`, {headers});
		await page.request.delete(`/api/parties/${party.id}`, {headers});
	}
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
	await expect(row).toContainText("Off-hand");
	await expect(row.locator(".action-cols__hit")).toHaveText("+5+1d4");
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
	await change.getByRole("button", {name: "Save"}).click();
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
		await importCharacter({...priestCharacter("Blessing Priest"), inventory: [{id: "charm", ref: "charm of test blessings|testcharm", qty: 1, equipped: true}]});
		await page.getByRole("tab", {name: "Main"}).click();
		const box = page.locator(".actions-panel");
		const line = page.getByTestId("on-you");
		const dialog = page.getByRole("dialog");
		const hit = box.locator(".action-cols__row", {hasText: "Unarmed Strike"}).locator(".action-cols__hit");
		const save = page.locator(".ability-card", {hasText: "Wisdom"}).locator(".ability-save");
		await expect(hit).toHaveText("+2");
		await box.getByRole("button", {name: "Cast Bless"}).click();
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

		// Another concentration spell ends the own Bless, and the effect of another character stays.
		await box.getByRole("button", {name: "Cast Smite Ward"}).click();
		await dialog.getByRole("button", {name: "Cast", exact: true}).click();
		await dialog.locator(".modal__foot").getByRole("button", {name: "Close"}).click();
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

test("potions, ammunition and favorites: a use changes the quantity, and the favorites box does the same as the lists", async () => {
	await importCharacter({
		...newCharacter({ruleset: "2024", name: "Thirsty Archer"}), species: {key: "testling|tst"},
		abilities: {method: "manual", base: {str: 10, dex: 16, con: 14, int: 10, wis: 10, cha: 10}},
		levels: [1, 2, 3].map(() => ({class: "fighter|tst", hp: null})),
		inventory: [
			{id: "bow", ref: "longbow|tst", qty: 1, equipped: true}, {id: "arrows", ref: "test arrow|tst", qty: 1}, {id: "potion", ref: "potion of test healing|tst", qty: 2, container: "pack"},
			{id: "pack", ref: "test backpack|tst", qty: 1}, {id: "dice", ref: "dice set|tst", qty: 1},
		],
		currency: {cp: 0, sp: 0, ep: 0, gp: 1, pp: 0},
		state: {...newState(), hp: {current: 5, temp: 0}},
	});
	await fixDice(3);
	await page.getByRole("tab", {name: "Inventory"}).click();
	// A closed bag hides the potion. The search finds it and names the bag.
	const potion = page.locator(".inv-table tr", {hasText: "Potion of Test Healing"});
	await page.getByRole("button", {name: "Close Test Backpack"}).click();
	await expect(potion).toHaveCount(0);
	const search = page.getByRole("searchbox", {name: "Search the inventory"});
	await search.fill("potion");
	await expect(page.locator(".inv-table tbody tr")).toHaveCount(1);
	await expect(potion).toContainText("Test Backpack");
	await potion.getByRole("button", {name: "Add Potion of Test Healing to the favorites"}).click();
	await potion.getByRole("button", {name: "Use Potion of Test Healing"}).click();
	const hp = page.getByLabel("Current", {exact: true});
	await expect(hp).toHaveValue("13");
	await expect(potion.getByRole("spinbutton")).toHaveValue("1");
	await search.fill("nothing like it");
	await expect(page.getByText("No item has \"nothing like it\"")).toBeVisible();
	await search.fill("");

	// Pay with change, and a sum that is too high.
	const money = page.getByTestId("money-panel");
	await money.getByLabel("Sum to pay").fill("5");
	await money.getByLabel("Coin of the sum").selectOption("sp");
	await money.getByRole("button", {name: "Pay", exact: true}).click();
	await expect(money).toContainText("Paid 5 sp");
	await expect(money.locator(".coin-field", {hasText: "SP"}).getByRole("spinbutton")).toHaveValue("5");
	await expect(money.locator(".coin-field", {hasText: "GP"}).getByRole("spinbutton")).toHaveValue("0");
	await money.getByLabel("Sum to pay").fill("9");
	await money.getByLabel("Coin of the sum").selectOption("gp");
	await money.getByRole("button", {name: "Pay", exact: true}).click();
	await expect(money.getByRole("alert")).toContainText("You have 5 sp in all");

	await page.getByRole("tab", {name: "Main"}).click();
	const box = page.getByTestId("favorites");
	const bow = page.locator(".actions-panel tr", {hasText: "Longbow"}).first();
	await bow.getByRole("button", {name: "Add Longbow to the favorites"}).click();
	await page.getByRole("button", {name: "Add Stealth to the favorites"}).click();
	await expect(box.locator("li")).toHaveCount(3);
	// One arrow is left. The favorite shoots it, and then the row warns but still rolls.
	await expect(bow.getByLabel("Ammunition for Longbow")).toHaveValue("arrows");
	await box.getByRole("button", {name: "Longbow: To hit"}).click();
	await expect(bow).toContainText("No ammunition left");
	await box.getByRole("button", {name: "Longbow: To hit"}).click();
	await expect(page.locator(".dice-panel .roll").first()).toContainText("Longbow attack");
	await bow.getByLabel("Ammunition for Longbow").selectOption("off");
	await expect(bow).not.toContainText("No ammunition left");
	await box.getByRole("button", {name: "Stealth: Roll"}).click();
	await expect(page.locator(".dice-panel .roll").first()).toContainText("Stealth");
	// The last potion goes, and so does its row in the box.
	await box.getByRole("button", {name: "Use Potion of Test Healing"}).click();
	await expect(hp).toHaveValue("21");
	await expect(box.locator("li")).toHaveCount(2);
	await saved();
	await page.reload();
	await expect(page.getByTestId("favorites").locator("li")).toHaveCount(2);
});

test("spells and features: filter chips and the feature search", async () => {
	await importCharacter(priestCharacter("Chip Chooser"));
	const chips = page.getByRole("group", {name: "Filter the spells"});
	const rows = page.locator(".spell-table__row");
	const all = await rows.count();
	await chips.getByRole("button", {name: "Bonus action"}).click();
	const bonus = await rows.count();
	expect(bonus).toBeGreaterThan(0);
	expect(bonus).toBeLessThan(all);
	await chips.getByRole("button", {name: "Reaction"}).click();
	expect(await rows.count()).toBeGreaterThan(bonus);
	await chips.getByRole("button", {name: "Ritual"}).click();
	await expect(page.getByText("No spell fits these filters.")).toBeVisible();
	await chips.getByRole("button", {name: "Clear"}).click();
	await expect(rows).toHaveCount(all);

	await page.getByRole("tab", {name: "Features"}).click();
	const features = page.locator("details.feature");
	const count = await features.count();
	const name = await features.first().locator(".name").textContent();
	await page.getByRole("searchbox", {name: "Search features by name"}).fill(name);
	await expect(features.first()).toHaveAttribute("open", "");
	expect(await features.count()).toBeLessThan(count);
	await page.getByRole("searchbox", {name: "Search features by name"}).fill("no such feature");
	await expect(features).toHaveCount(0);
	await expect(page.getByText("No feature has")).toBeVisible();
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
	const panel = page.locator(".panel", {hasText: "Custom resistances and immunities"});
	const add = async (kind, value, note) => {
		await panel.getByLabel("Resistance or immunity").selectOption(kind);
		await panel.getByLabel("Damage type or condition").selectOption(value);
		await panel.getByLabel("Reason").fill(note);
		await panel.getByRole("button", {name: "Add"}).click();
	};
	await add("Resistance", "Cold", "From the land");
	await add("Immunity to damage", "Acid", "");
	await add("Immunity to a condition", "Poisoned", "");
	await expect(panel.getByRole("listitem")).toHaveText([/^Resistance: Cold \(From the land\)/, /^Immunity to damage: Acid/, /^Immunity to a condition: Poisoned/]);
	await panel.getByLabel("Resistance or immunity").selectOption("Resistance");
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
	await expect(page.locator(".skills-panel")).toContainText("Immunities: Acid, Poisoned");
});

test("print view renders", async () => {
	await page.goto("/#/");
	await (await cardMenu(page.locator(".card", {hasText: "Ser Test"}), "Print")).click();
	await expect(page.locator(".print .stats__name").first()).toContainText("Ser Test");
});

test("print view: Download PDF gives a PDF file with the character", async () => {
	const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", {name: "Download PDF"}).click()]);
	expect(download.suggestedFilename()).toBe("Ser-Test.pdf");
	const {readFile} = await import("node:fs/promises");
	const bytes = await readFile(await download.path());
	const text = bytes.toString("latin1");
	expect(text.startsWith("%PDF-1.4")).toBe(true);
	expect(text.trimEnd().endsWith("%%EOF")).toBe(true);
	expect(text).toContain("(Ser Test)");
	expect(text).toContain("Fighter 5");
});

test("official sheet: fill the player's own copy, which stays in the browser", async () => {
	// The test template has the field names and anchor boxes of the sheet, and nothing else of it.
	const upload = (name, fields) => ({name, mimeType: "application/pdf", buffer: Buffer.from(makeFieldsPdf(fields))});
	const open = () => page.getByRole("button", {name: "Official sheet…"}).click();
	const dialog = page.locator(".modal");
	await open();
	await expect(dialog).toContainText("does not include the sheet");
	await dialog.locator("input[type=file]").setInputFiles(upload("other.pdf", templateFields().slice(5)));
	await expect(dialog.getByRole("alert")).toContainText("not the supported sheet");
	const [first] = await Promise.all([page.waitForEvent("download"), dialog.locator("input[type=file]").setInputFiles(upload("my-sheet.pdf", templateFields()))]);
	expect(first.suggestedFilename()).toBe("Ser-Test-sheet.pdf");
	const filled = await readPdfForm(new Uint8Array(await fs.readFile(await first.path())));
	expect(filled.fields.find(f => f.name === FIELDS.name).value).toBe("Ser Test");
	await expect(dialog).toContainText("my-sheet.pdf");
	// After a reload the browser still has the file.
	await page.reload();
	await open();
	await expect(dialog).toContainText("my-sheet.pdf");
	const [second] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("button", {name: "Download filled sheet"}).click()]);
	expect(second.suggestedFilename()).toBe("Ser-Test-sheet.pdf");
	await dialog.getByRole("button", {name: "Forget the file"}).click();
	await expect(dialog.getByRole("button", {name: "Download filled sheet"})).toHaveCount(0);
	await dialog.locator(".modal__close").click();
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

test("admin: all shown hits and all blocked entries are blocked or unblocked in one step", async () => {
	await page.goto("/#/admin");
	await page.reload();
	const panel = page.locator(".panel", {hasText: "Content for the whole server"});
	await panel.getByPlaceholder("Search entries").fill("Practice Spell");
	const hits = panel.locator("li", {hasText: "Practice Spell"});
	await expect(hits.first()).toBeVisible();
	const n = await hits.count();
	expect(n).toBeGreaterThan(3);
	await hits.first().getByRole("button", {name: "Block", exact: true}).click();
	await panel.getByRole("button", {name: `Block all shown (${n - 1})`}).click();
	await expect(panel.getByRole("button", {name: "Block all shown (0)"})).toBeDisabled();
	await expect(panel.getByRole("button", {name: `Unblock all ${n} entries`})).toBeVisible();
	await panel.getByRole("button", {name: `Unblock all shown (${n})`}).click();
	await expect(panel.getByText("No single entries blocked.")).toBeVisible();
	await panel.getByRole("button", {name: `Block all shown (${n})`}).click();
	await panel.getByRole("button", {name: `Unblock all ${n} entries`}).click();
	await expect(panel.getByText("No single entries blocked.")).toBeVisible();
	// A magic variant is an item there.
	await panel.getByPlaceholder("Search entries").fill("+1 Weapon");
	await panel.locator("li", {hasText: "+1 Weapon"}).getByRole("button", {name: "Block", exact: true}).click();
	await expect(panel.locator("li", {hasText: "+1 Weapon Item · TST"}).getByRole("button", {name: "Remove"})).toBeVisible();
	// Nothing is saved without "Save".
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
	await expect.poll(() => page.evaluate(async () => (await (await fetch("/api/admin/status")).json()).data.state), {timeout: 20_000}).toBe("ready");
	await page.goto("/#/");
	await page.reload();
	await page.locator(".card", {hasText: "Spellbook"}).getByRole("button", {name: "Build"}).click();
	await page.locator(".steps a", {hasText: "Spells"}).click();
	const list = page.locator(".flist").first();
	await list.getByRole("searchbox").fill("Practice Spell");
	await expect(list.locator(".flist__table tbody tr")).toHaveCount(9);
	await expect(list.locator(".flist__table tbody tr", {hasText: "Practice Spell B"})).toHaveCount(0);
});

test("links to the own 5etools website: an entry links to the same entry there", async () => {
	const builder = page.url();
	// The data of the tests comes from a folder, so there is no link until the admin enters an address.
	const list = page.locator(".flist").first();
	await list.locator(".flist__table tbody tr", {hasText: "Practice Spell A"}).first().locator("td").first().click();
	const link = page.getByRole("link", {name: "Open Practice Spell A on your 5etools website"});
	// The entry shows beside the list, or in a window where there is no room for that.
	await expect(page.locator(".stats__name:visible", {hasText: "Practice Spell A"}).first()).toBeVisible();
	await expect(link).toHaveCount(0);
	await page.keyboard.press("Escape");

	const setWebsite = async address => {
		await page.goto("/#/admin");
		const panel = page.locator(".panel", {hasText: "Links to your 5etools website"});
		await panel.getByLabel("Website address").fill(address);
		const saved = page.waitForResponse(r => r.url().endsWith("/api/admin/website") && r.ok());
		await panel.getByRole("button", {name: "Save"}).click();
		await saved;
	};
	await setWebsite("https://someone:secret@5e.example.org/tools");
	await expect(page.getByLabel("Website address")).toHaveValue("https://5e.example.org/tools");
	await page.goto(builder);
	const again = page.locator(".flist").first();
	await again.getByRole("searchbox").fill("Practice Spell A");
	await again.locator(".flist__table tbody tr", {hasText: "Practice Spell A"}).first().locator("td").first().click();
	await expect(link).toHaveAttribute("href", "https://5e.example.org/tools/spells.html#practice%20spell%20a_tst");
	await expect(link).toHaveAttribute("target", "_blank");
	await expect(link).toHaveAttribute("rel", "noopener noreferrer");
	await page.screenshot({path: "test-results/website-link.png"});
	await page.keyboard.press("Escape");
	await setWebsite("");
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

test("5etools blocklist: import into the sources of a party and into the content settings", async () => {
	const rule = (category, displayName, source, hash = "mock_hash") => ({displayName, hash, category, source, isAuto: false});
	const whole = source => rule("*", "*", source, "*");
	const jsonFile = doc => ({name: "5etools-blocklist.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(doc))});
	// "prmag" is the id of the homebrew source from above, and "PRM" is its abbreviation. Only the id counts.
	const upload = jsonFile({fileType: "content-blocklist", moduleVersion: "3.15.6-test", blocklist: [
		whole("tsw"), whole("prmag"), whole("PRM"), whole("NOSUCH"),
		rule("spell", "Practice Spell C", "tst"),
		rule("subrace", "Mock Subrace", "TST"),
		rule("spell", "*", "TST", "*"),
	]});
	const importFile = async (scope, file) => {
		const chooser = page.waitForEvent("filechooser");
		await scope.getByRole("button", {name: "Import 5etools blocklist"}).click();
		await (await chooser).setFiles(file);
		return page.getByRole("dialog", {name: "Import 5etools blocklist"});
	};
	const read = url => page.evaluate(async u => (await fetch(u, {headers: {"X-Requested-With": "ledger"}})).json(), url);

	// A party takes the sources only.
	await page.goto("/#/parties");
	await page.getByRole("link", {name: "Friday Group"}).click();
	await page.getByRole("link", {name: "Settings", exact: true}).click();
	const partyUrl = `/api/parties/${new URL(page.url()).hash.split("/")[2]}`;
	const storedParty = (await read(partyUrl)).party.sourcePolicy;
	const mode = page.getByRole("combobox", {name: "Allowed sources"});
	await mode.selectOption("all");
	let dialog = await importFile(page, upload);
	await expect(dialog).toContainText("2 sources will be blocked.");
	await expect(dialog).toContainText("Single entries do not apply to a party. This file has 1 single entry");
	await expect(dialog).toContainText("Not in your data: 2 sources (PRM, NOSUCH)");
	await expect(dialog).toContainText("Skipped entries: 2");
	await dialog.getByRole("button", {name: "Apply"}).click();
	await expect(dialog).toHaveCount(0);
	await expect(mode).toHaveValue("blacklist");
	for (const id of ["TSW", "PRMAG"]) await expect(page.locator(`.sources-list label[title="${id}"] input`)).toBeChecked();
	await expect(page.getByText("2 selected")).toBeVisible();
	// The buttons of the dialog do not send the form of the party: nothing is saved before "Save".
	expect((await read(partyUrl)).party.sourcePolicy).toEqual(storedParty);

	await page.goto("/#/admin");
	const panel = page.locator(".panel", {hasText: "Content for the whole server"});
	await expect(panel).toBeVisible();
	const content = async () => (await read("/api/admin/content")).policy;
	const before = await content();
	try {
		dialog = await importFile(panel, upload);
		await expect(dialog).toContainText("2 sources and 1 single entry will be blocked.");
		await expect(dialog).toContainText("Not in your data: 2 sources (PRM, NOSUCH)");
		await expect(dialog).toContainText("Skipped entries: 2");
		await expect(dialog.getByRole("button", {name: "Apply"})).toBeInViewport();
		await dialog.getByRole("button", {name: "Cancel"}).click();
		await expect(panel.getByText("0 sources blocked")).toBeVisible();
		// The same file works a second time.
		dialog = await importFile(panel, upload);
		await dialog.getByRole("button", {name: "Apply"}).click();
		await expect(panel.getByText("2 sources blocked")).toBeVisible();
		await expect(panel.locator("label[title=\"TSW\"] input")).toBeChecked();
		await expect(panel.locator("li", {hasText: "Practice Spell C"})).toBeVisible();
		await expect(panel.getByText("The import is not saved yet.")).toBeVisible();
		expect(await content()).toEqual(before);
		await panel.getByRole("button", {name: "Save", exact: true}).click();
		await expect(page.getByText("Saved. The data is being rebuilt.")).toBeVisible();
		await expect(panel.getByText("The import is not saved yet.")).toHaveCount(0);
		expect(await content()).toEqual({mode: "blacklist", sources: ["TSW", "PRMAG"], entities: [...before.entities, {kind: "spell", name: "Practice Spell C", source: "TST"}]});
		// Another file is refused, and the dialog says why.
		dialog = await importFile(panel, jsonFile({fileType: "homebrew"}));
		await expect(dialog.getByRole("alert")).toContainText("not a 5etools blocklist");
		await expect(dialog.getByRole("button", {name: "Apply"})).toHaveCount(0);
		await dialog.locator(".modal__foot").getByRole("button", {name: "Close"}).click();
		await expect(dialog).toHaveCount(0);
	} finally {
		// The tests after this one get the settings from before.
		await page.evaluate(async policy => {
			await fetch("/api/admin/content", {method: "PUT", headers: {"X-Requested-With": "ledger", "Content-Type": "application/json"}, body: JSON.stringify(policy)});
		}, before);
		await expect.poll(async () => (await read("/api/admin/status")).data.state, {timeout: 20_000}).toBe("ready");
		expect(await content()).toEqual(before);
		await page.reload();
	}
});

test("admin: download a backup, check it and restore it", async () => {
	await page.goto("/#/admin");
	const panel = page.locator(".panel", {has: page.getByRole("heading", {name: "Backup and restore"})});
	const [download] = await Promise.all([page.waitForEvent("download"), panel.getByRole("button", {name: "Download backup"}).click()]);
	expect(download.suggestedFilename()).toMatch(/^ledger-backup-\d{8}-\d{6}\.json\.gz$/);
	const file = await download.path();
	await panel.locator("#backup-file").setInputFiles(file);
	await expect(panel.getByRole("row", {name: /^Characters/})).toBeVisible();
	await expect(panel.getByText(/Backup from .* \(version/)).toBeVisible();
	await panel.getByRole("button", {name: "Restore now"}).click();
	await page.getByRole("dialog").getByRole("button", {name: "Restore now"}).click();
	await expect(panel.getByText(/Restore finished/)).toBeVisible();
	// A bad file shows an error and offers no restore button.
	await panel.locator("#backup-file").setInputFiles({name: "bad.gz", mimeType: "application/gzip", buffer: Buffer.from("not a backup")});
	await expect(panel.getByRole("alert")).toContainText("not a backup");
	await expect(panel.getByRole("button", {name: "Restore now"})).toHaveCount(0);
});

test("users: their own page, and a temporary password shows only in the row of the user", async () => {
	await page.goto("/#/admin");
	await expect(page.getByRole("button", {name: "Add user"})).toHaveCount(0);
	await page.locator(".page__nav").getByRole("link", {name: "Users"}).click();
	await expect(page).toHaveURL(/#\/users$/);
	await page.getByPlaceholder("Username").fill("newcomer");
	await page.getByRole("button", {name: "Add user"}).click();
	const row = page.locator("tr", {hasText: "newcomer"});
	const temp = row.getByTestId("temp-password");
	await expect(temp.locator("code")).toHaveText(/.{8,}/);
	const password = await temp.locator("code").textContent();
	// The password is nowhere else on the page.
	expect((await page.locator("body").innerText()).split(password).length - 1).toBe(1);
	await temp.getByRole("button", {name: "Hide"}).click();
	await expect(row.getByTestId("temp-password")).toHaveCount(0);
	await row.getByRole("button", {name: "Reset password"}).click();
	await expect(row.getByTestId("temp-password")).toBeVisible();
	await expect(page.locator(".alert", {hasText: "Temporary password for"})).toHaveCount(0);
});

test("monster browser: the sources of the party decide which monsters show", async () => {
	// One monster of a further source, added to the list on the way to the browser.
	await page.route("**/api/data/monsters?list=1", async route => {
		const response = await route.fetch();
		const body = await response.json();
		body.monsters.push(["Forbidden Beast", "XOTHER", "0", "T", "beast", 1, ""]);
		await route.fulfill({response, json: body});
	});
	await page.goto("/#/parties");
	await page.getByRole("link", {name: "Friday Group"}).click();
	await expect(page.locator(".party-nav")).toBeVisible();
	const partyId = new URL(page.url()).hash.split("/")[2];
	const setPolicy = policy => page.evaluate(async ({id, sourcePolicy}) => {
		const res = await fetch(`/api/parties/${id}`, {method: "PUT", headers: {"Content-Type": "application/json", "X-Requested-With": "ledger"}, body: JSON.stringify({sourcePolicy})});
		return res.status;
	}, {id: partyId, sourcePolicy: policy});
	const before = await page.evaluate(async id => (await (await fetch(`/api/parties/${id}`)).json()).party.sourcePolicy, partyId);

	const openBrowser = async () => {
		await page.goto("/#/");
		await page.locator(".card", {hasText: "Ser Test"}).getByRole("button", {name: "Sheet"}).click();
		await page.getByRole("tab", {name: "Companions"}).click();
		const add = page.getByTestId("add-companion");
		const browse = add.getByRole("button", {name: "Browse monsters"});
		await expect(add).toBeVisible();
		if (await browse.count()) await browse.click();
		await add.getByRole("searchbox").fill("Forbidden");
		return add;
	};

	expect(await setPolicy({mode: "all", list: []})).toBe(200);
	let add = await openBrowser();
	await expect(add.locator("tbody tr", {hasText: "Forbidden Beast"})).toHaveCount(1);
	await expect(add.getByTestId("monster-sources-note")).toHaveCount(0);

	expect(await setPolicy({mode: "blacklist", list: ["XOTHER"]})).toBe(200);
	await page.reload();
	add = await openBrowser();
	await expect(add.getByTestId("monster-sources-note")).toContainText("Monsters hidden by the sources of your party: 1.");
	await expect(add.locator("tbody tr", {hasText: "Forbidden Beast"})).toHaveCount(0);

	// With no allowed source at all, the browser says what to do.
	expect(await setPolicy({mode: "whitelist", list: ["NOTHING"]})).toBe(200);
	await page.reload();
	await page.goto("/#/");
	await page.locator(".card", {hasText: "Ser Test"}).getByRole("button", {name: "Sheet"}).click();
	await page.getByRole("tab", {name: "Companions"}).click();
	const empty = page.getByTestId("add-companion");
	const browse = empty.getByRole("button", {name: "Browse monsters"});
	if (await browse.count()) await browse.click();
	await expect(empty).toContainText("No monster comes from an allowed source");

	expect(await setPolicy(before)).toBe(200);

	// The Wild Shape dialog follows the sources too. This druid is in no party, so its own sources count.
	await page.goto("/#/");
	await page.locator(".card", {hasText: "Dru Test"}).getByRole("button", {name: "Sheet"}).click();
	await expect(page.locator(".sheet-name")).toHaveText("Dru Test");
	const druidId = new URL(page.url()).hash.split("/")[2];
	const setOwn = sourcePolicy => page.evaluate(async ({id, sourcePolicy}) => {
		const {character} = await (await fetch(`/api/characters/${id}`)).json();
		const res = await fetch(`/api/characters/${id}`, {method: "PUT", headers: {"Content-Type": "application/json", "X-Requested-With": "ledger"}, body: JSON.stringify({data: {...character.data, sourcePolicy}, version: character.version})});
		return {status: res.status, before: character.data.sourcePolicy};
	}, {id: druidId, sourcePolicy});
	const own = await setOwn({mode: "blacklist", list: ["XOTHER"]});
	expect(own.status).toBe(200);
	await page.reload();
	const revert = page.getByTestId("ws-revert");
	const assume = page.getByTestId("ws-assume");
	await expect(revert.or(assume)).toBeVisible();
	if (await revert.count()) await revert.click();
	await assume.click();
	const dialog = page.getByRole("dialog");
	await expect(dialog.getByTestId("monster-sources-note")).toContainText("Monsters hidden by the sources of your character: 1.");
	await dialog.getByRole("button", {name: "Show all monsters"}).click();
	await dialog.getByRole("searchbox").fill("Forbidden");
	await expect(dialog.locator("tbody tr", {hasText: "Forbidden Beast"})).toHaveCount(0);
	await dialog.getByRole("button", {name: "Close"}).click();
	expect((await setOwn(own.before)).status).toBe(200);
	await page.unroute("**/api/data/monsters?list=1");
});


test("actions: the main tab lists what the features give, and the player hides rows and adds them by hand", async () => {
	await importCharacter({
		...newCharacter({ruleset: "2024", name: "Quick Hands"}),
		abilities: {method: "manual", base: {str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10}},
		levels: [{class: "fighter|tst", hp: null}, {class: "fighter|tst", hp: null}],
	});
	await page.setViewportSize({width: 1280, height: 900});
	await page.getByRole("tab", {name: "Main"}).click();
	const box = page.locator(".actions-panel");
	const groups = box.locator(".action-cols__group .grow");
	const rows = box.locator(".action-cols__row");
	const parts = box.locator(".action-cols__part");
	// Standard actions give the groups "Action" and "Reaction", also without a row of a feature.
	await expect(groups).toHaveText(["Action", "Bonus Action", "Reaction"]);
	await expect(rows).toHaveCount(2);
	const wind = rows.filter({hasText: "Second Wind"});
	await expect(wind).toContainText("Fighter 1");

	// The weapons stand in the same box. A character without spells has no part for them, and no spell slots.
	await expect(parts).toHaveText(["Weapons", "Features"]);
	await expect(rows.first()).toContainText("Unarmed Strike");
	await expect(rows.first().locator(".action-cols__hit")).toHaveText("+5");
	await expect(rows.first().locator(".action-cols__range")).toHaveText("5 ft.");
	await expect(box.locator(".action-cols__group").first()).toContainText("Attacks per Attack action: 1");
	await expect(box.getByTestId("slot-line")).toHaveCount(0);
	await expect(page.getByRole("heading", {name: "Attacks", exact: true})).toHaveCount(0);

	// The row has the counter of its own uses.
	await expect(wind.getByRole("group", {name: "Uses of Second Wind"}).locator(".pip")).toHaveCount(2);

	await wind.locator(".attack-name").click();
	const dialog = page.getByRole("dialog");
	await expect(dialog).toContainText("As a Bonus Action, you catch your breath.");
	await dialog.locator(".modal__close").click();

	const picker = page.getByRole("dialog", {name: "Choose actions"});
	const check = name => picker.getByRole("checkbox", {name: new RegExp(`^${name}`)});
	const more = part => box.locator(`[data-more="${part}"]`);
	await expect(more("features")).toHaveCount(0);
	await box.getByRole("button", {name: "Choose actions"}).click();
	await check("Second Wind").uncheck();
	await expect(rows).toHaveCount(1);
	// A weapon can go too.
	await check("Unarmed Strike").uncheck();
	await expect(rows).toHaveCount(0);
	// Both are small buttons now, each in its group. A part without a row has its name and its buttons in one line.
	await expect(more("weapons")).toHaveText(/^\s*Weapons:\s*Unarmed Strike$/);
	await expect(more("features")).toHaveText(/^\s*Features:\s*Second Wind 2\/2$/);
	await expect(box.locator(".action-cols__type--bonus")).toContainText("Second Wind");
	// A feature whose text names no action, found with the search.
	await picker.getByRole("searchbox").fill("surge");
	await expect(picker.getByRole("checkbox")).toHaveCount(1);
	await picker.getByLabel("Group for Action Surge").selectOption({label: "Other"});
	await check("Action Surge").check();
	await picker.getByRole("button", {name: "Done"}).click();
	await expect(groups).toHaveText(["Action", "Bonus Action", "Reaction", "Other"]);

	// The server keeps both changes.
	await saved();
	await page.reload();
	await expect(groups).toHaveText(["Action", "Bonus Action", "Reaction", "Other"]);
	await expect(rows.first()).toContainText("Action Surge");
	await expect(more("features")).toHaveText(/Second Wind/);
	await box.getByRole("button", {name: "Choose actions"}).click();
	await picker.getByRole("button", {name: "Under \"More\" (2)"}).click();
	await expect(picker.getByRole("checkbox")).toHaveCount(2);
	await check("Second Wind").check();
	await expect(more("features")).toHaveCount(0);
	// The line stays in view, so a wrong click can go back.
	await expect(check("Second Wind")).toBeChecked();
	await check("Unarmed Strike").check();
	await expect(more("weapons")).toHaveCount(0);
	await picker.getByRole("button", {name: "All", exact: true}).click();
	await check("Action Surge").uncheck();
	await picker.getByRole("button", {name: "Done"}).click();
	await expect(groups).toHaveText(["Action", "Bonus Action", "Reaction"]);

	// On a phone, the values stand below the name, and nothing scrolls sideways.
	for (const width of [390, 320]) {
		await page.setViewportSize({width, height: 844});
		await noSideScrollNow();
	}
	const top = locator => locator.evaluate(el => el.getBoundingClientRect().top);
	expect(await top(rows.first().locator("td").nth(1))).toBeGreaterThan(await top(rows.first().locator("td").nth(0)) + 5);
	await page.setViewportSize({width: 1280, height: 720});
});

test("actions: the switches for this turn clear with the button and with the own turn of a fight", async ({browser}) => {
	const call = (p, url, body, method = "POST") => p.evaluate(async ([u, b, m]) => (await fetch(u, {method: m, headers: {"Content-Type": "application/json", "X-Requested-With": "ledger"}, body: b && JSON.stringify(b)})).json(), [url, body, method]);
	const {party} = await call(page, "/api/parties", {name: "Turn takers", ruleset: "2024"});
	const {tempPassword} = await call(page, "/api/admin/users", {username: "turntaker"});
	const context = await browser.newContext();
	const p = await context.newPage();
	await p.goto("/#/");
	await call(p, "/api/login", {username: "turntaker", password: tempPassword});
	await call(p, "/api/account/password", {current: tempPassword, next: "turntaker has a long passphrase"});
	const {character} = await call(p, "/api/characters", {data: {...newCharacter({ruleset: "2024", name: "Tess Turn"}), species: {key: "forkling; ember legacy|tst"}, levels: [1, 2].map(() => ({class: "fighter|tst", hp: null}))}});
	await p.goto(`/#/c/${character.id}/sheet`);
	await p.reload();

	// Without a party: the mouse and the keyboard set them, they stay after a reload, and only the button clears them.
	const box = p.locator(".actions-panel");
	const set = box.getByRole("group", {name: "Used this turn"});
	const used = async () => (await set.getByRole("button", {pressed: true}).allTextContents()).map(text => text.trim());
	await expect(set.getByRole("button")).toHaveText(["Action", "Bonus Action", "Reaction"]);
	await set.getByRole("button", {name: "Action", exact: true}).click();
	await set.getByRole("button", {name: "Reaction"}).focus();
	await p.keyboard.press("Space");
	await expect.poll(used).toEqual(["Action", "Reaction"]);
	await p.reload();
	await expect.poll(used).toEqual(["Action", "Reaction"]);
	// A used action does not lock its rows, and the character itself does not change.
	await expect(box.locator(".action-cols button:disabled")).toHaveCount(0);
	expect((await call(p, `/api/characters/${character.id}`, undefined, "GET")).character.version).toBe(character.version);
	await box.getByRole("button", {name: "New turn"}).click();
	await expect.poll(used).toEqual([]);

	// With a fight: the turn of somebody else changes nothing, the own turn clears them at once.
	await call(p, "/api/parties/join", {code: party.inviteCode, characterId: character.id});
	const hero = {id: "aaaaaaaaaaaaaaaa", kind: "pc", name: "Tess Turn", characterId: character.id, init: 10};
	const wolf = {id: "bbbbbbbbbbbbbbbb", kind: "npc", name: "Grey", init: 20};
	const fight = (round, turn, ...combatants) => call(page, `/api/parties/${party.id}/initiative`, {initiative: {started: true, round, turn, combatants}}, "PUT");
	await p.reload();
	await expect(p.getByRole("link", {name: "Party: Turn takers"})).toBeVisible();
	await set.getByRole("button", {name: "Reaction"}).click();
	await fight(1, 0, wolf, hero);
	await p.waitForTimeout(500);
	expect(await used()).toEqual(["Reaction"]);
	await fight(1, 1, wolf, hero);
	await expect.poll(used).toEqual([]);
	await set.getByRole("button", {name: "Bonus Action"}).click();
	await fight(2, 0, wolf, hero);
	await p.waitForTimeout(500);
	expect(await used()).toEqual(["Bonus Action"]);
	// The own turn begins while the sheet is closed.
	await p.goto("/#/");
	await expect(p.locator(".card", {hasText: "Tess Turn"})).toBeVisible();
	await fight(2, 1, wolf, hero);
	await p.goto(`/#/c/${character.id}/sheet`);
	await expect(set).toBeVisible();
	await expect.poll(used).toEqual([]);
	// The last one in the fight: each round is a new turn.
	await fight(2, 0, hero);
	await p.waitForTimeout(500);
	await set.getByRole("button", {name: "Action", exact: true}).click();
	await expect.poll(used).toEqual(["Action"]);
	await fight(3, 0, hero);
	await expect.poll(used).toEqual([]);

	// On a phone, the switches are large enough and nothing scrolls sideways.
	await p.setViewportSize({width: 390, height: 844});
	for (const button of await box.locator(".actions-used button").all()) expect((await button.boundingBox()).height).toBeGreaterThanOrEqual(24);
	expect(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

	// The DM only reads this sheet.
	await page.goto(`/#/c/${character.id}/sheet`);
	await expect(page.locator(".sheet-name")).toHaveText("Tess Turn");
	await expect(page.locator(".actions-panel")).toBeVisible();
	await expect(page.locator(".actions-used")).toHaveCount(0);
	await context.close();
});

test("actions: standard actions, quick spells with their cast button, spells of items and shared counters", async () => {
	await importCharacter(priestCharacter("Action Priest"));
	await page.getByRole("tab", {name: "Main"}).click();
	const box = page.locator(".actions-panel");
	const row = name => box.locator(".action-cols__row").filter({has: page.locator(".attack-name b", {hasText: new RegExp(`^${name}$`)})});
	// These spells have no to-hit value, save or dice, so they are buttons in the line of their group.
	const chip = name => box.getByRole("button", {name: `Cast ${name}`, exact: true});
	await expect(chip("Quick Word")).toHaveAttribute("title", "Cast Quick Word · 1st level");
	await expect(chip("Parry Ward")).toHaveAttribute("title", "Cast Parry Ward · 1st level · Dawn · when a test fails");
	await expect(chip("Grow Test")).toBeVisible();
	await expect(row("Spark")).toContainText("Wand of Test Sparks");

	// The standard actions of the core book of this ruleset, and only those.
	const standard = box.locator(".action-cols__line", {hasText: "Standard:"});
	await expect(standard.getByRole("button")).toHaveText(["Test Sprint", "Test Swat"]);
	await standard.getByRole("button", {name: "Test Sprint"}).click();
	const dialog = page.getByRole("dialog");
	await expect(dialog).toContainText("A test action that everybody has.");
	await dialog.locator(".modal__close").click();

	// "Cast" in the box is the "Cast" of the Spells tab.
	await chip("Quick Word").click();
	await dialog.getByRole("button", {name: "Cast", exact: true}).click();
	await expect(dialog).toContainText("Cast with a 1st-level spell slot.");
	await dialog.locator(".modal__close").click();

	// The charges of the wand are one counter: in each row of its spells and in the resources.
	const pressed = locator => locator.locator('.pip[aria-pressed="true"]');
	await expect(pressed(row("Spark"))).toHaveCount(0);
	await row("Spark").getByRole("button", {name: "Wand of Test Sparks for Spark 1", exact: true}).click();
	await expect(pressed(row("Spark"))).toHaveCount(1);
	await expect(box.getByRole("button", {name: "Cast Fireflies"})).toHaveText("Fireflies 6/7");
	await expect(pressed(page.locator(".panel", {has: page.getByRole("heading", {name: "Resources"})}).locator("li", {hasText: "Wand of Test Sparks"}))).toHaveCount(1);

	await page.setViewportSize({width: 390, height: 844});
	await noSideScrollNow();
	await page.setViewportSize({width: 1280, height: 720});
});

test("actions: a cantrip rolls at once, a spell with a level asks for its slot, and the slots are those of the tab Spells", async () => {
	const wizard = "wizard|tst";
	await importCharacter({
		...newCharacter({ruleset: "2024", name: "One List"}),
		abilities: {method: "manual", base: {str: 10, dex: 14, con: 14, int: 16, wis: 10, cha: 10}},
		levels: [1, 2, 3].map(() => ({class: wizard, hp: null})),
		pools: {[`spells:${wizard}:cantrips`]: ["spark|tst", "glimmer|tst"], [`spells:${wizard}:book`]: ["burst|tst", "bolt|tst", "veil|tst"], [`spells:${wizard}:prepared`]: ["burst|tst", "bolt|tst"]},
	});
	await page.getByRole("tab", {name: "Main"}).click();
	const box = page.locator(".actions-panel");
	const row = name => box.locator(".action-cols__row", {has: page.getByText(name, {exact: true})});
	const slots = box.getByTestId("slot-line");
	const used = scope => scope.locator('.pip[aria-pressed="true"]');
	const lastRoll = page.locator(".dice-panel .roll").first();
	const dialog = page.getByRole("dialog");
	await expect(box.locator(".action-cols__part")).toHaveText(["Weapons", "Spells"]);
	await expect(row("Spark")).toContainText("Cantrip");
	await expect(row("Burst").locator(".action-cols__hit")).toHaveText("DEX 13");
	await expect(row("Burst").locator(".action-cols__range")).toHaveText("60 ft.");
	// A spell without a value is a button, and an unprepared spell of the book is not here.
	await expect(box.getByRole("button", {name: "Cast Bolt"})).toHaveClass(/chip/);
	await expect(box).not.toContainText("Veil");

	await row("Spark").locator(".action-cols__hit .rollable").click();
	await expect(lastRoll).toContainText("Spark (spell attack)");
	await row("Spark").locator(".action-cols__damage .rollable").click();
	await expect(lastRoll).toContainText("2d10");
	await row("Burst").locator(".action-cols__damage .rollable").click();
	await expect(dialog).toContainText("What the cast spends");
	await expect(used(slots)).toHaveCount(0);
	await dialog.getByRole("button", {name: "Cancel"}).click();
	await expect(used(slots)).toHaveCount(0);
	await box.getByRole("button", {name: "Cast Bolt"}).click();
	await dialog.getByRole("button", {name: "Cast", exact: true}).click();
	await dialog.locator(".modal__foot").getByRole("button", {name: "Close"}).click();
	await expect(used(slots)).toHaveCount(1);
	await page.getByRole("tab", {name: "Spells"}).click();
	const tab = page.locator(".spells-tab");
	await expect(used(tab)).toHaveCount(1);
	await tab.locator('.pip[aria-pressed="false"]').last().click();
	await page.getByRole("tab", {name: "Main"}).click();
	const both = await used(slots).count();
	expect(both).toBeGreaterThan(1);
	await page.getByRole("tab", {name: "Spells"}).click();
	await expect(used(tab)).toHaveCount(both);
	await page.getByRole("tab", {name: "Main"}).click();

	// The player chooses which spells have a row. The others are buttons in the same group. All stay on the tab "Spells".
	await box.getByRole("button", {name: "Choose actions"}).click();
	const picker = page.getByRole("dialog", {name: "Choose actions"});
	await picker.getByRole("checkbox", {name: /^Spark/}).uncheck();
	await picker.getByRole("checkbox", {name: /^Bolt/}).check();
	await picker.getByRole("button", {name: "Done"}).click();
	await expect(row("Spark")).toHaveCount(0);
	await expect(box.locator("[data-more=spells]").getByRole("button", {name: "Cast Spark"})).toHaveClass(/chip/);
	await expect(row("Bolt").getByRole("button", {name: "Cast Bolt"})).toHaveText("Cast");
	await page.getByRole("tab", {name: "Spells"}).click();
	await expect(spellRows(tab, "Spark")).toHaveCount(1);
	await page.getByRole("tab", {name: "Main"}).click();
	for (const width of [390, 320]) {
		await page.setViewportSize({width, height: 844});
		await noSideScrollNow();
	}
	await page.setViewportSize({width: 1280, height: 720});
});

test("actions: the own uses of a row have their name beside a shared pool", async () => {
	const headers = {"X-Requested-With": "ledger"};
	const option = {name: "Mind Shove", source: "TwoUse", featureType: ["OTH"], entries: ["As an action, you shove with your mind. Without a use, you can expend a Psionic Energy Die."]};
	const json = JSON.stringify({_meta: {sources: [{json: "TwoUse", abbreviation: "TWU", full: "Two Uses"}], edition: "one"}, optionalfeature: [option]});
	const res = await page.request.post("/api/homebrew", {headers, data: {json, name: "Two Uses"}});
	expect(res.status()).toBe(201);
	const {id} = (await res.json()).homebrew;
	try {
		await page.goto("/#/");
		await page.reload();
		const own = (id, name, max) => ({id, name, max, recharge: "long"});
		await importCharacter({...newCharacter({ruleset: "2024", name: "Mind Shover"}), levels: [{class: "fighter|tst", hp: 10}], pools: {"extra:options": ["mind shove|twouse"]}, customResources: [own("psi", "Psionic Energy Dice", 4), own("own", "Mind Shove", 1)]});
		await page.getByRole("tab", {name: "Main"}).click();
		const names = name => page.locator(".actions-panel .action-cols__row", {hasText: name}).locator(".action-use > .muted");
		await expect(names("Mind Shove")).toHaveText(["Psionic Energy Dice", "Mind Shove"]);
		// The only counter of a row needs no name.
		await expect(page.locator(".actions-panel .action-cols__row", {hasText: "Second Wind"}).locator(".action-use")).toHaveCount(1);
		await expect(names("Second Wind")).toHaveCount(0);
	} finally {
		await page.request.delete(`/api/homebrew/${id}`, {headers});
	}
});

test("two windows: each field keeps its newest value, and the player reads which value got lost", async ({browser}) => {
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
