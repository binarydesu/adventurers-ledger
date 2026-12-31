// A feat or an option that asks for another feat, a feature, a background, a pact, a spell or a level in a class: the sheet warns
// when the character does not have it. What the data does not have, and what the app cannot check, gives no warning.
import test from "node:test";
import assert from "node:assert/strict";
import {evaluate} from "../../shared/engine/evaluate.js";
import {fill} from "../../shared/engine/decisions.js";
import {newCharacter} from "../../shared/character.js";
import {fixtureIndex, seededRand} from "../helpers/helpers.mjs";

const {idx} = await fixtureIndex();
const MAPS = ["classes", "subclasses", "races", "backgrounds", "feats", "optionalfeatures", "classFeatures", "spells"];
const own = {...idx, ...Object.fromEntries(MAPS.map(name => [name, new Map(idx[name])]))};

// The same entries exist for both rules: the source TS1 is of the 2014 rules, and TST with a category or "one" of 2024.
const RULES = [
	{ruleset: "2014", src: "TS1", edition: "classic"},
	{ruleset: "2024", src: "TST", edition: "one"},
];
const add = (map, src, name, more) => own[map].set(`${name}|${src}`.toLowerCase(), {name, source: src, entries: [], ...more});
const classLevel = (level, name) => ({level, class: {name}});

