// The static edition in a real browser, as the page "ledger.html" of a stand-in for a 5etools site with synthetic data.
// Run: npm run build:static && npm run test:static
import fs from "node:fs/promises";
import {test, expect} from "@playwright/test";
import {newCharacter} from "../../shared/character.js";
import {chooseCharacterFile} from "../helpers/character-file.mjs";
import {json} from "../helpers/phone-pages.mjs";
import {play2014} from "../helpers/rules-2014.mjs";

test.describe.configure({mode: "serial"});

let page;
let savedFile;
const requests = [];
/** An 8×8 PNG. The browser converts it to WebP or JPEG. */
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGM4YaOBFTEMLQkAdntLARs7+acAAAAASUVORK5CYII=", "base64");
test.beforeAll(async ({browser}) => {
	page = await browser.newPage();
	page.on("pageerror", e => {
		throw e;
	});
	page.on("request", r => requests.push(new URL(r.url())));
});

test("the app starts without a login and without a server", async () => {
	await page.goto("/ledger.html");
	await expect(page.getByText("Your characters are only in this browser.")).toBeVisible();
	await expect(page.getByText("No characters yet.")).toBeVisible();
	await expect(page.locator(".app-nav").getByText("Parties", {exact: true})).toBeVisible();
	for (const name of ["Tools", "Homebrew", "Admin", "Users", "Sign out", "Night mode"]) await expect(page.locator(".app-nav").getByText(name, {exact: true})).toHaveCount(0);
	await expect(page.getByRole("button", {name: "Save all to a file"})).toBeDisabled();
});

