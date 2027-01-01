// The pages of the static edition on a phone and a tablet, inside the page of the site. See test/helpers/phone-pages.mjs.
import {test, expect} from "@playwright/test";
import {BREW, TABLETS, WIDTHS, device, openPhone, walkDialogs, walkPages} from "../helpers/phone-pages.mjs";

for (const width of [...WIDTHS, ...TABLETS]) {
	test(`every page on ${device(width)}: no text is cut off or on top of other text`, async ({browser}) => {
		test.setTimeout(60_000);
		const {page, check, done} = await openPhone(browser, width);
		// The homebrew comes from the site.
		await page.addInitScript(brew => localStorage.setItem("test-brew", JSON.stringify(brew)), [{head: {filename: "long.json"}, body: BREW}]);
		await page.goto("/ledger.html");
		await expect(page.getByText("No characters yet.")).toBeVisible();
		await check("empty roster");
		// A 5etools site is no app of its own, so there is nothing to install.
		await page.getByRole("button", {name: "How to keep them safe"}).click();
		await expect(page.getByRole("dialog").getByRole("heading", {level: 4})).toHaveText(["In this browser", "Save automatically to a folder", "In the state file of this site"]);
		await check("keep the characters safe");
		await page.keyboard.press("Escape");
		// The question after "Load State from File", with a long name. The answer leaves the page as it was.
		await page.evaluate(() => StorageUtil.pSet("adventurers-ledger", {pictures: false, characters: [{id: "phone0000001", updatedAt: "2026-02-01", data: {name: "Bartholomew-Maximilian von und zu Hohenstauffenberg-Lichtenfels"}, summary: {}}, 5]}));
		await page.reload();
		await expect(page.getByTestId("state-offer")).toBeVisible();
		await check("characters from the state file");
		await page.getByRole("button", {name: "Keep only what is here"}).click();
		await expect(page.getByTestId("state-offer")).toHaveCount(0);
		await walkPages(page, check, "/ledger.html", {tools: false});
		await done();
	});
}

for (const width of WIDTHS) {
	test(`every dialog on a phone of ${width} px`, async ({browser}) => {
		test.setTimeout(60_000);
		const {page, check, done} = await openPhone(browser, width);
		await page.goto("/ledger.html");
		await expect(page.getByText("No characters yet.")).toBeVisible();
		await walkDialogs(page, check, "/ledger.html", {editors: false});
		// The lists of the Bestiary of the site, with a long name and with each of the notes.
		await page.evaluate(() => StorageUtil.pSet("sublist_bestiary.html", {name: "Bartholomew-Maximilian von und zu Hohenstauffenberg-Lichtenfels", items: [
			{h: "test%20goblin_tst", c: 40, customHashId: "x"}, {h: "donaudampfschifffahrtsgesellschaftskapitaen%20ghost_xyz", c: 1},
		]}));
		await page.goto("/ledger.html#/parties");
		await page.locator("a[href*='#/party/']").first().click();
		await page.getByRole("button", {name: "Invite link"}).click();
		await page.getByRole("button", {name: "QR code"}).click();
		await expect(page.getByRole("img", {name: "QR code with the invite link"})).toBeVisible();
		await check("the QR code of an invite link");
		await page.keyboard.press("Escape");
		await page.goto(`${page.url().replace(/(#\/party\/[^/]+).*/, "$1")}/prepare`);
		await page.getByRole("button", {name: "From the Bestiary"}).click();
		await expect(page.getByRole("dialog")).toContainText("The list is too long");
		await check("encounter, lists of the Bestiary");
		await done();
	});
}
