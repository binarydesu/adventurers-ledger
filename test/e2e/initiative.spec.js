// The initiative of the DM, and the rolls that the party sees.
import {newCharacter, newState} from "../../shared/character.js";
import {expect, test} from "@playwright/test";
import {flow, page, partyPage} from "../helpers/flows.mjs";

flow();

test("party with live dashboard and initiative tracker", async () => {
	await page.goto("/#/parties");
	await page.fill("#pc-name", "Friday Group");
	await page.locator("form", {has: page.locator("#pc-name")}).getByRole("button", {name: "Create party"}).click();
	await expect(page.getByText("Allowed sources")).toBeVisible();
	await page.getByRole("button", {name: "Save"}).click();
	await page.goto("/#/parties");
	await page.getByRole("link", {name: "Friday Group"}).click();
	await expect(page.getByTestId("invite-code")).toHaveText(/^[A-Z0-9]{8}$/);
	await partyPage("Initiative").click();
	const rows = page.locator(".init-row");
	const names = () => rows.locator(".init-row__who b").allTextContents();
	const value = name => page.getByLabel(`Initiative: ${name}`, {exact: true});
	// The table: names without a character, and every value typed.
	await page.getByLabel("Players without a character in the app").fill("Anna, Ben");
	await page.getByRole("button", {name: "Add names"}).click();
	await page.getByLabel("How many").fill("2");
	await page.fill("input[placeholder='Search monsters...']", "test");
	await page.locator("li", {hasText: "Test Goblin"}).getByRole("button", {name: "Add"}).click();
	await expect(rows).toHaveCount(4);
	await expect(page.getByText("0 of 4 have a value")).toBeVisible();
	// Without values, the start asks first.
	await page.getByRole("button", {name: "Start the fight"}).click();
	await expect(page.getByRole("dialog")).toContainText("No value yet: 4 of 4.");
	await expect(page.getByRole("dialog").getByRole("button", {name: "Roll them and start"})).toBeVisible();
	await page.getByRole("dialog").getByRole("button", {name: "Cancel"}).click();
	await expect(page.getByText("Before the fight")).toBeVisible();
	await value("Anna").fill("12");
	await value("Anna").press("Enter");
	await expect(value("Ben")).toBeFocused();
	await page.keyboard.type("19");
	await page.keyboard.press("Enter");
	// One value counts for both goblins.
	await page.keyboard.type("15");
	await page.keyboard.press("Enter");
	await expect(value("Test Goblin 2")).toHaveValue("15");
	await page.getByRole("button", {name: "Start the fight"}).click();
	await expect.poll(names).toEqual(["Ben", "Test Goblin 1", "Test Goblin 2", "Anna"]);
	// A late figure without hit points comes in at its place, and the turn stays where it is.
	await page.getByLabel("How many").fill("1");
	const own = page.locator(".init-own");
	await own.getByLabel("Name").fill("Shadow");
	await own.getByLabel("Initiative").fill("25");
	await own.getByRole("button", {name: "Add"}).click();
	await expect.poll(names).toEqual(["Shadow", "Ben", "Test Goblin 1", "Test Goblin 2", "Anna"]);
	await expect(page.locator(".init-row.current")).toContainText("Ben");
	// The app rolls for one of them.
	await page.getByRole("button", {name: "Roll in the app: Shadow"}).click();
	await expect(value("Shadow")).not.toHaveValue("");
	const hp = page.getByLabel("Hit points: Test Goblin 1");
	const full = Number(await hp.inputValue());
	await hp.fill("-3");
	await hp.press("Enter");
	await expect(hp).toHaveValue(String(full - 3));
	// Temporary hit points: damage takes them first, and they stay after a reload.
	const temp = page.getByLabel("Temporary HP: Test Goblin 1");
	await temp.fill("5");
	await hp.fill("-2");
	await hp.press("Enter");
	await expect(temp).toHaveValue("3");
	await expect(hp).toHaveValue(String(full - 3));
	await hp.fill("t4");
	await hp.press("Enter");
	await expect(temp).toHaveValue("4");
	for (let i = 0; i < 5; i++) await page.getByRole("button", {name: /^Next turn/}).click();
	await expect(page.getByText("Round 2")).toBeVisible();
	await page.waitForTimeout(1000);
	await page.reload();
	await expect(page.getByText("Round 2")).toBeVisible();
	await expect(hp).toHaveValue(String(full - 3));
	await expect(temp).toHaveValue("4");
	if (process.env.SHOTS) for (const [name, width, height] of [["computer", 1280, 800], ["tablet", 820, 1180], ["handy", 390, 844], ["schmal", 701, 900], ["klein", 320, 700]]) {
		await page.setViewportSize({width, height});
		await page.screenshot({path: `${process.env.SHOTS}/${name}.png`});
	}
	await page.setViewportSize({width: 1280, height: 720});
	// Without a connection the list goes on, and it is sent later.
	await page.context().setOffline(true);
	await page.getByRole("button", {name: "End the fight"}).click();
	await page.getByRole("dialog").getByRole("button", {name: "End the fight"}).click();
	await expect(rows).toHaveCount(2);
	await expect(page.getByText("The server does not answer.")).toBeVisible();
	await page.context().setOffline(false);
	await expect(page.getByText("The server does not answer.")).toHaveCount(0, {timeout: 15000});
	await page.reload();
	await expect.poll(names).toHaveLength(2);
	await expect(value("Anna")).toHaveValue("");
});

