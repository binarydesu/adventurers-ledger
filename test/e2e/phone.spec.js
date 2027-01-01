// The pages of the server edition on a phone and a tablet. See test/helpers/phone-pages.mjs.
import {test, expect} from "@playwright/test";
import {newCharacter} from "../../shared/character.js";
import {BREW, LONG, TABLETS, WIDTHS, device, openOnPhone, openPhone, walkDialogs, walkOffline, walkPages} from "../helpers/phone-pages.mjs";
import {ACCOUNT, HEADERS, useServer} from "../helpers/server.mjs";

// Each test makes its own data, so the tests run at the same time. This file takes the longest.
test.describe.configure({mode: "parallel"});
useServer();

for (const width of [...WIDTHS, ...TABLETS]) {
	test(`every page on ${device(width)}: no text is cut off or on top of other text`, async ({browser}) => {
		const {page, check, done} = await openPhone(browser, width);
		await page.goto("/");
		const first = page.getByText("Welcome!");
		await expect(first.or(page.getByRole("button", {name: "Sign in"}))).toBeVisible();
		await check("sign in");
		const setup = await first.isVisible();
		const res = await page.request.post(setup ? "/api/setup" : "/api/login", {headers: HEADERS, data: ACCOUNT});
		expect(res.ok()).toBe(true);
		const {homebrew} = await (await page.request.post("/api/homebrew", {headers: HEADERS, data: {json: JSON.stringify(BREW), name: `The Handbook ${LONG}`}})).json();
		await page.reload();
		await expect(page.locator(".app-nav")).toBeVisible();

		await openOnPhone(page, page.getByRole("button", {name: "More pages"}));
		await check("menu");
		for (const where of ["homebrew", "users", "admin", "account"]) {
			await page.goto(`/#/${where}`);
			await expect(page.locator("main .panel, main table").first()).toBeVisible();
			await page.waitForTimeout(300);
			await check(where);
		}
		await walkPages(page, check, "/");
		await walkOffline(page, check);
		await page.request.delete(`/api/homebrew/${homebrew.id}`, {headers: HEADERS});
		await done();
	});
}

for (const width of WIDTHS) {
	test(`every dialog on a phone of ${width} px`, async ({browser}) => {
		test.setTimeout(60_000);
		const {page, check, done} = await openPhone(browser, width);
		const setup = (await (await page.request.get("/api/session")).json()).needsSetup;
		expect((await page.request.post(setup ? "/api/setup" : "/api/login", {headers: HEADERS, data: ACCOUNT})).ok()).toBe(true);
		await page.goto("/");
		await expect(page.locator(".app-nav")).toBeVisible();
		await walkDialogs(page, check, "/");
		await done();
	});
}