for (const {src, edition} of RULES) {
	const feat = (name, prerequisite, more) => add("feats", src, name, {category: "G", edition, prerequisite, ...more});
	feat("Spark", undefined);
	feat("Spark Adept", [{feat: [`spark|${src}|spark (blue)`]}]);
	feat("Lost Adept", [{feat: ["nowhere|zzz"]}]);
	feat("Stylist", [{feature: ["Fighting Style"]}]);
	feat("Dreamer", [{feature: ["A dream of the sea"]}]);
	feat("Knighted", [{background: [{name: "Knight", displayEntry: "{@background Knight}"}]}]);
	feat("Knight Or Soldier", [{background: [{name: "Knight"}]}, {proficiency: [{weaponGroup: ["martial"]}]}]);
	feat("Late Warlock", [{level: classLevel(2, "Hexer")}]);
	feat("Mark One", [{exclusiveFeatCategory: ["D"]}], {category: "D"});
	feat("Mark Two", [{exclusiveFeatCategory: ["D"]}], {category: "D"});
	feat("Marked", [{featCategory: ["D"]}]);
	feat("Odd", [{group: ["moon circle"], psionics: true, alignment: ["L"], campaign: ["Test"], other: "Ask your DM"}]);
	const option = (name, prerequisite, type = "INV") => add("optionalfeatures", src, name, {edition, featureType: [type], prerequisite});
	option("Pact of the Blade", undefined, edition === "one" ? "INV" : "PB");
	option("Plain", undefined);
	option("Early", [{level: classLevel(2, "Hexer")}]);
	option("Late", [{level: classLevel(5, "Hexer")}]);
	option("Numbered", [{level: 5}]);
	option("Bladed", [{pact: "Blade"}]);
	option("Starred", [{pact: "Unknown Star"}]);
	option("Thirsting", [{optionalfeature: [`pact of the blade|${src}`]}]);
	option("Armored", [{item: ["A suit of armor"], patron: "The Deep"}]);
	const spell = (name, more) => add("spells", src, name, {level: 0, school: "V", _classes: [`hexer|${src}`.toLowerCase()], ...more});
	spell("Hex Ray", {damageInflict: ["force"], spellAttack: ["R"]});
	spell("Hex Cloud", {damageInflict: ["poison"], savingThrow: ["constitution"]});
	spell("Hex Light");
	spell("Priest Ray", {damageInflict: ["radiant"], spellAttack: ["R"], _classes: [`cleric|${src}`.toLowerCase()]});
	for (const name of ["Hex Ray", "Hex Cloud", "Hex Light", "Priest Ray"]) feat(`Gift of ${name}`, undefined, {additionalSpells: [{known: {_: [`${name}|${src}#c`]}}]});
	const cantrip = (words, more = "") => ({choose: `level=0|class=Hexer${more}`, entry: `a Hexer Cantrip That ${words}`});
	option("Ray Trick", [{spell: ["hex ray#c"]}]);
	option("Other Ray Trick", [{spell: [`hex ray|${src}#c`]}]);
	option("Damage Trick", [{spell: [cantrip("Deals Damage")]}]);
	option("Attack Trick", [{spell: [cantrip("Deals Damage via an Attack Roll", "|spell attack=m;r;o")]}]);
	option("Strange Trick", [{spell: ["no such spell#c", {choose: "level=0|class=Nobody"}, {entry: "a spell of the moon"}]}]);
	option("Hex Trick", [{spell: ["hex mark/curse#x"]}]);
	spell("Hex Mark", {level: 1});
	feat("Gift of Hex Mark", undefined, {additionalSpells: [{known: {_: [`hex mark|${src}`]}}]});
	feat("Gift of Curses", undefined, {entries: ["You can curse a creature that you see."]});
	option("Full Name", [{pact: "Pact of the Blade"}]);
	option("Tagged", [{feature: [`{@optfeature Pact of the Blade|${src}}`]}]);
	// Only the other rules version has this pact, so nobody can take it here.
	option("Branded", [{pact: edition === "one" ? "Old Brand" : "New Brand"}]);
	option(edition === "one" ? "Pact of the New Brand" : "Pact of the Old Brand", undefined);
	// The text of a feature offers these two. Only the pact is in a Pool of the class too.
	option("Text Blade", undefined, "TXT");
	option("Text Bladed", [{optionalfeature: [`text blade|${src}`]}]);
	option("Text Tagged", [{feature: [`{@optfeature Text Blade|${src}}`]}]);
	// A feature of another class has the same name.
	option("Text Named", [{feature: ["Text Blade"]}]);
	own.classFeatures.set(`text blade|duelist|${src}|9|${src}`.toLowerCase(), {name: "Text Blade", source: src, className: "Duelist", classSource: src, level: 9, entries: []});
	add("backgrounds", src, "Knight", {edition});
	add("backgrounds", src, "Farmer", {edition});
	const progression = (name, featureType, count) => ({name, featureType: [featureType], progression: {1: count}});
	const hexer = {edition, hd: {number: 1, faces: 8}, proficiency: ["wis", "cha"], classFeatures: []};
	add("classes", src, "Hexer", {...hexer, optionalfeatureProgression: [progression("Tricks", "INV", 3), progression("Pact", "PB", 1)]});
	add("classes", src, "Drifter", hexer);
	const focus = {name: "Pact Focus", source: src, className: "Focused", classSource: src, level: 1};
	const offers = ["Text Blade", "Pact of the Blade"].map(name => ({type: "refOptionalfeature", optionalfeature: `${name}|${src}`}));
	own.classFeatures.set(`pact focus|focused|${src}|1|${src}`.toLowerCase(), {...focus, entries: [{type: "options", count: 1, entries: offers}]});
	const focused = [progression("Tricks", "INV", 3), progression("Pact", "PB", 1)];
	add("classes", src, "Focused", {...hexer, classFeatures: [`Pact Focus|Focused|${src}|1`], optionalfeatureProgression: focused});
	add("classes", src, "Duelist", {...hexer, classFeatures: [`Fighting Style|Duelist|${src}|1`]});
	own.classFeatures.set(`fighting style|duelist|${src}|1|${src}`.toLowerCase(), {name: "Fighting Style", source: src, className: "Duelist", classSource: src, level: 1, entries: []});
	add("classes", src, "Marker", {...hexer, featProgression: [{name: "Mark", category: ["D"], progression: {1: 2}}]});
	add("classes", src, "Elder", {...hexer, optionalfeatureProgression: [progression("Secrets", "OLD", 1)]});
	option("Old Secret", [{level: classLevel(20, "Elder")}], "OLD");
	feat("Trickster", undefined, {optionalfeatureProgression: [{name: "Learned", featureType: ["INV"], progression: {"*": 1}}]});
}

