// The variants of the rules that a party can choose.
import {expect, test} from "@playwright/test";
import {flow, page, priestCharacter, saved} from "../helpers/flows.mjs";

flow();

// The tests of the variants share one party, because an account can make only ten of them in an hour. The last test deletes it.
let sharedParty = null;

async function variantParty (name) {
	const headers = {"X-Requested-With": "ledger"};
	const res = sharedParty
		? await page.request.put(`/api/parties/${sharedParty.id}`, {headers, data: {name, variants: null}})
		: await page.request.post("/api/parties", {headers, data: {name, ruleset: "2024"}});
	({party: sharedParty} = await res.json());
	expect(sharedParty.members).toEqual([]);
	return sharedParty;
}

test("party settings: the DM chooses a variant of the rules, and every sheet of the party follows", async () => {
	const headers = {"X-Requested-With": "ledger"};
	const call = async (method, path, data) => (await page.request[method](`/api${path}`, {headers, data})).json();
	const skill = [["Old Lore", "int"], ["Riddle", "int"], ["Explore", "wis"], ["Hunting", "wis"], ["Travel", "wis"]].map(([name, ability]) => ({name, source: "TLotRR", ability, entries: ["x"]}));
	const {homebrew} = await call("post", "/homebrew", {name: "Ring Test", json: JSON.stringify({_meta: {sources: [{json: "TLotRR", abbreviation: "RT", full: "Ring Test"}], edition: "one"}, skill, race: [{name: "Ringfolk", source: "TLotRR", edition: "one", size: ["M"], speed: 30, entries: ["x"]}]})});
	const party = await variantParty("Ring Group");
	const {character} = await call("post", "/characters", {data: {schema: 1, name: "Ring Hero", ruleset: "2024", species: {key: "testling|tst"}, levels: [{class: "fighter|tst", hp: 10}]}});
	await call("post", "/parties/join", {partyId: party.id, characterId: character.id});
	const skills = page.locator(".skill-list li");
	try {
		await expect.poll(async () => (await (await page.request.get("/api/data/compendium")).text()).includes("Old Lore")).toBe(true);
		await page.goto(`/#/c/${character.id}/sheet`);
		await page.reload();
		await expect(page.locator(".sheet-name")).toHaveText("Ring Hero");
		await expect(skills.filter({hasText: "History"})).toBeVisible();
		await expect(skills.filter({hasText: "Old Lore"})).toHaveCount(0);
		await page.goto(`/#/party/${party.id}/settings`);
		await page.getByLabel("Skills", {exact: true}).selectOption({label: "The Lord of the Rings Roleplaying"});
		await page.getByRole("button", {name: "Save", exact: true}).click();
		await expect(page.getByText("Saved").first()).toBeVisible();
		await page.goto(`/#/party/${party.id}`);
		await expect(page.getByTestId("party-variants")).toHaveText("The Lord of the Rings Roleplaying");
		await page.goto(`/#/c/${character.id}/sheet`);
		await expect(skills.filter({hasText: "Old Lore"})).toBeVisible();
		await expect(skills.filter({hasText: "History"})).toHaveCount(0);
	} finally {
		await page.request.delete(`/api/homebrew/${homebrew.id}`, {headers});
		await page.request.delete(`/api/characters/${character.id}`, {headers});
	}
});

