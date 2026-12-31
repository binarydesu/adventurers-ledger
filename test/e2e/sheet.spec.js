// The top of the sheet, the dice and the journal.
import {expect, test} from "@playwright/test";
import {addCharacter, flow, noSideScrollNow, page, saved} from "../helpers/flows.mjs";
import {layoutProblems} from "../helpers/layout.mjs";
import {shoot} from "../helpers/shots.mjs";

flow({hero: true});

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

test.describe("the dice panel", () => {
	test.describe.configure({mode: "serial"});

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
	// The short values are always there, so that the tabs do not move when the page scrolls.
	await expect(mini).toBeVisible();
	await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
	// Chrome 161 puts a sticky bar on whole pixels of its parent, so up to half a pixel of the 44 can be outside.
	await expect(tabs).toBeInViewport({ratio: 43.5 / 44});
	await expect(mini).toBeVisible();
	// The skills have their own tab. It starts at its top.
	await page.getByRole("tab", {name: "Skills"}).click();
	await expect(page.locator(".skills-panel").getByRole("heading", {name: "Skills"})).toBeInViewport();
	await noSideScrollNow();
	await mini.click();
	await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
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

test("sheet on a phone: a save moves nothing, so no tap gets lost", async () => {
	await page.setViewportSize({width: 320, height: 800});
	const hero = page.url();
	const {character} = await addCharacter({name: "Maximiliana of the Extraordinarily Long Names", levels: [{class: "fighter|tst", hp: null}]});
	await page.goto(`/#/c/${character.id}/sheet`);
	await expect(page.locator(".sheet-name")).toHaveText("Maximiliana of the Extraordinarily Long Names");
	const isSave = url => url.pathname.startsWith("/api/characters/");
	let release;
	const held = new Promise(resolve => (release = resolve));
	await page.route(isSave, async route => {
		if (route.request().method() === "PATCH") await held;
		await route.continue();
	});
	const topOf = () => page.locator(".roll-mode").evaluate(el => el.getBoundingClientRect().top + window.scrollY);
	const before = await topOf();
	await page.getByRole("button", {name: "Take damage", exact: true}).click();
	await expect(page.getByText("Saving...")).toBeVisible();
	expect(await topOf()).toBe(before);
	expect(await layoutProblems(page)).toEqual([]);
	await shoot(page, "saving-phone");
	release();
	await expect(page.getByText("Saving...")).toHaveCount(0);
	expect(await topOf()).toBe(before);
	await page.unroute(isSave);
	await page.goto(hero);
	await page.setViewportSize({width: 1280, height: 720});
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

test("mobile: pages fit a phone screen", async () => {
	await addCharacter({name: "Spellbook", levels: [{class: "wizard|tst", hp: null}]});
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
	await page.getByRole("button", {name: "Show list: Spellbook"}).click();
	await expect(page.locator(".flist").first()).toBeVisible();
	await noSideScroll();
	await expect(page.locator(".action-bar")).toBeInViewport();
	await expect(page.locator(".preview-fold")).toBeVisible();
	await page.screenshot({path: "test-results/mobile-spells.png", fullPage: false});
	await page.setViewportSize({width: 1280, height: 720});
});

test("keyboard: the arrow keys change the tab of the sheet, and the first stop of the page leads past the menu", async () => {
	await page.goto("/#/");
	await page.locator(".card", {hasText: "Ser Test"}).getByRole("button", {name: "Sheet"}).click();
	await page.reload(); // so the Tab key starts at the top of the page
	const tab = name => page.getByRole("tab", {name, exact: true});
	await expect(tab("Main")).toHaveAttribute("aria-selected", "true");
	await page.evaluate(() => document.activeElement?.blur());
	await page.locator("body").press("Tab");
	const skip = page.getByRole("button", {name: "Skip to the content"});
	await expect(skip).toBeFocused();
	await expect(skip).toBeInViewport();
	await skip.press("Enter");
	await expect(tab("Main")).toBeFocused();
	await page.keyboard.press("ArrowRight");
	await expect(tab("Spells")).toBeFocused();
	await expect(tab("Spells")).toHaveAttribute("aria-selected", "true");
	await expect(page.getByRole("tabpanel", {name: "Spells"})).toBeVisible();
	await page.keyboard.press("End");
	await expect(page.getByRole("tab").last()).toBeFocused();
	await page.keyboard.press("ArrowRight");
	await expect(tab("Main")).toBeFocused();
	// The name of the app is a link, so the keyboard reaches it too.
	await page.getByRole("link", {name: "Adventurer's Ledger", exact: true}).press("Enter");
	await expect(page).toHaveURL(/#\/$/);
});

// test/monkey found this: on a phone, a message covers the button that closes a dialog.
test("a click goes through a message to what lies below it", async () => {
	const size = page.viewportSize();
	await page.setViewportSize({width: 390, height: 844});
	try {
		await page.goto("/#/");
		await page.locator(".card", {hasText: "Ser Test"}).getByRole("button", {name: "Sheet"}).click();
		await page.getByRole("button", {name: /^Strength saving throw/}).click();
		const toast = page.locator(".toast").last();
		await expect(toast).toBeVisible();
		const hits = await toast.evaluate(el => {
			const {left, top, width, height} = el.getBoundingClientRect();
			return el.contains(document.elementFromPoint(left + width / 2, top + height / 2));
		});
		expect(hits).toBe(false);
	} finally {
		await page.setViewportSize(size);
	}
});
