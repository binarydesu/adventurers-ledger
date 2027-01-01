// A party between two browsers over a direct connection: the game master in one, a player in the other.
import {readFile} from "node:fs/promises";
import {test, expect} from "@playwright/test";

test.describe.configure({mode: "serial"});

let gm;
let player;
let link;
test.beforeAll(async ({browser}) => {
	const open = async () => {
		const page = await (await browser.newContext()).newPage();
		page.on("pageerror", e => {
			throw e;
		});
		return page;
	};
	[gm, player] = [await open(), await open()];
});

async function quickBuild (page, name, {fresh = true} = {}) {
	if (fresh) await page.goto("/ledger.html#/new");
	await page.locator("button.method", {hasText: "Quick build"}).click();
	await page.selectOption("select[aria-label='Class']", {label: "Fighter (TST)"});
	await page.selectOption("select[aria-label='Species']", {label: "Testling (TST)"});
	await page.selectOption("select[aria-label='Background']", {label: "Sentinel (TST)"});
	await page.fill("#nc-name", name);
	await page.fill("#nc-level", "5");
	await page.getByRole("button", {name: "Create", exact: true}).click();
	await expect(page.locator(".sheet-name")).toHaveText(name);
}
const setHp = async (page, value) => {
	const cur = page.getByLabel("Current", {exact: true});
	await cur.fill(value);
	await cur.press("Enter");
};

const partyPage = (page, name) => page.locator(".party-nav").getByRole("link", {name: new RegExp(`^${name}`)});

