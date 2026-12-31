// The administration: content of the server, backup, users, and the sources of a party.
import {expect, test} from "@playwright/test";
import {addCharacter, addHomebrew, flow, heroJoins, page} from "../helpers/flows.mjs";

flow({hero: true, party: true});

test("admin: all shown hits and all blocked entries are blocked or unblocked in one step", async () => {
	await page.goto("/#/admin");
	await page.reload();
	const panel = page.locator(".panel", {hasText: "Content for the whole server"});
	await panel.getByPlaceholder("Search entries").fill("Practice Spell");
	const hits = panel.locator("li", {hasText: "Practice Spell"});
	await expect(hits.first()).toBeVisible();
	const n = await hits.count();
	expect(n).toBeGreaterThan(3);
	await hits.first().getByRole("button", {name: "Block", exact: true}).click();
	await panel.getByRole("button", {name: `Block all shown (${n - 1})`}).click();
	await expect(panel.getByRole("button", {name: "Block all shown (0)"})).toBeDisabled();
	await expect(panel.getByRole("button", {name: `Unblock all ${n} entries`})).toBeVisible();
	await panel.getByRole("button", {name: `Unblock all shown (${n})`}).click();
	await expect(panel.getByText("No single entries blocked.")).toBeVisible();
	await panel.getByRole("button", {name: `Block all shown (${n})`}).click();
	await panel.getByRole("button", {name: `Unblock all ${n} entries`}).click();
	await expect(panel.getByText("No single entries blocked.")).toBeVisible();
	// A magic variant is an item there.
	await panel.getByPlaceholder("Search entries").fill("+1 Weapon");
	await panel.locator("li", {hasText: "+1 Weapon"}).getByRole("button", {name: "Block", exact: true}).click();
	await expect(panel.locator("li", {hasText: "+1 Weapon Item · TST"}).getByRole("button", {name: "Remove"})).toBeVisible();
	// Nothing is saved without "Save".
});

test.describe("a blocked entry and its links", () => {
	test.describe.configure({mode: "serial"});

	test("admin: block an entry for the whole server", async () => {
		await addCharacter({name: "Spellbook", levels: [{class: "wizard|tst", hp: null}]});
		await page.goto("/#/admin");
		const panel = page.locator(".panel", {hasText: "Content for the whole server"});
		await expect(panel).toBeVisible();
		await panel.getByPlaceholder("Search entries").fill("Practice Spell B");
		await panel.locator("li", {hasText: "Practice Spell B"}).getByRole("button", {name: "Block"}).click();
		await panel.getByRole("button", {name: "Save"}).click();
		await expect(page.getByText("Saved. The data is being rebuilt.")).toBeVisible();
		// After the rebuild, the spell is gone from the lists.
		await expect.poll(() => page.evaluate(async () => (await (await fetch("/api/admin/status")).json()).data.state), {timeout: 20_000}).toBe("ready");
		await page.goto("/#/");
		await page.reload();
		await page.locator(".card", {hasText: "Spellbook"}).getByRole("button", {name: "Build"}).click();
		await page.locator(".steps a", {hasText: "Spells"}).click();
		await page.getByRole("button", {name: "Show list: Spellbook"}).click();
		const list = page.locator(".flist").first();
		await list.getByRole("searchbox").fill("Practice Spell");
		await expect(list.locator(".flist__table tbody tr")).toHaveCount(9);
		await expect(list.locator(".flist__table tbody tr", {hasText: "Practice Spell B"})).toHaveCount(0);
	});

	test("links to the own 5etools website: an entry links to the same entry there", async () => {
		const builder = page.url();
		// The data of the tests comes from a folder, so there is no link until the admin enters an address.
		const list = page.locator(".flist").first();
		await list.locator(".flist__table tbody tr", {hasText: "Practice Spell A"}).first().locator("td").first().click();
		const link = page.getByRole("link", {name: "Open Practice Spell A on your 5etools website"});
		// The entry shows beside the list, or in a window where there is no room for that.
		await expect(page.locator(".stats__name:visible", {hasText: "Practice Spell A"}).first()).toBeVisible();
		await expect(link).toHaveCount(0);
		await page.keyboard.press("Escape");

		const setWebsite = async address => {
			await page.goto("/#/admin");
			const panel = page.locator(".panel", {hasText: "Links to your 5etools website"});
			await panel.getByLabel("Website address").fill(address);
			const saved = page.waitForResponse(r => r.url().endsWith("/api/admin/website") && r.ok());
			await panel.getByLabel("Website address").press("Enter");
			await saved;
		};
		await setWebsite("https://someone:secret@5e.example.org/tools");
		await expect(page.getByLabel("Website address")).toHaveValue("https://5e.example.org/tools");
		await page.goto(builder);
		await page.getByRole("button", {name: "Show list: Spellbook"}).click();
		const again = page.locator(".flist").first();
		await again.getByRole("searchbox").fill("Practice Spell A");
		await again.locator(".flist__table tbody tr", {hasText: "Practice Spell A"}).first().locator("td").first().click();
		await expect(link).toHaveAttribute("href", "https://5e.example.org/tools/spells.html#practice%20spell%20a_tst");
		await expect(link).toHaveAttribute("target", "_blank");
		await expect(link).toHaveAttribute("rel", "noopener noreferrer");
		await page.screenshot({path: "test-results/website-link.png"});
		await page.keyboard.press("Escape");
		await setWebsite("");
	});
});

