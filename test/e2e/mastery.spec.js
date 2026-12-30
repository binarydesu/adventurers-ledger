// Weapon mastery at the table: the rule in the row of a weapon, the marks on figures, and the switch of the party.
import {expect, test} from "@playwright/test";
import {newCharacter} from "../../shared/character.js";
import {addCharacter, addHomebrew, flow, importCharacter, noSideScrollNow, page, saved, send} from "../helpers/flows.mjs";

flow();

const BREW = {
	_meta: {sources: [{json: "HBMast", full: "Book of Masteries", abbreviation: "HBM"}], edition: "one"},
	itemMastery: [
		{name: "Scrape", source: "HBMast", entries: ["If your attack roll with this weapon misses a creature, you deal damage to it equal to the ability modifier you used to make the attack roll."]},
		{name: "Tumble", source: "HBMast", entries: ["The target makes a Constitution saving throw ({@dc 8} plus the ability modifier used to make the attack roll and your Proficiency Bonus)."]},
		{name: "Marked", source: "HBMast", entries: ["You have Advantage on your next attack roll against the target before the end of your next turn."]},
	],
	baseitem: ["Scrape", "Tumble", "Marked"].map(name => ({
		name: `${name} Blade`, source: "HBMast", type: "M", rarity: "none", weaponCategory: "martial", property: [], mastery: [`${name}|HBMast`],
		dmg1: "1d10", dmgType: "S", weapon: true,
	})),
};
test.beforeAll(() => addHomebrew("Masteries", BREW));

const KEYS = ["scrape blade|hbmast", "tumble blade|hbmast", "longsword|tst"];
const fighter = name => ({
	...newCharacter({ruleset: "2024", name}),
	abilities: {method: "manual", base: {str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10}},
	levels: [{class: "fighter|tst", hp: null}],
	pools: {mastery: KEYS},
	inventory: KEYS.map((ref, i) => ({id: `w${i}`, ref, qty: 1, equipped: true})),
});
const row = name => page.locator(".action-cols__row", {hasText: name});
const masteryOf = name => row(name).locator(".mastery-name");
const rule = () => page.locator(".action-cols__rule");
const onYou = () => page.getByTestId("on-you");

test("mastery: a click on the name in the row of a weapon opens the rule, with the values beside the name", async () => {
	await page.setViewportSize({width: 1280, height: 900});
	await importCharacter(fighter("Mira"));
	await page.getByRole("tab", {name: "Main"}).click();
	await expect(row("Scrape Blade")).toContainText("Scrape 3 on a miss");
	await expect(row("Tumble Blade")).toContainText("Tumble CON save DC 13");
	await expect(rule()).toHaveCount(0);
	await masteryOf("Scrape Blade").click();
	await expect(masteryOf("Scrape Blade")).toHaveAttribute("aria-expanded", "true");
	await expect(rule()).toContainText("If your attack roll with this weapon misses a creature");
	await masteryOf("Longsword").press("Enter");
	await expect(rule()).toHaveCount(2);
	await expect(rule().last()).toContainText("Test mastery Sap.");
	for (const width of [390, 820]) {
		await page.setViewportSize({width, height: 844});
		await noSideScrollNow();
	}
	await page.setViewportSize({width: 1280, height: 900});
	await masteryOf("Scrape Blade").click();
	await masteryOf("Longsword").click();
	await expect(rule()).toHaveCount(0);
});

test("mastery: a character has a mark with its attacker and its end, and a short rest ends it", async () => {
	await importCharacter(fighter("Marked Mira"));
	const dialog = page.getByRole("dialog", {name: "Add an effect"});
	const add = async (name, from) => {
		await onYou().getByRole("button", {name: "+ Effect"}).click();
		if (from) await dialog.getByRole("textbox", {name: "Attacker"}).fill(from);
		await dialog.getByRole("button", {name: `Add ${name}`}).click();
		await expect(dialog).toHaveCount(0);
	};
	await add("Marked", "Bandit");
	await add("Sap");
	await expect(onYou()).toContainText("Marked from Bandit, until the end of their next turn");
	await expect(onYou()).toContainText("Sap until the start of the attacker's next turn");
	await saved();
	await page.reload();
	await onYou().getByRole("button", {name: "Details: Sap"}).click();
	await expect(page.getByRole("dialog")).toContainText("Test mastery Sap.");
	await page.keyboard.press("Escape");
	await onYou().getByRole("button", {name: /^End Sap/}).click();
	await expect(onYou()).not.toContainText("Sap");
	await page.getByRole("button", {name: "Short rest", exact: true}).click();
	const rest = page.getByRole("dialog");
	await expect(rest).toContainText("Marked");
	await rest.getByRole("button", {name: "Take short rest"}).click();
	await expect(onYou()).not.toContainText("Marked");
});

