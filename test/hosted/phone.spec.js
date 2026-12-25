// The pages of the app on a phone: a touch screen, a narrow window and long names. No text may lie on top of other text,
// and nothing may be cut off. All editions have these pages, except the page "Game data".
import {test, expect} from "@playwright/test";
import {newCharacter} from "../../shared/character.js";
import {layoutProblems} from "../layout.mjs";

const PAGE = "./";
const DATA = `http://127.0.0.1:${Number(process.env.E2E_PORT || 8096) + 1}/5etools/`;

const LONG = "of the Extraordinarily Long Names";
const src = {source: "HBLong"};
const entries = ["A test."];
const spell = (name, extra = {}) => ({name, ...src, level: 1, school: "A", time: [{number: 1, unit: "action"}], range: {type: "point", distance: {type: "self"}}, components: {v: true, m: "a bit of dust"}, duration: [{type: "instant"}], entries, classes: {fromClassList: [{name: "Priest", source: "TST"}]}, ...extra});
const held = {duration: [{type: "timed", duration: {type: "minute", amount: 10}, concentration: true}], meta: {ritual: true}};
const BREW = {
	_meta: {sources: [{json: "HBLong", full: `The Handbook ${LONG}`, abbreviation: "HBLong'24"}], edition: "one"},
	spell: [
		spell("Comprehendingly Languages", held),
		spell("Protection from Testing and Long Names", {...held, spellAttack: ["R"]}),
		spell("Quick Misunderstanding of Everything", {time: [{number: 1, unit: "bonus"}], savingThrow: ["wisdom"]}),
		spell("Word of Radiance and Radishes", {level: 0}),
	],
	race: [{name: `Halfling ${LONG}`, ...src, size: ["M"], speed: 30, entries: [{type: "entries", name: `Resourcefulness ${LONG}`, entries}]}],
	feat: [{name: `Alertness ${LONG}`, ...src, category: "G", entries}],
	item: [{name: `Staff ${LONG}`, ...src, rarity: "very rare", reqAttune: true, wondrous: true, weight: 4, entries}, {name: `Rope ${LONG}`, ...src, type: "G", rarity: "none", weight: 10, value: 100, entries}],
};
const character = {
	...newCharacter({ruleset: "2024", name: `Maximiliana ${LONG}`}),
	species: {key: `halfling ${LONG.toLowerCase()}|hblong`},
	abilities: {method: "manual", base: {str: 10, dex: 10, con: 14, int: 14, wis: 16, cha: 12}},
	levels: ["priest|tst", "priest|tst", "priest|tst", "wizard|tst"].map(cls => ({class: cls, hp: null})),
	subclasses: {"priest|tst": "priest|tst|dawn|tst"},
	pools: {
		"spells:priest|tst:cantrips": ["kind word|tst", "word of radiance and radishes|hblong"],
		"spells:priest|tst:prepared": ["mend wounds|tst", "quick word|tst", "grow test|tst", "comprehendingly languages|hblong", "protection from testing and long names|hblong", "quick misunderstanding of everything|hblong"],
		"spells:wizard|tst:cantrips": ["spark|tst"],
	},
	inventory: [
		{id: "wand", ref: "wand of test sparks|tst", qty: 1, equipped: true, attuned: true},
		{id: "ring", ref: "ring of test veils|tst", qty: 1, equipped: true},
		{id: "staff", ref: `staff ${LONG.toLowerCase()}|hblong`, qty: 1, equipped: true, attuned: true},
		{id: "rope", ref: `rope ${LONG.toLowerCase()}|hblong`, qty: 12},
		{id: "sword", ref: "longsword|tst", qty: 1, equipped: true},
	],
};
const json = (name, data) => ({name: `${name}.json`, mimeType: "application/json", buffer: Buffer.from(JSON.stringify(data))});
/** A name that stands in a list is as long as the one of a real homebrew book. */
const small = i => ({_meta: {sources: [{json: `HBS${i}`, full: `Small ${i}`, abbreviation: `HBS${i}`}]}, feat: [{name: `Small ${i}`, source: `HBS${i}`, entries}]});

