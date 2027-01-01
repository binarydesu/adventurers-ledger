// Steps of the pages that the list of features names and that no other test took (docs/FEATURE-TESTS.md).
import {expect, test} from "@playwright/test";
import {newCharacter} from "../../shared/character.js";
import {addHomebrew, flow, importCharacter, page, pickFromList, saved, send, startBuilder} from "../helpers/flows.mjs";

flow({hero: true});

const fighter = (name, fields = {}) => ({
	...newCharacter({ruleset: "2024", name}), species: {key: "testling|tst"}, levels: Array.from({length: 5}, () => ({class: "fighter|tst", hp: null})), ...fields,
});
const step = name => page.locator(".steps a", {hasText: name}).click();
const sheetTab = name => page.getByRole("tab", {name: new RegExp(`^${name}`)}).click();

test("random character: one click makes a complete one", async () => {
	await page.goto("/#/new");
	await page.locator("button.method", {hasText: "Random"}).click();
	await page.fill("#nc-name", "Dice Born");
	await page.getByRole("button", {name: "Create", exact: true}).click();
	await expect(page.locator(".sheet-name")).toHaveText("Dice Born");
	await expect(page.getByText(/decisions are still open/)).toHaveCount(0);
});

test("ability scores: the standard array swaps two values, and the manual way takes any score", async () => {
	await startBuilder("Array");
	await pickFromList("Fighter");
	await step("Ability Scores");
	await page.getByRole("button", {name: "Standard array"}).click();
	const [str, dex] = [page.getByRole("combobox", {name: "Strength"}), page.getByRole("combobox", {name: "Dexterity"})];
	await expect(str.locator("option")).toHaveText(["15", "14", "13", "12", "10", "8"]);
	const [had, other] = [await str.inputValue(), await dex.inputValue()];
	await str.selectOption(other);
	await expect(str).toHaveValue(other);
	await expect(dex).toHaveValue(had);
	await page.getByRole("button", {name: "Manual"}).click();
	await page.getByRole("spinbutton", {name: "Strength"}).fill("17");
	await page.keyboard.press("Tab");
	await expect(page.locator(".ability-grid .ability-box").first().locator(".score")).toHaveText("17");
});

test("details: the dice give a name, and the generator a backstory, from the tables of the data", async () => {
	await startBuilder("Nameless");
	await pickFromList("Fighter");
	await step("Species");
	await pickFromList("Testling");
	await step("Details");
	await page.locator("#d-name").locator("..").getByRole("button", {name: "Randomize"}).click();
	await expect(page.locator("#d-name")).toHaveValue(/^(Ada|Bea|Cid) Testwood$/);
	await page.getByRole("button", {name: "Generate backstory draft"}).click();
	await expect(page.locator("#d-backstory")).toHaveValue(/test things/);
});

test("weapon mastery: a list with filters and the rule of each property", async () => {
	await startBuilder("Masters");
	await pickFromList("Fighter");
	await step("Spells");
	const list = page.locator(".mastery-rules").locator("..");
	await list.locator(".mastery-rules summary").click();
	await expect(list.locator(".mastery-rules")).toContainText("Test mastery Sap.");
	const rows = list.locator(".flist__table tbody tr");
	const all = await rows.count();
	expect(all).toBeGreaterThan(1);
	await list.getByRole("button", {name: /^Filter\b/}).click();
	await page.getByRole("dialog").getByRole("button", {name: "Sap", exact: true}).click();
	await page.getByRole("button", {name: /^Show results/}).click();
	await expect.poll(() => rows.count()).toBeLessThan(all);
	await expect(rows.first()).toContainText("Sap");
});

test("compare: the feats of a decision stand side by side", async () => {
	await startBuilder("Comparer");
	await step("Species");
	await pickFromList("Testling");
	await page.locator(".choice", {hasText: /feat/i}).getByRole("button", {name: "Compare"}).click();
	const window = page.getByRole("dialog", {name: /^Compare/});
	await window.getByLabel("Entry in column 1").selectOption({label: "Alert (TST)"});
	await window.getByLabel("Entry in column 2").selectOption({label: "Tough (TST)"});
	await expect(window.locator(".compare")).toContainText("Initiative bonus.");
	await expect(window.locator(".compare")).toContainText("More HP.");
});

test("why: the attacks, the skills and the death saves name their parts", async () => {
	await importCharacter(fighter("Explained", {
		inventory: [{id: "e1", ref: "longsword|tst", qty: 1, equipped: true}],
		abilities: {method: "manual", base: {str: 16, dex: 12, con: 14, int: 8, wis: 10, cha: 10}},
		state: {...newCharacter().state, exhaustion: 2},
	}));
	await page.getByRole("button", {name: "Why? Where the numbers come from"}).click();
	const numbers = page.getByRole("dialog", {name: "Where the numbers come from"});
	const row = name => numbers.locator(".number-list > li", {hasText: name}).first();
	await expect(row("Longsword")).toContainText("Strength +3");
	await expect(row("Athletics")).toContainText("Strength +3");
	await expect(row("Speed")).toContainText("30");
	await expect(row("Death saves")).toContainText("Exhaustion 2 −4");
});

test("on you: the line stands on every tab, with the exhaustion and what it does", async () => {
	await importCharacter(fighter("Tired", {state: {...newCharacter().state, exhaustion: 2}}));
	const line = page.getByTestId("on-you");
	for (const tab of ["Main", "Spells", "Features", "Inventory", "Companions", "Details", "Journal", "Modifiers"]) {
		await sheetTab(tab);
		await expect(line, tab).toContainText(/Exhaustion 2.*−4/);
	}
});

