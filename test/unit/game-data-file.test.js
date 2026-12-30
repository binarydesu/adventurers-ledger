// The part of "Save all to a file" that only the hosted edition has: its homebrew and the address of the rules data.
import {test} from "node:test";
import assert from "node:assert/strict";
import {MAX_HOMEBREW_CHARS, gameDataFile} from "../../client/src/backend/static/game-data-file.js";
import {cleanAddress} from "../../client/src/backend/static/hosted-source.js";

/** A browser with the choice of a data source and homebrew files. */
function browser ({choice = null, brews = []} = {}) {
	const stored = brews.map((b, i) => ({id: i + 1, ...b}));
	return {stored, file: gameDataFile({
		currentChoice: () => choice,
		cleanAddress: text => cleanAddress(text, {secure: true}),
		readBrews: async () => stored,
		brewIds: async () => stored.map(b => b.id),
		takeBrews: async files => {
			const failed = [];
			for (const {name, text} of files) {
				if (text === "bad") failed.push(`${name}: bad`);
				else if (!stored.some(b => b.name === name)) stored.push({id: stored.length + 1, name, text});
			}
			return failed;
		},
	})};
}
const ADDRESS = "https://data.example/5etools/";
const BREW = {name: "Testlands", text: "{\"_meta\":{}}"};

test("the file takes the homebrew and the address to an empty browser, but not the login", async () => {
	const old = browser({choice: {kind: "url", url: ADDRESS, images: null, login: {user: "ada", pass: "secret"}}, brews: [{...BREW, sources: ["tl"]}]});
	const saved = JSON.parse(JSON.stringify(await old.file.read()));
	assert.deepEqual(saved, {address: {url: ADDRESS, images: null, login: true}, homebrew: [BREW]});

	const next = browser();
	assert.deepEqual(await next.file.take(saved), {added: 1, failed: [], address: {url: ADDRESS, images: "", login: true}, mustRestart: false});
	assert.deepEqual(next.stored.map(b => b.name), ["Testlands"]);
});

test("a browser with rules data keeps its own address", async () => {
	const {file} = browser({choice: {kind: "zip", name: "x.zip"}});
	const taken = await file.take({address: {url: ADDRESS}, homebrew: [BREW, {name: "Broken", text: "bad"}]});
	assert.deepEqual(taken, {added: 1, failed: ["Broken: bad"], address: null, mustRestart: true});
	assert.equal((await file.take({homebrew: [BREW]})).mustRestart, false, "the file has nothing new");
	assert.equal((await file.read()).address, undefined);
});

test("a damaged or dangerous part of a file changes nothing", async () => {
	for (const bad of [undefined, null, 5, [], {homebrew: "x"}, {homebrew: [null, 5, {name: 1, text: "x"}, {name: "x"}]}, {address: "x"}, {address: {url: 5}},
		{address: {url: "javascript:alert(1)"}}, {address: {url: "https://a:b@data.example/"}}]) {
		assert.deepEqual(await browser().file.take(bad), {added: 0, failed: [], address: null, mustRestart: false}, JSON.stringify(bad));
	}
});

test("homebrew that is too large for a file stays out, and the file says so", async () => {
	const {file} = browser({brews: [{name: "Huge", text: "x".repeat(MAX_HOMEBREW_CHARS + 1)}]});
	assert.deepEqual(await file.read(), {homebrewTooLarge: true});
});

test("the mark changes with the homebrew files", async () => {
	const {file, stored} = browser({brews: [BREW]});
	const before = await file.brewMark();
	stored.push({id: 2, name: "More", text: "{}"});
	assert.notEqual(await file.brewMark(), before);
	assert.equal(await browser().file.brewMark(), "");
});
