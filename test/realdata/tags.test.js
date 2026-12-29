// The tags of the real data against the rules in the scripts of 5etools: default source, page and address.
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {createIndex, getAnyItem} from "../../shared/engine/data-index.js";
import {FIVETOOLS_PAGES, siteLink, tagEntry} from "../../shared/tags.js";

const dir = process.env.FIVETOOLS_DIR;
const scripts = dir && fs.existsSync(path.join(dir, "js/render.js"));
const opts = {skip: scripts ? false : "FIVETOOLS_DIR is not set, or it has no scripts"};
const read = file => fs.readFileSync(path.join(dir, file), "utf8");

test("each page of the app is a page of the site", opts, () => {
	assert.deepEqual([...new Set(Object.values(FIVETOOLS_PAGES))].filter(page => !fs.existsSync(path.join(dir, page))), []);
});

test("each tag of the data gets the address that 5etools makes", opts, async () => {
	const [render, parser, utils] = ["js/render.js", "js/parser.js", "js/utils.js"].map(read);
	const books = new Map([...parser.matchAll(/^Parser\.(SRC_\w+) = "([^"]+)"/gm)].map(m => [m[1], m[2]]));
	const pages = new Map([...utils.matchAll(/static (PG_\w+) = "([^"]+)"/g)].map(m => [m[1], m[2]]));
	const rules = new Map([...render.matchAll(/tagName = "(\w+)";\s+defaultSource = Parser\.(\w+);\s+page = UrlUtil\.(\w+);/g)].map(m => [m[1], {source: books.get(m[2]), page: pages.get(m[3])}]));
	const urlify = text => encodeURIComponent(text.toLowerCase()).toLowerCase();
	const address = (tag, body) => {
		const parts = body.split("|").map(p => p.trim());
		const names = tag === "deity" ? [parts[0], parts[1] || "forgotten realms", parts[2]] : [parts[0], parts[1]];
		names.push(names.pop() || rules.get(tag).source);
		return `https://5e.example/${rules.get(tag).page}#${names.map(urlify).join("_")}`;
	};

	const wrong = new Map();
	let seen = 0;
	for (const file of fs.readdirSync(path.join(dir, "data"), {recursive: true}).filter(f => f.endsWith(".json"))) {
		for (const [, tag, body] of read(path.join("data", file)).matchAll(/\{@(\w+) ([^{}"\\]+)\}/g)) {
			// A link to a class can name a subclass and a feature. The app opens the class itself.
			if (!FIVETOOLS_PAGES[tag] || tag === "class") continue;
			seen++;
			const own = siteLink("https://5e.example", FIVETOOLS_PAGES[tag], tagEntry(tag, body));
			if (own !== address(tag, body)) wrong.set(`${tag} ${body}`, `${own} != ${address(tag, body)}`);
		}
	}
	assert.ok(seen > 50000, String(seen));
	assert.deepEqual([...wrong].slice(0, 10), []);

	// The window of the app takes the same source.
	const {json} = await buildCompendium(new DataLoader({dir}), []);
	const idx = createIndex(JSON.parse(json));
	const items = [...json.matchAll(/\{@item ([^{}"\\|]+)(?:\|\|[^{}"\\]*)?\}/g)].map(m => m[1]);
	const found = items.filter(body => getAnyItem(idx, tagEntry("item", body).key)).length;
	assert.ok(found / items.length > 0.8, `${found} of ${items.length}`);
});
