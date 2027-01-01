// What the browser tests of the server edition share: the start of a file, and the steps that many tests take.
import {expect, test} from "@playwright/test";
import {newCharacter} from "../../shared/character.js";
import {defaultCoreSources} from "../../shared/engine/core-books.js";
import {chooseCharacterFile} from "./character-file.mjs";
import {ACCOUNT, HEADERS, useServer} from "./server.mjs";

/** The page of the DM, who is also the admin. Each file has one, and `flow` opens it. */
export let page;
let saving = 0; // the saves of a character that wait for the answer of the server

/**
 * Call it at the top of a file with tests. It starts a server and opens `page`. So each file runs alone and beside others.
 * After a failed test, Playwright calls it again. So a test needs only what `flow` makes, and not the test before it. Put
 * tests that build on each other into one `test.describe` with the mode "serial".
 *
 * - `account`: the admin account is there, and `page` is signed in.
 * - `hero`: the character "Ser Test", a fighter of level 5, is there, and `page` shows the sheet.
 * - `party`: the party "Friday Group" is there. It has no character.
 */
export function flow ({account = true, hero = false, party = false} = {}) {
	useServer();
	test.beforeAll(async ({browser}) => {
		page = await browser.newPage();
		saving = 0;
		const isSave = r => r.method() === "PATCH" && /\/api\/characters\/[^/]+$/.test(r.url());
		page.on("request", r => isSave(r) && saving++);
		for (const end of ["requestfinished", "requestfailed"]) page.on(end, r => isSave(r) && saving--);
		page.on("pageerror", e => {
			throw e;
		});
		if (!account) return;
		await send("post", "/api/setup", ACCOUNT);
		if (party) await makeParty();
		await page.goto("/");
		await expect(page.getByText("Your characters")).toBeVisible();
		if (hero) await quickBuild();
	});
	test.afterAll(() => page?.close());
}

/** A request to the API, as the user of `page`. */
export async function send (method, url, data) {
	const res = await page.request[method](url, {headers: HEADERS, data});
	expect(res.ok(), `${method} ${url}: ${res.status()}`).toBe(true);
	return res.json();
}

async function quickBuild () {
	await page.goto("/#/new");
	await page.locator("button.method", {hasText: "Quick build"}).click();
	await page.selectOption("select[aria-label='Class']", {label: "Fighter (TST)"});
	await page.selectOption("select[aria-label='Species']", {label: "Testling (TST)"});
	await page.selectOption("select[aria-label='Background']", {label: "Sentinel (TST)"});
	await page.fill("#nc-name", "Ser Test");
	await page.fill("#nc-level", "5");
	await page.getByRole("button", {name: "Create", exact: true}).click();
	await expect(page.locator(".sheet-name")).toHaveText("Ser Test");
}

/** As the button "Create party" makes it: the party allows only the core books. */
const makeParty = () => send("post", "/api/parties", {name: "Friday Group", ruleset: "2024", sourcePolicy: {mode: "whitelist", list: defaultCoreSources("2024")}});

/** The character "Ser Test" is in the party "Friday Group". */
export async function heroJoins () {
	const {characters} = await send("get", "/api/characters");
	const {parties} = await send("get", "/api/parties");
	const hero = characters.find(c => c.name === "Ser Test");
	if (!hero.partyId) await send("post", "/api/parties/join", {partyId: parties.find(p => p.name === "Friday Group").id, characterId: hero.id});
}

export const addCharacter = fields => send("post", "/api/characters", {data: {...newCharacter({ruleset: "2024", name: fields.name}), ...fields}});

/** A homebrew file on the server. The rules data of `page` has its content afterwards. */
export async function addHomebrew (name, content) {
	await send("post", "/api/homebrew", {name, json: JSON.stringify(content)});
	const source = content._meta.sources[0].json;
	await expect.poll(async () => (await (await page.request.get("/api/data/compendium")).text()).includes(source)).toBe(true);
	await page.reload();
}

/** The page of the party with the encounters and the NPCs. */
export async function openPrepare () {
	await page.goto("/#/parties");
	await page.getByRole("link", {name: "Friday Group"}).click();
	await partyPage("Prepare").click();
}

/**
 * Waits until the server has every change of the open sheet. A sheet saves after a short delay. When the page is about to
 * close, it saves at once and says whether a change waits.
 */
