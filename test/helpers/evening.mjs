// An evening at the table in the static edition: the browsers of the DM and of three players, a party for one version of
// the rules, and the steps that more than one test plays. Every content is invented.
import {expect} from "@playwright/test";
import {newCharacter} from "../../shared/character.js";
import {chooseCharacterFile} from "./character-file.mjs";

/** Homebrew of the site for the 2014 rules: a caster, because the test data have none, and a spell that needs concentration. */
const BREW_2014 = {head: {filename: "seer.json"}, body: {
	_meta: {sources: [{json: "HBSeer", full: "Book of Seers", abbreviation: "SEER"}], edition: "classic"},
	class: [{
		name: "Seer", source: "HBSeer", edition: "classic", hd: {number: 1, faces: 8}, proficiency: ["wis", "cha"], spellcastingAbility: "wis", casterProgression: "full",
		startingProficiencies: {skills: [{choose: {from: ["arcana", "history", "insight"], count: 2}}]}, cantripProgression: Array(20).fill(2), preparedSpells: "<$level$> + <$wis_mod$>",
		classTableGroups: [{title: "Spell Slots per Spell Level", colLabels: ["1", "2"], rowsSpellProgression: Array.from({length: 20}, (_, i) => (i < 2 ? [2 + i, 0] : [4, Math.min(i, 3)]))}],
		classFeatures: ["Old Sight|Seer|HBSeer|1"],
	}],
	classFeature: [{name: "Old Sight", source: "HBSeer", className: "Seer", classSource: "HBSeer", level: 1, entries: ["You see what was."]}],
	spell: [
		{name: "Old Fog", source: "HBSeer", level: 1, school: "C", time: [{number: 1, unit: "action"}], range: {type: "point", distance: {type: "feet", amount: 60}}, components: {v: true}, duration: [{type: "timed", duration: {type: "minute", amount: 1}, concentration: true}], entries: ["A fog of the old days."], classes: {fromClassList: [{name: "Seer", source: "HBSeer"}]}},
	],
}};

const hero = (ruleset, name, cls, level, species, more = {}) => ({
	...newCharacter({ruleset, name}), species: {key: species}, abilities: {method: "manual", base: {str: 16, dex: 14, con: 14, int: 10, wis: 16, cha: 10}},
	levels: Array.from({length: level}, () => ({class: cls, hp: null})), currency: {cp: 0, sp: 0, ep: 0, gp: 10, pp: 0}, ...more,
});
const sword = [{id: "sword", ref: "longsword|tst", qty: 1, equipped: true}];

/** What differs between the evenings with the two versions of the rules. The caster is always the second hero. */
export const EVENINGS = {
	2024: {
		brew: [], spell: "Smite Ward", slots: "2nd", condition: "Test Wobble",
		heroes: [
			hero("2024", "Fara Newblade", "fighter|tst", 5, "testling|tst", {inventory: sword, pools: {mastery: ["longsword|tst"]}}),
			hero("2024", "Pia Dawnlight", "priest|tst", 5, "testling|tst", {subclasses: {"priest|tst": "priest|tst|dawn|tst"}, pools: {"spells:priest|tst:cantrips": ["kind word|tst"], "spells:priest|tst:prepared": ["mend wounds|tst", "smite ward|tst"]}}),
			hero("2024", "Wim Sparks", "wizard|tst", 5, "testling|tst", {pools: {"spells:wizard|tst:cantrips": ["spark|tst"], "spells:wizard|tst:book": ["bolt|tst"], "spells:wizard|tst:prepared": ["bolt|tst"]}}),
		],
	},
	2014: {
		brew: [BREW_2014], spell: "Old Fog", slots: "1st", condition: "Old Test Wobble",
		heroes: [
			hero("2014", "Bruno Oldaxe", "barbarian|ts1", 5, "oldling|ts1", {inventory: sword}),
			hero("2014", "Sia Fogborn", "seer|hbseer", 5, "oldling|ts1", {pools: {"spells:seer|hbseer:prepared": ["old fog|hbseer"]}}),
			hero("2014", "Dana Greenleaf", "druid|ts1", 5, "oldling|ts1"),
		],
	},
};

