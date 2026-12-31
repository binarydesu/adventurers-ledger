// The box "Actions" of the sheet.
import {newCharacter} from "../../shared/character.js";
import {expect, test} from "@playwright/test";
import {addHomebrew, flow, importCharacter, noSideScrollNow, page, priestCharacter, saved, spellRows} from "../helpers/flows.mjs";

flow();

test("actions: the main tab lists what the features give, and the player hides rows and adds them by hand", async () => {
	await importCharacter({
		...newCharacter({ruleset: "2024", name: "Quick Hands"}),
		abilities: {method: "manual", base: {str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10}},
		levels: [{class: "fighter|tst", hp: null}, {class: "fighter|tst", hp: null}],
	});
	await page.setViewportSize({width: 1280, height: 900});
	await page.getByRole("tab", {name: "Main"}).click();
	const box = page.locator(".actions-panel");
	const groups = box.locator(".action-cols__group .grow");
	const rows = box.locator(".action-cols__row");
	const parts = box.locator(".action-cols__part");
	// Standard actions give the groups "Action" and "Reaction", also without a row of a feature.
	await expect(groups).toHaveText(["Action", "Bonus Action", "Reaction"]);
	await expect(rows).toHaveCount(2);
	const wind = rows.filter({hasText: "Second Wind"});
	await expect(wind).toContainText("Fighter 1");

	// The weapons stand in the same box. A character without spells has no part for them, and no spell slots.
	await expect(parts).toHaveText(["Weapons", "Features"]);
	await expect(rows.first()).toContainText("Unarmed Strike");
	await expect(rows.first().locator(".action-cols__hit")).toHaveText("+5");
	await expect(rows.first().locator(".action-cols__range")).toHaveText("5 ft.");
	// The columns have their names in each group with values. "Reaction" has only standard actions, so it has none.
	const labels = type => box.locator(`.action-cols__type--${type} .action-cols__labels`);
	await expect(labels("action").getByRole("columnheader")).toHaveText(["Hit / DC", "Damage", "Range"]);
	await expect(labels("reaction")).toBeHidden();
	// Each name stands above its values, also on a phone.
	const left = async (scope, cell) => Math.round((await scope.locator(cell).first().boundingBox()).x);
	for (const width of [390, 1280]) {
		await page.setViewportSize({width, height: 900});
		for (const [index, cell] of [".action-cols__hit", ".action-cols__damage"].entries()) {
			expect(await left(labels("action"), `th >> nth=${index}`), `${cell} at ${width}`).toBe(await left(rows, cell));
		}
	}
	await expect(box.locator(".action-cols__group").first()).toContainText("Attacks per Attack action: 1");
	await expect(box.getByTestId("slot-line")).toHaveCount(0);
	await expect(page.getByRole("heading", {name: "Attacks", exact: true})).toHaveCount(0);

	// The row has the counter of its own uses.
	await expect(wind.getByRole("group", {name: "Uses of Second Wind"}).locator(".pip")).toHaveCount(2);

	await wind.locator(".attack-name").click();
	const dialog = page.getByRole("dialog");
	await expect(dialog).toContainText("As a Bonus Action, you catch your breath.");
	await dialog.locator(".modal__close").click();

	const picker = page.getByRole("dialog", {name: "Choose actions"});
	const check = name => picker.getByRole("checkbox", {name: new RegExp(`^${name}`)});
	const more = part => box.locator(`[data-more="${part}"]`);
	await expect(more("features")).toHaveCount(0);
	await box.getByRole("button", {name: "Choose actions"}).click();
	await check("Second Wind").uncheck();
	await expect(rows).toHaveCount(1);
	// A weapon can go too.
	await check("Unarmed Strike").uncheck();
	await expect(rows).toHaveCount(0);
	// Both are small buttons now, each in its group. A part without a row has its name and its buttons in one line.
	await expect(more("weapons")).toHaveText(/^\s*Weapons:\s*Unarmed Strike$/);
	await expect(more("features")).toHaveText(/^\s*Features:\s*Second Wind 2\/2$/);
	await expect(box.locator(".action-cols__type--bonus")).toContainText("Second Wind");
	// A feature whose text names no action, found with the search.
	await picker.getByRole("searchbox").fill("surge");
	await expect(picker.getByRole("checkbox")).toHaveCount(1);
	await picker.getByLabel("Group for Action Surge").selectOption({label: "Other"});
	await check("Action Surge").check();
	await picker.getByRole("button", {name: "Done"}).click();
	await expect(groups).toHaveText(["Action", "Bonus Action", "Reaction", "Other"]);

	// The server keeps both changes.
	await saved();
	await page.reload();
	await expect(groups).toHaveText(["Action", "Bonus Action", "Reaction", "Other"]);
	await expect(rows.first()).toContainText("Action Surge");
	await expect(more("features")).toHaveText(/Second Wind/);
	await box.getByRole("button", {name: "Choose actions"}).click();
	await picker.getByRole("button", {name: "Under \"More\" (2)"}).click();
	await expect(picker.getByRole("checkbox")).toHaveCount(2);
	await check("Second Wind").check();
	await expect(more("features")).toHaveCount(0);
	// The line stays in view, so a wrong click can go back.
	await expect(check("Second Wind")).toBeChecked();
	await check("Unarmed Strike").check();
	await expect(more("weapons")).toHaveCount(0);
	await picker.getByRole("button", {name: "All", exact: true}).click();
	await check("Action Surge").uncheck();
	await picker.getByRole("button", {name: "Done"}).click();
	await expect(groups).toHaveText(["Action", "Bonus Action", "Reaction"]);

	// On a phone, the values stand below the name, and nothing scrolls sideways.
	for (const width of [390, 320]) {
		await page.setViewportSize({width, height: 844});
		await noSideScrollNow();
	}
	const top = locator => locator.evaluate(el => el.getBoundingClientRect().top);
	expect(await top(rows.first().locator("td").nth(1))).toBeGreaterThan(await top(rows.first().locator("td").nth(0)) + 5);
	await page.setViewportSize({width: 1280, height: 720});
});

