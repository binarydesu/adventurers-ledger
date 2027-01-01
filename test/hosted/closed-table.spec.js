// The invite link of the hosted edition while the table is closed. It also says where the DM has the rules data and the
// homebrew from, so a new player needs nothing else.
import {test, expect} from "@playwright/test";
import {useBroker} from "./broker.mjs";
import {openQrCode} from "../helpers/qr.mjs";

const DATA = `http://127.0.0.1:${Number(process.env.E2E_PORT || 8096) + 1}/5etools/`;
const FAR = "https://data.example/5etools/";
const REPO = "https://brew.example/repo/";
const FILE = "race/Ann; Early.json";
const BREW = {_meta: {sources: [{json: "HBEarly", full: "Early Brew", abbreviation: "HBE"}]}, race: [{name: "Earling", source: "HBEarly", size: ["M"], speed: 30, entries: ["A test."]}]};
const INDEXES = {
	"_generated/index-sources.json": {HBEarly: FILE}, "_generated/index-props.json": {race: {[FILE]: "race"}}, "_generated/index-meta.json": {},
	"_generated/index-timestamps.json": {[FILE]: {a: 1, m: 1}}, [FILE]: BREW,
};

async function open (browser) {
	const context = await browser.newContext({viewport: {width: 390, height: 844}, serviceWorkers: "block"});
	await useBroker(context);
	const headers = {"Access-Control-Allow-Origin": "*"};
	await context.route(`${FAR}**`, async route => {
		const response = await context.request.get(route.request().url().replace(FAR, DATA));
		await route.fulfill({status: response.status(), body: await response.body(), headers});
	});
	await context.route(`${REPO}**`, route => {
		const found = INDEXES[decodeURIComponent(route.request().url().slice(REPO.length))];
		return route.fulfill({status: found ? 200 : 404, json: found || {}, headers});
	});
	const page = await context.newPage();
	page.on("pageerror", e => {
		throw e;
	});
	return page;
}

test("a new player takes the data and the homebrew from the link of a closed table", async ({browser}) => {
	test.setTimeout(120_000);
	const [dm, player] = [await open(browser), await open(browser)];
	await dm.goto("./#/data");
	await dm.getByLabel("Address of the 5etools copy").fill(FAR);
	await dm.getByRole("button", {name: "Use this data"}).click();
	await dm.getByLabel("Address of a homebrew file or repository").fill(REPO);
	await dm.getByRole("button", {name: "Open the address"}).click();
	await dm.getByRole("button", {name: "Load", exact: true}).first().click();
	// The button loads the page again. A new address before the end of that can get lost in WebKit.
	await Promise.all([dm.waitForEvent("load"), dm.getByRole("button", {name: "Start again now"}).click()]);
	await dm.goto("./#/parties");
	await dm.fill("#player-name", "Mira");
	await dm.fill("#pc-name", "The Early Ones");
	await dm.getByRole("button", {name: "Create party"}).click();
	await dm.locator(".party-nav").getByRole("link", {name: /^Settings/}).click();
	await dm.getByLabel("Allowed sources").first().selectOption("all");
	await expect(dm.getByText("Saved", {exact: true}).first()).toBeVisible();
	await dm.locator(".party-nav").getByRole("link", {name: /^Group/}).click();
	await dm.getByRole("button", {name: "Invite link"}).click();
	const link = await dm.getByLabel("Invite link").inputValue();
	await openQrCode(dm, link);
	await dm.keyboard.press("Escape");

	await player.goto(link);
	await expect(player.getByTestId("dm-data")).toContainText(FAR, {timeout: 40_000});
	await player.getByRole("button", {name: "Use the data of my DM"}).click();
	await player.getByRole("button", {name: "Load the homebrew"}).click();
	await expect(player.getByTestId("invite-homebrew")).toHaveCount(0);
	await player.getByRole("link", {name: "New character"}).click();
	await expect(player.getByTestId("invited")).toContainText("is not open now", {timeout: 10_000});
	await player.locator("button.method", {hasText: "Quick build"}).click();
	await expect(player.locator("select[aria-label='Species']")).toContainText("Earling");
	await player.locator("button.method", {hasText: "Guided"}).click();
	await player.fill("#player-name", "Paul");
	await player.fill("#nc-name", "Early Bird");
	await player.getByRole("button", {name: "Create", exact: true}).click();
	await expect(player).toHaveURL(/\/build\/class$/, {timeout: 25_000});

	await dm.getByRole("button", {name: "Open the table"}).click();
	await expect(dm.locator(".crew-row", {hasText: "Early Bird"})).toContainText("Connected", {timeout: 45_000});
});
