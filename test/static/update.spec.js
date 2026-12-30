// An update of the site between two evenings: the first evening is with an older version of the Ledger, and the party
// plays on with this one. The older version is not in the repository, so the test skips without it:
//
//   node scripts/build-older.mjs <commit> <folder>
//   OLDER_LEDGER=<folder> npm run test:static -- update
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {test, expect} from "@playwright/test";
import {allConnected, castAndConcentrate, dmSeesHp, endFight, fight, goldOf, hpField, hurt, loadAll, longRest, moveDm, openPage, openSheets, saveAll, shareLoot, sitDown} from "../helpers/evening.mjs";

const OLDER = process.env.OLDER_LEDGER;
const FILES = /\/(ledger\.html|js\/ledger\/[^?]*|css\/ledger\/[^?]*)(\?.*)?$/;
const TYPES = {".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css"};

test.skip(!OLDER, "OLDER_LEDGER is not set");

/** The site has the older version for this browser, until `update`. */
const served = {older: 0};
const prepare = context => context.route(FILES, async route => {
	const file = path.join(OLDER, FILES.exec(new URL(route.request().url()).pathname)[1]);
	served.older++;
	await route.fulfill({body: await fs.readFile(file), contentType: TYPES[path.extname(file)] || "application/octet-stream", headers: {"Cache-Control": "no-cache"}});
});
async function update (page) {
	await page.context().unrouteAll({behavior: "wait"});
	await page.reload();
}

for (const rules of ["2024", "2014"]) {
	test.describe(`an update between two evenings with the ${rules} rules`, () => {
		test.describe.configure({mode: "serial", timeout: 150_000});
		let table;
		let hp;
		let olderFile;

		test("the first evening, with the older version", async ({browser}) => {
			table = await sitDown(browser, rules, `Update ${rules}`, {prepare});
			expect(served.older).toBeGreaterThan(8);
			await shareLoot(table, "Silver chalice");
			await fight(table);
			hp = await hurt(table, [6, 5, 4]);
			olderFile = path.join(await fs.mkdtemp(path.join(os.tmpdir(), "ledger-older-")), "all.json");
			await saveAll(table.dm, olderFile);
			await openPage(table.dm, `/party/${table.id}`);
		});

		test("one player has the new version, and the DM still has the older one", async () => {
			await update(table.players[1]);
			await allConnected(table);
			await castAndConcentrate(table);
			hp = await hurt(table, [1, 1, 1]);
		});

		test("the DM has the new version, and a player still has the older one", async () => {
			await openPage(table.dm, `/party/${table.id}`);
			await update(table.dm);
			await update(table.players[0]);
			await allConnected(table);
			await openSheets(table);
			for (const [i, page] of table.players.entries()) {
				await expect(hpField(page)).toHaveValue(hp[i]);
				await dmSeesHp(table.dm, table.names[i], hp[i]);
			}
			await hurt(table, [2, 1, 1]);
		});

		test("the second evening: the fight goes on, and everybody has the new version", async () => {
			await update(table.players[2]);
			await openPage(table.dm, `/party/${table.id}/initiative`);
			await expect(table.dm.locator(".init-bar")).toContainText("Round 2");
			await expect(table.dm.locator(".init-row")).toHaveCount(4);
			await endFight(table);
			await fight(table);
			await castAndConcentrate(table);
			await longRest(table);
			await shareLoot(table, "Golden comb");
			let chalices = 0;
			for (const page of table.players) chalices += await page.locator("tr", {hasText: "Silver chalice"}).count();
			expect(chalices).toBe(1);
		});

		test("the file of the older version brings the party to a new browser, and the DM can move on", async ({browser}, info) => {
			const other = await loadAll(browser, table.brew, olderFile);
			await openPage(other, `/party/${table.id}/treasury`);
			await expect(goldOf(other)).toHaveText("1");
			await expect(other.locator(".treasury")).toContainText("took 1 x Silver chalice");
			await other.context().close();
			table = await moveDm(browser, table, info.outputPath("all.json"));
			await expect(table.dm.locator(".crew-row")).toHaveCount(3);
			await hurt(table, [1, 1, 1]);
		});

		test("the older version takes a file of the new version", async ({browser}, info) => {
			const file = info.outputPath("new.json");
			await saveAll(table.dm, file);
			expect(JSON.parse(await fs.readFile(file, "utf8")).parties[0].initiative).toMatchObject({started: true, round: 2});
			const older = await loadAll(browser, table.brew, file, {prepare});
			await openPage(older, `/party/${table.id}/treasury`);
			await expect(older.locator(".treasury")).toContainText("Golden comb");
			await older.context().close();
		});
	});
}
