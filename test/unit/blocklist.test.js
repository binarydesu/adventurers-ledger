import test from "node:test";
import assert from "node:assert/strict";
import {BLOCKLIST_LIMITS, BlocklistError, parseBlocklist, parseBlocklistText, mergeIntoContentPolicy, mergeIntoSourcePolicy} from "../../shared/engine/blocklist.js";
import {normaliseContentPolicy} from "../../server/data/content-policy.js";
import {POLICY_KINDS} from "../../shared/engine/sources.js";

// As in real data, the id of a source differs from its abbreviation. Only the id counts.
const SOURCES = [
	{id: "MockCoreBook", abbreviation: "MCB"},
	{id: "MockWorld", abbreviation: "MW"},
	{id: "Mock Brew: Two", abbreviation: "MB2"},
];
const IDS = SOURCES.map(s => s.id);

const whole = source => ({displayName: "*", hash: "*", category: "*", source, isAuto: false});
const single = (category, displayName, source) => ({displayName, hash: "mock%20hash_mock", category, source, isAuto: false});
const file = (...blocklist) => ({fileType: "content-blocklist", moduleVersion: "3.15.6-test", blocklist});
const parse = (...entries) => parseBlocklist(file(...entries), IDS);
const reasons = res => res.skipped.map(s => s.reason);

test("blocklist: a whole source is matched by id without regard to case, with the spelling of our data, once", () => {
	const res = parse(whole("mockcorebook"), whole("MOCKCOREBOOK"), whole("mock brew: two"));
	assert.deepEqual(res.sources, ["MockCoreBook", "Mock Brew: Two"]);
	assert.deepEqual(res.entities, []);
	assert.deepEqual(res.skipped, []);
	assert.deepEqual(res.unknownSources, []);
});

test("blocklist: a source that is not in the data is listed once, and an abbreviation is no id", () => {
	const res = parse(whole("NotHere"), whole("nothere"), whole("MCB"), whole("MockWorld"));
	assert.deepEqual(res.sources, ["MockWorld"]);
	assert.deepEqual(res.unknownSources, ["NotHere", "MCB"]);
	assert.deepEqual(res.skipped, []);
});

test("blocklist: single entries of every kind of the content policy, once", () => {
	const entries = POLICY_KINDS.map(kind => single(kind, `Mock ${kind}`, "mockworld"));
	const res = parse(...entries, single("spell", "MOCK SPELL", "MockWorld"));
	assert.deepEqual(res.entities, POLICY_KINDS.map(kind => ({kind, name: `Mock ${kind}`, source: "MockWorld"})));
	assert.deepEqual(res.sources, []);
	assert.deepEqual(res.skipped, []);
});

test("blocklist: a single entry of a source that is not in the data is skipped and reported", () => {
	const res = parse(single("spell", "Mock Bolt", "NotHere"), single("feat", "Mock Feat", "MW"));
	assert.deepEqual(res.entities, []);
	assert.deepEqual(reasons(res), ["unknownSource", "unknownSource"]);
	assert.deepEqual(res.unknownSources, ["NotHere", "MW"]);
});

test("blocklist: other categories are skipped, never guessed", () => {
	const others = ["subrace", "classFeature", "subclassFeature", "itemGroup", "condition", "Spell", "creature"];
	const res = parse(...others.map(category => single(category, "Mock Thing", "MockWorld")));
	assert.deepEqual(res.entities, []);
	assert.deepEqual(res.skipped, others.map(category => ({reason: "category", category})));
});

test("blocklist: a rule with * that the app cannot express is skipped", () => {
	const res = parse(
		{displayName: "*", hash: "*", category: "spell", source: "MockWorld"},
		{displayName: "Mock Bolt", hash: "*", category: "spell", source: "MockWorld"},
		{displayName: "*", hash: "mock_hash", category: "spell", source: "MockWorld"},
		{displayName: "Mock Bolt", hash: "mock_hash", category: "spell", source: "*"},
		{displayName: "Mock Bolt", hash: "mock_hash", category: "*", source: "MockWorld"},
		whole("*"),
	);
	assert.deepEqual(res.sources, []);
	assert.deepEqual(res.entities, []);
	assert.deepEqual(reasons(res), Array(6).fill("wildcard"));
	assert.deepEqual(res.unknownSources, []);
});

test("blocklist: entries with wrong types, too long texts or forbidden characters are skipped", () => {
	const bad = [
		null, 5, "MockWorld", [], {},
		{displayName: "*", hash: "*", category: "*"},
		{displayName: "*", category: "*", source: "MockWorld"},
		{displayName: "*", hash: "*", category: ["*"], source: "MockWorld"},
		{displayName: 7, hash: "h", category: "spell", source: "MockWorld"},
		whole("Mock<World>"),
		whole("x".repeat(81)),
		whole(""),
		single("spell", "x".repeat(201), "MockWorld"),
		single("spell", "   ", "MockWorld"),
		single("spell", `Mock${String.fromCharCode(0x202e)}Bolt`, "MockWorld"),
		single("spell", "Mock\nBolt", "MockWorld"),
		single("spell", "Mock Bolt", "Mock\u0000World"),
		single("c".repeat(61), "Mock Bolt", "MockWorld"),
		single("spe\u0007ll", "Mock Bolt", "MockWorld"),
	];
	const res = parse(...bad);
	assert.deepEqual(reasons(res), Array(bad.length).fill("invalid"));
	assert.deepEqual(res.sources, []);
	assert.deepEqual(res.entities, []);
	assert.deepEqual(res.unknownSources, []);
	assert.equal(parse(single("spell", "x".repeat(200), "MockWorld")).entities.length, 1, "200 characters are allowed");
});