test("initiative: the DM sets conditions with the mouse and the keyboard, and a character has those of its sheet", async () => {
	const headers = {"X-Requested-With": "ledger"};
	const json = JSON.stringify({_meta: {sources: [{json: "HBDizzy", full: "Book of Dizzy", abbreviation: "DIZ"}], edition: "one"}, condition: [{name: "Moss Dizzy", source: "HBDizzy", entries: ["You turn in circles."]}]});
	const {homebrew} = await (await page.request.post("/api/homebrew", {headers, data: {json, name: "Book of Dizzy"}})).json();
	const {party} = await (await page.request.post("/api/parties", {headers, data: {name: "Dizzy Walk", ruleset: "2024"}})).json();
	const {character} = await (await page.request.post("/api/characters", {headers, data: {data: {...newCharacter({ruleset: "2024", name: "Wobbly Wim"}), state: {...newState(), conditions: ["poisoned|tst"], exhaustion: 2}}}})).json();
	await page.request.post("/api/parties/join", {headers, data: {partyId: party.id, characterId: character.id}});
	const row = name => page.locator(".init-row", {hasText: name});
	const labels = name => row(name).locator(".cond-chip");
	const dialog = name => page.getByRole("dialog", {name: `Conditions: ${name}`});
	try {
		await expect.poll(async () => (await (await page.request.get("/api/data/compendium")).text()).includes("Moss Dizzy")).toBe(true);
		await page.goto(`/#/party/${party.id}/initiative`);
		await page.reload(); // the data now has the homebrew
		await page.getByRole("button", {name: "Add the party"}).click();
		await page.getByLabel("Players without a character in the app").fill("Anna");
		await page.getByRole("button", {name: "Add names"}).click();
		await page.locator(".init-own").getByLabel("Name").fill("Shadow");
		await page.locator(".init-own").getByRole("button", {name: "Add"}).click();
		await expect(labels("Wobbly Wim")).toHaveText(["Poisoned", "Exhaustion 2"]);
		await expect(row("Wobbly Wim").getByRole("button", {name: "Conditions: Wobbly Wim"})).toHaveCount(0);
		await row("Shadow").getByRole("button", {name: "Conditions: Shadow"}).click();
		// The rules of the party and the homebrew, but not the conditions of the old rules.
		const effects = dialog("Shadow").locator(".mark-picker");
		await expect(dialog("Shadow").locator(".chip").and(page.locator(":not(.mark-picker .chip)"))).toHaveText(["Moss Dizzy", "Test Wobble"]);
		await expect(effects.locator(".chip")).toHaveText(["Sap", "Slow", "Test Mark"]);
		await dialog("Shadow").getByRole("button", {name: "Test Wobble", exact: true}).click();
		await dialog("Shadow").getByRole("button", {name: "Moss Dizzy", exact: true}).click();
		await dialog("Shadow").getByRole("button", {name: "Done"}).click();
		await expect(labels("Shadow")).toHaveText(["Test Wobble", "Moss Dizzy"]);
		await labels("Shadow").last().click();
		await expect(page.getByRole("dialog")).toContainText("You turn in circles.");
		await page.keyboard.press("Escape");
		// The keyboard, for a player without a character in the app.
		await row("Anna").getByRole("button", {name: "Conditions: Anna"}).press("Enter");
		await dialog("Anna").getByRole("button", {name: "Test Wobble", exact: true}).press("Space");
		await page.keyboard.press("Escape");
		await expect(row("Anna").getByRole("button", {name: "Conditions: Anna"})).toBeFocused();
		await expect(labels("Anna")).toHaveText(["Test Wobble"]);
		await row("Shadow").getByRole("button", {name: "Conditions: Shadow"}).click();
		await dialog("Shadow").getByRole("button", {name: "Moss Dizzy", exact: true}).click();
		await page.keyboard.press("Escape");
		await expect(labels("Shadow")).toHaveText(["Test Wobble"]);
		await expect.poll(async () => (await (await page.request.get(`/api/parties/${party.id}/initiative`)).json()).initiative.combatants.map(c => c.conditions)).toEqual([[], ["test wobble|xphb"], ["test wobble|xphb"]]);
	} finally {
		await page.request.delete(`/api/parties/${party.id}`, {headers});
		await page.request.delete(`/api/characters/${character.id}`, {headers});
		await page.request.delete(`/api/homebrew/${homebrew.id}`, {headers});
	}
});

