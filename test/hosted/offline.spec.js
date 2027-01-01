// The hosted edition without a connection, and the change from one version of the page to the next. Each test has a web
// server of its own (versions.mjs), because the server must fail here.
import fs from "node:fs/promises";
import path from "node:path";
import {test as base, expect} from "@playwright/test";
import {writeZip} from "../../scripts/zip.mjs";
import {fixtureFiles} from "../fixtures/make-fixtures.mjs";
import {onlyChromium} from "../helpers/phone-pages.mjs";
import {startVersions} from "./versions.mjs";

const test = base.extend({
	// eslint-disable-next-line no-empty-pattern
	web: async ({}, use, info) => {
		const web = await startVersions(info.outputPath("web"));
		await use(web);
		await web.close();
	},
});

async function useAddress (page, address) {
	await page.getByLabel("Address of the 5etools copy").fill(address);
	await page.getByRole("button", {name: "Use this data"}).click();
	await expect(page.getByText("No characters yet.")).toBeVisible();
}
async function useZip (page, info) {
	const zip = info.outputPath("5etools.zip");
	await writeZip(zip, "", [], Object.entries(fixtureFiles()).map(([name, data]) => [`data/${name}`, JSON.stringify(data)]));
	await page.getByRole("button", {name: "ZIP file"}).click();
	await page.getByTestId("source").locator("input[type=file]").setInputFiles(zip);
	await expect(page.getByText("No characters yet.")).toBeVisible();
}
async function quickBuild (page, name) {
	await page.getByRole("button", {name: "New character"}).click();
	await page.locator("button.method", {hasText: "Quick build"}).click();
	await page.selectOption("select[aria-label='Class']", {label: "Fighter (TST)"});
	await page.selectOption("select[aria-label='Species']", {label: "Testling (TST)"});
	await page.selectOption("select[aria-label='Background']", {label: "Sentinel (TST)"});
	await page.fill("#nc-name", name);
	await page.getByRole("button", {name: "Create", exact: true}).click();
	await expect(page.locator(".sheet-name")).toHaveText(name);
}
const cacheNames = page => page.evaluate(() => caches.keys());
/** Waits until the browser has all files of a version, and a worker that answers for the page. The page comes last (hosted-sw.js). */
async function ready (page, web, number, folder = "") {
	const id = /"version":"(\w+)"/.exec(await fs.readFile(path.join(web.versions[number], "sw.js"), "utf8"))[1];
	const state = () => page.evaluate(async cacheName => {
		const {active} = await navigator.serviceWorker.getRegistration() || {};
		const works = active?.state === "activated" && active.scriptURL === new URL("sw.js", location.href).href && Boolean(await caches.match(location.href.split("#")[0], {cacheName}));
		return !works || (navigator.serviceWorker.controller && navigator.serviceWorker.controller !== active) ? "waits" : navigator.serviceWorker.controller ? "answers" : "from the next start";
	}, `ledger /ledger/${folder} | files ${id}`);
	await expect.poll(state, {timeout: 15_000}).toMatch(/answers|next start/);
	// A page that loads in the moment when its first worker starts does not get this worker. The next start has it.
	if (await state() === "from the next start") await page.reload();
	await expect.poll(state).toBe("answers");
}
/** The versions whose scripts and styles the page has. */
const loaded = page => page.evaluate(() => [...new Set([...document.querySelectorAll("script[src], link[rel=stylesheet]")].map(e => /\/(v\d)-/.exec(e.src || e.href)?.[1]))]);
const heading = page => page.locator(".page__title");
async function expectVersion (page, number) {
	await expect(page).toHaveTitle(new RegExp(`^Version ${number}:`));
	await expect(heading(page)).toBeVisible();
	expect(await loaded(page)).toEqual([`v${number}`]);
}

