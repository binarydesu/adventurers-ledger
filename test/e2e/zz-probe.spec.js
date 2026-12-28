import {test} from "@playwright/test";
import {openPhone} from "../phone-pages.mjs";
test("menu", async ({browser}) => {
	const {page} = await openPhone(browser, 320);
	await page.goto("/");
	await page.request.post("/api/setup", {headers: {"X-Requested-With": "ledger"}, data: {username: "gamemaster", password: "correct horse battery staple"}});
	await page.reload();
	const wide = w => page.evaluate(w => [w, innerWidth, document.documentElement.scrollWidth, document.documentElement.clientWidth, visualViewport.width, visualViewport.scale, document.querySelector(".app-nav")?.getBoundingClientRect().width, JSON.stringify([...document.querySelectorAll("body *")].filter(e => e.getBoundingClientRect().right > 321).map(e => `${e.tagName}.${e.className} ${Math.round(e.getBoundingClientRect().left)}-${Math.round(e.getBoundingClientRect().right)}`).slice(0, 14))], w).then(x => console.log(x));
	await page.locator(".app-nav").waitFor(); await wide("before");
	await page.getByRole("button", {name: "More pages"}).click();
	await wide("open"); await page.waitForTimeout(500); await wide("later");
	await page.screenshot({path: "/tmp/claude-0/s/324435191035/scratchpad/run/menu.png"});
	await page.goto("/#/admin"); await page.locator("main .panel").first().waitFor(); await page.waitForTimeout(500); await wide("admin");
});
