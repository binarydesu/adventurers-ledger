// The first start of a server, and the first character.
import {expect, test} from "@playwright/test";
import {flow, page} from "../helpers/flows.mjs";

flow({account: false});

test.describe("the first start", () => {
	test.describe.configure({mode: "serial"});

	test("first run: create the admin account", async () => {
		await page.goto("/");
		await expect(page.getByText("Welcome!")).toBeVisible();
		await page.fill("#su", "gamemaster");
		await page.fill("#sp", "correct horse battery staple");
		await page.getByRole("button", {name: "Create account"}).click();
		await expect(page.getByText("Your characters")).toBeVisible();
	});

	test("quick build produces a ready-to-play character", async () => {
		await page.getByRole("button", {name: "New character"}).click();
		await page.locator("button.method", {hasText: "Quick build"}).click();
		await page.selectOption("select[aria-label='Class']", {label: "Fighter (TST)"});
		await page.selectOption("select[aria-label='Species']", {label: "Testling (TST)"});
		await page.selectOption("select[aria-label='Background']", {label: "Sentinel (TST)"});
		await page.fill("#nc-name", "Ser Test");
		await page.fill("#nc-level", "5");
		await page.getByRole("button", {name: "Create", exact: true}).click();
		await expect(page.locator(".sheet-name")).toHaveText("Ser Test");
		await expect(page.getByText(/decisions are still open/)).toHaveCount(0);
		await expect(page.locator(".stat", {hasText: "Armor Class"}).locator(".value")).not.toHaveText("");
	});
});
