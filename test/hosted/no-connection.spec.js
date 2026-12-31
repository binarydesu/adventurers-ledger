// The table when no connection comes, with the real PeerJS: the DM and the player read the reason and what helps.
import {test, expect} from "@playwright/test";
import {newCharacter} from "../../shared/character.js";
import {useBroker} from "./broker.mjs";

const DATA = `http://127.0.0.1:${Number(process.env.E2E_PORT || 8096) + 1}/5etools/`;

async function openPage (browser, hash, prepare = useBroker) {
	const context = await browser.newContext({serviceWorkers: "block"});
	await prepare(context);
	const page = await context.newPage();
	page.on("pageerror", e => {
		throw e;
	});
	await page.goto(`./#${hash}`);
	await page.getByLabel("Address of the 5etools copy").fill(DATA);
	await page.getByRole("button", {name: "Use this data"}).click();
	return page;
}
async function openTable (dm) {
	await dm.fill("#player-name", "Mira");
	await dm.fill("#pc-name", "The Testers");
	await dm.getByRole("button", {name: "Create party"}).click();
	await dm.getByRole("button", {name: "Open the table"}).click();
}

test("no direct way between the browsers: the player reads what helps", async ({browser}) => {
	test.slow(); // the app takes 26 seconds for its two tries
	const dm = await openPage(browser, "/parties");
	await openTable(dm);
	await expect(dm.getByTestId("table")).toContainText("The table is open");
	const link = await dm.getByLabel("Invite link").inputValue();
	// This browser may only use a relay, and there is none.
	const player = await openPage(browser, "/new", async context => {
		await useBroker(context);
		await context.addInitScript(() => {
			const Real = RTCPeerConnection;
			globalThis.RTCPeerConnection = class extends Real {
				constructor (config, ...more) {
					super({...config, iceTransportPolicy: "relay"}, ...more);
				}
			};
		});
	});
	await expect(player.locator("#nc-name")).toBeVisible();
	const hero = {...newCharacter({ruleset: "2024", name: "Far Away"}), levels: [{class: "fighter|tst", hp: null}]};
	await player.locator("input[type=file]").setInputFiles({name: "hero.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(hero))});
	await expect(player.locator(".sheet-name")).toHaveText("Far Away");
	await player.goto(link);
	await player.selectOption("#pj-char", {index: 1});
	await player.fill("#player-name", "Tess");
	await player.getByRole("button", {name: "Join party"}).click();
	const line = player.getByTestId("table");
	await expect(line).toContainText("cannot connect directly", {timeout: 60_000});
	await expect(line).toContainText("Use the same Wi-Fi as your DM");
	await expect(player.locator(".party-head .live-dot")).not.toHaveText("table closed");
	await player.setViewportSize({width: 320, height: 700});
	expect(await player.evaluate(() => document.scrollingElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test("the broker does not answer: the DM reads it, and the button to close the table is there", async ({browser}) => {
	const dm = await openPage(browser, "/parties", async context => {
		await context.route("https://0.peerjs.com/**", () => {});
		await context.routeWebSocket("wss://0.peerjs.com/**", () => {});
	});
	await openTable(dm);
	const line = dm.getByTestId("table");
	await expect(line).toContainText("The table opens...");
	await expect(line).toContainText("The table cannot open now.", {timeout: 20_000});
	await expect(line.getByRole("button", {name: "Close the table"})).toBeVisible();
});
