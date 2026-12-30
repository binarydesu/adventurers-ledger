// Which other files of a homebrew repository a file needs, and how they load with it. All files here are invented.
import test from "node:test";
import assert from "node:assert/strict";
import {loadWithNeeds, neededSources} from "../../client/src/components/sources/brew-needs.js";

const file = (own, meta = {}) => ({_meta: {sources: [{json: own}], ...meta}});

test("a file needs the sources of its dependencies and of its includes", () => {
	const json = file("Grim", {dependencies: {monster: ["Lore"]}, includes: {spell: ["Guide"], item: ["Guide", "Gear"]}});
	assert.deepEqual(neededSources(json), ["Lore", "Guide", "Gear"]);
});

test("a need for all content of a source (\"*\") stands for the other entries of that list", () => {
	const json = file("Grim", {includes: {"*": ["Guide"], spell: ["Other"]}, dependencies: {feat: ["Lore"]}});
	assert.deepEqual(neededSources(json), ["Lore", "Guide"]);
});

test("a file does not need its own sources, nor the official class files that 5etools names here", () => {
	const json = file("Grim", {dependencies: {class: ["ranger"], subclass: ["wizard"], subclassFeature: ["druid"], monster: ["grim", "monk"]}});
	assert.deepEqual(neededSources(json), ["monk"]);
});

test("a field of another kind gives no needs", () => {
	for (const bad of [null, {}, file("A", {includes: "Guide"}), file("A", {includes: {spell: 3, item: [7, null]}}), {_meta: {sources: "x"}}]) {
		assert.deepEqual(neededSources(bad), []);
	}
});

/** A repository of invented files: {Source: _meta of its file}. `failing` has the sources whose upload fails. */
function repo (files, {have = [], failing = {}} = {}) {
	const brews = new Map(Object.keys(files).map(s => [s, {path: `${s}.json`, title: `Book ${s}`}]));
	const uploaded = [];
	const missing = [];
	const failed = [];
	const fetched = [];
	const ctx = {
		read: async path => {
			fetched.push(path);
			const own = path.replace(".json", "");
			return JSON.stringify(file(own, files[own]));
		},
		upload: async (text, title) => {
			const error = failing[title.replace("Book ", "")];
			if (error) throw error;
			uploaded.push(title);
		},
		find: source => brews.get(source),
		has: source => have.includes(source),
		onNeed: () => {},
		onMissing: source => missing.push(source),
		onFailed: (brew, e) => failed.push(`${brew.title}: ${e.message}`),
		onLoaded: () => {},
	};
	return {ctx, load: (source, seen) => loadWithNeeds(brews.get(source), ctx, seen), uploaded, missing, failed, fetched};
}

test("the needed files load first, also those that they need", async () => {
	const r = repo({Grim: {includes: {"*": ["Guide"]}}, Guide: {dependencies: {spell: ["Base"]}}, Base: {}});
	await r.load("Grim");
	assert.deepEqual(r.uploaded, ["Book Base", "Book Guide", "Book Grim"]);
});

test("files that need each other load once each", async () => {
	const r = repo({A: {includes: {"*": ["B"]}}, B: {includes: {"*": ["A"]}}});
	await r.load("A");
	assert.deepEqual(r.uploaded, ["Book B", "Book A"]);
	assert.equal(r.fetched.length, 2);
});

test("a source that is there already does not load, and a source that nothing has is named", async () => {
	const r = repo({Grim: {includes: {"*": ["Guide", "Gone"]}}, Guide: {}}, {have: ["Guide"]});
	await r.load("Grim");
	assert.deepEqual(r.uploaded, ["Book Grim"]);
	assert.deepEqual(r.missing, ["Gone"]);
});

test("a needed file that fails does not stop the file that needs it", async () => {
	const r = repo({Grim: {includes: {"*": ["Guide"]}}, Guide: {}}, {failing: {Guide: new Error("too large")}});
	await r.load("Grim");
	assert.deepEqual(r.uploaded, ["Book Grim"]);
	assert.deepEqual(r.failed, ["Book Guide: too large"]);
});

test("a limit of the server stops the load", async () => {
	for (const limit of [Object.assign(new Error("slow down"), {status: 429}), new Error("Too many homebrew files (max 100)")]) {
		const r = repo({Grim: {includes: {"*": ["Guide"]}}, Guide: {}}, {failing: {Guide: limit}});
		await assert.rejects(r.load("Grim"), limit);
		assert.deepEqual(r.uploaded, []);
	}
});

test("a file that failed as a needed file fails again in the same series, and is not counted as loaded", async () => {
	const r = repo({Grim: {includes: {"*": ["Guide"]}}, Guide: {}}, {failing: {Guide: new Error("too large")}});
	const seen = new Set();
	await r.load("Grim", seen);
	await assert.rejects(r.load("Guide", seen), /too large/);
});
