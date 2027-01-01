// The texts of the 5etools site, and the rolls and links in them (static/site-text.js).
import test from "node:test";
import assert from "node:assert/strict";
import {hasSiteText, linkOf, rollOf, siteText} from "../../client/src/backend/static/site-text.js";

/** An element with attributes. `closest` finds itself. */
const element = attributes => ({
	getAttribute: name => attributes[name] ?? null,
	closest: selector => (attributes[/\[(.+?)\]/.exec(selector)[1]] === undefined ? null : element(attributes)),
});
const dice = value => element({"data-packed-dice": typeof value === "string" ? value : JSON.stringify(value)});
const link = (page, hash) => element({"data-vet-page": page, "data-vet-hash": hash});

/** A site with one spell. */
function site () {
	const links = [{}, {}];
	return {links,
		UrlUtil: {URL_TO_HASH_BUILDER: {"spells.html": ({name, source}) => `${name}_${source}`}},
		DataLoader: {pCacheAndGet: async (page, source, hash) => {
			if (source === "BAD") throw new Error("no such source");
			return hash === "Bolt_TST" ? {name: "Bolt", own: true} : null;
		}},
		Renderer: {hover: {getHoverContent_stats: (page, entry) => ({page, entry, querySelectorAll: () => links})}},
	};
}

test("the site shows its own entry, never the one that the Ledger has", async () => {
	const from = site();
	const text = await siteText("spell", {name: "Bolt", source: "TST", entries: ["<b>from a party</b>"]}, from);
	assert.deepEqual([text.page, text.entry], ["spells.html", {name: "Bolt", own: true}]);
	assert.ok(from.links.every(a => a.target === "_blank"), "a link must not leave the Ledger");
});

test("without the entry, the page or a part of the site, there is no text", async () => {
	assert.equal(await siteText("spell", {name: "Gone", source: "TST"}, site()), null);
	assert.equal(await siteText("spell", {name: "Bolt", source: "BAD"}, site()), null);
	for (const kind of ["item", "class", "toString"]) assert.equal(await siteText(kind, {name: "Bolt", source: "TST"}, site()), null);
	assert.equal(hasSiteText("spell", site()), true);
	assert.equal(hasSiteText("spell", {...site(), DataLoader: undefined}), false);
});

test("a roll of the site becomes a roll of the Ledger", () => {
	assert.deepEqual(rollOf(dice({type: "dice", toRoll: "8d6", subType: "damage"})), {expression: "8d6", kind: "damage"});
	assert.deepEqual(rollOf(dice({type: "dice", toRoll: "1d20 + 5", subType: "d20", context: {type: "hit"}})), {expression: "1d20+5", kind: "attack"});
	assert.deepEqual(rollOf(dice({type: "dice", toRoll: "1d20-1", subType: "d20"})), {expression: "1d20-1", kind: "other"});
});

test("what only the site can roll stays with the site", () => {
	for (const value of [{type: "dice", toRoll: "#$prompt_number$#d6", prompt: {}}, {type: "dice", toRoll: "alert(1)"}, {type: "table", toRoll: "1d6"}, {type: "dice"}, "{"]) {
		assert.equal(rollOf(dice(value)), null);
	}
	assert.equal(rollOf(element({})), null);
});

test("a link names its entry, and a page that the Ledger does not have names none", () => {
	const {kind, name, source} = linkOf(link("spells.html", "mage%20hand_xphb"), {});
	assert.deepEqual([kind, name, source], ["spell", "mage hand", "xphb"]);
	for (const other of [link("bestiary.html", "goblin_mm"), link("spells.html", "mage"), link("spells.html", "%E0%A4%A"), element({})]) assert.equal(linkOf(other, {}), null);
});
