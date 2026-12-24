import {test} from "node:test";
import assert from "node:assert/strict";
import {blockedParts} from "../../shared/engine/blocked-parts.js";

const idx = {
	subclasses: new Map([["champion|x", {name: "Champion", source: "NEW"}], ["knight|x", {name: "Knight", source: "CORE"}]]),
	feats: new Map([["lucky|new", {name: "Lucky", source: "NEW"}]]),
	optionalfeatures: new Map(),
	spells: new Map([["spark|new", {name: "Spark", source: "New"}], ["light|core", {name: "Light", source: "CORE"}]]),
	subraces: new Map(),
};
const char = {
	levels: [{class: "fighter|core"}],
	subclasses: {"fighter|core": "champion|x", "rogue|core": "champion|x"},
	choices: {"feat:1": "lucky|new", "feat:2": ["lucky|new"], "asi:1": {mode: "asi"}, "size": 3, "none": null},
	pools: {"spells:1": ["spark|new", "light|core", "unknown|zzz"]},
};

test("blockedParts names what the source list of a party switches off, each part once", () => {
	const list = {mode: "whitelist", list: ["CORE"]};
	assert.deepEqual(blockedParts(char, idx, list), [{name: "Champion", source: "NEW"}, {name: "Lucky", source: "NEW"}, {name: "Spark", source: "New"}]);
	assert.deepEqual(blockedParts(char, idx, {mode: "blacklist", list: ["core"]}).map(p => p.name), ["Light"]);
});

test("blockedParts is empty without a list, and for a subclass of a class that the character does not have", () => {
	assert.deepEqual(blockedParts(char, idx, {mode: "all"}), []);
	assert.deepEqual(blockedParts(char, idx, null), []);
	assert.deepEqual(blockedParts({subclasses: char.subclasses}, idx, {mode: "whitelist", list: []}), []);
});
