// Where a list has the same thing from several books, the book of the rules version comes first.
import {before, test} from "node:test";
import assert from "node:assert/strict";
import {fixtureIndex, seededRand} from "../helpers/helpers.mjs";
import {coreFirst, onlyCore} from "../../shared/engine/core-books.js";
import {equipmentTypeOptions} from "../../shared/engine/items.js";
import {randomStartingEquipment} from "../../shared/engine/random-character.js";
import {fill} from "../../shared/engine/decisions.js";
import {subclassKey} from "../../shared/engine/data-index.js";
import {newCharacter} from "../../shared/character.js";

let idx;
before(async () => {
	({idx} = await fixtureIndex());
});

const YEARS = [["2014", "PHB", "DMG", "classic"], ["2024", "XPHB", "XDMG", "one"]];
const weapon = (name, source, more) => ({name, source, type: "M", rarity: "none", weaponCategory: "martial", weapon: true, dmg1: "1d8", dmgType: "S", ...more});
/** The test data with these weapons as the only ones. */
const withWeapons = weapons => ({...idx, items: new Map(), baseitems: new Map(weapons.map(w => [`${w.name}|${w.source}`.toLowerCase(), w]))});
const armory = ([, handbook, guide, edition]) => withWeapons([
	weapon("Ray Gun", guide, {age: "futuristic", edition}),
	weapon("Hand Cannon", guide, {age: "renaissance", edition}),
	weapon("Broad Blade", handbook, {edition}),
	weapon("Brew Blade", "HBArms"),
	weapon("Brew Blaster", "HBArms", {age: "modern"}),
]);

test("the same name in several books: the handbook of the rules version stands first, then the other core books", () => {
	const names = (year, list) => list.map(([name, source]) => ({name, source})).sort(coreFirst(year)).map(e => `${e.name} ${e.source}`);
	const elves = [["Elf", "LFL"], ["Elf", "PHB"], ["Elf", "XPHB"], ["Dwarf", "HB"], ["Elf", "AAA"]];
	assert.deepEqual(names("2024", elves), ["Dwarf HB", "Elf XPHB", "Elf AAA", "Elf LFL", "Elf PHB"]);
	assert.deepEqual(names("2014", elves), ["Dwarf HB", "Elf PHB", "Elf AAA", "Elf LFL", "Elf XPHB"]);
	assert.deepEqual(names("2014", [["Elf", "HB"], ["Elf", "TCE"], ["Elf", "PHB"]]), ["Elf PHB", "Elf TCE", "Elf HB"]);
});

test("only the best books of a list: homebrew stays when nothing else is there", () => {
	const only = (year, sources) => onlyCore(sources, year, s => s);
	assert.deepEqual(only("2014", ["HB", "XPHB", "PHB", "XGE"]), ["PHB"]);
	assert.deepEqual(only("2024", ["HB", "XGE"]), ["HB", "XGE"]);
	assert.deepEqual(only("2024", []), []);
});

for (const year of YEARS) {
	const [ruleset, handbook, guide] = year;
	const offered = policy => equipmentTypeOptions(armory(year), ruleset, "weaponMartial", policy);
	const own = name => `${name}|${name.startsWith("brew") ? "hbarms" : name === "broad blade" ? handbook.toLowerCase() : guide.toLowerCase()}`;

	test(`${ruleset}: the starting equipment has no weapons of later ages`, () => {
		assert.deepEqual(offered(), ["brew blade", "broad blade"].map(own));
		assert.deepEqual(offered({mode: "blacklist", list: []}), ["brew blade", "broad blade"].map(own));
		assert.deepEqual(offered({mode: "whitelist", list: [handbook, guide]}), ["broad blade"].map(own), "the core books have them only as an idea for the DM");
	});

	test(`${ruleset}: a homebrew book that is on the list of allowed books gives all of its weapons`, () => {
		assert.deepEqual(offered({mode: "whitelist", list: [handbook, "hbarms"]}), ["brew blade", "brew blaster", "broad blade"].map(own));
		assert.deepEqual(offered({mode: "blacklist", list: ["HBArms"]}), ["broad blade"].map(own));
	});

	test(`${ruleset}: a list is never empty because of these rules`, () => {
		const guns = withWeapons([weapon("Brew Blaster", "HBArms", {age: "modern"})]);
		assert.deepEqual(equipmentTypeOptions(guns, ruleset, "weaponMartial"), ["brew blaster|hbarms"]);
		assert.deepEqual(offered({mode: "whitelist", list: ["OTHER"]}), offered());
	});

	test(`${ruleset}: random starting equipment takes a weapon of the handbook, or homebrew if there is no other`, () => {
		const startingEquipment = [{_: [{equipmentType: "weaponMartial"}]}];
		const pickFrom = data => {
			const classes = new Map([["knight|hb", {name: "Knight", source: "HB", startingEquipment, hd: {faces: 8}, classFeatures: []}]]);
			const char = {...newCharacter({ruleset}), levels: [{class: "knight|hb", hp: null}]};
			return new Set([1, 2, 3, 4, 5, 6].flatMap(seed => randomStartingEquipment(char, {...data, classes}, {rand: seededRand(seed)}).inventory.map(e => e.ref)));
		};
		assert.deepEqual([...pickFrom(armory(year))], [own("broad blade")]);
		assert.deepEqual([...pickFrom(withWeapons([weapon("Brew Blade", "HBArms")]))], ["brew blade|hbarms"]);
	});
}

test("a quick build takes the subclass and the subspecies of the handbook, a random one takes any", () => {
	const own = idx.subclassesByClass.get("fighter|tst");
	const [last] = own.slice(-1);
	const inHandbook = {...last, source: "XPHB"};
	const key = subclassKey(inHandbook);
	assert.ok(own.length > 1, "the test data has two subclasses of the fighter");
	const data = {
		...idx,
		subclasses: new Map([...idx.subclasses, [key, inHandbook]]),
		subclassesByClass: new Map([...idx.subclassesByClass, ["fighter|tst", [...own.slice(0, -1), inHandbook]]]),
	};
	const char = {...newCharacter({ruleset: "2024"}), species: {key: "testling|tst"}, background: {key: "sentinel|tst"}, levels: Array.from({length: 5}, () => ({class: "fighter|tst", hp: null}))};
	const picked = more => new Set(Array.from({length: 12}, (_, i) => fill(char, data, {rand: seededRand(i + 1), ...more}).char.subclasses["fighter|tst"]));
	assert.deepEqual([...picked({prefersCore: true})], [key]);
	assert.ok(picked({}).size > 1);
});
