// The reasons on the sheet: what gives a disadvantage, a penalty or a defense, readable without a mouse.
import {expect, test} from "@playwright/test";
import {newCharacter} from "../../shared/character.js";
import {addHomebrew, flow, importCharacter, noSideScrollNow, page} from "../helpers/flows.mjs";
import {openNumbers} from "../helpers/phone-pages.mjs";
import {DEVICES, shoot} from "../helpers/shots.mjs";

flow();

const BREW = {
	_meta: {sources: [{json: "HBReason", full: "Book of Reasons", abbreviation: "HBR"}]},
	race: [{
		name: "Barkling", source: "HBReason", size: ["S"], speed: 30, vulnerable: ["fire"], resist: ["cold"],
		entries: [
			{type: "entries", name: "Dueling", entries: ["While you hold one melee weapon and no other, you gain a +2 bonus to its damage rolls."]},
			{type: "entries", name: "Leaf Steps", entries: ["You have advantage on Dexterity (Stealth) checks."]},
			{type: "entries", name: "Stubborn Roots", entries: ["When you roll 18–20 on a Death Saving Throw, you gain the benefit of rolling a 20 on it."]},
			{type: "entries", name: "Brittle Twigs", entries: ["You have disadvantage on Dexterity (Acrobatics) checks."]},
			{type: "entries", name: "Shade Eyes", entries: ["You have disadvantage on attack rolls and Wisdom (Perception) checks that rely on sight while you are in bright light."]},
			{type: "entries", name: "Wild Blows", entries: ["When you score a critical hit with a melee weapon attack, you can roll one of the weapon's damage dice one additional time and add it to the extra damage of the critical hit."]},
		],
	}],
	item: [
		{name: "Slab Mail", source: "HBReason", type: "HA", ac: 16, stealth: true, rarity: "none", entries: ["Test."]},
		{name: "Big Maul", source: "HBReason", type: "M", weapon: true, weaponCategory: "martial", property: ["H", "2H"], dmg1: "2d6", dmgType: "B", rarity: "none", entries: ["Test."]},
		{name: "Leaf Amulet", source: "HBReason", conditionImmune: ["poisoned"], rarity: "rare", entries: ["While wearing this amulet, you are immune to the poisoned condition."]},
		{name: "Leaf Ring", source: "HBReason", bonusSavingThrow: "+1", rarity: "rare", entries: ["You gain a +1 bonus to saving throws while wearing this ring."]},
	],
};
test.beforeAll(() => addHomebrew("Reasons", BREW));

const worn = ["slab mail", "big maul", "leaf amulet", "leaf ring"].map((name, i) => ({id: `i${i}`, ref: `${name}|hbreason`, qty: 1, equipped: true}));
const barkling = (ruleset, state = {}) => {
	const char = newCharacter({ruleset, name: `Birch ${ruleset}`});
	return {
		...char, species: {key: "barkling|hbreason"}, abilities: {method: "manual", base: {str: 12, dex: 14, con: 14, int: 10, wis: 10, cha: 10}},
		levels: [{class: "wizard|tst", hp: null}], inventory: worn, state: {...char.state, ...state},
	};
};
/** The line with the reasons stands directly below the row of the attack. */
const reasonsBelow = name => page.locator(`.action-cols__row:has-text("${name}") + .action-cols__why`).first();
const numbers = () => page.getByRole("dialog", {name: "Where the numbers come from"});