test("5etools blocklist: import into the sources of a party and into the content settings", async () => {
	await addHomebrew("Practice Magic", {_meta: {sources: [{json: "PRMAG", abbreviation: "PRM", full: "Practice Magic"}]}, spell: [{name: "Practice Glow", source: "PRMAG", level: 0, school: "V", entries: ["A test glow."]}]});
	const rule = (category, displayName, source, hash = "mock_hash") => ({displayName, hash, category, source, isAuto: false});
	const whole = source => rule("*", "*", source, "*");
	const jsonFile = doc => ({name: "5etools-blocklist.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(doc))});
	// "prmag" is the id of the homebrew source from above, and "PRM" is its abbreviation. Only the id counts.
	const upload = jsonFile({fileType: "content-blocklist", moduleVersion: "3.15.6-test", blocklist: [
		whole("tsw"), whole("prmag"), whole("PRM"), whole("NOSUCH"),
		rule("spell", "Practice Spell C", "tst"),
		rule("subrace", "Mock Subrace", "TST"),
		rule("spell", "*", "TST", "*"),
	]});
	const importFile = async (scope, file) => {
		const chooser = page.waitForEvent("filechooser");
		await scope.getByRole("button", {name: "Import 5etools blocklist"}).click();
		await (await chooser).setFiles(file);
		return page.getByRole("dialog", {name: "Import 5etools blocklist"});
	};
	const read = url => page.evaluate(async u => (await fetch(u, {headers: {"X-Requested-With": "ledger"}})).json(), url);

	// A party takes the sources only.
	await page.goto("/#/parties");
	await page.getByRole("link", {name: "Friday Group"}).click();
	await page.getByRole("link", {name: "Settings", exact: true}).click();
	const partyUrl = `/api/parties/${new URL(page.url()).hash.split("/")[2]}`;
	const storedParty = (await read(partyUrl)).party.sourcePolicy;
	const mode = page.getByRole("combobox", {name: "Allowed sources"});
	await mode.selectOption("all");
	let dialog = await importFile(page, upload);
	await expect(dialog).toContainText("2 sources will be blocked.");
	await expect(dialog).toContainText("Single entries do not apply to a party. This file has 1 single entry");
	await expect(dialog).toContainText("Not in your data: 2 sources (PRM, NOSUCH)");
	await expect(dialog).toContainText("Skipped entries: 2");
	await dialog.getByRole("button", {name: "Apply"}).click();
	await expect(dialog).toHaveCount(0);
	await expect(mode).toHaveValue("blacklist");
	for (const id of ["TSW", "PRMAG"]) await expect(page.locator(`.sources-list label[title="${id}"] input`)).toBeChecked();
	await expect(page.getByText("2 selected")).toBeVisible();
	// The settings of a party save themselves.
	await expect(page.getByText("Saved", {exact: true}).first()).toBeVisible();
	const imported = (await read(partyUrl)).party.sourcePolicy;
	expect(imported).not.toEqual(storedParty);
	expect(imported.list).toEqual(expect.arrayContaining(["TSW", "PRMAG"]));

	await page.goto("/#/admin");
	const panel = page.locator(".panel", {hasText: "Content for the whole server"});
	await expect(panel).toBeVisible();
	const content = async () => (await read("/api/admin/content")).policy;
	const before = await content();
	try {
		dialog = await importFile(panel, upload);
		await expect(dialog).toContainText("2 sources and 1 single entry will be blocked.");
		await expect(dialog).toContainText("Not in your data: 2 sources (PRM, NOSUCH)");
		await expect(dialog).toContainText("Skipped entries: 2");
		await expect(dialog.getByRole("button", {name: "Apply"})).toBeInViewport();
		await dialog.getByRole("button", {name: "Cancel"}).click();
		await expect(panel.getByText("0 sources blocked")).toBeVisible();
		// The same file works a second time.
		dialog = await importFile(panel, upload);
		await dialog.getByRole("button", {name: "Apply"}).click();
		await expect(panel.getByText("2 sources blocked")).toBeVisible();
		await expect(panel.locator("label[title=\"TSW\"] input")).toBeChecked();
		await expect(panel.locator("li", {hasText: "Practice Spell C"})).toBeVisible();
		await expect(panel.getByText("The import is not saved yet.")).toBeVisible();
		expect(await content()).toEqual(before);
		await panel.getByRole("button", {name: "Save", exact: true}).click();
		await expect(page.getByText("Saved. The data is being rebuilt.")).toBeVisible();
		await expect(panel.getByText("The import is not saved yet.")).toHaveCount(0);
		expect(await content()).toEqual({mode: "blacklist", sources: ["TSW", "PRMAG"], entities: [...before.entities, {kind: "spell", name: "Practice Spell C", source: "TST"}]});
		// Another file is refused, and the dialog says why.
		dialog = await importFile(panel, jsonFile({fileType: "homebrew"}));
		await expect(dialog.getByRole("alert")).toContainText("not a 5etools blocklist");
		await expect(dialog.getByRole("button", {name: "Apply"})).toHaveCount(0);
		await dialog.locator(".modal__foot").getByRole("button", {name: "Close"}).click();
		await expect(dialog).toHaveCount(0);
	} finally {
		// The tests after this one get the settings from before.
		await page.evaluate(async policy => {
			await fetch("/api/admin/content", {method: "PUT", headers: {"X-Requested-With": "ledger", "Content-Type": "application/json"}, body: JSON.stringify(policy)});
		}, before);
		await expect.poll(async () => (await read("/api/admin/status")).data.state, {timeout: 20_000}).toBe("ready");
		expect(await content()).toEqual(before);
		await page.reload();
	}
});

test("admin: download a backup, check it and restore it", async () => {
	await page.goto("/#/admin");
	const panel = page.locator(".panel", {has: page.getByRole("heading", {name: "Backup and restore"})});
	const [download] = await Promise.all([page.waitForEvent("download"), panel.getByRole("button", {name: "Download backup"}).click()]);
	expect(download.suggestedFilename()).toMatch(/^ledger-backup-\d{8}-\d{6}\.json\.gz$/);
	const file = await download.path();
	await panel.locator("#backup-file").setInputFiles(file);
	await expect(panel.getByRole("row", {name: /^Characters/})).toBeVisible();
	await expect(panel.getByText(/Backup from .* \(version/)).toBeVisible();
	await panel.getByRole("button", {name: "Restore now"}).click();
	await page.getByRole("dialog").getByRole("button", {name: "Restore now"}).click();
	await expect(panel.getByText(/Restore finished/)).toBeVisible();
	// A bad file shows an error and offers no restore button.
	await panel.locator("#backup-file").setInputFiles({name: "bad.gz", mimeType: "application/gzip", buffer: Buffer.from("not a backup")});
	await expect(panel.getByRole("alert")).toContainText("not a backup");
	await expect(panel.getByRole("button", {name: "Restore now"})).toHaveCount(0);
});

test("users: their own page, and a temporary password shows only in the row of the user", async () => {
	await page.goto("/#/admin");
	await expect(page.getByRole("button", {name: "Add user"})).toHaveCount(0);
	await page.locator(".page__nav").getByRole("link", {name: "Users"}).click();
	await expect(page).toHaveURL(/#\/users$/);
	await page.getByPlaceholder("Username").fill("newcomer");
	await page.getByRole("button", {name: "Add user"}).click();
	const row = page.locator("tr", {hasText: "newcomer"});
	const temp = row.getByTestId("temp-password");
	await expect(temp.locator("code")).toHaveText(/.{8,}/);
	const password = await temp.locator("code").textContent();
	// The password is nowhere else on the page.
	expect((await page.locator("body").innerText()).split(password).length - 1).toBe(1);
	await temp.getByRole("button", {name: "Hide"}).click();
	await expect(row.getByTestId("temp-password")).toHaveCount(0);
	await row.getByRole("button", {name: "Reset password"}).click();
	await expect(row.getByTestId("temp-password")).toBeVisible();
	await expect(page.locator(".alert", {hasText: "Temporary password for"})).toHaveCount(0);
});

test("monster browser: the sources of the party decide which monsters show", async () => {
	await heroJoins();
	await addCharacter({name: "Dru Test", ruleset: "2014", species: {key: "oldling|ts1"}, levels: Array.from({length: 5}, () => ({class: "druid|ts1", hp: null}))});
	// One monster of a further source, added to the list on the way to the browser.
	await page.route("**/api/data/monsters?list=1", async route => {
		const response = await route.fetch();
		const body = await response.json();
		body.monsters.push(["Forbidden Beast", "XOTHER", "0", "T", "beast", 1, ""]);
		await route.fulfill({response, json: body});
	});
	await page.goto("/#/parties");
	await page.getByRole("link", {name: "Friday Group"}).click();
	await expect(page.locator(".party-nav")).toBeVisible();
	const partyId = new URL(page.url()).hash.split("/")[2];
	const setPolicy = policy => page.evaluate(async ({id, sourcePolicy}) => {
		const res = await fetch(`/api/parties/${id}`, {method: "PUT", headers: {"Content-Type": "application/json", "X-Requested-With": "ledger"}, body: JSON.stringify({sourcePolicy})});
		return res.status;
	}, {id: partyId, sourcePolicy: policy});
	const before = await page.evaluate(async id => (await (await fetch(`/api/parties/${id}`)).json()).party.sourcePolicy, partyId);

	const openBrowser = async () => {
		await page.goto("/#/");
		await page.locator(".card", {hasText: "Ser Test"}).getByRole("button", {name: "Sheet"}).click();
		await page.getByRole("tab", {name: "Companions"}).click();
		const add = page.getByTestId("add-companion");
		const browse = add.getByRole("button", {name: "Browse monsters"});
		await expect(add).toBeVisible();
		if (await browse.count()) await browse.click();
		await add.getByRole("searchbox").fill("Forbidden");
		return add;
	};

	expect(await setPolicy({mode: "all", list: []})).toBe(200);
	let add = await openBrowser();
	await expect(add.locator("tbody tr", {hasText: "Forbidden Beast"})).toHaveCount(1);
	await expect(add.getByTestId("monster-sources-note")).toHaveCount(0);

	expect(await setPolicy({mode: "blacklist", list: ["XOTHER"]})).toBe(200);
	await page.reload();
	add = await openBrowser();
	await expect(add.getByTestId("monster-sources-note")).toContainText("Monsters hidden by the sources of your party: 1.");
	await expect(add.locator("tbody tr", {hasText: "Forbidden Beast"})).toHaveCount(0);

	// With no allowed source at all, the browser says what to do.
	expect(await setPolicy({mode: "whitelist", list: ["NOTHING"]})).toBe(200);
	await page.reload();
	await page.goto("/#/");
	await page.locator(".card", {hasText: "Ser Test"}).getByRole("button", {name: "Sheet"}).click();
	await page.getByRole("tab", {name: "Companions"}).click();
	const empty = page.getByTestId("add-companion");
	const browse = empty.getByRole("button", {name: "Browse monsters"});
	if (await browse.count()) await browse.click();
	await expect(empty).toContainText("No monster comes from an allowed source");

	expect(await setPolicy(before)).toBe(200);

	// The Wild Shape dialog follows the sources too. This druid is in no party, so its own sources count.
	await page.goto("/#/");
	await page.locator(".card", {hasText: "Dru Test"}).getByRole("button", {name: "Sheet"}).click();
	await expect(page.locator(".sheet-name")).toHaveText("Dru Test");
	const druidId = new URL(page.url()).hash.split("/")[2];
	const setOwn = sourcePolicy => page.evaluate(async ({id, sourcePolicy}) => {
		const {character} = await (await fetch(`/api/characters/${id}`)).json();
		const res = await fetch(`/api/characters/${id}`, {method: "PUT", headers: {"Content-Type": "application/json", "X-Requested-With": "ledger"}, body: JSON.stringify({data: {...character.data, sourcePolicy}, version: character.version})});
		return {status: res.status, before: character.data.sourcePolicy};
	}, {id: druidId, sourcePolicy});
	const own = await setOwn({mode: "blacklist", list: ["XOTHER"]});
	expect(own.status).toBe(200);
	await page.reload();
	const revert = page.getByTestId("ws-revert");
	const assume = page.getByTestId("ws-assume");
	await expect(revert.or(assume)).toBeVisible();
	if (await revert.count()) await revert.click();
	await assume.click();
	const dialog = page.getByRole("dialog");
	await expect(dialog.getByTestId("monster-sources-note")).toContainText("Monsters hidden by the sources of your character: 1.");
	await dialog.getByRole("button", {name: "Show all monsters"}).click();
	await dialog.getByRole("searchbox").fill("Forbidden");
	await expect(dialog.locator("tbody tr", {hasText: "Forbidden Beast"})).toHaveCount(0);
	await dialog.getByRole("button", {name: "Close"}).click();
	expect((await setOwn(own.before)).status).toBe(200);
	await page.unroute("**/api/data/monsters?list=1");
});
