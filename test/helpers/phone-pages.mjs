// The pages of the app on a phone and on a tablet: a touch screen, a narrow window and long names. No text may lie on
// top of other text, and nothing may be cut off. Each edition runs this in its own `phone.spec.js`. Add each new page and dialog here.
import {expect} from "@playwright/test";
import {newCharacter} from "../../shared/character.js";
import {modeCharacter, modeData} from "../fixtures/mode-fixtures.mjs";
import {casterData, sidekickData} from "../fixtures/sidekick-fixtures.mjs";
import {chooseCharacterFile} from "./character-file.mjs";
import {allRules} from "./rules-chip.mjs";
import {layoutProblems} from "./layout.mjs";

export const WIDTHS = [320, 360, 412];
/** An upright tablet and one on its side. They get the walk over the pages. */
export const TABLETS = [820, 1024];
/** "a phone of 320 px" or "a tablet of 820 px", for the name of a test. */
export const device = width => `a ${TABLETS.includes(width) ? "tablet" : "phone"} of ${width} px`;
/** Opens a part that a narrow window hides behind this button. A wider one shows the part at once, so it has no such button. */
/** Opens "Where the numbers come from" in the menu of the sheet. A phone has a second menu "More" at the top. */
export async function openNumbers (page) {
	await page.locator(".sheet-actions").getByRole("button", {name: "More"}).click();
	await page.getByRole("button", {name: "Where the numbers come from"}).click();
}

export async function openOnPhone (page, button, upTo = 800) {
	if (page.viewportSize().width <= upTo) await button.click();
	else await expect(button).toHaveCount(0);
}

