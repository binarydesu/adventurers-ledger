// The inventory: bags, the shop, packs, charges, scrolls and potions.
import {newCharacter, newState} from "../../shared/character.js";
import {expect, test} from "@playwright/test";
import {doneButton, filterButton, fixDice, flow, groupChip, importCharacter, noSideScrollNow, page, priestCharacter, saved} from "../helpers/flows.mjs";

flow({hero: true});

test("inventory: 5etools-style list with filters adds items", async () => {
	await page.getByRole("tab", {name: "Inventory"}).click();
	await page.getByRole("button", {name: "+ Add item"}).click();
	await filterButton(page.locator(".flist")).click();
	await groupChip("Rarity", "uncommon").click();
	await doneButton().click();
	await expect(page.locator(".flist__table tbody tr")).toHaveCount(1);
	await page.locator(".flist__table tbody tr", {hasText: "Cloak of Testing"}).getByRole("button", {name: "+ Add"}).click();
	await expect(page.getByRole("status").filter({hasText: "Added: Cloak of Testing"})).toBeVisible();
	await expect(page.locator("table", {has: page.locator("th", {hasText: "Qty"})})).toContainText("Cloak of Testing");
	// The summary shows the active filter. A second click in the dialog hides uncommon items instead.
	await expect(page.locator(".flist__pills")).toContainText("uncommon");
	await filterButton(page.locator(".flist")).click();
	await groupChip("Rarity", "uncommon").click();
	await doneButton().click();
	await expect(page.locator(".flist__table tbody tr", {hasText: "Cloak of Testing"})).toHaveCount(0);
	await page.locator(".flist").getByRole("button", {name: "Reset", exact: true}).click();
	await page.getByRole("tab", {name: "Main"}).click();
});

test("inventory: the money comes first, with a coin picture for each currency", async () => {
	await page.getByRole("tab", {name: "Inventory"}).click();
	const first = page.locator("[role=tabpanel] > .panel").first();
	await expect(first).toHaveAttribute("data-testid", "money-panel");
	for (const coin of ["cp", "sp", "ep", "gp", "pp"]) await expect(first.locator(`label .coin--${coin}`)).toHaveCount(1);
	// The pictures are decoration: the fields keep their names, and the amounts keep their text.
	await expect(first.locator(".coin").first()).toHaveAttribute("aria-hidden", "true");
	await expect(first.locator("label", {hasText: "GP"}).locator("input")).toHaveCount(1);
	await page.getByRole("button", {name: "+ Add item"}).click();
	await page.locator(".flist").getByRole("searchbox").fill("Longsword");
	await expect(page.locator(".flist__table tbody tr", {hasText: "Longsword"}).first().locator(".coin--gp")).toHaveCount(1);
	await page.getByRole("button", {name: "Close", exact: true}).click();
	await page.getByRole("tab", {name: "Main"}).click();
});

/** Where an item is, read from the table: "In: <bag>" or "Not in a bag". */
const bagOfRow = row => row.evaluate(tr => {
	const bag = tr.getAttribute("data-drop-bag");
	if (!bag) return "Not in a bag";
	return `In: ${tr.closest(".inventory").querySelector(`tr[data-bag-head][data-drop-bag="${bag}"] .rd__ref`)?.textContent}`;
});

/** Create an own item with a name only, through the dialog. */
async function addOwnItem (name) {
	await page.getByRole("button", {name: "+ Own item"}).click();
	const dialog = page.getByRole("dialog", {name: "New own item"});
	await dialog.getByLabel("Name", {exact: true}).fill(name);
	await dialog.getByLabel("Name", {exact: true}).press("Enter");
	await expect(dialog).toHaveCount(0);
}

/** Drag an item by its handle onto a row, or without a row onto the box "not in a bag". */
async function dragItem (row, to = null) {
	const centre = async locator => {
		const box = await locator.boundingBox();
		return [box.x + box.width / 2, box.y + box.height / 2];
	};
	const handle = row.locator(".inv-drag");
	await handle.scrollIntoViewIfNeeded();
	const [x, y] = await centre(handle);
	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x + 12, y, {steps: 3});
	await expect(page.locator(".bag-drag-ghost")).toBeVisible();
	await page.mouse.move(...await centre(to || page.locator(".bag-drag-bar")), {steps: 8});
	await page.mouse.up();
	await expect(page.locator(".bag-drag-ghost")).toHaveCount(0);
}