test("the game master makes a party and opens the table", async () => {
	await gm.goto("/ledger.html#/parties");
	await expect(gm.locator("#player-name")).toHaveValue("");
	await gm.fill("#pc-name", "The Testers");
	await gm.getByRole("button", {name: "Create party"}).click();
	await expect(gm.getByText("Enter the name that the others see.")).toBeVisible();
	await expect(gm.locator("#player-name")).toBeFocused();
	await gm.fill("#player-name", "Mira");
	await gm.getByRole("button", {name: "Create party"}).click();
	await expect(gm.locator(".party-head__name")).toHaveText("The Testers");
	await expect(gm.locator(".party-facts")).toContainText("Allowed books: 3");
	await expect(gm.getByTestId("table")).toContainText("The table is closed.");
	await expect(gm.getByText("Invite code")).toHaveCount(0);
	await gm.getByRole("button", {name: "Open the table"}).click();
	await expect(gm.getByTestId("table")).toContainText("The table is open. Players connected: 0");
	link = await gm.getByLabel("Invite link").inputValue();
	expect(link).toMatch(/\/ledger\.html#\/join\/[A-Z2-7]{26}\.[A-Z2-7]{26}\?p=[A-Za-z0-9_-]+$/);
});

test("the buttons of the party have their final place from the first moment", async () => {
	const party = gm.url();
	await gm.goto("/ledger.html#/parties");
	await expect(gm.locator("#player-name")).toBeVisible();
	await gm.evaluate(() => {
		window.places = [];
		new MutationObserver(() => {
			const bar = document.querySelector(".party-bar");
			if (bar) window.places.push(Math.round(bar.offsetTop));
		}).observe(document.body, {childList: true, subtree: true});
	});
	for (let i = 0; i < 3; i++) {
		await gm.goto(party);
		await expect(gm.getByTestId("table")).toContainText("The table is open.");
		await gm.goto("/ledger.html#/parties");
		await expect(gm.locator("#player-name")).toBeVisible();
	}
	await gm.goto(party);
	const places = await gm.evaluate(() => window.places);
	expect(places.length).toBeGreaterThan(0);
	expect([...new Set(places)]).toHaveLength(1);
});

test("the player joins with the link, and makes the character on the way", async () => {
	await player.goto(link);
	await expect(player.getByTestId("invite-line")).toHaveText(/^\S.* invites you to the party The Testers\. 2024 rules, \d+ books\.$/);
	await player.getByRole("link", {name: "New character for this party"}).click();
	// The party allows only the core books. This player wants another one, and joins later.
	await expect(player.getByTestId("invited")).toContainText("The new character joins the party \"The Testers\" right away.");
	await player.selectOption("#nc-party", "");
	await quickBuild(player, "Ser Remote", {fresh: false});
	await player.goto("/ledger.html#/parties");
	await expect(player.locator("#pj-code")).toHaveValue(link.split("/join/")[1]);
	// The only character in no party is selected already.
	await expect(player.locator("#pj-char")).not.toHaveValue("");
	await expect(player.getByRole("link", {name: "New character for this party"})).toBeVisible();
	await player.getByRole("button", {name: "Join party"}).click();
	await expect(player.getByText("Enter the name that the others see.")).toBeVisible();
	await player.fill("#player-name", "Paul");
	await player.getByRole("button", {name: "Join party"}).click();
	// The party allows only the core books, and the subclass is from another one.
	const dialog = player.getByRole("dialog");
	await expect(dialog).toContainText("The Testers does not allow some parts of this character");
	await expect(dialog).toContainText("(TST)");
	await dialog.getByRole("button", {name: "Stay in the party"}).click();
	await expect(player.locator(".party-head__name")).toHaveText("The Testers");
	await expect(player.locator(".party-facts")).toContainText("DM: Mira");
	await expect(player.locator(".party-head .live-dot")).toHaveText("Live");
	await expect(gm.getByTestId("table")).toContainText("Players connected: 1");
	await expect(gm.getByText("Ser Remote").first()).toBeVisible();
	await expect(gm.locator(".crew-row")).toContainText("Connected");
	await expect(player.getByTestId("table")).toHaveCount(0);

	// Who opens the link again is in the party already.
	await player.goto("/ledger.html#/");
	await player.goto(link);
	await expect(player.locator(".party-head__name")).toHaveText("The Testers");
	await player.goto("/ledger.html#/");
	await player.locator(".card__name").click();
	const off = player.getByTestId("blocked-parts");
	await off.getByRole("button", {name: "Details"}).click();
	await expect(off).toContainText("(TST)");
	// The DM sees the values without these parts.
	await expect(gm.locator(".crew-hp__text")).toContainText((await player.locator(".hp-max").textContent()).replace(/\s/g, ""));
});

test("hit points, rolls and coins go both ways", async () => {
	await player.goto("/ledger.html#/");
	await player.locator(".card__name").click();
	await setHp(player, "11");
	await gm.goto(`/ledger.html#/c/${player.url().split("/c/")[1]}`);
	await expect(gm.locator(".sheet-name")).toHaveText("Ser Remote");
	await expect(gm.getByLabel("Current", {exact: true})).toHaveValue("11");
	await setHp(gm, "7");
	await expect(player.getByLabel("Current", {exact: true})).toHaveValue("7");

	await player.goto("/ledger.html#/parties");
	await player.locator(".party-cards .card__name a").click();
	const partyUrl = player.url().split("#")[1];
	await gm.goto(`/ledger.html#${partyUrl}`);
	await partyPage(gm, "Treasury").click();
	await expect(gm.getByTestId("treasury-gp")).toHaveText("0");
	await expect(gm.getByText("No rolls yet")).toBeHidden();
	await expect(gm.getByText("No prepared loot yet")).toBeHidden();
	// The line of the table and the facts are on every page. The link is there after a click.
	await expect(gm.getByTestId("table")).toContainText("The table is open. Players connected: 1");
	await partyPage(gm, "Settings").click();
	await expect(gm.locator(".party-facts")).toContainText("Allowed books: 3");
	await expect(gm.getByTestId("table")).toBeVisible();
	const invite = gm.getByRole("button", {name: "Invite link"});
	await expect(gm.getByLabel("Invite link")).toBeHidden();
	await invite.click();
	await expect(gm.getByLabel("Invite link")).toBeVisible();
	await invite.click();
	// The settings keep what the DM typed while another page is open.
	await gm.fill("#ps-name", "The New Testers");
	await partyPage(gm, "Group").click();
	await expect(gm.locator("#ps-name")).toBeHidden();
	await partyPage(gm, "Settings").click();
	await expect(gm.locator("#ps-name")).toHaveValue("The New Testers");
	await gm.fill("#ps-name", "The Testers");
	await partyPage(gm, "Group").click();
});

test("the DM reads the stat block of a monster in the initiative, and the player sees only the name", async () => {
	await partyPage(gm, "Initiative").click();
	await partyPage(player, "Initiative").click();
	await gm.getByPlaceholder("Search monsters...").fill("test gob");
	await gm.locator("li", {hasText: "Test Goblin"}).getByRole("button", {name: "Add"}).click();
	await gm.locator(".init-row__who").getByRole("button", {name: "Test Goblin", exact: true}).click();
	await expect(gm.getByRole("dialog").locator(".stats__name")).toContainText("Test Goblin");
	await gm.getByRole("dialog").getByRole("button", {name: "+4"}).click();
	await expect(gm.locator(".toast")).toContainText(/Test Blade: \d+ \(secret\)/);
	await gm.keyboard.press("Escape");
	await expect(gm.getByRole("dialog")).toHaveCount(0);
	await expect(player.locator(".init-row", {hasText: "Test Goblin"})).toBeVisible();
	await expect(player.locator(".init-row").getByRole("button")).toHaveCount(0);
	// A condition shows for the player at once, with its rule. It goes when the DM hides the monster.
	await gm.getByRole("button", {name: "Conditions: Test Goblin"}).click();
	await gm.getByRole("dialog").getByRole("button", {name: "Test Wobble", exact: true}).click();
	await gm.keyboard.press("Escape");
	await player.locator(".init-row").getByRole("button", {name: "Test Wobble"}).click();
	await expect(player.getByRole("dialog")).toContainText("A test condition of the new rules.");
	await player.keyboard.press("Escape");
	// A mark for a weapon mastery too, with the attacker. The DM can take it back.
	await gm.getByRole("button", {name: "Conditions: Test Goblin"}).click();
	const mark = gm.getByRole("dialog").getByRole("button", {name: "Test Mark", exact: true});
	await mark.click();
	const label = player.locator(".init-row").getByRole("button", {name: /^Test Mark/});
	await expect(label).toHaveText("Test Mark until the end of the attacker's next turn");
	await label.click();
	await expect(player.getByRole("dialog")).toContainText("Test mastery Mark.");
	await player.keyboard.press("Escape");
	await mark.click();
	await expect(label).toHaveCount(0);
	await gm.keyboard.press("Escape");
	await gm.getByRole("button", {name: "Hide from the players: Test Goblin"}).click();
	await expect(player.locator(".init-row")).toHaveCount(0);
	await partyPage(gm, "Group").click();
	await partyPage(player, "Group").click();
	// The roll from the stat block is secret until the DM shows it.
	await expect(gm.locator(".roll-log__row").first()).toContainText("Test Blade");
	await expect(player.locator(".roll-log")).toBeVisible();
	await expect(player.locator("body")).not.toContainText("Test Blade");
	await gm.locator(".roll-log__row").first().getByRole("button", {name: "Show to the players: Test Blade"}).click();
	await expect(player.locator(".roll-log__row").first()).toContainText("Test Blade");
	await expect(player.getByRole("button", {name: /Show to the players/})).toHaveCount(0);
});

test("the DM runs an NPC in the initiative, and the player sees only its name for the players", async () => {
	await partyPage(gm, "Prepare").click();
	const npcs = gm.getByRole("region", {name: "NPCs", exact: true});
	await npcs.getByRole("button", {name: "New NPC"}).click();
	await npcs.getByRole("button", {name: "From a monster"}).click();
	await gm.getByRole("dialog").getByPlaceholder("Search monsters...").fill("test gob");
	await gm.getByRole("dialog").locator("tr", {hasText: "Test Goblin"}).getByRole("button", {name: "Copy"}).click();
	const form = gm.locator(".modal--npc");
	await form.getByLabel("Name", {exact: true}).fill("Snik the Spy");
	await form.getByLabel("Name for players").fill("Ragged beggar");
	await form.getByRole("button", {name: "Save", exact: true}).click();
	await expect(form.getByText("Saved", {exact: true})).toBeVisible();
	await gm.keyboard.press("Escape");
	await partyPage(gm, "Initiative").click();
	await partyPage(player, "Initiative").click();
	await gm.getByPlaceholder("Search monsters...").fill("snik");
	await gm.locator(".init-add li", {hasText: "Snik the Spy"}).getByRole("button", {name: "Add"}).click();
	const beggar = player.locator(".init-row", {hasText: "Ragged beggar"});
	await expect(beggar).toBeVisible();
	await expect(player.locator("body")).not.toContainText("Snik");
	await expect(player.locator(".init-row").getByRole("button")).toHaveCount(0);
	await gm.getByRole("button", {name: "Show the real name: Snik the Spy"}).click();
	await expect(player.locator(".init-row", {hasText: "Snik the Spy"})).toBeVisible();
	await gm.getByRole("button", {name: "Hide the real name again: Snik the Spy"}).click();
	await expect(beggar).toBeVisible();
	await gm.locator(".init-row").getByRole("button", {name: "Snik the Spy", exact: true}).click();
	await expect(gm.getByRole("dialog").locator(".stats")).toContainText("Test Blade");
	await gm.keyboard.press("Escape");
	await gm.getByRole("button", {name: "Remove: Snik the Spy"}).click();
	await expect(beggar).toHaveCount(0);
	for (const p of [gm, player]) await partyPage(p, "Group").click();
});

test("the DM shares a sidekick, and the player changes its hit points", async () => {
	const group = gm.url();
	const partyId = group.split("#/party/")[1];
	const npc = {
		name: "Otto the Smuggler", playersName: "Quiet guide", note: "He sells the map", ac: [13], hp: {average: 20}, own: ["hp"], action: [{name: "Smuggler's Knife", entries: ["{@damage 1d6}"]}],
		sidekick: {class: {key: "guide|x", name: "Guide"}, levels: [{hp: null}], parties: [{id: partyId}]},
	};
	const now = new Date().toISOString();
	await gm.goto("/ledger.html#/");
	await gm.getByTestId("local-backup").locator("input[type=file]").setInputFiles({name: "npcs.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({app: "adventurers-ledger", kind: "backup", characters: [], parties: [], npcs: [{id: "ottothesmuggler1", createdAt: now, updatedAt: now, data: npc}]}))});
	await expect(gm.getByText("0 added, 0 updated, 0 kept as they are.").first()).toBeVisible();
	await gm.goto(group);
	const cards = p => p.getByRole("region", {name: "Sidekicks"});
	await expect(cards(gm)).toContainText("Name for players: Quiet guide");
	await expect(cards(player)).toHaveCount(0);
	const share = gm.getByLabel("Shared with: Otto the Smuggler");
	await share.selectOption("All players");
	await expect(cards(player)).toContainText("Quiet guide");
	const [mine, theirs] = [player, gm].map(p => cards(p).getByRole("textbox"));
	await mine.fill("-7");
	await mine.press("Enter");
	for (const field of [mine, theirs]) await expect(field).toHaveValue("13");
	await cards(player).getByRole("button", {name: "Quiet guide: stat block"}).click();
	await expect(player.getByRole("dialog")).toContainText("Quiet guide's Knife");
	await expect(player.locator("body")).not.toContainText(/Otto|Smuggler|sells the map/);
	await player.keyboard.press("Escape");
	// In the fight, the hit points are the ones of the card.
	await partyPage(gm, "Initiative").click();
	await partyPage(player, "Initiative").click();
	await gm.getByPlaceholder("Search monsters...").fill("otto");
	await gm.locator(".init-add li", {hasText: "Otto the Smuggler"}).getByRole("button", {name: "Add"}).click();
	const seen = player.locator(".init-row", {hasText: "Quiet guide"});
	await expect(seen).toContainText("HP 13/20");
	await gm.locator(".init-row", {hasText: "Otto"}).getByRole("button", {name: "Take damage: Otto the Smuggler"}).click();
	await expect(seen).toContainText("HP 12/20");
	await expect(player.locator("body")).not.toContainText(/Otto|Smuggler/);
	await gm.getByRole("button", {name: "Remove: Otto the Smuggler"}).click();
	await expect(seen).toHaveCount(0);
	for (const p of [gm, player]) await partyPage(p, "Group").click();
	await expect(mine).toHaveValue("12");
	await share.selectOption("Nobody");
	await expect(cards(player)).toHaveCount(0);
	// The DM deletes the sidekick while it is shared.
	await share.selectOption("All players");
	await expect(cards(player)).toHaveCount(1);
	await partyPage(gm, "Prepare").click();
	await gm.getByRole("button", {name: "Delete Otto the Smuggler"}).click();
	await gm.getByRole("dialog").getByRole("button", {name: "Delete"}).click();
	await expect(cards(player)).toHaveCount(0);
	await partyPage(gm, "Group").click();
	await expect(cards(gm)).toHaveCount(0);
});

test("the own turn clears the switches of the player, and a clock of the DM shows and moves at the player", async () => {
	const group = player.url();
	await player.goto("/ledger.html#/");
	await player.locator(".card__name").click();
	const used = player.locator(".actions-used").getByRole("button", {pressed: true});
	await player.locator(".actions-used").getByRole("button", {name: "Reaction"}).click();
	await expect(used).toHaveCount(1);
	// The goblin is in the list already. The character comes in, and the fight starts with its turn.
	await partyPage(gm, "Initiative").click();
	await gm.getByRole("button", {name: "Add the party"}).click();
	const value = name => gm.getByLabel(`Initiative: ${name}`, {exact: true});
	for (const [name, init] of [["Ser Remote", "20"], ["Test Goblin", "5"]]) {
		await value(name).fill(init);
		await value(name).press("Enter");
	}
	await gm.getByRole("button", {name: "Start the fight"}).click();
	await expect(used).toHaveCount(0);

	await player.goto(group);
	await partyPage(gm, "Notes").click();
	const clocks = gm.getByRole("region", {name: "Clocks"});
	await clocks.getByLabel("Name of the clock").fill("The ritual");
	await clocks.getByRole("button", {name: "Add clock"}).click();
	await clocks.getByRole("button", {name: "One step more: The ritual"}).click();
	await expect(clocks).toContainText("1 of 6");
	const shown = player.getByRole("list", {name: "Clocks"});
	await expect(shown).toHaveCount(0);
	await clocks.getByRole("button", {name: "Show to players: The ritual"}).click();
	await expect(shown).toHaveText("The ritual1 of 6");
	await clocks.getByRole("button", {name: "One step more: The ritual"}).click();
	await expect(shown).toHaveText("The ritual2 of 6");
	await clocks.getByRole("button", {name: "Hide from players: The ritual"}).click();
	await expect(shown).toHaveCount(0);
	await partyPage(gm, "Group").click();
});

test("the DM rolls on an own table, and the player sees the result only when the DM shows it", async () => {
	await partyPage(gm, "Prepare").click();
	const box = gm.getByRole("region", {name: "Roll tables"});
	await box.getByRole("button", {name: "New roll table"}).click();
	const form = gm.getByRole("dialog");
	await form.getByLabel("Name").fill("Rumors");
	await form.getByLabel("Results").fill("The well is dry\nThe well is dry");
	await form.getByRole("button", {name: "Save"}).click();
	await box.getByRole("button", {name: "Roll d2: Rumors"}).click();
	await expect(box.locator(".rtab__result")).toContainText("The well is dry");
	await expect(player.locator("body")).not.toContainText("The well is dry");
	await box.getByRole("button", {name: "Show to the players: Rumors"}).click();
	await expect(player.locator(".roll-log__row").first()).toContainText("The well is dry");
	await partyPage(gm, "Group").click();
});

test("after a reload the table opens again, and the player comes back", async () => {
	await gm.reload();
	await expect(gm.getByTestId("table")).toContainText("The table is open");
	await expect(player.locator(".party-head .live-dot")).toHaveText("Live", {timeout: 20_000});
	await expect(gm.getByTestId("table")).toContainText("Players connected: 1", {timeout: 20_000});
});

test("a closed table says so, and the player can leave without it", async () => {
	await gm.getByRole("button", {name: "Close the table"}).click();
	await expect(gm.getByTestId("table")).toContainText("The table is closed");
	await expect(player.getByTestId("table")).toContainText("The table of the DM is not open now");
	await expect(player.locator(".party-head .live-dot")).toHaveText("Table closed");
	await partyPage(player, "Treasury").click();
	await expect(player.getByRole("button", {name: "All coins"})).toBeDisabled();
	await player.getByRole("button", {name: /^Dice/}).first().click();
	await expect(player.getByText("The table is closed. Only you see your rolls.")).toBeVisible();
	await partyPage(player, "Initiative").click();
	await expect(player.getByTestId("table")).toContainText("The table of the DM is not open now");
	await player.locator(".init-mine-fold summary").click(); // folded, because the fight runs and the player has a value
	await expect(player.getByRole("button", {name: /Roll in the app/})).toBeDisabled();
	await player.goBack();
	await player.reload();
	await expect(player.locator(".party-head__name")).toHaveText("The Testers");
	await partyPage(player, "Group").click();
	await player.getByRole("button", {name: "More", exact: true}).click();
	await player.getByRole("button", {name: "Leave party"}).click();
	await player.getByRole("dialog").getByRole("button", {name: "Leave party"}).click();
	await expect(player.getByText("You are in no party yet.")).toBeVisible();
});

test("a character that a player makes after the link joins the party right away", async ({browser}) => {
	await gm.getByRole("button", {name: "Open the table"}).click();
	await expect(gm.getByTestId("table")).toContainText("The table is open");
	const page = await (await browser.newContext({viewport: {width: 390, height: 800}})).newPage();
	await page.goto(link);
	await page.getByRole("link", {name: "New character"}).click();
	await expect(page.getByTestId("invited")).toContainText("The new character joins the party \"The Testers\" right away.");
	await expect(page.locator("#nc-party")).toHaveValue("invite");
	await expect(page.locator("#nc-rules")).toBeDisabled();
	expect(await page.evaluate(() => document.scrollingElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
	await page.fill("#nc-name", "Newcomer");
	await page.getByRole("button", {name: "Create", exact: true}).click();
	await expect(page.getByText("Enter the name that the others see.")).toBeVisible();
	await page.fill("#player-name", "Nora");
	await page.getByRole("button", {name: "Create", exact: true}).click();
	await expect(page).toHaveURL(/\/build\/class$/, {timeout: 25_000}); // the app tries a second connection after 6 seconds
	await expect(gm.locator(".crew-row", {hasText: "Newcomer"})).toContainText("Connected");
	// The invite waits no longer.
	await page.goto("/ledger.html#/new");
	await expect(page.locator("#nc-party")).toHaveValue("");
	await expect(page.getByTestId("invited")).toHaveCount(0);
	await page.context().close();

	// The DM saves the character, for a player who loses it.
	const row = gm.locator(".crew-row", {hasText: "Newcomer"});
	const files = [];
	gm.on("download", file => files.push(file));
	await gm.getByRole("button", {name: "More", exact: true}).click();
	await gm.getByRole("button", {name: "Save all characters"}).click();
	// The app keeps the space in the name. The WebKit of the tests reports it as "_".
	await expect.poll(() => files.map(f => f.suggestedFilename().replace("Ser_Remote", "Ser Remote"))).toEqual(["Ser Remote.json", "Newcomer.json"]);
	const saved = JSON.parse(await readFile(await files[1].path(), "utf8"));
	expect([saved.app, saved.data.name]).toEqual(["adventurers-ledger", "Newcomer"]);
	await row.getByRole("button", {name: /More/}).click();
	const second = gm.waitForEvent("download");
	await row.getByRole("button", {name: "Save as a file"}).click();
	expect((await second).suggestedFilename()).toBe("Newcomer.json");
});

test("a player that the DM removes gets a message", async () => {
	await player.goto(link);
	await player.selectOption("#pj-char", {index: 1});
	await player.getByRole("button", {name: "Join party"}).click();
	await player.getByRole("button", {name: "Stay in the party"}).click();
	await expect(player.locator(".party-head__name")).toHaveText("The Testers");
	const row = gm.locator(".crew-row", {hasText: "Ser Remote"});
	await expect(row).toContainText("Connected");
	await row.getByRole("button", {name: /More/}).click();
	await row.getByRole("button", {name: "Remove from party"}).click();
	await gm.getByRole("dialog").getByRole("button", {name: "Remove from party"}).click();
	await expect(player.getByText("You are no longer in the party The Testers.")).toBeVisible();
	await expect(player.getByText("You are in no party yet.")).toBeVisible();
});

test("the DM moves to another browser: the player reads what to do, and comes back", async ({browser}, testInfo) => {
	await player.goto(link);
	await player.selectOption("#pj-char", {index: 1});
	await player.getByRole("button", {name: "Join party"}).click();
	await player.getByRole("button", {name: "Stay in the party"}).click();
	await expect(player.locator(".party-head__name")).toHaveText("The Testers");
	await gm.goto("/ledger.html#/");
	const download = gm.waitForEvent("download");
	await gm.getByTestId("local-backup").getByRole("button", {name: "Save all to a file"}).click();
	const file = testInfo.outputPath("all.json"); // the download goes with its context
	await (await download).saveAs(file);
	await gm.context().close();

	const next = await (await browser.newContext()).newPage();
	await next.goto("/ledger.html#/");
	await next.getByTestId("local-backup").locator("input[type=file]").setInputFiles(file);
	await expect(next.getByText("Parties: 1 added, 0 updated, 0 kept as they are.")).toBeVisible();
	await next.goto("/ledger.html#/parties");
	await next.locator(".party-cards .card__name a", {hasText: "The Testers"}).click();
	await next.getByRole("button", {name: "Open the table"}).click();
	await expect(next.getByTestId("table")).toContainText("The table is open");
	await next.getByRole("button", {name: "Invite link"}).click();
	const moved = await next.getByLabel("Invite link").inputValue();
	expect(moved).not.toBe(link);

	await player.goto(moved);
	// Each connection of the first two seconds fails, and with it the first question. The page asks again, and the player does nothing.
	await player.addInitScript(() => {
		const {setLocalDescription} = RTCPeerConnection.prototype;
		const start = performance.now();
		RTCPeerConnection.prototype.setLocalDescription = async function (...args) {
			if (performance.now() - start < 2000) throw new DOMException("No identity", "OperationError");
			return setLocalDescription.apply(this, args);
		};
	});
	await player.reload(); // a new start, as after some days: no line to the old table is left
	const notice = player.getByTestId("older-link");
	await expect(notice).toContainText("Leave party", {timeout: 15_000});
	await notice.getByRole("link", {name: "Open The Testers"}).click();
	await player.getByRole("button", {name: "More", exact: true}).click();
	await player.getByRole("button", {name: "Leave party"}).click();
	await player.getByRole("dialog").getByRole("button", {name: "Leave party"}).click();
	await expect(player.getByText("You are in no party yet.")).toBeVisible();
	await player.goto(moved);
	await expect(notice).toHaveCount(0);
	await player.selectOption("#pj-char", {index: 1});
	await player.getByRole("button", {name: "Join party"}).click();
	await player.getByRole("button", {name: "Stay in the party"}).click();
	await expect(player.locator(".party-head__name")).toHaveText("The Testers");
	await expect(next.locator(".crew-row", {hasText: "Ser Remote"})).toContainText("Connected");
	await next.context().close();
});
