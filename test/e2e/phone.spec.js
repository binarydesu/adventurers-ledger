// The pages of the server edition on a phone. See test/phone-pages.mjs. It runs after flows.spec.js on the same server, and
// it also runs alone.
import {test, expect} from "@playwright/test";
import {BREW, LONG, WIDTHS, openPhone, walkOffline, walkPages} from "../phone-pages.mjs";

const headers = {"X-Requested-With": "ledger"};
const account = {username: "gamemaster", password: "correct horse battery staple"};

for (const width of WIDTHS) {
	test(`every page on a phone of ${width} px: no text is cut off or on top of other text`, async ({browser}) => {
		const {page, check, done} = await openPhone(browser, width);
		await page.goto("/");
		const first = page.getByText("Welcome!");
		await expect(first.or(page.getByRole("button", {name: "Sign in"}))).toBeVisible();
		await check("sign in");
		const setup = await first.isVisible();
		const res = await page.request.post(setup ? "/api/setup" : "/api/login", {headers, data: account});
		expect(res.ok()).toBe(true);
		const {homebrew} = await (await page.request.post("/api/homebrew", {headers, data: {json: JSON.stringify(BREW), name: `The Handbook ${LONG}`}})).json();
		await page.reload();
		await expect(page.locator(".app-nav")).toBeVisible();

		await page.getByRole("button", {name: "More pages"}).click();
		await check("menu");
		for (const where of ["homebrew", "users", "admin", "account"]) {
			await page.goto(`/#/${where}`);
			await expect(page.locator("main .panel, main table").first()).toBeVisible();
			await page.waitForTimeout(300);
			await check(where);
		}
		await walkPages(page, check, "/");
		await walkOffline(page, check);
		await page.request.delete(`/api/homebrew/${homebrew.id}`, {headers});
		await done();
	});
}