test("inventory: items go into bags, with the right weight, and stay when a bag goes", async () => {
	await page.getByRole("tab", {name: "Inventory"}).click();
	const table = page.locator(".inventory");
	// A row by the name of its item. The bag lists in other rows have the bag names too, so text is not enough.
	const row = name => table.locator("tbody tr", {has: page.getByRole("button", {name, exact: true})});
	const names = () => table.locator("tbody tr .rd__ref").allTextContents();
	const weight = async () => Number((await page.getByText(/^Carrying [\d.]+ \//).textContent()).match(/Carrying ([\d.]+)/)[1]);
	await expect(table.locator("tbody tr").first()).toBeVisible();
	const namesBefore = await names();
	const start = await weight();
	// Without a bag, no row has a drag handle.
	await expect(table.locator(".inv-drag")).toHaveCount(0);

	await page.getByRole("button", {name: "+ Add item"}).click();
	const search = page.locator(".flist").getByRole("searchbox");
	for (const name of ["Test Backpack", "Test Sack of Holding", "Test Orb"]) {
		await search.fill(name);
		await page.locator(".flist__table tbody tr", {hasText: name}).getByRole("button", {name: "+ Add"}).click();
	}
	await search.fill("");
	for (const name of ["Saddlebags", "Lucky pebble"]) await addOwnItem(name);
	await page.getByRole("button", {name: "Close", exact: true}).click();
	await expect.poll(weight).toBe(start + 5 + 15 + 3);

	// The data makes two bags. An own item becomes one in its dialog.
	await expect(row("Test Backpack")).toContainText("0 inside · 0 / 30 lb.");
	await expect(row("Test Backpack").getByRole("combobox")).toHaveCount(0);
	await expect(row("Saddlebags")).not.toContainText(/custom|bag$/i);
	const useAsBag = page.getByRole("dialog").getByLabel("It is a bag that holds other items");
	for (const on of [true, false, true]) {
		await row("Saddlebags").getByRole("button", {name: "Edit Saddlebags"}).click();
		await expect(useAsBag).toBeChecked({checked: !on});
		await useAsBag.setChecked(on);
		await page.getByRole("dialog").getByRole("button", {name: "Done"}).click();
		await expect(row("Saddlebags").getByRole("button", {name: "Close Saddlebags"})).toHaveCount(on ? 1 : 0);
	}
	await row("Test Backpack").getByRole("button", {name: "Edit Test Backpack"}).click();
	await expect(useAsBag).toHaveCount(0);
	await page.getByRole("dialog").getByRole("button", {name: "Done"}).click();

	// Into a bag, into another one, and out again. Items move by dragging only: no row has a list of bags.
	await expect(table.locator("select")).toHaveCount(0);
	const orbBag = () => bagOfRow(row("Test Orb"));
	// A tall window: the drags need no scrolling.
	await page.setViewportSize({width: 1280, height: 1600});
	await dragItem(row("Test Orb"), row("Test Backpack"));
	await expect(row("Test Backpack")).toContainText("1 inside · 3 / 30 lb.");
	await expect(row("Test Orb")).toHaveClass("inv-row--inside");
	const order = await names();
	expect(order.indexOf("Test Orb")).toBe(order.indexOf("Test Backpack") + 1);
	await expect.poll(weight).toBe(start + 23);
	await dragItem(row("Test Orb"), row("Test Sack of Holding"));
	await expect(row("Test Sack of Holding")).toContainText("1 inside · 3 / 500 lb., not counted");
	await expect(row("Test Backpack")).toContainText("0 inside · 0 / 30 lb.");
	await expect.poll(weight).toBe(start + 20);
	await page.getByRole("button", {name: "Close Test Sack of Holding"}).click();
	await expect(row("Test Orb")).toHaveCount(0);
	await expect.poll(weight).toBe(start + 20);
	await page.getByRole("button", {name: "Open Test Sack of Holding"}).click();
	await dragItem(row("Test Orb"));
	await expect(row("Test Orb")).not.toHaveClass("inv-row--inside");
	await expect.poll(weight).toBe(start + 23);

	await dragItem(row("Test Orb"), row("Saddlebags"));
	await dragItem(row("Lucky pebble"), row("Test Backpack"));
	await saved();
	await page.reload();
	await page.getByRole("tab", {name: "Inventory"}).click();
	await expect(row("Saddlebags")).toContainText("1 inside · 3 lb.");
	await expect.poll(orbBag).toBe("In: Saddlebags");

	// The bags fit a wide screen and a phone, with nothing to scroll sideways.
	for (const [width, height] of [[1500, 1000], [390, 844]]) {
		await page.setViewportSize({width, height});
		await expect(row("Test Orb")).toBeVisible();
		const outside = await table.evaluate(el => {
			const box = el.closest(".panel").getBoundingClientRect();
			const controls = [...el.querySelectorAll("select, input, button")].map(c => c.getBoundingClientRect().right);
			return {page: document.documentElement.scrollWidth - window.innerWidth, controls: Math.round(Math.max(...controls) - box.right), table: Math.round(box.width - el.getBoundingClientRect().width)};
		});
		expect(outside.page, `${width} px: sideways scroll`).toBeLessThanOrEqual(1);
		expect(outside.controls, `${width} px: control outside the box`).toBeLessThanOrEqual(0);
		expect(outside.table, `${width} px: the row lines reach the sides`).toBeLessThanOrEqual(24);
		await table.locator("xpath=ancestor::div[contains(@class, 'panel')][1]").screenshot({path: `test-results/bags-${width}.png`});
	}
	await page.setViewportSize({width: 1280, height: 720});

	// A bag that goes leaves its contents behind.
	await row("Saddlebags").getByRole("button", {name: "Remove"}).click();
	await expect(row("Saddlebags")).toHaveCount(0);
	await expect(row("Test Orb")).toHaveCount(1);
	await expect.poll(orbBag).toBe("Not in a bag");
	for (const name of ["Test Backpack", "Test Sack of Holding", "Test Orb", "Lucky pebble"]) await row(name).getByRole("button", {name: "Remove"}).click();
	await expect.poll(names).toEqual(namesBefore);
	await expect.poll(weight).toBe(start);
	await saved();
	await page.getByRole("tab", {name: "Main"}).click();
});

test("inventory: a pointer drag moves items into a bag and out again, and a bag shows load and limit", async () => {
	await page.getByRole("tab", {name: "Inventory"}).click();
	const table = page.locator(".inventory");
	const row = name => table.locator("tbody tr", {has: page.getByRole("button", {name, exact: true})});
	const names = () => table.locator("tbody tr .rd__ref").allTextContents();
	await expect(table.locator("tbody tr").first()).toBeVisible();
	const namesBefore = await names();
	const added = ["Test Backpack", "Test Sack of Holding", "Test Wand", "Test Orb"];
	await page.getByRole("button", {name: "+ Add item"}).click();
	const search = page.locator(".flist").getByRole("searchbox");
	for (const name of added) {
		await search.fill(name);
		await page.locator(".flist__table tbody tr", {hasText: name}).first().getByRole("button", {name: "+ Add"}).click();
	}
	await search.fill("");
	await page.getByRole("button", {name: "Close", exact: true}).click();

	// A bag shows its load and its limit. A bag has no handle, each other item has one.
	await expect(row("Test Backpack")).toContainText("0 inside · 0 / 30 lb.");
	await expect(row("Test Sack of Holding")).toContainText("0 inside · 0 / 500 lb., not counted");
	await expect(row("Test Backpack").locator(".inv-drag")).toHaveCount(0);
	await expect(row("Test Orb").locator(".inv-drag")).toHaveCount(1);

	const ghost = page.locator(".bag-drag-ghost");
	const noBag = page.locator(".bag-drag-bar");
	const placeOf = name => bagOfRow(row(name));
	const centre = async locator => {
		const box = await locator.boundingBox();
		return [box.x + box.width / 2, box.y + box.height / 2];
	};
	/** Press on the handle of an item and move the pointer a little, so that the drag starts. */
	const pickUp = async name => {
		const handle = row(name).locator(".inv-drag");
		await handle.scrollIntoViewIfNeeded();
		const [x, y] = await centre(handle);
		await page.mouse.move(x, y);
		await page.mouse.down();
		await page.mouse.move(x + 12, y, {steps: 3});
		await expect(ghost).toContainText(name);
	};
	const moveOver = async locator => page.mouse.move(...await centre(locator), {steps: 8});
	// A tall window: the drags need no scrolling. Scrolling has its own check below.
	await page.setViewportSize({width: 1280, height: 1600});

	// Into a bag. The bags are marked as targets, and the ghost names the target.
	await pickUp("Test Orb");
	await expect(row("Test Backpack")).toHaveAttribute("data-drop", "valid");
	await expect(row("Test Sack of Holding")).toHaveAttribute("data-drop", "valid");
	await expect(noBag).toHaveCount(0); // The item is in no bag.
	await moveOver(row("Test Backpack"));
	await expect(row("Test Backpack")).toHaveAttribute("data-drop", "over");
	await expect(ghost).toContainText("→ In: Test Backpack");
	expect(await page.evaluate(() => String(window.getSelection())), "a drag marks no text").toBe("");
	await page.mouse.up();
	await expect(ghost).toHaveCount(0);
	await expect(table.locator("[data-drop]")).toHaveCount(0);
	await expect(row("Test Orb")).toHaveClass("inv-row--inside");
	await expect(row("Test Backpack")).toContainText("1 inside · 3 / 30 lb.");
	await expect.poll(() => placeOf("Test Orb")).toBe("In: Test Backpack");

	// Its own bag is no target. A release there changes nothing.
	await pickUp("Test Orb");
	await expect(row("Test Backpack")).not.toHaveAttribute("data-drop", /./);
	await moveOver(row("Test Backpack"));
	await expect(ghost).not.toContainText("→");
	await page.mouse.up();
	await expect.poll(() => placeOf("Test Orb")).toBe("In: Test Backpack");

	// From one bag into another one.
	await pickUp("Test Orb");
	await moveOver(row("Test Sack of Holding"));
	await page.mouse.up();
	await expect(row("Test Sack of Holding")).toContainText("1 inside · 3 / 500 lb., not counted");
	await expect(row("Test Backpack")).toContainText("0 inside · 0 / 30 lb.");

	// Marked text on the page does not take part: the browser would drag the text in place of the item.
	await page.evaluate(() => window.getSelection().selectAllChildren(document.body));
	const gap = await row("Test Orb").locator(".inv-cell").boundingBox();
	await page.mouse.move(gap.x + gap.width - 12, gap.y + gap.height / 2);
	await page.mouse.down();
	await moveOver(row("Test Backpack"));
	await expect(ghost).toContainText("→ In: Test Backpack");
	await page.mouse.up();
	await expect(row("Test Backpack")).toContainText("1 inside");
	expect(await page.evaluate(() => String(window.getSelection()))).toBe("");
	await pickUp("Test Orb");
	await moveOver(row("Test Sack of Holding"));
	await page.mouse.up();

	// Escape stops the drag without a change.
	await pickUp("Test Orb");
	await moveOver(row("Test Backpack"));
	await page.keyboard.press("Escape");
	await expect(ghost).toHaveCount(0);
	await expect(table.locator("[data-drop]")).toHaveCount(0);
	await page.mouse.up();
	await expect.poll(() => placeOf("Test Orb")).toBe("In: Test Sack of Holding");

	// Out of the bag, to the target at the bottom of the window.
	await pickUp("Test Orb");
	await expect(noBag).toContainText("Drop here: not in a bag");
	await moveOver(noBag);
	await expect(noBag).toHaveAttribute("data-drop", "over");
	await expect(ghost).toContainText("→ Not in a bag");
	await page.mouse.up();
	await expect(noBag).toHaveCount(0);
	await expect(row("Test Orb")).not.toHaveClass("inv-row--inside");
	await expect.poll(() => placeOf("Test Orb")).toBe("Not in a bag");

	// More than the limit: text and a symbol say so, and the item stays in the bag. 31 wands weigh 31 lb.
	const wands = row("Test Wand").getByLabel("Quantity of Test Wand");
	await wands.fill("31");
	await wands.press("Enter");
	await pickUp("Test Wand");
	await expect(ghost).toContainText("Test Wand × 31");
	await moveOver(row("Test Backpack"));
	await page.mouse.up();
	await expect(row("Test Backpack")).toContainText("1 inside · 31 / 30 lb. ⚠ Over the limit");
	await expect(row("Test Sack of Holding")).not.toContainText("Over the limit");
	// A drop on a loose row also takes an item out of its bag.
	await pickUp("Test Wand");
	await moveOver(row("Test Orb"));
	await expect(noBag).toHaveAttribute("data-drop", "over");
	await page.mouse.up();
	await expect.poll(() => placeOf("Test Wand")).toBe("Not in a bag");
	await expect(row("Test Backpack")).not.toContainText("Over the limit");

	// The box at the bottom hides no row for good. At the end of the page, the whole list is above it.
	await pickUp("Test Wand");
	await moveOver(row("Test Backpack"));
	await page.mouse.up();
	// On a phone, the list is the end of the page.
	await page.setViewportSize({width: 390, height: 600});
	await pickUp("Test Wand");
	await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
	const lastRow = await table.locator("tbody tr").last().boundingBox();
	expect(lastRow.y + lastRow.height).toBeLessThanOrEqual((await noBag.boundingBox()).y);
	await page.keyboard.press("Escape");
	await page.mouse.up();
	await page.setViewportSize({width: 1280, height: 1600});
	await pickUp("Test Wand");
	await moveOver(noBag);
	await page.mouse.up();

	// Near the edge of a low window, the page scrolls by itself.
	await page.setViewportSize({width: 1280, height: 420});
	await pickUp("Test Orb");
	await page.evaluate(() => window.scrollTo(0, 0));
	await page.mouse.move(600, 200, {steps: 4});
	await page.mouse.move(600, 412, {steps: 8});
	await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(60);
	await page.keyboard.press("Escape");
	await page.mouse.up();
	await expect.poll(() => placeOf("Test Orb")).toBe("Not in a bag");

	// Touch, on a phone. These are real touch events of the browser, so that "touch-action" counts.
	await page.setViewportSize({width: 390, height: 1400});
	const cdp = await page.context().newCDPSession(page);
	const touch = (type, point) => cdp.send("Input.dispatchTouchEvent", {type, touchPoints: point ? [{x: point[0], y: point[1]}] : []});
	const slide = async (a, b) => {
		for (let i = 1; i <= 8; ++i) await touch("touchMove", [a[0] + (b[0] - a[0]) * i / 8, a[1] + (b[1] - a[1]) * i / 8]);
	};
	const touchDrag = async (name, target, end) => {
		await row(name).locator(".inv-drag").scrollIntoViewIfNeeded();
		const a = await centre(row(name).locator(".inv-drag"));
		await touch("touchStart", a);
		await slide(a, [a[0] + 20, a[1]]);
		await expect(ghost).toContainText(name);
		await slide([a[0] + 20, a[1]], await centre(target));
		await expect(ghost).toContainText("→ In: Test Backpack");
		await touch(end);
		await expect(ghost).toHaveCount(0);
	};
	// A touch that the browser cancels changes nothing.
	await touchDrag("Test Orb", row("Test Backpack"), "touchCancel");
	await expect.poll(() => placeOf("Test Orb")).toBe("Not in a bag");
	await touchDrag("Test Orb", row("Test Backpack"), "touchEnd");
	await expect.poll(() => placeOf("Test Orb")).toBe("In: Test Backpack");
	await cdp.detach();
	const longName = "A very long name of an heirloom that cannot fit on one line of a phone";
	await page.getByRole("button", {name: "+ Add item"}).click();
	await addOwnItem(longName);
	await page.getByRole("button", {name: "Close", exact: true}).click();
	const grip = await row(longName).locator(".inv-drag").boundingBox();
	const text = await row(longName).getByRole("button", {name: longName, exact: true}).boundingBox();
	expect(grip.x + grip.width, "the name is beside the handle").toBeLessThanOrEqual(text.x + 1);
	expect(Math.abs(grip.y + grip.height / 2 - (text.y + 10)), "the handle is beside the first line of the name").toBeLessThanOrEqual(8);
	await expect(row(longName).getByRole("button", {name: longName, exact: true})).toHaveCSS("text-align", "left");
	await row(longName).getByRole("button", {name: "Remove"}).click();
	expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), "390 px: sideways scroll").toBeLessThanOrEqual(1);
	await page.setViewportSize({width: 1280, height: 720});

	// The drag saves like the list does.
	await saved();
	await page.reload();
	await page.getByRole("tab", {name: "Inventory"}).click();
	await expect.poll(() => placeOf("Test Orb")).toBe("In: Test Backpack");

	for (const name of added) await row(name).getByRole("button", {name: "Remove"}).click();
	await expect.poll(names).toEqual(namesBefore);
	await saved();
	await page.getByRole("tab", {name: "Main"}).click();
});

test("shop: buy with the character's coins, and return for the full price", async () => {
	// The shop is only in the character editor. The Inventory tab keeps "Add item".
	const sheet = page.url();
	await page.getByRole("tab", {name: "Inventory"}).click();
	await expect(page.getByRole("button", {name: "+ Add item"})).toBeVisible();
	await expect(page.getByRole("button", {name: "Open the shop"})).toHaveCount(0);
	await page.goto(`/#/c/${new URL(sheet).hash.split("/")[2]}/build/equipment`);
	await page.getByRole("button", {name: "Open the shop"}).click();
	const shop = page.locator(".shop");
	const money = shop.getByTestId("shop-money");
	const field = coin => shop.getByLabel(`Coins: ${coin}`);
	const before = {};
	for (const coin of ["CP", "SP", "EP", "GP", "PP"]) {
		before[coin] = await field(coin).inputValue();
		await field(coin).fill(coin === "GP" ? "20" : "0");
	}
	await expect(money).toHaveText("20 gp");
	const row = name => shop.locator(".flist__table tbody tr", {has: page.locator(".flist__name", {hasText: new RegExp(`^${name}$`)})});
	const buyIn = name => row(name).getByRole("button", {name: "Buy", exact: true});
	await expect(buyIn("Chain Mail")).toBeDisabled();
	// Magic items stay out until the player asks for them.
	await expect(row("Cloak of Testing")).toHaveCount(0);
	// The filters have the groups of the data: here a martial weapon with a property, by its full name.
	await shop.getByRole("button", {name: "Filter", exact: true}).click();
	const filters = page.getByRole("dialog");
	await filters.locator("[data-group=weapon]").getByRole("button", {name: "Martial"}).click();
	await filters.locator("[data-group=property]").getByRole("button", {name: "Versatile"}).click();
	await filters.getByRole("button", {name: /^Show results/}).click();
	await expect(shop.locator(".flist__name")).toHaveText(["Longsword"]);
	await shop.getByRole("button", {name: "Reset", exact: true}).click();
	// The price stands above the list: a button for the own money, a field for an exact price, and a track with two handles.
	const price = side => shop.getByRole("spinbutton", {name: `Price: ${side}`});
	await expect(row("Chain Mail")).toHaveCount(1);
	await shop.getByRole("button", {name: "Up to my money"}).click();
	await expect(price("To")).toHaveValue("20");
	await expect(row("Chain Mail")).toHaveCount(0);
	await expect(row("Longsword")).toHaveCount(1);
	await price("From").fill("15");
	await expect(row("Dagger")).toHaveCount(0);
	await expect(row("Longsword")).toHaveCount(1);
	await expect(shop.getByRole("button", {name: "Filter (1)"})).toBeVisible();
	await price("From").fill("");
	// The keyboard moves a handle to the next price of the list. At the end the side is open again.
	await shop.getByRole("slider", {name: "Price: To"}).focus();
	await page.keyboard.press("End");
	await expect(price("To")).toHaveValue("");
	await expect(row("Chain Mail")).toHaveCount(1);
	await page.keyboard.press("ArrowLeft");
	await expect(price("To")).not.toHaveValue("");
	await page.keyboard.press("End");
	// The mouse drags the nearer handle, also from beside it. The two handles do not pass each other.
	const track = await shop.locator(".frange__slider").boundingBox();
	const at = part => [track.x + track.width * part, track.y + track.height / 2];
	await page.mouse.move(...at(0.9));
	await page.mouse.down();
	await page.mouse.move(...at(0.5), {steps: 4});
	await page.mouse.up();
	const most = Number(await price("To").inputValue());
	expect(most).toBeGreaterThan(0);
	await page.mouse.move(...at(0.05));
	await page.mouse.down();
	await page.mouse.move(...at(1), {steps: 4});
	await page.mouse.up();
	await expect(price("From")).toHaveValue(String(most));
	await shop.getByRole("button", {name: "Reset", exact: true}).click();
	await buyIn("Longsword").click();
	await expect(money).toHaveText("5 gp");
	await expect(buyIn("Longsword")).toBeDisabled();
	await buyIn("Dagger").click();
	await buyIn("Dagger").click();
	await expect(money).toHaveText("1 gp");
	const bought = shop.locator(".shop__bought");
	await expect(bought.locator("tr", {hasText: "Dagger"}).locator("td").nth(1)).toHaveText("2");
	for (const name of ["Dagger", "Longsword", "Dagger"]) await bought.getByRole("button", {name: `Return one: ${name}`}).click();
	await expect(money).toHaveText("20 gp");
	await expect(bought).toHaveCount(0);
	for (const [coin, value] of Object.entries(before)) await field(coin).fill(value);
	await page.getByRole("button", {name: "Close the shop"}).click();
	await saved();
	await page.goto(sheet);
	await page.getByRole("tab", {name: "Main"}).click();
});

test("item charges: each item has a counter, a new day gives charges back, and a spell of an item spends them", async () => {
	const base = priestCharacter("Charge Bearer");
	await importCharacter({...base, inventory: [
		{id: "wand", ref: "wand of test sparks|tst", qty: 1, equipped: true, attuned: true},
		{id: "lamp", ref: "lamp of test light|tst", qty: 1},
		{id: "pack", ref: "test backpack|tst", qty: 1},
	]});
	const dialog = page.getByRole("dialog");
	await page.getByRole("tab", {name: "Inventory"}).click();
	const row = name => page.locator(".inv-table tbody tr").filter({has: page.locator(".rd__ref", {hasText: new RegExp(`^${name}$`)})});
	const wand = row("Wand of Test Sparks");
	await expect(wand.locator(".inv-charges")).toContainText("Charges: 7 of 7");

	// A cast from the wand spends its charges.
	await page.getByRole("tab", {name: "Spells"}).click();
	await page.getByRole("button", {name: "Cast Fireflies", exact: true}).click();
	await expect(dialog.getByLabel(/Wand of Test Sparks: uses 3 \(7 of 7 left\)/)).toBeChecked();
	await dialog.getByRole("button", {name: "Cast", exact: true}).click();
	await expect(dialog).toHaveCount(0); // the cast leaves nothing to do
	await page.getByRole("tab", {name: "Inventory"}).click();
	await expect(wand.locator(".inv-charges")).toContainText("Charges: 4 of 7");

	// The spent charges stay with the item in a bag.
	const lamp = row("Lamp of Test Light");
	await lamp.getByRole("button", {name: "Charges of Lamp of Test Light 3"}).click();
	await expect(lamp.locator(".inv-charges")).toContainText("Charges: 2 of 5");
	await dragItem(lamp, row("Test Backpack"));
	await expect(lamp).toHaveAttribute("data-drop-bag", "pack");
	await expect(lamp.locator(".inv-charges")).toContainText("Charges: 2 of 5");

	// The resource box has the same counters. A short rest does not change an item that recharges at dawn.
	await page.getByRole("tab", {name: "Main"}).click();
	const resources = page.locator(".panel", {has: page.locator(".panel__title", {hasText: "Resources"})});
	await expect(resources.locator("li", {hasText: "Wand of Test Sparks"})).toContainText("(New day: +1d4+1)");
	await expect(resources.locator("li", {hasText: "Lamp of Test Light"})).toContainText("(New day: +2)");
	await page.getByRole("button", {name: "Short rest", exact: true}).click();
	await expect(dialog.getByTestId("rest-changes")).not.toContainText("Wand of Test Sparks");
	await expect(dialog.getByLabel(/A new day starts/)).toHaveCount(0);
	await dialog.getByRole("button", {name: "Cancel"}).click();

	// A long rest starts a new day unless the player says otherwise.
	await page.getByRole("button", {name: "Long rest", exact: true}).click();
	const changes = dialog.getByTestId("rest-changes");
	await expect(changes).toContainText("Wand of Test Sparks: gets back 1d4+1 charges (4 of 7 left now)");
	await expect(changes).toContainText("Lamp of Test Light: 2 → 4 left");
	await dialog.getByLabel(/A new day starts/).uncheck();
	await expect(changes).not.toContainText("Lamp of Test Light");
	await expect(changes).not.toContainText("Wand of Test Sparks");
	await dialog.getByLabel(/A new day starts/).check();
	await dialog.getByRole("button", {name: "Take long rest"}).click();
	await expect(dialog).toHaveCount(0);
	await page.getByRole("tab", {name: "Inventory"}).click();
	await expect(lamp.locator(".inv-charges")).toContainText("Charges: 4 of 5");
	// 1d4+1 gives 2 to 5 charges back, so 6 or 7 are there.
	await expect(wand.locator(".inv-charges")).toContainText(/Charges: [67] of 7/);
	await page.setViewportSize({width: 390, height: 844});
	await noSideScrollNow();
	await page.setViewportSize({width: 1280, height: 720});
});

test("item charges: with two equal wands, the player chooses which one pays", async () => {
	const base = priestCharacter("Two Wands");
	const wand = id => ({id, ref: "wand of test sparks|tst", qty: 1, equipped: true, attuned: true});
	await importCharacter({...base, inventory: [wand("a"), wand("b")]});
	const dialog = page.getByRole("dialog");
	const choice = n => dialog.getByLabel(new RegExp(`Wand of Test Sparks \\(${n}\\): uses 3`));
	const cast = page.getByRole("button", {name: "Cast Fireflies", exact: true});
	await expect(cast).toHaveCount(1);
	await cast.click();
	await expect(choice(1)).toBeChecked();
	await choice(2).check();
	await dialog.getByRole("button", {name: "Cast", exact: true}).click();
	await expect(page.locator(".toast").last()).toContainText("Wand of Test Sparks (2)");
	await expect(dialog).toHaveCount(0);

	// A row of a spell in the Actions box has a named counter for each wand. A spell without a value is a button with the uses.
	await page.getByRole("tab", {name: "Main"}).click();
	await expect(page.locator(".actions-panel .chip", {hasText: "Fireflies"})).toHaveText("Fireflies 3rd level · 7/7 · 4/7");
	const uses = page.locator(".actions-panel .action-cols__row", {hasText: "Spark"}).locator(".action-use");
	await expect(uses).toHaveCount(2);
	await expect(uses.nth(0)).toContainText("Wand of Test Sparks (1)");
	await expect(uses.nth(0).locator('.pip[aria-pressed="true"]')).toHaveCount(0);
	await expect(uses.nth(1)).toContainText("Wand of Test Sparks (2)");
	await expect(uses.nth(1).locator('.pip[aria-pressed="true"]')).toHaveCount(3);
	await page.setViewportSize({width: 390, height: 844});
	await noSideScrollNow();
	await page.setViewportSize({width: 1280, height: 720});
});

test("inventory: packs unpack, items get own names, and own items have text and weight", async () => {
	await importCharacter({...priestCharacter("Pack Mule"), inventory: [
		{id: "pack", ref: "test pack|tst", qty: 1},
		{id: "sword", ref: "longsword|tst", qty: 1, equipped: true},
	]});
	await page.getByRole("tab", {name: "Inventory"}).click();
	const table = page.locator(".inventory");
	const row = name => table.locator("tbody tr").filter({has: page.locator(".rd__ref", {hasText: new RegExp(`^${name}$`)})});
	await row("Test Pack").getByRole("button", {name: "Unpack Test Pack"}).click();
	await expect(row("Test Pack")).toHaveCount(0);
	await expect(row("Test Backpack")).toContainText("0 inside · 0 / 30 lb.");
	await expect(row("Dagger").getByLabel("Quantity of Dagger")).toHaveValue("3");
	await expect(row("Ten feet of string")).toHaveAttribute("data-drop-bag", "");
	// A new pack comes unpacked.
	await page.getByRole("button", {name: "+ Add item"}).click();
	await page.locator(".flist").getByRole("searchbox").fill("Test Pack");
	await page.locator(".flist__table tbody tr", {hasText: "Test Pack"}).getByRole("button", {name: "+ Add"}).click();
	await expect(row("Test Pack")).toHaveCount(0);
	// Two bags with one name get a number.
	await expect(table.getByRole("button", {name: /^Test Backpack/})).toHaveCount(2);
	await page.locator(".panel__head").getByRole("button", {name: "Close", exact: true}).click();
	await expect(row("Ten feet of string")).toHaveCount(2);
	for (const name of ["Dagger", "Ten feet of string"]) await row(name).last().getByRole("button", {name: "Remove"}).click();
	await table.locator("tbody tr", {has: page.getByRole("button", {name: "Test Backpack (2)", exact: true})}).getByRole("button", {name: "Remove"}).click();
	await expect(row("Test Backpack")).toHaveCount(1);

	// An own name, note and weight for an item of the data. The attack carries the name, and its numbers stay.
	const dialog = page.getByRole("dialog");
	await row("Longsword").getByRole("button", {name: "Edit Longsword"}).click();
	await expect(dialog).toContainText("The rules of this item stay as your data has them.");
	await dialog.getByLabel(/^Name/).fill("Grandma's blade");
	await dialog.getByLabel("Note").fill("Sharp, with a chipped hilt.");
	await dialog.getByLabel(/^Weight/).fill("one");
	await expect(dialog).toContainText("Not saved: Correct the marked field.");
	await dialog.getByLabel(/^Weight/).fill("4,5");
	await dialog.getByRole("button", {name: "Done"}).click();
	await expect(row("Grandma's blade")).toContainText("Longsword");
	await expect(row("Grandma's blade").locator(".inv-item__note")).toHaveText("Sharp, with a chipped hilt.");
	await page.getByRole("tab", {name: "Main"}).click();
	await expect(page.locator(".actions-panel")).toContainText("Grandma's blade");
	await page.getByRole("tab", {name: "Inventory"}).click();
	// Empty fields give back what the data has.
	await row("Grandma's blade").getByRole("button", {name: "Edit Grandma's blade"}).click();
	await dialog.getByLabel(/^Name/).fill("");
	await dialog.getByLabel("Note").fill("");
	await dialog.getByLabel(/^Weight/).fill("");
	await dialog.getByRole("button", {name: "Done"}).click();
	await expect(row("Longsword")).toHaveCount(1);
	await expect(row("Longsword").locator(".inv-item__note")).toHaveCount(0);

	// An own item with a description, a weight and a quantity, which can be changed later.
	await page.getByRole("button", {name: "+ Own item"}).click();
	await dialog.getByLabel("Name", {exact: true}).fill("Lucky coin");
	await dialog.getByLabel("Description").fill("From a friend.");
	await dialog.getByLabel(/^Weight/).fill("0.5");
	await dialog.getByLabel("Quantity").fill("4");
	await dialog.getByRole("button", {name: "Add item"}).click();
	await expect(row("Lucky coin").getByLabel("Quantity of Lucky coin")).toHaveValue("4");
	await row("Lucky coin").locator(".rd__ref").click();
	await expect(dialog).toContainText("From a friend.");
	await dialog.locator(".modal__close").click();
	await row("Lucky coin").getByRole("button", {name: "Edit Lucky coin"}).click();
	await expect(dialog.getByLabel("Description")).toHaveValue("From a friend.");
	await dialog.getByLabel("Name", {exact: true}).fill("Unlucky coin");
	await dialog.getByRole("button", {name: "Done"}).click();
	await expect(row("Unlucky coin")).toHaveCount(1);

	// A mouse drags the whole row, here by the name. A click on the name still opens the item.
	const centre = async locator => {
		const box = await locator.boundingBox();
		return [box.x + box.width / 2, box.y + box.height / 2];
	};
	await page.setViewportSize({width: 1280, height: 1600});
	const coin = row("Unlucky coin");
	const [x, y] = await centre(coin.locator(".rd__ref"));
	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x + 12, y, {steps: 3});
	await expect(page.locator(".bag-drag-ghost")).toContainText("Unlucky coin");
	await page.mouse.move(...await centre(row("Test Backpack")), {steps: 8});
	await page.mouse.up();
	await expect(coin).toHaveAttribute("data-drop-bag", /.+/);
	await expect(dialog).toHaveCount(0);
	await coin.locator(".rd__ref").click();
	await expect(dialog).toHaveCount(1);
	await dialog.locator(".modal__close").click();

	// A finger: a swipe over a row starts no drag. A short rest on the row does.
	// An open dice log of an earlier roll would lie over the rows of a narrow window.
	const dice = page.locator(".dice-panel");
	if (await dice.count()) await dice.getByRole("button", {name: "Close"}).click();
	await expect(dice).toHaveCount(0);
	await page.setViewportSize({width: 390, height: 844});
	await noSideScrollNow();
	const cdp = await page.context().newCDPSession(page);
	await cdp.send("Emulation.setTouchEmulationEnabled", {enabled: true});
	const touch = (type, at) => cdp.send("Input.dispatchTouchEvent", {type, touchPoints: at ? [{x: at[0], y: at[1]}] : []});
	const sword = row("Longsword");
	await sword.scrollIntoViewIfNeeded();
	let from = await centre(sword.locator(".inv-cell"));
	await touch("touchStart", from);
	await touch("touchMove", [from[0], from[1] - 60]);
	await page.waitForTimeout(500);
	await expect(page.locator(".bag-drag-ghost")).toHaveCount(0);
	await touch("touchEnd");
	await sword.scrollIntoViewIfNeeded();
	from = await centre(sword.locator(".inv-cell"));
	await touch("touchStart", from);
	await expect(page.locator(".bag-drag-ghost")).toContainText("Longsword");
	const to = await centre(row("Test Backpack").locator(".inv-cell"));
	for (let step = 1; step <= 6; step++) await touch("touchMove", [from[0] + (to[0] - from[0]) * step / 6, from[1] + (to[1] - from[1]) * step / 6]);
	await touch("touchEnd");
	await expect(sword).toHaveAttribute("data-drop-bag", /.+/);
	await expect(dialog).toHaveCount(0);
	await cdp.send("Emulation.setTouchEmulationEnabled", {enabled: false});
	await page.setViewportSize({width: 1280, height: 720});
});

