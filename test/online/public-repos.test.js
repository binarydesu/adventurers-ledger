// Are the public repositories still there that the app links to? This test needs the network, so it is not a part of
// `npm test`. It loads a few small files into memory and stores nothing.
//   npm run test:links
import {test} from "node:test";
import assert from "node:assert/strict";
import {safeFetch} from "../../server/data/net-guard.js";
import {GITHUB_SOURCE, HOMEBREW_REPO, HOMEBREW_INDEXES} from "../../client/src/lib/public-repos.js";

const load = async (base, path) => {
	const url = base + path.split("/").map(encodeURIComponent).join("/");
	const res = await safeFetch(url, {maxBytes: 25e6, timeoutMs: 30_000});
	assert.equal(res.status, 200, `${url} answers with ${res.status}. Is the repository gone, or did it move?`);
	return Buffer.from(res.buf);
};
const loadJson = async (base, path) => JSON.parse((await load(base, path)).toString("utf8"));

test("the 5etools mirror has the data files", async () => {
	const classes = await loadJson(GITHUB_SOURCE.url, "data/class/index.json");
	assert.ok(classes.wizard, "the index of the classes has no wizard");
	const data = await loadJson(GITHUB_SOURCE.url, `data/class/${classes.wizard}`);
	assert.ok(data.class?.some(c => c.name === "Wizard"), "the class file has no wizard");
	const spells = await loadJson(GITHUB_SOURCE.url, "data/spells/index.json");
	assert.ok(Object.keys(spells).length > 1, "the index of the spells is empty");
});

test("the 5etools mirror has the images that its data names", async () => {
	const {raceFluff} = await loadJson(GITHUB_SOURCE.url, "data/fluff-races.json");
	const path = raceFluff.flatMap(f => f.images || []).find(i => i.href?.type === "internal")?.href.path;
	assert.ok(path, "the data names no image");
	assert.ok((await load(GITHUB_SOURCE.imgUrl, path)).length > 1000, `the image ${path} is empty`);
});

test("the homebrew repository has its index files and the files that they name", async () => {
	const indexes = await Promise.all(HOMEBREW_INDEXES.map(path => loadJson(HOMEBREW_REPO, path)));
	for (const [i, index] of indexes.entries()) assert.ok(Object.keys(index).length > 0, `${HOMEBREW_INDEXES[i]} is empty`);
	const sources = indexes[HOMEBREW_INDEXES.findIndex(p => p.includes("sources"))];
	const brew = await loadJson(HOMEBREW_REPO, Object.values(sources)[0]);
	assert.ok(brew._meta?.sources?.length, "the first homebrew file names no source");
});