test("mastery: the DM marks a monster in the initiative, and the attacker is the one whose turn it is", async () => {
	const {party} = await send("post", "/api/parties", {name: "Mark Group", ruleset: "2024"});
	const {character} = await addCharacter({name: "Wim", state: {masteryMarks: [{id: "m1", mastery: "sap|tst", until: "start", by: "Orc"}]}});
	await send("post", "/api/parties/join", {partyId: party.id, characterId: character.id});
	await page.goto(`/#/party/${party.id}/initiative`);
	await page.getByRole("button", {name: "Add the party"}).click();
	const own = page.locator(".init-own");
	for (const [name, init] of [["Shadow", "5"], ["Bandit", "20"]]) {
		await own.getByLabel("Name").fill(name);
		await own.getByRole("button", {name: "Add"}).click();
		await page.getByLabel(`Initiative: ${name}`, {exact: true}).fill(init);
		await page.getByLabel(`Initiative: ${name}`, {exact: true}).press("Enter");
	}
	await page.getByLabel("Initiative: Wim", {exact: true}).fill("10");
	await page.getByLabel("Initiative: Wim", {exact: true}).press("Enter");
	await page.getByRole("button", {name: "Start the fight"}).click();
	const figure = name => page.locator(".init-row", {hasText: name});
	const labels = name => page.getByRole("group", {name: `Effects: ${name}`}).locator(".cond-chip");
	// A character has the marks of its sheet.
	await expect(labels("Wim")).toHaveText(["Sap from Orc, until the start of their next turn"]);
	await figure("Shadow").getByRole("button", {name: "Conditions: Shadow"}).click();
	const dialog = page.getByRole("dialog", {name: "Conditions: Shadow"});
	await expect(dialog.getByRole("combobox", {name: "Attacker"}).locator("option:checked")).toHaveText("Bandit");
	await dialog.getByRole("button", {name: "Slow", exact: true}).click();
	await dialog.getByRole("combobox", {name: "Attacker"}).selectOption({label: "Wim"});
	await expect(dialog.getByRole("button", {name: "Slow", exact: true})).toHaveAttribute("aria-pressed", "false");
	await dialog.getByRole("button", {name: "Marked", exact: true}).click();
	await dialog.getByRole("button", {name: "Done"}).click();
	await expect(labels("Shadow")).toHaveText(["Slow from Bandit, until the start of their next turn", "Marked from Wim, until the end of their next turn"]);
	await page.getByRole("button", {name: /^Undo/}).click();
	await expect(labels("Shadow")).toHaveCount(1);
	await labels("Shadow").first().click();
	await expect(page.getByRole("dialog")).toContainText("Test mastery Slow.");
	await page.keyboard.press("Escape");
	await figure("Shadow").getByRole("button", {name: "Conditions: Shadow"}).click();
	await dialog.getByRole("button", {name: /^End Slow/}).click();
	await page.keyboard.press("Escape");
	await expect(labels("Shadow")).toHaveCount(0);
	await send("delete", `/api/parties/${party.id}`);
});

test("mastery: the DM switches the masteries off for the party, and on again with the old choices", async () => {
	const {party} = await send("post", "/api/parties", {name: "Plain Group", ruleset: "2024"});
	const {character} = await send("post", "/api/characters", {data: fighter("Tor")});
	await send("post", "/api/parties/join", {partyId: party.id, characterId: character.id});
	const setMastery = async option => {
		await page.goto(`/#/party/${party.id}/settings`);
		await page.getByLabel("Weapon mastery").selectOption({label: option});
		await page.getByRole("button", {name: "Save", exact: true}).click();
		await expect(page.locator(".toast").last()).toContainText("Saved");
	};
	const openSheet = async () => {
		await page.goto(`/#/c/${character.id}/sheet`);
		await page.reload();
		await expect(row("Longsword")).toBeVisible();
	};
	await setMastery("No weapon mastery");
	await expect(page.getByTestId("party-variants")).toHaveText("No weapon mastery");
	await openSheet();
	await expect(page.locator(".mastery-name")).toHaveCount(0);
	await onYou().getByRole("button", {name: "+ Effect"}).click();
	await expect(page.getByRole("dialog")).not.toContainText("Effects of weapon masteries");
	await page.keyboard.press("Escape");
	await page.goto(`/#/c/${character.id}/build/spells`);
	await expect(page.locator(".builder, main").first()).not.toContainText("Weapon Mastery");
	await setMastery("None - the standard rules");
	await openSheet();
	await expect(page.locator(".mastery-name")).toHaveText(["Scrape", "Tumble", "Sap"]);
	await send("delete", `/api/parties/${party.id}`);
});

test("mastery: a party and a character with the 2014 rules have no switch and no marks", async () => {
	const {party} = await send("post", "/api/parties", {name: "Old Group", ruleset: "2014"});
	await page.goto(`/#/party/${party.id}/settings`);
	await expect(page.getByTestId("variants")).toBeVisible();
	await expect(page.getByLabel("Weapon mastery")).toHaveCount(0);
	await page.goto(`/#/party/${party.id}/initiative`);
	await page.locator(".init-own").getByLabel("Name").fill("Wolf");
	await page.locator(".init-own").getByRole("button", {name: "Add"}).click();
	await page.getByRole("button", {name: "Conditions: Wolf"}).click();
	await expect(page.getByRole("dialog")).toBeVisible();
	await expect(page.getByRole("dialog").getByRole("combobox", {name: "Attacker"})).toHaveCount(0);
	await page.keyboard.press("Escape");
	const {character} = await addCharacter({name: "Old Olga", ruleset: "2014", levels: [{class: "barbarian|ts1", hp: null}]});
	await page.goto(`/#/c/${character.id}/sheet`);
	await onYou().getByRole("button", {name: "+ Effect"}).click();
	await expect(page.getByRole("dialog")).toBeVisible();
	await expect(page.getByRole("dialog")).not.toContainText("Effects of weapon masteries");
	await page.keyboard.press("Escape");
	await send("delete", `/api/parties/${party.id}`);
});
