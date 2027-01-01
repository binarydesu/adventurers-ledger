// The tab with the spells.
import {newCharacter} from "../../shared/character.js";
import {expect, test} from "@playwright/test";
import {chooseCharacterFile} from "../helpers/character-file.mjs";
import {addHomebrew, doneButton, filterButton, flow, groupChip, importCharacter, noSideScrollNow, page, priestCharacter, saved, spellRows} from "../helpers/flows.mjs";

flow({hero: true});

test("a spell that the data does not have stands on the Spells tab with its reason", async ({browser}) => {
	const context = await browser.newContext({storageState: await page.context().storageState()});
	const p = await context.newPage();
	await p.goto("/#/new");
	const char = {...newCharacter({ruleset: "2014", name: "Moss Test"}), species: {key: "forkling|ts1"}, levels: [{class: "fighter|tst", hp: null}]};
	await chooseCharacterFile(p, {name: "c.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(char))});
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
	await chooseCharacterFile(page, {name: "wizard.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(wizard))});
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
	// M names the material. A click opens the spell, because a touch screen shows no hint.
	const material = spellRows(box, "Mend Wounds").getByRole("button", {name: "Mend Wounds: Material: a test token"});
	await material.click();
	await expect(page.getByRole("dialog")).toContainText("M (a test token)");
	await page.getByRole("dialog").locator(".modal__close").click();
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

/** The hint is on the page, the mouse or the keyboard shows it at once, and no title repeats it after a delay. */
test("spells: C, R and M show their hint at once, inside the window", async () => {
	await importCharacter(priestCharacter("Hint Caster"));
	const row = spellRows(page.locator(".spell-box"), "Mend Wounds");
	const material = row.getByRole("button", {name: "Mend Wounds: Material: a test token"});
	const hint = page.getByRole("tooltip");
	await expect(page.locator(".spell-props [title]")).toHaveCount(0);
	await expect(hint).toHaveCount(0);
	await material.hover();
	await expect(hint).toHaveText("Material: a test token");
	await page.mouse.move(0, 0);
	await expect(hint).toHaveCount(0);
	// The keyboard shows the hint too, and Escape takes it away.
	await material.focus();
	await page.keyboard.press("Shift+Tab");
	await page.keyboard.press("Tab");
	await expect(material).toBeFocused();
	await expect(hint).toHaveText("Material: a test token");
	await page.keyboard.press("Escape");
	await expect(hint).toHaveCount(0);
	// At the right edge of a narrow window, the hint stays inside.
	const viewport = page.viewportSize();
	await page.setViewportSize({width: 320, height: 640});
	await material.hover();
	const box = await hint.boundingBox();
	expect(box.x).toBeGreaterThanOrEqual(0);
	expect(box.x + box.width).toBeLessThanOrEqual(320);
	await page.mouse.move(0, 0);
	await page.setViewportSize(viewport);
});

test.describe("the spellbook", () => {
	test.describe.configure({mode: "serial"});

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
		const open = page.getByRole("button", {name: "Spell list: Priest"});
		// The button is at the top of the tab, right below the tab bar and above every box.
		const top = async locator => (await locator.boundingBox()).y;
		const tabs = page.locator(".tabs").first();
		expect(await top(open) - await top(tabs)).toBeLessThan(160);
		expect(await top(open)).toBeLessThan(await top(page.locator(".spells-tab .panel").first()));
		await open.click();
		const dialog = page.getByRole("dialog", {name: "Spell list: Priest"});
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
		await expect(page.getByRole("button", {name: /^(Spellbook|Spell list):/})).toHaveCount(0);
	});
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
	await expect(page.locator(".toast", {hasText: "Mend Wounds"})).toHaveText("Mend Wounds: Cast with a 2nd-level spell slot.");
	await expect(dialog).toHaveCount(0);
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
	// There is nothing to roll, so the result is a message at the top, and no dialog stays open.
	await expect(dialog).toHaveCount(0);
	await expect(page.locator(".toast", {hasText: "Smite Ward"})).toHaveText("Smite Ward: Cast with a 2nd-level spell slot. You now concentrate on Smite Ward.");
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
	await expect(dialog).toHaveCount(0);
	await expect(banner).toContainText("Blur Test");

	// On a phone the Cast buttons stay inside the tables.
	await page.setViewportSize({width: 390, height: 844});
	await noSideScrollNow();
	await expectAligned(3, {phone: true});
	await page.setViewportSize({width: 1280, height: 720});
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

test("a class of homebrew without spell slots has its spells, and the dialog says that the player marks the cost", async () => {
	const source = "MND";
	await addHomebrew("Mindling", {
		_meta: {sources: [{json: source, abbreviation: source, full: "Mind Test"}]},
		class: [{
			name: "Mindling", source, edition: "one", hd: {number: 1, faces: 6}, proficiency: ["int"], startingProficiencies: {}, classFeatures: [],
			spellcastingAbility: "int", casterProgression: "full", spellsKnownProgression: Array(20).fill(2), classSpells: ["burst|tst"],
			classTableGroups: [{colLabels: ["Points", "Maximum Spell Level"], rows: Array.from({length: 20}, (_, i) => [i + 1, "2nd"])}],
		}],
	});
	await importCharacter({
		...newCharacter({ruleset: "2024", name: "Mind Hero"}), species: {key: "testling|tst"}, levels: Array(3).fill({class: "mindling|mnd", hp: null}),
		pools: {"spells:mindling|mnd:known": ["burst|tst"]},
	});
	await spellRows(page, "Burst").getByRole("button", {name: /^Cast/}).click();
	const dialog = page.getByRole("dialog");
	await expect(dialog.getByTestId("cast-no-slot")).toContainText("You have no spell slots");
	await noSideScrollNow();
	await dialog.getByRole("button", {name: "Cancel"}).click();
});
