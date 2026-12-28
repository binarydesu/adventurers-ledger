// The pages of the app on a phone: a touch screen, a narrow window and long names. No text may lie on top of other text,
// and nothing may be cut off. Each edition runs this in its own `phone.spec.js`. Add each new page and dialog here.
import {expect} from "@playwright/test";
import {newCharacter} from "../shared/character.js";
import {modeCharacter, modeData} from "./fixtures/mode-fixtures.mjs";
import {casterData, sidekickData} from "./fixtures/sidekick-fixtures.mjs";
import {layoutProblems} from "./layout.mjs";

export const WIDTHS = [320, 360, 412];

export const LONG = "of the Extraordinarily Long Names";
const src = {source: "HBLong"};
const entries = ["A test."];
const spell = (name, extra = {}) => ({name, ...src, level: 1, school: "A", time: [{number: 1, unit: "action"}], range: {type: "point", distance: {type: "self"}}, components: {v: true, m: "a bit of dust"}, duration: [{type: "instant"}], entries, classes: {fromClassList: [{name: "Priest", source: "TST"}]}, ...extra});
const held = {duration: [{type: "timed", duration: {type: "minute", amount: 10}, concentration: true}], meta: {ritual: true}};
const [plates, lamps, moss] = [modeData, sidekickData, casterData].map(make => make("HBLong", {more: ` ${LONG}`}));
/** A homebrew file with long names in every place. */
export const BREW = {
	_meta: {sources: [{json: "HBLong", full: `The Handbook ${LONG}`, abbreviation: "HBLong'24"}], edition: "one"},
	spell: [
		spell("Comprehendingly Languages", held),
		spell("Protection from Testing and Long Names", {...held, spellAttack: ["R"]}),
		spell("Quick Misunderstanding of Everything", {time: [{number: 1, unit: "bonus"}], savingThrow: ["wisdom"]}),
		spell("Word of Radiance and Radishes", {level: 0}),
	],
	race: [{name: `Halfling ${LONG}`, ...src, skillProficiencies: [{"underwater basket weaving": true}], size: ["M"], speed: 30, entries: [{type: "entries", name: `Resourcefulness ${LONG}`, entries}]}],
	feat: [{name: `Alertness ${LONG}`, ...src, category: "G", entries}],
	item: [{name: `Staff ${LONG}`, ...src, rarity: "very rare", reqAttune: true, wondrous: true, weight: 4, entries: [...entries, {type: "table", caption: `Effects of the ${LONG}`, colLabels: ["d100", `Effect ${LONG}`, "More"], rows: [["01-50", `A long effect. ${LONG} `.repeat(4), LONG], ["51-00", LONG, "No more"]]}]}, {name: `Rope ${LONG}`, ...src, type: "G", rarity: "none", weight: 10, value: 100, entries}],
	condition: [{name: `Entangled ${LONG}`, ...src, entries}],
	monster: [{
		name: `Goblin ${LONG}`, ...src, size: ["S"], type: {type: "humanoid", tags: ["goblinoid"]}, alignment: ["N"], ac: [{ac: 15, from: ["leather armor", `shield ${LONG}`]}], hp: {average: 7, formula: "2d6"},
		speed: {walk: 30, climb: 20, swim: 20}, str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8, save: {dex: "+4", wis: "+1"}, skill: {stealth: "+6", perception: "+1"},
		immune: ["poison", "psychic"], conditionImmune: ["frightened", "poisoned"], senses: ["darkvision 60 ft."], passive: 9, languages: ["Common", "Goblin"], cr: "1/4",
		trait: [{name: `Nimbleness ${LONG}`, entries}], action: [{name: `Scimitar ${LONG}`, entries: ["{@atk mw} {@hit 4} to hit, reach 5 ft., one target. {@h}5 ({@damage 1d6 + 2}) slashing damage."]}],
	}],
	...plates,
	class: [...plates.class, ...lamps.class, ...moss.class],
	classFeature: [...plates.classFeature, ...lamps.classFeature, ...moss.classFeature],
};
/** A character with a Mode, which the Features tab and the dialog of a rest show. */
const plated = {...newCharacter({ruleset: "2024", name: `Platina ${LONG}`}), ...modeCharacter("HBLong", 5)};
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
	customDefenses: [{id: "cold", kind: "resist", value: "bludgeoning", note: `From the land ${LONG}`}, {id: "sick", kind: "conditionImmune", value: "poisoned", note: null}],
};

export const json = (name, data) => ({name: `${name}.json`, mimeType: "application/json", buffer: Buffer.from(JSON.stringify(data))});