test("with a ZIP file, the app starts without a connection, and the user plays and changes the character", async ({page, web}, info) => {
	await page.goto(web.page);
	await useZip(page, info);
	await quickBuild(page, "Ada Offline");
	await ready(page, web, 1);
	web.state.down = true;
	await page.reload();
	await expect(page.locator(".sheet-name")).toHaveText("Ada Offline");
	const hp = page.getByLabel("Current", {exact: true});
	const saved = () => page.evaluate(() => new Promise(resolve => {
		const open = indexedDB.open("adventurers-ledger");
		open.onsuccess = () => {
			const all = open.result.transaction("rows").objectStore("rows").getAll();
			all.onsuccess = () => {
				open.result.close();
				resolve(JSON.stringify(all.result.find(r => r.key.startsWith("characters/")).doc.data));
			};
		};
	}));
	const before = await saved();
	await hp.fill("3");
	await hp.press("Enter");
	await expect.poll(saved).not.toBe(before);
	await page.getByRole("tab", {name: /Companions/}).click();
	await expect(page.getByRole("button", {name: "Mock Raven", exact: true})).toBeVisible();
	await page.goto(web.page);
	await expect(page.locator(".card__name")).toHaveText("Ada Offline");
	await quickBuild(page, "Bert Offline");
	await page.goto(web.page);
	await expect(page.locator(".card__name")).toHaveText(["Bert Offline", "Ada Offline"]);
	await page.locator(".card__name", {hasText: "Ada"}).click();
	await expect(hp).toHaveValue("3");
});

test("with an address and no rules data in the browser, the app says that the data needs a connection", async ({page, web}) => {
	await page.goto(web.page);
	await ready(page, web, 1);
	// The address is there for the check of the form, and gone at the start after it.
	await page.evaluate(url => localStorage.setItem("ledger.source", JSON.stringify({kind: "url", url, images: null})), web.data);
	web.state.down = true;
	await page.reload();
	await expect(page.locator(".alert-danger")).toContainText("The rules data did not load, because its address gives no answer. It needs a connection.");
	await expect(page.getByRole("link", {name: "Choose other data"})).toBeVisible();
	web.state.down = false;
	await page.getByRole("button", {name: "Try again"}).click();
	await expect(page.getByText("No characters yet.")).toBeVisible();
});

test("the next start with a connection has the new version, and the start after it has it without one", async ({page, web}) => {
	await page.goto(web.page);
	await expectVersion(page, 1);
	await ready(page, web, 1);
	web.state.version = 2;
	await page.reload();
	await expectVersion(page, 2);
	await ready(page, web, 2);
	web.state.down = true;
	await page.reload();
	await expectVersion(page, 2);

	// Back to the old version: this also counts at once.
	Object.assign(web.state, {down: false, version: 1});
	await page.reload();
	await expectVersion(page, 1);
	await ready(page, web, 1);
	expect((await cacheNames(page)).filter(k => k.includes("files"))).toHaveLength(2);
	web.state.down = true;
	await page.reload();
	await expectVersion(page, 1);
});

test("the new worker takes over when no page is open, and deletes the files of older versions", async ({page, web, context}) => {
	await page.goto(web.page);
	await ready(page, web, 1);
	const others = ["another page of this host", "ledger /ledger/test/ | files 0"];
	await page.evaluate(names => Promise.all(names.map(n => caches.open(n))), [...others, "ledger /ledger/ | files 0"]);
	web.state.version = 2;
	await page.reload();
	await ready(page, web, 2);
	expect((await cacheNames(page)).filter(k => k.startsWith("ledger /ledger/ | files"))).toHaveLength(3);
	// A start in the moment of the change must not stay empty.
	for (let i = 0; i < 5; i++) {
		await page.reload();
		await expectVersion(page, 2);
	}
	await page.close();
	const next = await context.newPage();
	await next.goto(web.page);
	await expectVersion(next, 2);
	await expect.poll(async () => (await cacheNames(next)).filter(k => k.startsWith("ledger /ledger/ | files")).length).toBe(2);
	expect(await cacheNames(next)).toEqual(expect.arrayContaining(others));
	await ready(next, web, 2);
});

test("when a file of the new version does not load, the old version stays complete, and the next start tries again", async ({page, web}) => {
	await page.goto(web.page);
	await ready(page, web, 1);
	Object.assign(web.state, {version: 2, broken: name => name.includes("v2-data-worker")});
	await page.reload();
	await expect(page).toHaveTitle(/^Version 2:/);
	await expect.poll(() => web.asked.some(p => p.includes("v2-data-worker"))).toBe(true);
	await expect.poll(() => page.evaluate(async () => Boolean((await navigator.serviceWorker.getRegistration()).installing))).toBe(false);
	await expect.poll(async () => (await cacheNames(page)).filter(k => k.includes("files")).length).toBe(1);
	web.state.down = true;
	await page.reload();
	await expectVersion(page, 1);
	Object.assign(web.state, {down: false, broken: () => false});
	await page.reload();
	await expectVersion(page, 2);
	await ready(page, web, 2);
});