/** A level 3 wizard with spell scrolls. The numbers of the test scrolls make some rolls certain. */
function scrollReader () {
	const scroll = (id, level, spell, extra = {}) => ({id, ref: `test scroll (level ${level})|tst`, qty: 1, ...(spell ? {spell} : {}), ...extra});
	return {
		...newCharacter({ruleset: "2024", name: "Scroll Reader"}),
		species: {key: "testling|tst"},
		abilities: {method: "manual", base: {str: 8, dex: 14, con: 14, int: 16, wis: 12, cha: 10}},
		levels: [1, 2, 3].map(() => ({class: "wizard|tst", hp: null})),
		choices: {"L1:class:skill:0": ["arcana", "history"]},
		pools: {"spells:wizard|tst:book": ["shield wall|tst"], "spells:wizard|tst:prepared": ["shield wall|tst"]},
		currency: {cp: 0, sp: 0, ep: 0, gp: 60, pp: 0},
		inventory: [
			{id: "knife", ref: "dagger|tst", qty: 1},
			{id: "case", custom: {name: "Scroll case"}, bag: true, qty: 1},
			scroll("blank", 1, null, {qty: 2}),
			scroll("high", 3, "fireflies|tst", {container: "case"}),
			scroll("blur", 2, "blur test|tst"),
			scroll("holy", 1, "mend wounds|tst"),
		],
	};
}