/**
 * Why a test runs in Chromium only, or false: `test.skip(...onlyChromium(browserName, "it uses ..."))`. Use it only for a function that
 * the other browsers do not have.
 */
export const onlyChromium = (browserName, why) => [browserName !== "chromium", `Only Chromium has this: ${why}`];

/** A page of a phone, a check that collects the problems, and the end that expects none. */
export async function openPhone (browser, width, options = {}) {
	// Playwright cannot emulate a phone in Firefox. There, the walk uses a narrow window with a touch screen.
	const phone = browser.browserType().name() === "firefox" ? {} : {isMobile: true};
	const context = await browser.newContext({viewport: {width, height: 800}, hasTouch: true, ...phone, ...options});
	const page = await context.newPage();
	const found = [];
	return {
		page,
		check: async where => {
			for (const p of await layoutProblems(page)) found.push(`${where}: ${p}`);
		},
		done: async () => {
			expect(found).toEqual([]);
			await context.close();
		},
	};
}

/** The questions of the initiative without a connection. Only the server edition has a server that can be away. */
export async function walkOffline (page, check) {
	const headers = {"X-Requested-With": "ledger"};
	const {party} = await (await page.request.post("/api/parties", {headers, data: {name: `Away ${LONG}`, ruleset: "2024"}})).json();
	const url = `/api/parties/${party.id}/initiative`;
	const figure = (n, hp) => ({id: `figure-0000${n}`, kind: "npc", name: `Goblin ${LONG} ${n}`, init: 20 - n, hp, hpMax: 30});
	const fight = hp => ({headers, data: {initiative: {started: true, round: 1, turn: 0, combatants: Array.from({length: 8}, (_, i) => figure(i + 1, hp))}}});
	await page.request.put(url, fight(30));
	await page.goto(`/#/party/${party.id}/initiative`);
	await expect(page.locator(".init-row")).toHaveCount(8);
	await page.context().setOffline(true);
	for (let i = 1; i <= 8; i++) {
		await page.getByLabel(`Hit points: Goblin ${LONG} ${i}`).fill("-1");
		await page.keyboard.press("Enter");
	}
	await expect(page.getByText("The server does not answer.")).toBeVisible();
	await page.locator(".party-nav a", {hasText: "Notes"}).click();
	const dialog = page.getByRole("dialog", {name: "Leave the page"});
	await expect(dialog).toBeVisible();
	await check("initiative, leave the page without a connection");
	await dialog.getByRole("button", {name: "Cancel"}).click();
	await page.request.put(url, fight(20));
	await page.context().setOffline(false);
	await expect(page.getByRole("button", {name: "Keep my changes"})).toBeVisible({timeout: 15000});
	await check("initiative, other values on the server");
	await page.getByRole("button", {name: "Discard my changes"}).click();
	await page.request.delete(`/api/parties/${party.id}`, {headers});
}

