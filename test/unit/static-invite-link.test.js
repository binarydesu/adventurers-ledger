// The settings of a party in its invite link.
import {test} from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import {packInvite, parseInvite, settingsOf} from "../../client/src/backend/static/invite.js";
import {INVITE_SOURCES} from "../../client/src/backend/static/invite-sources.js";

const INVITE = `${"A".repeat(26)}.${"B".repeat(26)}`;
const partyOf = more => ({id: "party0000001", name: "Die Gefährten 🐉", ruleset: "2024", sourcePolicy: {mode: "whitelist", list: ["XPHB", "TST", "Größe"]}, ...more});
const roundTrip = (party, more = {}) => settingsOf(`https://site.example/ledger.html#/join/${packInvite(INVITE, {party: partyOf(party), dm: "Mira", ...more})}`);

test("a link has the settings of the party, for both versions of the rules", () => {
	for (const [ruleset, variants] of [["2014", {rests: "gritty", critical: "perkins"}], ["2024", {mastery: "off", critical: "double"}]]) {
		const {party} = roundTrip({ruleset, variants, leveling: {mode: "milestone", averageHp: true, multiclass: false}, playersAddItems: false});
		assert.deepEqual([party.id, party.name, party.dm, party.ruleset], ["party0000001", "Die Gefährten 🐉", "Mira", ruleset]);
		assert.deepEqual(party.sourcePolicy, {mode: "whitelist", list: ["XPHB", "TST", "Größe"]});
		assert.deepEqual(party.variants, variants);
		assert.deepEqual(party.leveling, {mode: "free", averageHp: true, multiclass: false, steps: null});
		assert.equal(party.playersAddItems, false);
	}
	assert.deepEqual(roundTrip({sourcePolicy: {mode: "all", list: []}}).party.sourcePolicy, {mode: "all", list: []});
	assert.equal(roundTrip({}).party.leveling, null);
});

test("a link has the homebrew and the address of the data", () => {
	const source = {kind: "login", url: "https://data.example/5e/", images: null};
	const {brews, source: from} = roundTrip({}, {brews: ["MyBrew", "Other"], source: {...source, login: {user: "me", pass: "secret"}}});
	assert.deepEqual(brews, ["MyBrew", "Other"]);
	assert.deepEqual(from, {...source, brews: []});
	assert.equal(roundTrip({}, {source: {kind: "zip"}}).source, null);
});

test("the invite counts with and without settings", () => {
	const link = packInvite(INVITE, {party: partyOf(), dm: "Mira"});
	assert.deepEqual(parseInvite(link), {code: "A".repeat(26), secret: "B".repeat(26)});
	assert.equal(settingsOf(INVITE), null);
});

test("a damaged or foreign link has no settings", () => {
	const pack = parts => `${INVITE}?p=${Buffer.from(JSON.stringify(parts)).toString("base64url")}`;
	const good = [1, "party0000001", "A", "B", 2024, 1, "", ["TST"], 0, [0, 1, 1], [], 0];
	assert.equal(settingsOf(pack(good)).party.name, "A");
	const link = packInvite(INVITE, {party: partyOf(), dm: "Mira"});
	const bad = [link.slice(0, -9), pack({}), pack([2, ...good.slice(1)]), pack(good.with(1, "../x")), pack(good.with(4, 2030)), pack(good.with(5, 7)), pack(good.with(9, 0)),
		pack(good.with(11, ["url", "javascript:alert(1)", 0])), pack(good.with(6, "_".repeat(200))), `${INVITE}?p=%%%`];
	for (const text of bad) assert.equal(settingsOf(text), null, text);
	const many = settingsOf(pack(good.with(7, Array(400).fill("X")).with(10, [5, null, "ok", ...Array(150).fill("Y")])));
	assert.deepEqual([many.party.sourcePolicy.list.length, many.brews[0], many.brews.length], [300, "ok", 100]);
});

test("all official books and 15 homebrew sources stay below 500 characters", () => {
	const brews = Array.from({length: 15}, (_, i) => `BrewOf${i}xy`);
	assert.ok(packInvite(INVITE, {party: partyOf({sourcePolicy: {mode: "whitelist", list: INVITE_SOURCES}}), dm: "Mira", brews}).length < 500);
});

test("the order of the books in the links never changes", () => {
	const known = INVITE_SOURCES.slice(0, 186);
	assert.equal(crypto.createHash("sha256").update(known.join(" ")).digest("hex"), "3172779b8cbb06a3a5b72f0c1a3a6380bdb39e341f13e884befe9de0b11133fc", "add a book only at the end");
	assert.equal(new Set(INVITE_SOURCES).size, INVITE_SOURCES.length);
});