for (const {ruleset, src} of RULES) {
	const key = name => `${name}|${src}`.toLowerCase();
	const levelsOf = list => list.flatMap(([cls, count]) => Array.from({length: count}, () => ({class: key(cls), hp: null})));
	const hero = ({levels = [["Hexer", 1]], feats = [], tricks = [], pact = [], ...more} = {}) => ({
		...newCharacter({ruleset, name: "P"}), levels: levelsOf(levels),
		pools: {
			"extra:feats": feats.map(key),
			[`opt:${key("Hexer")}:tricks`]: tricks.map(key),
			[`opt:${key("Hexer")}:pact`]: pact.map(key),
		},
		...more,
	});
	const warned = char => evaluate(char, own).warnings.filter(w => /^warn\.(feat|option)Prereq$/.test(w.key)).map(w => w.params.feat ?? w.params.option);
	const it = (name, run) => test(`${ruleset}: ${name}`, run);

	it("a feat that needs another feat", () => {
		assert.deepEqual(warned(hero({feats: ["Spark Adept"]})), ["Spark Adept"]);
		assert.deepEqual(warned(hero({feats: ["Spark Adept", "Spark"]})), []);
	});

	it("a feat that needs a class feature", () => {
		assert.deepEqual(warned(hero({feats: ["Stylist"]})), ["Stylist"]);
		assert.deepEqual(warned(hero({feats: ["Stylist"], levels: [["Duelist", 1]]})), []);
	});

	it("a feat that needs a background, also as one of two ways", () => {
		const with_ = (name, feat) => warned(hero({feats: [feat], ...(name ? {background: {key: key(name)}} : {})}));
		assert.deepEqual(with_("Farmer", "Knighted"), ["Knighted"]);
		assert.deepEqual(with_("Knight", "Knighted"), []);
		assert.deepEqual(with_(null, "Knighted"), [], "without a background, the player can still choose it");
		assert.deepEqual(with_("Farmer", "Knight Or Soldier"), ["Knight Or Soldier"]);
		assert.deepEqual(with_("Knight", "Knight Or Soldier"), []);
	});

	it("a feat that needs a level in a class counts this class only", () => {
		assert.deepEqual(warned(hero({feats: ["Late Warlock"], levels: [["Drifter", 3]]})), ["Late Warlock"]);
		assert.deepEqual(warned(hero({feats: ["Late Warlock"], levels: [["Drifter", 2], ["Hexer", 1]]})), ["Late Warlock"]);
		assert.deepEqual(warned(hero({feats: ["Late Warlock"], levels: [["Drifter", 1], ["Hexer", 2]]})), []);
	});

	it("a feat that needs a feat of a kind, or no other one of its kind", () => {
		assert.deepEqual(warned(hero({feats: ["Marked"]})), ["Marked"]);
		assert.deepEqual(warned(hero({feats: ["Marked", "Mark One"]})), []);
		assert.deepEqual(warned(hero({feats: ["Mark One", "Mark Two"]})), ["Mark One", "Mark Two"]);
	});

	it("an option over the level of its class", () => {
		assert.deepEqual(warned(hero({tricks: ["Plain", "Early", "Late"]})), ["Early", "Late"]);
		assert.deepEqual(warned(hero({tricks: ["Plain", "Early", "Late"], levels: [["Hexer", 2]]})), ["Late"]);
		assert.deepEqual(warned(hero({tricks: ["Late"], levels: [["Drifter", 4], ["Hexer", 4]]})), ["Late"], "the levels of another class do not count");
		assert.deepEqual(warned(hero({tricks: ["Late"], levels: [["Hexer", 5]]})), []);
	});

	it("a level without a class is the level of the character", () => {
		assert.deepEqual(warned(hero({tricks: ["Numbered"], levels: [["Hexer", 4]]})), ["Numbered"]);
		assert.deepEqual(warned(hero({tricks: ["Numbered"], levels: [["Drifter", 4], ["Hexer", 1]]})), []);
	});

	it("an option that needs a pact or another option", () => {
		const blade = ruleset === "2014" ? {pact: ["Pact of the Blade"]} : {};
		const tricks = [...(ruleset === "2024" ? ["Pact of the Blade"] : []), "Bladed", "Thirsting"];
		assert.deepEqual(warned(hero({tricks: ["Bladed", "Thirsting"]})), ["Bladed", "Thirsting"]);
		assert.deepEqual(warned(hero({tricks, ...blade})), []);
	});

	it("an option that needs a spell", () => {
		const tricks = ["Ray Trick", "Other Ray Trick", "Damage Trick", "Attack Trick"];
		const with_ = (...gifts) => warned(hero({tricks, feats: gifts.map(name => `Gift of ${name}`)}));
		assert.deepEqual(with_(), tricks);
		assert.deepEqual(with_("Hex Ray"), []);
		assert.deepEqual(with_("Hex Cloud"), ["Ray Trick", "Other Ray Trick", "Attack Trick"], "damage, but no attack roll");
		assert.deepEqual(with_("Hex Light"), tricks, "no damage");
		assert.deepEqual(with_("Priest Ray"), tricks, "a cantrip of another class");
	});

	it("an option that needs the spell Hex or a feature that curses", () => {
		assert.deepEqual(warned(hero({tricks: ["Hex Trick"]})), ["Hex Trick"]);
		assert.deepEqual(warned(hero({tricks: ["Hex Trick"], feats: ["Gift of Hex Mark"]})), []);
		assert.deepEqual(warned(hero({tricks: ["Hex Trick"], feats: ["Gift of Curses"]})), []);
	});

	it("no warning for a spell that the data does not have, or that only words name", () => {
		assert.deepEqual(warned(hero({tricks: ["Strange Trick"]})), []);
	});

	it("a pact with its full name or as a tag", () => {
		const blade = ruleset === "2014" ? {pact: ["Pact of the Blade"], tricks: ["Full Name", "Tagged"]} : {tricks: ["Pact of the Blade", "Full Name", "Tagged"]};
		assert.deepEqual(warned(hero({tricks: ["Full Name", "Tagged"]})), ["Full Name", "Tagged"]);
		assert.deepEqual(warned(hero(blade)), []);
	});

	it("no warning for a pact that only the other rules version has", () => {
		assert.deepEqual(warned(hero({tricks: ["Branded"]})), []);
	});

	it("no warning for an option that the player can get only from the text of a feature", () => {
		const focused = tricks => ({...hero({levels: [["Focused", 1]]}), pools: {[`opt:${key("Focused")}:tricks`]: tricks.map(key)}});
		assert.deepEqual(warned(focused(["Text Bladed", "Text Tagged", "Text Named"])), []);
		assert.deepEqual(warned(focused(["Bladed"])), ["Bladed"], "a Pool offers the pact, so the app knows whether it is there");
		assert.deepEqual(warned(hero({tricks: ["Text Bladed", "Text Tagged", "Text Named"]})), ["Text Bladed", "Text Tagged", "Text Named"], "no text offers it");
	});

	it("an option that a feat gives needs the class too", () => {
		const learned = trick => ({[`opt:feat|${`extra-trickster-${src}`.toLowerCase()}:learned`]: [key(trick)]});
		const char = (trick, levels) => {
			const base = hero({feats: ["Trickster"], levels});
			const {id} = evaluate(base, own).pools.find(p => p.params?.name === "Learned");
			return {...base, pools: {...base.pools, [id]: Object.values(learned(trick))[0]}};
		};
		assert.deepEqual(warned(char("Early", [["Drifter", 5]])), ["Early"]);
		assert.deepEqual(warned(char("Plain", [["Drifter", 5]])), []);
		assert.deepEqual(warned(char("Early", [["Hexer", 2]])), []);
	});

	it("what the DM gives as an option needs nothing", () => {
		const char = hero();
		assert.deepEqual(warned({...char, pools: {...char.pools, "extra:options": [key("Late")]}}), []);
	});

	it("no warning for what the data or the app does not know", () => {
		assert.deepEqual(warned(hero({feats: ["Lost Adept", "Dreamer", "Odd"], tricks: ["Starred", "Armored"]})), []);
	});

	it("the warning says what the feat or the option needs", () => {
		const {warnings} = evaluate(hero({feats: ["Knighted"], background: {key: key("Farmer")}, tricks: ["Late"]}), own);
		assert.deepEqual(warnings.filter(w => /Prereq$/.test(w.key)), [
			{key: "warn.optionPrereq", params: {option: "Late", needs: "Hexer level 5"}},
			{key: "warn.featPrereq", params: {feat: "Knighted", needs: "Knight"}},
		]);
	});

	it("a random character takes only options that it qualifies for, and it finds options that need another one", () => {
		const pool = `opt:${key("Hexer")}:tricks`;
		const taken = new Set();
		for (let seed = 1; seed <= 60; ++seed) {
			const {char, result} = fill(hero({levels: [["Hexer", 3]]}), own, {rand: seededRand(seed)});
			assert.deepEqual(warned(char), [], `seed ${seed}`);
			assert.equal(result.pools.find(p => p.id === pool).missing, false, `seed ${seed}`);
			for (const value of char.pools[pool]) taken.add(value);
		}
		assert.ok(taken.has(key("Thirsting")) && taken.has(key("Bladed")));
		assert.ok(!taken.has(key("Late")) && !taken.has(key("Numbered")));
	});

	it("a random character does not take two feats that rule each other out, and it leaves a Decision open that nothing fits", () => {
		for (let seed = 1; seed <= 10; ++seed) {
			const {char, result} = fill(hero({levels: [["Marker", 1]]}), own, {rand: seededRand(seed)});
			assert.deepEqual(warned(char), []);
			assert.deepEqual(result.choices.filter(c => c.id.includes(":mark:")).map(c => c.missing), [false, true]);
		}
		const {result} = fill(hero({levels: [["Elder", 1]]}), own, {rand: seededRand(1)});
		assert.deepEqual(result.pools.filter(p => p.missing).map(p => [p.params.name, p.unmet]), [["Secrets", [key("Old Secret")]]]);
	});
}
