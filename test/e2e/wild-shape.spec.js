// The whole sheet in a Wild Shape form, for both rules versions: the values, their reasons, the sign that the character is in a form, and
// the way back. The rules: test/unit/form-sheet.test.js. The choice of a form: play.spec.js.
import {expect, test} from "@playwright/test";
import {newCharacter} from "../../shared/character.js";
import {addHomebrew, flow, importCharacter, noSideScrollNow, page, saved} from "../helpers/flows.mjs";
import {allRules} from "../helpers/rules-chip.mjs";

flow();

const className = ruleset => (ruleset === "2024" ? "Shaper" : "Old Shaper");
const feature = (cls, name, entries) => ({name, source: "HBForm", className: cls, classSource: "HBForm", level: 1, entries});
const TEMPORARY = {type: "entries", name: "Temporary Hit Points", entries: [
	"When you assume a Wild Shape form, you gain a number of Temporary Hit Points equal to your Shaper level."]};
const featuresOf = ruleset => [
	feature(className(ruleset), "Wild Shape", ["You take the shape of a Beast.", ...(ruleset === "2024" ? [TEMPORARY] : [])]),
	feature(className(ruleset), "Bark Hide", ["While you are transformed by your Wild Shape feature, you gain a +2 bonus to AC."]),
];
const classOf = ruleset => ({
	name: className(ruleset), source: "HBForm", edition: ruleset === "2024" ? "one" : "classic", hd: {number: 1, faces: 8}, proficiency: ["con", "wis"], startingProficiencies: {},
	classFeatures: featuresOf(ruleset).map(({name}) => `${name}|${className(ruleset)}|HBForm|1`),
});
const RULESETS = ["2014", "2024"];
test.beforeAll(() => addHomebrew("Forms", {
	_meta: {sources: [{json: "HBForm", full: "Book of Forms", abbreviation: "HBF"}]},
	class: RULESETS.map(classOf), classFeature: RULESETS.flatMap(featuresOf),
}));

const shaper = ruleset => ({
	...newCharacter({ruleset, name: `Shay ${ruleset}`}), levels: Array.from({length: 5}, () => ({class: `${className(ruleset).toLowerCase()}|hbform`, hp: null})),
	abilities: {method: "manual", base: {str: 8, dex: 10, con: 12, int: 10, wis: 16, cha: 10}},
});
const stat = name => page.locator(".stat-strip .stat", {hasText: name}).locator(".value");
const shoot = name => (process.env.SHOTS ? page.screenshot({path: `${process.env.SHOTS}/${name}.png`}) : null);

for (const ruleset of RULESETS) {
	test(`the sheet follows the form, says why, and comes back (${ruleset})`, async () => {
		await page.setViewportSize({width: 390, height: 844});
		await importCharacter(shaper(ruleset));
		await expect(stat("AC")).toHaveText("10");
		await page.getByRole("tab", {name: "Main"}).click();
		await page.getByRole("button", {name: "Assume a form..."}).click();
		const picker = page.getByRole("dialog", {name: "Choose a beast form"});
		// The beast comes from a book of the 2024 rules: a druid of the 2014 rules takes the filter off.
		if (ruleset === "2014") await allRules(picker);
		await picker.getByRole("searchbox").fill("mock bear");
		await picker.getByRole("row", {name: /Mock Bear/}).getByRole("button", {name: "Select"}).click();
		const [pool, temporary] = [picker.getByRole("checkbox", {name: /separate pool/}), picker.getByText("You gain 5 temporary hit points (Wild Shape).")];
		await expect(pool).toBeChecked({checked: ruleset === "2014"});
		await expect(temporary).toHaveCount(ruleset === "2024" ? 1 : 0);
		await shoot(`form-picker-${ruleset}`);
		await picker.getByRole("button", {name: "Assume form"}).click();

		const onYou = page.getByTestId("on-you");
		await expect(onYou).toContainText("In the form of Mock Bear");
		await expect(onYou.getByRole("button", {name: "End the form of Mock Bear"})).toBeInViewport();
		await expect(stat("AC")).toHaveText("13"); // 11 of the bear and 2 of the bark
		await expect(stat("Speed")).toHaveText("40");
		await expect(page.locator(".ability-card--form")).toHaveCount(3);
		await expect(page.locator(".ability-card", {hasText: "STR"})).toContainText("+4");
		await expect(page.locator(".ability-card", {hasText: "WIS"})).toContainText("+3");
		if (ruleset === "2024") await expect(page.getByLabel("Temp", {exact: true})).toHaveValue("5");
		else await expect(page.getByTestId("form-hp-box")).toContainText("/ 34");
		await noSideScrollNow();
		await shoot(`form-phone-${ruleset}`);
		await page.getByRole("button", {name: "Why? Where the numbers come from"}).click();
		const numbers = page.getByRole("dialog", {name: "Where the numbers come from"});
		await expect(numbers).toContainText("Mock Bear 11, Bark Hide +2");
		await expect(numbers).toContainText("Strength (Mock Bear) +4");
		await numbers.getByRole("button", {name: "Done"}).click();
		await page.setViewportSize({width: 1280, height: 900});
		await expect(page.getByTestId("wild-shape")).toContainText("Your items merge with the form");
		await shoot(`form-computer-${ruleset}`);
		await saved();
		await page.reload();
		await expect(stat("Armor Class")).toHaveText("13");
		await onYou.getByRole("button", {name: "End the form of Mock Bear"}).click();
		await expect(stat("Armor Class")).toHaveText("10");
		await expect(page.locator(".ability-card--form")).toHaveCount(0);
		await expect(page.getByTestId("form-hp-box")).toHaveCount(0);
	});
}