test("an old file under the name of a new one does not get into the new version", async ({page, web}) => {
	await page.goto(web.page);
	await ready(page, web, 1);
	// The web server has the new worker already, but still sends the old page.
	await fs.copyFile(path.join(web.versions[1], "index.html"), path.join(web.versions[2], "index.html"));
	web.state.version = 2;
	await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update().catch(() => {}));
	await expect.poll(() => page.evaluate(async () => Boolean((await navigator.serviceWorker.getRegistration()).installing))).toBe(false);
	await expect.poll(async () => (await cacheNames(page)).filter(k => k.includes("files")).length).toBe(1);
	web.state.down = true;
	await page.reload();
	await expectVersion(page, 1);
});

test("a page that stays open keeps its files when another tab has the new version", async ({page, web, context}, info) => {
	await page.goto(web.page);
	await useZip(page, info);
	await quickBuild(page, "Ada Open");
	await ready(page, web, 1);
	web.state.version = 2;
	const other = await context.newPage();
	await other.goto(web.page);
	await expectVersion(other, 2);
	await ready(other, web, 2);
	// The old page needs the data build of its own version for the monsters, and the web server does not have it any more.
	web.asked.length = 0;
	await page.getByRole("tab", {name: /Companions/}).click();
	await expect(page.getByRole("button", {name: "Mock Raven", exact: true})).toBeVisible();
	expect(web.asked.filter(p => p.includes("/v1-"))).toEqual([]);
});

test("a worker that got a new version by itself starts the version that the user had last", async ({page, web}) => {
	await page.goto(web.page);
	await ready(page, web, 1);
	web.state.version = 2;
	await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
	await ready(page, web, 2);
	web.state.down = true;
	await page.reload();
	await expectVersion(page, 1);
	web.state.down = false;
	await page.reload();
	await expectVersion(page, 2);
});

test("a later version without a worker takes the old worker and its files away", async ({page, web}) => {
	await page.goto(web.page);
	await ready(page, web, 1);
	await fs.rm(path.join(web.versions[2], "sw.js"));
	const assets = path.join(web.versions[2], "assets");
	for (const f of await fs.readdir(assets)) {
		const code = await fs.readFile(path.join(assets, f), "utf8");
		await fs.writeFile(path.join(assets, f), code.replace(/serviceWorker.register\([^)]*\)/, "serviceWorker.getRegistration()"));
	}
	web.state.version = 2;
	await page.reload();
	await expectVersion(page, 2);
	await expect.poll(() => cacheNames(page)).toEqual([]);
	await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);
	web.state.down = true;
	await expect(page.reload()).rejects.toThrow(/ERR_|NS_ERROR|terminated/);
});

test("a network that never answers, and a web server with an error, do not stop the start", async ({page, web}) => {
	await page.goto(web.page);
	await ready(page, web, 1);
	web.state.hang = true;
	// WebKit also waits for the manifest before the event "load". The app starts without it.
	await page.reload({waitUntil: "domcontentloaded"});
	await expectVersion(page, 1);
	Object.assign(web.state, {hang: false, broken: name => name === "/ledger/"});
	await page.reload();
	await expectVersion(page, 1);
});

test("a web server that wants a login later still gets the question of the browser", async ({browser, web}) => {
	const context = await browser.newContext({httpCredentials: {username: "me", password: "secret"}});
	const page = await context.newPage();
	await page.goto(web.page);
	await ready(page, web, 1);
	Object.assign(web.state, {login: true, version: 2});
	await page.reload();
	await expectVersion(page, 2);
	await context.close();
});