test("blocklist: names of Object.prototype are no kinds, sources or entry names", () => {
	const keys = ["__proto__", "constructor", "toString", "hasOwnProperty", "prototype"];
	for (const k of keys) {
		const res = parse(whole(k), single(k, "Mock Bolt", "MockWorld"), single("spell", k, "MockWorld"), single("spell", "Mock Bolt", k));
		assert.deepEqual(res.sources, [], k);
		assert.deepEqual(res.entities, [], k);
		assert.deepEqual(res.unknownSources, [], k);
		assert.equal(res.skipped.length, 4, k);
	}
	// Even when the data had such an id, the parser must not take it.
	assert.deepEqual(parseBlocklist(file(whole("constructor")), ["constructor"]).sources, []);
	// A "__proto__" member from JSON.parse is an own property. It gives the entry no fields.
	const res = parseBlocklist(JSON.parse(`{"fileType":"content-blocklist","blocklist":[{"__proto__":{"category":"*","hash":"*","source":"MockWorld","displayName":"*"}}]}`), IDS);
	assert.deepEqual(reasons(res), ["invalid"]);
	assert.equal({}.category, undefined);
});

test("blocklist: another file is refused as a whole", () => {
	const refused = code => err => err instanceof BlocklistError && err.code === code;
	for (const doc of [null, 5, "content-blocklist", [], {}, {blocklist: []}, {fileType: "homebrew", blocklist: []}, {fileType: "content-blocklist"}, {fileType: "content-blocklist", blocklist: {}}]) {
		assert.throws(() => parseBlocklist(doc, IDS), refused("notBlocklist"), JSON.stringify(doc));
	}
	assert.equal(BLOCKLIST_LIMITS.entries, 10000);
	assert.throws(() => parseBlocklist(file(...Array(10001).fill(whole("MockWorld"))), IDS), refused("tooMany"));
	assert.deepEqual(parseBlocklist(file(...Array(10000).fill(whole("MockWorld"))), IDS).sources, ["MockWorld"]);
});

test("blocklist: the text of a file has a size limit and must be JSON", () => {
	const refused = code => err => err instanceof BlocklistError && err.code === code;
	assert.equal(BLOCKLIST_LIMITS.bytes, 2 * 1024 * 1024);
	assert.throws(() => parseBlocklistText("not json", IDS), refused("notJson"));
	assert.throws(() => parseBlocklistText("[".repeat(100000), IDS), refused("notJson"));
	// The limit counts bytes: this text has fewer characters than the limit.
	assert.throws(() => parseBlocklistText(`"${"é".repeat(1.1 * 1024 * 1024)}"`, IDS), refused("tooLarge"));
	assert.deepEqual(parseBlocklistText(String.fromCharCode(0xfeff) + JSON.stringify(file(whole("mockworld"))), IDS).sources, ["MockWorld"], "a byte order mark is fine");
});

const PARSED = {sources: ["MockCoreBook", "MockWorld"], entities: [{kind: "spell", name: "Mock Bolt", source: "Mock Brew: Two"}], skipped: [], unknownSources: []};
const frozen = v => {
	if (v && typeof v === "object") {
		for (const x of Object.values(v)) frozen(x);
		Object.freeze(v);
	}
	return v;
};

test("merge into a block list: sources and entries are added once, whatever their case", () => {
	const policy = frozen({mode: "blacklist", sources: ["mockworld", "Other"], entities: [{kind: "feat", name: "Mock Feat", source: "MockWorld"}]});
	const res = mergeIntoContentPolicy(policy, frozen(structuredClone(PARSED)));
	assert.deepEqual(res.policy, {mode: "blacklist", sources: ["mockworld", "Other", "MockCoreBook"], entities: [...policy.entities, PARSED.entities[0]]});
	assert.deepEqual(res.sources, {blocked: 1, already: 1});
	assert.deepEqual(res.entities, {blocked: 1, already: 0});
	assert.equal(res.problem, null);
	const again = mergeIntoContentPolicy(res.policy, {...PARSED, entities: [{kind: "spell", name: "MOCK BOLT", source: "mock brew: two"}]});
	assert.deepEqual(again.policy, res.policy);
	assert.deepEqual(again.sources, {blocked: 0, already: 2});
	assert.deepEqual(again.entities, {blocked: 0, already: 1});
});

