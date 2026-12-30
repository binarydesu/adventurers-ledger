// The ways to keep the characters for a long time: the promise of the browser, the app on the device, and the file in a
// folder. The browser of the tests cannot show its own windows, so a stand-in answers for them. The folder is real: it is
// one of the private folders that a page can have.
import fs from "node:fs/promises";
import {test, expect} from "@playwright/test";
import {newCharacter} from "../../shared/character.js";
import {json, onlyChromium, openPhone} from "../helpers/phone-pages.mjs";

const PAGE = "./";
const DATA = `http://127.0.0.1:${Number(process.env.E2E_PORT || 8096) + 1}/5etools/`;

async function start (page) {
	await page.goto(PAGE);
	await page.getByLabel("Address of the 5etools copy").fill(DATA);
	await page.getByRole("button", {name: "Use this data"}).click();
	await expect(page.getByText("No characters yet.")).toBeVisible();
}
async function add (page, name) {
	await page.getByTestId("local-backup").locator("input[type=file]").setInputFiles(json("character", newCharacter({ruleset: "2024", name})));
	await expect(page.getByRole("link", {name})).toBeVisible();
}
const openDialog = async page => {
	await page.getByRole("button", {name: "How to keep them safe"}).click();
	return page.getByRole("dialog");
};
/** The names in each file of the folder. While the app writes a file, it can be empty, or nobody can read it. */
const files = page => page.evaluate(async () => {
	const folder = await (await navigator.storage.getDirectory()).getDirectoryHandle("Cloud", {create: true});
	const out = {};
	for await (const [name, file] of folder.entries()) {
		const text = await file.getFile().then(f => f.text()).catch(() => "");
		out[name] = text ? JSON.parse(text).characters.map(c => c.data.name) : [];
	}
	return out;
});
/** The user goes to another tab or program. */
const leave = page => page.evaluate(() => {
	Object.defineProperty(document, "visibilityState", {value: "hidden", configurable: true});
	document.dispatchEvent(new Event("visibilitychange"));
	delete document.visibilityState;
});

test("a folder gets each change, also after a new start and after a new permission", async ({browserName, page}) => {
	test.skip(browserName === "webkit", "Safari cannot show the window for a folder, and WebKit cannot store a folder.");
	await page.addInitScript(() => {
		window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle("Cloud", {create: true});
		const right = () => localStorage.getItem("test.right") || "granted";
		FileSystemHandle.prototype.queryPermission = async () => right();
		FileSystemHandle.prototype.requestPermission = async () => {
			localStorage.setItem("test.right", "granted");
			return "granted";
		};
		const create = FileSystemFileHandle.prototype.createWritable;
		FileSystemFileHandle.prototype.createWritable = function (...args) {
			if (localStorage.getItem("test.broken")) throw new DOMException("gone", "NotFoundError");
			return create.apply(this, args);
		};
	});
	await start(page);

	// Without a character, there is no file yet.
	const dialog = await openDialog(page);
	await dialog.getByRole("button", {name: "Choose a folder"}).click();
	await expect(page.getByTestId("keep-folder")).toContainText("The file comes with your first character.");
	await page.keyboard.press("Escape");
	expect(await files(page)).toEqual({});

	await add(page, "Ada");
	await expect(page.getByTestId("local-backup")).toContainText("saves each change to the folder \"Cloud\"");
	await leave(page);
	await expect.poll(async () => Object.values(await files(page))).toEqual([["Ada"]]);
	const [name] = Object.keys(await files(page));
	expect(name).toMatch(/^adventurers-ledger-[0-9a-f]{4}\.json$/);
	// The file counts as a save, so nothing asks for one.
	await expect(page.getByTestId("local-backup")).toContainText("Last saved to a file: 20");
	await expect(page.getByRole("button", {name: /^Not saved to a file yet/})).toHaveCount(0);

	// A new start goes on with the same file.
	await page.reload();
	await add(page, "Ben");
	await leave(page);
	await expect.poll(async () => (await files(page))[name]?.toSorted()).toEqual(["Ada", "Ben"]);

	// The browser forgets the permission. The page says so beside the title, and one click is enough.
	await page.evaluate(() => localStorage.setItem("test.right", "prompt"));
	await page.reload();
	await expect(page.getByTestId("local-backup")).toContainText("The browser asks for your permission again.");
	await add(page, "Cid");
	await leave(page);
	expect((await files(page))[name]).toHaveLength(2);
	await page.getByRole("button", {name: "Allow saving to the folder again"}).click();
	await expect.poll(async () => (await files(page))[name]).toHaveLength(3);
	await expect(page.getByRole("button", {name: "Allow saving to the folder again"})).toHaveCount(0);

	// The folder is gone.
	await page.evaluate(() => localStorage.setItem("test.broken", "1"));
	await add(page, "Dot");
	await leave(page);
	await expect(page.getByTestId("local-backup")).toContainText("The app cannot write to the folder.");
	await expect(page.getByRole("button", {name: "Saving to the folder stopped"})).toBeVisible();
	await page.evaluate(() => localStorage.removeItem("test.broken"));
	await openDialog(page);
	await dialog.getByRole("button", {name: "Choose a folder"}).click();
	await expect.poll(async () => (await files(page))[name]).toHaveLength(4);
	expect(Object.keys(await files(page))).toEqual([name]);

	// After "Stop", the file stays as it is.
	await dialog.getByRole("button", {name: "Stop saving to the folder"}).click();
	await expect(dialog.getByRole("button", {name: "Choose a folder"})).toBeVisible();
	await page.keyboard.press("Escape");
	await add(page, "Eve");
	await leave(page);
	expect((await files(page))[name]).toHaveLength(4);
});