// The walk over the dialogs on a tablet is in test/static/tablet.spec.js. It does not have these, which only the server has.
for (const width of [...WIDTHS, TABLETS[0]]) {
	test(`the dialogs of the server on ${device(width)}`, async ({browser}) => {
		// In WebKit, a page with a service worker sends its requests past the answers of `page.route`.
		const {page, check, done} = await openPhone(browser, width, {serviceWorkers: "block"});
		const setup = (await (await page.request.get("/api/session")).json()).needsSetup;
		expect((await page.request.post(setup ? "/api/setup" : "/api/login", {headers: HEADERS, data: ACCOUNT})).ok()).toBe(true);
		const post = async (url, data) => (await page.request.post(url, {headers: HEADERS, data})).json();
		const {homebrew} = await post("/api/homebrew", {json: JSON.stringify(BREW), name: `The Handbook ${LONG}`});
		const {character} = await post("/api/characters", {data: {...newCharacter({ruleset: "2024", name: `Blocked ${LONG}`}), species: {key: "testling|tst"}, levels: [{class: "wizard|tst", hp: null}], pools: {"spells:wizard|tst:book": ["bolt|tst"]}}});
		const {party} = await post("/api/parties", {name: `Closed ${LONG}`, ruleset: "2024", sourcePolicy: {mode: "blacklist", list: ["TST"]}});
		const dialog = page.getByRole("dialog");
		const repo = "https://raw.githubusercontent.com/TheGiddyLimit/homebrew/master/";
		// A source of its own, because the server already has the other one.
		const file = `Tester; Partner ${LONG}.json`;
		const index = {
			"_generated/index-meta.json": {[file]: {n: [`Partner ${LONG}`], a: ["PHONELONG:short"], e: 1, p: 1}},
			"_generated/index-props.json": {spell: {[`spell/${file}`]: "spell"}},
			"_generated/index-sources.json": {PHONELONG: `spell/${file}`},
			"_generated/index-timestamps.json": {[`spell/${file}`]: {a: 1700000000, m: 1760000000}},
		};
		await page.route(`${repo}**`, route => route.fulfill({json: index[decodeURIComponent(route.request().url().slice(repo.length))] ?? {}, headers: {"Access-Control-Allow-Origin": "*"}}));
		try {
			await page.goto("/#/homebrew");
			await page.locator("tr", {hasText: `The Handbook ${LONG}`}).locator(".brew-findings").click();
			await expect(dialog.locator("li").first()).toBeVisible();
			await check("findings of a homebrew file");
			await page.keyboard.press("Escape");
			await page.getByRole("tab", {name: /Browse/}).click();
			await page.getByRole("button", {name: "Load all partner content (1)"}).click();
			await expect(dialog).toBeVisible();
			await check("homebrew, load all partner content");
			await page.keyboard.press("Escape");

			await page.goto("/#/admin");
			const panel = page.locator(".panel", {has: page.getByRole("heading", {name: "Backup and restore"})});
			const [download] = await Promise.all([page.waitForEvent("download"), panel.getByRole("button", {name: "Download backup"}).click()]);
			await panel.locator("#backup-file").setInputFiles(await download.path());
			await panel.getByRole("button", {name: "Restore now"}).click();
			await expect(dialog).toBeVisible();
			await check("admin, restore a backup");
			await page.keyboard.press("Escape");

			await page.goto("/#/parties");
			const form = page.locator("details", {has: page.locator("#pj-code")});
			await expect(form).toBeVisible();
			if (await form.getAttribute("open") === null) await form.locator("summary").click();
			await page.fill("#pj-code", party.inviteCode);
			await page.locator("#pj-char").selectOption(character.id);
			await form.getByRole("button", {name: "Join party"}).click();
			await expect(dialog).toContainText("Closed");
			await check("join a party that blocks a source");
		} finally {
			await page.request.delete(`/api/homebrew/${homebrew.id}`, {headers: HEADERS});
		}
		await done();
	});
}

// A window that needs a long list of items, which the test data of the walk does not have.
for (const width of WIDTHS) {
	test(`the window of the starting equipment on a phone of ${width} px`, async ({browser}) => {
		const {page, check, done} = await openPhone(browser, width, {serviceWorkers: "block"});
		const setup = (await (await page.request.get("/api/session")).json()).needsSetup;
		expect((await page.request.post(setup ? "/api/setup" : "/api/login", {headers: HEADERS, data: ACCOUNT})).ok()).toBe(true);
		await page.route("**/api/data/compendium", async route => {
			const response = await route.fetch();
			const bundle = await response.json();
			for (let n = 1; n <= 12; ++n) {
				bundle.baseitem.push({name: `Cudgel ${n} ${LONG}`, source: "TS1", edition: "classic", type: "M", rarity: "none", weaponCategory: "simple", weapon: true, dmg1: "1d4", dmgType: "B", weight: 2, value: 10});
			}
			await route.fulfill({response, json: bundle});
		});
		const doc = {...newCharacter({ruleset: "2014", name: `Brom ${LONG}`}), levels: [{class: "barbarian|ts1", hp: null}]};
		const res = await page.request.post("/api/characters", {headers: HEADERS, data: {data: doc, summary: {}}});
		expect(res.ok()).toBe(true);
		const {character} = await res.json();
		await page.goto(`/#/c/${character.id}/build/equipment`);
		await page.getByRole("button", {name: "Option b"}).click();
		await page.getByRole("button", {name: /^simple weapon: /}).click();
		const window = page.getByRole("dialog");
		await expect(window.getByRole("button", {name: "Select"}).first()).toBeInViewport();
		await check("starting equipment, choose an item");
		await page.request.delete(`/api/characters/${character.id}`, {headers: HEADERS});
		await done();
	});
}
