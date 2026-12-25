// The pages of the static edition on a phone, inside the page of the site. See test/phone-pages.mjs.
import {test, expect} from "@playwright/test";
import {BREW, WIDTHS, openPhone, walkPages} from "../phone-pages.mjs";

for (const width of WIDTHS) {
	test(`every page on a phone of ${width} px: no text is cut off or on top of other text`, async ({browser}) => {
		test.setTimeout(60_000);
		const {page, check, done} = await openPhone(browser, width);
		// The homebrew comes from the site.
		await page.addInitScript(brew => localStorage.setItem("test-brew", JSON.stringify(brew)), [{head: {filename: "long.json"}, body: BREW}]);
		await page.goto("/ledger.html");
		await expect(page.getByText("No characters yet.")).toBeVisible();
		await check("empty roster");
		await walkPages(page, check, "/ledger.html", {tools: false});
		await done();
	});
}