for (const ruleset of ["2014", "2024"]) {
	test(`a phone shows the reason of each disadvantage (${ruleset})`, async () => {
		await page.setViewportSize({width: 390, height: 844});
		await importCharacter(barkling(ruleset, {conditions: ["poisoned|tst"], exhaustion: 1}));
		const onYou = page.getByTestId("on-you");
		await expect(onYou).toContainText("Poisoned no effect, immune: Leaf Amulet");
		await expect(onYou).toContainText("Slab Mail no training: disadvantage on rolls with Strength and Dexterity");
		const heavy = ruleset === "2014" ? "heavy weapon, and you are small" : "heavy weapon, Strength below 13";
		await page.getByRole("tab", {name: "Main"}).click();
		await expect(reasonsBelow("Big Maul")).toContainText(`▼ Disadvantage: Slab Mail (no training), Big Maul (${heavy})`);
		await noSideScrollNow();
		await page.getByRole("tab", {name: "Skills"}).click();
		const stealth = page.locator(".skill-list li", {hasText: "Stealth"});
		await expect(stealth).toContainText("▲ Advantage: Leaf Steps");
		await expect(stealth).toContainText("Slab Mail (loud armor)");
		await expect(stealth).toContainText("Both cancel each other: normal roll");
		await expect(page.locator(".skills-panel")).toContainText("Resistances: Cold (Barkling)");
		await expect(page.locator(".skills-panel")).toContainText("Vulnerabilities: Fire (Barkling)");
		await noSideScrollNow();

		await openNumbers(page);
		await expect(numbers()).toContainText("Poisoned (immune): no effect, because of Leaf Amulet");
		const save = numbers().locator(".number-row", {hasText: "Dexterity"}).filter({hasText: "Leaf Ring +1"}).first();
		await expect(save).toContainText(ruleset === "2024" ? "Dexterity +2, Leaf Ring +1, Exhaustion 1 −2" : "Dexterity +2, Leaf Ring +1");
		await expect(save).toContainText("▼ Disadvantage: Slab Mail (no training)");
		await numbers().getByRole("button", {name: "Done"}).click();
	});

	test(`a disadvantage from the text of a trait names the trait (${ruleset})`, async () => {
		await page.setViewportSize({width: 390, height: 844});
		await importCharacter({...barkling(ruleset), inventory: []});
		await page.getByRole("tab", {name: "Skills"}).click();
		await expect(page.locator(".skill-list li", {hasText: "Acrobatics"})).toContainText("▼ Disadvantage: Brittle Twigs");
		const note = page.getByTestId("roll-notes").getByText("Shade Eyes");
		await expect(page.getByTestId("roll-notes")).toContainText("Shade Eyes: disadvantage on attacks, Perception");
		await expect(page.getByTestId("roll-notes")).toContainText("while you are in bright light");
		await note.scrollIntoViewIfNeeded();
		await noSideScrollNow();
	});

	test(`the name of a bonus and of a reason opens its rules (${ruleset})`, async () => {
		await page.setViewportSize({width: 390, height: 844});
		const char = barkling(ruleset, {conditions: ["test wobble|xphb"]});
		await importCharacter({...char, inventory: [{id: "d", ref: "dagger|tst", qty: 1, equipped: true}, ...worn.filter(item => item.ref === "slab mail|hbreason")]});
		await page.getByRole("tab", {name: "Main"}).click();
		const rules = name => page.getByRole("dialog", {name, exact: true});
		const close = name => rules(name).getByRole("button", {name: "Close"}).click();
		const actions = page.locator(".actions-panel");
		await expect(actions).toContainText("+2 with Dueling");
		await actions.getByRole("button", {name: "Dueling", exact: true}).click();
		await expect(rules("Dueling")).toContainText("you gain a +2 bonus to its damage rolls");
		await shoot(page, `dueling-rule-phone-${ruleset}`);
		await close("Dueling");
		await actions.getByRole("button", {name: "Slab Mail", exact: true}).first().click();
		await expect(rules("Slab Mail")).toBeVisible();
		await close("Slab Mail");
		for (const [device, size] of Object.entries(DEVICES)) {
			await page.setViewportSize(size);
			await noSideScrollNow();
			await shoot(page, `sheet-links-${device}-${ruleset}`);
		}
		await page.setViewportSize({width: 390, height: 844});
		await openNumbers(page);
		await numbers().getByRole("button", {name: "Slab Mail", exact: true}).first().click();
		await expect(rules("Slab Mail")).toBeVisible();
		// The rules lie over the dialog of the numbers, and closing them leaves it open.
		await close("Slab Mail");
		await expect(numbers()).toBeVisible();
		await numbers().getByRole("button", {name: "Done"}).click();
	});

	test(`damage names what doubles it, and too much of it kills at once (${ruleset})`, async () => {
		await page.setViewportSize({width: 390, height: 844});
		await importCharacter(barkling(ruleset));
		const field = page.getByRole("textbox", {name: "Current"});
		await field.fill("-2 fire");
		await field.press("Enter");
		await expect(page.locator(".toast", {hasText: "2 Fire: your vulnerability makes it 4 (Barkling)"}).last()).toBeVisible();
		await field.fill("=0");
		await field.press("Enter");
		const saves = page.locator(".death-saves");
		await expect(saves).toContainText("+1: Leaf Ring +1");
		await expect(saves).toContainText("18 or higher counts as a 20: Stubborn Roots");
		await field.fill("-50");
		await field.press("Enter");
		await expect(page.locator(".toast", {hasText: "You die at once"}).last()).toBeVisible();
		await expect(saves).toContainText("Dead");
	});
}
