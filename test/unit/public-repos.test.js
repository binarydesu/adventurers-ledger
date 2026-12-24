// The docs and the example settings name the same mirror as the button "Use GitHub". `npm run test:links` checks that it is there.
import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {GITHUB_SOURCE} from "../../client/src/lib/public-repos.js";

for (const file of ["docs/server/README.md", "docker-compose.yml", "portable/ledger.env.example"]) {
	test(`${file} names the mirror of the app`, () => {
		const text = fs.readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
		const found = text.match(/https:\/\/raw\.githubusercontent\.com\/[\w./-]+/g) || [];
		assert.deepEqual([...new Set(found)].sort(), [GITHUB_SOURCE.imgUrl, GITHUB_SOURCE.url].sort());
	});
}
