// Homebrew files, and what the sheet shows of them.
import {newCharacter, newState} from "../../shared/character.js";
import {expect, test} from "@playwright/test";
import {addHomebrew, flow, importCharacter, page, send} from "../helpers/flows.mjs";

flow();

test.describe("the list of the files", () => {
	test.describe.configure({mode: "serial"});

	test("homebrew: browse the repository and load a file (repository mocked)", async () => {
		const repo = "https://raw.githubusercontent.com/TheGiddyLimit/homebrew/master/";
		const brewPath = "spell/Tester; Practice Magic.json";
		const brew = {
			_meta: {sources: [{json: "PRMAG", abbreviation: "PRM", full: "Practice Magic", authors: ["Tester"], version: "1.0"}]},
			spell: [{name: "Practice Glow", source: "PRMAG", level: 0, school: "V", time: [{number: 1, unit: "action"}], range: {type: "point", distance: {type: "feet", amount: 30}}, components: {v: true}, duration: [{type: "instant"}], entries: ["A test glow."]}],
		};
		const files = {
			"_generated/index-meta.json": {"Tester; Practice Magic.json": {n: ["Practice Magic"], a: ["PRMAG"], e: 1}, "Tester; Only Adventure.json": {n: ["Only Adventure"], a: ["ONLYADV"], e: 0}},
			"_generated/index-props.json": {spell: {[brewPath]: "spell"}, adventure: {"adventure/Tester; Only Adventure.json": "adventure"}},
			"_generated/index-sources.json": {PRMAG: brewPath},
			"_generated/index-timestamps.json": {[brewPath]: {a: 1700000000, m: 1760000000}, "adventure/Tester; Only Adventure.json": {a: 1700000000, m: 1760000000}},
			[brewPath]: brew,
		};
		await page.route(`${repo}**`, route => {
			const rel = decodeURIComponent(route.request().url().slice(repo.length));
			const body = files[rel];
			return route.fulfill(body
				? {status: 200, contentType: "application/json", headers: {"Access-Control-Allow-Origin": "*"}, body: JSON.stringify(body)}
				: {status: 404, headers: {"Access-Control-Allow-Origin": "*"}, body: "not found"});
		});
		try {
			await page.goto("/#/homebrew");
			await page.getByRole("tab", {name: /Browse/}).click();
			const row = page.locator(".flist__table tbody tr", {hasText: "Practice Magic"});
			await expect(row).toBeVisible();
			await expect(page.locator(".flist__table tbody tr", {hasText: "Only Adventure"})).toHaveCount(0);
			await row.getByRole("button", {name: "Load"}).click();
			await expect(page.getByText("Loaded: Practice Magic")).toBeVisible();
			await expect(row.getByRole("button", {name: "On this server"})).toBeDisabled();
			await page.getByRole("tab", {name: /On this server/}).click();
			await expect(page.locator("table")).toContainText("Practice Magic");
			// Switch the file off and on again: it stays in the list and keeps its entries.
			const installed = page.locator("table tr", {hasText: "Practice Magic"});
			await installed.getByRole("button", {name: "Switch off"}).click();
			await expect(installed.locator(".tag-off")).toHaveText("Off");
			await expect(installed).toContainText("1 entries");
			await installed.getByRole("button", {name: "Switch on"}).click();
			await expect(installed.locator(".tag-off")).toHaveCount(0);
			await expect(installed.getByRole("button", {name: "Switch off"})).toBeVisible();
		} finally {
			await page.unroute(`${repo}**`);
		}
	});

	test("homebrew: load all partner content in one step (repository mocked)", async () => {
		const repo = "https://raw.githubusercontent.com/TheGiddyLimit/homebrew/master/";
		const brewFile = (abbr, spell, needs = {}) => ({
			_meta: {sources: [{json: abbr, abbreviation: abbr, full: spell, authors: ["Tester"], version: "1.0"}], edition: "one", ...needs},
			spell: [{name: spell, source: abbr, level: 0, school: "V", time: [{number: 1, unit: "action"}], range: {type: "point", distance: {type: "self"}}, components: {v: true}, duration: [{type: "instant"}], entries: ["A test spell."]}],
		});
		// Two partner files, each of which needs a further file, and a file that is no partner content. A broken
		// partner file must not stop the others.
		const paths = {one: "spell/Tester; Partner One.json", two: "spell/Tester; Partner Two.json", base: "spell/Tester; Partner Base.json", extra: "spell/Tester; Partner Extra.json", other: "spell/Tester; Not A Partner.json", broken: "spell/Tester; Partner Broken.json"};
		// As in the real index, the short name ("GH:PG'24") differs from the source id ("GrimHollowPG24").
		const meta = (title, id, partner) => [`Tester; ${title}.json`, {n: [title], a: [`${id}:short`], e: 1, ...(partner ? {p: 1} : {})}];
		const files = {
			"_generated/index-meta.json": Object.fromEntries([meta("Partner One", "PONE", true), meta("Partner Two", "PTWO", true), meta("Partner Base", "PBASE", false), meta("Partner Extra", "PEXTRA", false), meta("Not A Partner", "NOPE", false), meta("Partner Broken", "PBRK", true)]),
			"_generated/index-props.json": {spell: Object.fromEntries(Object.values(paths).map(p => [p, "spell"]))},
			"_generated/index-sources.json": {PONE: paths.one, PTWO: paths.two, PBASE: paths.base, PEXTRA: paths.extra},
			"_generated/index-timestamps.json": Object.fromEntries(Object.values(paths).map(p => [p, {a: 1700000000, m: 1760000000}])),
			[paths.one]: brewFile("PONE", "Partner One Spell", {dependencies: {spell: ["PBASE"]}}),
			[paths.two]: brewFile("PTWO", "Partner Two Spell", {dependencies: {spell: ["PHB"]}, includes: {spell: ["PEXTRA"]}}),
			[paths.extra]: brewFile("PEXTRA", "Partner Extra Spell"),
			[paths.base]: brewFile("PBASE", "Partner Base Spell"),
			[paths.other]: brewFile("NOPE", "Other Spell"),
			[paths.broken]: {_meta: {sources: []}},
		};
		await page.route(`${repo}**`, route => {
			const body = files[decodeURIComponent(route.request().url().slice(repo.length))];
			return route.fulfill(body
				? {status: 200, contentType: "application/json", headers: {"Access-Control-Allow-Origin": "*"}, body: JSON.stringify(body)}
				: {status: 404, headers: {"Access-Control-Allow-Origin": "*"}, body: "not found"});
		});
		try {
			await page.goto("/#/");
			await page.goto("/#/homebrew");
			await page.getByRole("tab", {name: /Browse/}).click();
			await page.getByRole("button", {name: "Load all partner content (3)"}).click();
			await page.locator(".modal").getByRole("button", {name: "Load", exact: true}).click();
			await expect(page.getByText("Partner content: 2 of 3 files loaded.")).toBeVisible({timeout: 15_000});
			await expect(page.getByText(/Could not load Partner Broken/)).toBeVisible();
			await expect(page.getByRole("button", {name: "Load all partner content (1)"})).toBeVisible();
			await page.getByRole("tab", {name: /On this server/}).click();
			for (const name of ["Partner One", "Partner Two", "Partner Base", "Partner Extra"]) await expect(page.locator("table")).toContainText(name);
			await expect(page.locator("table")).not.toContainText("Not A Partner");
		} finally {
			await page.unroute(`${repo}**`);
		}
	});

	test("homebrew: an uploaded file names the sources that it needs and that are missing", async () => {
		const brew = {
			_meta: {sources: [{json: "NEEDY", full: "Needy Upload"}], includes: {spell: ["SomeGuide"]}, dependencies: {monster: ["MM"]}},
			feat: [{name: "Needy Feat", source: "NEEDY", entries: ["A test feat."]}],
		};
		await page.goto("/#/homebrew");
		await page.locator("input[type=file]").setInputFiles({name: "Needy.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(brew))});
		await expect(page.getByText("Needy needs these sources, which you do not have: SomeGuide. Add their files too.")).toBeVisible();
		const {homebrew} = await (await page.request.get("/api/homebrew")).json();
		const {id} = homebrew.find(b => b.name === "Needy");
		await page.request.delete(`/api/homebrew/${id}`, {headers: {"X-Requested-With": "ledger"}});
	});

	test("homebrew: select several files, switch them off and on, and delete them in one step", async () => {
		// Own files for this test. The files of the tests above stay: later tests use them.
		const headers = {"X-Requested-With": "ledger"};
		const ids = {};
		for (const key of ["Alpha", "Beta", "Gamma"]) {
			const json = JSON.stringify({_meta: {sources: [{json: `BulkBook${key}`, abbreviation: `BB:${key[0]}`, full: `Bulk ${key}`}]}, feat: [{name: `Bulk Feat ${key}`, source: `BulkBook${key}`, entries: ["A test feat."]}]});
			const res = await page.request.post("/api/homebrew", {headers, data: {json, name: `Bulk ${key}`}});
			expect(res.status()).toBe(201);
			ids[key] = (await res.json()).homebrew.id;
		}
		const changes = [];
		const record = request => {
			if (request.method() !== "GET" && request.url().includes("/api/homebrew")) changes.push(`${request.method()} ${new URL(request.url()).pathname}`);
		};
		page.on("request", record);
		try {
			await page.goto("/#/");
			await page.goto("/#/homebrew");
			const row = name => page.locator(".brew-table tr", {hasText: name});
			const bar = page.getByRole("group", {name: "Selected files"});
			const search = page.getByRole("searchbox", {name: "Search the files"});
			await expect(row("Practice Magic")).toBeVisible();
			await expect(bar.getByRole("button", {name: "Delete"})).toBeDisabled();

			// "Select all" takes the files that the search shows, and no others.
			await search.fill("bulk");
			await expect(page.locator(".brew-table tr")).toHaveCount(3);
			await bar.getByRole("checkbox", {name: "Select all shown (3)"}).check();
			await expect(bar).toContainText("3 selected");
			await expect(bar.getByRole("button", {name: "Switch on"})).toBeDisabled();
			await bar.getByRole("button", {name: "Switch off"}).click();
			await expect(page.getByText("Files switched off: 3")).toBeVisible();
			await expect(page.locator(".brew-table .tag-off")).toHaveCount(3);
			await expect(bar).toContainText("0 selected");
			await search.fill("");
			await expect(row("Practice Magic").locator(".tag-off")).toHaveCount(0);

			await search.fill("bulk");
			await bar.getByRole("checkbox", {name: "Select all shown (3)"}).check();
			await bar.getByRole("button", {name: "Switch on"}).click();
			await expect(page.locator(".brew-table .tag-off")).toHaveCount(0);

			// A selection stays when the search hides it, and the bar says so. A click on the name selects too.
			await search.fill("");
			await row("Bulk Alpha").getByRole("checkbox", {name: "Select Bulk Alpha"}).check();
			await row("Bulk Beta").getByText("Bulk Beta", {exact: true}).click();
			await row("Bulk Gamma").getByRole("checkbox", {name: "Select Bulk Gamma"}).check();
			await expect(bar.getByRole("checkbox")).toHaveJSProperty("indeterminate", true);
			await search.fill("alpha");
			await expect(bar).toContainText("3 selected, 2 not shown by the search");

			// One dialog names every file, also the hidden ones. "Cancel" deletes nothing.
			await bar.getByRole("button", {name: "Delete"}).click();
			const dialog = page.getByRole("dialog");
			await expect(dialog.locator("li")).toContainText(["Bulk Alpha", "Bulk Beta", "Bulk Gamma"]);
			await dialog.getByRole("button", {name: "Cancel"}).click();
			await search.fill("");
			await expect(bar).toContainText("3 selected");

			// The bar stays in reach at the end of a long list, and nothing scrolls sideways.
			for (const [width, height] of [[1500, 420], [390, 560]]) {
				await page.setViewportSize({width, height});
				await page.locator(".brew-table tr").last().evaluate(el => el.scrollIntoView({block: "end"}));
				await expect(bar.getByRole("button", {name: "Delete"}), `the bar at ${width} px`).toBeInViewport({ratio: 1});
				const covered = await page.evaluate(() => document.querySelector(".page__nav").getBoundingClientRect().bottom - document.querySelector(".brew-bar").getBoundingClientRect().top);
				expect(covered, `the page menu does not cover the bar at ${width} px`).toBeLessThanOrEqual(1);
				// One line for the check boxes, and one for "Select all" and the names.
				const lefts = selector => page.locator(selector).evaluateAll(els => [...new Set(els.map(el => Math.round(el.getBoundingClientRect().left)))]);
				expect(await lefts(".brew-bar input[type=checkbox], .brew-table input[type=checkbox]"), `check boxes in one line at ${width} px`).toHaveLength(1);
				expect(await lefts(".brew-bar .brew-check span, .brew-table .brew-name"), `names in one line at ${width} px`).toHaveLength(1);
				const sideways = await page.evaluate(() => Math.max(
					document.documentElement.scrollWidth - document.documentElement.clientWidth,
					document.querySelector(".brew-table").scrollWidth - document.querySelector(".brew-table").clientWidth,
				));
				expect(sideways, `no sideways scrolling at ${width} px`).toBeLessThanOrEqual(0);
			}
			await page.setViewportSize({width: 1280, height: 720});

			// Another window removes one file first. The others are still deleted, and the message names that file.
			expect((await page.request.delete(`/api/homebrew/${ids.Gamma}`, {headers})).status()).toBe(200);
			await bar.getByRole("button", {name: "Delete"}).click();
			changes.length = 0;
			await dialog.getByRole("button", {name: "Delete files (3)"}).click();
			const failure = page.locator(".brew-failed");
			await expect(failure).toContainText("Bulk Gamma: already removed");
			await expect(failure.locator("li")).toHaveCount(1);
			await expect(page.getByText("Files deleted: 2")).toBeVisible();
			expect(changes).toEqual(["POST /api/homebrew/bulk"]);
			for (const name of ["Bulk Alpha", "Bulk Beta", "Bulk Gamma"]) await expect(row(name)).toHaveCount(0);
			await expect(row("Practice Magic")).toBeVisible();
			await expect(row("Partner One")).toBeVisible();
			await expect(bar).toContainText("0 selected");
			await failure.getByRole("button", {name: "Close"}).click();
			await expect(failure).toHaveCount(0);

			// A failure stays in sight also when the list is empty afterwards. The server answers are fake here.
			let files = [{id: "0123456789abcdef0123456789abcdef", name: "Last File", uploadedBy: "gamemaster", count: 1, sources: [{json: "LastBook", abbreviation: "LB", full: "Last File"}], mine: true, disabled: false, quarantined: null}];
			await page.route(/\/api\/homebrew$/, route => route.fulfill({json: {homebrew: files}}));
			await page.route("**/api/homebrew/bulk", route => {
				const answer = {done: [], failed: [{id: files[0].id, name: files[0].name, reason: "failed"}]};
				files = [];
				return route.fulfill({json: answer});
			});
			await page.goto("/#/");
			await page.goto("/#/homebrew");
			await bar.getByRole("checkbox", {name: "Select all (1)"}).check();
			await bar.getByRole("button", {name: "Delete"}).click();
			await dialog.getByRole("button", {name: "Delete files (1)"}).click();
			await expect(page.getByText("No homebrew uploaded yet.")).toBeVisible();
			await expect(failure).toContainText("Last File: the server could not save the change");
		} finally {
			await page.unroute(/\/api\/homebrew$/);
			await page.unroute("**/api/homebrew/bulk");
			page.off("request", record);
			await page.setViewportSize({width: 1280, height: 720});
		}
	});
});

test("homebrew: the data check tells the uploader and the player what the app cannot apply", async () => {
	const headers = {"X-Requested-With": "ledger"};
	const race = {name: "Riderfolk", source: "CheckBook", edition: "one", size: ["M"], speed: 30, skillProficiencies: [{riding: true, stealth: true}], entries: [{type: "entries", name: "Rider", entries: ["You ride well."]}]};
	const json = JSON.stringify({_meta: {sources: [{json: "CheckBook", abbreviation: "CHK", full: "Check Book"}], edition: "one"}, race: [race], feat: [{name: "Elsewhere Feat", source: "OtherBook", entries: ["x"]}]});
	const res = await page.request.post("/api/homebrew", {headers, data: {json, name: "Check Book"}});
	expect(res.status()).toBe(201);
	const {id} = (await res.json()).homebrew;
	try {
		await expect.poll(async () => (await (await page.request.get(`/api/homebrew/${id}/findings`)).json()).total).toBe(2);
		await page.goto("/#/");
		await page.goto("/#/homebrew");
		await page.reload();
		await page.locator(".brew-table tr", {hasText: "Check Book"}).getByRole("button", {name: "2 findings of the data check"}).click();
		const list = page.getByTestId("findings");
		await expect(list.locator("li")).toHaveCount(2);
		await expect(list).toContainText("Skills: the app does not know \"riding\".");
		await expect(list).toContainText("Species: Riderfolk");
		await expect(list).toContainText("Elsewhere Feat");
		await page.getByRole("dialog").getByRole("button", {name: "Close"}).last().click();

		// The admin page counts the findings of the 5etools data, and names the ones of homebrew.
		await page.goto("/#/admin");
		await expect(page.getByRole("link", {name: "Homebrew: 2"})).toBeVisible();

		// The player reads it on the Features tab and in the notes of the builder.
		await importCharacter({schema: 1, name: "Check Rider", ruleset: "2024", species: {key: "riderfolk|checkbook"}, background: {key: "sentinel|tst"}, levels: [{class: "fighter|tst", hp: 10}]});
		// A banner says it until the player confirms it.
		const banner = page.getByTestId("not-applied-banner");
		await expect(banner).toContainText("The app does not apply all parts of this character");
		await expect(banner).toContainText("the app does not know \"riding\"");
		await banner.getByRole("button", {name: "Got it"}).click();
		await expect(banner).toHaveCount(0);
		await page.reload();
		await expect(page.locator(".sheet-name")).toHaveText("Check Rider");
		await expect(banner).toHaveCount(0);
		await page.getByRole("tab", {name: "Features"}).click();
		await expect(page.getByTestId("not-applied")).toContainText("Riderfolk");
		await expect(page.getByTestId("not-applied")).toContainText("the app does not know \"riding\"");
		const sheet = page.url();
		await page.goto(sheet.replace(/\/sheet.*$/, "/build/review"));
		await expect(page.getByText("Riderfolk: Skills: the app does not know \"riding\".")).toBeVisible();
	} finally {
		await page.request.delete(`/api/homebrew/${id}`, {headers});
	}
});

test("homebrew: a feature whose text names itself shows once", async () => {
	const headers = {"X-Requested-With": "ledger"};
	const ref = {type: "refClassFeature", classFeature: "Echo|Fighter|TST|1|LoopBook"};
	const json = JSON.stringify({
		_meta: {sources: [{json: "LoopBook", abbreviation: "LOO", full: "Loop Book"}], edition: "one"},
		classFeature: [{name: "Echo", source: "LoopBook", className: "Fighter", classSource: "TST", level: 1, entries: ["The echo answers.", ref]}],
		feat: [{name: "Echo Feat", source: "LoopBook", edition: "one", entries: ["You hear it.", ref]}],
	});
	const res = await page.request.post("/api/homebrew", {headers, data: {json, name: "Loop Book"}});
	expect(res.status()).toBe(201);
	const {id} = (await res.json()).homebrew;
	try {
		await expect.poll(async () => (await page.request.get(`/api/homebrew/${id}/findings`)).status()).toBe(200);
		await page.goto("/#/");
		await page.reload();
		await importCharacter({schema: 1, name: "Echo Hero", ruleset: "2024", levels: [{class: "fighter|tst", hp: 10}], pools: {"extra:feats": ["echo feat|loopbook"]}});
		await page.getByRole("tab", {name: "Features"}).click();
		await page.getByText("Echo Feat").first().click();
		await expect(page.getByText("The echo answers.")).toHaveCount(1);
		await expect(page.getByRole("tab", {name: "Features"})).toBeVisible();
	} finally {
		await page.request.delete(`/api/homebrew/${id}`, {headers});
	}
});

test("conditions: the sheet has those of the allowed homebrew, and one whose homebrew is gone can go too", async () => {
	const headers = {"X-Requested-With": "ledger"};
	const compendium = async () => (await page.request.get("/api/data/compendium")).text();
	const json = JSON.stringify({_meta: {sources: [{json: "HBSway", full: "Book of Sway", abbreviation: "SWA"}], edition: "one"}, condition: [{name: "Moss Sway", source: "HBSway", entries: ["You lean to one side."]}]});
	const {homebrew} = await (await page.request.post("/api/homebrew", {headers, data: {json, name: "Book of Sway"}})).json();
	const {party} = await (await page.request.post("/api/parties", {headers, data: {name: "Sway Walk", ruleset: "2024"}})).json();
	await expect.poll(async () => (await compendium()).includes("Moss Sway")).toBe(true);
	const line = page.getByTestId("on-you");
	const box = page.getByRole("dialog", {name: "Conditions"});
	const chips = box.locator(".chip");
	const open = () => line.getByRole("button", {name: "+ Condition"}).click();
	try {
		await page.goto("/#/");
		await page.reload(); // the data now has the homebrew
		await importCharacter({...newCharacter({ruleset: "2024", name: "Swaying Sam"}), sourcePolicy: {mode: "blacklist", list: ["HBSway"]}, state: {...newState(), conditions: ["poisoned|tst"]}});
		const id = page.url().split("/c/")[1].split("/")[0];
		await expect(line).toContainText("Poisoned disadvantage on attack rolls, ability checks");
		await open();
		await expect(chips).toHaveText(["Poisoned", "Test Wobble"]);
		// The party allows the homebrew.
		await page.request.post("/api/parties/join", {headers, data: {partyId: party.id, characterId: id}});
		await page.reload();
		await open();
		await expect(chips).toHaveText(["Moss Sway", "Poisoned", "Test Wobble"]);
		await chips.filter({hasText: "Moss Sway"}).click();
		await box.getByRole("button", {name: "Details: Moss Sway"}).click();
		await expect(page.getByRole("dialog").last()).toContainText("You lean to one side.");
		await page.keyboard.press("Escape");
		await box.getByRole("button", {name: "Done"}).click();
		await expect(line).toContainText("Moss Sway");
		await expect.poll(async () => (await (await page.request.get(`/api/parties/${party.id}`)).json()).party.members[0].state.conditions).toEqual(["poisoned|tst", "moss sway|hbsway"]);
		await page.request.delete(`/api/homebrew/${homebrew.id}`, {headers});
		await expect.poll(async () => (await compendium()).includes("Moss Sway")).toBe(false);
		await page.reload();
		await open();
		await expect(chips.filter({hasText: "Moss Sway"})).toHaveAttribute("aria-pressed", "true");
		await page.goto(`/#/party/${party.id}`);
		await expect(page.locator(".crew-row .cond-chip")).toHaveText([/poisoned/i, /moss sway/i]);
		await page.goto(`/#/c/${id}/sheet`);
		await line.getByRole("button", {name: /^End moss sway/i}).click();
		await open();
		await expect(chips).toHaveText(["Poisoned", "Test Wobble"]);
		await box.getByRole("button", {name: "Done"}).click();
	} finally {
		await page.request.delete(`/api/homebrew/${homebrew.id}`, {headers});
		await page.request.delete(`/api/parties/${party.id}`, {headers});
	}
});

// test/monkey found both texts.
for (const [ruleset, edition, species] of [["2024", "one", "testling|tst"], ["2014", "classic", "oldling|ts1"]]) {
	test(`a homebrew class for ${ruleset}: its save DC, its attack modifier and its extra spell name it`, async () => {
		const source = `HBHEX${ruleset}`;
		const formula = (type, name) => ({type, name, attributes: ["cha"]});
		await addHomebrew(`hexer-${ruleset}.json`, {
			_meta: {sources: [{json: source, full: `Hexer ${ruleset}`, abbreviation: source}], edition},
			class: [{
				name: "Hexer", source, edition, hd: {number: 1, faces: 8}, proficiency: ["wis", "cha"], startingProficiencies: {}, classFeatures: [`Hexing|Hexer|${source}|1`],
				spellcastingAbility: "cha", casterProgression: "full", cantripProgression: Array(20).fill(2), spellsKnownProgressionFixedByLevel: {1: {1: 1}},
				classTableGroups: [{title: "Spell Slots per Spell Level", colLabels: ["1"], rowsSpellProgression: Array(20).fill([2])}],
			}],
			classFeature: [{name: "Hexing", source, className: "Hexer", classSource: source, level: 1, entries: ["You hex.", formula("abilityDc", "Hex"), formula("abilityAttackMod", "{@b Hex}")]}],
			spell: [{
				name: "Small Hex", source, level: 1, school: "N", time: [{number: 1, unit: "action"}], range: {type: "point", distance: {type: "self"}}, components: {v: true},
				duration: [{type: "instant"}], entries: ["A small hex."], classes: {fromClassList: [{name: "Hexer", source}]},
			}],
		});
		const {character} = await send("post", "/api/characters", {data: {
			...newCharacter({ruleset, name: "Hexa"}), species: {key: species}, levels: [{class: `hexer|${source.toLowerCase()}`, hp: null}],
		}});
		await page.goto(`/#/c/${character.id}/build/spells`);
		await expect(page.locator(".choice", {hasText: "Mystic Arcanum"}).locator(".choice__origin")).toHaveText("Hexer");
		await page.goto(`/#/c/${character.id}/print`);
		await expect(page.locator(".rd__ability-formula")).toContainText(["Hex save DC = 8", "Hex attack modifier = your"]);
	});
}