test("the test page and the real page have their own files, and none of them changes the other", async ({page, web, context}) => {
	web.state.test = 2;
	const own = async (tab, folder) => (await cacheNames(tab)).filter(k => k.startsWith(`ledger /ledger/${folder} | `));
	await page.goto(web.page);
	await ready(page, web, 1);
	const real = await own(page, "");
	const other = await context.newPage();
	await other.goto(`${web.page}test/`);
	await expectVersion(other, 2);
	await ready(other, web, 2, "test/");
	expect(await own(page, "")).toEqual(real);

	// Another test page, and then none.
	web.state.test = 1;
	await other.reload();
	await expectVersion(other, 1);
	await ready(other, web, 1, "test/");
	expect(await own(page, "")).toEqual(real);
	web.state.down = true;
	for (const tab of [page, other]) {
		await tab.reload();
		await expectVersion(tab, 1);
	}
	Object.assign(web.state, {down: false, test: null});
	expect((await other.reload()).status()).toBe(404);
	await expect.poll(() => own(page, "test/")).toEqual([]);
	expect((await other.reload()).status(), "the worker of the real page does not answer for the folder").toBe(404);
	web.state.down = true;
	await page.reload();
	await expectVersion(page, 1);
});

test("pictures: the ones that the user saw are there without a connection, at most 400, and none that the worker cannot read", async ({page, web, browserName}) => {
	test.skip(...onlyChromium(browserName, "a switch for the memory of the page (CDP)"));
	test.slow();
	await page.goto(web.page);
	await useAddress(page, web.data);
	await ready(page, web, 1);
	const show = urls => page.evaluate(async list => {
		const shown = await Promise.all(list.map(src => new Promise(resolve => {
			const img = new Image();
			img.onload = () => resolve(true);
			img.onerror = () => resolve(false);
			img.src = src;
		})));
		return shown.filter(Boolean).length;
	}, urls);
	const kept = () => page.evaluate(async () => (await (await caches.open("ledger /ledger/ | pictures")).keys()).map(r => r.url));
	const many = Array.from({length: 405}, (_, i) => `${web.data}img/many/${i}.png`);
	const seen = `${web.data}img/races/TST/Testling.png`;
	expect(await show([seen, `${web.data}img/no-such.png`, `${web.closed}img/races/TST/Testling.png`])).toBe(2);
	await expect.poll(kept).toEqual([seen]);
	expect(await show(many.slice(0, 300))).toBe(300);
	await expect.poll(async () => (await kept()).length).toBe(301);
	// The page has the picture in its memory and would not ask again.
	const session = await page.context().newCDPSession(page);
	await session.send("Network.enable");
	await session.send("Network.setCacheDisabled", {cacheDisabled: true});
	await page.reload();
	expect(await show([seen])).toBe(1); // the user sees it again, so it stays
	await expect.poll(async () => (await kept()).at(-1)).toBe(seen);
	expect(await show(many.slice(300))).toBe(105);
	await expect.poll(async () => (await kept()).length).toBe(400);
	expect(await kept()).toContain(seen);
	web.state.down = true;
	await page.reload();
	await expect(heading(page)).toBeVisible();
	expect(await show([seen, many.at(-1), `${web.data}img/races/TST/Forkling.png`])).toBe(2);
});

test("the page of a party says that the party needs a connection", async ({page, web, context, browserName}, info) => {
	await page.goto(web.page);
	await useZip(page, info);
	await page.goto(`${web.page}#/parties`);
	await page.fill("#player-name", "Mira");
	await page.fill("#pc-name", "The Testers");
	await page.getByRole("button", {name: "Create party"}).click();
	await expect(page.getByTestId("table")).toContainText("The table is closed.");
	await ready(page, web, 1);
	await context.setOffline(true);
	await page.reload();
	await expect(page.getByTestId("table")).toContainText("No internet connection. The table of this party needs one");
	await expect(page.getByRole("button", {name: "Open the table"})).toBeDisabled();
	await context.setOffline(false);
	// In Firefox, Playwright sends no "online" to a page that started without a connection.
	if (browserName === "firefox") await page.evaluate(() => dispatchEvent(new Event("online")));
	await expect(page.getByRole("button", {name: "Open the table"})).toBeEnabled();
});

