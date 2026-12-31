// Weapons, armor, tools and the other gear of the free rules in the 5etools format.
import {entriesOf} from "./markdown.mjs";
import {AMMUNITION, AMMUNITION_KINDS, FOCUSES, gearName, HOLDS, KINDS, SIMPLE, TABLE_GEAR, typeOf} from "./gear-names.mjs";

const DAMAGE_TYPES = {
	acid: "A", bludgeoning: "B", cold: "C", fire: "F", force: "O", lightning: "L", necrotic: "N", piercing: "P", poison: "I", psychic: "Y",
	radiant: "R", slashing: "S", thunder: "T",
};
const PROPERTIES = {
	"ammunition": "A", "finesse": "F", "heavy": "H", "light": "L", "loading": "LD", "reach": "R", "thrown": "T", "two-handed": "2H", "versatile": "V",
};
const MEDIUM = ["Breastplate", "Chain Shirt", "Half Plate Armor", "Hide Armor", "Scale Mail"];
const HEAVY = ["Chain Mail", "Plate Armor", "Ring Mail", "Splint Armor"];
const RANGED = ["Blowgun", "Dart", "Hand Crossbow", "Heavy Crossbow", "Light Crossbow", "Longbow", "Musket", "Net", "Pistol", "Shortbow", "Sling"];
/** Properties that the table of weapons has and the source does not. */
const MORE_PROPERTIES = {2014: {"Lance": ["S"], "Net": ["S"]}, 2024: {}};
/** The weight of a living animal is no weight that somebody carries. */
const LIVESTOCK = ["Chicken", "Cow", "Goat", "Ox", "Pig", "Sheep"];
const STAFF = {weaponCategory: "simple", dmg1: "1d6", dmgType: "B", dmg2: "1d8", weapon: true, staff: true};
const FOCUS_GROUPS = {arcane: "Arcane Focus", druid: "Druidic Focus", holy: "Holy Symbol"};
/** The lists of base items have these types. The other gear stands in the list of items. */
const BASE_TYPES = ["A", "AT", "INS"];
const BASE_FOCUSES = [...FOCUSES.arcane, "Wooden Staff"];

const tag = edition => type => (edition.year === "2024" ? `${type}|${edition.player}` : type);
const capital = word => word[0].toUpperCase() + word.slice(1);
const flags = name => Object.fromEntries(Object.entries(KINDS).filter(([, names]) => names.includes(name)).map(([kind]) => [kind, true]));

/** "A longsword." says no more than the name. */
function textOf (row, name) {
	const text = (row.desc || "").trim();
	const plain = value => value.toLowerCase().replace(/^an? /, "").replace(/[^a-z]/g, "");
	return !text || plain(text) === plain(name) || plain(text) === plain(row.name) ? [] : entriesOf(text);
}

const base = (edition, name, type) => ({
	name, source: edition.player, [edition.year === "2024" ? "srd52" : "srd"]: true, edition: edition.edition, type: tag(edition)(type),
	rarity: "none",
});
const priced = (weight, value) => ({
	...(Number(weight) ? {weight: Number(weight)} : {}), ...(Number(value) ? {value: Math.round(Number(value) * 100) / 100} : {}),
});

function weaponOf (row, name, edition) {
	const weapon = edition.rows("Weapon").find(w => w.key === row.weapon);
	const own = edition.rows("WeaponPropertyAssignment").filter(p => p.weapon === row.weapon).map(p => ({
		...p, property: p.property.replace(/^[^_]*_|-wp$/g, ""),
	}));
	const detail = property => own.find(p => p.property === property)?.detail || "";
	const [range] = `${detail("ammunition")} ${detail("thrown")}`.match(/\d+\/\d+/) || [];
	const mastery = own.filter(p => p.property.endsWith("-mastery")).map(p => `${capital(p.property.replace("-mastery", ""))}|${edition.player}`);
	const property = [...own.map(p => PROPERTIES[p.property]).filter(Boolean), ...(MORE_PROPERTIES[edition.year][name] || [])].sort().map(tag(edition));
	const ammunition = AMMUNITION[edition.year][name];
	const damage = name === "Net" ? {} : {dmg1: weapon.damage_dice, dmgType: DAMAGE_TYPES[weapon.damage_type]};
	return {
		weaponCategory: SIMPLE.includes(name) ? "simple" : "martial",
		...(property.length ? {property} : {}), ...(mastery.length ? {mastery} : {}), ...(range ? {range} : {}),
		...damage, ...(detail("versatile") ? {dmg2: detail("versatile")} : {}), weapon: true, ...flags(name),
		...(ammunition ? {ammoType: `${ammunition}|${edition.player.toLowerCase()}`} : {}),
	};
}