test("the header and the menu of the site stay, and its styles do not reach the app", async () => {
	await expect(page.locator("#navbar").getByText("Home")).toBeVisible();
	await expect(page.locator("h1")).toHaveCount(1);
	await expect(page.locator(".page__header")).toHaveCSS("background-color", "rgb(0, 107, 196)");
	const button = page.getByRole("button", {name: "New character"});
	await expect(button).not.toHaveCSS("padding-top", "40px");
	await expect(button).not.toHaveCSS("background-color", "rgb(255, 0, 0)");
	await expect(page.getByTestId("local-backup")).toHaveCSS("display", "flex");
	await expect(page.getByTestId("local-backup")).toHaveCSS("margin-left", "0px");
	expect(await page.getByTestId("local-backup").evaluate(el => getComputedStyle(el, "::before").content)).toBe("none");
	// The app has the whole width of a phone.
	const size = page.viewportSize();
	await page.setViewportSize({width: 390, height: 800});
	expect(await page.locator("#ledger-app").evaluate(el => el.getBoundingClientRect().width)).toBe(390);
	expect(await page.evaluate(() => document.querySelector(".viewport-wrapper").scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
	await page.setViewportSize(size);
	// The app follows the night mode of the site.
	const app = page.locator("#ledger-app");
	await expect(app).toHaveCSS("color", "rgb(51, 51, 51)");
	await page.evaluate(() => document.documentElement.classList.add("ve-night-mode"));
	await expect(app).toHaveCSS("color", "rgb(187, 187, 187)");
	await page.evaluate(() => document.documentElement.classList.remove("ve-night-mode"));
});

test("the wide mode of the site gives the app the width of the menu, and no text gets longer lines", async () => {
	const size = page.viewportSize();
	const edges = () => page.evaluate(() => {
		const box = (el, inner) => {
			const {left, right} = el.getBoundingClientRect();
			const {paddingLeft, paddingRight} = getComputedStyle(el);
			return inner ? [left + parseFloat(paddingLeft), right - parseFloat(paddingRight)].map(Math.round) : [left, right].map(Math.round);
		};
		return {menu: box(document.getElementById("navigation"), true), app: box(document.querySelector("#ledger-app main"), true)};
	});
	const setWide = wide => page.evaluate(on => {
		// The same as js/styleswitch.js of 5etools.
		document.documentElement.classList.toggle("style-switch__wide", on);
		document.getElementById("wide-test")?.remove();
		if (on) document.head.insertAdjacentHTML("beforeend", "<style id='wide-test'>@media (min-width: 768px) { .container { width: 100%; } }</style>");
	}, wide);
	for (const width of [1100, 1400, 2200]) {
		await page.setViewportSize({width, height: 800});
		const before = await edges();
		await setWide(true);
		const wide = await edges();
		expect(wide.menu).toEqual([15, width - 15]);
		expect(wide.app).toEqual(wide.menu);
		await page.locator("#ledger-app main").evaluate(el => el.insertAdjacentHTML("beforeend", `<p id="long-test">${"word ".repeat(900)}</p>`));
		expect((await page.locator("#long-test").boundingBox()).width).toBeLessThanOrEqual(1140);
		await page.locator("#long-test").evaluate(el => el.remove());
		await setWide(false);
		expect(await edges()).toEqual(before);
		if (width > 1200) expect(before.app[1] - before.app[0]).toBe(1140);
	}
	await page.setViewportSize(size);
});

test("quick build makes a character", async () => {
	await page.getByRole("button", {name: "New character"}).click();
	await expect(page.locator("#nc-party")).toHaveCount(0);
	await page.locator("button.method", {hasText: "Quick build"}).click();
	await page.selectOption("select[aria-label='Class']", {label: "Fighter (TST)"});
	await page.selectOption("select[aria-label='Species']", {label: "Testling (TST)"});
	await page.selectOption("select[aria-label='Background']", {label: "Sentinel (TST)"});
	await page.fill("#nc-name", "Ser Static");
	await page.fill("#nc-level", "5");
	await page.getByRole("button", {name: "Create", exact: true}).click();
	await expect(page.locator(".sheet-name")).toHaveText("Ser Static");
});

test("the picture: initials or an own picture, without editors, and a drawing from another edition stays", async ({browser}) => {
	const other = await browser.newPage();
	await other.goto("/ledger.html#/new");
	const doc = {name: "Old Drawing", crest: {figure: "owl"}, picture: "crest"};
	const load = async (name, data) => {
		await other.goto("/ledger.html#/new");
		await chooseCharacterFile(other, json(name, data));
		await expect(other.locator(".sheet-name")).toHaveText(data.name);
	};
	const head = other.locator(".sheet-head");
	const dialog = other.getByRole("dialog", {name: "Picture of the character"});
	const change = head.getByRole("button", {name: "Change the picture of the character"});
	const use = async () => {
		await dialog.getByRole("button", {name: "Use this picture"}).click();
		await expect(dialog).toHaveCount(0);
	};
	await load("new", {name: "Nia Newby"});
	await expect(head.locator("svg.initials")).toHaveText("NN");
	await change.click();
	await expect(dialog.getByRole("group", {name: "Kind of picture"})).toHaveCount(0);
	await expect(dialog.getByRole("button", {name: "Use this picture"})).toBeVisible();
	await dialog.locator("input[type=file]").setInputFiles({name: "me.png", mimeType: "image/png", buffer: PNG});
	await use();
	await expect(head.locator("img.card__portrait")).toBeVisible();
	await change.click();
	await dialog.getByRole("button", {name: "Remove"}).click();
	await expect(dialog.locator("svg.initials")).toBeVisible();
	await use();
	await expect(head.locator("svg.initials")).toBeVisible();

	// A crest from another edition stays, and an own picture only covers it.
	await load("old", doc);
	await expect(head.locator("svg.crest")).toBeVisible();
	await change.click();
	await expect(dialog.locator("svg.crest")).toBeVisible();
	await dialog.locator("input[type=file]").setInputFiles({name: "me.png", mimeType: "image/png", buffer: PNG});
	await use();
	await expect(head.locator("img.card__portrait")).toBeVisible();
	await change.click();
	await dialog.getByRole("button", {name: "Remove"}).click();
	await use();
	await expect(head.locator("svg.crest")).toBeVisible();
	await other.close();
});

test("the extra damage of a hit stands below the attacks, a click rolls it, and its name opens the rule", async ({browser}) => {
	const context = await browser.newContext({viewport: {width: 390, height: 844}});
	const phone = await context.newPage();
	await phone.goto("/ledger.html#/new");
	await chooseCharacterFile(phone, json("priest", {
		...newCharacter({ruleset: "2024", name: "Dawn Priest"}), levels: [1, 2, 3].map(() => ({class: "priest|tst", hp: null})),
		subclasses: {"priest|tst": "priest|tst|dawn|tst"}, inventory: [{id: "d", ref: "dagger|tst", qty: 1, equipped: true}],
	}));
	const hits = phone.getByTestId("hit-damage");
	await expect(hits).toContainText("once per turn");
	await hits.getByRole("button", {name: "1d8 radiant"}).click();
	await expect(phone.locator(".rollbox .ledger-roll").last()).toContainText("Dawn");
	await hits.getByRole("button", {name: "Dawn", exact: true}).click();
	await expect(phone.getByRole("dialog")).toContainText("Once per turn when you hit");
	expect(await phone.evaluate(() => document.querySelector(".viewport-wrapper").scrollWidth - innerWidth), "no sideways scrolling").toBeLessThanOrEqual(0);
	await context.close();
});

test("on a phone, the bar of the builder stays at the lower edge of the window", async () => {
	const sheet = page.url();
	const size = page.viewportSize();
	await page.setViewportSize({width: 390, height: 600});
	await page.goto(sheet.replace(/\/sheet.*$/, "/build/class"));
	await page.getByRole("button", {name: "Change"}).click();
	const bar = page.locator(".action-bar");
	// Chrome 161 puts a sticky bar on whole pixels of its parent, so a part of a pixel can be outside.
	await expect(bar).toBeInViewport({ratio: 0.99});
	expect(await page.evaluate(() => document.scrollingElement.scrollHeight)).toBeGreaterThan(700);
	expect(await bar.evaluate(el => Math.round(innerHeight - el.getBoundingClientRect().bottom))).toBeLessThanOrEqual(1);
	await page.setViewportSize(size);
	await page.goto(sheet);
});

test("a change of the sheet is still there after a reload", async () => {
	const cur = page.getByLabel("Current", {exact: true});
	const max = Number((await page.locator(".hp-max").textContent()).replace("/", "").trim());
	await cur.fill("-5");
	await cur.press("Enter");
	await expect(cur).toHaveValue(`${max - 5}`);
	await expect.poll(() => page.evaluate(() => new Promise(resolve => {
		const open = indexedDB.open("adventurers-ledger");
		open.onsuccess = () => {
			const all = open.result.transaction("rows").objectStore("rows").getAll();
			all.onsuccess = () => {
				open.result.close();
				resolve(all.result.find(r => r.key.startsWith("characters/")).doc.version);
			};
		};
	}))).toBeGreaterThan(1);
	await page.reload();
	await expect(page.getByLabel("Current", {exact: true})).toHaveValue(`${max - 5}`);
});

test("a tab that saves at the same moment as another one does not overwrite it", async () => {
	// The other tab gets its save in just before the write of this tab, so this tab started from an old revision.
	await page.evaluate(() => {
		const {transaction} = IDBDatabase.prototype;
		IDBDatabase.prototype.transaction = function (stores, mode) {
			if (mode === "readwrite") {
				IDBDatabase.prototype.transaction = transaction;
				const rows = this.transaction("rows", "readwrite").objectStore("rows");
				rows.get("#rev").onsuccess = e => {
					const rev = e.target.result.value + 1;
					rows.getAll().onsuccess = all => {
						const row = all.target.result.find(r => r.key.startsWith("characters/"));
						row.doc.version++;
						row.doc.data.currency = {...row.doc.data.currency, gp: 77};
						rows.put({...row, rev});
						rows.put({key: "#rev", value: rev});
						window.otherTabSaved = true;
					};
				};
			}
			return transaction.call(this, stores, mode);
		};
	});
	const temp = page.getByLabel("Temp", {exact: true});
	await temp.fill("6");
	await temp.press("Enter");
	await expect.poll(() => page.evaluate(() => new Promise(resolve => {
		const open = indexedDB.open("adventurers-ledger");
		open.onsuccess = () => {
			const all = open.result.transaction("rows").objectStore("rows").getAll();
			all.onsuccess = () => {
				open.result.close();
				const {data} = all.result.find(r => r.key.startsWith("characters/")).doc;
				resolve([window.otherTabSaved, data.currency.gp, data.state.hp.temp]);
			};
		};
	}))).toEqual([true, 77, 6]);
	await temp.fill("0");
	await temp.press("Enter");
});

test("the bestiary loads only when a companion needs it", async () => {
	// The list of the books needs the small index from the start.
	const bestiary = () => requests.filter(u => u.pathname.startsWith("/data/bestiary/") && !u.pathname.endsWith("/index.json")).length;
	expect(bestiary()).toBe(0);
	await page.getByRole("tab", {name: /Companions/}).click();
	await expect(page.getByRole("button", {name: "Mock Raven", exact: true})).toBeVisible();
	expect(bestiary()).toBeGreaterThan(0);
	// The list stands beside the stat block, so the book is behind the kind of the monster. It has the color of the style sheet.
	const book = page.locator(".flist__table tr", {has: page.getByRole("button", {name: "Mock Raven", exact: true})}).locator(".flist__src-inline");
	await expect(book).toBeVisible();
	await expect(book).toHaveClass(/src--own/);
	const colors = await book.evaluate(el => [el, el.parentElement].map(e => getComputedStyle(e).color));
	expect(colors[0]).not.toBe(colors[1]);
});

test("save all to a file, delete, and load the file again", async () => {
	await page.goto("/ledger.html#/");
	// The button beside the title saves at once. It shows until there is a file.
	const due = page.getByRole("button", {name: "Not saved to a file yet. Save now"});
	await expect(page.getByTestId("local-backup")).toContainText("You have not saved them to a file yet.");
	await page.evaluate(() => localStorage.setItem("ledger.initGroup", "false"));
	const download = page.waitForEvent("download");
	await due.click();
	const file = await (await download).path();
	savedFile = file;
	await expect(due).toHaveCount(0);
	await expect(page.getByTestId("local-backup")).toContainText("Last saved to a file: 20");
	// An old file is enough while nothing changes. A week after the first change, the button is back.
	const setSaved = values => page.evaluate(rows => {
		for (const [key, value] of Object.entries(rows)) localStorage.setItem(key, JSON.stringify(value));
	}, values);
	const changed = page.locator(".roster-title").getByRole("button", {name: "Your changes since the file of 2020-01-02 are not saved. Save now"});
	await setSaved({"ledger.savedAt": "2020-01-02"});
	await page.reload();
	await expect(page.locator(".card__name")).toHaveText("Ser Static");
	await expect(changed).toHaveCount(0);
	await setSaved({"ledger.unsavedSince": "2020-01-03T10:00:00.000Z"});
	await page.reload();
	await expect(changed).toBeVisible();
	const saved = JSON.parse(await fs.readFile(file, "utf8"));
	expect(saved.characters.map(c => c.data.name)).toEqual(["Ser Static"]);
	expect(saved.settings.initGroup).toBe(false);
	expect(saved.gameData).toBeUndefined();
	await page.evaluate(() => localStorage.setItem("ledger.initGroup", "true"));

	const input = page.getByTestId("local-backup").locator("input[type=file]");
	const load = buffer => input.setInputFiles({name: "backup.json", mimeType: "application/json", buffer});
	await load(Buffer.from(JSON.stringify(saved)));
	await expect(page.getByText("0 added, 0 updated, 1 kept as they are.")).toBeVisible();
	await expect.poll(() => page.evaluate(() => localStorage.getItem("ledger.initGroup"))).toBe("false");

	await page.locator(".card").getByRole("button", {name: /^More for/}).click();
	await page.locator(".card").getByRole("button", {name: "Delete"}).click();
	await page.getByRole("dialog").getByRole("button", {name: "Delete", exact: true}).click();
	await expect(page.getByText("No characters yet.")).toBeVisible();
	await load(Buffer.from(JSON.stringify(saved)));
	await expect(page.getByText("1 added, 0 updated, 0 kept as they are.")).toBeVisible();
	await expect(page.locator(".card__name")).toHaveText("Ser Static");

	await load(Buffer.from("{}"));
	await expect(page.getByText("This is not the file of a character").first()).toBeVisible();
	await load(Buffer.from("no json"));
	await expect(page.getByText("The file is damaged").first()).toBeVisible();
	await expect(page.locator(".card__name")).toHaveText("Ser Static");

	// The same button takes the file of one character. It becomes a new one.
	await load(Buffer.from(JSON.stringify({...saved.characters[0].data, name: "Ser Single"})));
	await expect(page.getByText("Ser Single is in your roster now.")).toBeVisible();
	await expect(page.locator(".card__name")).toHaveText(["Ser Static", "Ser Single"].sort());
	await page.locator(".card", {hasText: "Ser Single"}).getByRole("button", {name: /^More for/}).click();
	await page.locator(".card", {hasText: "Ser Single"}).getByRole("button", {name: "Delete"}).click();
	await page.getByRole("dialog").getByRole("button", {name: "Delete", exact: true}).click();
	await expect(page.locator(".card__name")).toHaveText(["Ser Static"]);

	// The trash is in the browser too: it is there after a reload.
	await page.reload();
	const trash = page.getByTestId("trash");
	await trash.getByRole("button", {name: "Deleted characters (2)"}).click();
	await trash.locator("li", {hasText: "Ser Single"}).getByRole("button", {name: "Restore"}).click();
	await expect(page.locator(".card__name")).toHaveCount(2);
	await expect(trash).toContainText("Deleted characters (1)");
	await page.locator(".card", {hasText: "Ser Single"}).getByRole("button", {name: /^More for/}).click();
	await page.locator(".card", {hasText: "Ser Single"}).getByRole("button", {name: "Delete"}).click();
	await page.getByRole("dialog").getByRole("button", {name: "Delete", exact: true}).click();
	await expect(page.locator(".card__name")).toHaveText(["Ser Static"]);
});

test("the file also brings back a party", async ({browser}) => {
	const context = await browser.newContext();
	const dm = await context.newPage();
	await dm.goto("/ledger.html#/");
	const save = dm.getByRole("button", {name: "Save all to a file"});
	await expect(save).toBeDisabled();
	await dm.goto("/ledger.html#/parties");
	await dm.getByLabel("Your name at the table").fill("Gandalf");
	await dm.getByLabel("Party name").fill("Fellowship");
	await dm.getByRole("button", {name: "Create party"}).click();
	await expect(dm.getByRole("heading", {name: "Fellowship"})).toBeVisible();
	await dm.goto("/ledger.html#/");
	const download = dm.waitForEvent("download");
	await dm.getByRole("button", {name: "Not saved to a file yet. Save now"}).click(); // also without a character
	const buffer = await fs.readFile(await (await download).path());
	await context.close();

	const other = await browser.newContext();
	const page2 = await other.newPage();
	await page2.goto("/ledger.html#/");
	await page2.getByTestId("local-backup").locator("input[type=file]").setInputFiles({name: "backup.json", mimeType: "application/json", buffer});
	await expect(page2.getByText("Parties: 1 added, 0 updated, 0 kept as they are.")).toBeVisible();
	await expect(page2.getByText("send your players the new invite link")).toBeVisible();
	await page2.goto("/ledger.html#/parties");
	await expect(page2.locator(".card__name")).toHaveText("Fellowship");
	await other.close();
});

test("the state file of the site brings the characters and the parties to another browser, after a question", async ({browser}) => {
	const count = await page.locator(".card--link").count();
	expect(count).toBeGreaterThan(0);
	await page.goto("/ledger.html#/parties");
	await page.getByLabel("Your name at the table").fill("Gandalf");
	await page.getByLabel("Party name").fill("Night Watch");
	await page.getByRole("button", {name: "Create party"}).click();
	await expect(page.getByRole("heading", {name: "Night Watch"})).toBeVisible();
	const copied = () => page.evaluate(async () => {
		const copy = (await StorageUtil.pGetDump())["adventurers-ledger"];
		return [copy?.characters.length, copy?.parties.map(p => p.name)];
	});
	await expect.poll(copied, {timeout: 10_000}).toEqual([count, ["Night Watch"]]);
	const dump = await page.evaluate(() => StorageUtil.pGetDump());
	await page.goto("/ledger.html#/");

	const next = await (await browser.newContext()).newPage();
	const load = async state => {
		await next.evaluate(d => StorageUtil.pSetFromDump(d), state);
		await next.reload();
		await expect(next.locator(".roster-title")).toBeVisible();
	};
	const offer = next.getByTestId("state-offer");
	await next.goto("/ledger.html");
	await expect(next.getByText("No characters yet.")).toBeVisible();
	await load(dump);
	await expect(offer.getByRole("listitem")).toHaveCount(count + 1);
	await expect(offer).toContainText("Night Watch");
	await expect(next.getByText("No characters yet.")).toBeVisible();
	await offer.getByRole("button", {name: "Take all of these"}).click();
	await expect(next.locator(".card--link")).toHaveCount(count);
	await expect(offer).toHaveCount(0);
	await expect(next.getByText("To play on with a party that was added")).toBeVisible();
	await next.goto("/ledger.html#/parties");
	await expect(next.locator(".card__name")).toHaveText("Night Watch");
	await next.goto("/ledger.html#/");

	// A state file without the key, and a damaged one.
	await load({});
	await expect(next.locator(".card--link")).toHaveCount(count);
	await expect(offer).toHaveCount(0);
	await load({"adventurers-ledger": {characters: [{id: 5}]}});
	await expect(offer).toContainText("Damaged entries in the state file: 1.");
	await expect(next.locator(".card--link")).toHaveCount(count);
	await offer.getByRole("button", {name: "Dismiss"}).click();
	await expect(offer).toHaveCount(0);
	await next.reload();
	await expect(next.locator(".card--link")).toHaveCount(count);
	await expect(offer).toHaveCount(0);
	await next.context().close();
});

test("a page of the server edition is not there", async () => {
	for (const name of ["admin", "tools"]) {
		await page.goto("/ledger.html#/");
		await expect(page.getByTestId("local-backup")).toBeVisible();
		await page.goto(`/ledger.html#/${name}`);
		await expect(page.getByText("Not found.")).toBeVisible();
	}
});

test("characters of the first version of the database are still there", async ({browser}) => {
	const saved = JSON.parse(await fs.readFile(savedFile, "utf8")).characters[0];
	const context = await browser.newContext();
	const old = await context.newPage();
	await old.goto("/index.html");
	await old.evaluate(doc => new Promise((resolve, reject) => {
		const open = indexedDB.open("adventurers-ledger", 1);
		open.onupgradeneeded = () => open.result.createObjectStore("characters", {keyPath: "id"});
		open.onsuccess = () => {
			const tx = open.result.transaction("characters", "readwrite");
			tx.objectStore("characters").put(doc);
			tx.oncomplete = () => resolve(open.result.close());
			tx.onabort = reject;
		};
	}), {...saved, version: 4});
	await old.goto("/ledger.html");
	await expect(old.locator(".card__name")).toHaveText("Ser Static");
	await context.close();
});

test("homebrew, prerelease content and the blocklist of the site count, and a broken file says so", async ({browser}) => {
	const context = await browser.newContext();
	const own = await context.newPage();
	const race = {name: "Brewling", source: "HBX", size: ["M"], speed: 30, entries: ["A test."]};
	await own.addInitScript(([brew, blocklist, prerelease]) => {
		localStorage.setItem("test-prerelease", JSON.stringify(prerelease));
		localStorage.setItem("test-brew", JSON.stringify(brew));
		localStorage.setItem("test-blocklist", JSON.stringify(blocklist));
	}, [
		[{head: {filename: "a.json"}, body: {_meta: {sources: [{json: "HBX", full: "Test Brew", abbreviation: "HBX"}]}, race: [race, {...race, name: "Stolen", source: "TST"}]}}, {head: {filename: "b.json"}, body: {_meta: {sources: [{json: "BAD", full: "Broken Brew"}]}, race: [{...race, source: "HBY"}]}}, {head: {filename: "c.json"}, body: {_meta: {sources: [{json: "ADV", full: "Long Journey"}]}, adventure: [{name: "Long Journey", id: "ADV", source: "ADV"}]}}],
		[{displayName: "Testling", hash: "testling_tst", category: "race", source: "TST", isAuto: false}],
		[{head: {filename: "ua.json"}, body: {_meta: {sources: [{json: "XUAX", full: "Playtest"}]}, race: [{...race, name: "Playtestling", source: "XUAX"}]}}],
	]);
	await own.goto("/ledger.html");
	await expect(own.getByTestId("site-content")).toContainText("Files with homebrew or prerelease content: 2. Blocklist entries: 1.");
	await own.getByText("Files that the Ledger does not need: 1").click();
	await expect(own.getByTestId("site-other").getByText("Long Journey")).toBeVisible();
	// Files that do not work are a message above the characters. The number of files is only a line below them.
	await own.getByText("Not used: 1").click();
	await expect(own.getByTestId("site-problems")).toContainText("Broken Brew: No usable entities found");
	await own.getByRole("button", {name: "New character"}).click();
	await own.locator("button.method", {hasText: "Quick build"}).click();
	const species = own.locator("select[aria-label='Species'] option");
	await expect(species.filter({hasText: "Brewling (HBX)"})).toHaveCount(1);
	await expect(species.filter({hasText: "Playtestling (XUAX)"})).toHaveCount(1);
	await expect(species.filter({hasText: "Testling (TST)"})).toHaveCount(0);
	await expect(species.filter({hasText: "Stolen"})).toHaveCount(0);
	await context.close();
});

test("data with a new format: the app says what it does not find, on every page", async ({browser}) => {
	const context = await browser.newContext();
	const p = await context.newPage();
	await context.route("**/data/races.json", async route => {
		const {race, ...rest} = await (await route.fetch()).json();
		await route.fulfill({json: {...rest, species: race}});
	});
	await p.goto("/ledger.html");
	const notice = p.getByTestId("data-format");
	await expect(notice).toContainText("The 5etools data has a new format. This version of the Ledger does not find: species.");
	await notice.getByText("What does this mean?").click();
	await expect(notice.getByText("Your characters keep what you chose.")).toBeVisible();
	await p.locator(".app-nav").getByText("Parties", {exact: true}).click();
	await expect(notice).toBeVisible();
	await context.close();
	// The normal data has no notice.
	await expect(page.getByTestId("data-format")).toHaveCount(0);
});

test("a character of the 2014 rules: build, level up, exhaustion and rests", async () => {
	await page.goto("/ledger.html#/");
	await play2014(page);
});

test("the app asks only the site for files, and never an API", async () => {
	const origin = new URL(page.url()).origin;
	expect(requests.length).toBeGreaterThan(10);
	expect(requests.filter(u => (u.origin !== origin && u.protocol !== "blob:" && u.protocol !== "data:") || u.pathname.startsWith("/api/")).map(String)).toEqual([]);
});

test("an iPhone gets the steps for the home screen when the menu of the site leads to the Ledger", async ({browser}) => {
	const context = await browser.newContext();
	const phone = await context.newPage();
	await phone.addInitScript(() => {
		window.GestureEvent = class extends Event {};
	});
	await phone.goto("/ledger.html");
	const open = () => phone.getByRole("button", {name: "How to keep them safe"}).click();
	const dialog = phone.getByRole("dialog");
	await open();
	await expect(dialog.locator("li")).toHaveCount(0);
	await phone.keyboard.press("Escape");
	await phone.evaluate(() => document.getElementById("navbar").insertAdjacentHTML("beforeend", "<li><a href='ledger.html'>Ledger</a></li>"));
	await open();
	await expect(dialog.locator("li")).toHaveCount(4);
	await expect(dialog).toContainText("Save State to File");
	await context.close();
});