const scrollRow = text => page.locator(".inv-table tbody tr").filter({hasText: text});

/** The x positions of the cells of all rows for each table (the loose items, and each bag), and of the names and of the lines of the scrolls below them. */
const measureScrollRows = () => page.evaluate(() => {
	const x = el => Math.round(el.getBoundingClientRect().x * 10) / 10;
	const tables = [...document.querySelectorAll(".inv-table")];
	return {
		tables: tables.map(table => [...table.tBodies[0].rows].filter(row => row.cells.length === 5).map(row => [...row.cells].map(x).join())),
		lines: [...document.querySelectorAll(".inv-scroll")].map(line => {
			const main = line.parentElement;
			return x(line) - x(main.querySelector(":scope > .rd__ref"));
		}),
	};
});

test.describe("spell scrolls", () => {
	test.describe.configure({mode: "serial"});

	test("spell scrolls: choose the spell of a scroll, and see whether the character can read it", async () => {
		await importCharacter(scrollReader());
		await page.getByRole("tab", {name: "Inventory"}).click();
		const high = scrollRow("Fireflies");
		await expect(high.locator(".inv-scroll .pill")).toHaveText("Ability check: INT DC 30");
		await expect(high.locator(".inv-scroll")).toContainText("Save DC 16 · Attack +8");
		const holy = scrollRow("Mend Wounds");
		await expect(holy.locator(".inv-scroll .pill")).toHaveText("Unreadable");
		await expect(holy.getByRole("button", {name: /^(Use|Copy)/})).toHaveCount(0);
		await expect(scrollRow("Blur Test").locator(".inv-scroll .pill")).toHaveText("Readable");

		const blank = scrollRow("No spell chosen");
		await expect(blank).toHaveCount(1);
		await expect(blank.getByRole("button", {name: /^Use/})).toHaveCount(0);
		await blank.getByRole("button", {name: "Choose spell: Test Scroll (Level 1)"}).click();
		const picker = page.getByRole("dialog", {name: "Spell on the scroll: Test Scroll (Level 1)"});
		const listed = name => picker.locator(".flist__table tbody tr").filter({has: page.locator(".flist__name", {hasText: new RegExp(`^${name}$`)})});
		await expect(listed("Bolt")).toHaveCount(1);
		// Only spells of the level of the scroll, also those of other classes.
		await expect(listed("Mend Wounds")).toHaveCount(1);
		for (const name of ["Fireflies", "Burst", "Spark"]) await expect(listed(name)).toHaveCount(0);
		await picker.getByRole("searchbox").fill("bol");
		await expect(picker.locator(".flist__table tbody tr")).toHaveCount(1);
		await listed("Bolt").getByRole("button", {name: "Choose"}).click();
		await expect(picker).toHaveCount(0);
		const bolt = scrollRow("Bolt");
		await expect(bolt.locator(".inv-scroll .pill")).toHaveText("Readable");
		await expect(bolt.locator(".inv-scroll")).toContainText("Save DC 12 · Attack +4");
		await expect(bolt.getByRole("button", {name: "Use scroll: Bolt"})).toBeVisible();
		await expect(bolt.getByRole("button", {name: "Copy into spellbook: Bolt"})).toBeVisible();

		// The lines do not move a column, and they start below the name. On a phone nothing scrolls sideways.
		for (const width of [1280, 390]) {
			await page.setViewportSize({width, height: 844});
			const measured = await measureScrollRows();
			expect(measured.tables).toHaveLength(2);
			for (const rows of measured.tables) expect(new Set(rows).size, `columns at ${width}`).toBe(1);
			expect(measured.lines).toHaveLength(4);
			expect(measured.lines.every(d => Math.abs(d) <= 0.5), `lines at ${width}: ${measured.lines}`).toBe(true);
			await noSideScrollNow();
		}
		await page.setViewportSize({width: 1280, height: 720});
	});

	test("spell scrolls: a failed check loses the scroll, and a spell with concentration starts it", async () => {
		await page.getByRole("button", {name: "Use scroll: Fireflies"}).click();
		const dialog = page.getByRole("dialog", {name: "Use scroll: Fireflies"});
		await expect(dialog).toContainText("ability check with Intelligence (+3) against DC 30");
		// The buttons stay in view in a low window.
		await page.setViewportSize({width: 390, height: 420});
		for (const name of ["Cancel", "Roll and use scroll"]) await expect(dialog.getByRole("button", {name, exact: true})).toBeInViewport();
		await noSideScrollNow();
		await page.setViewportSize({width: 1280, height: 720});
		await dialog.getByRole("button", {name: "Cancel"}).click();
		await expect(scrollRow("Fireflies")).toHaveCount(1);

		await page.getByRole("button", {name: "Use scroll: Fireflies"}).click();
		await dialog.getByRole("button", {name: "Roll and use scroll"}).click();
		await expect(dialog.getByRole("status")).toContainText(/You rolled \d+ against DC 30: failure\./);
		await expect(dialog.getByRole("status")).toContainText("It disappeared from the scroll with no other effect.");
		await dialog.getByRole("button", {name: "Close", exact: true}).last().click();
		await expect(dialog).toHaveCount(0);
		await expect(scrollRow("Fireflies")).toHaveCount(0);
		await expect(page.getByText("Scroll: Fireflies (check, DC 30)").first()).toBeAttached();

		await page.getByRole("button", {name: "Use scroll: Blur Test"}).click();
		const blur = page.getByRole("dialog", {name: "Use scroll: Blur Test"});
		await expect(blur).toContainText("the sheet starts your concentration");
		await blur.getByRole("button", {name: "Use scroll", exact: true}).click();
		await expect(blur.getByRole("status")).toContainText("You now concentrate on Blur Test.");
		await blur.getByRole("button", {name: "Close", exact: true}).last().click();
		await expect(scrollRow("Blur Test")).toHaveCount(0);
		await page.getByRole("tab", {name: "Spells"}).click();
		await expect(page.getByTestId("concentration-banner")).toContainText("Blur Test");
	});

	test("spell scrolls: a wizard copies a scroll into the spellbook and pays for it", async () => {
		await page.getByRole("tab", {name: "Inventory"}).click();
		await page.getByRole("button", {name: "Copy into spellbook: Bolt"}).click();
		const dialog = page.getByRole("dialog", {name: "Copy into spellbook: Bolt"});
		await expect(dialog.locator(".scroll-dialog__facts dd")).toHaveText(["2 h", "50 gp (you have 60 gp)", "Intelligence (Arcana) +5 against DC 2"]);
		await expect(dialog).toContainText("The scroll is destroyed, whether the check succeeds or fails.");
		await dialog.getByRole("button", {name: "Roll and copy"}).click();
		await expect(dialog.getByRole("status")).toContainText("Bolt is in your spellbook now.");
		await expect(dialog.getByRole("status")).toContainText("You paid 50 gp. The copy takes 2 h.");
		await dialog.getByRole("button", {name: "Close", exact: true}).last().click();
		// One scroll of the two is gone. A spell in the book is not offered again.
		const bolt = scrollRow("Bolt");
		await expect(bolt.getByRole("spinbutton")).toHaveValue("1");
		await expect(bolt.getByRole("button", {name: "Use scroll: Bolt"})).toBeVisible();
		await expect(bolt.getByRole("button", {name: /^Copy into spellbook/})).toHaveCount(0);

		await saved();
		await page.reload();
		await page.getByRole("tab", {name: "Inventory"}).click();
		await expect(bolt.getByRole("spinbutton")).toHaveValue("1");
		await expect(bolt.getByRole("button", {name: /^Copy into spellbook/})).toHaveCount(0);
		await expect(page.locator("label", {hasText: "GP"}).locator("input")).toHaveValue("10");
		await page.getByRole("tab", {name: "Spells"}).click();
		await expect(page.locator(".spell-box")).toContainText("Spellbook (Wizard): 2");

		// Too few coins: the dialog says so, and nothing can happen.
		await page.getByRole("tab", {name: "Inventory"}).click();
		await bolt.getByRole("button", {name: "Change spell: Test Scroll (Level 1)"}).click();
		await page.getByRole("dialog").locator(".flist__table tbody tr").filter({has: page.locator(".flist__name", {hasText: /^Veil$/})}).getByRole("button", {name: "Choose"}).click();
		await page.getByRole("button", {name: "Copy into spellbook: Veil"}).click();
		const poor = page.getByRole("dialog", {name: "Copy into spellbook: Veil"});
		await expect(poor).toContainText("You do not have enough coins for the copy.");
		await expect(poor.getByRole("button", {name: "Roll and copy"})).toBeDisabled();
		await poor.getByRole("button", {name: "Cancel"}).click();
		await expect(scrollRow("Veil").getByRole("spinbutton")).toHaveValue("1");
	});
});