test("initiative: the DM takes steps back, and the value of a player stays", async () => {
	const headers = {"X-Requested-With": "ledger"};
	const {party} = await (await page.request.post("/api/parties", {headers, data: {name: "Second Thoughts", ruleset: "2024"}})).json();
	const {character} = await (await page.request.post("/api/characters", {headers, data: {data: newCharacter({ruleset: "2024", name: "Hasty Hal"})}})).json();
	await page.request.post("/api/parties/join", {headers, data: {partyId: party.id, characterId: character.id}});
	const names = () => page.locator(".init-row .init-row__who b").allTextContents();
	const undo = page.locator(".init-undo");
	const takeBack = async step => {
		await expect(undo).toHaveAccessibleName(`Undo: ${step}`);
		await undo.click();
	};
	try {
		await page.goto(`/#/party/${party.id}/initiative`);
		await expect(undo).toBeDisabled();
		await page.getByRole("button", {name: "Add the party"}).click();
		const own = page.locator(".init-own");
		for (const [name, value] of [["Shadow", "15"], ["Lurker", "8"]]) {
			await own.getByLabel("Name").fill(name);
			await own.getByLabel("Initiative").fill(value);
			await own.getByLabel("HP").fill("20");
			await own.getByRole("button", {name: "Add"}).click();
		}
		await page.getByRole("button", {name: "Start the fight"}).click();
		await page.getByRole("dialog").getByRole("button", {name: "Start without them"}).click();
		await expect.poll(names).toEqual(["Shadow", "Lurker", "Hasty Hal"]);
		const hp = page.getByLabel("Hit points: Shadow");
		await hp.fill("-7");
		await hp.press("Enter");
		await page.getByRole("button", {name: "Remove: Lurker"}).click();
		await page.getByRole("button", {name: /^Next turn/}).click();
		await expect(page.locator(".init-row.current")).toContainText("Hasty Hal");
		await expect(undo).toContainText("Next turn");
		// The player is faster than the undo. The steps stay while the DM looks at another page.
		await expect.poll(async () => (await (await page.request.get(`/api/parties/${party.id}/initiative`)).json()).initiative.turn).toBe(1);
		await page.request.post(`/api/parties/${party.id}/initiative/submit`, {headers, data: {characterId: character.id, value: 18}});
		await expect.poll(names).toEqual(["Hasty Hal", "Shadow"]);
		await partyPage("Notes").click();
		await partyPage("Initiative").click();
		await takeBack("Next turn");
		await expect(page.locator(".init-row.current")).toContainText("Shadow");
		await takeBack("Lurker: removed");
		await expect.poll(names).toEqual(["Hasty Hal", "Shadow", "Lurker"]);
		await expect(hp).toHaveValue("13");
		await takeBack("Shadow: 7 damage");
		await expect(hp).toHaveValue("20");
		await page.getByRole("button", {name: "End the fight"}).click();
		await page.getByRole("dialog").getByRole("button", {name: "End the fight"}).click();
		await expect.poll(names).toEqual(["Hasty Hal"]);
		await takeBack("End the fight");
		await expect.poll(names).toEqual(["Hasty Hal", "Shadow", "Lurker"]);
		await expect(page.getByLabel("Initiative: Hasty Hal", {exact: true})).toHaveValue("18");
		await expect.poll(async () => (await (await page.request.get(`/api/parties/${party.id}/initiative`)).json()).initiative.combatants.map(c => [c.name, c.init, c.hp])).toEqual([["Hasty Hal", 18, undefined], ["Shadow", 15, 20], ["Lurker", 8, 20]]);
	} finally {
		await page.request.delete(`/api/parties/${party.id}`, {headers});
		await page.request.delete(`/api/characters/${character.id}`, {headers});
	}
});

