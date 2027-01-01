// The start of a walk: the device, the characters and the first page. All of it comes from the seed.
import {fixtureIndex} from "../helpers/helpers.mjs";
import {chooseCharacterFile} from "../helpers/character-file.mjs";
import {madeCharacters} from "../helpers/made-characters.mjs";
import * as character from "../../shared/character.js";
import * as decisions from "../../shared/engine/decisions.js";
import {evaluate} from "../../shared/engine/evaluate.js";
import * as random from "../../shared/engine/random-character.js";
import * as randomize from "../../shared/engine/randomize.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {DataLoader} from "../../server/data/loader.js";
import {createIndex} from "../../shared/engine/data-index.js";
import {chanceOf} from "./chance.mjs";

const PHONE = {viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true};
const TABLET = {viewport: {width: 820, height: 1180}, isMobile: true, hasTouch: true};
const COMPUTER = {viewport: {width: 1280, height: 800}};
export const DEVICES = {phone: PHONE, tablet: TABLET, computer: COMPUTER};

const BUILD = ["class", "abilities", "species", "background", "spells", "equipment", "review"];

/** Plain data, so that a file can keep it. `character` is a number of made-characters.mjs: an odd one uses the 2014 rules. */
export function startOf (seed, {direct}) {
	const {rand, one, weighted} = chanceOf(seed);
	const rules = one(["2024", "2014"]);
	const number = 2 + (rand(500) * 2) + (rules === "2014" ? 1 : 0);
	const device = weighted([[5, "phone"], [2, "tablet"], [5, "computer"]]);
	const page = weighted([
		[4, "/c/:c/sheet"], [3, `/c/:c/build/${one(BUILD)}`], [2, "/c/:c/levelup"], [2, "/new"], [1, "/"], [3, `/party/:p${one(["", "/initiative", "/prepare", "/treasury", "/settings"])}`],
		...(direct ? [[2, "table"]] : []),
	]);
	return {rules, character: number, device, page};
}

const RULES = {...character, ...decisions, ...randomize, ...random, evaluate};

/** The rules data of the static edition: the synthetic data, or a 5etools copy of the person who runs the test. */
let index = null;
async function readIndex () {
	const dir = process.env.FIVETOOLS_DIR;
	if (!dir) return (await fixtureIndex()).idx;
	const {json} = await buildCompendium(new DataLoader({dir}), [], () => {});
	return createIndex(JSON.parse(json));
}

/** The two characters of a walk. The second one has the other version of the rules. */
async function charactersOf (start) {
	const idx = await (index ||= readIndex());
	return [start.character, start.character + 1].map(from => {
		const [{char}] = madeCharacters(RULES, idx, {from, count: 1});
		return {...char, name: `Hero ${from}`};
	});
}

async function importCharacter (page, home, character) {
	await page.goto(`${home}#/new`);
	await chooseCharacterFile(page, {name: "hero.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(character))});
	await page.locator(".sheet-name").waitFor();
}

/** The DM makes a party that allows all books. */
async function makeParty (page, {home}, {rules}) {
	await page.goto(`${home}#/parties`);
	const name = page.locator("#player-name");
	await page.locator("#pc-name").waitFor();
	if (await name.isVisible()) await name.fill("Mira");
	await page.fill("#pc-name", "The Testers");
	await page.selectOption("#pc-rules", rules);
	await page.getByRole("button", {name: "Create party"}).click();
	await page.locator(".party-head__name").waitFor();
	await page.locator(".party-nav").getByRole("link", {name: /^Settings/}).click();
	await page.getByLabel("Allowed sources").selectOption("all");
	await page.getByText("Saved", {exact: true}).first().waitFor();
}

async function joinParty (page, link, hero) {
	await page.goto(link);
	await page.selectOption("#pj-char", {label: hero});
	await page.fill("#player-name", "Pia");
	await page.getByRole("button", {name: "Join party"}).click();
	await page.locator(".party-head__name").waitFor({timeout: 40_000});
}

/** Brings the pages to the start of the walk. The first page is the one of the DM. */
export async function goToStart (pages, server, start) {
	const {home} = server;
	const characters = await charactersOf(start);
	const [dm, player] = pages;
	for (const page of pages) await server.prepare(page, server);
	for (const character of characters) await importCharacter(player || dm, home, character);
	if (start.page === "table" || start.page.includes(":p")) await makeParty(dm, server, start);
	if (player) {
		await dm.locator(".party-nav").getByRole("link", {name: /^Group/}).click();
		await dm.getByRole("button", {name: "Open the table"}).click();
		const field = dm.getByLabel("Invite link");
		await dm.getByText("The table is open").first().waitFor();
		if (!await field.isVisible()) await dm.getByRole("button", {name: "Invite link"}).click();
		await joinParty(player, await field.inputValue(), `${characters[0].name} (${start.rules})`);
		await dm.getByText("Players connected: 1").waitFor({timeout: 40_000});
		return;
	}
	const {characters: [character], parties: [party]} = await server.stored(dm);
	await dm.goto(`${home}#${start.page.replace(":c", character?.id).replace(":p", party?.id)}`);
}