/** The rules data that the browser keeps: the parts, and all of the database as one text. */
const stored = page => page.evaluate(() => new Promise(resolve => {
	const open = indexedDB.open("adventurers-ledger-data");
	open.onsuccess = () => {
		const all = open.result.transaction("files").objectStore("files").getAll();
		all.onsuccess = async () => {
			open.result.close();
			const unpack = async ({bytes, ...rest}) => {
				const packed = new Blob([bytes]).stream();
				return JSON.stringify(rest) + await new Response(rest.method ? packed.pipeThrough(new DecompressionStream("deflate-raw")) : packed).text();
			};
			resolve({parts: all.result.map(r => r.name).filter(n => n.startsWith("#built/")), ids: all.result.map(r => r.id), text: (await Promise.all(all.result.map(unpack))).join("\n")});
		};
	};
}));
const keeps = (page, ...parts) => expect.poll(async () => (await stored(page)).parts).toEqual(parts.map(p => `#built/${p}`));
/** The check for new data comes once a day. This makes it due at the next start. */
const nextDay = page => page.evaluate(() => new Promise((resolve, reject) => {
	const open = indexedDB.open("adventurers-ledger-data");
	open.onsuccess = () => {
		const tx = open.result.transaction("files", "readwrite");
		const rows = tx.objectStore("files").openCursor();
		rows.onsuccess = () => {
			const cursor = rows.result;
			if (!cursor) return;
			if (cursor.value.next) cursor.update({...cursor.value, next: 1});
			cursor.continue();
		};
		tx.oncomplete = () => {
			open.result.close();
			resolve();
		};
		tx.onerror = () => reject(tx.error);
	};
	open.onerror = () => reject(open.error);
}));
const dataAsked = web => web.asked.filter(p => p.startsWith("/5etools/data/"));
const speciesList = async page => {
	await page.goto(`${page.url().split("#")[0]}#/new`);
	await page.locator("button.method", {hasText: "Quick build"}).click();
	return page.locator("select[aria-label='Species'] option");
};

test("with an address, the second start uses the stored data, also without a connection, and with the monsters", async ({page, web}) => {
	await page.goto(web.page);
	await useAddress(page, web.data);
	await quickBuild(page, "Ada Stored");
	await keeps(page, "bundle");
	await page.getByRole("tab", {name: /Companions/}).click();
	await expect(page.getByRole("button", {name: "Mock Raven", exact: true})).toBeVisible();
	await keeps(page, "bundle", "monsters");
	await ready(page, web, 1);
	const looked = [];
	page.on("request", r => r.method() === "HEAD" && r.url().includes("/5etools/data/") && looked.push(r.url()));
	await page.reload();
	await page.getByRole("tab", {name: /Companions/}).click();
	await expect(page.getByRole("button", {name: "Mock Raven", exact: true})).toBeVisible();
	await page.waitForTimeout(1500);
	expect(looked, "the files are new, so the start asks for none").toEqual([]);
	await nextDay(page);
	web.asked.length = 0;
	const look = page.waitForRequest(r => r.method() === "HEAD" && r.url().includes("/bestiary/"));
	await page.reload();
	await page.getByRole("tab", {name: /Companions/}).click();
	await expect(page.getByRole("button", {name: "Mock Raven", exact: true})).toBeVisible();
	await look;
	expect(dataAsked(web)).toEqual([]);
	await expect(page.getByTestId("new-data")).toHaveCount(0);
	web.state.down = true;
	await page.reload();
	await expect(page.locator(".sheet-name")).toHaveText("Ada Stored");
	await page.getByRole("tab", {name: /Companions/}).click();
	await expect(page.getByRole("button", {name: "Mock Raven", exact: true})).toBeVisible();
});

test("new data of the source: the page says so, and has it after \"Load again\"", async ({page, web}) => {
	await page.goto(web.page);
	await useAddress(page, web.data);
	await keeps(page, "bundle");
	const file = path.join(web.files, "races.json");
	const data = JSON.parse(await fs.readFile(file, "utf8"));
	data.race.push({...data.race.find(r => r.name === "Testling"), name: "Newling"});
	await fs.writeFile(file, JSON.stringify(data));
	await nextDay(page);
	await page.reload();
	await expect(page.getByTestId("new-data")).toContainText("The address of your rules data has new data.");
	const fresh = (await speciesList(page)).filter({hasText: "Newling"});
	await expect(page.locator("select[aria-label='Species'] option").filter({hasText: "Testling"})).not.toHaveCount(0);
	await expect(fresh, "the open page keeps its data").toHaveCount(0);
	await page.getByRole("button", {name: "Load again"}).click();
	await speciesList(page);
	await expect(fresh).toHaveCount(1);
	await expect(page.getByTestId("new-data")).toHaveCount(0);
});

