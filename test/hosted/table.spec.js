// A party between two browsers in the hosted edition: the DM uses a ZIP, and the player uses the address of a copy.
import fs from "node:fs/promises";
import path from "node:path";
import {test, expect} from "@playwright/test";

const PORT = Number(process.env.E2E_PORT || 8110);
const FILES = path.resolve(import.meta.dirname, "../../test-results/hosted-files");

test("two browsers play at one table", async ({browser}) => {
	// The stand-in for PeerJS has real WebRTC connections. Its broker is the test server.
	const peer = await fs.readFile(path.resolve(import.meta.dirname, "../static/fake-peer.js"), "utf8");
	const open = async () => {
		const page = await (await browser.newContext()).newPage();
		await page.addInitScript(peer);
		page.on("pageerror", e => {
			throw e;
		});
		return page;
	};
	const [dm, player] = [await open(), await open()];

	await dm.goto("./");
	await dm.getByTestId("data-source").locator("input[type=file]").setInputFiles(path.join(FILES, "copy.zip"));
	await dm.getByRole("link", {name: "Parties"}).click();
	await dm.fill("#player-name", "Mira");
	await dm.fill("#pc-name", "The Hosted");
	await dm.getByRole("button", {name: "Create party"}).click();
	await dm.getByRole("button", {name: "Open the table"}).click();
	await expect(dm.getByTestId("table")).toContainText("The table is open. Players connected: 0");
	const link = await dm.getByLabel("Invite link").inputValue();
	expect(link).toMatch(/\/adventurers-ledger\/#\/join\/[A-Z2-7]{26}\.[A-Z2-7]{26}$/);

	// The player has no data source yet. The invite is still there after the first page.
	await player.goto(link);
	await player.getByRole("button", {name: "Address of a 5etools copy"}).click();
	await player.getByLabel("Address", {exact: true}).fill(`http://127.0.0.1:${PORT + 1}/tools/`);
	await player.getByRole("button", {name: "Use this address"}).click();
	await player.getByRole("link", {name: "New character"}).click();
	await player.locator("button.method", {hasText: "Quick build"}).click();
	await player.selectOption("select[aria-label='Class']", {label: "Fighter (TST)"});
	await player.selectOption("select[aria-label='Species']", {label: "Testling (TST)"});
	await player.selectOption("select[aria-label='Background']", {label: "Sentinel (TST)"});
	await player.fill("#nc-name", "Ser Remote");
	await player.getByRole("button", {name: "Create", exact: true}).click();
	await expect(player.locator(".sheet-name")).toHaveText("Ser Remote");
	await player.goto("./#/parties");
	await player.selectOption("#pj-char", {index: 1});
	await player.fill("#player-name", "Paul");
	await player.getByRole("button", {name: "Join party"}).click();
	// The party allows only the core books, and the test data is from another one.
	await player.getByRole("dialog").getByRole("button", {name: "Stay in the party"}).click();
	await expect(player.locator(".party-head__name")).toHaveText("The Hosted");
	await expect(dm.getByTestId("table")).toContainText("Players connected: 1");

	// A change goes both ways.
	await player.goto("./#/");
	await player.locator(".card__name").click();
	const setHp = async (page, value) => {
		await page.getByLabel("Current", {exact: true}).fill(value);
		await page.getByLabel("Current", {exact: true}).press("Enter");
	};
	await setHp(player, "3");
	await dm.goto(`./#/c/${player.url().split("/c/")[1]}`);
	await expect(dm.locator(".sheet-name")).toHaveText("Ser Remote");
	await expect(dm.getByLabel("Current", {exact: true})).toHaveValue("3");
	await setHp(dm, "2");
	await expect(player.getByLabel("Current", {exact: true})).toHaveValue("2");
});
