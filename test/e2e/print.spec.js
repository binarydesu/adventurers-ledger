// The print view, the PDF file and the official sheet.
import {readPdfForm} from "../../shared/pdf/pdf-form.js";
import {FIELDS, templateFields} from "../../shared/pdf/sheet-fields.js";
import {makeFieldsPdf} from "../fixtures/make-form-pdf.mjs";
import {longSpell} from "../fixtures/spell-fixtures.mjs";
import {wordsOfEntries, wordsOfText} from "../helpers/spell-words.mjs";
import {expect, test} from "@playwright/test";
import fs from "node:fs/promises";
import {addHomebrew, cardMenu, flow, importCharacter, noSideScrollNow, page, priestCharacter} from "../helpers/flows.mjs";

flow({hero: true});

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

// test/monkey found this: the table made the page wider than the phone, and the button that closes a dialog was off the screen.
test("print view on a phone: a wide table of a feature scrolls in its own box, and paper shows all of it", async () => {
	const labels = ["Emberdraconic", "Bronzewingspan", "Obsidianscales", "Verdantblossom", "Chronowarden"];
	await addHomebrew("wide-table.json", {
		_meta: {sources: [{json: "HBWIDE", full: "Wide Table", abbreviation: "HBWIDE"}]},
		race: [{name: "Widefolk", source: "HBWIDE", size: ["M"], speed: 30, entries: [
			{type: "entries", name: "Wide Lore", entries: [{type: "table", caption: "Lore", colLabels: labels, rows: [labels]}]},
		]}],
	});
	await importCharacter({...priestCharacter("Paper Phone"), species: {key: "widefolk|hbwide"}});
	const size = page.viewportSize();
	await page.setViewportSize({width: 390, height: 844});
	try {
		await page.goto(page.url().replace(/\/sheet.*$/, "/print"));
		const table = page.locator(".rd__table", {hasText: "Chronowarden"});
		await expect(table).toBeVisible();
		await noSideScrollNow();
		await table.getByText("Chronowarden").last().scrollIntoViewIfNeeded();
		await expect(table.getByText("Chronowarden").last()).toBeInViewport({ratio: 0.9});
		await page.emulateMedia({media: "print"});
		expect(await table.evaluate(el => getComputedStyle(el.parentElement).overflowX)).toBe("visible");
	} finally {
		await page.emulateMedia({media: null});
		await page.setViewportSize(size);
	}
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

test.describe("the PDF files of one character", () => {
	test.describe.configure({mode: "serial"});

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
});