test("merge into an allow list: the sources leave the list, and single entries are blocked", () => {
	const policy = frozen({mode: "whitelist", sources: ["mockworld", "Mock Brew: Two"], entities: []});
	const res = mergeIntoContentPolicy(policy, PARSED);
	assert.deepEqual(res.policy, {mode: "whitelist", sources: ["Mock Brew: Two"], entities: PARSED.entities});
	assert.deepEqual(res.sources, {blocked: 1, already: 1});
	assert.deepEqual(res.entities, {blocked: 1, already: 0});
	assert.equal(res.problem, null);
});

test("merge into an allow list: it never becomes empty, because an empty list allows every source", () => {
	// The server reads an empty allow list as "no limit". So no import can remove sources from it.
	const open = mergeIntoContentPolicy({mode: "whitelist", sources: [], entities: []}, PARSED);
	assert.equal(open.problem, "allowListOpen");
	assert.deepEqual(open.policy, {mode: "whitelist", sources: [], entities: PARSED.entities});
	assert.deepEqual(open.sources, {blocked: 0, already: 0});
	// Removing the last allowed source would allow everything: the sources stay as they are.
	const emptied = mergeIntoContentPolicy({mode: "whitelist", sources: ["MockWorld"], entities: []}, PARSED);
	assert.equal(emptied.problem, "allowListEmptied");
	assert.deepEqual(emptied.policy, {mode: "whitelist", sources: ["MockWorld"], entities: PARSED.entities});
	assert.deepEqual(emptied.sources, {blocked: 0, already: 0});
	// Without sources in the file there is no problem.
	assert.equal(mergeIntoContentPolicy({mode: "whitelist", sources: [], entities: []}, {...PARSED, sources: []}).problem, null);
});

test("merge into the content policy: a result over the server limits changes nothing", () => {
	const many = n => Array.from({length: n}, (_, i) => ({kind: "spell", name: `Mock ${i}`, source: "MockWorld"}));
	const policy = {mode: "blacklist", sources: [], entities: many(5000)};
	const res = mergeIntoContentPolicy(policy, PARSED);
	assert.equal(res.problem, "tooLong");
	assert.equal(res.policy, policy);
	assert.deepEqual([res.sources.blocked, res.entities.blocked], [0, 0]);
	assert.equal(mergeIntoContentPolicy({mode: "blacklist", sources: Array.from({length: 1999}, (_, i) => `S${i}`), entities: []}, PARSED).problem, "tooLong");
});

test("merge into a party: from \"all sources\" it starts a new block list", () => {
	// The list of a party with "all sources" is not in use. Old checks in it must not come back.
	const res = mergeIntoSourcePolicy(frozen({mode: "all", list: ["OldCheck"]}), PARSED.sources);
	assert.deepEqual(res.policy, {mode: "blacklist", list: ["MockCoreBook", "MockWorld"]});
	assert.deepEqual(res.sources, {blocked: 2, already: 0});
	assert.equal(res.problem, null);
	const none = {mode: "all", list: []};
	assert.equal(mergeIntoSourcePolicy(none, []).policy, none);
});

test("merge into a party: block list and allow list", () => {
	const black = mergeIntoSourcePolicy(frozen({mode: "blacklist", list: ["mockworld"]}), PARSED.sources);
	assert.deepEqual(black.policy, {mode: "blacklist", list: ["mockworld", "MockCoreBook"]});
	assert.deepEqual(black.sources, {blocked: 1, already: 1});
	const white = mergeIntoSourcePolicy(frozen({mode: "whitelist", list: ["MOCKWORLD", "Other"]}), PARSED.sources);
	assert.deepEqual(white.policy, {mode: "whitelist", list: ["Other"]});
	assert.deepEqual(white.sources, {blocked: 1, already: 1});
});

test("merge into a party: an allow list without any source, or a list over 300, changes nothing", () => {
	const policy = {mode: "whitelist", list: ["MockWorld"]};
	const emptied = mergeIntoSourcePolicy(policy, PARSED.sources);
	assert.equal(emptied.problem, "allowListEmptied");
	assert.equal(emptied.policy, policy);
	assert.deepEqual(emptied.sources, {blocked: 0, already: 0});
	const full = {mode: "blacklist", list: Array.from({length: 299}, (_, i) => `S${i}`)};
	const long = mergeIntoSourcePolicy(full, PARSED.sources);
	assert.equal(long.problem, "tooLong");
	assert.equal(long.policy, full);
});

test("a base item is blocked by its own kind and, as in 5etools, by the kind \"item\"", () => {
	const blade = {name: "Test Blade", source: "TST"};
	for (const kind of ["item", "baseitem"]) assert.equal(normaliseContentPolicy({entities: [{kind, ...blade}]}).blocks("baseitem", blade), true, kind);
	assert.equal(normaliseContentPolicy({entities: [{kind: "baseitem", ...blade}]}).blocks("item", blade), false);
	assert.equal(normaliseContentPolicy({entities: [{kind: "spell", ...blade}]}).blocks("baseitem", blade), false);
});
