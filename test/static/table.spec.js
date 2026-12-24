// A party between two browsers over a direct connection: the game master in one, a player in the other.
import {test, expect} from "@playwright/test";

test.describe.configure({mode: "serial"});

let gm;
let player;
let link;
test.beforeAll(async ({browser}) => {
	const open = async () => {
		const page = await (await browser.newContext()).newPage();
		page.on("pageerror", e => {
			throw e;
		});
		return page;
	};
	[gm, player] = [await open(), await open()];
});

async function quickBuild (page, name) {
	await page.goto("/ledger.html#/new");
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

test("the game master makes a party and opens the table", async () => {
	await gm.goto("/ledger.html#/parties");
	await gm.fill("#player-name", "Mira");
	await gm.fill("#pc-name", "The Testers");
	await gm.getByRole("button", {name: "Create party"}).click();
	await gm.getByRole("button", {name: "Save", exact: true}).waitFor();
	await gm.getByRole("link", {name: "Back"}).click();
	await expect(gm.getByText("Invite code")).toHaveCount(0);
	await gm.getByRole("button", {name: "Open the table"}).click();
	await expect(gm.getByTestId("table")).toContainText("The table is open. Players connected: 0");
	link = await gm.getByLabel("Invite link").inputValue();
	expect(link).toMatch(/\/ledger\.html#\/join\/[A-Z2-7]{26}\.[A-Z2-7]{26}$/);
});

test("the player joins with the link", async () => {
	await quickBuild(player, "Ser Remote");
	await player.goto(link);
	await expect(player.locator("#pj-code")).toHaveValue(link.split("/join/")[1]);
	await player.fill("#player-name", "Paul");
	await player.selectOption("#pj-char", {index: 1});
	await player.getByRole("button", {name: "Join party"}).click();
	await expect(player.locator(".party-head__name")).toHaveText("The Testers");
	await expect(player.locator(".party-head")).toContainText("DM: Mira");
	await expect(player.locator(".live-dot")).toHaveText("live");
	await expect(gm.getByTestId("table")).toContainText("Players connected: 1");
	await expect(gm.getByText("Ser Remote").first()).toBeVisible();
	await expect(player.getByTestId("table")).toHaveCount(0);
});

test("hit points, rolls and coins go both ways", async () => {
	await player.goto("/ledger.html#/");
	await player.locator(".card__name").click();
	await setHp(player, "11");
	await gm.goto(`/ledger.html#/c/${player.url().split("/c/")[1]}`);
	await expect(gm.locator(".sheet-name")).toHaveText("Ser Remote");
	await expect(gm.getByLabel("Current", {exact: true})).toHaveValue("11");
	await setHp(gm, "7");
	await expect(player.getByLabel("Current", {exact: true})).toHaveValue("7");

	await player.goto("/ledger.html#/parties");
	await player.locator(".party-cards .card__name a").click();
	await player.getByRole("tab", {name: "Rolls"}).click();
	const partyUrl = player.url().split("#")[1];
	await gm.goto(`/ledger.html#${partyUrl}`);
	await gm.getByRole("tab", {name: "Treasury"}).click();
	await expect(gm.getByTestId("treasury-gp")).toHaveText("0");
	await expect(gm.getByText("No rolls yet")).toBeHidden();
	await expect(gm.getByText("No prepared loot yet")).toBeHidden();
	await expect(gm.locator(".live-dot")).toHaveText("live");
});

test("after a reload the table opens again, and the player comes back", async () => {
	await gm.reload();
	await expect(gm.getByTestId("table")).toContainText("The table is open");
	await expect(player.locator(".live-dot")).toHaveText("live", {timeout: 20_000});
	await expect(gm.getByTestId("table")).toContainText("Players connected: 1", {timeout: 20_000});
});

test("a closed table says so, and the player can leave without it", async () => {
	await gm.getByRole("button", {name: "Close the table"}).click();
	await expect(gm.getByTestId("table")).toContainText("The table is closed");
	await expect(player.getByTestId("table")).toContainText("The table of the DM is not open now");
	await player.reload();
	await expect(player.locator(".party-head__name")).toHaveText("The Testers");
	await player.getByRole("button", {name: "More"}).first().click();
	await player.getByRole("button", {name: "Leave party"}).click();
	await player.getByRole("dialog").getByRole("button", {name: "Leave party"}).click();
	await expect(player.getByText("You are in no party yet.")).toBeVisible();
});
