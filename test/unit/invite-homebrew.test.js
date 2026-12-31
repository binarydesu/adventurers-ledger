// The homebrew that an invite link names: a 5etools site loads it with its own scripts, and the hosted edition from a repository.
import {test} from "node:test";
import assert from "node:assert/strict";
import {addSiteBrews} from "../../client/src/backend/static/site-content.js";
import {loadFromRepo} from "../../client/src/backend/static/brew-repo.js";
import {settingsOf, packInvite} from "../../client/src/backend/static/invite.js";

const file = (source, needs = []) => ({_meta: {sources: [{json: source}], dependencies: {class: needs}}});

/** The functions of the 5etools scripts that the app uses. As there, a failed load is only a message of the site. */
function siteUtil (urls, files) {
	const have = [];
	const loads = [];
	return {
		loads,
		pGetBrew: async () => have.map(body => ({head: {}, body})),
		pGetSourceUrl: async source => urls[source] || null,
		pAddBrewFromUrl: async url => {
			loads.push(url);
			have.push(...(files[url] || []));
			return [];
		},
	};
}

test("a site loads what it finds, each file once, also prerelease content", async () => {
	const BrewUtil2 = siteUtil({A: "a.json", B: "b.json", Broken: "gone.json"}, {"a.json": [file("A"), file("B")]});
	const PrereleaseUtil = siteUtil({UA: "ua.json"}, {"ua.json": [file("UA")]});
	assert.deepEqual(await addSiteBrews(["A", "B", "UA", "Broken", "Private"], {BrewUtil2, PrereleaseUtil}), ["Broken", "Private"]);
	assert.deepEqual(BrewUtil2.loads, ["a.json", "gone.json"]);
	assert.deepEqual(await addSiteBrews(["A"], {}), ["A"], "a site without these scripts");
});

function repoOf (files, index) {
	const stored = new Map();
	const read = async (repo, path, {as = "json"} = {}) => {
		const found = path === "_generated/index-sources.json" ? index : files[path];
		if (!found) throw new Error("HTTP 404");
		return as === "json" ? found : JSON.stringify(found);
	};
	const add = async (text, name) => stored.set(JSON.parse(text)._meta.sources[0].json.toLowerCase(), name);
	return {stored, options: {repo: "https://repo.example/", read, add, installed: async () => new Set(stored.keys())}};
}

test("the hosted edition loads the files with what they need", async () => {
	const {stored, options} = repoOf({"class/Ann; One.json": file("One", ["Two"]), "class/Two.json": file("Two")}, {One: "class/Ann; One.json", Two: "class/Two.json", Gone: "class/Gone.json"});
	assert.deepEqual(await loadFromRepo(["one", "Gone", "Private"], options), ["Gone", "Private"]);
	assert.deepEqual([...stored], [["two", "Two"], ["one", "Ann; One"]]);
	assert.deepEqual(await loadFromRepo(["One"], {...options, read: () => Promise.reject(new Error("offline"))}), ["One"]);
});

test("a link names the repository of the DM only as an address of the web", () => {
	const party = {id: "party0000001", name: "A", ruleset: "2014", sourcePolicy: {mode: "all", list: []}};
	const repoIn = repo => settingsOf(packInvite(`${"A".repeat(26)}.${"B".repeat(26)}`, {party, dm: "B", repo})).repo;
	assert.equal(repoIn("https://repo.example/brew/"), "https://repo.example/brew/");
	assert.equal(repoIn("javascript:alert(1)"), null);
	assert.equal(repoIn(null), null);
});