test("proficiency dice: the sheet shows the die and rolls it, and the DM sees it for initiative", async () => {
	const headers = {"X-Requested-With": "ledger"};
	const call = async (method, path, data) => (await page.request[method](`/api${path}`, {headers, data})).json();
	const party = await variantParty("Dice Group");
	const levels = Array.from({length: 5}, () => ({class: "fighter|tst", hp: 8}));
	const base = {str: 16, dex: 14, con: 12, int: 10, wis: 8, cha: 10};
	const {character} = await call("post", "/characters", {data: {schema: 1, name: "Dice Hero", ruleset: "2024", species: {key: "testling|tst"}, abilities: {method: "manual", base}, levels, pools: {"extra:feats": ["alert|tst"]}}});
	await call("post", "/parties/join", {partyId: party.id, characterId: character.id});
	const save = page.getByRole("button", {name: /^Strength saving throw/});
	const initiative = page.locator(".stat-strip button", {hasText: "Initiative"});
	try {
		await page.goto(`/#/c/${character.id}/sheet`);
		await page.reload();
		await expect(page.locator(".sheet-name")).toHaveText("Dice Hero");
		await expect(save).toContainText("+6");
		await page.goto(`/#/party/${party.id}/settings`);
		await page.getByLabel("Proficiency bonus", {exact: true}).selectOption({label: "Proficiency dice"});
		// The page loads the party again. This answer has the old values and comes after the live event with the new ones.
		const saved = page.waitForResponse(r => r.request().method() === "PATCH" && r.url().endsWith(`/api/characters/${character.id}`));
		let held = 0;
		await page.route(`**/api/parties/${party.id}`, async route => {
			if (route.request().method() !== "GET") return route.continue();
			const response = await route.fetch();
			await saved;
			await new Promise(done => setTimeout(done, 300));
			await route.fulfill({response});
			held++;
		});
		await page.getByRole("button", {name: "Save", exact: true}).click();
		await expect.poll(() => held).toBeGreaterThan(0);
		await page.unroute(`**/api/parties/${party.id}`);
		// The DM gets the new values without a change of the player.
		await page.goto(`/#/party/${party.id}`);
		await expect(page.locator(".crew-stats")).toContainText("+2+1d6");
		await page.goto(`/#/c/${character.id}/sheet`);
		await expect(save).toContainText("+3+1d6");
		await expect(initiative).toContainText("+2+1d6");
		await expect(page.locator(".stat-strip .stat", {hasText: "Proficiency"})).toContainText("1d6");
		await page.getByRole("button", {name: "Advantage", exact: true}).click();
		const [request] = await Promise.all([page.waitForRequest(r => /\/roll/.test(r.url()) && r.method() === "POST"), save.click()]);
		expect(request.postDataJSON()).toMatchObject({expression: "1d20+3+1d6", mode: "advantage"});
		await page.goto(`/#/party/${party.id}`);
		await expect(page.locator(".roll-log")).toContainText("1d20+3+1d6 · advantage");
	} finally {
		await page.request.delete(`/api/characters/${character.id}`, {headers});
	}
});

test("a variant for the rests: the dialog shows the time and the spell slots that return", async () => {
	const headers = {"X-Requested-With": "ledger"};
	const call = async (method, path, data) => (await page.request[method](`/api${path}`, {headers, data})).json();
	const party = await variantParty("Rest Group");
	await call("put", `/parties/${party.id}`, {variants: {rests: "heroic"}});
	const {character} = await call("post", "/characters", {data: {schema: 1, name: "Rest Hero", ruleset: "2024", species: {key: "testling|tst"}, levels: [{class: "wizard|tst", hp: 6}, {class: "wizard|tst", hp: 4}, {class: "wizard|tst", hp: 4}], state: {slotsUsed: [3, 1, 0, 0, 0, 0, 0, 0, 0]}}});
	await call("post", "/parties/join", {partyId: party.id, characterId: character.id});
	const rest = name => page.getByRole("button", {name, exact: true}).first();
	const dialog = page.getByRole("dialog");
	try {
		await page.goto(`/#/c/${character.id}/sheet`);
		await page.reload();
		await expect(page.locator(".sheet-name")).toHaveText("Rest Hero");
		await rest("Short rest").click();
		await expect(page.getByTestId("rest-time")).toHaveText("Epic heroism: a short rest takes 5 minutes.");
		await dialog.getByRole("button", {name: "Cancel"}).click();
		await rest("Long rest").click();
		await expect(page.getByTestId("rest-time")).toContainText("1 hour");
		await expect(page.getByTestId("rest-changes")).toContainText("1st-level spell slots that return: 2");
		await dialog.getByRole("checkbox", {name: /8 hours/}).check();
		await expect(page.getByTestId("rest-changes")).toContainText("1st-level spell slots that return: 3");
		await dialog.getByRole("button", {name: "Cancel"}).click();
		await page.goto(`/#/party/${party.id}`);
		await page.getByRole("button", {name: "Tell the group"}).click();
		await page.getByRole("button", {name: "Long rest (1 hour)"}).click();
		await page.goto(`/#/c/${character.id}/sheet`);
		await expect(page.getByTestId("party-signal")).toContainText("It takes 1 hour.");
		await call("put", `/parties/${party.id}`, {variants: null});
		await page.reload();
		await rest("Long rest").click();
		await expect(page.getByTestId("rest-changes")).toContainText("1st-level spell slots that return: 3");
		await expect(page.getByTestId("rest-time")).toHaveCount(0);
		await dialog.getByRole("button", {name: "Cancel"}).click();
	} finally {
		await page.request.delete(`/api/characters/${character.id}`, {headers});
	}
});

