// Checks with tools, cover, the load, jumps and a fall on the sheet, for both rules versions, with the reason of each value. The rules:
// test/unit/movement.test.js.
import {expect, test} from "@playwright/test";
import {newCharacter} from "../../shared/character.js";
import {addHomebrew, flow, importCharacter, noSideScrollNow, page, saved} from "../helpers/flows.mjs";
import {tightText} from "../helpers/layout.mjs";
import {openNumbers} from "../helpers/phone-pages.mjs";

flow();

const RULESETS = ["2014", "2024"];
const className = ruleset => (ruleset === "2024" ? "Leaper" : "Old Leaper");
const featuresOf = ruleset => [
	["Workshop", "You gain proficiency with smith's tools."],
	["Spring Legs", "Your jump distance is doubled."],
	["Soft Landing", `You can use your reaction when you fall to reduce any falling damage you take by an amount equal to five times your ${className(ruleset).toLowerCase()} level.`],
].map(([name, text]) => ({name, source: "HBMove", className: className(ruleset), classSource: "HBMove", level: 1, entries: [text]}));
const classOf = ruleset => ({
	name: className(ruleset), source: "HBMove", edition: ruleset === "2024" ? "one" : "classic", hd: {number: 1, faces: 8}, proficiency: ["con", "wis"], startingProficiencies: {},
	classFeatures: featuresOf(ruleset).map(({name}) => `${name}|${className(ruleset)}|HBMove|1`),
});
test.beforeAll(() => addHomebrew("Moves", {
	_meta: {sources: [{json: "HBMove", full: "Book of Moves", abbreviation: "HBM"}]},
	condition: [{name: "Prone", source: "HBMove", entries: ["You lie on the ground until you stand up."]}],
	class: RULESETS.map(classOf), classFeature: RULESETS.flatMap(featuresOf),
}));

const leaper = ruleset => ({
	...newCharacter({ruleset, name: `Lee ${ruleset}`}), levels: Array.from({length: 2}, () => ({class: `${className(ruleset).toLowerCase()}|hbmove`, hp: null})),
	abilities: {method: "manual", base: {str: 14, dex: 12, con: 12, int: 10, wis: 10, cha: 10}},
	inventory: [{id: "anvil", custom: {name: "Anvil", weight: 230}, qty: 1}],
});
const stat = name => page.locator(".stat-strip .stat", {hasText: name}).locator(".value");
const shoot = name => (process.env.SHOTS ? page.screenshot({path: `${process.env.SHOTS}/${name}.png`}) : null);