test("other homebrew, another source and another version of the app do not get the old data", async ({page, web}, info) => {
	web.state.age = "no-cache";
	await page.goto(web.page);
	await useAddress(page, web.data);
	await keeps(page, "bundle");
	const [first] = (await stored(page)).ids;
	const brew = {_meta: {sources: [{json: "HBX", full: "Test Brew", abbreviation: "HBX"}]}, race: [{name: "Brewling", source: "HBX", size: ["M"], speed: 30, entries: ["A test."]}]};
	await page.goto(`${web.page}#/data`);
	await page.getByTestId("homebrew").locator("input[type=file]").setInputFiles({name: "my-brew.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(brew))});
	await expect(page.getByRole("button", {name: "Delete my-brew"})).toBeVisible();
	await expect((await speciesList(page)).filter({hasText: "Brewling"})).toHaveCount(1);
	await expect.poll(async () => (await stored(page)).ids).not.toEqual([first]);
	await page.reload();
	await page.goto(`${web.page}#/`);
	await expect(page.getByTestId("site-content")).toContainText("Homebrew files in use: 1.");

	web.asked.length = 0;
	web.state.version = 2;
	await page.reload();
	await expectVersion(page, 2);
	await expect.poll(() => dataAsked(web).length).toBeGreaterThan(10);

	await page.goto(`${web.page}#/data`);
	await keeps(page, "bundle");
	const old = (await stored(page)).ids.find(Boolean);
	await page.getByRole("button", {name: "ZIP file"}).click();
	const zip = info.outputPath("other.zip");
	await writeZip(zip, "", [], Object.entries(fixtureFiles()).map(([name, data]) => [`data/${name}`, JSON.stringify(data)]));
	await page.getByTestId("source").locator("input[type=file]").setInputFiles(zip);
	await expect(page.getByTestId("source-now")).toContainText("other.zip");
	const now = await stored(page);
	expect(now.ids).not.toContain(old);
	expect(now.text).not.toContain(web.data);
});

test("the user name and the password of an address are not in the stored data and not in a cache", async ({page, web}) => {
	const address = `http://127.0.0.1:${Number(process.env.E2E_PORT || 8096) + 1}/login/`;
	await page.goto(web.page);
	await ready(page, web, 1);
	await useAddress(page, address.replace("//", `//reader:${encodeURIComponent("pässword")}@`));
	await quickBuild(page, "Ada Login");
	await page.getByRole("tab", {name: /Companions/}).click();
	await expect(page.getByRole("button", {name: "Mock Raven", exact: true})).toBeVisible();
	await page.goto(page.url().replace(/sheet.*$/, "build/species"));
	await expect.poll(() => page.locator(".picture img").first().evaluate(i => i.naturalWidth)).toBeGreaterThan(0);
	await keeps(page, "bundle", "monsters");
	const {text} = await stored(page);
	expect(text).toContain(address);
	const cached = await page.evaluate(async () => (await Promise.all((await caches.keys()).map(async k => (await (await caches.open(k)).keys()).map(r => r.url + JSON.stringify([...r.headers]))))).flat());
	expect(cached.length).toBeGreaterThan(3);
	expect(cached.filter(u => u.includes("/login/"))).toEqual([]);
	const secrets = ["reader:", "pässword", encodeURIComponent("pässword"), Buffer.from("reader:pässword").toString("base64"), "Authorization"];
	for (const secret of secrets) for (const place of [text, cached.join("\n")]) expect(place.includes(secret), secret).toBe(false);
});

test("when the storage is full, the app works as without stored data", async ({page, web}) => {
	web.state.age = "no-cache";
	await page.addInitScript(() => {
		const put = IDBObjectStore.prototype.put;
		IDBObjectStore.prototype.put = function (value, ...rest) {
			if (String(value?.name).startsWith("#built/")) throw new DOMException("Full", "QuotaExceededError");
			return put.call(this, value, ...rest);
		};
	});
	await page.goto(web.page);
	await useAddress(page, web.data);
	await quickBuild(page, "Ada Full");
	web.asked.length = 0;
	await page.reload();
	await expect(page.locator(".sheet-name")).toHaveText("Ada Full");
	expect(dataAsked(web).length).toBeGreaterThan(10);
	await page.getByRole("tab", {name: /Companions/}).click();
	await expect(page.getByRole("button", {name: "Mock Raven", exact: true})).toBeVisible();
	await keeps(page);
});