test("a browser without data does not empty the file", async ({browserName, page}) => {
	test.skip(browserName === "webkit", "Safari cannot show the window for a folder, and WebKit cannot store a folder.");
	await page.addInitScript(() => {
		window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle("Cloud", {create: true});
		FileSystemHandle.prototype.queryPermission = async () => "granted";
	});
	await start(page);
	await add(page, "Ada");
	const dialog = await openDialog(page);
	await dialog.getByRole("button", {name: "Choose a folder"}).click();
	await expect(page.getByTestId("keep-folder")).toContainText("Last saved:");
	await page.evaluate(() => new Promise(resolve => {
		const open = indexedDB.open("adventurers-ledger");
		open.onsuccess = () => {
			const tx = open.result.transaction("rows", "readwrite");
			const all = tx.objectStore("rows").getAllKeys();
			all.onsuccess = () => all.result.filter(k => k.startsWith("characters/")).forEach(k => tx.objectStore("rows").delete(k));
			tx.oncomplete = () => resolve(open.result.close());
		};
	}));
	await page.reload();
	await expect(page.getByText("No characters yet.")).toBeVisible();
	await leave(page);
	await page.waitForTimeout(500);
	expect(Object.values(await files(page))).toEqual([["Ada"]]);
});

test("the app asks the browser once to keep the data, and shows the answer", async ({page}) => {
	await page.addInitScript(() => {
		window.asked = 0;
		StorageManager.prototype.persisted = async () => false;
		StorageManager.prototype.persist = async () => ++window.asked > 2;
	});
	await start(page);
	const before = await page.evaluate(() => window.asked);
	expect(before).toBeLessThanOrEqual(1);
	await add(page, "Ada");
	await add(page, "Ben");
	await expect.poll(() => page.evaluate(() => window.asked)).toBe(1);
	const dialog = await openDialog(page);
	await expect(page.getByTestId("keep-state")).toContainText("can delete them");
	const ask = dialog.getByRole("button", {name: "Ask the browser to keep them"});
	await ask.click();
	await expect(dialog.getByRole("status")).toContainText("The browser did not agree.");
	await ask.click();
	await expect(page.getByTestId("keep-state")).toContainText("This browser agreed to keep them");
	await expect(ask).toHaveCount(0);
	await expect(dialog.getByRole("status")).toHaveCount(0);
});

test("Chrome offers to install the app", async ({page, browserName}) => {
	test.skip(...onlyChromium(browserName, "the offer to install a page"));
	await start(page);
	const dialog = await openDialog(page);
	await expect(dialog.getByText("Install the app")).toHaveCount(0);
	await page.evaluate(() => {
		const event = new Event("beforeinstallprompt", {cancelable: true});
		event.prompt = async () => {
			window.prompted = event.defaultPrevented;
			window.dispatchEvent(new Event("appinstalled"));
		};
		window.dispatchEvent(event);
	});
	await dialog.getByRole("button", {name: "Install now"}).click();
	await expect.poll(() => page.evaluate(() => window.prompted)).toBe(true);
	await expect(dialog.getByText("Install the app")).toHaveCount(0);
});