for (const ruleset of RULESETS) {
	test(`tools, cover, load, jumps and a fall (${ruleset})`, async () => {
		await page.setViewportSize({width: 390, height: 844});
		await importCharacter(leaper(ruleset));
		await expect(stat("AC")).toHaveText("11");
		// The long jump stands below the speed where there is room. Spring Legs doubles the Strength of 14.
		const jump = page.locator(".stat-strip").getByText("Jump 28 ft.");
		await page.setViewportSize({width: 1280, height: 900});
		await expect(jump).toBeVisible();
		await page.setViewportSize({width: 390, height: 844});
		await expect(jump).toBeHidden();
		await noSideScrollNow();
		await shoot(`vitals-${ruleset}`);
		// The speed does not look like a value that rolls dice. A tap anywhere on its cell opens the dialog.
		await expect(page.locator(".stat-strip .stat--btn", {hasText: "Speed"})).toHaveCount(0);
		await page.locator(".stat-strip .stat", {hasText: "Speed"}).locator(".value").click({force: true});
		await expect(page.getByRole("dialog", {name: "Movement and load"})).toBeVisible();
		await page.keyboard.press("Escape");

		await page.getByRole("tab", {name: "Skills"}).click();
		const tools = page.getByTestId("tool-checks");
		await expect(tools.getByRole("button", {name: /Smith's Tools/})).toContainText("+2");
		await tools.getByLabel("Smith's Tools: ability of the check").selectOption("str");
		await expect(tools.getByRole("button", {name: /Smith's Tools/})).toContainText("+4");
		await expect(tools).toContainText(ruleset === "2014" ? "The DM names the ability" : "a skill that fits too");
		await tools.scrollIntoViewIfNeeded();
		await noSideScrollNow();
		await shoot(`tools-${ruleset}`);
		await tools.getByRole("button", {name: /Smith's Tools/}).click();
		await expect(page.getByText(/^Smith's Tools: \d+/)).toBeVisible();

		const onYou = page.getByTestId("on-you");
		await onYou.getByRole("button", {name: "+ Effect"}).click();
		await page.getByRole("dialog").getByRole("button", {name: "Half cover +2"}).click();
		await shoot(`cover-${ruleset}`);
		await page.getByRole("dialog").getByRole("button", {name: "Close"}).last().click();
		await expect(stat("AC")).toHaveText("13");
		await expect(onYou).toContainText("Half cover");

		await page.getByTitle("Movement: speed, jumps, falls and load").click();
		const dialog = page.getByRole("dialog", {name: "Movement and load"});
		await expect(dialog).toContainText("Strength 14, Spring Legs +14 · standing: 14 ft.");
		await expect(dialog).toContainText("You carry more than you can.");
		await dialog.getByLabel("Height").fill("90");
		await dialog.getByLabel("Height").press("Enter");
		await noSideScrollNow();
		await shoot(`movement-${ruleset}`);
		await dialog.getByRole("button", {name: "9d6"}).click();
		await expect(dialog.getByTestId("fall-damage")).toContainText("(Soft Landing)");
		await dialog.getByRole("checkbox", {name: /Soft Landing/}).uncheck();
		await dialog.getByLabel("Height").fill("10");
		await dialog.getByLabel("Height").press("Enter");
		await dialog.getByRole("button", {name: "1d6"}).click();
		await dialog.getByRole("button", {name: /^Take \d damage$/}).click();
		await shoot(`fall-${ruleset}`);
		await dialog.getByRole("button", {name: "Done"}).click();
		await expect(onYou).toContainText("Prone");
		await expect(page.locator(".hp-box")).not.toContainText("Current hit points: 15");

		await openNumbers(page);
		const numbers = page.getByRole("dialog", {name: "Where the numbers come from"});
		await expect(numbers).toContainText("Half cover +2");
		await numbers.getByRole("button", {name: "Done"}).click();
		await saved();
		await page.reload();
		await expect(stat("AC")).toHaveText("13");
		await onYou.getByRole("button", {name: "End Half cover"}).click();
		await expect(stat("AC")).toHaveText("11");
		await page.getByRole("tab", {name: "Inventory"}).click();
		await expect(page.getByText("Too heavy: carrying 230 / 210 lb.")).toBeVisible();
	});
}

test("the help for the hit points opens over the page and moves nothing", async () => {
	await page.setViewportSize({width: 1280, height: 900});
	await importCharacter(leaper("2024"));
	const vitals = page.locator(".sheet-vitals");
	const help = page.getByRole("button", {name: "How to enter hit points"});
	const legend = page.getByText("temp HP goes first");
	const before = await vitals.boundingBox();
	for (const width of [1280, 820, 390]) {
		await page.setViewportSize({width, height: 900});
		const closed = await vitals.boundingBox();
		await help.click();
		await expect(legend).toBeVisible();
		expect((await vitals.boundingBox()).height).toBe(closed.height);
		await noSideScrollNow();
		await shoot(`hp-help-${width}`);
		await page.keyboard.press("Escape");
		await expect(legend).toBeHidden();
	}
	expect(before.height).toBeLessThan(200);
	await help.click();
	await page.getByRole("heading", {level: 1}).first().click();
	await expect(legend).toBeHidden();
});

test("the text in the boxes above the tabs keeps its distance from the sides", async () => {
	await page.setViewportSize({width: 1280, height: 900});
	await importCharacter(leaper("2024"));
	// 1101 and 1180 have the narrowest cells of a window with one row. 360 is a small phone.
	for (const width of [1280, 1180, 1101, 820, 601, 390, 360]) {
		await page.setViewportSize({width, height: 900});
		expect(await tightText(page, ".sheet-vitals, .ability-cards", 2.5), `at ${width} px`).toEqual([]);
	}
});