test("initiative: a change without a connection stays when the DM leaves the page, and a newer one on the server is safe", async () => {
	const headers = {"X-Requested-With": "ledger"};
	const {party} = await (await page.request.post("/api/parties", {headers, data: {name: "Bad Weather", ruleset: "2024"}})).json();
	const url = `/api/parties/${party.id}/initiative`;
	const stored = async () => (await (await page.request.get(url)).json()).initiative;
	const figure = (id, name, init) => ({id, kind: "npc", name, init, hp: 20, hpMax: 20});
	const hp = name => page.getByLabel(`Hit points: ${name}`);
	const damage = async (name, n) => {
		await hp(name).fill(`-${n}`);
		await hp(name).press("Enter");
	};
	const question = page.getByRole("dialog", {name: "Leave the page"});
	const clash = page.getByRole("alert").filter({hasText: "These values also changed on the server"});
	const leave = async () => {
		await partyPage("Notes").click();
		await question.getByRole("button", {name: "Leave the page"}).click();
		await expect(page.locator(".init-bar")).toHaveCount(0);
	};
	try {
		await page.request.put(url, {headers, data: {initiative: {started: true, round: 1, turn: 0, combatants: [figure("shadow-0001", "Shadow", 15), figure("lurker-0001", "Lurker", 8)]}}});
		await page.goto(`/#/party/${party.id}/initiative`);
		// With a connection, nothing asks, also right after a change.
		await damage("Shadow", 1);
		await partyPage("Notes").click();
		await expect(page.locator(".init-bar")).toHaveCount(0);
		await expect(question).toHaveCount(0);
		expect((await stored()).combatants[0].hp).toBe(19);
		await partyPage("Initiative").click();
		await expect(hp("Shadow")).toHaveValue("19");
		// Without one, the page asks. "Cancel" stays here, and the change is still there after the DM left.
		await page.context().setOffline(true);
		await damage("Shadow", 7);
		await partyPage("Notes").click();
		await expect(question).toContainText("not on the server yet");
		await question.getByRole("button", {name: "Cancel"}).click();
		await expect(page).toHaveURL(/\/initiative$/);
		await leave();
		await partyPage("Initiative").click();
		await expect(hp("Shadow")).toHaveValue("12");
		await leave();
		await page.context().setOffline(false);
		await partyPage("Initiative").click();
		await expect(hp("Shadow")).toHaveValue("12");
		await expect.poll(async () => (await stored()).combatants.map(c => c.hp)).toEqual([12, 20]);
		// The same value changes on the server too, for example on the phone of the DM.
		await page.context().setOffline(true);
		await damage("Lurker", 5);
		await expect(page.getByText("The server does not answer.")).toBeVisible();
		await leave();
		const now = await stored();
		await page.request.put(url, {headers, data: {version: now.version, initiative: {...now, combatants: now.combatants.map(c => (c.name === "Lurker" ? {...c, hp: 3} : c))}}});
		await page.context().setOffline(false);
		await partyPage("Initiative").click();
		await expect(clash).toContainText("Lurker");
		await expect(hp("Lurker")).toHaveValue("15");
		await page.waitForTimeout(600);
		expect((await stored()).combatants[1].hp).toBe(3);
		await clash.getByRole("button", {name: "Discard my changes"}).click();
		await expect(hp("Lurker")).toHaveValue("3");
		await expect(clash).toHaveCount(0);
		await partyPage("Notes").click();
		await expect(page.locator(".init-bar")).toHaveCount(0);
	} finally {
		await page.context().setOffline(false);
		await page.request.delete(`/api/parties/${party.id}`, {headers});
	}
});

