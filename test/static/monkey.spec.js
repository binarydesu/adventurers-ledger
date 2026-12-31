// The monkey test finds a fault. Each test puts one fault into the page and plays the steps that meet it. The random walks
// themselves do not run here: see "Monkey test" in docs/MAINTENANCE.md.
import {test, expect} from "@playwright/test";
import {EDITIONS} from "../monkey/editions.mjs";
import {walk} from "../monkey/walk.mjs";

const start = {rules: "2024", character: 100, device: "computer", page: "/c/:c/sheet"};
const DICE = {do: "click", name: "button Dice log"};

/** Plays the steps in a page that runs `fault` at its start. */
async function play (browser, baseURL, steps, fault = () => {}) {
	const server = {...EDITIONS.static, home: `${baseURL}/ledger.html`, joinNet: context => context.addInitScript(fault)};
	const {problem, steps: taken} = await walk(browser, server, {seed: 1, start, steps});
	expect(taken.length).toBeGreaterThan(0);
	return problem && `${problem.rule}: ${problem.message}`;
}

/** Runs in the page: a click on "Dice log" also does this. */
const onDice = what => `addEventListener("click", e => { if (e.target.closest("button")?.innerText.trim() === "Dice log") { ${what} } }, true)`;

test("a page without a fault has no problem", async ({browser, baseURL}) => {
	expect(await play(browser, baseURL, [DICE, {do: "click", name: "button Long rest"}, {do: "close", how: "Escape"}, {do: "reload", at: "rest"}])).toBeNull();
});

for (const [name, what, problem] of [
	["an exception", "throw new Error('planted')", /^error on the page: planted/],
	// WebKit puts the name of the error in front.
	["a rejected promise", "Promise.reject(new Error('planted'))", /^error on the page: (Error: )?planted/],
	["an error in the console", "console.error('planted')", /^error in the console: planted/],
	["a number that is none", "document.querySelector('.sheet-name').textContent = 'Level NaN'", /^a wrong text: .*Level NaN/],
	["an empty page", "document.querySelector('main').textContent = ''", /^the page is empty/],
]) {
	test(`it finds ${name}`, async ({browser, baseURL}) => {
		expect(await play(browser, baseURL, [DICE], onDice(what))).toMatch(problem);
	});
}

test("it finds a dialog that does not close", async ({browser, baseURL}) => {
	const fault = "addEventListener(\"keydown\", e => e.key === \"Escape\" && e.stopImmediatePropagation(), true)";
	expect(await play(browser, baseURL, [{do: "click", name: "button Long rest"}, {do: "close", how: "Escape"}], fault)).toMatch(/^a dialog does not close: It stays after Escape: Long rest/);
});

test("it finds a character that is different after a reload", async ({browser, baseURL}) => {
	const fault = () => {
		if (!sessionStorage.getItem("monkey-load")) return; // the first load of the page
		const {put} = IDBObjectStore.prototype;
		const open = indexedDB.open("adventurers-ledger");
		open.onsuccess = () => {
			const rows = open.result.transaction("rows", "readwrite").objectStore("rows");
			rows.getAll().onsuccess = e => {
				for (const row of e.target.result) if (row.key.startsWith("characters/")) put.call(rows, {...row, doc: {...row.doc, data: {...row.doc.data, name: "Other"}}});
			};
		};
	};
	expect(await play(browser, baseURL, [{do: "reload", at: "rest"}], fault)).toMatch(/^another character after a reload: .*name: "Hero \d+" -> "Other"/);
});
