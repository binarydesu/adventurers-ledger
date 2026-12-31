// Names and groups of the gear. The source turns some names around ("Clothes, Fine"). A character of the demo has to work
// with a 5etools copy, so each piece of gear has the name that 5etools gives it.

const OWN = {
	2014: {
		"Alchemist's Fire (Flask)": "Alchemist's Fire (flask)", "Antitoxin (Vial)": "Antitoxin (vial)",
		"Ball Bearings (bag of 1000)": "Ball Bearings (bag of 1,000)",
		"Half Plate": "Half Plate Armor", "Hammer, Sledge": "Sledgehammer", "Ink (1 ounce bottle)": "Ink (1-ounce bottle)", "Lamp Oil (flask)": "Oil (flask)",
		"Poison, Basic": "Basic Poison (vial)", "Tent": "Two-Person Tent", "Arrow (bow)": "Arrow", "Blowgun Needles": "Blowgun Needle",
		"Sling Bullets": "Sling Bullet",
		"Flask or Tankard": "Flask", "Jug or Pitcher": "Jug", "Crawler Mucus": "Carrion Crawler Mucus",
		"Canvas": "Canvas (1 sq. yd.)", "Cotton Cloth": "Cotton Cloth (1 sq. yd.)", "Linen": "Linen (1 sq. yd.)", "Silk": "Silk (1 sq. yd.)",
	},
	2024: {
		"Bullets, Firearm (10)": "Firearm Bullets (10)", "Bullets, Sling (20)": "Sling Bullets (20)", "Gaming Set, Dice": "Dice Set",
		"Gaming Set, Dragonchess": "Dragonchess Set",
		"Gaming Set, Three-Dragon Ante": "Three-Dragon Ante Set",
	},
};
/** Rows of the source that are no gear of their own: doubles, coins, and magic items that stand elsewhere. */
const LEFT_OUT = {
	2014: ["Acid"],
	2024: ["Ioun Stone", "Potion of Giant Strength", "Potion of Healing", "Potions of Healing", "Spell Scroll"],
};
const COIN = /^(?:Copper|Silver|Electrum|Gold|Platinum) Piece$/;
const GROUP = /^(?:Holy Symbol|Druidic Focus|Musical Instrument|Gaming Set), /;

