// NPCs and sidekicks of the DM.
import {newCharacter} from "../../shared/character.js";
import {casterData, sidekickData} from "../fixtures/sidekick-fixtures.mjs";
import {openPhone} from "../helpers/phone-pages.mjs";
import {expect, test} from "@playwright/test";
import {flow, openPrepare, page, partyPage} from "../helpers/flows.mjs";

flow({hero: true, party: true});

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

	// A wrong field stops the save of a new NPC, and the message is at the field.
	await form.getByLabel("Hit points", {exact: true}).fill("many");
	await save.click();
	await expect(form.locator(".field", {hasText: "Hit points"}).getByText("must be a whole number")).toBeVisible();
	await expect(form.getByLabel("Hit points", {exact: true})).toBeFocused();
	await form.getByLabel("Hit points", {exact: true}).fill("31");
	await page.keyboard.press("Enter"); // Enter saves
	await expect(form.getByText("Saved", {exact: true})).toBeVisible();
	// A new NPC is confirmed once. From now on it has no "Save", and a wrong field waits.
	await expect(save).toHaveCount(0);
	await form.getByLabel("Hit points", {exact: true}).fill("many");
	await expect(form.getByRole("status").filter({hasText: "Not saved"})).toHaveText("Not saved: a field is wrong.");
	await form.getByLabel("Hit points", {exact: true}).fill("31");
	await expect(form.getByText("Saved", {exact: true})).toBeVisible();

	// "Back", Escape and a reload do not lose a change that is not saved.
	await form.getByLabel("STR", {exact: true}).fill("x");
	const question = page.getByRole("dialog", {name: "Discard the changes"});
	await page.evaluate(() => window.history.back());
	await question.getByRole("button", {name: "Cancel"}).click();
	await expect(partyPage("Prepare")).toHaveAttribute("aria-current", "page");
	await expect(form.getByLabel("STR", {exact: true})).toHaveValue("x");
	await page.keyboard.press("Escape");
	await expect(question).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(question).toHaveCount(0);
	await form.getByLabel("STR", {exact: true}).fill("19");
	await expect(form.getByText("Saved", {exact: true})).toBeVisible();
	// "Undo changes" takes back all of them since the form opened, also the stored ones.
	await form.getByRole("button", {name: "Undo changes"}).click();
	await expect(form.getByText("Saved", {exact: true})).toBeVisible();
	await expect(form.getByLabel("STR", {exact: true})).not.toHaveValue("19");
	await expect(form.getByRole("button", {name: "Undo changes"})).toBeDisabled();

	// A second tab saves first. Then this tab does not overwrite it, and can keep its own state as a new NPC.
	const context = await browser.newContext({storageState: await page.context().storageState()});
	const other = await context.newPage();
	await other.goto(page.url());
	await other.getByRole("region", {name: "NPCs", exact: true}).getByRole("button", {name: "Snik the Sly", exact: true}).click();
	await other.locator(".modal--npc").getByLabel("Name", {exact: true}).fill("Snik the Second");
	await expect(other.locator(".modal--npc").getByText("Saved", {exact: true})).toBeVisible();
	await context.close();
	await form.getByLabel("STR", {exact: true}).fill("20");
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
	await expect(form.getByText("Saved", {exact: true})).toBeVisible();
	await page.keyboard.press("Escape");
	await npcs.getByRole("button", {name: "Delete Vess"}).click();
	await page.getByRole("dialog").getByRole("button", {name: "Delete"}).click();
	await expect(npcs).toContainText("No NPCs yet");
});

test("NPCs: another challenge rating shows old and new values, and the DM takes only some", async () => {
	await openPrepare();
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
	await openPrepare();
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
	await expect(form.getByText("Saved", {exact: true})).toBeVisible();
	await page.keyboard.press("Escape");
	await npcs.getByRole("button", {name: "Delete Tib"}).click();
	await page.getByRole("dialog").getByRole("button", {name: "Delete"}).click();
	await expect(npcs).toContainText("No NPCs yet");
});

test("NPCs: a sidekick that casts spells gets the numbers of its level and spells of its role", async () => {
	await openPrepare();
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
	await openPrepare();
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
	await expect(seen).toContainText("HP 9/20 · Bloodied");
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
	await picture.getByRole("button", {name: "Take it from a monster"}).click();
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
	await picture.getByRole("button", {name: "Take it from a monster"}).click();
	await use("Test Goblin");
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
	await expect(planned("Lady Vesper")).toContainText("Deleted");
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