test("party settings: Honor and Sanity are abilities of each character, from the builder to the list of the DM", async () => {
	const headers = {"X-Requested-With": "ledger"};
	const call = async (method, path, data) => (await page.request[method](`/api${path}`, {headers, data})).json();
	const party = await variantParty("Honor Group");
	const base = {str: 15, dex: 13, con: 14, int: 8, wis: 12, cha: 10};
	const {character} = await call("post", "/characters", {data: {schema: 1, name: "Honor Hero", ruleset: "2024", abilities: {method: "standard", base}, species: {key: "testling|tst"}, levels: [{class: "fighter|tst", hp: 10}]}});
	await call("post", "/parties/join", {partyId: party.id, characterId: character.id});
	const card = name => page.locator(".ability-card", {hasText: name});
	const setVariant = async (label, value) => {
		await page.goto(`/#/party/${party.id}/settings`);
		await page.getByLabel(label, {exact: true}).selectOption({label: value});
		const saved = page.waitForResponse(r => r.request().method() === "PATCH" && r.url().includes(character.id));
		await page.getByRole("button", {name: "Save", exact: true}).click();
		expect((await saved).status()).toBe(200);
	};
	try {
		await page.goto(`/#/c/${character.id}/sheet`);
		await page.reload();
		await expect(page.locator(".ability-card")).toHaveCount(6);
		await setVariant("Honor", "Honor score");
		await setVariant("Sanity", "Sanity score");
		// The DM sees the score that counts until the player answers.
		const row = page.locator(".crew-row", {hasText: "Honor Hero"});
		await page.goto(`/#/party/${party.id}`);
		await expect(row).toContainText(/HON\s*11/i);
		await expect(row).toContainText(/SAN\s*11/i);

		await page.goto(`/#/c/${character.id}/build/abilities`);
		await expect(page.getByText("New in your party: Honor, Sanity.")).toBeVisible();
		await page.getByRole("button", {name: "Keep 11 for Honor"}).click();
		await expect(page.getByText("New in your party: Sanity.")).toBeVisible();
		await page.getByRole("combobox", {name: "Sanity"}).selectOption("15");
		await expect(page.getByText(/New in your party/)).toHaveCount(0);
		await expect(page.getByRole("combobox", {name: "Strength"})).toHaveValue("11");

		await page.goto(`/#/c/${character.id}/sheet`);
		await expect(page.locator(".ability-card")).toHaveCount(8);
		await expect(card("Sanity")).toContainText("15");
		await page.getByRole("button", {name: "Advantage", exact: true}).click();
		await card("Sanity").getByTitle(/ability check/i).click();
		await expect(page.getByText(/Sanity check/).first()).toBeVisible();
		await card("Honor").locator(".ability-save").click();
		await expect(page.getByText(/Honor save/i).first()).toBeVisible();
		await page.getByRole("button", {name: "Sanity - 1"}).click();
		await expect(card("Sanity")).toContainText("14");
		await expect(card("Sanity").getByRole("group")).toContainText("−1");
		await expect.poll(async () => (await call("get", `/characters/${character.id}`)).character.data.state.scoreChange).toEqual({san: -1});

		// Without Honor, its score stays in the document. Later the DM takes it back in.
		await setVariant("Honor", "None - the standard rules");
		await page.goto(`/#/c/${character.id}/sheet`);
		await expect(page.locator(".ability-card")).toHaveCount(7);
		expect((await call("get", `/characters/${character.id}`)).character.data.abilities.more).toEqual({hon: 11, san: 15});
	} finally {
		await page.request.delete(`/api/characters/${character.id}`, {headers});
	}
});

