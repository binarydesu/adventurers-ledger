// The text of a prerequisite, which the lists and the details share.
import {test} from "node:test";
import assert from "node:assert/strict";
import {PREREQUISITE_KINDS, featCategoryName, prerequisiteText} from "../../shared/prerequisite.js";

const EXAMPLES = [
	[{level: 4}, "Level 4"],
	[{level: {level: 5, class: {name: "Warlock"}}}, "Warlock level 5"],
	[{pact: "Tome"}, "Pact of the Tome"],
	[{pact: "Pact of Alchemy"}, "Pact of Alchemy"],
	[{patron: "The Old One"}, "The Old One patron"],
	[{spell: ["spark bolt#c", {choose: "level=0", entry: "a {@b loud} cantrip"}]}, "Spark Bolt or a loud cantrip"],
	[{spell: ["{@spell Acid Test|TST}"]}, "Acid Test"],
	[{feat: ["initiate|tst|Initiate (Moon)"]}, "Initiate (Moon)"],
	[{optionalfeature: ["thirsty blade|tst"]}, "Thirsty Blade"],
	[{feature: ["Fighting Style"]}, "Fighting Style"],
	[{featCategory: ["O"]}, "Origin feat"],
	[{featCategory: [{category: "O", count: 2}]}, "2 Origin feat"],
	[{exclusiveFeatCategory: ["D"]}, "No other Dragonmark feat"],
	[{race: [{name: "elf", subrace: "high"}, {name: "gnome"}]}, "Elf High or Gnome"],
	[{species: [{name: "elf"}]}, "Elf"],
	[{background: [{name: "Sage", displayEntry: "{@background Sage|TST}"}]}, "Sage"],
	[{ability: [{str: 13, con: 13}, {dex: 13}]}, "Str 13 and Con 13 or Dex 13"],
	[{proficiency: [{armor: "medium"}, {weaponGroup: "martial"}]}, "medium armor proficiency or martial weapon proficiency"],
	[{spellcasting: true, spellcasting2020: true}, "Spellcasting"],
	[{spellcastingFeature: true}, "Spellcasting"],
	[{spellcastingPrepared: true}, "Spellcasting"],
	[{spellcastingFocus: true}, "Spellcasting focus"],
	[{psionics: true}, "Psionics"],
	[{alignment: ["L", "NX", "C", "NY", "E"]}, "Alignment: lawful, neutral, chaotic, evil"],
	[{group: ["expert", "mage"]}, "Expert or Mage group"],
	[{campaign: ["Testland"]}, "Testland campaign"],
	[{culture: ["River"]}, "River culture"],
	[{membership: ["Guild"]}, "Membership in the Guild"],
	[{item: ["a suit of armor"]}, "a suit of armor"],
	[{other: "No {@i other} mark"}, "No other mark"],
	[{otherSummary: {entry: "When you {@b rest}", entrySummary: "Special"}}, "When you rest"],
];

test("each kind of prerequisite has a text", () => {
	for (const [p, text] of EXAMPLES) assert.equal(prerequisiteText([p]), text);
	const covered = new Set(EXAMPLES.flatMap(([p]) => Object.keys(p)));
	assert.deepEqual(PREREQUISITE_KINDS.filter(kind => !covered.has(kind)), []);
});

test("one entry is enough, and an entry can want several things", () => {
	assert.equal(prerequisiteText([{level: 8}, {level: 4, ability: [{str: 13}]}]), "Level 8 or Level 4, Str 13");
	for (const none of [undefined, null, [], "x", [{}], [null], [{toString: 1}]]) assert.equal(prerequisiteText(none), "");
});

test("a feat category without a name of its own shows its code", () => {
	assert.deepEqual(["O", "FS:P", "DG", "Wild Talent", undefined, "constructor"].map(featCategoryName), ["Origin", "Fighting Style", "Dark Gift", "Wild Talent", "", "constructor"]);
});