function armorOf (row, name, edition) {
	if (name === "Shield") return {ac: 2};
	const armor = edition.rows("Armor").find(a => a.key === row.armor);
	return {
		ac: armor.ac_base, ...(armor.strength_score_required ? {strength: String(armor.strength_score_required)} : {}), armor: true,
		...(armor.grants_stealth_disadvantage ? {stealth: true} : {}),
	};
}
const armorType = name => (MEDIUM.includes(name) ? "MA" : HEAVY.includes(name) ? "HA" : name === "Shield" ? "S" : "LA");

/** A focus for spells. A staff is a quarterstaff too. */
function focusOf (name, edition) {
	const [kind] = Object.entries(FOCUSES).find(([, names]) => names.includes(name)) || [];
	if (!kind) return {};
	const mastery = edition.year === "2024" ? {mastery: [`Topple|${edition.player}`]} : {};
	return {scfType: kind, group: [FOCUS_GROUPS[kind]], ...(/\bStaff$/.test(name) ? {...STAFF, property: [tag(edition)("V")], ...mastery} : {})};
}

/** "holds up to 30 pounds": what a bag can carry. */
function capacityOf (name, entries, edition) {
	const items = HOLDS[edition.year][name];
	if (items) return {containerCapacity: {item: [Object.fromEntries(items.map(([item, count]) => [`${item}|${edition.player.toLowerCase()}`, count]))]}};
	const [, pounds] = entries.join(" ").match(/(?:holds up to|Capacity: .*?\/) ?(\d+) pounds/) || [];
	return pounds ? {containerCapacity: {weight: [Number(pounds)]}} : {};
}

/** One bullet, where the source rounds the price of twenty (4 copper pieces). Its text only says so. */
const COSTS = {"srd_sling-bullets": 0.002};

const isWeapon = (row, edition) => row.category === "weapon" && row.weapon && edition.rows("Weapon").some(w => w.key === row.weapon);

function gearOf (row, edition, mark) {
	const name = gearName(row.name, edition.year);
	const entries = COSTS[row.key] ? [] : mark(textOf(row, name));
	const common = {...priced(row.weight, (COSTS[row.key] ?? row.cost) * 100), ...(entries.length ? {entries} : {})};
	if (name.startsWith("Basic Poison")) common.poison = true;
	if (LIVESTOCK.includes(name)) delete common.weight;
	const dm = row.category === "poison" && name !== "Basic Poison (vial)" ? {
		source: edition.dm, poison: true,
	} : row.category === "waterborne-vehicle" && edition.year === "2014" ? {source: edition.dm} : {};
	if (isWeapon(row, edition)) return {...base(edition, name, RANGED.includes(name) ? "R" : "M"), ...common, ...weaponOf(row, name, edition)};
	if (row.category === "armor" || row.category === "shield") return {...base(edition, name, armorType(name)), ...common, ...armorOf(row, name, edition)};
	const type = typeOf(name, row.category) || "SCF";
	return {...base(edition, name, type), ...common, ...focusOf(name, edition), ...capacityOf(name, textOf(row, name), edition), ...dm};
}

function tableGear (edition) {
	return TABLE_GEAR[edition.year].map(([name, type, weight, value]) => {
		return {...base(edition, name, type), ...priced(weight, value), ...focusOf(name, edition)};
	});
}

/** "Arrows (20)" is twenty times "Arrow". */
function bundleOf (name, edition) {
	const [, one, count] = name.match(/^(Arrow|Blowgun Needle|Crossbow Bolt|Sling Bullet|Bolt|Firearm Bullet|Needle|Iron Spike)s \((\d+)\)$/) || [];
	return one ? {packContents: [{item: `${one.toLowerCase()}|${edition.player.toLowerCase()}`, quantity: Number(count)}]} : {};
}

/** Arrows, bolts, bullets and needles say what they are, for the weapons and magic items that ask for them. */
function ammunitionKind (item) {
	const kind = Object.keys(AMMUNITION_KINDS).find(key => AMMUNITION_KINDS[key].test(item.name));
	return kind && item.type.split("|")[0] === "A" ? {[kind]: true} : {};
}