test("potions and ammunition: a use changes the quantity, in the inventory and in the box \"Actions\"", async () => {
	await importCharacter({
		...newCharacter({ruleset: "2024", name: "Thirsty Archer"}), species: {key: "testling|tst"},
		abilities: {method: "manual", base: {str: 10, dex: 16, con: 14, int: 10, wis: 10, cha: 10}},
		levels: [1, 2, 3].map(() => ({class: "fighter|tst", hp: null})),
		inventory: [
			{id: "bow", ref: "longbow|tst", qty: 1, equipped: true}, {id: "arrows", ref: "test arrow|tst", qty: 1}, {id: "potion", ref: "potion of test healing|tst", qty: 2, container: "pack"},
			{id: "pack", ref: "test backpack|tst", qty: 1}, {id: "dice", ref: "dice set|tst", qty: 1},
		],
		currency: {cp: 0, sp: 0, ep: 0, gp: 1, pp: 0},
		state: {...newState(), hp: {current: 5, temp: 0}},
	});
	await fixDice(3);
	await page.getByRole("tab", {name: "Inventory"}).click();
	// A closed bag hides the potion. The search finds it and names the bag.
	const potion = page.locator(".inv-table tr", {hasText: "Potion of Test Healing"});
	await page.getByRole("button", {name: "Close Test Backpack"}).click();
	await expect(potion).toHaveCount(0);
	const search = page.getByRole("searchbox", {name: "Search the inventory"});
	await search.fill("potion");
	await expect(page.locator(".inv-table tbody tr")).toHaveCount(1);
	await expect(potion).toContainText("Test Backpack");
	await potion.getByRole("button", {name: "Use Potion of Test Healing"}).click();
	const hp = page.getByLabel("Current", {exact: true});
	await expect(hp).toHaveValue("13");
	await expect(potion.getByRole("spinbutton")).toHaveValue("1");
	await search.fill("nothing like it");
	await expect(page.getByText("No item has \"nothing like it\"")).toBeVisible();
	await search.fill("");

	// Pay with change, and a sum that is too high.
	const money = page.getByTestId("money-panel");
	await money.getByLabel("Sum to pay").fill("5");
	await money.getByLabel("Coin of the sum").selectOption("sp");
	await money.getByRole("button", {name: "Pay", exact: true}).click();
	await expect(money).toContainText("Paid 5 sp");
	await expect(money.locator(".coin-field", {hasText: "SP"}).getByRole("spinbutton")).toHaveValue("5");
	await expect(money.locator(".coin-field", {hasText: "GP"}).getByRole("spinbutton")).toHaveValue("0");
	await money.getByLabel("Sum to pay").fill("9");
	await money.getByLabel("Coin of the sum").selectOption("gp");
	await money.getByRole("button", {name: "Pay", exact: true}).click();
	await expect(money.getByRole("alert")).toContainText("You have 5 sp in all");

	await page.getByRole("tab", {name: "Main"}).click();
	const box = page.locator(".actions-panel");
	const bow = box.locator("tr", {hasText: "Longbow"}).first();
	const shoot = bow.locator(".action-cols__hit .rollable");
	// One arrow is left. The bow shoots it, and then the row warns but still rolls.
	await expect(bow.getByLabel("Ammunition for Longbow")).toHaveValue("arrows");
	await shoot.click();
	await expect(bow).toContainText("No ammunition left");
	await shoot.click();
	await expect(page.locator(".dice-panel .roll").first()).toContainText("Longbow attack");
	await bow.getByLabel("Ammunition for Longbow").selectOption("off");
	await expect(bow).not.toContainText("No ammunition left");
	// The last potion goes, and so does its row in the box.
	const drink = box.getByRole("button", {name: "Use Potion of Test Healing"});
	await drink.click();
	await expect(hp).toHaveValue("21");
	await expect(drink).toHaveCount(0);
	await expect(box).not.toContainText("Potion of Test Healing");
	// Only forms, companions and the monsters of the DM have a star.
	for (const tab of ["Main", "Inventory"]) {
		await page.getByRole("tab", {name: tab}).click();
		await expect(page.locator(".fav-star")).toHaveCount(0);
	}
	await saved();
	await page.reload();
	await expect(bow.getByLabel("Ammunition for Longbow")).toHaveValue("off");
});

