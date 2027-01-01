// The hosted edition in a real browser: a plain web server with the page in a folder, and the data on another host.
// Run: WITH_DEMO=1 npm run build:hosted && npm run test:hosted
import fs from "node:fs/promises";
import path from "node:path";
import {execFileSync} from "node:child_process";
import {test, expect} from "@playwright/test";
import {writeZip} from "../../scripts/zip.mjs";
import {fixtureFiles} from "../fixtures/make-fixtures.mjs";
import {useBroker} from "./broker.mjs";

const PAGE = "./";
const DATA_PORT = Number(process.env.E2E_PORT || 8096) + 1;
const DATA = `http://127.0.0.1:${DATA_PORT}/5etools/`;

async function open (browser, options = {}) {
	const webkit = browser.browserType().name() === "webkit";
	// In WebKit, Playwright does not see the requests of a page that has a service worker. offline.spec.js tests the worker there.
	const context = await browser.newContext({...(webkit ? {serviceWorkers: "block"} : {}), ...options});
	await useBroker(context);
	const page = await context.newPage();
	const requests = [];
	page.on("pageerror", e => {
		throw e;
	});
	// The policy of the page must not block a part of the app.
	page.on("console", m => {
		if (webkit && m.text().startsWith("Refused to apply a stylesheet")) return; // the style of a screenshot by Playwright
		if (/Content Security Policy/i.test(m.text())) throw new Error(m.text());
	});
	page.on("request", r => requests.push(new URL(r.url())));
	return {page, requests};
}
async function useAddress (page, address = DATA) {
	await page.getByLabel("Address of the 5etools copy").fill(address);
	await page.getByRole("button", {name: "Use this data"}).click();
}
async function quickBuild (page, name) {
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
const nav = (page, name) => page.locator(".app-nav").getByText(name, {exact: true});

test.describe("one browser with an address", () => {
	test.describe.configure({mode: "serial"});
	let page;
	let requests;
	test.beforeAll(async ({browser}) => {
		({page, requests} = await open(browser));
	});

	test("the first page asks for the data, and offers no copy of others", async () => {
		await page.goto(PAGE);
		await expect(page.getByRole("heading", {name: "Welcome to the Adventurer's Ledger"})).toBeVisible();
		await expect(page.locator(".page__header")).toContainText("Adventurer's Ledger");
		await expect(page.locator(".app-nav")).toHaveCount(0);
		for (const role of ["button", "link"]) await expect(page.getByRole(role, {name: /github|mirror/i})).toHaveCount(0);
		const built = path.resolve(import.meta.dirname, "../../client/dist-hosted/assets");
		for (const f of await fs.readdir(built)) expect(await fs.readFile(path.join(built, f), "utf8"), f).not.toMatch(/5etools-mirror|TheGiddyLimit/);
		expect(new Set(requests.map(u => u.origin)).size, "no request to another host before the choice").toBe(1);
		const {version} = JSON.parse(await fs.readFile(path.resolve(import.meta.dirname, "../../package.json"), "utf8"));
		// The build of a test is no release, so the line also names the commit.
		const commit = execFileSync("git", ["rev-parse", "--short=7", "HEAD"], {cwd: import.meta.dirname, encoding: "utf8"}).trim();
		const shown = `${version} (${commit})`;
		await expect(page.getByRole("contentinfo")).toContainText(`Adventurer's Ledger ${shown}`);
		const form = new URL(await page.getByRole("link", {name: "Report a problem"}).getAttribute("href"));
		expect(Object.fromEntries(form.searchParams)).toEqual({template: "problem.yml", version: shown, edition: "hosted"});
		// Only a build with the data of an operator has this page (scripts/legal-page.mjs).
		const legal = (await page.request.get(new URL("legal.html", page.url()).href)).ok();
		await expect(page.getByRole("link", {name: /^(Legal notice|Privacy)/})).toHaveCount(legal ? 2 : 0);
	});

	test("a wrong address says why, and the choice stays open", async () => {
		await useAddress(page, "5e.example");
		await expect(page.getByRole("alert")).toContainText("Enter a full address");
		await useAddress(page, DATA.replace("5etools", "nothing"));
		await expect(page.getByRole("alert")).toContainText(/No answer|no 5etools data/);
		await useAddress(page, `${DATA}img/`);
		await expect(page.getByRole("alert")).toContainText("There is no 5etools data at this address");
		await useAddress(page, DATA.replace("5etools", "closed"));
		await expect(page.getByRole("alert")).toContainText("CORS");
		await page.reload();
		await expect(page.getByRole("heading", {name: "Welcome to the Adventurer's Ledger"})).toBeVisible();
	});

	test("the app starts with the data of the address", async () => {
		await useAddress(page, `${DATA}index.html`);
		await expect(page.getByText("No characters yet.")).toBeVisible();
		await expect(page.getByTestId("local-backup")).toContainText("Your characters are only in this browser.");
		for (const name of ["Homebrew", "Admin", "Users", "Sign out"]) await expect(nav(page, name)).toHaveCount(0);
		await nav(page, "Tools").click();
		await expect(page.getByRole("heading", {name: "Tools"})).toBeVisible();
		await page.goto(`${PAGE}#/admin`);
		await expect(page.getByText("Not found.")).toBeVisible();
	});

	test("the link of a GitHub repository works as the address", async ({browser}) => {
		const other = await open(browser);
		await other.page.goto(PAGE);
		await other.page.context().route("https://raw.githubusercontent.com/**", async route => {
			const rel = new URL(route.request().url()).pathname.replace("/me/copy/HEAD/", "");
			const res = await fetch(DATA + rel);
			await route.fulfill({status: res.status, body: Buffer.from(await res.arrayBuffer()), headers: {"Access-Control-Allow-Origin": "*"}});
		});
		await useAddress(other.page, "https://github.com/me/copy");
		await expect(other.page.getByText("No characters yet.")).toBeVisible();
		await other.page.context().close();
	});

	test("an address with a login: the data, the bestiary and the pictures", async ({browser}) => {
		const {page: other} = await open(browser);
		await other.goto(PAGE);
		const LOGIN = DATA.replace("5etools", "login");
		await useAddress(other, LOGIN);
		await expect(other.getByRole("alert")).toContainText("The address wants a login.");
		await other.getByLabel("User name (optional)").fill("reader");
		await other.getByLabel("Password (optional)").fill("wrong");
		await other.getByRole("button", {name: "Use this data"}).click();
		await expect(other.getByRole("alert")).toContainText("does not accept this user name and this password");
		await other.getByLabel("Password (optional)").fill("pässword");
		await other.getByRole("button", {name: "Use this data"}).click();
		await other.getByRole("button", {name: "New character"}).click();
		await quickBuild(other, "Ada Login");
		await other.getByRole("tab", {name: /Companions/}).click();
		await expect(other.getByRole("button", {name: "Mock Raven", exact: true})).toBeVisible();
		await other.goto(other.url().replace(/sheet.*$/, "build/species"));
		const picture = other.locator(".picture img").first();
		await expect(picture).toHaveAttribute("src", /^blob:/);
		await expect.poll(() => picture.evaluate(i => i.naturalWidth)).toBeGreaterThan(0);
		// The fields keep the login, but not for another host.
		await nav(other, "Game data").click();
		await expect(other.getByTestId("source-now")).toHaveText(`The data comes from ${LOGIN}.`);
		await expect(other.getByLabel("Password (optional)")).toHaveValue("pässword");
		await other.getByLabel("Address of the 5etools copy").fill("https://other.example/");
		await expect(other.getByLabel("Password (optional)")).toHaveValue("");
		await other.context().close();
	});

	test("the night mode is a switch of the app", async () => {
		await page.goto(`${PAGE}#/`);
		await nav(page, "Night mode").click();
		await expect(page.locator("html")).toHaveClass("night");
		await page.reload();
		await expect(page.locator("html")).toHaveClass("night");
		await nav(page, "Day mode").click();
		await expect(page.locator("html")).not.toHaveClass("night");
	});

	test("a character with a picture of its species, and a companion from the bestiary", async () => {
		await page.getByRole("button", {name: "New character"}).click();
		await quickBuild(page, "Ada Hosted");
		await page.getByRole("tab", {name: /Companions/}).click();
		await expect(page.getByRole("button", {name: "Mock Raven", exact: true})).toBeVisible();
		await setHp(page, "9");
		await page.goto(page.url().replace(/sheet.*$/, "build/species"));
		await expect(page.locator(".picture img").first()).toHaveAttribute("src", `${DATA}img/races/TST/Testling.png`);
		await expect.poll(() => page.locator(".picture img").first().evaluate(i => i.naturalWidth)).toBeGreaterThan(0);
	});

	test("the backup is on the roster and on the page of the data", async () => {
		await page.goto(`${PAGE}#/`);
		await expect(page.getByTestId("local-backup")).toContainText("You have not saved them to a file yet.");
		await nav(page, "Game data").click();
		await expect(page.getByTestId("source-now")).toHaveText(`The data comes from ${DATA}.`);
		const download = page.waitForEvent("download");
		await page.getByRole("button", {name: "Save all to a file"}).click();
		const saved = JSON.parse(await fs.readFile(await (await download).path(), "utf8"));
		expect(saved.characters.map(c => c.data.name)).toEqual(["Ada Hosted"]);
		await expect(page.getByTestId("local-backup")).toContainText("Last saved to a file: 20");
	});

	test("when the address is gone, the app starts with the stored data, and the source can change", async () => {
		await page.route(`${DATA}**`, route => route.abort());
		await page.goto(`${PAGE}#/`);
		await page.reload();
		await expect(page.locator(".card__name")).toHaveText("Ada Hosted");
		await nav(page, "Game data").click();
		await expect(page.getByRole("button", {name: "Save all to a file"})).toBeEnabled();
		await useAddress(page);
		await expect(page.getByRole("alert")).toContainText("No answer that the browser may read");
		await page.unroute(`${DATA}**`);
		await page.goto(`${PAGE}#/`);
		await page.reload();
		await expect(page.locator(".card__name")).toHaveText("Ada Hosted");
	});

	test("homebrew files: add, refuse and delete", async () => {
		await page.goto(`${PAGE}#/data`);
		const input = page.getByTestId("homebrew").locator("input[type=file]");
		const file = (name, json) => ({name, mimeType: "application/json", buffer: Buffer.from(typeof json === "string" ? json : JSON.stringify(json))});
		const brew = {_meta: {sources: [{json: "HBX", full: "Test Brew", abbreviation: "HBX"}]}, race: [{name: "Brewling", source: "HBX", size: ["M"], speed: 30, entries: ["A test."]}]};
		await input.setInputFiles(file("broken.json", "no json"));
		await expect(page.getByText("broken: Invalid JSON")).toBeVisible();
		await input.setInputFiles(file("my-brew.json", brew));
		await expect(page.getByTestId("homebrew")).toContainText("my-brew");
		await expect(page.getByRole("button", {name: "Add homebrew files"})).toBeEnabled();
		await input.setInputFiles(file("again.json", brew));
		await expect(page.getByText("again: \"my-brew\" has this source already")).toBeVisible();

		await page.goto(`${PAGE}#/`);
		await expect(page.getByTestId("site-content")).toContainText("Homebrew files in use: 1.");
		const species = page.locator("select[aria-label='Species'] option");
		await page.goto(`${PAGE}#/new`);
		await page.locator("button.method", {hasText: "Quick build"}).click();
		await expect(species.filter({hasText: "Brewling (HBX)"})).toHaveCount(1);

		await page.goto(`${PAGE}#/data`);
		await page.getByRole("button", {name: "Delete my-brew"}).click();
		await page.getByRole("dialog").getByRole("button", {name: "Delete files (1)"}).click();
		await expect(page.getByTestId("homebrew")).toContainText("No homebrew files yet.");
		await page.goto(`${PAGE}#/`);
		await expect(page.locator(".card__name")).toHaveText("Ada Hosted");
		await expect(page.getByTestId("site-content")).toHaveCount(0);
	});

	test("homebrew files: a file that needs a missing source is stored, and the page names the source", async ({browser}) => {
		const {page: other} = await open(browser);
		await other.goto(`${PAGE}#/data`);
		await useAddress(other);
		const panel = other.getByTestId("homebrew");
		const brew = {
			_meta: {sources: [{json: "HBN", full: "Needy Brew"}], includes: {spell: ["SomeGuide"]}, dependencies: {monster: ["MM"]}},
			feat: [{name: "Needy Feat", source: "HBN", entries: ["x"]}],
		};
		await panel.locator("input[type=file]").setInputFiles({name: "needy.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(brew))});
		await expect(panel.getByText("needy needs these sources, which you do not have: SomeGuide. Add their files too.")).toBeVisible();
		await expect(panel.locator(".own-brews__list li")).toHaveCount(1);
		await expect(panel.getByRole("button", {name: "Start again now"})).toBeVisible();
		await other.context().close();
	});

	test("homebrew files: search, select all and delete the selected ones", async ({browser}) => {
		const {page: other} = await open(browser);
		await other.goto(`${PAGE}#/data`);
		await useAddress(other); // the app starts again on this page, and then it has the homebrew
		const panel = other.getByTestId("homebrew");
		const file = (name, source) => ({name: `${name}.json`, mimeType: "application/json", buffer: Buffer.from(JSON.stringify({_meta: {sources: [{json: source, full: name, abbreviation: source}]}, feat: [{name, source, entries: ["x"]}]}))});
		await panel.locator("input[type=file]").setInputFiles([file("Red Book", "RedB"), file("Red Atlas", "RedA"), file("Blue Book", "BluB")]);
		const rows = panel.locator(".own-brews__list li");
		await expect(rows).toHaveCount(3);
		await expect(panel.getByRole("button", {name: "Delete", exact: true})).toBeDisabled();
		// "Select all" counts only for what the search shows.
		await panel.getByLabel("Search the files").fill("red");
		await expect(rows).toHaveCount(2);
		await panel.getByLabel("Select all shown (2)").check();
		await panel.getByLabel("Search the files").fill("");
		await expect(panel.getByLabel("Select all (3)")).not.toBeChecked();
		await expect(panel.getByRole("status").filter({hasText: "2 selected"})).toBeVisible();
		await panel.getByRole("button", {name: "Delete", exact: true}).click();
		const dialog = other.getByRole("dialog");
		await expect(dialog.locator("li")).toHaveCount(2);
		await dialog.getByRole("button", {name: "Delete files (2)"}).click();
		await expect(rows).toHaveCount(1);
		await expect(rows).toContainText("Blue Book");
		await panel.getByLabel("Select all (1)").check();
		await panel.getByRole("button", {name: "Delete", exact: true}).click();
		await dialog.getByRole("button", {name: "Delete files (1)"}).click();
		await expect(panel).toContainText("No homebrew files yet.");
		await other.context().close();
	});

	test("homebrew from GitHub: one file, and the list of a repository", async ({browser}) => {
		const brew = (id, extra = {}) => ({_meta: {sources: [{json: id, full: `Brew ${id}`, abbreviation: id}], ...extra}, race: [{name: `Ling ${id}`, source: id, size: ["M"], speed: 30, entries: ["A test."]}]});
		const paths = {HBA: "race/Tester; First.json", HBB: "race/Tester; Second.json", HBD: "race/Tester; Fourth.json", HBE: "race/Tester; Broken.json"};
		const files = {
			"_generated/index-meta.json": {"Tester; First.json": {n: ["Brew HBA"], a: ["HBA"]}, "Tester; Second.json": {n: ["Brew HBB"], a: ["HBB"], e: 1}, "Tester; Fourth.json": {n: ["Brew HBD"], a: ["HBD"], p: 1}, "Tester; Broken.json": {n: ["Brew HBE"], a: ["HBE"], p: 1}},
			"_generated/index-props.json": {race: {[paths.HBA]: "race", [paths.HBB]: "race", [paths.HBD]: "race", [paths.HBE]: "race"}},
			"_generated/index-sources.json": paths,
			"_generated/index-timestamps.json": {[paths.HBA]: {a: 1700000000, m: 1760000000}, [paths.HBB]: {a: 1700000000, m: 1e300}, [paths.HBD]: {m: 1760000000}, [paths.HBE]: {m: 1760000000}},
			[paths.HBA]: brew("HBA"),
			[paths.HBB]: brew("HBB", {dependencies: {race: ["HBA"]}}),
			[paths.HBD]: brew("HBD"),
			[paths.HBE]: {_meta: {sources: []}},
			"race/Tester; Third.json": brew("HBC"),
		};
		const other = (await open(browser)).page;
		await other.context().route("https://raw.githubusercontent.com/me/brew/**", route => {
			const body = files[decodeURIComponent(new URL(route.request().url()).pathname).replace(/^\/me\/brew\/(HEAD|main)\//, "")];
			return route.fulfill({status: body ? 200 : 404, body: JSON.stringify(body || null), headers: {"Access-Control-Allow-Origin": "*"}});
		});
		await other.goto(PAGE);
		await useAddress(other);
		await expect(other.getByText("No characters yet.")).toBeVisible();
		await other.goto(`${PAGE}#/data`);
		const panel = other.getByTestId("homebrew");
		const openAddress = async address => {
			await panel.getByLabel("Address of a homebrew file or repository").fill(address);
			await panel.getByRole("button", {name: "Open the address"}).click();
		};
		await openAddress("https://github.com/me/brew/blob/main/race/Nothing.json");
		await expect(panel.getByRole("alert")).toContainText("There is no file at this address.");
		await openAddress("https://github.com/me/brew/tree/main/race");
		await expect(panel).toContainText("There is no list of homebrew files at this address");
		await openAddress("https://github.com/me/brew/blob/main/race/Tester;%20Third.json");
		await expect(panel.getByRole("button", {name: "Delete Tester; Third"})).toBeVisible();
		// The address stays in its field after the new start, and homebrew stands above the characters.
		await expect(panel.getByLabel("Address of a homebrew file or repository")).toHaveValue("https://github.com/me/brew/blob/main/race/Tester;%20Third.json");
		expect(await other.locator(".game-data .panel__title, .game-data .section-title").allTextContents()).toEqual(["Source of the rules data", "Homebrew", "Your characters and parties"]);

		await openAddress("https://github.com/me/brew");
		await panel.locator("tr", {hasText: "Second"}).getByRole("button", {name: "Load"}).click();
		await expect(panel).toContainText("Loading a file it needs first: First");
		for (const name of ["First", "Second", "Tester; Third"]) await expect(panel.getByRole("button", {name: `Delete ${name}`})).toBeVisible();
		await expect(panel.getByRole("button", {name: "In this browser"})).toHaveCount(2);
		await expect(panel.getByRole("button", {name: "Show a random entry of the list"})).toHaveCount(0);
		// A partner file that does not work does not stop the others.
		await panel.getByRole("button", {name: "Load all partner content (2)"}).click();
		await expect(other.getByRole("dialog")).toContainText("to this browser");
		await other.getByRole("dialog").getByRole("button", {name: "Load", exact: true}).click();
		await expect(panel).toContainText("Partner content: 1 of 2 files loaded.");
		await expect(panel).toContainText("Could not load Broken");
		await expect(panel.getByRole("button", {name: "Load all partner content (1)"})).toBeVisible();
		// The page loads again. A change of the address before that would get lost.
		const again = other.waitForEvent("load");
		await panel.getByRole("button", {name: "Start again now"}).click();
		await again;
		await other.goto(`${PAGE}#/`);
		await expect(other.getByTestId("site-content")).toContainText("Homebrew files in use: 4.");
		await other.context().close();
	});

	test("the app asks only its own folder and the address of the user", async () => {
		const page0 = new URL(page.url());
		const others = requests.filter(u => !["blob:", "data:"].includes(u.protocol) && !(u.origin === page0.origin && u.pathname.startsWith("/adventurers-ledger/")) && !u.href.startsWith(`http://127.0.0.1:${DATA_PORT}/`));
		expect(others.map(String)).toEqual([]);
	});
});

test("a ZIP file on a phone: the data stays in the browser", async ({browser}, info) => {
	const zip = info.outputPath("5etools.zip");
	await fs.mkdir(path.dirname(zip), {recursive: true});
	await writeZip(zip, "5etools-src-main", [], Object.entries(fixtureFiles()).map(([name, data]) => [`data/${name}`, JSON.stringify(data)]));
	const {page, requests} = await open(browser, {viewport: {width: 390, height: 800}});
	await page.goto(PAGE);
	await page.getByRole("button", {name: "ZIP file"}).click();
	const input = page.getByTestId("source").locator("input[type=file]");
	await input.setInputFiles({name: "x.zip", mimeType: "application/zip", buffer: Buffer.from("This is a text. ".repeat(10))});
	await expect(page.getByRole("alert")).toContainText("This is not a ZIP file");
	expect(await page.evaluate(() => document.scrollingElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
	await input.setInputFiles(zip);
	await expect(page.getByText("No characters yet.")).toBeVisible();
	await page.reload();
	await page.getByRole("button", {name: "New character"}).click();
	await quickBuild(page, "Zip Hero");
	await page.getByRole("tab", {name: /Companions/}).click();
	await expect(page.getByRole("button", {name: "Mock Raven", exact: true})).toBeVisible();
	// No pictures, and no empty frames for them.
	await page.goto(page.url().replace(/sheet.*$/, "build/species"));
	await expect(page.locator(".action-bar")).toBeVisible();
	await expect(page.locator(".picture")).toHaveCount(0);
	await page.goto(`${PAGE}#/data`);
	await expect(page.getByTestId("source-now")).toContainText("5etools.zip");
	expect(await page.evaluate(() => document.scrollingElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
	expect(requests.filter(u => !["blob:", "data:"].includes(u.protocol) && !u.pathname.startsWith("/adventurers-ledger/")).map(String)).toEqual([]);
	await page.context().close();
});

test("two browsers at one table: the player opens the link and takes over the data of the DM", async ({browser}) => {
	test.slow(); // it takes about 13 seconds, also on an idle computer
	const [{page: dm}, {page: player}, {page: late}] = [await open(browser), await open(browser), await open(browser)];
	// The same data at an address that is not on this computer.
	const FAR = "https://data.example/5etools/";
	const {page: third} = await open(browser);
	for (const page of [dm, player, third]) {
		await page.context().route(`${FAR}**`, async route => {
			const response = await page.request.get(route.request().url().replace(FAR, DATA));
			await route.fulfill({status: response.status(), body: await response.body(), headers: {"Access-Control-Allow-Origin": "*"}});
		});
	}
	await dm.goto(`${PAGE}#/parties`);
	await useAddress(dm);
	await expect(dm.locator("#player-name")).toBeVisible();
	await dm.goto(`${PAGE}#/data`);
	const brew = {_meta: {sources: [{json: "HBT", full: "Table Brew", abbreviation: "HBT"}]}, race: [{name: "Tableling", source: "HBT", size: ["M"], speed: 30, entries: ["A test."]}]};
	await dm.getByTestId("homebrew").locator("input[type=file]").setInputFiles({name: "table-brew.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(brew))});
	await expect(dm.getByRole("button", {name: "Delete table-brew"})).toBeVisible();
	await dm.goto(`${PAGE}#/parties`);
	await dm.fill("#player-name", "Mira");
	await dm.fill("#pc-name", "The Testers");
	await dm.getByRole("button", {name: "Create party"}).click();
	await expect(dm.locator(".party-head__name")).toHaveText("The Testers");
	await dm.getByRole("button", {name: "Open the table"}).click();
	await expect(dm.getByTestId("table")).toContainText("The table is open.");
	const share = dm.getByLabel("New players can use my rules data and my homebrew");
	await expect(share).toBeChecked();
	const link = await dm.getByLabel("Invite link").inputValue();
	expect(link).toMatch(/\/adventurers-ledger\/#\/join\/[A-Z2-7]{26}\.[A-Z2-7]{26}\?p=[A-Za-z0-9_-]+$/);

	// No other computer can read the address of the tests, so the player gets only the homebrew.
	await expect(dm.getByTestId("table")).toContainText("Only this computer can read the address of your data");
	await late.goto(link);
	await expect(late.getByTestId("dm-data")).toContainText("only their own computer can read");
	await late.getByRole("button", {name: "Load the homebrew of my DM"}).click();
	await expect(late.getByTestId("dm-data")).toContainText("Now choose your rules data below.");
	await late.context().close();
	const partyUrl = dm.url();
	await dm.goto(`${PAGE}#/data`);
	await useAddress(dm, FAR);
	await expect(dm.getByTestId("source-now")).toContainText(FAR);
	await dm.goto(partyUrl);
	await expect(dm.getByTestId("table")).toContainText("Whoever opens the invite link sees the address of your data");
	await expect(dm.getByTestId("table")).toContainText("The table is open.");

	await player.goto(link);
	await expect(player.getByText("You opened an invite link.")).toBeVisible();
	const offer = player.getByTestId("dm-data");
	await expect(offer).toContainText(FAR);
	await expect(offer).toContainText("Homebrew files (1): table-brew.");
	const size = player.viewportSize();
	await player.setViewportSize({width: 390, height: 800});
	expect(await player.evaluate(() => document.scrollingElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
	await player.setViewportSize(size);
	// The DM can switch it off, and the player then chooses the data.
	await dm.getByRole("button", {name: "Invite link"}).click();
	await share.click();
	await expect(share).not.toBeChecked();
	await player.reload();
	await expect(offer).toContainText("Your DM does not share the rules data.");
	await expect(player.getByLabel("Address of the 5etools copy")).toHaveValue("");
	await share.click();
	await expect(share).toBeChecked();
	await player.reload();
	await offer.getByRole("button", {name: "Use the data of my DM"}).click();
	// The page of the party follows by itself, with the invite in its field.
	await expect(player.locator("#pj-code")).toHaveValue(link.split("/join/")[1]);
	await player.goto(`${PAGE}#/data`);
	await expect(player.getByTestId("source-now")).toContainText(FAR);
	await expect(player.getByRole("button", {name: "Delete table-brew"})).toBeVisible();

	// An address with a login: the table does not send the login, and the player enters it.
	await dm.goto(`${PAGE}#/data`);
	await dm.getByLabel("User name (optional)").fill("reader");
	await dm.getByLabel("Password (optional)").fill("secret");
	// The app starts again. The page looks the same before and after that.
	const started = dm.waitForEvent("load");
	await useAddress(dm, FAR);
	await started;
	await expect(dm.getByTestId("homebrew")).toBeVisible();
	await dm.goto(partyUrl);
	await expect(dm.getByTestId("table")).toContainText("The app does not send your user name and your password.");
	await expect(dm.getByTestId("table")).toContainText("The table is open.");
	await third.goto(link);
	const useIt = third.getByRole("button", {name: "Use the data of my DM"});
	await expect(useIt).toBeDisabled();
	await third.getByTestId("dm-data").getByLabel("User name").fill("reader");
	await third.getByTestId("dm-data").getByLabel("Password").fill("secret");
	await useIt.click();
	await expect(third.locator("#pj-code")).toHaveValue(link.split("/join/")[1]);
	await third.context().close();
	await player.goto(link);
	await player.getByRole("link", {name: "New character"}).click();
	await player.selectOption("#nc-party", "");
	await quickBuild(player, "Ser Remote");
	await player.goto(`${PAGE}#/parties`);
	await player.selectOption("#pj-char", {index: 1});
	await player.fill("#player-name", "Paul");
	await player.getByRole("button", {name: "Join party"}).click();
	await player.getByRole("dialog").getByRole("button", {name: "Stay in the party"}).click();
	await expect(player.locator(".party-head .live-dot")).toHaveText("Live");
	await expect(dm.getByTestId("table")).toContainText("Players connected: 1");

	await player.goto(`${PAGE}#/`);
	await player.locator(".card__name").click();
	await setHp(player, "11");
	await dm.goto(`${PAGE}#/c/${player.url().split("/c/")[1]}`);
	await expect(dm.getByLabel("Current", {exact: true})).toHaveValue("11");
	await setHp(dm, "7");
	await expect(player.getByLabel("Current", {exact: true})).toHaveValue("7");
	await dm.context().close();
	await player.context().close();
});

test("a character without a party has its own allowed sources", async ({browser}) => {
	const {page} = await open(browser);
	await page.goto(PAGE);
	await useAddress(page);
	await expect(page.getByText("No characters yet.")).toBeVisible(); // the app opens the roster when the data is there
	await page.goto(`${PAGE}#/new`);
	const mode = page.getByRole("combobox", {name: "Allowed sources"});
	const source = id => page.locator(`.sources-list label[title="${id}"] input`);
	const species = page.locator("select[aria-label='Species']");

	// The choice counts for the lists of the page, and an empty list is no choice.
	await page.locator("button.method", {hasText: "Quick build"}).click();
	await expect(species).toContainText("Testling (TST)");
	const own = page.getByTestId("own-sources");
	await own.locator("summary").click();
	await mode.selectOption("whitelist");
	await expect(own).toContainText("Select at least one source.");
	await expect(species.locator("option")).toHaveCount(1);
	await source("TST").check();
	await expect(own.locator("summary")).toHaveText("Sources: 1 selected");
	await expect(species).toContainText("Testling (TST)");
	await expect(species).not.toContainText("(TS1)");
	await quickBuild(page, "Own Books");

	// The builder has the same choice, and the lists follow it.
	const address = page.url().replace(/\/sheet.*$/, "");
	await page.goto(`${address}/build/class`);
	await page.getByRole("button", {name: "Sources: 1 selected"}).click();
	await expect(source("TST")).toBeChecked();
	await page.getByRole("dialog").getByRole("button", {name: "Close"}).last().click();

	// On the sheet, a source that is off switches off its parts. They come back with the source.
	const choose = async value => {
		await page.getByRole("button", {name: "More", exact: true}).click();
		await page.getByRole("button", {name: "Allowed sources"}).click();
		await mode.selectOption(value);
	};
	// Each choice counts at once, so the dialog has no button to save.
	const close = () => page.getByRole("dialog").getByRole("button", {name: "Close", exact: true}).last().click();
	await page.goto(`${address}/sheet`);
	await choose("blacklist");
	await expect(source("TST")).toBeChecked();
	await close();
	const off = page.getByTestId("blocked-parts");
	await off.getByRole("button", {name: "Details"}).click();
	await expect(off).toContainText("Your allowed sources switch off some parts of this character");
	// The app saves a moment after the change. A reload before that would lose it.
	await expect.poll(() => page.evaluate(() => new Promise(resolve => {
		const open = indexedDB.open("adventurers-ledger");
		open.onsuccess = () => {
			const all = open.result.transaction("rows").objectStore("rows").getAll();
			all.onsuccess = () => {
				open.result.close();
				resolve(all.result.find(r => r.key.startsWith("characters/")).doc.data.sourcePolicy.mode);
			};
		};
	}))).toBe("blacklist");
	await page.reload();
	await expect(off).toBeVisible();
	await choose("all");
	await close();
	await expect(off).toHaveCount(0);

	// In a party, the sources of the party count.
	await page.goto(`${PAGE}#/parties`);
	await page.fill("#player-name", "Mira");
	await page.fill("#pc-name", "The Testers");
	await page.getByRole("button", {name: "Create party"}).click();
	await expect(page.locator(".party-head__name")).toBeVisible();
	await page.goto(`${PAGE}#/new`);
	await page.selectOption("#nc-party", {label: "The Testers (2024)"});
	await expect(own).toHaveCount(0);
	await page.context().close();
});

test("two tabs: one deletes homebrew, and the browser closes the database of the other", async ({browser}) => {
	const {page: first} = await open(browser);
	const context = first.context();
	await context.addInitScript(() => {
		window.openBases = [];
		const {open} = IDBFactory.prototype;
		IDBFactory.prototype.open = function (...args) {
			const req = open.apply(this, args);
			req.addEventListener("success", () => window.openBases.push(req.result));
			return req;
		};
	});
	await first.goto(PAGE);
	await useAddress(first);
	await expect(first.getByText("No characters yet.")).toBeVisible();
	await first.goto(`${PAGE}#/data`);
	const brew = {_meta: {sources: [{json: "TwoTabs", full: "Two Tabs"}]}, feat: [{name: "Tab Feat", source: "TwoTabs", entries: ["x"]}]};
	await first.getByTestId("homebrew").locator("input[type=file]").setInputFiles({name: "two-tabs.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(brew))});
	const file = page => page.getByRole("button", {name: "Delete two-tabs"});
	await expect(file(first)).toBeVisible();

	const second = await context.newPage();
	await second.goto(`${PAGE}#/data`);
	await expect(file(second)).toBeVisible();
	await file(first).click();
	await first.getByRole("dialog").getByRole("button", {name: /^Delete/}).click();
	await expect(file(first)).toHaveCount(0);
	await second.getByRole("link", {name: "Roster"}).click();
	await second.getByRole("link", {name: "Game data"}).click();
	await expect(second.getByTestId("homebrew")).toBeVisible();
	await expect(file(second)).toHaveCount(0);

	await second.goto(`${PAGE}#/new`);
	await quickBuild(second, "Sir Tab");
	await expect.poll(() => second.evaluate(() => {
		for (const db of window.openBases) db.close();
		return window.openBases.length;
	})).toBeGreaterThan(0);
	await setHp(second, "5");
	await first.goto(second.url());
	// The sheet saves after a short delay.
	await expect(async () => {
		await first.reload();
		await expect(first.getByLabel("Current", {exact: true})).toHaveValue("5", {timeout: 1500});
	}).toPass({timeout: 15_000});
	await context.close();
});