test("boxes: a click on a saving throw rolls it", async () => {
	await importCharacter(fighter("Saver"));
	await sheetTab("Main");
	await page.locator(".ability-save").first().click();
	await expect(page.locator(".dice-panel .roll").first()).toContainText("Strength save");
});

test("favorites: the star keeps a form, and one click assumes it", async () => {
	await addHomebrew("Stars", {
		_meta: {sources: [{json: "HBStar", full: "Book of Stars", abbreviation: "HBS"}]},
		class: [{name: "Stargazer", source: "HBStar", edition: "one", hd: {number: 1, faces: 8}, proficiency: ["con", "wis"], startingProficiencies: {}, classFeatures: ["Wild Shape|Stargazer|HBStar|1"]}],
		classFeature: [{name: "Wild Shape", source: "HBStar", className: "Stargazer", classSource: "HBStar", level: 1, entries: ["You take the shape of a Beast."]}],
	});
	await importCharacter({...newCharacter({ruleset: "2024", name: "Starry"}), levels: Array.from({length: 5}, () => ({class: "stargazer|hbstar", hp: null}))});
	await sheetTab("Main");
	await page.getByRole("button", {name: "Assume a form..."}).click();
	const picker = page.getByRole("dialog", {name: "Choose a beast form"});
	await picker.getByRole("searchbox").fill("mock bear");
	await picker.getByRole("button", {name: "Add Mock Bear to the favorites"}).click();
	await picker.getByRole("button", {name: "Close", exact: true}).last().click();
	await saved();
	await page.reload();
	await sheetTab("Main");
	await page.getByTestId("wild-shape").getByRole("button", {name: "Assume the form Mock Bear"}).click();
	await expect(page.getByTestId("on-you")).toContainText("In the form of Mock Bear");
});

test("favorites: the star of a companion keeps it, and one click adds another one", async () => {
	await importCharacter(fighter("Keeper"));
	await sheetTab("Companions");
	const browser = page.getByTestId("add-companion");
	await browser.getByRole("searchbox", {name: "Search monsters..."}).fill("raven");
	await browser.getByRole("button", {name: "Add Mock Raven to the favorites"}).click();
	const favorites = page.getByRole("group", {name: "Favorite companions"});
	await favorites.getByRole("button", {name: "Add Mock Raven as a companion"}).click();
	await expect(page.getByTestId("companion-card")).toHaveCount(1);
	await favorites.getByRole("button", {name: "Add Mock Raven as a companion"}).click();
	await expect(page.getByTestId("companion-card")).toHaveCount(2);
});

test("features: see text marks a value that is not on the sheet, and dice in a formula roll", async () => {
	await addHomebrew("Words", {
		_meta: {sources: [{json: "HBWords", full: "Book of Words", abbreviation: "HBW"}]},
		feat: [
			{name: "Brief Guard", source: "HBWords", category: "O", entries: ["Until the end of the turn, you gain a +2 bonus to AC."]},
			{name: "Moss Mend", source: "HBWords", category: "O", entries: ["As an action, you regain a number of hit points equal to {@dice 1d8} plus your Wisdom modifier."]},
		],
	});
	await importCharacter(fighter("Wordy", {pools: {"extra:feats": ["brief guard|hbwords", "moss mend|hbwords"]}}));
	await sheetTab("Features");
	const guard = page.locator("details.feature", {hasText: "Brief Guard"});
	await expect(guard.locator(".feature__only-text")).toHaveText("See text");
	await guard.locator("summary").click();
	await expect(guard).toContainText("armor class");
	const mend = page.locator("details.feature", {hasText: "Moss Mend"});
	await mend.locator("summary").click();
	// The second "1d8" is the one of the number for the character, behind the "=".
	await mend.getByRole("button", {name: "1d8"}).last().click();
	await expect(page.locator(".dice-panel .roll").first()).toContainText("1d8");
});

test("party: a row has the values of a character, and a change shows without a reload", async () => {
	const {characters} = await send("get", "/api/characters");
	const hero = characters.find(c => c.name === "Ser Test");
	const {party} = await send("post", "/api/parties", {name: "Row Readers", ruleset: "2024"});
	await send("post", "/api/parties/join", {partyId: party.id, characterId: hero.id});
	await importCharacter({...newCharacter({ruleset: "2024", name: "Caster"}), levels: [{class: "wizard|tst", hp: null}]});
	const caster = (await send("get", "/api/characters")).characters.find(c => c.name === "Caster");
	await send("post", "/api/parties/join", {partyId: party.id, characterId: caster.id});
	const change = async more => {
		const {character} = await send("get", `/api/characters/${hero.id}`);
		await send("patch", `/api/characters/${hero.id}/state`, {state: {...character.data.state, ...more}});
	};
	await change({conditions: ["prone|xphb"]});
	await page.goto(`/#/party/${party.id}`);
	const row = page.getByRole("article", {name: "Ser Test"});
	await expect(row.locator(".crew-hp__text")).toContainText(/\d+\s*\/\s*\d+/);
	for (const title of ["Armor class", "Initiative", "Passive Perception", "Passive Insight", "Passive Investigation", "Spell save DC"]) {
		await expect(row.locator(".crew-stats").getByTitle(title, {exact: true}).locator("dd"), title).toHaveText(/\d|–/);
	}
	await expect(row.locator(".crew-resources")).toContainText("Second Wind");
	await expect(page.getByRole("article", {name: "Caster"}).locator(".crew-slots")).toHaveAttribute("aria-label", /2 of 2/);
	await expect(row.locator(".crew-tags").first()).toContainText(/prone/i);
	// Another window of the same user changes the hit points. The page of the party follows.
	await change({hp: {current: 3, temp: 0}});
	await expect(row.locator(".crew-hp__text")).toContainText(/3\s*\//);
});
