// The DM sends the invite link while the table is closed. The player prepares a character with it, with the homebrew of the
// DM, and the character joins when the table opens.
import {test, expect} from "@playwright/test";
import {DEVICES, shoot} from "../helpers/shots.mjs";
import {layoutProblems} from "../helpers/layout.mjs";
import {openQrCode} from "../helpers/qr.mjs";

const feat = source => ({name: `Feat of ${source}`, source, entries: ["A test."]});
const brew = source => ({_meta: {sources: [{json: source, full: `Book ${source}`, abbreviation: source}]}, feat: [feat(source)]});

/** A browser with homebrew in its site, and with the files that the repository of the site has. */
async function visitor (browser, viewport, {installed = [], repository = []} = {}) {
	const context = await browser.newContext({viewport, hasTouch: viewport.width < 1100});
	const page = await context.newPage();
	page.on("pageerror", e => {
		throw e;
	});
	await page.goto("/index.html");
	await page.evaluate(([have, repo]) => {
		localStorage.setItem("test-brew", JSON.stringify(have.map(body => ({head: {}, body}))));
		localStorage.setItem("test-brew-repo", JSON.stringify(repo));
	}, [installed.map(brew), Object.fromEntries(repository.map(source => [source, brew(source)]))]);
	return page;
}

async function makeParty (gm, ruleset) {
	await gm.goto("/ledger.html#/parties");
	await gm.fill("#player-name", "Mira");
	await gm.fill("#pc-name", "The Early Ones");
	await gm.locator("#pc-rules").selectOption(ruleset);
	await gm.getByRole("button", {name: "Create party"}).click();
	await expect(gm.locator(".party-head__name")).toHaveText("The Early Ones");
}

for (const [name, viewport] of Object.entries(DEVICES)) test(`a player prepares before the table opens, on a ${name}`, async ({browser}) => {
	const ruleset = name === "tablet" ? "2014" : "2024";
	const gm = await visitor(browser, viewport, {installed: ["HBOpen", "HBPrivate"]});
	await makeParty(gm, ruleset);
	// The party allows all books and the homebrew.
	await gm.goto(`${gm.url()}/settings`);
	await gm.getByLabel("Allowed sources").first().selectOption("all");
	await expect(gm.getByText("Saved", {exact: true}).first()).toBeVisible();
	await gm.locator(".party-nav").getByRole("link", {name: /^Group/}).click();
	await expect(gm.getByTestId("table")).toContainText("The table is closed.");
	await gm.getByRole("button", {name: "Invite link"}).click();
	await expect(gm.getByTestId("table")).toContainText("This link works while the table is closed.");
	await expect(gm.getByTestId("table")).toContainText("The table is closed.");
	const link = await gm.getByLabel("Invite link").inputValue();
	expect(await layoutProblems(gm)).toEqual([]);
	await shoot(gm, `dm-${name}`);
	await openQrCode(gm, link);
	expect(await layoutProblems(gm)).toEqual([]);
	await shoot(gm, `qr-${name}`);
	await gm.keyboard.press("Escape");

	const player = await visitor(browser, viewport, {repository: ["HBOpen"]});
	await player.goto(link);
	const homebrew = player.getByTestId("invite-homebrew");
	await expect(homebrew).toContainText("HBOpen, HBPrivate");
	expect(await layoutProblems(player)).toEqual([]);
	await shoot(player, `homebrew-${name}`);
	await homebrew.getByRole("button", {name: "Load the homebrew"}).click();
	await expect(homebrew).toContainText("The site does not find this homebrew: HBPrivate.");
	await player.getByRole("link", {name: "New character"}).click();
	await expect(player.getByTestId("invited")).toContainText("is not open now");
	await expect(player.locator("#nc-rules")).toHaveValue(ruleset);
	await expect(player.locator("#nc-rules")).toBeDisabled();
	await player.fill("#player-name", "Paul");
	await player.fill("#nc-name", "Early Bird");
	expect(await layoutProblems(player)).toEqual([]);
	await shoot(player, `new-${name}`);
	await player.getByRole("button", {name: "Create", exact: true}).click();
	await expect(player).toHaveURL(/\/build\/class$/, {timeout: 25_000});

	await player.goto("/ledger.html#/parties");
	await player.getByRole("link", {name: /The Early Ones/}).click();
	await expect(player.getByTestId("table")).toContainText("joins by itself when your DM opens the table");
	await expect(player.locator(".crew-row")).toContainText("Early Bird");
	expect(await layoutProblems(player)).toEqual([]);
	await shoot(player, `waiting-${name}`);
	for (const part of ["Treasury", "Notes", "Initiative"]) {
		await player.locator(".party-nav").getByRole("link", {name: new RegExp(`^${part}`)}).click();
		await expect(player.locator(".party-nav")).toBeVisible();
	}
	await player.locator(".party-nav").getByRole("link", {name: /^Group/}).click();

	await gm.getByRole("button", {name: "Open the table"}).click();
	await expect(gm.locator(".crew-row", {hasText: "Early Bird"})).toContainText("Connected", {timeout: 45_000});
	await expect(player.getByTestId("table")).toHaveCount(0);
	await gm.context().close();
	await player.context().close();
});