test("initiative: the name of a monster opens its stat block for the DM", async () => {
	const headers = {"X-Requested-With": "ledger"};
	const monster = {name: "Moss Lurker", source: "HBMoss", size: ["M"], type: "plant", ac: [12], hp: {average: 9, formula: "2d8"}, dex: 12, cr: "1/2", action: [{name: "Moss Slap", entries: ["A test."]}]};
	const json = JSON.stringify({_meta: {sources: [{json: "HBMoss", full: "Book of Moss", abbreviation: "MOSS"}], edition: "one"}, monster: [monster]});
	const {homebrew} = await (await page.request.post("/api/homebrew", {headers, data: {json, name: "Book of Moss"}})).json();
	const {party} = await (await page.request.post("/api/parties", {headers, data: {name: "Moss Walk", ruleset: "2024"}})).json();
	try {
		await page.goto(`/#/party/${party.id}/initiative`);
		await page.getByLabel("Players without a character in the app").fill("Anna");
		await page.getByRole("button", {name: "Add names"}).click();
		const own = page.locator(".init-own");
		await own.getByLabel("Name").fill("Shadow");
		await own.getByRole("button", {name: "Add"}).click();
		for (const [search, name] of [["test gob", "Test Goblin"], ["moss", "Moss Lurker"]]) {
			await page.getByPlaceholder("Search monsters...").fill(search);
			await page.locator("li", {hasText: name}).getByRole("button", {name: "Add"}).click();
		}
		const nameOf = name => page.locator(".init-row__who").getByRole("button", {name, exact: true});
		const dialog = page.getByRole("dialog");
		await expect(page.locator(".init-row")).toHaveCount(4);
		// A player and a monster that the DM typed have no stat block.
		await expect(page.locator(".init-row__who").getByRole("button")).toHaveCount(2);
		await nameOf("Test Goblin").click();
		await expect(dialog.locator(".stats__name")).toContainText("Test Goblin");
		await page.keyboard.press("Escape");
		await expect(dialog).toHaveCount(0);
		await expect(nameOf("Test Goblin")).toBeFocused();
		// Homebrew works too, and with the keyboard.
		await nameOf("Moss Lurker").press("Enter");
		await expect(dialog).toContainText("Moss Slap");
		await dialog.getByRole("button", {name: "Close"}).click();
		await expect(nameOf("Moss Lurker")).toBeFocused();
		// The list keeps a monster that the data does not have any more.
		await expect.poll(async () => (await (await page.request.get(`/api/parties/${party.id}/initiative`)).json()).initiative.combatants.length).toBe(4);
		await page.request.delete(`/api/homebrew/${homebrew.id}`, {headers});
		await expect.poll(async () => (await page.request.get("/api/data/monster?k=moss%20lurker%7Chbmoss")).status()).toBe(404);
		await page.reload();
		await nameOf("Moss Lurker").click();
		await expect(dialog).toContainText("The data has no entry for this monster.");
		await expect(dialog.getByRole("heading", {name: "Moss Lurker"})).toBeVisible();
		await expect(dialog.getByRole("button", {name: "Try again"})).toHaveCount(0);
		await page.keyboard.press("Escape");
		await expect(nameOf("Moss Lurker")).toBeFocused();
		// Without a connection, the monster is not missing. The stat block comes when the connection is back.
		await page.context().setOffline(true);
		await nameOf("Test Goblin").click();
		await expect(dialog.getByRole("alert")).toContainText("The stat block did not load.");
		await expect(dialog.getByRole("heading", {name: "Test Goblin"})).toBeVisible();
		await dialog.getByRole("button", {name: "Try again"}).click();
		await expect(dialog.getByRole("alert")).toContainText("The stat block did not load.");
		await page.context().setOffline(false);
		await dialog.getByRole("button", {name: "Try again"}).click();
		await expect(dialog.locator(".stats__name")).toContainText("Test Goblin");
		await expect(dialog.getByRole("alert")).toHaveCount(0);
		await page.keyboard.press("Escape");
	} finally {
		await page.context().setOffline(false);
		await page.request.delete(`/api/homebrew/${homebrew.id}`, {headers});
		await page.request.delete(`/api/parties/${party.id}`, {headers});
	}
});