const WORDS_BEFORE = /^(?:and )?(?:the pack also has |a set of |a bag of |a |an )?/i;
/** The words of the packs, and the gear that they mean. */
const PACK_WORDS = {
	2014: {
		"1,000 ball bearings": "ball bearings (bag of 1,000)", "cases for maps and scrolls": "map or scroll case",
		"bottle of ink": "ink (1-ounce bottle)", "flasks of oil": "oil (flask)", "sheets of paper": "paper (one sheet)",
		"vial of perfume": "perfume (vial)", "days rations": "rations (1 day)", "days of rations": "rations (1 day)",
		"candles": "candle", "pitons": "piton", "torches": "torch", "costumes": "costume clothes", "robes": "robes", "vestments": "",
		"sheets of parchment": "parchment (one sheet)", "book of lore": "book",
	},
	2024: {
		"candles": "candle", "flasks of oil": "oil", "days of rations": "rations", "ink pens": "ink pen", "map or scroll cases": "map or scroll case",
		"sheets of paper": "paper", "sheets of parchment": "parchment", "torches": "torch", "costumes": "costume",
	},
};
const ROPE = {2014: "hempen rope (50 feet)"};

/** The contents of a pack as [{item, quantity}]. What is no gear of its own, such as "10 feet of string", keeps its words. */
function packOf (text, edition, known) {
	const [first, second = ""] = text.replace(/^.*?(?:Includes|following items:) ?/, "").split(/\. |\.$/);
	const parts = first.split(/, (?:and )?| and (?=an? |\d)/).filter(Boolean);
	const contents = parts.map(part => {
		const words = part.replace(WORDS_BEFORE, "").trim();
		const [, count, thing] = words.match(/^(\d+) (?!feet|ball)(.+)$/) || [null, "1", words];
		const name = PACK_WORDS[edition.year][thing.toLowerCase()] ?? thing.toLowerCase();
		if (!known.has(name)) return {special: words};
		return {item: `${name}|${edition.player.toLowerCase()}`, quantity: Number(count)};
	});
	return second.includes("rope") ? [...contents, {item: `${ROPE[edition.year]}|phb`, quantity: 1}] : contents;
}

const PACK_PRICES = {
	"Burglar's Pack": 1600, "Diplomat's Pack": 3900, "Dungeoneer's Pack": 1200, "Entertainer's Pack": 4000, "Explorer's Pack": 1000,
	"Priest's Pack": 1900, "Scholar's Pack": 4000,
};
/** The packs of the 2014 rules stand in a file of their own. */
const packs2014 = (edition, mark) => edition.rows("ItemSet").filter(set => PACK_PRICES[set.name]).map(set => ({
	...base(edition, set.name, "G"), value: PACK_PRICES[set.name], entries: mark(entriesOf(set.desc)), text: set.desc,
}));

function withContents (items, edition) {
	const known = new Set(items.map(item => item.name.toLowerCase()));
	const weights = new Map(items.map(item => [`${item.name}|${item.source}`.toLowerCase(), item.weight || 0]));
	return items.map(({text, ...item}) => {
		if (!item.name.endsWith(" Pack")) return item;
		const packContents = packOf(text || item.entries[0].replace(/\{@\w+ ([^|}]+)[^}]*\}/g, "$1"), edition, known);
		return {weight: packContents.reduce((sum, part) => sum + (weights.get(part.item) || 0) * (part.quantity || 0), 0), ...item, packContents};
	});
}

const GROUPS = {
	2014: [["Artisan's Tools", "AT"], ["Gaming Set", "GS"], ["Musical Instrument", "INS"]],
	2024: [
		["Artisan's Tools", "AT"], ["Gaming Set", "GS"], ["Musical Instrument", "INS"], ["Arcane Focus", "SCF", "arcane"],
		["Druidic Focus", "SCF", "druid"], ["Holy Symbol", "SCF", "holy"],
	],
};
/** "Musical Instrument" stands for any one of its items. */
function groupsOf (items, edition) {
	return GROUPS[edition.year].map(([name, type, focus]) => {
		const members = items.filter(item => item.type === tag(edition)(type) && (!focus || item.scfType === focus));
		return {...base(edition, name, type), ...(focus ? {scfType: focus} : {}), items: members.map(item => `${item.name}|${edition.player}`)};
	});
}

/** {baseitem, item, itemGroup} of one version. */
export function gearOfEdition (edition, mark) {
	const rows = edition.rows("Item").filter(row => gearName(row.name, edition.year));
	const all = withContents(
		[
			...rows.map(row => gearOf(row, edition, mark)), ...tableGear(edition), ...packs2014(edition, mark),
		].map(item => ({...item, ...bundleOf(item.name, edition), ...ammunitionKind(item)})),
		edition
	);
	const isBase = ({name, type, weapon, armor}) => (
		weapon || armor || name === "Shield" || BASE_TYPES.includes(type.split("|")[0]) || BASE_FOCUSES.includes(name)
	);
	return {baseitem: all.filter(isBase), item: all.filter(item => !isBase(item)), itemGroup: groupsOf(all, edition)};
}