test("inventory: \"Add item\" starts with the search only, and a magic version asks for an item that fits", async () => {
	await importCharacter(newCharacter({ruleset: "2024", name: "Shopper"}));
	await page.getByRole("tab", {name: "Inventory"}).click();
	await page.getByRole("button", {name: "+ Add item"}).click();
	const list = page.locator(".flist");
	// Without a search there is no empty table, no empty text box and no button for them.
	await expect(list.getByRole("searchbox")).toBeVisible();
	await expect(list.locator(".flist__body")).toHaveCount(0);
	await expect(list.getByRole("button", {name: /Show a random entry|Hide list/})).toHaveCount(0);
	await list.getByRole("searchbox").fill("Dagger");
	await expect(list.locator("tbody tr", {hasText: "Dagger"}).first()).toBeVisible();
	await list.getByRole("searchbox").fill("");
	await expect(list.locator(".flist__body")).toHaveCount(0);
	await list.getByRole("button", {name: /^Show all \d+$/}).click();
	await expect(list.locator("tbody tr").first()).toBeVisible();

	const magic = page.locator("details", {hasText: "Magic version of a common item"});
	await expect(magic.getByRole("combobox", {name: "Magic", includeHidden: true})).toBeHidden();
	await magic.locator("summary").click();
	const item = magic.getByRole("combobox", {name: "Item"});
	await expect(item).toBeDisabled();
	await magic.getByRole("combobox", {name: "Magic", includeHidden: true}).selectOption({label: "+1 Weapon"});
	const names = await item.locator("option").allTextContents();
	expect(names.some(n => n.startsWith("Longsword"))).toBe(true);
	expect(names.some(n => n.startsWith("Chain Mail"))).toBe(false);
	await item.selectOption("longsword|tst");
	await magic.getByRole("button", {name: "+ Add"}).click();
	await expect(page.getByRole("status").filter({hasText: "Added: +1 Longsword"})).toBeVisible();
	await expect(page.locator(".inventory").getByRole("button", {name: "+1 Longsword", exact: true})).toBeVisible();
});

