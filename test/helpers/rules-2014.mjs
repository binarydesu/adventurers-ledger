// One character of the 2014 rules in the browser, from the quick build to the rest. Both editions run the same steps.
import {expect} from "@playwright/test";

/** The page shows the roster. The character stays on its sheet at the end. */
export async function play2014 (page) {
	await page.getByRole("button", {name: "New character"}).click();
	await page.locator("button.method", {hasText: "Quick build"}).click();
	await page.selectOption("#nc-rules", "2014");
	// The lists offer the old books only.
	const optionsOf = label => page.locator(`select[aria-label='${label}'] option`);
	for (const [label, old, current] of [["Class", "Barbarian (TS1)", "Fighter (TST)"], ["Species", "Oldling (TS1)", "Testling (TST)"], ["Background", "Clerk (TS1)", "Sentinel (TST)"]]) {
		await expect(optionsOf(label).filter({hasText: old})).toHaveCount(1);
		await expect(optionsOf(label).filter({hasText: current})).toHaveCount(0);
		await page.selectOption(`select[aria-label='${label}']`, {label: old});
	}
	await page.fill("#nc-name", "Old Ways");
	await page.fill("#nc-level", "4");
	await page.getByRole("button", {name: "Create", exact: true}).click();
	await expect(page.locator(".sheet-name")).toHaveText("Old Ways");

	// The words of the 2014 books, and none of the 2024 ones.
	await expect(page.locator(".stat--inspiration")).toContainText("Inspiration");
	await expect(page.locator(".stat--inspiration")).not.toContainText("Heroic");
	await expect(page.getByText("Weapon Mastery")).toHaveCount(0);

	// The next level brings the features of the class.
	await page.getByRole("button", {name: "Level up", exact: true}).click();
	await expect(page.getByText("Level up to 5")).toBeVisible();
	await expect(page.getByTestId("level-changes")).toContainText("Proficiency bonus: +2 → +3");
	await page.locator(".btn-primary", {hasText: "Level up"}).click();
	await page.getByRole("button", {name: "Done"}).click();
	await expect(page.locator(".sheet-name")).toHaveText("Old Ways");

	// Temporary hit points do not change the color of the bar.
	const bar = page.locator(".hp-box .hp-bar span").first();
	const temp = page.locator(".hp-box .hp-temp");
	await temp.fill("90");
	await temp.press("Enter");
	await expect(page.locator(".hp-box .hp-bar__temp")).toHaveCount(1);
	await expect(bar).toHaveClass("");

	// Exhaustion: level 2 halves the speed, level 4 halves the maximum of the hit points.
	const max = async () => Number((await page.locator(".hp-box .hp-max").textContent()).replace("/", ""));
	const speed = page.locator(".sheet-vitals .stat", {hasText: "Speed"}).first();
	const whole = await max();
	const feet = Number((await speed.textContent()).match(/\d+/)[0]);
	await page.getByTestId("on-you").getByRole("button", {name: "+ Condition"}).click();
	const exhaustion = page.getByLabel("Exhaustion", {exact: true});
	await exhaustion.fill("2");
	await exhaustion.press("Enter");
	await expect(speed).toContainText(String(Math.floor(feet / 2)));
	expect(await max()).toBe(whole);
	await exhaustion.fill("4");
	await exhaustion.press("Enter");
	await expect.poll(max).toBe(Math.floor(whole / 2));
	await page.getByRole("dialog").getByRole("button", {name: "Done"}).click();
	await expect(page.getByTestId("on-you")).toContainText("Exhaustion 4");
	await expect(page.getByTestId("on-you")).toContainText("saving throws · half speed · half of the hit point maximum");

	// A long rest takes one level away. With it, the whole maximum is back.
	await page.getByRole("button", {name: "Long rest", exact: true}).click();
	await expect(page.getByTestId("rest-changes")).toContainText("Exhaustion: 4 → 3");
	await expect(page.getByTestId("rest-changes")).toContainText(`→ ${whole}`);
	await page.getByRole("dialog").getByRole("button", {name: "Take long rest"}).click();
	await expect.poll(max).toBe(whole);

	// It gives half of the hit dice back, not all of them.
	const dice = page.locator(".hitdice-group", {hasText: "d12"});
	await expect(dice).toContainText("5/5");
	const dialog = page.getByRole("dialog");
	await page.locator(".hp-box").getByLabel("Current", {exact: true}).fill("=1");
	await page.locator(".hp-box").getByLabel("Current", {exact: true}).press("Enter");
	await page.getByRole("button", {name: "Spend d12 hit dice in a short rest"}).click();
	for (let i = 0; i < 3; i++) await dialog.getByRole("button", {name: /^Roll d12/}).click();
	await dialog.getByRole("button", {name: "Take short rest"}).click();
	await expect(dice).toContainText("2/5");
	await page.getByRole("button", {name: "Long rest", exact: true}).click();
	await expect(page.getByTestId("rest-changes")).toContainText("Free d12 hit dice: 2 → 4");
	await dialog.getByRole("button", {name: "Take long rest"}).click();
	await expect(dice).toContainText("4/5");
}
