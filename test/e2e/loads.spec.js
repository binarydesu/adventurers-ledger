// What the pages do when an answer of the server is late, is missing or is an error.
import {test, expect} from "@playwright/test";
import {newCharacter} from "../../shared/character.js";
import {ACCOUNT, HEADERS, useServer} from "../helpers/server.mjs";

useServer();

const levels = n => Array.from({length: n}, () => ({class: "fighter|tst", hp: null}));

let page;
/** A request to the API, as the user of the page `p`. */
const api = async (method, url, data, p = page) => {
	const res = await p.request.fetch(url, {method, headers: HEADERS, data});
	expect(res.ok(), `${method} ${url}: ${res.status()}`).toBe(true);
	return res.json();
};
const newParty = async (name, ruleset = "2024") => (await api("POST", "/api/parties", {name, ruleset})).party;
const newChar = async (name, more, p = page) => (await api("POST", "/api/characters", {data: {...newCharacter({name}), levels: levels(1), ...more}}, p)).character;
/** Opens a page without data of the page before. */
const open = async hash => {
	await page.goto("about:blank");
	await page.goto(`/#${hash}`);
};
/** Requests to a path of `paths` get an error until the returned function runs. */
const failing = async (...paths) => {
	const isIt = url => paths.includes(url.pathname);
	const answer = route => route.fulfill({status: 500, json: {error: "test", message: "The test says no"}});
	await page.route(isIt, answer);
	return () => page.unroute(isIt, answer);
};

test.beforeAll(async ({browser}) => {
	page = await browser.newPage();
	const {needsSetup} = await (await page.request.get("/api/session")).json();
	expect((await page.request.post(needsSetup ? "/api/setup" : "/api/login", {headers: HEADERS, data: ACCOUNT})).ok()).toBe(true);
	await expect.poll(async () => (await api("GET", "/api/session")).data).toBe("ready");
});

test("a page whose first load fails says so and tries again", async () => {
	const party = await newParty("Late Party");
	const base = `/api/parties/${party.id}`;
	// A new live connection loads the page again too, and here the button does it.
	const endLive = await failing(`${base}/events`);
	for (const [hash, path, seen] of [
		["/", "/api/characters", page.getByText("Your characters")],
		["/parties", "/api/parties", page.getByText("Late Party")],
		[`/party/${party.id}`, `${base}/log`, page.getByRole("heading", {name: "Late Party"})],
		[`/party/${party.id}/notes`, `${base}/notes`, page.getByText(/^Notes for this party|write/i).first()],
		[`/party/${party.id}/initiative`, `${base}/initiative`, page.getByRole("heading", {name: "Late Party"})],
		["/homebrew", "/api/homebrew", page.getByText(/^On this server/)],
		["/users", "/api/admin/users", page.getByText("gamemaster").last()],
		["/admin", "/api/admin/content", page.getByText("Single blocked entries")],
		["/admin", "/api/admin/status", page.locator(".admin-status")],
	]) {
		const end = await failing(path);
		await open(hash);
		const alert = page.locator(".alert-danger", {hasText: "The test says no"}).first();
		await expect(alert, hash).toBeVisible();
		await end();
		await alert.getByRole("button", {name: "Try again"}).click();
		await expect(alert, hash).toHaveCount(0);
		await expect(seen, hash).toBeVisible();
	}
	await open("/c/0123456789abcdef0123456789abcdef/print");
	await expect(page.getByRole("alert")).toContainText(/not found/i);
	await endLive();
	await api("DELETE", base);
});