test("an iPhone gets the steps for the home screen, and the app with the icon does not", async ({browser}) => {
	const {page, check, done} = await openPhone(browser, 320);
	await page.addInitScript(() => {
		window.GestureEvent = class extends Event {};
		Object.defineProperty(navigator, "maxTouchPoints", {value: 5}); // Playwright sets it only in Chromium
		delete window.showDirectoryPicker;
		if (localStorage.getItem("test.icon")) Object.defineProperty(navigator, "standalone", {value: true});
	});
	await start(page);
	await add(page, "Ada");
	await expect(page.getByTestId("local-backup")).toContainText("7 days");
	const dialog = await openDialog(page);
	await expect(dialog.locator("li")).toHaveCount(4);
	await expect(dialog).toContainText("Add to Home Screen");
	await expect(dialog).toContainText("This browser cannot do this.");
	await check("keep the characters safe, iPhone");
	await dialog.getByRole("button", {name: "Close"}).last().click();
	// Safari can delete the data after 7 days, so the file is due after one day.
	await page.evaluate(() => {
		localStorage.setItem("ledger.savedAt", JSON.stringify("2026-01-01"));
		localStorage.setItem("ledger.unsavedSince", JSON.stringify(new Date(Date.now() - 2 * 86_400_000).toISOString()));
	});
	await page.reload();
	const due = page.locator(".roster-title__due");
	await expect(due).toBeVisible();
	await page.evaluate(() => localStorage.setItem("test.icon", "1"));
	await page.reload();
	await expect(page.getByTestId("local-backup")).toBeVisible();
	await expect(page.getByTestId("local-backup")).not.toContainText("7 days");
	await expect(due).toHaveCount(0);
	await openDialog(page);
	await expect(dialog.locator("li")).toHaveCount(0);
	await done();
});

const BREW = {_meta: {sources: [{json: "KeepBrew", full: "Kept Homebrew"}]}, feat: [{name: "Careful Keeper", source: "KeepBrew", entries: ["You lose nothing."]}]};
const loadFile = (page, buffer) => page.getByTestId("local-backup").locator("input[type=file]")
	.setInputFiles({name: "backup.json", mimeType: "application/json", buffer});

test("the file takes the characters, the homebrew, the settings and the address of the data to a new browser", async ({browser}) => {
	const old = await (await browser.newContext()).newPage();
	await start(old);
	await add(old, "Ada");
	await old.goto(`${PAGE}#/data`);
	await old.getByTestId("homebrew").locator("input[type=file]").first().setInputFiles(json("Kept Homebrew", BREW));
	await expect(old.getByRole("button", {name: "Delete Kept Homebrew"})).toBeVisible();
	await old.evaluate(() => localStorage.setItem("ledger.night", "true"));
	const download = old.waitForEvent("download");
	await old.getByRole("button", {name: "Save all to a file"}).click();
	const buffer = await fs.readFile(await (await download).path());
	await expect(old.getByText("All is saved to a file.")).toBeVisible();
	await old.context().close();

	const next = await (await browser.newContext()).newPage();
	await next.goto(PAGE);
	await expect(next.getByRole("button", {name: "Save all to a file"})).toHaveCount(0);
	await loadFile(next, buffer);
	await expect(next.getByText("Characters: 1 added")).toBeVisible();
	await expect(next.getByText("Homebrew: 1 files added.")).toBeVisible();
	await expect(next.locator("html")).toHaveClass(/night/);
	const offer = next.getByTestId("address-of-file");
	await expect(offer).toContainText(DATA);
	await offer.getByRole("button", {name: "Use this address"}).click();
	await expect(next.getByRole("link", {name: "Ada"})).toBeVisible();
	await next.goto(`${PAGE}#/data`);
	await expect(next.getByTestId("source-now")).toHaveText(`The data comes from ${DATA}.`);
	await expect(next.getByRole("button", {name: "Delete Kept Homebrew"})).toBeVisible();
	await next.context().close();
});

test("the folder gets the homebrew in its own file, and the first save of a day keeps the file of the day before", async ({browserName, page}) => {
	test.skip(browserName === "webkit", "Safari cannot show the window for a folder, and WebKit cannot store a folder.");
	await page.clock.install({time: new Date(2026, 11, 18, 20)}); // a Friday
	await page.addInitScript(() => {
		window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle("Cloud", {create: true});
		FileSystemHandle.prototype.queryPermission = async () => "granted";
	});
	await start(page);
	await page.goto(`${PAGE}#/data`);
	await page.getByTestId("homebrew").locator("input[type=file]").first().setInputFiles(json("Kept Homebrew", BREW));
	await expect(page.getByRole("button", {name: "Delete Kept Homebrew"})).toBeVisible();
	await page.goto(`${PAGE}#/`);
	await add(page, "Ada");
	const dialog = await openDialog(page);
	await dialog.getByRole("button", {name: "Choose a folder"}).click();
	await expect(page.getByTestId("keep-folder")).toContainText("Last saved:");
	await page.keyboard.press("Escape");
	const [name, homebrew] = Object.keys(await files(page)).sort((a, b) => a.length - b.length);
	expect(homebrew).toBe(name.replace(".json", "-homebrew.json"));

	await page.clock.setSystemTime(new Date(2026, 11, 19, 9));
	await add(page, "Ben");
	await leave(page);
	await expect.poll(async () => (await files(page))[name]?.toSorted()).toEqual(["Ada", "Ben"]);
	const all = await files(page);
	expect(all[name.replace(".json", "-friday.json")]).toEqual(["Ada"]);
	expect(Object.keys(all)).toHaveLength(3);
});