/** A new browser with the homebrew of the site. An error on the page ends the test. */
export async function openBrowser (browser, brew, {prepare = () => {}} = {}) {
	const context = await browser.newContext();
	await context.addInitScript(list => {
		localStorage.setItem("test-brew", JSON.stringify(list));
		// The connections of this browser, so that a test can lose one.
		const Real = RTCPeerConnection;
		globalThis.testLines = [];
		globalThis.RTCPeerConnection = class extends Real {
			constructor (...args) {
				super(...args);
				globalThis.testLines.push(this);
			}
		};
	}, brew);
	await prepare(context);
	const page = await context.newPage();
	page.on("pageerror", e => {
		throw e;
	});
	return page;
}

export const openPage = async (page, hash) => {
	await page.goto(`/ledger.html#${hash}`);
};
export const partyPage = (page, name) => page.locator(".party-nav").getByRole("link", {name: new RegExp(`^${name}`)}).click();
const linkOf = async page => {
	const field = page.getByLabel("Invite link");
	if (!await field.isVisible()) await page.getByRole("button", {name: "Invite link"}).click();
	return field.inputValue();
};

/** The DM makes the party with all books and opens the table. Gives the id of the party and the invite link. */
export async function startParty (dm, rules, name) {
	await openPage(dm, "/parties");
	await dm.fill("#player-name", "Mira");
	await dm.fill("#pc-name", name);
	await dm.selectOption("#pc-rules", rules);
	await dm.getByRole("button", {name: "Create party"}).click();
	await expect(dm.locator(".party-head__name")).toHaveText(name);
	await partyPage(dm, "Settings");
	await dm.getByLabel("Allowed sources").selectOption("all");
	await dm.getByText("Saved", {exact: true}).first().waitFor();
	await partyPage(dm, "Group");
	return {id: dm.url().split("#/party/")[1].split("/")[0], link: await openTable(dm)};
}

export async function openTable (dm) {
	await dm.getByRole("button", {name: "Open the table"}).click();
	await expect(dm.getByTestId("table")).toContainText("The table is open");
	return linkOf(dm);
}