export const LONG = "of the Extraordinarily Long Names";
const src = {source: "HBLong"};
const entries = ["A test."];
const spell = (name, extra = {}) => ({name, ...src, level: 1, school: "A", time: [{number: 1, unit: "action"}], range: {type: "point", distance: {type: "self"}}, components: {v: true, m: "a bit of dust"}, duration: [{type: "instant"}], entries, classes: {fromClassList: [{name: "Priest", source: "TST"}]}, ...extra});
const held = {duration: [{type: "timed", duration: {type: "minute", amount: 10}, concentration: true}], meta: {ritual: true}};
const [plates, lamps, moss] = [modeData, sidekickData, casterData].map(make => make("HBLong", {more: ` ${LONG}`}));
/** Natural weapons, weapons that a trait creates, one that exists only for a time, one with a condition that the app does not apply, and an attack with a choice of weapons. */
const claws = [
	{type: "entries", name: `Claws ${LONG}`, entries: ["Your claws are natural weapons, which you can use to make unarmed strikes. If you hit with them, you deal slashing damage equal to {@damage 1d6} + your Strength modifier."]},
	{type: "entries", name: `Frenzy ${LONG}`, entries: [`As a bonus action, you can make a special attack with your Claws ${LONG}. You can use this trait a number of times equal to your proficiency bonus, and you regain all expended uses when you finish a long rest.`]},
	{type: "entries", name: `Counterblow ${LONG}`, entries: ["When a creature misses you, you can take a Reaction to make one melee attack against it with a weapon or an Unarmed Strike."]},
	{type: "entries", name: `Conjuration ${LONG}`, entries: [{type: "entries", name: `Glaive ${LONG}`, entries: ["The glaive counts as a simple melee weapon with the finesse and thrown properties. It has a normal range of 60 feet and a long range of 120 feet, and it deals {@damage 1d8} lightning damage on a hit."]}]},
	{type: "entries", name: `Thorns ${LONG}`, entries: ["As a bonus action, you grow thorns for 1 minute. They count as a simple melee weapon for you.", "A hit counts as a simple melee weapon and deals {@damage 1d8} piercing damage."]},
	{type: "entries", name: `Horns ${LONG}`, entries: ["Your horns are natural weapons. If you hit with them, you deal {@damage 1d6} piercing damage if the target is a fiend."]},
];
/** The notes have the first values. The app does not apply the last one, so the sheet names it. */
const onlyText = {type: "entries", name: `Glow ${LONG}`, entries: ["While you glow, your speed increases by 10 feet, and you have advantage on Dexterity saving throws. When you hit a creature, the attack deals an extra 1d6 damage. The moss on your skin gives a bonus to your AC."]};
/** A homebrew file with long names in every place. */
export const BREW = {
	_meta: {sources: [{json: "HBLong", full: `The Handbook ${LONG}`, abbreviation: "HBLong'24"}], edition: "one"},
	spell: [
		spell("Comprehendingly Languages", held),
		spell("Protection from Testing and Long Names", {...held, spellAttack: ["R"]}),
		spell("Quick Misunderstanding of Everything", {time: [{number: 1, unit: "bonus"}], savingThrow: ["wisdom"]}),
		spell("Word of Radiance and Radishes", {level: 0}),
	],
	race: [{name: `Halfling ${LONG}`, ...src, skillProficiencies: [{"underwater basket weaving": true}], size: ["M"], speed: 30, feats: [{any: 1}], entries: [{type: "entries", name: `Resourcefulness ${LONG}`, entries}, onlyText, ...claws]}],
	feat: [
		{name: `Alertness ${LONG}`, ...src, category: "G", entries},
		{name: `Greater Alertness ${LONG}`, ...src, category: "G", prerequisite: [{feat: [`alertness ${LONG}|hblong`]}], entries},
	],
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
	// The builder says that the prerequisite is missing.
	choices: {"species:feat:0": `greater alertness ${LONG.toLowerCase()}|hblong`},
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

/**
 * Waits until the open sheet has nothing left to save. It saves after a short pause, and the walk clicks faster than that.
 * When the page is about to close, the sheet saves at once and says whether a change waits.
 */
async function savedSheet (page) {
	let quiet = 0;
	await expect.poll(async () => {
		quiet = await page.evaluate(() => !window.dispatchEvent(new Event("beforeunload", {cancelable: true}))) ? 0 : quiet + 1;
		return quiet;
	}, {intervals: [50]}).toBeGreaterThan(2);
}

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

/**
 * A touch screen keeps the pointer on what was tapped last. A tapped row must not stay marked. Firefox cannot
 * emulate a touch screen without a mouse, so there is nothing to check there.
 */
async function checkNoStuckRows (page, where, selector) {
	if (!await page.evaluate(() => matchMedia("(hover: none)").matches)) return;
	const row = page.locator(selector).first();
	await expect(row, `a row on the tab ${where}`).toBeVisible({timeout: 5_000});
	// The pointer stays on the row as after a tap, but nothing in the row is clicked.
	await row.hover({position: {x: 2, y: 2}});
	const marked = await row.evaluate(tr => [tr, ...tr.cells].map(el => getComputedStyle(el).backgroundColor).filter(c => c !== "rgba(0, 0, 0, 0)"));
	expect(marked, `a tapped row on the tab ${where} stays marked`).toEqual([]);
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

const scroll = (id, spell) => ({id, ref: "test scroll (level 1)|tst", qty: 1, ...(spell ? {spell} : {})});
/** A character with items for the dialogs of the inventory: scrolls with and without a spell, and an own item. */
const reader = {
	...newCharacter({ruleset: "2024", name: `Archibald ${LONG}`}),
	species: {key: "testling|tst"},
	abilities: {method: "manual", base: {str: 8, dex: 14, con: 14, int: 16, wis: 12, cha: 10}},
	levels: [1, 2, 3].map(() => ({class: "wizard|tst", hp: null})),
	pools: {"spells:wizard|tst:cantrips": ["spark|tst"], "spells:wizard|tst:book": ["shield wall|tst"], "spells:wizard|tst:prepared": ["shield wall|tst"]},
	currency: {cp: 0, sp: 0, ep: 0, gp: 60, pp: 0},
	inventory: [{id: "case", custom: {name: `Case ${LONG}`}, bag: true, qty: 1}, scroll("blank"), scroll("bolt", "bolt|tst"), {id: "knives", ref: "dagger|tst", qty: 40}],
};
const druid = {...newCharacter({ruleset: "2014", name: `Dru ${LONG}`}), species: {key: "oldling|ts1"}, abilities: {method: "manual", base: {str: 8, dex: 14, con: 14, int: 10, wis: 16, cha: 10}}, levels: Array.from({length: 5}, () => ({class: "druid|ts1", hp: null}))};
/** A blocklist of 5etools with a source, an entry, and rules that the app cannot take over. */
const blocklist = {fileType: "content-blocklist", moduleVersion: "3.15.6-test", blocklist: [["*", "*", "tsw", "*"], ["*", "*", "NOSUCH", "*"], ["spell", "Practice Spell C", "tst", "mock"], ["subrace", "Mock Subrace", "TST", "mock"], ["spell", "*", "TST", "*"]].map(([category, displayName, source, hash]) => ({displayName, hash, category, source, isAuto: false}))};

/**
 * Where a test of a phone opens each dialog: the file and the title in the code, and the text of its `check`. A unit test
 * (test/unit/dialogs-on-phones.test.js) fails for a dialog that is not in this list. "—" has the reason why no test opens it.
 */
export const DIALOGS = {
	"ActionPicker.jsx sheet.actions.choose": "choose actions",
	"ActionRows.jsx sp.name": "a spell from a small button",
	"BestiaryLists.jsx enc.bestiary.title": "encounter, lists of the Bestiary",
	"BackupPanel.jsx backup.confirmTitle": "admin, restore a backup",
	"BlocklistImport.jsx content.import": "import a blocklist",
	"BrewSelection.jsx brew.delete.title": "delete homebrew files",
	"CastDialog.jsx cast.title": "cast a spell",
	"CastDialog.jsx cast.title 2": "cast a spell, the rolls",
	"WildShape.jsx comp.ws.choose": "wild shape, choose a form",
	"Compare.jsx title": "compare two entries",
	"Conditions.jsx init.conditionsOf": "initiative, conditions",
	"DemoLine.jsx demo.sources.title": "demo, sources",
	"Durations.jsx durations.title": "how long the things on a character last",
	"Effects.jsx effects.addTitle": "effects dialog",
	"Effects.jsx effects.editTitle": "new effect dialog",
	"EncounterMonsters.jsx enc.addTitle": "encounter, add monsters",
	"EntityView.jsx entity.name": "a picture in full size",
	"EntityView.jsx entity.name 2": "an entry of the data",
	"Filters.jsx filter.filters": "filters of a list",
	"Findings.jsx title": "findings of a homebrew file",
	"FoundryDialog.jsx foundry.title": "Foundry dialog",
	"GiveItem.jsx give.title": "give an item",
	"HomebrewBrowser.jsx brew.partners.title": "homebrew, load all partner content",
	"ItemDialog.jsx item.editTitle": "own item",
	"KeepDataDialog.jsx keep.title": "keep the characters safe",
	"Levels.jsx levels.award": "give the experience points of an encounter",
	"Levels.jsx levels.title": "levels of the party",
	"MovementDialog.jsx movement.title": "movement and load",
	"ListPickWindow.jsx title": "starting equipment, choose an item",
	"MonsterStat.jsx comp.fullEntry": "initiative, stat block",
	"NpcForm.jsx npc.one": "NPC, form",
	"SpellPicker.jsx title": "NPC, add a spell",
	"NpcPicture.jsx npc.pictureTitle": "NPC, choose a picture",
	"NpcRating.jsx npc.rating.open": "NPC, challenge rating, before the choice",
	"Npcs.jsx npc.pickTitle": "NPC, copy a monster",
	"NumbersDialog.jsx why.title": "where the numbers come from",
	"OnYou.jsx sheet.conditions": "conditions of a character",
	"OfficialSheetDialog.jsx pdf.official.title": "official sheet",
	"OwnPictureDialog.jsx picture.title": "picture of the character",
	"BlockedJoinDialog.jsx blocked.title": "join a party that blocks a source",
	"PartyAssign.jsx party.assign.title": "party of a character",
	"PartySidekicks.jsx shown.name": "—The player of a party with two browsers sees it. It has the stat block of \"initiative, stat block\".",
	"PictureDialog.jsx picture.title": "picture of the character",
	"RestDialog.jsx rest.title": "rest dialog with a Mode",
	"RollTables.jsx rtab.editTitle": "roll table, form",
	"SidekickDialog.jsx side.back.title": "sidekick, nine levels",
	"SourcePicker.jsx party.sources": "sources of a character in a party",
	"SourcePicker.jsx party.sources 2": "sources dialog",
	"SplitDialog.jsx stack.splitTitle": "split a stack",
	"SpellScroll.jsx scroll.copyTitle": "copy a scroll into the spellbook",
	"SpellScroll.jsx scroll.pickTitleHolder": "scroll, choose the spell",
	"SpellsTab.jsx bookTitle(book, t)": "spellbook",
	"Treasury.jsx treasury.split": "split the coins",
	"InitDialogs.jsx init.clear": "the end of a fight",
	"InitDialogs.jsx init.start": "initiative, start the fight",
	"parts.jsx common.loading": "a dialog that does not load",
	"ui.jsx common.delete": "delete a clock",
	"InviteQr.jsx table.qr.title": "the QR code of an invite link",
};

/** Loads the file of a character on the page for a new one. */
async function loadCharacter (page, app, name, doc) {
	await page.goto(`${app}#/new`);
	await chooseCharacterFile(page, json(name, doc));
}

/**
 * The dialogs that the walk over the pages does not open. It needs the data with `BREW`, like `walkPages`. The picture
 * window of a 5etools site has no editors.
 */
export async function walkDialogs (page, check, app, {editors = true} = {}) {
	const dialog = page.getByRole("dialog").last();
	const seen = async where => {
		await expect(dialog).toBeVisible();
		await check(where);
	};
	const close = async () => {
		await page.keyboard.press("Escape");
		await expect(page.getByRole("dialog")).toHaveCount(0);
	};
	const upload = async doc => {
		await loadCharacter(page, app, "character", doc);
		await expect(page.locator(".sheet-name")).toHaveText(doc.name);
		return page.url().replace(/\/sheet.*$/, "");
	};

	await upload(druid);
	await page.getByTestId("wild-shape").getByRole("button", {name: "Assume a form..."}).click();
	await expect(dialog.getByTestId("rules-hint")).toBeVisible();
	await check("wild shape, beasts of the other rules");
	await allRules(dialog);
	await expect(dialog.locator("tbody tr").first()).toBeVisible();
	await seen("wild shape, choose a form");
	await close();

	const home = await upload(reader);
	await page.getByRole("tab", {name: "Inventory"}).click();
	const items = page.locator(".inventory");
	await page.getByRole("button", {name: "+ Own item"}).click();
	await seen("own item");
	// With all fields of the rules open.
	await dialog.getByLabel("What is it?").selectOption("melee");
	await dialog.getByLabel("Template (optional)").fill("d");
	await expect(dialog.getByRole("list", {name: "Items for the template"}).getByRole("button").first()).toBeVisible();
	await seen("own item, search a template");
	await dialog.getByRole("list", {name: "Items for the template"}).getByRole("button").first().click();
	await dialog.locator("summary", {hasText: "Magic"}).click();
	await dialog.getByRole("button", {name: "+ Add damage"}).click();
	await dialog.getByRole("button", {name: "+ Add an ability"}).click();
	await dialog.getByLabel("Charges", {exact: true}).fill("x");
	await seen("own item with rules");
	await close();
	await items.getByRole("button", {name: "Split Dagger"}).click();
	await seen("split a stack");
	await close();
	await items.getByRole("button", {name: "Dagger", exact: true}).click();
	await seen("an entry of the data");
	await close();
	await items.getByRole("button", {name: /^Choose spell/}).click();
	await expect(dialog.locator("tbody tr").first()).toBeVisible();
	await seen("scroll, choose the spell");
	await dialog.getByRole("button", {name: "Filter", exact: true}).click();
	await expect(page.getByRole("dialog", {name: "Filters"})).toBeVisible();
	await seen("filters of a list");
	await dialog.getByRole("button", {name: "Close"}).first().click();
	await close();
	await items.getByRole("button", {name: "Use scroll: Bolt"}).click();
	await seen("use a scroll");
	await close();
	await items.getByRole("button", {name: "Copy into spellbook: Bolt"}).click();
	await seen("copy a scroll into the spellbook");
	await close();
	await page.getByRole("tab", {name: "Spells"}).click();
	await page.getByRole("button", {name: /^(Spellbook|Spell list): /}).first().click();
	await expect(dialog.locator("tbody tr").first()).toBeVisible();
	await seen("spellbook");
	await close();
	await page.getByRole("button", {name: "Cast Shield Wall", exact: true}).click();
	await seen("cast a spell");
	await dialog.getByRole("button", {name: "Cast", exact: true}).click();
	await expect(page.getByRole("dialog")).toHaveCount(0); // this cast leaves nothing to do
	await page.getByRole("button", {name: "Cast Spark", exact: true}).click(); // a cantrip has no choice, so its dice show at once
	await seen("cast a spell, the rolls");
	await close();
	await page.getByRole("button", {name: "More", exact: true}).click();
	await page.getByRole("button", {name: "Official sheet…"}).click();
	await expect(dialog.locator("input[type=file]")).toBeVisible();
	await seen("official sheet");
	await close();

	await page.goto(`${home}/build/details`);
	await page.getByRole("button", {name: "Change the picture of the character"}).click();
	await seen("picture of the character");
	for (const kind of editors ? ["Crest", "Own picture"] : []) {
		await dialog.getByRole("group", {name: "Kind of picture"}).getByRole("button", {name: kind, exact: true}).click();
		await seen(`picture of the character, ${kind}`);
	}
	await close();
	await page.goto(`${home}/build/species`);
	await page.getByRole("button", {name: "Change", exact: true}).first().click();
	await page.getByRole("option", {name: /Forkling/}).first().click();
	await page.getByRole("button", {name: /^Show the picture in full size/}).click();
	await seen("a picture in full size");
	await close();
	await page.locator(".action-bar").getByRole("button", {name: "Compare"}).click();
	await seen("compare two entries");
	await close();

	// A party that blocks a source of the character.
	await page.goto(`${app}#/parties`);
	const form = page.locator("details", {has: page.locator("#pc-name")});
	await expect(form).toBeVisible();
	if (await form.getAttribute("open") === null) await form.locator("summary").click();
	if (await page.locator("#player-name").isVisible()) await page.fill("#player-name", `Mira ${LONG}`);
	await page.fill("#pc-name", `Vault ${LONG}`);
	await page.getByRole("button", {name: "Create party"}).click();
	await expect(page).toHaveURL(/#\/party\/[^/]+/);
	const party = page.url().replace(/(#\/party\/[^/]+).*$/, "$1");
	await page.goto(`${party}/settings`);
	const chooser = page.waitForEvent("filechooser");
	await page.getByRole("button", {name: "Import 5etools blocklist"}).click();
	await (await chooser).setFiles(json("blocklist", blocklist));
	await seen("import a blocklist");
	await close();

	await page.goto(`${app}#/`);
	await page.locator(".card", {has: page.locator(`a[href*="${home.split("#/c/")[1]}"]`)}).getByRole("button", {name: "Party", exact: true}).click();
	await expect(dialog.getByLabel("Add to one of your parties")).toBeVisible();
	await seen("party of a character");
	await dialog.getByLabel("Add to one of your parties").selectOption(party.split("#/party/")[1]);
	await dialog.getByRole("button", {name: "Add", exact: true}).click();
	await expect(page.getByRole("dialog")).toHaveCount(0);
	await page.goto(`${home}/sheet`);
	await page.getByRole("button", {name: "More", exact: true}).click();
	await page.getByRole("button", {name: "Allowed sources"}).click();
	await seen("sources of a character in a party");
	await close();
	await page.goto(party);
	await page.getByRole("button", {name: "Levels", exact: true}).click();
	await dialog.getByRole("radio", {name: /experience/i}).click();
	await expect(dialog.getByRole("button", {name: "Give XP"})).toBeVisible();
	await seen("levels of the party");
	await close();
	await page.goto(`${party}/treasury`);
	await page.getByRole("button", {name: "Put an item in"}).click();
	await expect(dialog.locator("tbody tr").first()).toBeVisible();
	await seen("give an item");
	await close();
	await page.getByLabel("GP amount").fill("10");
	await page.getByRole("button", {name: "Add coins"}).click();
	await page.getByRole("button", {name: "Split coins evenly"}).click();
	await seen("split the coins");
	await close();

	await page.goto(`${party}/prepare`);
	await page.getByLabel("Name of the new encounter").fill(`Ambush ${LONG}`);
	await page.getByRole("button", {name: "New encounter"}).click();
	const plan = page.getByRole("region", {name: `Ambush ${LONG}`});
	await plan.getByRole("button", {name: "+ Add monsters"}).click();
	await dialog.locator("tbody tr").first().getByRole("button", {name: "+ Add"}).click();
	await dialog.getByRole("button", {name: "Done"}).click();
	await plan.getByRole("button", {name: "Give the XP"}).click();
	await seen("give the experience points of an encounter");
	await close();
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
	await page.getByRole("tab", {name: "Main"}).click();
	await checkNoStuckRows(page, "Main", ".action-cols__row");
	await page.getByRole("tab", {name: "Spells"}).click();
	await checkNoStuckRows(page, "Spells", ".spell-table__row");
	await page.getByRole("tab", {name: "Inventory"}).click();
	await checkNoStuckRows(page, "Inventory", ".inv-table tbody tr");
	// The effects: the dialog, the form for an own one, and the line "On you".
	await page.getByRole("tab", {name: "Main"}).click();
	// With nothing on the character, the label and the two buttons share one line.
	expect((await page.getByTestId("on-you").boundingBox()).height).toBeLessThan(50);
	await page.getByTestId("on-you").getByRole("button", {name: "+ Effect"}).click();
	const effects = page.getByRole("dialog");
	await expect(effects.getByRole("button", {name: "Add Guidance"})).toBeVisible();
	await effects.getByRole("button", {name: "Three-quarters cover +5"}).click();
	await effects.getByRole("textbox", {name: "Attacker"}).fill(`Goblin ${LONG}`);
	await check("effects dialog");
	await effects.getByRole("button", {name: "Add Test Mark"}).click();
	await page.getByTestId("on-you").getByRole("button", {name: "+ Effect"}).click();
	await effects.getByRole("button", {name: "Add Bless"}).click();
	await page.getByTestId("on-you").getByRole("button", {name: "+ Effect"}).click();
	await effects.getByRole("button", {name: "New effect"}).click();
	await effects.getByLabel("Name").fill(`Blessing ${LONG}`);
	await effects.getByLabel("Change 1: what").selectOption("passive.perception");
	await check("new effect dialog");
	await effects.getByRole("button", {name: "Save"}).click();
	await expect(page.getByTestId("on-you")).toContainText(`Blessing ${LONG}`);
	await page.getByTestId("on-you").getByRole("button", {name: "+ Condition"}).click();
	const conditions = page.getByRole("dialog", {name: "Conditions"});
	await conditions.locator(".chip").first().click();
	await conditions.getByLabel("Exhaustion").fill("2");
	await conditions.getByLabel("Exhaustion").press("Enter");
	await expect(conditions.getByLabel("Exhaustion")).toHaveValue("2");
	await check("conditions of a character");
	await conditions.getByRole("button", {name: "Done"}).click();
	await check("sheet with effects");
	await page.getByTestId("on-you").getByRole("button", {name: "Durations"}).click();
	const durations = page.getByRole("dialog", {name: "How long it lasts"});
	await expect(durations.getByRole("combobox").first()).toBeVisible();
	await check("how long the things on a character last");
	await durations.getByRole("button", {name: "Done"}).click();
	await openNumbers(page);
	const numbers = page.getByRole("dialog", {name: "Where the numbers come from"});
	await expect(numbers.getByText("Exhaustion 2").first()).toBeVisible();
	await check("where the numbers come from");
	await numbers.getByRole("button", {name: "Done"}).click();
	await page.getByTitle("Movement: speed, jumps, falls and load").click();
	const movement = page.getByRole("dialog", {name: "Movement and load"});
	await expect(movement.getByText("Long jump")).toBeVisible();
	await check("movement and load");
	await movement.getByRole("button", {name: "Done"}).click();
	// The line folds to one row of small marks, and stays so after a reload. A click on a mark opens it again.
	const line = page.getByTestId("on-you");
	await line.getByRole("button", {name: "Show what is on you in one line"}).click();
	await expect(line.locator(".on-you__pip").first()).toBeVisible();
	await savedSheet(page);
	await page.reload();
	await expect(line.locator(".on-you__pip").first()).toBeVisible();
	expect((await line.boundingBox()).height).toBeLessThan(50);
	await check("sheet with the folded line");
	await line.locator(".on-you__pip").first().click();
	await expect(line.getByRole("button", {name: "+ Effect"})).toBeVisible();
	await page.getByRole("tab", {name: "Main"}).click();
	await page.locator(".actions-panel").getByRole("button", {name: "Choose actions"}).click();
	const actions = page.getByRole("dialog", {name: "Choose actions"});
	for (const box of (await actions.getByRole("checkbox", {checked: true}).all()).slice(0, 4).reverse()) await box.uncheck();
	await check("choose actions");
	await actions.getByRole("button", {name: "Done"}).click();
	await expect(page.locator("[data-more]").first()).toBeVisible();
	await expect(page.getByTestId("hit-damage"), "the extra damage of a feature with a long name").toBeVisible();
	await check("sheet with small actions");
	// The button "Cast" is in view, also below a long text.
	await page.locator("[data-more=spells] .chip").first().click();
	await expect(page.getByRole("dialog").getByRole("button", {name: "Cast", exact: true})).toBeInViewport({ratio: 1});
	await check("a spell from a small button");
	await page.getByRole("dialog").locator(".modal__close").click();
	await page.getByRole("tab", {name: "Features"}).click();
	const glow = page.locator("details.feature").filter({hasText: `Glow ${LONG}`});
	await expect(glow.locator("summary")).toContainText("See text");
	await glow.locator("summary").click();
	await expect(glow).toContainText("Not on the sheet, only in this text: armor class.");
	await check("features, a value that is only text");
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
	await page.getByRole("combobox", {name: "Allowed sources"}).selectOption("all"); // each choice counts at once
	await page.getByRole("dialog").getByRole("button", {name: "Close", exact: true}).last().click();

	await page.getByRole("button", {name: "More", exact: true}).click();
	await page.getByRole("button", {name: "Export for Foundry…"}).click();
	await check("Foundry dialog");
	await page.keyboard.press("Escape");

	await page.goto(`${home}/print`);
	await expect(page.locator(".print-page").first()).toBeVisible();
	await check("print, sheet");
	await page.getByRole("button", {name: "Spell cards", exact: true}).click();
	await expect(page.locator(".spell-cards-choice").getByRole("status")).toContainText("Cards:");
	for (const more of await page.locator(".spell-cards-choice summary").all()) await more.click();
	await check("print, spell cards");

	for (const step of ["class", "background", "species", "abilities", "equipment", "spells", "details", "review"]) {
		await page.goto(`${home}/build/${step}`);
		await expect(page.locator(".action-bar")).toBeVisible();
		await check(`builder, ${step}`);
	}
	await loadCharacter(page, app, "plated", plated);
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
	const member = page.url().replace(/\/build.*$/, "");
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
	await openOnPhone(page, row.getByRole("button", {name: `More for ${monster}`}), 640); // a row of the initiative is narrower than a page
	await check("initiative with a monster");
	await row.getByRole("button", {name: `Conditions: ${monster}`}).click();
	const marks = page.getByRole("dialog", {name: `Conditions: ${monster}`});
	await marks.getByRole("button", {name: `Entangled ${LONG}`, exact: true}).click();
	await marks.getByRole("button", {name: "Test Wobble", exact: true}).click();
	await marks.getByRole("button", {name: "Test Mark", exact: true}).click();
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
	// As a page of a 5etools site, the app uses the dice roller of the site. On a tablet, the roll has opened it, and a click would close it.
	if (!await page.locator(".rollbox").isVisible()) await page.getByRole("button", {name: /^Dice/}).first().click();
	const dice = page.locator(".dice-panel, .rollbox");
	await dice.getByLabel("Secret").check();
	await expect(dice.getByRole("button", {name: /^Show to the players/})).toBeVisible();
	await check("dice log with a secret roll");
	await dice.getByLabel("Secret").uncheck();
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
	await check("encounter, add monsters");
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
	await expect(page.getByRole("button", {name: "Start without them"})).toBeVisible();
	await check("initiative, start the fight");
	await page.getByRole("button", {name: "Start without them"}).click();
	for (let i = await page.locator(".init-row").count(); i > 0; i--) await page.getByRole("button", {name: /^Next turn/}).click();
	await expect(page.getByRole("alert")).toContainText("Round 2. These monsters arrive now");
	await check("initiative, a monster arrives");
	await page.goto(`${member}/sheet`);
	// All of the line, but for a part of a pixel: its height is no whole number with each font.
	await expect(page.getByTestId("fight-line").getByRole("link")).toBeInViewport({ratio: 0.98});
	await check("sheet in a fight");
	await page.goto(`${party}/initiative`);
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
		await expect(picker.locator("tr", {hasText: monster})).toBeVisible();
		await check("NPC, copy a monster");
		await picker.locator("tr", {hasText: monster}).getByRole("button", {name: "Copy"}).click();
		const npc = page.getByRole("dialog", {name: monster});
		await expect(npc.getByLabel("Name", {exact: true})).toHaveValue(monster);
		await npc.getByLabel("Name for players").fill("A stranger in the long gray cloak of the northern road wardens");
		await check("NPC, form");
		await npc.getByRole("button", {name: "Take it from a monster"}).click();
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
		await openOnPhone(page, npc.getByRole("button", {name: "Stat block"}));
		await expect(npc.locator(".stats")).toContainText("Nimbleness");
		await expect(npc.locator(".stats")).toContainText("Thick Coat");
		// A second one casts spells. The first one gives its levels back before that.
		await openOnPhone(page, npc.getByRole("button", {name: "Form", exact: true}));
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
		await allRules(own);
		for (const name of ["Comprehendingly", "Protection from", "Quick Mis", "Word of Rad"]) {
			await own.getByRole("searchbox").fill(name);
			await own.locator("tbody tr").first().getByRole("button", {name: "Add", exact: true}).click();
		}
		await page.keyboard.press("Escape");
		await expect(npc.locator(".side-spell")).toHaveCount(6); // two came with the role
		await check("sidekick, spells");
		await openOnPhone(page, npc.getByRole("button", {name: "Stat block"}));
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
		await openOnPhone(page, page.locator(".init-row", {hasText: monster}).getByRole("button", {name: `More for ${monster}`}), 640);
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

/** The files of the hosted edition that the browser loads later (client/src/lib/parts.jsx). */
export const LATER_PARTS = /\/assets\/(?!hosted-|data-worker-)[^/]+\.js$/;

/** The demo of the hosted edition, from its button on the first page to its end. */
export async function walkDemo (page, check, first) {
	await page.getByRole("link", {name: "Try the demo"}).click();
	await expect(page.locator(".sheet-name")).toHaveText("Mara Tidewell");
	await expect(page.getByRole("region", {name: "Demo"})).toBeVisible();
	await first?.();
	await check("demo, sheet");
	await page.getByRole("button", {name: "Sources"}).click();
	await expect(page.getByRole("dialog")).toContainText("Creative Commons Attribution 4.0");
	await check("demo, sources");
	await page.getByRole("dialog").getByRole("button", {name: "Close"}).first().click();
	for (const [link, text] of [["Roster", "Wick Halfcandle"], ["Parties", "The Lowbridge Crossing"]]) {
		await page.locator(".app-nav").getByRole("link", {name: link}).click();
		await expect(page.locator("main").getByText(text, {exact: true})).toBeVisible();
		await check(`demo, ${link}`);
	}
	for (const view of ["", "/initiative", "/treasury", "/notes", "/prepare"]) {
		await page.goto(`./?demo#/party/demo-party${view}`);
		await expect(page.locator(".party-nav")).toBeVisible();
		await check(`demo, party${view}`);
	}
	await page.getByRole("button", {name: "End the demo"}).click();
	await expect(page.getByRole("link", {name: "Try the demo"})).toBeVisible();
}