export const saved = async () => {
	let quiet = 0;
	await expect.poll(async () => {
		const waits = await page.evaluate(() => !window.dispatchEvent(new Event("beforeunload", {cancelable: true})));
		quiet = waits || saving ? 0 : quiet + 1;
		return quiet;
	}, {intervals: [50]}).toBeGreaterThan(1);
};

/** The Filter button of a list, the group of a filter in the dialog, and the button that closes the dialog. */
export const filterButton = scope => scope.getByRole("button", {name: /^Filter\b/});
export const groupChip = (group, value) => page.locator(".flist__group", {hasText: group}).getByRole("button", {name: value, exact: true});
export const doneButton = () => page.getByRole("button", {name: /^Show results/});

/** The button of the builder that chooses the marked entry of the list. */
export const selectMarked = () => page.locator(".action-bar").getByRole("button", {name: /^Select /}).click();

/** An entry in the "More" menu of a character on the roster. */
export const cardMenu = async (card, name) => {
	await card.getByRole("button", {name: /^More for/}).click();
	return card.locator(".more-menu__list").getByRole("button", {name, exact: true});
};

/** A row of a class, species or background list, by its exact name. */
export const listRow = name => page.locator(".ld__row").filter({has: page.locator(".ld__name", {hasText: new RegExp(`^${name}$`)})});

/** The link to a page of the open party. */
export const partyPage = (name, p = page) => p.locator(".party-nav").getByRole("link", {name: new RegExp(`^${name}`)});

/** Start a blank character in the guided builder. */
export async function startBuilder (name) {
	await page.goto("/#/new");
	await page.fill("#nc-name", name);
	await page.getByRole("button", {name: "Create", exact: true}).click();
	await expect(page.locator(".steps")).toBeVisible();
}

/** Pick a class, species or background from its list. `change` first opens the list again after an earlier pick. */
export async function pickFromList (name, {change = false} = {}) {
	if (change) await page.getByRole("button", {name: "Change"}).click();
	await listRow(name).click();
	await selectMarked();
	await expect(page.locator(".chosen-summary")).toContainText(name);
}

export const chip = (scope, name) => scope.getByRole("button", {name, exact: true});

/** A Priest of level 3 of the Dawn subclass, with a wand and a ring that give spells. */
export function priestCharacter (name, extraLevels = [], extraPools = {}) {
	return {
		...newCharacter({ruleset: "2024", name}),
		species: {key: "testling|tst"},
		abilities: {method: "manual", base: {str: 10, dex: 10, con: 14, int: 14, wis: 16, cha: 12}},
		levels: [...[1, 2, 3].map(() => "priest|tst"), ...extraLevels].map(cls => ({class: cls, hp: null})),
		subclasses: {"priest|tst": "priest|tst|dawn|tst"},
		pools: {
			"spells:priest|tst:cantrips": ["kind word|tst"],
			"spells:priest|tst:prepared": ["mend wounds|tst", "quick word|tst", "long prayer|tst", "smite ward|tst", "grow test|tst"],
			...extraPools,
		},
		inventory: [
			{id: "wand", ref: "wand of test sparks|tst", qty: 1, equipped: true, attuned: true},
			{id: "ring", ref: "ring of test veils|tst", qty: 1, equipped: true},
		],
	};
}

export async function importCharacter (character) {
	await page.goto("/#/new");
	await chooseCharacterFile(page, {name: "character.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(character))});
	await expect(page.locator(".sheet-name")).toHaveText(character.name);
	await page.getByRole("tab", {name: "Spells"}).click();
}

export const noSideScrollNow = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);

export const spellRows = (scope, name) => scope.locator(".spell-table__row").filter({has: page.locator(".col-name button", {hasText: new RegExp(`^${name}$`)})});

/** Every die shows `n`, or its rest for a smaller die. The browser rolls the dice of a character without a party. */
export const fixDice = n => page.evaluate(value => {
	crypto.getRandomValues = list => list.fill(value - 1);
}, n);

/** Opens the closed list of a box in the builder. The whole row with its name is the button. */
export const openList = (name, on = page) => on.getByRole("button", {name: new RegExp(`^${name}\\b`), expanded: false}).click();