export async function importHero (page, data) {
	await openPage(page, "/new");
	await chooseCharacterFile(page, {name: "hero.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(data))});
	await expect(page.locator(".sheet-name")).toHaveText(data.name);
	return page.url().split("/c/")[1].split("/")[0];
}

export async function join (page, link, playerName) {
	await page.goto(link);
	await page.selectOption("#pj-char", {index: 1});
	if (await page.locator("#player-name").isVisible()) await page.fill("#player-name", playerName);
	await page.getByRole("button", {name: "Join party"}).click();
	await expect(page.locator(".party-head__name")).toBeVisible({timeout: 40_000}); // the app takes up to 26 seconds for its two tries
}

/** The hit points of each character that a browser has stored, and what a player knows of the table: ["name version hp", ...]. */
const storedIn = page => page.evaluate(() => new Promise(resolve => {
	const open = indexedDB.open("adventurers-ledger");
	open.onsuccess = () => {
		const all = open.result.transaction("rows").objectStore("rows").getAll();
		all.onsuccess = () => {
			open.result.close();
			resolve(all.result.filter(r => r.doc).flatMap(({key, doc}) => {
				if (key.startsWith("characters/")) return [`${doc.data.name}: version ${doc.version}, hit points ${JSON.stringify(doc.data.state.hp)}`];
				const known = Object.entries(key.startsWith("tables/") ? doc.characters : {});
				return known.map(([id, c]) => `table for ${id}: version ${c.version}, hit points ${JSON.stringify([c.mine.state.hp, c.theirs.state.hp])}`);
			}));
		};
	};
}));

/** What a page shows, what its browser has and what its connections did, for the message of a failed test. */
const stateOf = async page => [
	page.url(), (await page.locator("body").innerText()).slice(0, 500), ...await storedIn(page),
	...(await page.evaluate(() => globalThis.peerLog || [])).slice(-90),
].join("\n");
const failWith = async (what, dm, player) => {
	throw new Error(`${what}\nThe player:\n${await stateOf(player)}\nThe DM:\n${await stateOf(dm)}`);
};

/** The field must have this value soon. Else the message says whether the value came late or never. */
async function hasSoon (field, value, what, dm, page) {
	await expect(field).toHaveValue(value).catch(async e => {
		const since = Date.now();
		const late = await expect(field).toHaveValue(value, {timeout: 40_000}).then(() => true, () => false);
		await failWith(`${what} ${late ? `The value came ${Date.now() - since} ms too late` : "The value never came"}: ${e.message}`, dm, page);
	});
}

/** The field with the hit points on the open sheet. */
export const hpField = page => page.locator(".hp-box").getByLabel("Current", {exact: true});
export async function typeHp (page, text) {
	await hpField(page).fill(text);
	await hpField(page).press("Enter");
}
/** The DM sees these current hit points in the row of the hero. */
export const dmSeesHp = (dm, name, hp) => expect(dm.getByRole("article", {name}).locator(".crew-hp__text")).toHaveText(new RegExp(`^\\s*${hp}\\s*/`), {timeout: 45_000});
export const goldOf = page => page.getByTestId("treasury-gp");

/** The DM moves in the middle of the fight that `fight` started. The round, the turn, the monster and each player are still there. */
export async function moveDmInFight (browser, table, file) {
	const goblin = page => page.getByLabel("Temporary HP: Test Goblin", {exact: true});
	await openPage(table.dm, `/party/${table.id}/initiative`);
	await goblin(table.dm).fill("5");
	await goblin(table.dm).press("Enter");
	await expect(goblin(table.dm)).toHaveValue("5");
	const moved = await moveDm(browser, table, file);
	const {dm, names} = moved;
	await openPage(dm, `/party/${table.id}/initiative`);
	await expect(goblin(dm)).toHaveValue("5");
	await expect(dm.locator(".init-bar")).toContainText("Round 2");
	await expect(dm.locator(".init-row")).toHaveCount(4);
	await openSheets(moved);
	for (const [i, page] of moved.players.entries()) await expect(fightLineOf(page)).toContainText(i ? `Turn: ${names[0]}` : "Your turn");
	await playersOpen(moved, "/initiative");
	for (const page of moved.players) await expect(page.locator(".init-row.current")).toContainText(names[0]);
	await moved.players[2].locator(".init-mine-fold summary").click(); // folded, because the fight runs
	await moved.players[2].locator(".init-mine input").fill("19");
	await moved.players[2].locator(".init-mine").getByRole("button", {name: "Send"}).click();
	await expect(dm.getByLabel(`Initiative: ${names[2]}`, {exact: true})).toHaveValue("19");
	await expect(dm.locator(".init-row")).toHaveCount(4);
	return moved;
}

/** The browsers of an evening: `dm` and `players` are pages, and each player has the hero with the same number. */
export async function sitDown (browser, rules, name, options) {
	const evening = EVENINGS[rules];
	const dm = await openBrowser(browser, evening.brew, options);
	const party = await startParty(dm, rules, name);
	const players = await Promise.all(evening.heroes.map(() => openBrowser(browser, evening.brew, options)));
	const ids = await Promise.all(players.map((page, i) => importHero(page, evening.heroes[i])));
	await Promise.all(players.map((page, i) => join(page, party.link, `Player ${i + 1}`)));
	const table = {...evening, ...party, name, dm, players, ids, names: evening.heroes.map(h => h.name)};
	await allConnected(table);
	return table;
}

export const allConnected = ({dm}) => expect(dm.getByTestId("table")).toContainText("Players connected: 3", {timeout: 45_000});
export const openSheets = ({players, ids}) => Promise.all(players.map(async (page, i) => {
	await openPage(page, `/c/${ids[i]}/sheet`);
	await expect(hpField(page)).toBeVisible();
}));
/** The line of an open sheet about the running fight. */
export const fightLineOf = page => page.getByTestId("fight-line").getByRole("link");
const playersOpen = ({players, id}, part) => Promise.all(players.map(page => openPage(page, `/party/${id}${part}`)));

/** All players send their initiative at the same moment, and the fight goes into its second round. The last player looks at the own sheet. */
export async function fight (table) {
	const {dm, players, ids, id, names} = table;
	const [atSheet, atList] = [players[2], players.slice(0, 2)];
	await openPage(dm, `/party/${id}/initiative`);
	await dm.getByRole("button", {name: "Add the party"}).click();
	await dm.getByPlaceholder("Search monsters...").fill("test gob");
	await dm.locator("li", {hasText: "Test Goblin"}).getByRole("button", {name: "Add"}).click();
	const value = name => dm.getByLabel(`Initiative: ${name}`, {exact: true});
	await playersOpen(table, "/initiative");
	await Promise.all(players.map(async (page, i) => {
		await page.locator(".init-mine input").fill(String(20 - i));
		await page.locator(".init-mine").getByRole("button", {name: "Send"}).click();
	}));
	for (const [i, name] of names.entries()) await expect(value(name)).toHaveValue(String(20 - i));
	await value("Test Goblin").fill("5");
	await value("Test Goblin").press("Enter");
	await openPage(atSheet, `/c/${ids[2]}/sheet`);
	await expect(hpField(atSheet)).toBeVisible();
	await expect(fightLineOf(atSheet)).toHaveCount(0);
	await dm.getByRole("button", {name: "Start the fight"}).click();
	await expect(fightLineOf(atSheet)).toContainText(`Turn: ${names[0]}`);
	for (const name of [...names.slice(1), "Test Goblin", names[0]]) {
		await dm.getByRole("button", {name: /^Next turn/}).click();
		for (const page of atList) await expect(page.locator(".init-row.current")).toContainText(name);
		await expect(fightLineOf(atSheet)).toContainText(name === names[2] ? "Your turn" : `Turn: ${name}`);
	}
	for (const page of atList) await expect(page.locator(".init-bar")).toContainText("Round 2");
	await expect(fightLineOf(atSheet)).toContainText("Round 2");
}

export async function endFight ({dm, players, ids, id}) {
	await openPage(players[0], `/c/${ids[0]}/sheet`);
	await expect(fightLineOf(players[0])).toContainText("Round 2");
	await openPage(dm, `/party/${id}/initiative`);
	await dm.getByRole("button", {name: "End the fight"}).click();
	await dm.getByRole("dialog").getByRole("button", {name: "End the fight"}).click();
	await dm.getByRole("button", {name: "Empty the list"}).click();
	const ask = dm.getByRole("dialog").getByRole("button", {name: "Empty the list"});
	if (await ask.isVisible()) await ask.click();
	await expect(dm.locator(".init-row")).toHaveCount(0);
	for (const page of players) await expect(page.locator(".init-row")).toHaveCount(0);
	await expect(fightLineOf(players[0])).toHaveCount(0);
	// The list shows a change before the app has it. The next page has the mark of a fight until then.
	await openPage(dm, `/party/${id}`);
	await expect(dm.locator(".party-nav")).toBeVisible();
	await expect(dm.getByRole("img", {name: "A fight runs"})).toHaveCount(0);
}

/** The players and the DM change hit points at the same moment, each on another hero. Then all browsers show the same values. */
export async function hurt (table, amounts) {
	const {dm, players, ids, id, names} = table;
	await openSheets(table);
	await openPage(dm, `/c/${ids[0]}/sheet`);
	await expect(dm.locator(".sheet-name")).toHaveText(names[0]);
	const before = await Promise.all(players.map(page => hpField(page).inputValue()));
	await Promise.all([typeHp(dm, `-${amounts[0]}`), typeHp(players[1], `-${amounts[1]}`), typeHp(players[2], `-${amounts[2]}`)]);
	const after = before.map((hp, i) => String(hp - amounts[i]));
	for (const [i, page] of players.entries()) {
		await hasSoon(hpField(page), after[i], `${names[i]} has other hit points.`, dm, page);
	}
	await openPage(dm, `/party/${id}`);
	for (const [i, name] of names.entries()) await dmSeesHp(dm, name, after[i]);
	return after;
}

/** The caster casts a spell with concentration. The DM sees it, hurts the caster, and the caster keeps the spell. */
export async function castAndConcentrate (table) {
	const {dm, players, ids, id, names, spell} = table;
	const caster = players[1];
	await openPage(caster, `/c/${ids[1]}/sheet`);
	await caster.getByRole("tab", {name: "Spells"}).click();
	await caster.getByRole("button", {name: `Cast ${spell}`, exact: true}).first().click();
	const dialog = caster.getByRole("dialog");
	await dialog.getByRole("button", {name: "Cast", exact: true}).click();
	await expect(caster.locator(".toast").last()).toContainText(`Cast with a ${table.slots}-level spell slot.`);
	await expect(dialog).toHaveCount(0);
	await openPage(dm, `/party/${id}`);
	await expect(dm.getByRole("article", {name: names[1]})).toContainText(spell, {ignoreCase: true});
	await openPage(dm, `/c/${ids[1]}/sheet`);
	await expect(dm.locator(".sheet-name")).toHaveText(names[1]);
	await typeHp(dm, "-4");
	const check = caster.getByTestId("concentration-check");
	await expect(check).toContainText("DC 10");
	await check.getByRole("button", {name: "Passed"}).click();
	await expect(check).toHaveCount(0);
	await expect(dm.getByTestId("concentration-check")).toHaveCount(0);
	await expect(caster.getByTestId("concentration-banner")).toContainText(spell, {ignoreCase: true});
}

/** The DM puts a condition on a hero, and the player ends it. */
export async function giveCondition ({dm, players, ids, names, condition}, i) {
	const [atDm, atPlayer] = [dm, players[i]].map(page => page.getByTestId("on-you"));
	await openPage(players[i], `/c/${ids[i]}/sheet`);
	await openPage(dm, `/c/${ids[i]}/sheet`);
	await expect(dm.locator(".sheet-name")).toHaveText(names[i]);
	await atDm.getByRole("button", {name: "+ Condition"}).click();
	await dm.getByRole("dialog").getByRole("button", {name: condition, exact: true}).click();
	await dm.getByRole("dialog").getByRole("button", {name: "Done"}).click();
	await expect(atPlayer).toContainText(condition);
	await atPlayer.getByRole("button", {name: `End ${condition}`}).click();
	await expect(atDm).not.toContainText(condition);
}

/** The DM calls for a long rest, and all players take it at the same moment. */
export async function longRest (table) {
	const {dm, players, id, names} = table;
	await openSheets(table);
	await openPage(dm, `/party/${id}`);
	await dm.getByRole("button", {name: "Tell the group"}).click();
	await dm.getByRole("button", {name: "Long rest"}).click();
	await Promise.all(players.map(async page => {
		await page.getByTestId("party-signal").getByRole("button", {name: "Open the rest"}).click();
		await page.getByRole("dialog").getByRole("button", {name: "Take long rest"}).click();
	}));
	for (const [i, page] of players.entries()) {
		const max = (await page.locator(".hp-box .hp-max").textContent()).replace(/\D/g, "");
		await expect(hpField(page)).toHaveValue(max);
		await dmSeesHp(dm, names[i], max);
	}
	await expect(dm.getByRole("article", {name: names[1]})).not.toContainText(table.spell, {ignoreCase: true});
}

/** Two players take the only item at the same moment, and the DM splits the coins. */
export async function shareLoot (table, item) {
	const {dm, players, ids, id} = table;
	const treasury = page => page.locator(".treasury");
	const coins = await Promise.all(players.map(page => coinsOf(page, table)));
	await openPage(dm, `/party/${id}/treasury`);
	const had = Number(await goldOf(dm).textContent());
	await playersOpen(table, "/treasury");
	await treasury(dm).getByLabel("GP amount").fill("31");
	await treasury(dm).getByRole("button", {name: "Add coins"}).click();
	await treasury(dm).getByRole("textbox", {name: "Item", exact: true}).fill(item);
	await treasury(dm).getByRole("button", {name: "Add loot"}).click();
	const row = page => treasury(page).locator("tr", {hasText: item});
	for (const page of players) await expect(row(page)).toBeVisible();
	// The buttons are there before the clicks: the claim of one player takes the button of the other one away.
	const claims = await Promise.all([players[0], players[2]].map(page => row(page).getByRole("button", {name: "Claim", exact: true}).elementHandle()));
	await Promise.all(claims.map(button => button.evaluate(x => x.click())));
	for (const page of [dm, ...players]) await expect(row(page)).toHaveCount(0);
	await dm.getByRole("button", {name: "Split coins evenly"}).click();
	await dm.getByRole("dialog").getByRole("button", {name: "Split coins evenly"}).click();
	const share = Math.floor((had + 31) / 3);
	for (const page of [dm, ...players]) await expect(goldOf(page)).toHaveText(String((had + 31) % 3));
	let owners = 0;
	for (const [i, page] of players.entries()) {
		await openPage(page, `/c/${ids[i]}/sheet`);
		await page.getByRole("tab", {name: "Inventory"}).click();
		await hasSoon(gpField(page), String(coins[i] + share), `Player ${i + 1} has other coins.`, dm, page);
		owners += await page.locator("tr", {hasText: item}).count();
	}
	expect(owners).toBe(1);
}

const gpField = page => page.locator("label", {hasText: "GP"}).locator("input");
async function coinsOf (page, {players, ids}) {
	await openPage(page, `/c/${ids[players.indexOf(page)]}/sheet`);
	await page.getByRole("tab", {name: "Inventory"}).click();
	return Number(await gpField(page).inputValue());
}

/** The network of a browser goes away: no request, and its direct connections end. `back` brings it back. */
export async function loseNetwork (page) {
	await page.context().setOffline(true);
	await page.evaluate(() => {
		for (const line of globalThis.testLines.splice(0)) {
			line.close();
			line.dispatchEvent(new Event("connectionstatechange"));
		}
	});
	// The browser itself must know it. Else the test waits for a message that the app cannot show.
	await expect.poll(() => page.evaluate(() => navigator.onLine), "navigator.onLine without a network").toBe(false);
	return () => page.context().setOffline(false);
}

export async function saveAll (page, file) {
	await openPage(page, "/");
	const download = page.waitForEvent("download");
	await page.getByTestId("local-backup").getByRole("button", {name: "Save all to a file"}).click();
	await (await download).saveAs(file);
}

/** A new browser with the content of the file of the DM. */
export async function loadAll (browser, brew, file, options) {
	const page = await openBrowser(browser, brew, options);
	await openPage(page, "/");
	await page.getByTestId("local-backup").locator("input[type=file]").setInputFiles(file);
	await expect(page.getByText("Parties: 1 added, 0 updated, 0 kept as they are.")).toBeVisible();
	return page;
}

/** The DM saves all to a file and goes on in another browser. The players leave the old table and join the new one. */
export async function moveDm (browser, table, file) {
	const {dm, players, name, brew} = table;
	await saveAll(dm, file);
	await dm.context().close();
	const next = await loadAll(browser, brew, file);
	await openPage(next, `/party/${table.id}`);
	const link = await openTable(next);
	expect(link).not.toBe(table.link);
	await Promise.all(players.map(async (page, i) => {
		await page.goto(link);
		const older = page.getByTestId("older-link").getByRole("link", {name: `Open ${name}`});
		await older.waitFor({timeout: 60_000}).catch(() => failWith(`Player ${i + 1} does not read what to do.`, next, page));
		await older.click();
		await page.getByRole("button", {name: "More", exact: true}).click();
		await page.getByRole("button", {name: "Leave party"}).click();
		await page.getByRole("dialog").getByRole("button", {name: "Leave party"}).click();
		await expect(page.getByText("You are in no party yet.")).toBeVisible();
		await join(page, link, `Player ${i + 1}`).catch(e => failWith(`Player ${i + 1} does not join: ${e.message}`, next, page));
	}));
	const moved = {...table, dm: next, link};
	await allConnected(moved);
	return moved;
}
