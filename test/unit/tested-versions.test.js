// The table "Tested versions" names the browsers that the tests really use.
import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

const read = file => fs.readFile(new URL(`../../${file}`, import.meta.url), "utf8");

test("the docs name the browser versions of the installed Playwright", async () => {
	const {browsers} = JSON.parse(await read("node_modules/playwright-core/browsers.json"));
	const version = name => browsers.find(b => b.name === name).browserVersion;
	const chromium = parseInt(version("chromium"), 10);
	const firefox = parseInt(version("firefox"), 10);
	const features = await read("docs/FEATURES.md");
	for (const cell of [`| Chromium ${chromium} |`, `| Firefox | ${firefox} |`, `| WebKit ${version("webkit")} |`]) assert.ok(features.includes(cell), `docs/FEATURES.md: ${cell}`);
	const hosted = await read("docs/hosted/README.md");
	assert.ok(hosted.includes(`Chromium ${chromium} (Chrome and Edge), Firefox ${firefox} and WebKit ${version("webkit")}`), "docs/hosted/README.md");
});