test("a roll from an action with a long name is in the log of the party, with a cut label", async () => {
	const headers = {"X-Requested-With": "ledger"};
	const name = "Very long name of an action ".repeat(5).slice(0, 120).trim();
	const {npc} = await (await page.request.post("/api/npcs", {headers, data: {data: {name: "Wordy", ruleset: "2024", action: [{name, entries: ["{@hit 5} to hit."]}]}}})).json();
	const {party} = await (await page.request.post("/api/parties", {headers, data: {name: "Long Words", ruleset: "2024"}})).json();
	try {
		await page.request.put(`/api/parties/${party.id}/initiative`, {headers, data: {initiative: {round: 1, turn: 0, started: false, combatants: [{id: "wordyaaaaaaa", kind: "npc", name: "Wordy", npcId: npc.id}]}}});
		await page.goto(`/#/party/${party.id}/initiative`);
		await page.locator(".init-row__who").getByRole("button", {name: "Wordy", exact: true}).click();
		await page.getByRole("dialog").getByRole("button", {name: "+5", exact: true}).click();
		await expect.poll(async () => (await (await page.request.get(`/api/parties/${party.id}/log`)).json()).log.map(e => e.label)).toEqual([expect.stringMatching(/^Very long name of an action .*…$/)]);
		await page.keyboard.press("Escape");
		// The next test starts with a closed dice log.
		await page.locator(".dice-panel").getByRole("button", {name: "Close"}).click();
	} finally {
		await page.request.delete(`/api/parties/${party.id}`, {headers});
		await page.request.delete(`/api/npcs/${npc.id}`, {headers});
	}
});

test("secret rolls: the switch of the DM, the stat blocks, and the log of the party", async () => {
	const headers = {"X-Requested-With": "ledger"};
	const {party} = await (await page.request.post("/api/parties", {headers, data: {name: "Quiet Dice", ruleset: "2024"}})).json();
	const log = async () => (await (await page.request.get(`/api/parties/${party.id}/log`)).json()).log.map(e => [e.label, e.secret]);
	const panel = page.locator(".dice-panel");
	const rows = page.locator(".roll-log__row");
	const dice = page.locator(".app-nav").getByRole("button", {name: /^Dice/});
	const rollInPanel = async text => {
		await panel.getByPlaceholder("e.g. 2d6+3").fill(text);
		await panel.getByRole("button", {name: "Roll", exact: true}).click();
	};
	try {
		await page.goto(`/#/party/${party.id}`);
		await expect(page.locator(".party-head__name")).toHaveText("Quiet Dice");
		if (!await panel.isVisible()) await dice.click();
		await rollInPanel("1d4+1");
		await expect(rows).toHaveCount(1);
		await panel.getByLabel("Secret").check();
		await expect(panel).toContainText("Only you see your rolls.");
		await rollInPanel("1d4+2");
		await expect(rows.first()).toContainText("Secret (DM only)");
		expect(await log()).toEqual([["1d4+1", false], ["1d4+2", true]]);
		// The switch stays over a reload, and the button of the dice log says it while the panel is closed.
		await page.reload();
		await expect(dice.getByRole("img", {name: "Your rolls are secret"})).toBeVisible();
		await rows.first().getByRole("button", {name: "Show to the players: 1d4+2"}).click();
		await expect(rows.first()).not.toContainText("Secret (DM only)");
		await expect(rows.getByRole("button")).toHaveCount(0);
		expect(await log()).toEqual([["1d4+1", false], ["1d4+2", false]]);

		// A stat block has its own choice. While the switch is on, all rolls are secret.
		await partyPage("Initiative").click();
		await page.getByPlaceholder("Search monsters...").fill("test gob");
		await page.locator("li", {hasText: "Test Goblin"}).getByRole("button", {name: "Add"}).click();
		const openStat = () => page.locator(".init-row__who").getByRole("button", {name: "Test Goblin", exact: true}).click();
		const stat = page.getByRole("dialog");
		await openStat();
		await expect(stat.getByLabel("Secret rolls")).toBeChecked();
		await expect(stat.getByLabel("Secret rolls")).toBeDisabled();
		await page.keyboard.press("Escape");
		if (!await panel.isVisible()) await dice.click();
		await panel.getByLabel("Secret").uncheck();
		await openStat();
		await expect(stat).toContainText("Only you see the rolls from this stat block.");
		await stat.getByRole("button", {name: "+4"}).click();
		await expect.poll(async () => (await log()).at(-1)).toEqual(["Test Blade", true]);
		await stat.getByLabel("Secret rolls").uncheck();
		await expect(stat).toContainText("The players see the rolls from this stat block.");
		await stat.getByRole("button", {name: "1d6 + 2"}).click();
		await expect.poll(log).toHaveLength(4);
		expect((await log()).at(-1)).toEqual(["Test Blade", false]);
		await page.keyboard.press("Escape");
		// The choice stays in this browser, also for the planner of encounters.
		await page.reload();
		await openStat();
		await expect(stat.getByLabel("Secret rolls")).not.toBeChecked();
		await stat.getByLabel("Secret rolls").check();
		// On a phone, the short message says it.
		await page.setViewportSize({width: 390, height: 844});
		await stat.getByRole("button", {name: "+4"}).click();
		await expect(page.locator(".toast").last()).toContainText(/Test Blade: \d+ \(secret\)/);
		await page.keyboard.press("Escape");
	} finally {
		await page.setViewportSize({width: 1280, height: 720});
		await page.request.delete(`/api/parties/${party.id}`, {headers});
	}
});