/** The name in the 5etools format, or null when the app does not need the row. */
export function gearName (name, year) {
	if (LEFT_OUT[year].includes(name) || COIN.test(name)) return null;
	const plain = name.replace(/ \(\d+ GP\)$/, "");
	if (OWN[year][plain]) return OWN[year][plain];
	if (GROUP.test(plain)) return plain.replace(GROUP, "");
	const inBrackets = plain.match(/^(Horse|Saddle) \((\w+)\)$/);
	if (inBrackets) return `${inBrackets[2]} ${inBrackets[1]}`;
	return plain.replace(/^([^,(]+), ([^(]+?)( \(.*\))?$/, (_, thing, kind, amount = "") => `${kind} ${thing}${amount}`);
}

/** The type of a piece of gear in the 5etools format, by the category of the source. Names go before categories. */
const TYPES = {
	"adventuring-gear": "G", "equipment-pack": "G", "potion": "G", "scroll": "G", "wondrous-item": "AIR", "poison": "G", "spellcasting-focus": "SCF",
	"ammunition": "A", "trade-good": "TG", "mount": "MNT", "land-vehicle": "VEH", "waterborne-vehicle": "SHP", "tools": "AT", "ring": "G",
	"weapon": "G", "shield": "S",
};
const NAMES_OF_TYPE = {
	INS: ["Bagpipes", "Drum", "Dulcimer", "Flute", "Horn", "Lute", "Lyre", "Pan Flute", "Shawm", "Viol"],
	GS: ["Dice Set", "Playing Card Set", "Playing Cards", "Dragonchess Set", "Three-Dragon Ante Set"],
	T: ["Disguise Kit", "Forgery Kit", "Herbalism Kit", "Navigator's Tools", "Poisoner's Kit", "Thieves' Tools"],
	G: ["Climber's Kit", "Healer's Kit"],
	TAH: ["Exotic Saddle", "Military Saddle", "Riding Saddle", "Feed (per day)"],
};
/** What casts spells for a class, by the kind of focus. */
export const FOCUSES = {
	arcane: ["Crystal", "Orb", "Rod", "Staff", "Wand"],
	druid: ["Sprig of Mistletoe", "Totem", "Wooden Staff", "Yew Wand"],
	holy: ["Amulet", "Emblem", "Reliquary"],
};
export const typeOf = (name, category) => Object.keys(NAMES_OF_TYPE).find(type => NAMES_OF_TYPE[type].includes(name))
	|| (Object.values(FOCUSES).some(names => names.includes(name)) ? "SCF" : TYPES[category]);
export const NAMES = NAMES_OF_TYPE;

/** Gear of the 2014 rules that the source has only in a table of its rules. Weights in pounds, prices in copper pieces. */
export const TABLE_GEAR = {
	2014: [
		["Arrows (20)", "A", 1, 100], ["Blowgun Needles (50)", "A", 1, 100], ["Crossbow Bolts (20)", "A", 1.5, 100], ["Sling Bullets (20)", "A", 1.5, 4],
		["Iron Spikes (10)", "G", 5, 100], ["Pitcher", "G", 4, 2], ["Tankard", "G", 1, 2],
		["Camel", "MNT", 0, 5000], ["Donkey", "MNT", 0, 800], ["Mule", "MNT", 0, 800], ["Elephant", "MNT", 0, 20000], ["Draft Horse", "MNT", 0, 5000],
		["Riding Horse", "MNT", 0, 7500],
		["Mastiff", "MNT", 0, 2500], ["Pony", "MNT", 0, 3000], ["Warhorse", "MNT", 0, 40000],
		["Bit and bridle", "TAH", 1, 200], ["Feed (per day)", "TAH", 10, 5], ["Exotic Saddle", "TAH", 40, 6000], ["Military Saddle", "TAH", 30, 2000],
		["Pack Saddle", "TAH", 15, 500],
		["Riding Saddle", "TAH", 25, 1000], ["Saddlebags", "TAH", 8, 400], ["Stabling (per day)", "TAH", 0, 50],
		["Ale (gallon)", "FD", 0, 20], ["Ale (mug)", "FD", 0, 4], ["Loaf of Bread", "FD", 0, 2], ["Hunk of Cheese", "FD", 0, 10],
		["Chunk of Meat", "FD", 0, 30], ["Common Wine (pitcher)", "FD", 0, 20], ["Fine Wine (bottle)", "FD", 0, 1000],
	],
	2024: [
		["Arrow", "A", 0.05, 5], ["Bolt", "A", 0.075, 5], ["Firearm Bullet", "A", 0.2, 30], ["Needle", "A", 0.02, 2],
		["Sling Bullet", "A", 0.075, 0.2], ["Iron Spike", "G", 0.5, 10],
		["Crystal", "SCF", 1, 1000], ["Orb", "SCF", 3, 2000], ["Rod", "SCF", 2, 1000], ["Staff", "SCF", 4, 500], ["Wand", "SCF", 1, 1000],
		["Stabling (per day)", "TAH", 0, 5], ["Ale (mug)", "FD", 0, 4], ["Bread (loaf)", "FD", 0, 2], ["Cheese (wedge)", "FD", 0, 10],
		["Common Wine (bottle)", "FD", 0, 20], ["Fine Wine (bottle)", "FD", 0, 1000],
	],
};

/** Which ammunition a weapon uses. */
export const AMMUNITION = {
	2014: {
		"Blowgun": "blowgun needle", "Hand Crossbow": "crossbow bolt", "Heavy Crossbow": "crossbow bolt", "Light Crossbow": "crossbow bolt",
		"Longbow": "arrow", "Shortbow": "arrow", "Sling": "sling bullet",
	},
	2024: {
		"Blowgun": "needle", "Hand Crossbow": "bolt", "Heavy Crossbow": "bolt", "Light Crossbow": "bolt", "Longbow": "arrow", "Shortbow": "arrow",
		"Sling": "sling bullet", "Musket": "firearm bullet", "Pistol": "firearm bullet",
	},
};
export const SIMPLE = [
	"Club", "Dagger", "Greatclub", "Handaxe", "Javelin", "Light Hammer", "Mace", "Quarterstaff", "Sickle", "Spear", "Dart", "Light Crossbow",
	"Shortbow", "Sling",
];
/** The kinds of weapons that magic items ask for ("any sword"). */
export const KINDS = {
	sword: ["Greatsword", "Longsword", "Rapier", "Scimitar", "Shortsword"], axe: ["Battleaxe", "Greataxe", "Handaxe"], bow: ["Longbow", "Shortbow"],
	crossbow: ["Hand Crossbow", "Heavy Crossbow", "Light Crossbow"], dagger: ["Dagger"], hammer: ["Light Hammer", "Maul", "Warhammer"],
	mace: ["Mace", "Morningstar"], polearm: ["Glaive", "Halberd"], rapier: ["Rapier"], spear: ["Spear", "Javelin"], net: ["Net"],
	club: ["Club", "Greatclub"],
	lance: ["Lance"], firearm: ["Musket", "Pistol"],
};
export const AMMUNITION_KINDS = {arrow: /^Arrow/, bolt: /\bBolts?\b/, bulletSling: /^Sling/, bulletFirearm: /^Firearm/, needleBlowgun: /Needle/};
/** Cases that hold things of one kind. */
export const HOLDS = {
	2014: {
		"Crossbow Bolt Case": [["crossbow bolt", 20]], "Map or Scroll Case": [["parchment (one sheet)", 5], ["paper (one sheet)", 10]],
		"Quiver": [["arrow", 20]],
	},
	2024: {"Crossbow Bolt Case": [["bolt", 20]], "Map or Scroll Case": [["parchment", 5], ["paper", 10]], "Quiver": [["arrow", 20]]},
};
