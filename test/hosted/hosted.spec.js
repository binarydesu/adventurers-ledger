// The hosted edition in a real browser: a page of its own below /adventurers-ledger/, with synthetic data.
// Run: npm run build:hosted && npm run test:hosted
import fs from "node:fs/promises";
import path from "node:path";
import {test, expect} from "@playwright/test";

test.describe.configure({mode: "serial"});

const FILES = path.resolve(import.meta.dirname, "../../test-results/hosted-files");
const PORT = Number(process.env.E2E_PORT || 8110);
const COPY = `http://127.0.0.1:${PORT + 1}/tools/`;
const NO_CORS = `http://127.0.0.1:${PORT + 2}/tools/`;

let page;
const requests = [];
const blocked = [];
test.beforeAll(async ({browser}) => {
	page = await browser.newPage();
	page.on("pageerror", e => {
		throw e;
	});
	page.on("request", r => requests.push(new URL(r.url())));
	page.on("console", m => /Content Security Policy/.test(m.text()) && blocked.push(m.text()));
});

const source = () => page.getByTestId("data-source");
const useAddress = async address => {
	await source().getByRole("button", {name: "Address of a 5etools copy"}).click();
	await page.getByLabel("Address", {exact: true}).fill(address);
	await source().getByRole("button", {name: "Use this address"}).click();
};
const pickZip = file => source().locator("input[type=file]").setInputFiles(typeof file === "string" ? path.join(FILES, file) : file);

test("the first page asks for the data source, and names no source itself", async () => {
	await page.goto("./");
	await expect(page.getByRole("heading", {name: "Select your 5etools data"})).toBeVisible();
	await expect(page.locator(".page__title")).toHaveText("Adventurer's Ledger");
	await expect(page.locator(".app-nav a")).toHaveCount(0);
	expect(await page.locator("body").innerText()).not.toMatch(/github|mirror/i);
	for (const name of await fs.readdir("client/dist-hosted", {recursive: true})) {
		if (/\.(js|html|css|webmanifest)$/.test(name)) expect(await fs.readFile(path.join("client/dist-hosted", name), "utf8"), name).not.toContain("5etools-mirror");
		expect(name, "no data files").not.toMatch(/\.json$/);
	}
	// It fits on a phone.
	const size = page.viewportSize();
	await page.setViewportSize({width: 390, height: 800});
	expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
	await page.setViewportSize(size);
});

test("a wrong address says what is wrong", async () => {
	const error = source().getByRole("alert");
	await useAddress("http://5etools.example.org/");
	await expect(error).toContainText("https://");
	await useAddress(NO_CORS);
	await expect(error).toContainText("CORS");
	await useAddress(`${COPY}nothing/`);
	await expect(error).toContainText("There is no 5etools data");
});

test("a wrong ZIP says what is wrong", async () => {
	const error = source().getByRole("alert");
	await source().getByRole("button", {name: "ZIP from this device"}).click();
	await pickZip({name: "a.zip", mimeType: "application/zip", buffer: Buffer.from("no zip")});
	await expect(error).toContainText("This is not a ZIP file");
	await pickZip("no-data.zip");
	await expect(error).toContainText("There is no 5etools data");
});

test("the address of a page of the copy is enough, and pictures come from there", async () => {
	await useAddress(`${COPY}index.html`);
	await expect(page.getByText("No characters yet.")).toBeVisible();
	expect(requests.some(u => u.href === `${COPY}data/races.json`)).toBe(true);
});

test("a character can be built, played and is still there after a reload", async () => {
	await page.getByRole("button", {name: "New character"}).click();
	await page.locator("button.method", {hasText: "Quick build"}).click();
	await page.selectOption("select[aria-label='Class']", {label: "Fighter (TST)"});
	await page.selectOption("select[aria-label='Species']", {label: "Testling (TST)"});
	await page.selectOption("select[aria-label='Background']", {label: "Sentinel (TST)"});
	await page.fill("#nc-name", "Ser Hosted");
	await page.fill("#nc-level", "5");
	await page.getByRole("button", {name: "Create", exact: true}).click();
	await expect(page.locator(".sheet-name")).toHaveText("Ser Hosted");
	await page.reload();
	await expect(page.locator(".sheet-name")).toHaveText("Ser Hosted");
	await page.goto(page.url().replace(/\/sheet.*$/, "/build/species"));
	await expect.poll(() => requests.some(u => u.href.startsWith(`${COPY}img/races/`))).toBe(true);
});

test("night mode stays after a reload", async () => {
	await page.getByRole("button", {name: "Night mode"}).click();
	await expect(page.locator("body")).toHaveCSS("background-color", "rgb(28, 28, 28)");
	await page.reload();
	await expect(page.locator("body")).toHaveCSS("background-color", "rgb(28, 28, 28)");
	await page.getByRole("button", {name: "Day mode"}).click();
	await expect(page.locator("body")).toHaveCSS("background-color", "rgb(255, 255, 255)");
});

