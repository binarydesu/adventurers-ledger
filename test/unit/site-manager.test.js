// The windows of the 5etools site for its homebrew (static/site-manager.js), with a stand-in for the site.
import test from "node:test";
import assert from "node:assert/strict";
import {openContentWindow} from "../../client/src/backend/static/site-manager.js";

const site = {BrewUtil2: {id: "brew"}, PrereleaseUtil: {id: "prerelease"}, document: {baseURI: "https://tools.example/sub/ledger.html"}};

test("each kind opens the window of the site with its own content", async () => {
	const opened = [];
	const load = async address => ({ManageBrewUi: {pDoManageBrew: async ({brewUtil}) => void opened.push([address, brewUtil.id])}});
	assert.equal(await openContentWindow("homebrew", {site, load}), true);
	assert.equal(await openContentWindow("prerelease", {site, load}), true);
	const script = "https://tools.example/sub/js/utils-brew/utils-brew-ui-manage.js";
	assert.deepEqual(opened, [[script, "brew"], [script, "prerelease"]]);
});

test("a site without the window gives false", async () => {
	const fail = async () => {
		throw new TypeError("Failed to fetch dynamically imported module");
	};
	assert.equal(await openContentWindow("homebrew", {site, load: fail}), false);
	assert.equal(await openContentWindow("homebrew", {site, load: async () => ({})}), false);
	assert.equal(await openContentWindow("homebrew", {site: {...site, BrewUtil2: undefined}, load: async () => ({ManageBrewUi: {pDoManageBrew () {}}})}), false);
});
