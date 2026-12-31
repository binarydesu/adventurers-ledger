// The states of features and the effects of spells on the sheet: the switch, the pick, the line "On you" and the notes.
import {expect, test} from "@playwright/test";
import {newCharacter} from "../../shared/character.js";
import {addHomebrew, flow, importCharacter, noSideScrollNow, page, saved} from "../helpers/flows.mjs";

flow();

const BREW = {
	_meta: {sources: [{json: "HBState", full: "Book of States", abbreviation: "HBS"}], edition: "one"},
	race: [{
		name: "Frostling", source: "HBState", size: ["M"], speed: 30,
		entries: [
			{type: "entries", name: "Frost Skin", entries: ["As a bonus action, you cover yourself with ice for 1 minute. During that time, you have resistance to cold damage and your speed increases by 10 feet.",
				"You can use this trait twice, and you regain all expended uses when you finish a long rest."]},
			{type: "entries", name: "Cold Heart", entries: ["You have advantage on saving throws against being charmed."]},
		],
	}],
	spell: [{
		name: "Moss Ward", source: "HBState", level: 1, school: "A", time: [{number: 1, unit: "action"}], range: {type: "point", distance: {type: "touch"}},
		components: {v: true}, duration: [{type: "timed", duration: {type: "hour", amount: 1}, concentration: true}],
		entries: ["For the duration, the target has resistance to one damage type of your choice: acid, fire, or thunder."],
	}],
};
test.beforeAll(() => addHomebrew("States", BREW));

const onYou = () => page.getByTestId("on-you");
const frostling = ruleset => ({
	...newCharacter({ruleset, name: `Frida ${ruleset}`}), species: {key: "frostling|hbstate"},
	abilities: {method: "manual", base: {str: 10, dex: 12, con: 14, int: 10, wis: 10, cha: 10}}, levels: [{class: ruleset === "2024" ? "fighter|tst" : "barbarian|ts1", hp: null}],
});

for (const ruleset of ["2014", "2024"]) {
	test(`states: a switch and the effect of a spell change the sheet, and ✕ ends the state (${ruleset})`, async () => {
		await page.setViewportSize({width: 390, height: 844});
		await importCharacter(frostling(ruleset));
		await page.getByRole("tab", {name: "Features"}).click();
		await expect(page.getByTestId("state").first()).toContainText("Costs 1 Frost Skin (2 left).");
		await page.getByRole("button", {name: "Switch on Frost Skin"}).click();
		await expect(page.getByTestId("state-paid")).toContainText("Spent 1 Frost Skin (1 left).");
		await expect(onYou()).toContainText("Frost Skin resistance to Cold · +10 speed");
		await noSideScrollNow();
		await onYou().getByRole("button", {name: "+ Effect"}).click();
		const dialog = page.getByRole("dialog", {name: "Add an effect"});
		await expect(dialog.getByRole("button", {name: "End Frost Skin"})).toHaveAttribute("aria-pressed", "true");
		await expect(dialog.getByRole("button", {name: "Add Moss Ward"})).toBeDisabled();
		await dialog.getByRole("button", {name: "Take back what Frost Skin cost"}).click();
		await expect(dialog.getByTestId("state-paid")).toHaveCount(0);
		await dialog.getByRole("combobox", {name: "Choice for Moss Ward"}).selectOption({label: "Fire"});
		await dialog.getByRole("button", {name: "Add Moss Ward"}).click();
		await expect(onYou()).toContainText("resistance to Fire");
		await saved();
		await page.reload();
		await page.getByRole("tab", {name: "Skills"}).click();
		await expect(page.locator(".skills-panel")).toContainText("Resistances: Cold (Frost Skin), Fire (Moss Ward)");
		await expect(page.getByTestId("roll-notes")).toContainText("Cold Heart: advantage on saves against being charmed");
		await noSideScrollNow();
		await onYou().getByRole("button", {name: "End Frost Skin"}).click();
		await expect(page.locator(".skills-panel")).toContainText("Resistances: Fire");
		await page.getByRole("tab", {name: "Main"}).click();
		await page.locator(".actions-panel").getByRole("button", {name: "Switch on Frost Skin"}).click();
		await expect(onYou()).toContainText("Frost Skin");
		await expect(page.locator(".resources-panel, .panel", {hasText: "Resources"}).last()).toContainText("Frost Skin");
		await noSideScrollNow();
		if (process.env.SHOTS) await page.screenshot({path: `${process.env.SHOTS}/cost-${ruleset}.png`, fullPage: true});
	});
}