test("inventory: a stack splits, a part goes into a bag, and equal stacks combine", async () => {
	await importCharacter({
		...newCharacter({ruleset: "2024", name: "Stacker"}),
		inventory: [{id: "r", custom: {name: "Ration", weight: 2}, qty: 10}, {id: "b", ref: "test backpack|tst", qty: 1}],
	});
	await page.getByRole("tab", {name: "Inventory"}).click();
	const rows = page.locator(".inventory tbody tr", {has: page.getByRole("button", {name: "Ration", exact: true})});
	const quantities = () => rows.locator("input").evaluateAll(all => all.map(x => x.value));
	const split = async (count, bag) => {
		await rows.first().getByRole("button", {name: "Split Ration"}).click();
		const dialog = page.getByRole("dialog", {name: "Split Ration"});
		await dialog.getByLabel("How many go?").fill(String(count));
		if (bag) await dialog.getByLabel("Where to?").selectOption({label: bag});
		await dialog.getByRole("button", {name: "Split", exact: true}).click();
		await expect(dialog).toHaveCount(0);
	};
	await expect(rows.getByRole("button", {name: "Combine Ration"})).toHaveCount(0);
	await split(5);
	await expect.poll(quantities).toEqual(["5", "5"]);
	await expect(page.getByText(/^Carrying 25 \//)).toBeVisible();
	await rows.first().getByRole("button", {name: "Combine Ration"}).click();
	await expect.poll(quantities).toEqual(["10"]);
	await split(4, "Test Backpack");
	await expect.poll(quantities).toEqual(["6", "4"]);
	await expect(page.locator(".inv-bag")).toContainText("1 inside · 8 / 30 lb.");
	// A stack in another place stays apart.
	await expect(rows.getByRole("button", {name: "Combine Ration"})).toHaveCount(0);
	await saved();
	await page.reload();
	await page.getByRole("tab", {name: "Inventory"}).click();
	await expect.poll(quantities).toEqual(["6", "4"]);
});

test("inventory: one click uses up a piece, and \"Equipped\" stands only where it counts", async () => {
	await importCharacter({
		...newCharacter({ruleset: "2014", name: "Eater"}),
		inventory: [{id: "r", custom: {name: "Ration", weight: 2}, qty: 2}, {id: "d", ref: "dagger|tst", qty: 1}],
	});
	await page.getByRole("tab", {name: "Inventory"}).click();
	const row = name => page.locator(".inventory tbody tr", {has: page.getByRole("button", {name, exact: true})});
	const less = row("Ration").getByRole("button", {name: "One less: Ration"});
	await less.click();
	await expect(row("Ration").locator("input")).toHaveValue("1");
	await less.click();
	await expect(row("Ration").locator("input")).toHaveValue("0");
	await expect(less).toBeDisabled();
	// The row stays, so that the player can count up again.
	await row("Ration").locator("input").fill("3");
	await expect(less).toBeEnabled();
	await expect(row("Ration").getByRole("button", {name: "Equipped"})).toHaveCount(0);
	await expect(row("Dagger").getByRole("button", {name: "Equipped"})).toBeVisible();
	await expect(row("Dagger").getByRole("button", {name: /^One less/})).toHaveCount(0);
});
