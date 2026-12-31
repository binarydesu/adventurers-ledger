// The demo of the hosted edition: the free rules, which need one click, and that never mixes with the data of the user.
import {test, expect} from "@playwright/test";

const DATA = `http://127.0.0.1:${Number(process.env.E2E_PORT || 8096) + 1}/5etools/`;

/** All that this browser stores for the page: localStorage, and each database with its rows. */
const stored = page => page.evaluate(async () => {
	const ask = request => new Promise((resolve, reject) => {
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});
	const databases = {};
	for (const {name, version} of await indexedDB.databases()) {
		const db = await ask(indexedDB.open(name, version));
		databases[name] = {};
		for (const store of db.objectStoreNames) {
			const rows = db.transaction(store).objectStore(store);
			databases[name][store] = [await ask(rows.getAllKeys()), JSON.stringify(await ask(rows.getAll()))];
		}
		db.close();
	}
	return {local: Object.fromEntries(Object.entries(localStorage).sort()), databases};
});
const marked = page => page.evaluate(async () => [...Object.keys(localStorage), ...Object.keys(sessionStorage), ...(await indexedDB.databases()).map(d => d.name)].filter(name => name.startsWith("demo:")));

test("one click leads from the first page to a sheet with values", async ({page}) => {
	const demo = [];
	page.on("request", r => r.url().includes("/demo/") && demo.push(new URL(r.url())));
	await page.goto("./");
	const start = page.getByRole("link", {name: "Try the demo"});
	await expect(start).toBeVisible();
	await expect(page.locator('meta[property="og:description"]'), "the preview of a link").toHaveAttribute("content", /demo/);
	await page.evaluate(() => navigator.serviceWorker?.ready);
	expect(demo, "nothing of the demo before the click").toEqual([]);
	await start.click();
	await expect(page.locator(".sheet-name")).toHaveText("Mara Tidewell");
	await expect(page.getByLabel("Current", {exact: true})).toHaveValue("31");
	await expect(page.locator(".actions-panel")).toContainText("Greatsword");
	expect(demo.length).toBeGreaterThan(5);
	expect(demo.every(u => u.origin === new URL(page.url()).origin)).toBe(true);
	await expect(page.getByTestId("data-format")).toHaveCount(0);
	await expect(page.getByRole("region", {name: "Demo"})).toContainText("This is a demo with the free rules (SRD).");
	// The parts that need data of the user, or another person, are not there.
	await expect(page.locator(".app-nav").getByRole("link")).toHaveText([/Roster/, /Parties/, /Tools/]);
	await page.goto("./?demo#/party/demo-party");
	await expect(page.getByText("In the demo, nobody else can join.")).toBeVisible();
	await page.locator(".party-nav a", {hasText: "Initiative"}).click();
	await expect(page.locator(".init-row")).toHaveCount(5);
	await page.goto("./?demo#/tools");
	await expect(page.locator("main")).not.toContainText("Page not found");
	await page.goto("./?demo#/");
	await expect(page.getByRole("link", {name: "Wick Halfcandle"})).toBeVisible();
	await expect(page.getByTestId("local-backup")).toHaveCount(0);
});

test("the characters and the rules data of the user are the same after a demo", async ({page}) => {
	await page.goto("./");
	await page.getByLabel("Address of the 5etools copy").fill(DATA);
	await page.getByRole("button", {name: "Use this data"}).click();
	await expect(page.getByText("No characters yet.")).toBeVisible();
	await page.goto("./#/new");
	await page.locator("button.method", {hasText: "Quick build"}).click();
	await page.selectOption("select[aria-label='Class']", {label: "Fighter (TST)"});
	await page.selectOption("select[aria-label='Species']", {label: "Testling (TST)"});
	await page.selectOption("select[aria-label='Background']", {label: "Sentinel (TST)"});
	await page.fill("#nc-name", "Own Hero");
	await page.getByRole("button", {name: "Create", exact: true}).click();
	await expect(page.locator(".sheet-name")).toHaveText("Own Hero");
	await page.goto("./#/");
	await page.reload();
	await expect(page.getByRole("link", {name: "Own Hero"})).toBeVisible();
	await page.waitForTimeout(1500); // the look for new data stores its time
	const before = await stored(page);
	expect(Object.keys(before.databases).length).toBeGreaterThan(0);

	await page.goto("./?demo#/c/demo-mara/sheet");
	const hp = page.getByLabel("Current", {exact: true});
	await hp.fill("7");
	await hp.press("Enter");
	await page.getByRole("button", {name: /Night|Day/}).click();
	await page.locator(".app-nav").getByRole("link", {name: "Roster"}).click();
	await expect(page.getByRole("link", {name: "Mara Tidewell"})).toBeVisible();
	await expect(page.getByRole("link", {name: "Own Hero"})).toHaveCount(0);
	expect((await marked(page)).length, "the demo stores under names of its own").toBeGreaterThan(0);
	await page.reload();
	await page.goto("./?demo#/c/demo-mara/sheet");
	await expect(hp).toHaveValue("31");

	await page.getByRole("button", {name: "End the demo"}).click();
	await expect(page.getByRole("link", {name: "Own Hero"})).toBeVisible();
	await expect(page).toHaveURL(/\/adventurers-ledger\/#\/$/);
	expect(await marked(page)).toEqual([]);
	await expect(page.getByRole("link", {name: "Mara Tidewell"})).toHaveCount(0);
	expect(await stored(page)).toEqual(before);
});