test("the page of a party stays open when the server does not delete it", async () => {
	const party = await newParty("Stubborn Party");
	await open(`/party/${party.id}/settings`);
	const remove = async () => {
		await page.getByRole("button", {name: "Delete party"}).click();
		await page.getByRole("dialog").getByRole("button", {name: "Delete", exact: true}).click();
	};
	await expect(page.getByRole("button", {name: "Delete party"})).toBeVisible();
	const end = await failing(`/api/parties/${party.id}`);
	await remove();
	await expect(page.getByText("The test says no").first()).toBeVisible();
	await expect(page).toHaveURL(new RegExp(`party/${party.id}`));
	await end();
	await remove();
	await expect(page).toHaveURL(/#\/parties$/);
});

test("a late answer to a deleted or a left party does not take the user back from another page", async ({browser}) => {
	const {tempPassword} = await api("POST", "/api/admin/users", {username: "leaver"});
	const player = await browser.newPage();
	for (const [url, data] of [["/api/login", {username: "leaver", password: tempPassword}], ["/api/account/password", {current: tempPassword, next: "leaver has a password"}]]) await api("POST", url, data, player);
	const party = await newParty("Slow Party");
	const char = await newChar("Leaver", {}, player);
	await api("POST", "/api/parties/join", {code: party.inviteCode, characterId: char.id}, player);
	/** Confirms on the page `p`, goes to the roster, and only then lets the answer of the server through. */
	const goesAway = async (p, path, name) => {
		let send;
		const wait = new Promise(resolve => (send = resolve));
		await p.route(url => url.pathname === path, async route => {
			const response = await route.fetch();
			await wait;
			await route.fulfill({response});
		}, {times: 1});
		const answered = p.waitForResponse(res => new URL(res.url()).pathname === path);
		await p.getByRole("dialog").getByRole("button", {name, exact: true}).click();
		await expect(p.getByRole("dialog")).toHaveCount(0);
		await p.goto("/#/");
		await expect(p.getByText("Your characters")).toBeVisible();
		send();
		await (await answered).finished();
		await p.waitForTimeout(300); // time for a wrong change of the page
		await expect(p).toHaveURL(/#\/$/);
	};

	await player.goto(`/#/party/${party.id}`);
	await player.getByRole("button", {name: "More", exact: true}).click();
	await player.getByRole("button", {name: "Leave party"}).click();
	await goesAway(player, `/api/parties/${party.id}/leave`, "Leave party");
	await player.close();

	await open(`/party/${party.id}/settings`);
	await page.getByRole("button", {name: "Delete party"}).click();
	await goesAway(page, `/api/parties/${party.id}`, "Delete");
});

test("a character that joined is in the party, also when the next request fails", async () => {
	const party = await newParty("Quick Party");
	const char = await newChar("Joiner");
	await open("/parties");
	await page.locator("summary", {hasText: "Join"}).click();
	await page.fill("#pj-code", party.inviteCode);
	await page.selectOption("#pj-char", char.id);
	const end = await failing(`/api/characters/${char.id}`);
	await page.locator("form", {has: page.locator("#pj-code")}).getByRole("button").click();
	await expect(page).toHaveURL(new RegExp(`party/${party.id}$`));
	await end();
	await expect(page.getByText("Joiner").first()).toBeVisible();
	await api("DELETE", `/api/parties/${party.id}`);
});

test("a change before the first live connection reaches the page", async () => {
	const party = await newParty("Early Name");
	let connect;
	const wait = new Promise(resolve => (connect = resolve));
	const isStream = url => url.pathname === `/api/parties/${party.id}/events`;
	await page.route(isStream, async route => {
		await wait;
		await route.continue();
	});
	await open(`/party/${party.id}`);
	await expect(page.getByRole("heading", {name: "Early Name"})).toBeVisible();
	await api("PUT", `/api/parties/${party.id}`, {name: "Later Name"});
	connect();
	await expect(page.getByRole("heading", {name: "Later Name"})).toBeVisible();
	await page.unroute(isStream);
	await api("DELETE", `/api/parties/${party.id}`);
});

test("quick build: another party has other options, and a late answer does not count", async () => {
	const [older, newer] = [await newParty("Old Rules", "2014"), await newParty("New Rules")];
	await open("/new");
	await page.locator("button.method", {hasText: "Quick build"}).click();
	for (const [id, label] of [["#nc-cls", "Fighter (TST)"], ["#nc-species", "Testling (TST)"], ["#nc-bg", "Sentinel (TST)"]]) await page.selectOption(id, {label});
	const create = page.getByRole("button", {name: "Create", exact: true});
	await expect(create).toBeEnabled();
	let release;
	const wait = new Promise(resolve => (release = resolve));
	const isOlder = url => url.pathname === `/api/parties/${older.id}`;
	await page.route(isOlder, async route => {
		await wait;
		await route.continue();
	});
	await page.selectOption("#nc-party", older.id);
	await expect(create).toBeDisabled();
	await page.selectOption("#nc-party", newer.id);
	await expect(page.locator("#nc-cls")).toHaveValue("");
	const late = page.waitForResponse(res => isOlder(new URL(res.url())));
	release();
	await late;
	await expect(page.locator("#nc-rules")).toHaveValue("2024");
	await page.unroute(isOlder);
	await page.selectOption("#nc-cls", {label: "Fighter (TST)"});
	await page.selectOption("#nc-party", older.id);
	await expect(page.locator("#nc-rules")).toHaveValue("2014");
	await expect(page.locator("#nc-cls")).toHaveValue("");
	for (const p of [older, newer]) await api("DELETE", `/api/parties/${p.id}`);
});

test("level up: a roll for the hit points does not stay for another class", async () => {
	const char = await newChar("Roller");
	await open(`/c/${char.id}/levelup`);
	await page.getByRole("button", {name: /^Roll/}).click();
	const rolled = page.getByLabel("Own roll");
	await expect(rolled).toHaveValue(/^\d+$/);
	const select = page.locator("label", {hasText: "class"}).locator("select");
	await select.selectOption({index: 1});
	await expect(rolled).toHaveValue("");
	await api("DELETE", `/api/characters/${char.id}?final=1`);
});

test("the page takes the new rules data when a slow build is ready", async () => {
	const brew = {_meta: {sources: [{json: "SlowBrew", full: "Slow Brew"}]}, race: [{name: "Slowling", source: "SlowBrew", size: ["M"], speed: 30, entries: ["x"]}]};
	const {homebrew} = await api("POST", "/api/homebrew", {json: JSON.stringify(brew), name: "Slow Brew"});
	await expect.poll(async () => (await api("GET", "/api/session")).data).toBe("ready");
	await open("/homebrew");
	const row = page.locator("tr", {hasText: "Slow Brew"});
	await expect(row).toBeVisible();
	let slow = true;
	const isSession = url => url.pathname === "/api/session";
	let asked = 0;
	await page.route(isSession, async route => {
		asked++;
		const res = await route.fetch();
		await route.fulfill({response: res, json: {...await res.json(), ...(slow ? {data: "refreshing"} : {})}});
	});
	let loads = 0;
	page.on("request", r => r.url().includes("/api/data/compendium") && loads++);
	await row.getByRole("button", {name: "Switch off"}).click();
	const note = page.getByTestId("data-building");
	await expect(note).toBeVisible();
	await expect.poll(() => asked, {timeout: 10_000}).toBeGreaterThan(3); // the page asks again and again, and does not guess
	await expect(note).toBeVisible();
	expect(loads).toBe(0);
	slow = false;
	await expect(note).toHaveCount(0);
	await expect.poll(() => loads).toBe(1);
	await page.unroute(isSession);
	await page.locator(".app-nav").getByText("Roster", {exact: true}).click();
	await page.getByRole("button", {name: "New character"}).click();
	await page.locator("button.method", {hasText: "Quick build"}).click();
	await expect(page.locator("#nc-species option", {hasText: "Testling (TST)"})).toHaveCount(1);
	await expect(page.locator("#nc-species option", {hasText: "Slowling"})).toHaveCount(0);
	await api("DELETE", `/api/homebrew/${homebrew.id}`);
});

test("a person who only reads a sheet has no tab without content", async ({browser}) => {
	const {tempPassword} = await api("POST", "/api/admin/users", {username: "reader"});
	const other = await browser.newPage();
	for (const [url, data] of [["/api/login", {username: "reader", password: tempPassword}], ["/api/account/password", {current: tempPassword, next: "reader has a password"}]]) expect((await other.request.post(url, {headers: HEADERS, data})).ok()).toBe(true);
	const party = await newParty("Reading Party");
	const char = await newChar("Not Mine");
	await api("POST", "/api/parties/join", {code: party.inviteCode, characterId: char.id});
	const own = await newChar("Reader", {}, other);
	await api("POST", "/api/parties/join", {code: party.inviteCode, characterId: own.id}, other);
	await other.goto(`/#/c/${char.id}/sheet`);
	const tabs = other.locator("[role=tablist]").first();
	await expect(tabs).toContainText("Inventory");
	await expect(tabs).not.toContainText("Modifiers");
	await expect(tabs).not.toContainText("Journal");
	await other.close();
	await api("DELETE", `/api/parties/${party.id}`);
});

test("the report of a fight stays with its changes until the DM saves it", async () => {
	const party = await newParty("Forgetful Party");
	const fight = {round: 2, turn: 0, started: true, combatants: [{id: "own1", kind: "npc", name: "Ogre", init: 12, initBonus: 0, conditions: [], hidden: false, hp: 0, hpMax: 20}]};
	await api("PUT", `/api/parties/${party.id}/initiative`, {initiative: fight});
	await open(`/party/${party.id}/initiative`);
	await page.getByRole("button", {name: "End the fight"}).click();
	await page.getByRole("dialog").getByRole("button", {name: "Save as a note"}).click();
	const text = page.getByLabel("Text");
	await expect(text).toHaveValue(/Ogre: defeated/);
	await text.fill("The ogre fell.");
	const tab = name => page.locator(".party-nav").getByRole("link", {name: new RegExp(`^${name}`)}).click();
	await tab("Group");
	await expect(text).toHaveCount(0);
	await tab("Notes");
	await expect(text).toHaveValue("The ogre fell.");
	await page.getByLabel("Title").fill("Night");
	await page.getByRole("button", {name: "Add note"}).click();
	await expect(page.locator(".party-note")).toContainText("The ogre fell.");
	await tab("Group");
	await tab("Notes");
	await expect(text).toBeHidden();
	await expect(text).toHaveValue("");
	await api("DELETE", `/api/parties/${party.id}`);
});

test("a roll in the lists of monsters for a new NPC and for a picture is secret", async () => {
	const party = await newParty("Curious Party");
	await open(`/party/${party.id}/prepare`);
	const npcs = page.getByRole("region", {name: "NPCs", exact: true});
	const roll = async () => {
		const dialog = page.getByRole("dialog").last();
		await dialog.getByPlaceholder("Search monsters...").fill("test gob");
		await dialog.getByRole("button", {name: "Test Goblin", exact: true}).click();
		await expect(dialog.getByRole("checkbox", {name: "Secret rolls"})).toBeChecked();
		await dialog.getByRole("button", {name: "+4"}).click();
		await expect(page.locator(".toast").last()).toContainText("(secret)");
	};
	await npcs.getByRole("button", {name: "New NPC"}).click();
	await page.getByRole("button", {name: "From a monster"}).click();
	await roll();
	await page.keyboard.press("Escape");
	await npcs.getByRole("button", {name: "New NPC"}).click();
	await page.getByRole("button", {name: "Empty"}).click();
	await page.locator("[data-field=token]").click();
	await roll();
	const {log} = await api("GET", `/api/parties/${party.id}/log`);
	expect(log.map(e => e.secret)).toEqual([true, true]);
	await api("DELETE", `/api/parties/${party.id}`);
});

test("the planner of encounters has its tables after \"Try again\"", async () => {
	const party = await newParty("Silent Party");
	const char = await newChar("Planner");
	await api("POST", "/api/parties/join", {code: party.inviteCode, characterId: char.id});
	await api("POST", `/api/parties/${party.id}/encounters`, {name: "Bridge"});
	const end = await failing("/api/data/game-tables", `/api/parties/${party.id}/encounters`);
	await open(`/party/${party.id}/prepare`);
	const plan = page.getByRole("region", {name: "Encounters", exact: true});
	await expect(plan.getByRole("alert")).toBeVisible();
	await end();
	await plan.getByRole("button", {name: "Try again"}).click();
	await expect(plan.getByRole("button", {name: "Suggest monsters"})).toBeVisible();
	// Without the tables alone, the encounters stay.
	const endTables = await failing("/api/data/game-tables");
	await page.reload();
	await expect(plan.getByRole("alert")).toContainText("The tables of the books did not load");
	await expect(plan.getByRole("region", {name: "Bridge"})).toBeVisible();
	// Each box that comes later asks for the tables again. Only after the last of them does the button wait for the click.
	await page.waitForLoadState("networkidle");
	await endTables();
	await plan.getByRole("button", {name: "Try again"}).click();
	await expect(plan.getByRole("alert")).toHaveCount(0);
	await api("DELETE", `/api/parties/${party.id}`);
});

test("a step of the builder does not load the character again, and an open change stays", async () => {
	const {id} = await newChar("Step Climber");
	await open(`/c/${id}/build/details`);
	const name = page.getByLabel("Character name");
	await expect(name).toHaveValue("Step Climber");
	const sent = [];
	const note = req => new URL(req.url()).pathname.startsWith(`/api/characters/${id}`) && sent.push(req.method());
	page.on("request", note);
	try {
		// The step changes before the change is on its way to the server.
		await name.fill("Step Climber the Second");
		for (const step of ["review", "equipment", "details"]) {
			await page.evaluate(hash => (location.hash = hash), `#/c/${id}/build/${step}`);
			await expect(page.locator(".steps a.active")).toContainText(new RegExp(step, "i"));
		}
		await expect(name).toHaveValue("Step Climber the Second");
		await expect.poll(async () => (await api("GET", `/api/characters/${id}`)).character.name).toBe("Step Climber the Second");
		expect(sent.filter(method => method === "GET")).toEqual([]);
	} finally {
		page.off("request", note);
	}
});

/** Requests to `path` wait for `delay.ms` until the returned function runs. It also ends the requests that still wait. */
const slow = async (path, delay) => {
	await page.route(url => url.pathname === path, async route => {
		await new Promise(resolve => {
			setTimeout(resolve, delay.ms);
		});
		await route.continue();
	});
	return () => page.unrouteAll({behavior: "ignoreErrors"});
};
const topOf = async part => (await part.boundingBox()).y;

test("a sheet comes together with what its party says about it, so nothing on it moves", async () => {
	const char = await newChar("Slow Hero", {levels: Array.from({length: 3}, () => ({class: "priest|tst", hp: null})), subclasses: {"priest|tst": "priest|tst|dawn|tst"}});
	const party = await newParty("Slow Party");
	await api("PUT", `/api/parties/${party.id}`, {sourcePolicy: {mode: "whitelist", list: ["XPHB"]}});
	await api("POST", "/api/parties/join", {partyId: party.id, characterId: char.id});
	const delay = {ms: 500};
	const end = await slow(`/api/parties/${party.id}`, delay);
	const notice = page.getByTestId("blocked-parts");
	await open(`/c/${char.id}/sheet`);
	const vitals = page.locator(".sheet-vitals");
	await expect(vitals).toBeVisible();
	const before = await topOf(vitals);
	await expect(notice).toBeVisible();
	expect(await topOf(vitals)).toBe(before);

	// A party that does not answer does not hide the sheet.
	delay.ms = 6000;
	await open(`/c/${char.id}/sheet`);
	await expect(vitals).toBeVisible({timeout: 4000});
	await expect(notice).toBeVisible({timeout: 15_000});
	await end();
});

test("on a phone, the messages of the sheet are one line, close for good and leave the tabs on the first screen", async () => {
	const ofLevel = n => ({levels: Array.from({length: n}, () => ({class: "priest|tst", hp: null})), subclasses: {"priest|tst": "priest|tst|dawn|tst"}});
	const char = await newChar("Phone Hero", ofLevel(3));
	const party = await newParty("Phone Party");
	await api("PUT", `/api/parties/${party.id}`, {sourcePolicy: {mode: "whitelist", list: ["XPHB"]}});
	await api("POST", "/api/parties/join", {partyId: party.id, characterId: char.id});
	const size = page.viewportSize();
	await page.setViewportSize({width: 390, height: 844});
	await open(`/c/${char.id}/sheet`);
	const [blocked, pending] = ["blocked-parts", "pending-decisions"].map(id => page.getByTestId(id));
	for (const notice of [blocked, pending]) {
		await expect(notice).toBeVisible();
		expect((await notice.boundingBox()).height).toBeLessThanOrEqual(44);
	}
	expect(await topOf(page.locator(".sheet-tabs"))).toBeLessThan(700);
	await expect(blocked).not.toContainText("Dawn");
	await blocked.getByRole("button", {name: "Details"}).click();
	await expect(blocked).toContainText("Phone Party does not allow some parts of this character: Dawn (TST)");

	for (const notice of [blocked, pending]) await notice.getByRole("button", {name: "Dismiss"}).click();
	await open(`/c/${char.id}/sheet`);
	await expect(page.locator(".sheet-tabs")).toBeVisible();
	await expect(blocked.or(pending)).toHaveCount(0);
	// A new level has new decisions, so the message about them is back.
	const {character: {version, data}} = await api("GET", `/api/characters/${char.id}`);
	await api("PUT", `/api/characters/${char.id}`, {version, data: {...data, ...ofLevel(4)}});
	await open(`/c/${char.id}/sheet`);
	await expect(pending).toBeVisible();
	await expect(blocked).toHaveCount(0);
	await page.setViewportSize(size);
});

test("the page \"Prepare\" shows its buttons where they stay", async () => {
	const party = await newParty("Planner Party");
	const end = await slow("/api/data/monsters", {ms: 700});
	await open(`/party/${party.id}/prepare`);
	const button = page.getByRole("button", {name: "New roll table"});
	await expect(button).toBeVisible();
	const before = await topOf(button);
	await expect(page.getByLabel("Name of the new encounter")).toBeVisible();
	expect(await topOf(button)).toBe(before);
	await end();
});