/** A hosted page on a Friday, with a homebrew file and one character, and a stand-in for the window that chooses a folder. */
async function startWithFolder (page) {
	await page.clock.install({time: new Date(2026, 11, 18, 20)});
	await page.addInitScript(() => {
		window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle("Cloud", {create: true});
		FileSystemHandle.prototype.queryPermission = async () => "granted";
	});
	await start(page);
	await page.goto(`${PAGE}#/data`);
	await page.getByTestId("homebrew").locator("input[type=file]").first().setInputFiles(json("Kept Homebrew", BREW));
	await expect(page.getByRole("button", {name: "Delete Kept Homebrew"})).toBeVisible();
	await page.goto(`${PAGE}#/`);
	await add(page, "Ada");
}
const mainFile = async page => Object.keys(await files(page)).sort((a, b) => a.length - b.length)[0];

test("the same folder again keeps the file of the day before", async ({browserName, page}) => {
	test.skip(browserName === "webkit", "Safari cannot show the window for a folder, and WebKit cannot store a folder.");
	await startWithFolder(page);
	const dialog = await openDialog(page);
	await dialog.getByRole("button", {name: "Choose a folder"}).click();
	await expect(page.getByTestId("keep-folder")).toContainText("Last saved:");
	const name = await mainFile(page);

	// The page offers the choice again after a failed write.
	await page.evaluate(() => {
		window.realWritable = FileSystemFileHandle.prototype.createWritable;
		FileSystemFileHandle.prototype.createWritable = async () => { throw new Error("The disk is full"); };
	});
	await page.keyboard.press("Escape");
	await page.clock.setSystemTime(new Date(2026, 11, 19, 9));
	await add(page, "Ben");
	await leave(page);
	await expect(page.getByTestId("local-backup")).toContainText("The app cannot write to the folder.");
	await page.evaluate(() => { FileSystemFileHandle.prototype.createWritable = window.realWritable; });
	await openDialog(page);
	await dialog.getByRole("button", {name: "Choose a folder"}).click();
	await expect.poll(async () => (await files(page))[name]?.toSorted()).toEqual(["Ada", "Ben"]);
	expect((await files(page))[name.replace(".json", "-friday.json")]).toEqual(["Ada"]);
});

test("the folder gets the characters when the file of the homebrew fails, and the app says so", async ({browserName, page}) => {
	test.skip(browserName === "webkit", "Safari cannot show the window for a folder, and WebKit cannot store a folder.");
	await page.addInitScript(() => {
		const write = FileSystemFileHandle.prototype.createWritable;
		FileSystemFileHandle.prototype.createWritable = async function (...args) {
			if (this.name.endsWith("-homebrew.json")) throw new Error("The disk is full");
			return write.apply(this, args);
		};
	});
	await startWithFolder(page);
	const dialog = await openDialog(page);
	await dialog.getByRole("button", {name: "Choose a folder"}).click();
	await expect(page.getByTestId("local-backup")).toContainText("The app cannot write to the folder.");
	expect((await files(page))[await mainFile(page)]).toEqual(["Ada"]);
});

test("a change of the homebrew is a change that no file has", async ({page}) => {
	await start(page);
	await add(page, "Ada");
	const since = () => page.evaluate(() => JSON.parse(localStorage.getItem("ledger.unsavedSince")));
	const saved = page.waitForEvent("download");
	await page.getByRole("button", {name: "Save all to a file"}).first().click();
	await saved;
	await expect.poll(since).toBe(false);
	await page.goto(`${PAGE}#/data`);
	await page.getByTestId("homebrew").locator("input[type=file]").first().setInputFiles(json("Kept Homebrew", BREW));
	await expect(page.getByRole("button", {name: "Delete Kept Homebrew"})).toBeVisible();
	await expect.poll(since).toEqual(expect.any(String));
});
