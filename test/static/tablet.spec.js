// What a tablet has that neither a phone nor a computer has: a wide page that works by touch, and that the user turns
// while a dialog is open. The walk over the pages of `phone.spec.js` has the width of a tablet already.
import {test, expect} from "@playwright/test";
import {newCharacter} from "../../shared/character.js";
import {chooseCharacterFile} from "../helpers/character-file.mjs";
import {BREW, LONG, json, onlyChromium, openPhone, walkDialogs, walkPages} from "../helpers/phone-pages.mjs";

const PAGE = "/ledger.html";
/** A common tablet and a small one, each upright and on its side. The small one upright has the layout of a phone. */
const UPRIGHT = {width: 820, height: 1180};
const TURNS = [["on its side", {width: 1180, height: 820}], ["small, upright", {width: 768, height: 1024}], ["small, on its side", {width: 1024, height: 768}]];

/** The buttons of the open dialog that a finger cannot reach, because they are outside the window. */
const outOfReach = page => page.getByRole("dialog").last().evaluate(dialog => [...dialog.querySelectorAll(".modal__close, .modal__foot .btn")]
	.filter(el => el.checkVisibility())
	.filter(el => {
		const {left, top, right, bottom} = el.getBoundingClientRect();
		return left < 0 || top < 0 || right > window.innerWidth || bottom > window.innerHeight;
	})
	.map(el => el.textContent.trim() || el.getAttribute("aria-label")));

async function open (page) {
	await page.goto(PAGE);
	await expect(page.getByText("No characters yet.")).toBeVisible();
}

test("every dialog on a tablet fits, and stays open when the tablet is turned", async ({browser}) => {
	test.setTimeout(90_000);
	const {page, check, done} = await openPhone(browser, UPRIGHT.width, {viewport: UPRIGHT});
	const turning = async where => {
		for (const [how, size] of [["upright", UPRIGHT], ...TURNS]) {
			await page.setViewportSize(size);
			await expect(page.getByRole("dialog").last(), `${where}, ${how}`).toBeVisible();
			await check(`${where}, ${how}`);
			expect(await outOfReach(page), `${where}, ${how}: buttons outside the window`).toEqual([]);
		}
		await page.setViewportSize(UPRIGHT);
	};
	await open(page);
	await walkDialogs(page, turning, PAGE, {editors: false});
	await done();
});

test("every page on a small tablet of 768 px: no text is cut off or on top of other text", async ({browser}) => {
	test.setTimeout(60_000);
	const {page, check, done} = await openPhone(browser, 768, {viewport: {width: 768, height: 1024}});
	await page.addInitScript(brew => localStorage.setItem("test-brew", JSON.stringify(brew)), [{head: {filename: "long.json"}, body: BREW}]);
	await open(page);
	await walkPages(page, check, PAGE, {tools: false});
	await done();
});

const fighter = {
	...newCharacter({ruleset: "2024", name: `Tabitha ${LONG}`}),
	species: {key: "testling|tst"},
	abilities: {method: "manual", base: {str: 14, dex: 14, con: 14, int: 16, wis: 12, cha: 10}},
	levels: [1, 2, 3].map(() => ({class: "wizard|tst", hp: null})),
	pools: {"spells:wizard|tst:cantrips": ["spark|tst"], "spells:wizard|tst:book": ["shield wall|tst"], "spells:wizard|tst:prepared": ["shield wall|tst"]},
	inventory: [{id: "case", custom: {name: "Case"}, bag: true, qty: 1}, {id: "knife", ref: "dagger|tst", qty: 1}],
};

async function loadFighter (page) {
	await open(page);
	await page.goto(`${PAGE}#/new`);
	await chooseCharacterFile(page, json("fighter", fighter));
	await expect(page.locator(".sheet-name")).toHaveText(fighter.name);
}

for (const [how, viewport] of [["upright", UPRIGHT], ["on its side", TURNS[0][1]]]) {
	test(`the tabs of the sheet are one line on a tablet ${how}`, async ({browser}) => {
		const {page, done} = await openPhone(browser, viewport.width, {viewport});
		await loadFighter(page);
		const tops = await page.getByRole("tab").evaluateAll(tabs => tabs.map(tab => tab.offsetTop));
		expect(new Set(tops).size, `lines of tabs: ${tops}`).toBe(1);
		// The last tab is in the window too, so that nobody has to find it with a swipe.
		await expect(page.getByRole("tab").last()).toBeInViewport({ratio: 1});
		await done();
	});
}

test("playing on a tablet with a finger only", async ({browser}) => {
	const {page, done} = await openPhone(browser, UPRIGHT.width, {viewport: UPRIGHT});
	await loadFighter(page);
	const hp = page.locator("input.hp-current").first();
	const full = Number(await hp.inputValue());
	await hp.tap();
	await hp.fill("3");
	await page.getByRole("button", {name: "Damage"}).first().tap();
	await expect(hp).toHaveValue(String(full - 3));

	await page.getByRole("tab", {name: "Spells"}).tap();
	const dialog = page.getByRole("dialog");
	await page.getByRole("button", {name: "Cast Shield Wall", exact: true}).tap();
	await dialog.getByRole("button", {name: "Cast", exact: true}).tap();
	await expect(dialog).toHaveCount(0); // this cast leaves nothing to do
	await page.getByRole("button", {name: "Cast Spark", exact: true}).tap(); // it has dice, so the dialog stays
	await expect(dialog.getByRole("button", {name: "Close"}).first()).toBeVisible();
	// A tap beside the dialog closes it, as a finger has no Escape key.
	await page.touchscreen.tap(5, UPRIGHT.height - 5);
	await expect(dialog).toHaveCount(0);

	// What is typed in a dialog stays when the tablet is turned.
	await page.getByRole("tab", {name: "Inventory"}).tap();
	await page.getByRole("button", {name: "+ Own item"}).tap();
	await dialog.getByLabel("Name", {exact: true}).fill("Lantern");
	await page.setViewportSize(TURNS[0][1]);
	await expect(dialog.getByLabel("Name", {exact: true})).toHaveValue("Lantern");
	await dialog.locator(".modal__close").tap();
	await expect(dialog).toHaveCount(0);
	await done();
});

test("a finger drags an item into a bag", async ({browser, browserName}) => {
	test.skip(...onlyChromium(browserName, "it sends the touch events of a drag"));
	const {page, done} = await openPhone(browser, UPRIGHT.width, {viewport: UPRIGHT});
	await loadFighter(page);
	await page.getByRole("tab", {name: "Inventory"}).tap();
	const row = name => page.locator(".inventory tbody tr", {has: page.getByRole("button", {name, exact: true})});
	const centre = async locator => {
		const box = await locator.boundingBox();
		return {x: box.x + box.width / 2, y: box.y + box.height / 2};
	};
	const handle = row("Dagger").locator(".inv-drag");
	await handle.scrollIntoViewIfNeeded();
	const from = await centre(handle);
	const to = await centre(row("Case"));
	const session = await page.context().newCDPSession(page);
	const touch = (type, point) => session.send("Input.dispatchTouchEvent", {type, touchPoints: point ? [point] : []});
	await touch("touchStart", from);
	for (let step = 1; step <= 10; step++) await touch("touchMove", {x: from.x + (to.x - from.x) * step / 10, y: from.y + (to.y - from.y) * step / 10});
	await expect(page.locator(".bag-drag-ghost")).toBeVisible();
	await touch("touchEnd");
	await expect(row("Dagger").locator(".inv-item__main--slot")).toHaveCount(1);
	await done();
});