let saved;
test("the page reminds of the backup until there is one", async () => {
	await page.getByRole("link", {name: "Roster"}).click();
	const box = page.getByTestId("local-backup");
	await expect(box).toHaveClass(/alert-warning/);
	await expect(box).toContainText("You have not saved them to a file yet.");
	await page.getByRole("link", {name: "Backup & data"}).click();
	const download = page.waitForEvent("download");
	await box.getByRole("button", {name: "Save all to a file"}).click();
	saved = JSON.parse(await fs.readFile(await (await download).path(), "utf8"));
	expect(saved.characters.map(c => c.data.name)).toEqual(["Ser Hosted"]);
	await expect(box).toHaveClass(/alert-info/);
	await expect(box).toContainText("Last saved to a file: ");
});

test("a ZIP takes the place of the address, and the app then loads nothing from outside", async () => {
	await source().getByRole("button", {name: "ZIP from this device"}).click();
	await pickZip("copy.zip");
	await expect(source()).toContainText("Now in use: copy.zip");
	requests.length = 0;
	await page.getByRole("link", {name: "Roster"}).click();
	await page.reload();
	await page.locator(".card__name").click();
	await expect(page.locator(".sheet-name")).toHaveText("Ser Hosted");
	// The second part of the data has the monsters.
	await page.getByRole("tab", {name: /Companions/}).click();
	await expect(page.getByRole("button", {name: "Mock Bear"})).toBeVisible();
	expect(requests.filter(u => u.protocol.startsWith("http") && !(u.port === String(PORT) && u.pathname.startsWith("/adventurers-ledger/"))).map(String)).toEqual([]);
});

const brew = Buffer.from(JSON.stringify({_meta: {sources: [{json: "HBT", abbreviation: "HBT", full: "Hosted Brew"}]}, background: [{name: "Page Turner", source: "HBT", entries: ["Invented for this test."]}]}));
test("homebrew files stay in the browser, and a broken one says so", async () => {
	await page.getByRole("link", {name: "Backup & data"}).click();
	const box = page.getByTestId("homebrew");
	const add = (name, buffer) => box.locator("input[type=file]").setInputFiles({name, mimeType: "application/json", buffer});
	await add("not-brew.json", Buffer.from("[]"));
	await expect(box.getByRole("alert")).toContainText("not-brew.json is not a homebrew file");
	await add("brew.json", brew);
	await expect(box).toContainText("Hosted Brew");
	// The rules data can arrive while the user selects a file. The same field must still be there then.
	await page.reload();
	const field = await box.locator("input[type=file]").elementHandle();
	await expect.poll(() => page.evaluate(() => document.querySelectorAll(".spinner").length)).toBe(0);
	await page.waitForTimeout(1500);
	expect(await field.evaluate(el => el.isConnected)).toBe(true);
	await add("empty.json", Buffer.from(JSON.stringify({_meta: {sources: [{json: "HB2", full: "Empty Brew"}]}})));
	await expect(box).toContainText("Not used: 1");
	await page.getByRole("link", {name: "Roster"}).click();
	await expect(page.getByTestId("site-content")).toContainText("Not used: 1");
	await page.getByRole("link", {name: "Look at the homebrew"}).click();
	await box.getByRole("button", {name: "Remove Empty Brew"}).click();
	await page.getByRole("dialog").getByRole("button", {name: "Remove"}).click();
	await expect(box).not.toContainText("Empty Brew");
	await page.getByRole("link", {name: "Roster"}).click();
	await page.getByRole("button", {name: "New character"}).click();
	await page.locator("button.method", {hasText: "Quick build"}).click();
	await expect(page.locator("select[aria-label='Background'] option", {hasText: "Page Turner"})).toHaveCount(1);
});

test("the backup is there when the data source fails", async () => {
	await page.evaluate(() => new Promise((resolve, reject) => {
		const open = indexedDB.open("adventurers-ledger-source");
		open.onsuccess = () => {
			const tx = open.result.transaction("files", "readwrite");
			tx.objectStore("files").clear();
			tx.oncomplete = () => resolve(open.result.close());
			tx.onabort = reject;
		};
	}));
	await page.goto("./#/");
	await page.reload();
	await expect(page.locator(".alert-danger")).toContainText("class/index.json");
	await page.getByRole("link", {name: "Change the data source"}).click();
	await expect(page.getByRole("button", {name: "Save all to a file"})).toBeEnabled();
	await pickZip("copy.zip");
	await page.getByRole("link", {name: "Roster"}).click();
	await expect(page.locator(".card__name")).toHaveText("Ser Hosted");
});

test("a new browser takes the characters from the file", async ({browser}) => {
	const other = await (await browser.newContext()).newPage();
	await other.goto("./");
	await other.getByTestId("data-source").locator("input[type=file]").setInputFiles(path.join(FILES, "copy.zip"));
	await expect(other.getByText("No characters yet.")).toBeVisible();
	await other.getByTestId("local-backup").locator("input[type=file]").setInputFiles({name: "backup.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(saved))});
	await expect(other.locator(".card__name")).toHaveText("Ser Hosted");
	await other.context().close();
});

test("the tools are there, the pages of the server edition are not, and the content policy blocks nothing", async () => {
	await page.getByRole("link", {name: "Tools"}).click();
	await expect(page.getByRole("heading", {name: "Tools"})).toBeVisible();
	for (const name of ["admin", "users", "account", "homebrew"]) {
		await page.goto(`./#/${name}`);
		await expect(page.getByText("Not found.")).toBeVisible();
	}
	// The browser reports the address without CORS as an error of its own, not of the policy.
	expect(blocked).toEqual([]);
});