test("initiative: the end of a fight becomes a hidden note, and only on a click", async () => {
	const headers = {"X-Requested-With": "ledger"};
	const {party} = await (await page.request.post("/api/parties", {headers, data: {name: "Long Night", ruleset: "2024"}})).json();
	const row = name => page.locator(".init-row", {hasText: name});
	const dialog = page.getByRole("dialog", {name: "End the fight"});
	const notes = async () => (await (await page.request.get(`/api/parties/${party.id}/notes`)).json()).notes;
	try {
		await page.goto(`/#/party/${party.id}/initiative`);
		await page.getByLabel("Players without a character in the app").fill("Anna");
		await page.getByRole("button", {name: "Add names"}).click();
		const own = page.locator(".init-own");
		for (const [name, hp] of [["Brute", "20"], ["Scout", "20"], ["Shade", ""]]) {
			await own.getByLabel("Name").fill(name);
			await own.getByLabel("HP").fill(hp);
			await own.getByRole("button", {name: "Add"}).click();
			await expect(row(name)).toBeVisible();
		}
		await row("Shade").getByRole("button", {name: "Hide from the players: Shade"}).click();
		await page.getByRole("button", {name: "Start the fight"}).click();
		await page.getByRole("button", {name: "Start without them"}).click();
		await row("Brute").getByLabel("Hit points: Brute").fill("0");
		await page.keyboard.press("Enter");
		await row("Scout").getByRole("button", {name: "Remove: Scout"}).click();
		await page.getByRole("button", {name: "End the fight"}).click();
		await dialog.getByRole("button", {name: "Cancel"}).click();
		await expect(row("Brute")).toBeVisible();
		await page.getByRole("button", {name: "End the fight"}).click();
		await dialog.getByRole("button", {name: "Save as a note"}).click();
		await expect(page.getByLabel("Text")).toHaveValue("Rounds: 1\n\nCharacters:\n- Anna\n\nMonsters:\n- Brute: defeated\n- Shade: not defeated (hidden from the players)\n- Scout: removed");
		await expect(page.getByRole("checkbox")).not.toBeChecked();
		// The app keeps nothing before the DM saves it.
		expect(await notes()).toEqual([]);
		await page.getByLabel("Title").fill("The long night");
		await page.getByRole("button", {name: "Add note"}).click();
		await expect(page.locator(".party-note")).toContainText("Brute: defeated");
		expect((await notes()).map(n => [n.title, n.visible])).toEqual([["The long night", false]]);
		await expect(page.getByLabel("Text")).toBeHidden();
		// A fight without a note.
		await partyPage("Initiative").click();
		await expect(page.locator(".init-row")).toHaveCount(1);
		await page.getByRole("button", {name: "Start the fight"}).click();
		await page.getByRole("button", {name: "Start without them"}).click();
		await page.getByRole("button", {name: "End the fight"}).click();
		await dialog.getByRole("button", {name: "End the fight"}).click();
		await partyPage("Notes").click();
		await expect(page.locator(".party-note")).toHaveCount(1);
		await expect(page.getByLabel("Text")).toBeHidden();
	} finally {
		await page.request.delete(`/api/parties/${party.id}`, {headers});
	}
});