test("actions: the switches for this turn clear with the button and with the own turn of a fight", async ({browser}) => {
	const call = (p, url, body, method = "POST") => p.evaluate(async ([u, b, m]) => (await fetch(u, {method: m, headers: {"Content-Type": "application/json", "X-Requested-With": "ledger"}, body: b && JSON.stringify(b)})).json(), [url, body, method]);
	const {party} = await call(page, "/api/parties", {name: "Turn takers", ruleset: "2024"});
	const {tempPassword} = await call(page, "/api/admin/users", {username: "turntaker"});
	const context = await browser.newContext();
	const p = await context.newPage();
	await p.goto("/#/");
	await call(p, "/api/login", {username: "turntaker", password: tempPassword});
	await call(p, "/api/account/password", {current: tempPassword, next: "turntaker has a long passphrase"});
	const {character} = await call(p, "/api/characters", {data: {...newCharacter({ruleset: "2024", name: "Tess Turn"}), species: {key: "forkling; ember legacy|tst"}, levels: [1, 2].map(() => ({class: "fighter|tst", hp: null}))}});
	await p.goto(`/#/c/${character.id}/sheet`);
	await p.reload();

	// Without a party: the mouse and the keyboard set them, they stay after a reload, and only the button clears them.
	const box = p.locator(".actions-panel");
	const set = box.getByRole("group", {name: "Used this turn"});
	const used = async () => (await set.getByRole("button", {pressed: true}).allTextContents()).map(text => text.trim());
	await expect(set.getByRole("button")).toHaveText(["Action", "Bonus Action", "Reaction"]);
	await set.getByRole("button", {name: "Action", exact: true}).click();
	await set.getByRole("button", {name: "Reaction"}).focus();
	await p.keyboard.press("Space");
	await expect.poll(used).toEqual(["Action", "Reaction"]);
	await p.reload();
	await expect.poll(used).toEqual(["Action", "Reaction"]);
	// A used action does not lock its rows, and the character itself does not change.
	await expect(box.locator(".action-cols button:disabled")).toHaveCount(0);
	expect((await call(p, `/api/characters/${character.id}`, undefined, "GET")).character.version).toBe(character.version);
	await box.getByRole("button", {name: "New turn"}).click();
	await expect.poll(used).toEqual([]);

	// With a fight: the turn of somebody else changes nothing, the own turn clears them at once.
	await call(p, "/api/parties/join", {code: party.inviteCode, characterId: character.id});
	const hero = {id: "aaaaaaaaaaaaaaaa", kind: "pc", name: "Tess Turn", characterId: character.id, init: 10};
	const wolf = {id: "bbbbbbbbbbbbbbbb", kind: "npc", name: "Grey", init: 20};
	const fight = (round, turn, ...combatants) => call(page, `/api/parties/${party.id}/initiative`, {initiative: {started: true, round, turn, combatants}}, "PUT");
	await p.reload();
	await expect(p.getByRole("link", {name: "Party: Turn takers"})).toBeVisible();
	await set.getByRole("button", {name: "Reaction"}).click();
	await fight(1, 0, wolf, hero);
	await p.waitForTimeout(500);
	expect(await used()).toEqual(["Reaction"]);
	await fight(1, 1, wolf, hero);
	await expect.poll(used).toEqual([]);
	await set.getByRole("button", {name: "Bonus Action"}).click();
	await fight(2, 0, wolf, hero);
	await p.waitForTimeout(500);
	expect(await used()).toEqual(["Bonus Action"]);
	// The own turn begins while the sheet is closed.
	await p.goto("/#/");
	await expect(p.locator(".card", {hasText: "Tess Turn"})).toBeVisible();
	await fight(2, 1, wolf, hero);
	await p.goto(`/#/c/${character.id}/sheet`);
	await expect(set).toBeVisible();
	await expect.poll(used).toEqual([]);
	// The last one in the fight: each round is a new turn.
	await fight(2, 0, hero);
	await p.waitForTimeout(500);
	await set.getByRole("button", {name: "Action", exact: true}).click();
	await expect.poll(used).toEqual(["Action"]);
	await fight(3, 0, hero);
	await expect.poll(used).toEqual([]);

	// On a phone, the switches are large enough and nothing scrolls sideways.
	await p.setViewportSize({width: 390, height: 844});
	for (const button of await box.locator(".actions-used button").all()) expect((await button.boundingBox()).height).toBeGreaterThanOrEqual(24);
	expect(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

	// The DM only reads this sheet.
	await page.goto(`/#/c/${character.id}/sheet`);
	await expect(page.locator(".sheet-name")).toHaveText("Tess Turn");
	await expect(page.locator(".actions-panel")).toBeVisible();
	await expect(page.locator(".actions-used")).toHaveCount(0);
	await context.close();
});

test("actions: standard actions, quick spells with their cast button, spells of items and shared counters", async () => {
	await importCharacter(priestCharacter("Action Priest"));
	await page.getByRole("tab", {name: "Main"}).click();
	const box = page.locator(".actions-panel");
	const row = name => box.locator(".action-cols__row").filter({has: page.locator(".attack-name b", {hasText: new RegExp(`^${name}$`)})});
	// These spells have no to-hit value, save or dice, so they are buttons in the line of their group.
	const chip = name => box.getByRole("button", {name: new RegExp(`^${name} `)});
	await expect(chip("Quick Word")).toHaveAttribute("title", "Quick Word · 1st level");
	await expect(chip("Parry Ward")).toHaveAttribute("title", "Parry Ward · 1st level · Dawn · when a test fails");
	await expect(chip("Grow Test")).toBeVisible();
	await expect(row("Spark")).toContainText("Wand of Test Sparks");

	// The standard actions of the core book of this ruleset, and only those.
	const standard = box.locator(".action-cols__line", {hasText: "Standard:"});
	await expect(standard.getByRole("button")).toHaveText(["Test Sprint", "Test Swat"]);
	await standard.getByRole("button", {name: "Test Sprint"}).click();
	const dialog = page.getByRole("dialog");
	await expect(dialog).toContainText("A test action that everybody has.");
	await dialog.locator(".modal__close").click();

	// A small button shows the spell first. A close spends nothing. "Cast" below the text is the "Cast" of the Spells tab.
	await chip("Quick Word").click();
	await expect(dialog.getByRole("heading", {name: "Quick Word"})).toBeVisible();
	await expect(dialog).toContainText("Test spell Quick Word");
	await page.keyboard.press("Escape");
	await expect(dialog).toHaveCount(0);
	await expect(chip("Quick Word")).toBeFocused();
	await chip("Quick Word").click();
	await dialog.getByRole("button", {name: "Cast", exact: true}).click();
	await expect(dialog).toHaveCount(1);
	await expect(dialog).toContainText("What the cast spends");
	await dialog.getByRole("button", {name: "Cast", exact: true}).click();
	await expect(dialog).toHaveCount(0);
	await expect(page.locator(".toast", {hasText: "Quick Word"})).toHaveText("Quick Word: Cast with a 1st-level spell slot.");

	// The charges of the wand are one counter: in each row of its spells and in the resources.
	const pressed = locator => locator.locator('.pip[aria-pressed="true"]');
	await expect(pressed(row("Spark"))).toHaveCount(0);
	await row("Spark").getByRole("button", {name: "Wand of Test Sparks for Spark 1", exact: true}).click();
	await expect(pressed(row("Spark"))).toHaveCount(1);
	await expect(chip("Fireflies")).toHaveText("Fireflies 3rd level · 6/7");
	await expect(pressed(page.locator(".panel", {has: page.getByRole("heading", {name: "Resources"})}).locator("li", {hasText: "Wand of Test Sparks"}))).toHaveCount(1);

	await page.setViewportSize({width: 390, height: 844});
	await noSideScrollNow();
	await page.setViewportSize({width: 1280, height: 720});
});

test("actions: a cantrip rolls at once, a spell with a level asks for its slot, and the slots are those of the tab Spells", async () => {
	const wizard = "wizard|tst";
	await importCharacter({
		...newCharacter({ruleset: "2024", name: "One List"}),
		abilities: {method: "manual", base: {str: 10, dex: 14, con: 14, int: 16, wis: 10, cha: 10}},
		levels: [1, 2, 3].map(() => ({class: wizard, hp: null})),
		pools: {[`spells:${wizard}:cantrips`]: ["spark|tst", "glimmer|tst"], [`spells:${wizard}:book`]: ["burst|tst", "bolt|tst", "veil|tst"], [`spells:${wizard}:prepared`]: ["burst|tst", "bolt|tst"]},
	});
	await page.getByRole("tab", {name: "Main"}).click();
	const box = page.locator(".actions-panel");
	const row = name => box.locator(".action-cols__row", {has: page.getByText(name, {exact: true})});
	const slots = box.getByTestId("slot-line");
	const used = scope => scope.locator('.pip[aria-pressed="true"]');
	const lastRoll = page.locator(".dice-panel .roll").first();
	const dialog = page.getByRole("dialog");
	await expect(box.locator(".action-cols__part")).toHaveText(["Weapons", /^\s*Spells/]);
	await expect(row("Spark")).toContainText("Cantrip");
	await expect(row("Burst").locator(".action-cols__hit")).toHaveText("DEX 13");
	await expect(row("Burst").locator(".action-cols__range")).toHaveText("60 ft.");
	// The buttons for the levels show for a short list too. They count for the rows and for the small buttons.
	const levels = box.getByRole("group", {name: "Spell level"});
	const bolt = box.getByRole("button", {name: "Bolt 1st level"});
	await expect(levels.getByRole("button")).toHaveText(["All", "Cantrips", "1st", "2nd"]);
	await expect(bolt).toHaveText("Bolt 1st level");
	await expect(box.getByRole("button", {name: "Glimmer Cantrip"})).toBeVisible();
	await levels.getByRole("button", {name: "2nd"}).click();
	await expect(row("Burst")).toHaveCount(1);
	await expect(row("Spark")).toHaveCount(0);
	await expect(bolt).toHaveCount(0);
	await levels.getByRole("button", {name: "All"}).click();
	// A spell without a value is a button, and an unprepared spell of the book is not here.
	await expect(bolt).toHaveClass(/chip/);
	await expect(box).not.toContainText("Veil");

	await row("Spark").locator(".action-cols__hit .rollable").click();
	await expect(lastRoll).toContainText("Spark (spell attack)");
	await row("Spark").locator(".action-cols__damage .rollable").click();
	await expect(lastRoll).toContainText("2d10");
	await row("Burst").locator(".action-cols__damage .rollable").click();
	await expect(dialog).toContainText("What the cast spends");
	await expect(used(slots)).toHaveCount(0);
	await dialog.getByRole("button", {name: "Cancel"}).click();
	await expect(used(slots)).toHaveCount(0);
	await bolt.click();
	await dialog.getByRole("button", {name: "Cast", exact: true}).click();
	await dialog.getByRole("button", {name: "Cast", exact: true}).click();
	await expect(dialog).toHaveCount(0);
	await expect(used(slots)).toHaveCount(1);
	await page.getByRole("tab", {name: "Spells"}).click();
	const tab = page.locator(".spells-tab");
	await expect(used(tab)).toHaveCount(1);
	await tab.locator('.pip[aria-pressed="false"]').last().click();
	await page.getByRole("tab", {name: "Main"}).click();
	const both = await used(slots).count();
	expect(both).toBeGreaterThan(1);
	await page.getByRole("tab", {name: "Spells"}).click();
	await expect(used(tab)).toHaveCount(both);
	await page.getByRole("tab", {name: "Main"}).click();

	// The player chooses which spells have a row. The others are buttons in the same group. All stay on the tab "Spells".
	await box.getByRole("button", {name: "Choose actions"}).click();
	const picker = page.getByRole("dialog", {name: "Choose actions"});
	await picker.getByRole("checkbox", {name: /^Spark/}).uncheck();
	await picker.getByRole("checkbox", {name: /^Bolt/}).check();
	await picker.getByRole("button", {name: "Done"}).click();
	await expect(row("Spark")).toHaveCount(0);
	await expect(box.locator("[data-more=spells]").getByRole("button", {name: "Spark Cantrip"})).toHaveClass(/chip/);
	await expect(row("Bolt").getByRole("button", {name: "Cast Bolt"})).toHaveText("Cast");
	await page.getByRole("tab", {name: "Spells"}).click();
	await expect(spellRows(tab, "Spark")).toHaveCount(1);
	await page.getByRole("tab", {name: "Main"}).click();
	for (const width of [390, 320]) {
		await page.setViewportSize({width, height: 844});
		await noSideScrollNow();
	}
	await page.setViewportSize({width: 1280, height: 720});
});

test("actions: the own uses of a row have their name beside a shared pool", async () => {
	const headers = {"X-Requested-With": "ledger"};
	const option = {name: "Mind Shove", source: "TwoUse", featureType: ["OTH"], entries: ["As an action, you shove with your mind. Without a use, you can expend a Psionic Energy Die."]};
	const json = JSON.stringify({_meta: {sources: [{json: "TwoUse", abbreviation: "TWU", full: "Two Uses"}], edition: "one"}, optionalfeature: [option]});
	const res = await page.request.post("/api/homebrew", {headers, data: {json, name: "Two Uses"}});
	expect(res.status()).toBe(201);
	const {id} = (await res.json()).homebrew;
	try {
		await page.goto("/#/");
		await page.reload();
		const own = (id, name, max) => ({id, name, max, recharge: "long"});
		await importCharacter({...newCharacter({ruleset: "2024", name: "Mind Shover"}), levels: [{class: "fighter|tst", hp: 10}], pools: {"extra:options": ["mind shove|twouse"]}, customResources: [own("psi", "Psionic Energy Dice", 4), own("own", "Mind Shove", 1)]});
		await page.getByRole("tab", {name: "Main"}).click();
		const names = name => page.locator(".actions-panel .action-cols__row", {hasText: name}).locator(".action-use > .muted");
		await expect(names("Mind Shove")).toHaveText(["Psionic Energy Dice", "Mind Shove"]);
		// The only counter of a row needs no name.
		await expect(page.locator(".actions-panel .action-cols__row", {hasText: "Second Wind"}).locator(".action-use")).toHaveCount(1);
		await expect(names("Second Wind")).toHaveCount(0);
	} finally {
		await page.request.delete(`/api/homebrew/${id}`, {headers});
	}
});

test("actions: a natural weapon is an attack, and a trait that bites with a bonus action has its values and its uses", async () => {
	await addHomebrew("Marsh Book", {
		_meta: {sources: [{json: "HBMarsh", full: "The Marsh Book", abbreviation: "HBMarsh"}], edition: "classic"},
		race: [{name: "Marshling", source: "HBMarsh", size: ["M"], speed: 30, entries: [
			{type: "entries", name: "Nip", entries: ["Your toothy maw is a natural weapon, which you can use to make unarmed strikes. If you hit with it, you deal piercing damage equal to {@damage 1d6} + your Strength modifier."]},
			{type: "entries", name: "Marsh Hunger", entries: ["As a bonus action, you can make a special attack with your nip. If the attack hits, it deals its normal damage, and you can't use this trait again until you finish a short or long rest."]},
		]}],
	});
	await importCharacter({
		...newCharacter({ruleset: "2014", name: "Marsh Hero"}),
		species: {key: "marshling|hbmarsh"},
		abilities: {method: "manual", base: {str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10}},
		levels: [{class: "barbarian|ts1", hp: null}],
	});
	await page.setViewportSize({width: 1280, height: 900});
	await page.getByRole("tab", {name: "Main"}).click();
	const box = page.locator(".actions-panel");
	const group = type => box.locator(`.action-cols__type--${type}`);
	const row = (type, name) => group(type).locator(".action-cols__row", {has: page.getByText(name, {exact: true})});
	const values = async line => [await line.locator(".action-cols__hit").innerText(), await line.locator(".action-cols__damage").innerText()];
	expect(await values(row("action", "Nip"))).toEqual(["+5", "1d6+3 piercing"]);
	expect(await values(row("bonus", "Marsh Hunger"))).toEqual(["+5", "1d6+3 piercing"]);
	await expect(row("bonus", "Marsh Hunger").locator(".pip")).toHaveCount(1);
	await expect(row("action", "Unarmed Strike")).toHaveCount(1);

	const lastRoll = page.locator(".dice-panel .roll").first();
	await row("bonus", "Marsh Hunger").locator(".action-cols__hit button").click();
	await expect(lastRoll).toContainText("Marsh Hunger attack");
	await row("bonus", "Marsh Hunger").locator(".action-cols__damage button").first().click();
	await expect(lastRoll).toContainText("Marsh Hunger damage");
	await row("action", "Nip").locator(".attack-name").click();
	await expect(page.getByRole("dialog")).toContainText("Your toothy maw");
	await page.getByRole("dialog").locator(".modal__close").click();

	await page.setViewportSize({width: 390, height: 844});
	await noSideScrollNow();
	await page.setViewportSize({width: 1280, height: 720});
});

test("actions: weapons for a time wait behind one line that says when they are there", async () => {
	const hit = "it counts as a simple melee weapon for you, and it deals {@damage 1d8} slashing damage on a hit.";
	const trait = (name, start) => ({type: "entries", name, entries: [`${start}, ${hit}`]});
	await addHomebrew("Moon Book", {
		_meta: {sources: [{json: "HBMoon", full: "The Moon Book", abbreviation: "HBMoon"}], edition: "one"},
		race: [["Moonling", []], ["Duskling", [trait("Dusk Blade", "As a bonus action, you hold a blade for 1 minute")]]].map(([name, more]) => ({
			name, source: "HBMoon", size: ["M"], speed: 30, entries: [trait("Moon Claw", "While shifted, you have a claw"), trait("Moon Tail", "While shifted, you have a tail"), ...more],
		})),
	});
	const row = name => page.locator(".actions-panel .action-cols__type--action .action-cols__row", {has: page.getByText(name, {exact: true})});
	for (const [species, ruleset, title, names] of [["moonling", "2014", "While shifted:", ["Moon Claw", "Moon Tail"]], ["duskling", "2024", "Situational:", ["Moon Claw", "Moon Tail", "Dusk Blade"]]]) {
		await importCharacter({
			...newCharacter({ruleset, name: `Moon ${species}`}), species: {key: `${species}|hbmoon`},
			abilities: {method: "manual", base: {str: 14, dex: 12, con: 14, int: 10, wis: 10, cha: 10}}, levels: [{class: "barbarian|ts1", hp: null}],
		});
		await page.getByRole("tab", {name: "Main"}).click();
		const line = page.locator(".action-cols__timed button");
		await expect(line).toHaveText(`▸ ${title} ${names.join(", ")}`);
		await expect(row("Unarmed Strike")).toBeVisible();
		await expect(row("Moon Claw")).toHaveCount(0);
		if (process.env.SHOT_DIR) await page.locator(".actions-panel").screenshot({path: `${process.env.SHOT_DIR}/${species}-closed.png`});
		await line.click();
		await expect(line).toHaveAttribute("aria-expanded", "true");
		for (const name of names) await expect(row(name)).toContainText(name === "Dusk Blade" ? "While Dusk Blade is active" : "While shifted");
		for (const [size, width] of [["desktop", 1280], ["tablet", 820], ["phone", 390]]) {
			await page.setViewportSize({width, height: 900});
			await noSideScrollNow();
			if (process.env.SHOT_DIR) await page.locator(".actions-panel").screenshot({path: `${process.env.SHOT_DIR}/${species}-${size}.png`});
		}
		await page.setViewportSize({width: 1280, height: 720});
	}
});

test("actions: an attack that takes a bonus action stands under it with its values, for both rules", async () => {
	await addHomebrew("Star Book", {
		_meta: {sources: [{json: "HBStar", full: "The Star Book", abbreviation: "HBStar"}], edition: "one"},
		race: [{name: "Starling", source: "HBStar", size: ["M"], speed: 30, entries: [{type: "entries", name: "Star Change", entries: ["While shifted, you can use your sharp teeth to make an unarmed strike as a bonus action. If you hit with your teeth, you can deal piercing damage equal to {@damage 1d6} + your Strength modifier."]}]}],
	});
	const row = (type, name) => page.locator(`.actions-panel .action-cols__type--${type} .action-cols__row`, {has: page.getByText(name, {exact: true})});
	const values = async line => [await line.locator(".action-cols__hit").innerText(), await line.locator(".action-cols__damage").innerText()];
	for (const ruleset of ["2014", "2024"]) {
		await importCharacter({
			...newCharacter({ruleset, name: `Star Hero ${ruleset}`}), species: {key: "starling|hbstar"},
			abilities: {method: "manual", base: {str: 14, dex: 12, con: 14, int: 10, wis: 10, cha: 10}}, levels: [{class: "barbarian|ts1", hp: null}],
			inventory: [{id: "d", ref: "dagger|tst", qty: 2, equipped: true}],
		});
		await page.getByRole("tab", {name: "Main"}).click();
		expect(await values(row("bonus", "Star Change"))).toEqual(["+4", "1d6+2 piercing"]);
		await expect(row("bonus", "Star Change")).toContainText("While shifted");
		await expect(page.locator(".action-cols__timed")).toHaveCount(0);
		expect(await values(row("bonus", "Dagger"))).toEqual(["+4", "1d4 piercing"]);
		await expect(row("bonus", "Dagger")).toContainText("Off-hand");
		await expect(row("action", "Dagger")).not.toContainText("Off-hand");
		await row("bonus", "Dagger").locator(".action-cols__damage button").first().click();
		await expect(page.locator(".dice-panel .roll").first()).toContainText("Dagger");
		for (const [size, width] of [["desktop", 1280], ["tablet", 820], ["phone", 390]]) {
			await page.setViewportSize({width, height: 900});
			await noSideScrollNow();
			if (process.env.SHOT_DIR) await page.locator(".actions-panel").screenshot({path: `${process.env.SHOT_DIR}/bonus-${ruleset}-${size}.png`});
		}
		await page.setViewportSize({width: 1280, height: 720});
	}
});

test("actions: a weapon that a trait creates is an attack, and a trait that takes the place of an attack is an action", async () => {
	await addHomebrew("Frost Book", {
		_meta: {sources: [{json: "HBFrost", full: "The Frost Book", abbreviation: "HBFrost"}], edition: "one"},
		race: [{name: "Frostling", source: "HBFrost", size: ["M"], speed: 30, entries: [
			{type: "entries", name: "Winter Forge", entries: [{type: "entries", name: "Ice Lance", entries: ["The lance counts as a simple melee weapon with the reach property, and it deals {@damage 1d10} cold damage on a hit. When you attack with it, you can add your Intelligence modifier, instead of Strength or Dexterity, to the attack and damage rolls."]}]},
			{type: "entries", name: "Icy Gust", entries: ["When you take the {@action Attack|XPHB} action on your turn, you can replace one of your attacks with a gust of cold air."]},
			{type: "entries", name: "Frozen Fists", entries: ["When you hit with your {@variantrule Unarmed Strike|XPHB} and deal damage, you can deal Cold damage equal to {@damage 1d4} plus your Strength modifier instead of the normal damage of an Unarmed Strike."]},
		]}],
	});
	await importCharacter({
		...newCharacter({ruleset: "2024", name: "Frost Hero"}),
		species: {key: "frostling|hbfrost"},
		abilities: {method: "manual", base: {str: 14, dex: 12, con: 14, int: 18, wis: 10, cha: 10}},
		levels: [{class: "barbarian|ts1", hp: null}],
	});
	await page.setViewportSize({width: 1280, height: 900});
	await page.getByRole("tab", {name: "Main"}).click();
	const row = name => page.locator(".actions-panel .action-cols__type--action .action-cols__row", {has: page.getByText(name, {exact: true})});
	const values = async line => [await line.locator(".action-cols__hit").innerText(), await line.locator(".action-cols__damage").innerText()];
	expect(await values(row("Ice Lance"))).toEqual(["+6", "1d10+4 cold"]);
	await expect(row("Ice Lance")).toContainText("Winter Forge");
	expect(await values(row("Unarmed Strike"))).toEqual(["+4", "1d4+2 cold"]);
	await expect(row("Icy Gust")).toHaveCount(1);

	await row("Ice Lance").locator(".action-cols__damage button").first().click();
	await expect(page.locator(".dice-panel .roll").first()).toContainText("Ice Lance damage");
	await row("Ice Lance").locator(".attack-name").click();
	await expect(page.getByRole("dialog")).toContainText("The lance counts as a simple melee weapon");
	if (process.env.SHOT_DIR) await page.screenshot({path: `${process.env.SHOT_DIR}/dialog.png`});
	await page.getByRole("dialog").locator(".modal__close").click();
	if (process.env.SHOT_DIR) await page.screenshot({path: `${process.env.SHOT_DIR}/desktop.png`});

	await page.setViewportSize({width: 390, height: 844});
	await noSideScrollNow();
	if (process.env.SHOT_DIR) await page.locator(".actions-panel").screenshot({path: `${process.env.SHOT_DIR}/phone.png`});
	await page.setViewportSize({width: 1280, height: 720});
});

test("actions: a reaction that attacks has the values of a weapon, and the player takes another weapon in the row", async () => {
	await addHomebrew("Duel Book", {
		_meta: {sources: [{json: "HBDuel", full: "The Duel Book", abbreviation: "HBDuel"}], edition: "one"},
		race: [{name: "Duelist", source: "HBDuel", size: ["M"], speed: 30, entries: [
			{type: "entries", name: "Answer", entries: ["When a creature misses you, you can take a {@variantrule Reaction|XPHB} to make one melee attack against it with a weapon or an Unarmed Strike."]},
			{type: "entries", name: "Quick Fists", entries: ["You can make two Unarmed Strikes as a Bonus Action."]},
		]}],
	});
	await importCharacter({
		...newCharacter({ruleset: "2024", name: "Duel Hero"}),
		species: {key: "duelist|hbduel"},
		abilities: {method: "manual", base: {str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10}},
		levels: [{class: "barbarian|ts1", hp: null}],
		inventory: [{id: "sword", ref: "longsword|tst", qty: 1, equipped: true}],
	});
	await page.setViewportSize({width: 1280, height: 900});
	await page.getByRole("tab", {name: "Main"}).click();
	const row = (type, name) => page.locator(`.action-cols__type--${type} .action-cols__row`, {has: page.getByText(name, {exact: true})});
	const answer = row("reaction", "Answer");
	const pick = answer.getByLabel("Weapon for Answer");
	await expect(pick.locator("option")).toHaveText(["Longsword", "Unarmed Strike"]);
	await expect(answer.locator(".action-cols__damage")).toContainText("1d8+3");
	await expect(row("bonus", "Quick Fists")).toContainText("Unarmed Strike");
	await expect(row("bonus", "Quick Fists").locator("select")).toHaveCount(0);
	await expect(row("bonus", "Quick Fists").locator(".action-cols__hit")).toHaveText("+5");

	await pick.selectOption("Unarmed Strike");
	await expect(answer.locator(".action-cols__damage")).toContainText("4");
	await expect(answer.locator(".action-cols__damage")).not.toContainText("1d8");
	await answer.locator(".action-cols__hit button").click();
	await expect(page.locator(".dice-panel .roll").first()).toContainText("Answer attack");
	for (const [name, width, height] of [["desktop5", 1280, 900], ["tablet5", 768, 1024], ["phone5", 390, 844]]) {
		await page.setViewportSize({width, height});
		await noSideScrollNow();
		await expect(pick).toBeVisible();
		const widths = await page.locator(".action-cols, .action-cols > tbody").evaluateAll(list => list.map(el => Math.round(el.getBoundingClientRect().width)));
		expect(Math.max(...widths) - Math.min(...widths), `the groups fill the box at ${width} px`).toBeLessThanOrEqual(1);
		if (process.env.SHOT_DIR) await page.locator(".actions-panel").screenshot({path: `${process.env.SHOT_DIR}/${name}.png`});
	}
	await page.setViewportSize({width: 1280, height: 720});
	await expect(async () => {
		await page.reload();
		await expect(pick).toHaveValue("unarmed", {timeout: 1000});
	}).toPass();
});