/** All pages that the editions share. `app` is the address of the app without the part after "#". The data has `BREW`. */
export async function walkPages (page, check, app, {tools = true} = {}) {
	await page.goto(`${app}#/new`);
	await expect(page.locator("button.method").first()).toBeVisible();
	await check("new character");
	await page.locator("button.method", {hasText: "Quick build"}).click();
	await expect(page.locator("#nc-cls")).toBeInViewport(); // the ways to make a character leave room for the fields
	await check("new character, quick build");
	await page.getByTestId("own-sources").locator("summary").click();
	await page.getByRole("combobox", {name: "Allowed sources"}).selectOption("blacklist");
	await check("new character, sources");
	await page.locator("input[type=file]").setInputFiles(json("character", character));
	await expect(page.locator(".sheet-name")).toHaveText(character.name);
	const home = page.url().replace(/\/sheet.*$/, "");
	// The app does not know this skill, so the banner is above every tab.
	await expect(page.getByTestId("not-applied-banner")).toBeVisible();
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
	// The effects: the dialog, the form for an own one, and the line in the box "Actions".
	await page.getByRole("tab", {name: "Main"}).click();
	await page.getByTestId("effects").getByRole("button", {name: "+ Effect"}).click();
	const effects = page.getByRole("dialog");
	await expect(effects.getByRole("button", {name: "Add Guidance"})).toBeVisible();
	await check("effects dialog");
	await effects.getByRole("button", {name: "Add Bless"}).click();
	await page.getByTestId("effects").getByRole("button", {name: "+ Effect"}).click();
	await effects.getByRole("button", {name: "New effect"}).click();
	await effects.getByLabel("Name").fill(`Blessing ${LONG}`);
	await effects.getByLabel("Change 1: what").selectOption("passive.perception");
	await check("new effect dialog");
	await effects.getByRole("button", {name: "Save"}).click();
	await expect(page.getByTestId("effects")).toContainText(`Blessing ${LONG}`);
	await check("sheet with effects");
	// An item with a roll table, before and after a roll.
	await page.getByRole("tab", {name: "Inventory"}).click();
	await page.getByRole("button", {name: `Staff ${LONG}`, exact: true}).first().click();
	const item = page.getByRole("dialog");
	await item.getByRole("button", {name: /^Roll d100/}).click();
	await expect(item.locator("tr[aria-current]")).toBeInViewport();
	await check("roll table in a dialog");
	await page.keyboard.press("Escape");
	await expect(item).toHaveCount(0);

	await page.getByRole("button", {name: "More", exact: true}).click();
	await page.getByRole("button", {name: "Allowed sources"}).click();
	await page.getByRole("combobox", {name: "Allowed sources"}).selectOption("whitelist");
	await check("sources dialog");
	await page.getByRole("button", {name: "Cancel", exact: true}).click();

	await page.getByRole("button", {name: "More", exact: true}).click();
	await page.getByRole("button", {name: "Export for Foundry…"}).click();
	await check("Foundry dialog");
	await page.keyboard.press("Escape");

	// The print view: the sheet is for paper, so only the choice of the spell cards is checked.
	await page.goto(`${home}/print`);
	await page.getByRole("button", {name: "Spell cards", exact: true}).click();
	await expect(page.locator(".spell-cards-choice").getByRole("status")).toContainText("Cards:");
	for (const more of await page.locator(".spell-cards-choice summary").all()) await more.click();
	await check("print, spell cards");

	for (const step of ["class", "background", "species", "abilities", "equipment", "spells", "details", "review"]) {
		await page.goto(`${home}/build/${step}`);
		await expect(page.locator(".action-bar")).toBeVisible();
		await check(`builder, ${step}`);
	}
	await page.goto(`${app}#/new`);
	await page.locator("input[type=file]").setInputFiles(json("plated", plated));
	await expect(page.locator(".sheet-name")).toHaveText(plated.name);
	await page.getByRole("tab", {name: "Features"}).click();
	const model = page.getByTestId("mode").getByRole("combobox");
	await model.selectOption({label: `Shade ${LONG}`});
	await expect(model).toHaveValue(/^shade-/);
	await check("sheet, a Mode");
	await page.getByRole("button", {name: "More", exact: true}).click();
	await page.getByRole("button", {name: "Long rest", exact: true}).click();
	await expect(page.getByRole("dialog").getByTestId("mode")).toBeVisible();
	await check("rest dialog with a Mode");
	await page.getByRole("dialog").getByRole("button", {name: "Cancel"}).click();

	for (const [where, address] of [["level up", `${home}/levelup`], ["plan", `${home}/plan`], ["roster", `${app}#/`], ["parties", `${app}#/parties`], ...(tools ? [["tools", `${app}#/tools`]] : [])]) {
		await page.goto(address);
		await expect(page.locator(".app-nav")).toBeVisible();
		await page.waitForTimeout(150);
		await check(where);
	}
	await page.goto(`${app}#/parties`);
	const form = page.locator("details", {has: page.locator("#pc-name")});
	await expect(form).toBeVisible();
	if (await form.getAttribute("open") === null) await form.locator("summary").click();
	if (await page.locator("#player-name").isVisible()) await page.fill("#player-name", `Mira ${LONG}`);
	await page.fill("#pc-name", `The Company ${LONG}`);
	await page.getByRole("button", {name: "Create party"}).click();
	// The server edition opens the settings of the new party first.
	await expect(page).toHaveURL(/#\/party\/[^/]+/);
	const party = page.url().replace(/(#\/party\/[^/]+).*$/, "$1");
	await page.goto(party);
	await expect(page.locator(".party-head__name")).toBeVisible();
	await check("party");
	await page.goto(`${app}#/new`);
	await page.locator("#nc-party").selectOption(party.split("#/party/")[1]);
	await page.fill("#nc-name", `Maximiliana ${LONG}`);
	await page.getByRole("button", {name: "Create", exact: true}).click();
	await expect(page).toHaveURL(/\/build\/class$/);
	await page.getByRole("button", {name: "Discard", exact: true}).click();
	await expect(page.getByRole("dialog")).toContainText("The app deletes this new character");
	await check("builder, discard");
	await page.getByRole("dialog").getByRole("button", {name: "Cancel"}).click();
	await page.goto(party);
	await expect(page.locator(".crew-row")).toHaveCount(1);
	await check("party with a character");
	await page.locator(".party-bar").getByRole("button", {name: "More", exact: true}).click();
	await expect(page.getByRole("button", {name: "Save all characters"})).toBeVisible();
	const menu = await page.locator(".party-bar .more-menu__list").boundingBox();
	expect(menu.x).toBeGreaterThanOrEqual(0);
	expect(menu.x + menu.width).toBeLessThanOrEqual(page.viewportSize().width);
	for (const part of ["initiative", "treasury", "notes", "prepare", "settings"]) {
		await page.goto(`${party}/${part}`);
		await expect(page.locator("main")).toContainText(/\w/);
		await page.waitForTimeout(150);
		await check(`party, ${part}`);
	}
	// A new party allows only the core books. This page is still open. The homebrew has a condition with a long name.
	await page.getByRole("combobox", {name: "Allowed sources"}).selectOption("all");
	await page.getByRole("button", {name: "Save", exact: true}).click();
	await expect(page.getByText("Saved", {exact: true}).first()).toBeVisible();
	// The clocks: with the controls of the DM, with the fields of a change, and as the players see them.
	await page.goto(`${party}/notes`);
	const clocks = page.getByRole("region", {name: "Clocks"});
	const ritual = `The ritual ${LONG}`.slice(0, 80);
	await clocks.getByLabel("Name of the clock").fill(ritual);
	await clocks.getByLabel("Steps").selectOption("2");
	await clocks.getByRole("button", {name: "Add clock"}).click();
	const more = clocks.getByRole("button", {name: /^One step more/});
	await more.click();
	await expect(clocks).toContainText("1 of 2");
	await more.click();
	await expect(clocks).toContainText("2 of 2 · full");
	await clocks.getByRole("button", {name: /^Show to players/}).click();
	await expect(clocks.locator(".pill")).toHaveText("Visible");
	await check("party, notes with a clock");
	// The name has the width that the two buttons leave, also on a narrow phone.
	expect((await clocks.locator(".clock__text").boundingBox()).width).toBeGreaterThan(130);
	await clocks.getByRole("button", {name: /^Delete/}).click();
	await expect(page.getByRole("dialog")).toBeVisible();
	await check("delete a clock");
	await page.getByRole("dialog").getByRole("button", {name: "Cancel"}).click();
	await clocks.getByRole("button", {name: /^Edit/}).click();
	await check("party, notes with an open clock");
	await page.goto(party);
	await expect(page.getByRole("list", {name: "Clocks"})).toContainText("2 of 2 · full");
	await check("party with a clock");
	// The roll tables of the DM: the form with a mistake, and the list with a long name and a long result.
	await page.goto(`${party}/prepare`);
	const tables = page.getByRole("region", {name: "Roll tables"});
	const rumors = `Rumors ${LONG} `.repeat(2).slice(0, 80).trim();
	await tables.getByRole("button", {name: "New roll table"}).click();
	const tableForm = page.getByRole("dialog", {name: "New roll table"});
	await tableForm.getByLabel("Name").fill(rumors);
	await tableForm.getByLabel("Results").fill(`1-3 ${"A long rumor. ".repeat(20)}\nA line without a number ${LONG}`);
	await expect(tableForm).toContainText("has no number");
	await check("roll table, form with a mistake");
	await tableForm.getByLabel("Results").fill(`1-3 ${"A long rumor. ".repeat(20)}\n4-6 ${"Another rumor. ".repeat(19)}`);
	await expect(tableForm).toContainText("rolls a d6");
	await check("roll table, form");
	await tableForm.getByRole("button", {name: "Close", exact: true}).last().click();
	const discard = page.getByRole("dialog", {name: "Discard the changes"});
	await expect(discard).toBeVisible();
	await check("roll table, discard the changes");
	await discard.getByRole("button", {name: "Cancel"}).click();
	await tableForm.getByRole("button", {name: "Save"}).click();
	await tables.getByRole("button", {name: /^Roll d6/}).click();
	await expect(tables.getByRole("button", {name: /^Show to the players/})).toBeVisible();
	await check("roll tables with a result");
	// Later, the log must have one secret roll only.
	await tables.getByRole("button", {name: /^Show to the players/}).click();
	await expect(tables).toContainText("The players see this");
	await check("roll tables with a shown result");
	await tables.getByRole("button", {name: /^Delete/}).click(); // the next width starts without a table
	await expect(page.getByRole("dialog")).toBeVisible();
	await check("delete a roll table");
	await page.getByRole("dialog").getByRole("button", {name: "Delete"}).click();
	await expect(tables).toContainText("No roll tables yet");
	// The stat block of a homebrew monster, from its name in the initiative.
	const monster = BREW.monster[0].name;
	await page.goto(`${party}/initiative`);
	await page.getByPlaceholder("Search monsters...").fill("goblin of");
	await page.locator("li", {hasText: monster}).getByRole("button", {name: "Add"}).click();
	const row = page.locator(".init-row", {hasText: monster});
	await row.getByRole("button", {name: `More for ${monster}`}).click();
	await check("initiative with a monster");
	await row.getByRole("button", {name: `Conditions: ${monster}`}).click();
	const marks = page.getByRole("dialog", {name: `Conditions: ${monster}`});
	await marks.getByRole("button", {name: `Entangled ${LONG}`, exact: true}).click();
	await marks.getByRole("button", {name: "Test Wobble", exact: true}).click();
	await check("initiative, conditions");
	await marks.getByRole("button", {name: "Done"}).click();
	await check("initiative with conditions");
	await row.getByRole("button", {name: monster, exact: true}).click();
	const stat = page.getByRole("dialog", {name: monster});
	await expect(stat).toContainText("Scimitar");
	await check("initiative, stat block");
	// A secret roll, in the dice log and on the page of the party.
	await stat.getByRole("button", {name: "+4"}).click();
	await expect(page.locator(".toast").last()).toContainText("(secret)");
	await page.keyboard.press("Escape");
	await expect(stat).toHaveCount(0);
	await expect(row.getByRole("button", {name: monster, exact: true})).toBeFocused();
	await page.getByRole("button", {name: /^Dice/}).first().click();
	await page.locator(".dice-panel").getByLabel("Secret").check();
	await expect(page.locator(".dice-panel").getByRole("button", {name: /^Show to the players/})).toBeVisible();
	await check("dice log with a secret roll");
	await page.locator(".dice-panel").getByLabel("Secret").uncheck();
	await page.goto(party);
	await expect(page.locator(".roll-log").getByRole("button", {name: /^Show to the players/})).toBeVisible();
	await check("party, group with a secret roll");
	// The same monster in an encounter, once for the start and once for a later round.
	await page.goto(`${party}/prepare`);
	await page.getByLabel("Name of the new encounter").fill(`Bridge ${LONG}`);
	await page.getByRole("button", {name: "New encounter"}).click();
	const card = page.getByRole("region", {name: `Bridge ${LONG}`});
	await card.getByRole("button", {name: "+ Add monsters"}).click();
	const picker = page.getByRole("dialog");
	await picker.getByPlaceholder("Search monsters...").fill("goblin of");
	await picker.locator("tr", {hasText: monster}).getByRole("button", {name: "+ Add"}).click();
	await expect(picker.locator(".picker__chosen")).toContainText(monster);
	await picker.getByRole("button", {name: "Done"}).click();
	const round = card.getByLabel(`Arrives in round: ${monster}`);
	await round.fill("2");
	await round.press("Enter");
	await expect(card).toContainText("also those that arrive later: 1.");
	await check("encounter with a monster that arrives later");
	await card.getByRole("button", {name: `One more: ${monster}`}).click();
	await card.getByRole("button", {name: `Split: ${monster}`}).click();
	await expect(card.locator(".enc-monsters tbody tr")).toHaveCount(2);
	await check("encounter with one monster in two rows");
	await card.getByRole("button", {name: "Show to players in initiative"}).click();
	await expect(page.getByRole("region", {name: "Later"})).toBeVisible();
	await page.getByRole("button", {name: "Start the fight"}).click();
	await page.getByRole("button", {name: "Start without them"}).click();
	for (let i = await page.locator(".init-row").count(); i > 0; i--) await page.getByRole("button", {name: /^Next turn/}).click();
	await expect(page.getByRole("alert")).toContainText("Round 2. These monsters arrive now");
	await check("initiative, a monster arrives");
	await page.getByRole("button", {name: "End the fight"}).click();
	await check("the end of a fight");
	await page.getByRole("dialog").getByRole("button", {name: "Save as a note"}).click();
	await expect(page.getByLabel("Text")).toHaveValue(/Rounds: 2/);
	await check("a note with the report of a fight");

	// An NPC from this monster: the list of the DM, the monster browser, the form and the stat block behind its button.
	{
		await page.goto(`${party}/prepare`);
		const npcs = page.getByRole("region", {name: "NPCs", exact: true});
		await npcs.getByRole("button", {name: "New NPC"}).click();
		const menu = await npcs.locator(".more-menu__list").boundingBox(); // it lies on top of the page
		expect(menu.x).toBeGreaterThanOrEqual(0);
		expect(menu.x + menu.width).toBeLessThanOrEqual(page.viewportSize().width);
		await npcs.getByRole("button", {name: "Empty", exact: true}).click();
		const empty = page.locator(".modal--npc");
		await expect(empty.getByLabel("Name", {exact: true})).toBeFocused();
		await empty.getByLabel("Add a skill").selectOption("animal handling");
		await empty.getByLabel("Animal Handling", {exact: true}).fill("+2 plus PB");
		await empty.getByLabel("Saving throw of Constitution", {exact: true}).fill("+12");
		await empty.getByLabel("Passive Perception", {exact: true}).fill("20");
		await expect(empty).toContainText("3 values are overwritten");
		await check("NPC, empty form with overwritten values");
		await empty.getByLabel("Rules", {exact: true}).selectOption("2014"); // the test data has attacks only for these rules
		await empty.getByRole("button", {name: "Change the challenge rating"}).click();
		const rating = page.getByRole("dialog", {name: "Change the challenge rating"});
		await expect(rating).toContainText("Choose a rating to see");
		await check("NPC, challenge rating, before the choice");
		await rating.getByLabel("New challenge rating").selectOption("17");
		await expect(rating).toContainText("Usual at this rating");
		await check("NPC, challenge rating of an empty form");
		await rating.getByRole("button", {name: "Cancel"}).click();
		await empty.getByRole("button", {name: "Close", exact: true}).last().click();
		await page.getByRole("dialog", {name: "Discard the changes"}).getByRole("button", {name: "Discard the changes"}).click();
		await npcs.getByRole("button", {name: "New NPC"}).click();
		await npcs.getByRole("button", {name: "From a monster"}).click();
		const picker = page.getByRole("dialog", {name: "New NPC: choose the monster to copy"});
		await picker.getByPlaceholder("Search monsters...").fill("goblin of");
		await picker.locator("tr", {hasText: monster}).getByRole("button", {name: "Copy"}).click();
		const npc = page.getByRole("dialog", {name: monster});
		await expect(npc.getByLabel("Name", {exact: true})).toHaveValue(monster);
		await npc.getByLabel("Name for players").fill("A stranger in the long gray cloak of the northern road wardens");
		await check("NPC, form");
		await npc.getByRole("button", {name: "Choose a monster"}).click();
		const pictures = page.getByRole("dialog", {name: /^Picture: choose/});
		await expect(pictures.locator("tbody tr").first()).toBeVisible();
		await check("NPC, choose a picture");
		await page.keyboard.press("Escape");
		for (const entry of ["Nimbleness", "Scimitar"]) {
			await npc.getByRole("button", {name: new RegExp(`^${entry}`)}).click();
			await check(`NPC, ${entry}`);
		}
		await npc.getByRole("button", {name: "Add a spell"}).click();
		const spells = page.getByRole("dialog", {name: "Add a spell to Scimitar"});
		await expect(spells.locator("tbody tr").first()).toBeVisible();
		await check("NPC, add a spell");
		await spells.locator("tbody tr").first().getByRole("button", {name: "Add", exact: true}).click();
		await expect(npc.getByLabel("Extra", {exact: true})).toHaveValue(/\[.+\]$/);
		await npc.getByLabel("Range (ft.)").fill("far");
		await npc.getByRole("button", {name: "Add damage"}).click();
		await npc.getByLabel("Dice of damage 2").fill("2x6");
		await npc.getByRole("button", {name: "Save", exact: true}).click();
		await expect(npc.getByText("The range is a number")).toBeInViewport();
		await check("NPC, wrong attack");
		await npc.getByLabel("Range (ft.)").fill("20/60");
		await npc.getByRole("button", {name: "Remove damage 2"}).click();
		await npc.getByLabel("STR", {exact: true}).fill("x");
		await npc.getByRole("button", {name: "Save", exact: true}).click();
		await expect(npc.getByText("An ability score must be a whole number")).toBeInViewport();
		await check("NPC, wrong field");
		await npc.getByLabel("STR", {exact: true}).fill("12");
		await npc.getByLabel("Extra", {exact: true}).fill(", and the target makes a [DC 12] Strength saving throw or takes 7 [2d6] thunder damage.");
		await npc.getByRole("button", {name: "Change the challenge rating"}).click();
		await rating.getByLabel("New challenge rating").selectOption("0");
		await expect(rating.getByRole("row", {name: /Scimitar.*: damage/})).toBeVisible();
		await expect(rating).toContainText("The other numbers in these texts do not change");
		await check("NPC, challenge rating with old and new values");
		await rating.getByRole("button", {name: "Cancel"}).click();
		// It becomes a sidekick: the choices of its levels with the old and new values, and the way back.
		await npc.getByRole("button", {name: "Make it a sidekick"}).click();
		const levels = page.locator(".modal--side");
		await levels.getByLabel("Class", {exact: true}).selectOption({label: `Lantern Bearer ${LONG} (HBLong)`});
		await levels.getByLabel("Level", {exact: true}).selectOption("9");
		await levels.getByLabel("Skills 1").selectOption("animal handling");
		await levels.getByLabel(/^Way of Light/).selectOption("Dim");
		await levels.getByLabel("Ability scores, +1 each 1").first().selectOption("dex");
		await levels.getByLabel("Ability scores, +1 each 2").first().selectOption("dex");
		await levels.getByLabel("Hit points: roll of the d6").nth(1).fill("9");
		for (const line of await levels.locator("summary").all()) await line.click();
		await check("sidekick, nine levels");
		await levels.getByLabel("Hit points: roll of the d6").nth(1).fill("6");
		await levels.getByRole("button", {name: "Apply level 9"}).click();
		await check("NPC, sidekick");
		await npc.getByRole("button", {name: "Take level 9 back"}).click();
		await check("sidekick, a level back");
		await levels.getByRole("button", {name: "Take level 9 back"}).click();
		await expect(npc.getByRole("button", {name: "Give it level 9"})).toBeVisible();
		await npc.getByRole("button", {name: "Stat block"}).click();
		await expect(npc.locator(".stats")).toContainText("Nimbleness");
		await expect(npc.locator(".stats")).toContainText("Thick Coat");
		// A second one casts spells. The first one gives its levels back before that.
		await npc.getByRole("button", {name: "Form", exact: true}).click();
		for (let n = 8; n; n--) {
			await npc.getByRole("button", {name: `Take level ${n} back`}).click();
			await levels.getByRole("button", {name: `Take level ${n} back`}).click();
		}
		await npc.getByRole("button", {name: "Make it a sidekick"}).click();
		await levels.getByLabel("Class", {exact: true}).selectOption({label: `Moss Speaker ${LONG} (HBLong)`});
		await levels.getByLabel("Level", {exact: true}).selectOption("5");
		await levels.getByLabel("Spellcasting", {exact: true}).selectOption(`Dry ${LONG}`);
		await check("sidekick, a role");
		await levels.getByLabel("Spellcasting", {exact: true}).selectOption("Wet");
		await levels.getByRole("button", {name: "Apply level 5"}).click();
		await expect(npc.getByRole("button", {name: "Add them"})).toBeVisible();
		await npc.getByRole("button", {name: "Add a spell"}).first().click();
		const own = page.locator(".modal--picker");
		await expect(own).toContainText("up to level 2");
		await check("sidekick, choose the spells");
		for (const name of ["Comprehendingly", "Protection from", "Quick Mis", "Word of Rad"]) {
			await own.getByRole("searchbox").fill(name);
			await own.locator("tbody tr").first().getByRole("button", {name: "Add", exact: true}).click();
		}
		await page.keyboard.press("Escape");
		await expect(npc.locator(".side-spell")).toHaveCount(6); // two came with the role
		await check("sidekick, spells");
		await npc.getByRole("button", {name: "Stat block"}).click();
		await expect(npc.locator(".stats")).toContainText("Level 2 (2 slots)");
		await check("NPC, stat block");
		await npc.getByRole("button", {name: "Save", exact: true}).click();
		await expect(npc.getByText("Saved", {exact: true})).toBeVisible();
		await npc.getByRole("button", {name: "Close", exact: true}).last().click();
		await npcs.scrollIntoViewIfNeeded();
		await expect(npcs.getByRole("button", {name: monster, exact: true})).toBeVisible();
		await check("NPC, list");
		// The NPC in an encounter and in the initiative.
		await card.getByRole("button", {name: "+ Add monsters"}).click();
		const add = page.getByRole("dialog", {name: /^Add monsters/});
		await add.getByPlaceholder("Search monsters...").fill("goblin of");
		await add.locator("tr", {hasText: "NPC"}).getByRole("button", {name: "+ Add"}).click();
		await check("encounter, NPCs between the monsters");
		await add.getByRole("button", {name: "Done"}).click();
		await expect(card.locator(".enc-monsters tbody tr", {hasText: "NPC"})).toHaveCount(1);
		await check("encounter with an NPC");
		await page.goto(`${party}/initiative`);
		await page.getByPlaceholder("Search monsters...").fill("goblin of");
		await page.locator(".init-add li", {hasText: "NPC"}).getByRole("button", {name: "Add"}).click();
		await page.locator(".init-row", {hasText: monster}).getByRole("button", {name: `More for ${monster}`}).click();
		await check("initiative with an NPC");
		await page.getByRole("button", {name: `Show the real name: ${monster}`}).click();
		await check("initiative with the real name of an NPC");
		await page.getByRole("button", {name: `Remove: ${monster}`}).click();
		await page.goto(`${party}/prepare`);
		// A second character raises the average level of the party: the hint at the sidekick, and its dialog.
		await page.goto(`${app}#/new`);
		await page.locator("button.method", {hasText: "Quick build"}).click();
		await page.locator("#nc-party").selectOption(party.split("#/party/")[1]);
		await page.fill("#nc-name", `Veteran ${LONG}`);
		await page.fill("#nc-level", "11");
		for (const [id, label] of [["#nc-cls", "Fighter (TST)"], ["#nc-species", "Testling (TST)"], ["#nc-bg", "Sentinel (TST)"]]) await page.locator(id).selectOption({label});
		await page.getByRole("button", {name: "Create", exact: true}).click();
		await expect(page.locator(".sheet-name")).toHaveText(`Veteran ${LONG}`);
		await page.goto(`${party}/prepare`);
		await npcs.locator(".npcs__hint").scrollIntoViewIfNeeded();
		await expect(npcs.locator(".npcs__hint")).toContainText("has an average level of 6");
		await check("NPC, a sidekick behind the party");
		await npcs.getByRole("button", {name: `Give ${monster} level 6`}).click();
		await check("sidekick, the next level from the list");
		await levels.getByRole("button", {name: "Cancel"}).click();
		// The card of the sidekick on the page "Group", with a player to share it with, and its stat block.
		await page.goto(party);
		const sidekicks = page.getByRole("region", {name: "Sidekicks"});
		await sidekicks.getByLabel(`Shared with: ${monster}`).selectOption("All players");
		await sidekicks.getByRole("button", {name: `Take damage: ${monster}`}).click();
		await check("group, a sidekick");
		await sidekicks.getByRole("button", {name: `${monster}: stat block`}).click();
		await expect(page.getByRole("dialog").locator(".stats")).toBeVisible();
		await check("group, the stat block of a sidekick");
		await page.keyboard.press("Escape");
		await page.goto(`${party}/prepare`);
		await npcs.getByRole("button", {name: `Delete ${monster}`}).click(); // the next width starts without an NPC
		await expect(page.getByRole("dialog")).toContainText("These encounters have it");
		await check("delete an NPC");
		await page.getByRole("dialog").getByRole("button", {name: "Delete"}).click();
		await expect(npcs).toContainText("No NPCs yet");
		await expect(card).toContainText("You deleted this NPC");
		await check("encounter with a deleted NPC");
	}

	// The trash: its line, its list and the confirmations. A party comes back without its members.
	const trash = page.getByTestId("trash");
	await page.goto(`${party}/settings`);
	await page.getByRole("button", {name: "Delete party"}).click();
	await expect(page.getByRole("dialog")).toContainText("The party stays in the trash for 30 days");
	await check("delete a party");
	await page.getByRole("dialog").getByRole("button", {name: "Delete", exact: true}).click();
	await expect(page).toHaveURL(/#\/parties$/);
	const deleted = page.locator(".party-cards .card", {has: page.locator(`a[href="#/party/${party.split("#/party/")[1]}"]`)});
	await expect(deleted).toHaveCount(0);
	await trash.getByRole("button", {name: /^Deleted parties/}).click();
	await check("parties, trash");
	await trash.getByRole("button", {name: "Restore"}).first().click();
	await expect(page.locator(".roster-foot")).toContainText(`The Company ${LONG} is back, without its members.`);
	await expect(deleted).toHaveCount(1);
	await check("parties, restored");
	await deleted.locator(".card__link").click();
	await expect(page.getByText(/^No characters yet/).first()).toBeVisible();
	await page.goto(`${party}/notes`);
	await expect(clocks).toContainText("2 of 2 · full");
	await page.goto(`${app}#/`);
	const cards = page.locator(".card", {hasText: `Maximiliana ${LONG}`});
	await cards.first().getByRole("button", {name: /^More for/}).click();
	await page.getByRole("button", {name: "Delete", exact: true}).click();
	await check("delete a character");
	await page.getByRole("dialog").getByRole("button", {name: "Delete", exact: true}).click();
	await trash.getByRole("button", {name: /^Deleted characters/}).click();
	await expect(trash.locator("li").first()).toContainText("Gone for good on");
	await check("roster, trash");
	await trash.getByRole("button", {name: "Delete for good"}).first().click();
	await check("delete a character for good");
	await page.getByRole("dialog").getByRole("button", {name: "Cancel"}).click();
}