for (const width of [360, 412]) {
	test(`every page on a phone of ${width} px: no text is cut off or on top of other text`, async ({browser}) => {
		test.setTimeout(60_000);
		const page = await (await browser.newContext({viewport: {width, height: 800}, hasTouch: true, isMobile: true})).newPage();
		const found = [];
		const check = async where => {
			for (const p of await layoutProblems(page)) found.push(`${where}: ${p}`);
		};
		await page.goto(PAGE);
		await expect(page.getByLabel("Address of the 5etools copy")).toBeVisible();
		await check("first page");
		await page.getByLabel("Address of the 5etools copy").fill(DATA);
		await page.getByRole("button", {name: "Use this data"}).click();
		await expect(page.getByText("No characters yet.")).toBeVisible();
		await check("empty roster");

		await page.goto(`${PAGE}#/data`);
		const brews = page.getByTestId("homebrew");
		await brews.locator("input[type=file]").setInputFiles([json(`The Handbook ${LONG}`, BREW), json("Dungeons of Testheim In Search of the Smuggler's Secrets", small(1)), json("Testlands Sagas", small(2))]);
		await expect(brews.getByRole("button", {name: /^Delete/})).toHaveCount(3);
		await expect(brews.getByRole("button", {name: "Add homebrew files"})).toBeEnabled();
		await check("game data");

		await page.goto(`${PAGE}#/new`);
		await expect(page.locator("button.method").first()).toBeVisible();
		await check("new character");
		await page.getByTestId("own-sources").locator("summary").click();
		await page.getByRole("combobox", {name: "Allowed sources"}).selectOption("blacklist");
		await check("new character, sources");
		await page.locator("input[type=file]").setInputFiles(json("character", character));
		await expect(page.locator(".sheet-name")).toHaveText(character.name);
		const home = page.url().replace(/\/sheet.*$/, "");
		for (const tab of await page.getByRole("tab").allTextContents()) {
			await page.getByRole("tab", {name: tab, exact: true}).click();
			await expect(page.getByRole("tab", {name: tab, exact: true})).toHaveAttribute("aria-selected", "true");
			await check(`sheet, ${tab}`);
		}
		await page.getByRole("tab", {name: "Spells"}).click();
		await expect(page.locator(".spell-table__row", {hasText: "Protection from Testing"})).toBeVisible();
		for (const [where, button] of [["cast dialog", page.locator(".spell-table__row", {hasText: "Protection from Testing"}).locator(".spell-cast")], ["spellbook", page.locator(".spellbook-bar .btn").first()]]) {
			await button.click();
			const dialog = page.getByRole("dialog");
			await expect(dialog).toBeVisible();
			await check(where);
			await dialog.getByRole("button", {name: "Close"}).first().click();
			await expect(dialog).toHaveCount(0);
		}

		await page.getByRole("button", {name: "More", exact: true}).click();
		await page.getByRole("button", {name: "Allowed sources"}).click();
		await page.getByRole("combobox", {name: "Allowed sources"}).selectOption("whitelist");
		await check("sources dialog");
		await page.getByRole("button", {name: "Cancel", exact: true}).click();

		for (const step of ["class", "background", "species", "abilities", "equipment", "spells", "details", "review"]) {
			await page.goto(`${home}/build/${step}`);
			await expect(page.locator(".action-bar")).toBeVisible();
			await check(`builder, ${step}`);
		}
		for (const [where, address] of [["level up", `${home}/levelup`], ["plan", `${home}/plan`], ["roster", `${PAGE}#/`], ["parties", `${PAGE}#/parties`], ["tools", `${PAGE}#/tools`]]) {
			await page.goto(address);
			await expect(page.locator(".app-nav")).toBeVisible();
			await page.waitForTimeout(150);
			await check(where);
		}
		await page.goto(`${PAGE}#/parties`);
		await page.fill("#player-name", `Mira ${LONG}`);
		await page.fill("#pc-name", `The Company ${LONG}`);
		await page.getByRole("button", {name: "Create party"}).click();
		await expect(page.locator(".party-head__name")).toBeVisible();
		const party = page.url();
		await check("party");
		for (const part of ["initiative", "settings", "notes"]) {
			await page.goto(`${party}/${part}`);
			await expect(page.locator("main")).toContainText(/\w/);
			await page.waitForTimeout(150);
			await check(`party, ${part}`);
		}
		expect(found).toEqual([]);
		await page.context().close();
	});
}
