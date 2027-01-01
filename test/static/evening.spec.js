// Two evenings of a party with a DM and three players, each in an own browser: a fight, spells, a rest and loot, with
// a lost connection and another browser of the DM in between. Once for each version of the rules.
import {test, expect} from "@playwright/test";
import {EVENINGS, allConnected, castAndConcentrate, dmSeesHp, endFight, fight, giveCondition, hpField, hurt, importHero, join, longRest, loseNetwork, moveDm, moveDmInFight, openBrowser, openPage, openSheets, shareLoot, sitDown, startParty, typeHp} from "../helpers/evening.mjs";

// Chromium 159 refuses a new direct connection now and then, and that connection never comes up.
test("a player joins although the first direct connection does not come up", async ({browser}) => {
	const {brew, heroes} = EVENINGS["2024"];
	const [dm, player] = [await openBrowser(browser, brew), await openBrowser(browser, brew)];
	const {link} = await startParty(dm, "2024", "Second try");
	await importHero(player, heroes[0]);
	await dm.evaluate(() => {
		const {setLocalDescription} = RTCPeerConnection.prototype;
		RTCPeerConnection.prototype.setLocalDescription = async function () {
			RTCPeerConnection.prototype.setLocalDescription = setLocalDescription;
			throw new DOMException("No identity", "OperationError");
		};
	});
	await join(player, link, "Paul");
	await expect(dm.getByTestId("table")).toContainText("Players connected: 1");
	for (const page of [dm, player]) await page.context().close();
});

for (const rules of ["2024", "2014"]) {
	test.describe(`an evening with the ${rules} rules`, () => {
		test.describe.configure({mode: "serial", timeout: 120_000});
		let table;

		test("three players join at the same moment", async ({browser}) => {
			table = await sitDown(browser, rules, `Evening ${rules}`);
			for (const name of table.names) await expect(table.dm.getByRole("article", {name})).toContainText("Connected");
		});

		test("the fight: initiative, damage, a spell with concentration and a condition", async () => {
			await fight(table);
			await hurt(table, [6, 5, 4]);
			await castAndConcentrate(table);
			await giveCondition(table, 2);
			await endFight(table);
		});

		test("the DM and all players reload in the middle of the evening", async () => {
			const {dm, players} = table;
			await openSheets(table);
			const before = await Promise.all(players.map(page => hpField(page).inputValue()));
			await Promise.all([dm, ...players].map(page => page.reload()));
			await openPage(dm, `/party/${table.id}`);
			await allConnected(table);
			for (const [i, page] of players.entries()) {
				await expect(hpField(page)).toHaveValue(before[i]);
				await dmSeesHp(dm, table.names[i], before[i]);
			}
		});

		test("a player loses the connection and plays on, and both sides come together again", async () => {
			const {dm, players: [player], ids: [id], names: [name]} = table;
			const back = await loseNetwork(player);
			await expect(dm.getByTestId("table")).toContainText("Players connected: 2", {timeout: 75_000});
			await typeHp(player, "=9");
			await openPage(dm, `/c/${id}/sheet`);
			await dm.getByTestId("on-you").getByRole("button", {name: "+ Condition"}).click();
			await dm.getByRole("dialog").getByRole("button", {name: table.condition, exact: true}).click();
			await dm.keyboard.press("Escape");
			await expect(player.getByTestId("on-you")).not.toContainText(table.condition);
			await back();
			await expect(player.getByTestId("on-you")).toContainText(table.condition, {timeout: 45_000});
			await expect(hpField(player)).toHaveValue("9");
			await openPage(dm, `/party/${table.id}`);
			await dmSeesHp(dm, name, 9);
		});

		test("the DM loses the connection, and all players come back", async () => {
			const {dm, players} = table;
			const back = await loseNetwork(dm);
			await expect(dm.getByTestId("table")).toContainText("No internet connection");
			await typeHp(players[2], "=8");
			await back();
			await allConnected(table);
			await dmSeesHp(dm, table.names[2], 8);
		});

		test("a long rest and the loot", async () => {
			await longRest(table);
			await shareLoot(table, "Silver chalice");
		});

		test("the DM moves to another browser, and the second evening goes on there", async ({browser}, info) => {
			table = await moveDm(browser, table, info.outputPath("all.json"));
			await expect(table.dm.locator(".crew-row")).toHaveCount(3);
			await fight(table);
			await hurt(table, [3, 2, 1]);
			await castAndConcentrate(table);
			await longRest(table);
			await shareLoot(table, "Golden comb");
		});

		test("the DM moves to another browser in the middle of a fight, and the fight goes on", async ({browser}, info) => {
			table = await moveDmInFight(browser, table, info.outputPath("fight.json"));
			await endFight(table);
		});
	});
}