test("party settings: with spell points, a cast spends points, and without them the spell slots are back", async () => {
	const headers = {"X-Requested-With": "ledger"};
	const call = async (method, path, data) => (await page.request[method](`/api${path}`, {headers, data})).json();
	const party = await variantParty("Points Group");
	const priest = priestCharacter("Points Priest");
	const {character} = await call("post", "/characters", {data: {...priest, state: {...priest.state, slotsUsed: [1, 0, 0, 0, 0, 0, 0, 0, 0]}}});
	await call("post", "/parties/join", {partyId: party.id, characterId: character.id});
	const panel = page.getByTestId("spell-points");
	const dialog = page.getByRole("dialog");
	const setVariant = async label => {
		await page.goto(`/#/party/${party.id}/settings`);
		await page.getByLabel("Spell slots", {exact: true}).selectOption({label});
		await page.getByRole("button", {name: "Save", exact: true}).click();
		await expect(page.getByText("Saved").first()).toBeVisible();
	};
	const openSpells = async () => {
		await page.goto(`/#/c/${character.id}/sheet`);
		await expect(page.locator(".sheet-name")).toHaveText("Points Priest");
		await page.getByRole("tab", {name: "Spells"}).click();
	};
	try {
		await setVariant("Spell points");
		await openSpells();
		// Level 3 has 14 points. The spent slot of level 1 counts as 2 of them.
		await expect(panel.locator(".counter")).toContainText("12 / 14");
		await expect(page.getByRole("heading", {name: "Spell slots"})).toHaveCount(0);
		await page.getByRole("button", {name: "Cast Quick Word", exact: true}).click();
		await expect(dialog.getByText("1st-level slot: 2 spell points (12 of 14 left)")).toBeVisible();
		await dialog.getByText("2nd-level slot: 3 spell points").click();
		await dialog.getByRole("button", {name: "Cast", exact: true}).click();
		await expect(dialog.getByRole("status")).toContainText("Cast at 2nd level for 3 spell points.");
		await dialog.getByRole("button", {name: "Close", exact: true}).last().click();
		await expect(panel.locator(".counter")).toContainText("9 / 14");
		await panel.getByRole("button", {name: "Give a 1st-level spell slot back"}).click();
		await expect(panel.locator(".counter")).toContainText("11 / 14");
		// Without enough points, the cast is off.
		const change = panel.getByLabel("Spell points change");
		await change.fill("=1");
		await change.press("Enter");
		await expect(panel.getByRole("button", {name: "Use a 1st-level spell slot"})).toBeDisabled();
		await page.getByRole("button", {name: "Cast Quick Word", exact: true}).click();
		await expect(dialog.getByTestId("cast-no-slot")).toContainText("cannot make a slot of level 1 or higher");
		await expect(dialog.getByRole("button", {name: "Cast", exact: true})).toBeDisabled();
		await dialog.getByRole("button", {name: "Cancel"}).click();
		await expect.poll(async () => (await call("get", `/characters/${character.id}`)).character.data.state.spellPoints).toEqual({used: 13, high: []});
		await page.goto(`/#/party/${party.id}`);
		await expect(page.locator(".crew-row")).toContainText("Spell points 1/14");
		// Without the variant, the slots are as they were.
		await setVariant("None - the standard rules");
		await openSpells();
		await expect(panel).toHaveCount(0);
		await expect(page.getByRole("group", {name: "1st slots"}).locator(".pip.used")).toHaveCount(1);
	} finally {
		await page.request.delete(`/api/characters/${character.id}`, {headers});
	}
});

test("party settings: a book adds its skills to every sheet, and a new character takes one in the place of another", async () => {
	const headers = {"X-Requested-With": "ledger"};
	const call = async (method, path, data) => (await page.request[method](`/api${path}`, {headers, data})).json();
	const skill = [["Cooking", "wis"], ["Harvesting", "dex"]].map(([name, ability]) => ({name, source: "Arcadia11", ability, entries: ["x"]}));
	const {homebrew} = await call("post", "/homebrew", {name: "Kitchen Test", json: JSON.stringify({_meta: {sources: [{json: "Arcadia11", abbreviation: "KT", full: "Kitchen Test"}], edition: "one"}, skill})});
	const party = await variantParty("Kitchen Group");
	const {character} = await call("post", "/characters", {data: {schema: 1, name: "Kitchen Hero", ruleset: "2024", species: {key: "testling|tst"}, background: {key: "sentinel|tst"}, levels: [{class: "fighter|tst", hp: 10}]}});
	await call("post", "/parties/join", {partyId: party.id, characterId: character.id});
	const skills = page.locator(".skill-list li");
	try {
		await expect.poll(async () => (await (await page.request.get("/api/data/compendium")).text()).includes("Harvesting")).toBe(true);
		await page.goto(`/#/party/${party.id}/settings`);
		await page.reload();
		const list = page.getByLabel("Skills", {exact: true});
		await expect(list.locator("option")).toHaveText(["None - the standard rules", "Arcadia Issue 11"]);
		await list.selectOption({label: "Arcadia Issue 11"});
		await page.getByRole("button", {name: "Save", exact: true}).click();
		await expect(page.getByText("Saved").first()).toBeVisible();
		await page.goto(`/#/c/${character.id}/sheet`);
		await expect(skills.filter({hasText: "Cooking"})).toBeVisible();
		await expect(skills.filter({hasText: "Athletics"}).getByTitle("Proficient")).toHaveCount(1);
		await page.goto(`/#/c/${character.id}/build/background`);
		await page.locator(".choice[data-choice='bg:skill:swap:athletics']").getByRole("button", {name: "Cooking"}).click();
		await page.goto(`/#/c/${character.id}/sheet`);
		await expect(skills.filter({hasText: "Cooking"}).getByTitle("Proficient")).toHaveCount(1);
		await expect(skills.filter({hasText: "Athletics"}).getByTitle("Proficient")).toHaveCount(0);
	} finally {
		await page.request.delete(`/api/homebrew/${homebrew.id}`, {headers});
		await page.request.delete(`/api/parties/${party.id}`, {headers});
		await page.request.delete(`/api/characters/${character.id}`, {headers});
	}
});
