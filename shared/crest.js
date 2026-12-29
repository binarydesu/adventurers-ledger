// The crest of a character: a coat of arms that stands in for a portrait. This file knows the parts of a crest and
// picks them. The drawings are in client/src/components/portrait/Crest.jsx. All of them are made for this app.
//
// The id of the character picks every part, so two characters look different even with the same name, and a crest
// stays the same on each device. The class picks the main figure, the species can pick what stands on the shield.
// A player can change the parts. The character then stores them in `crest`.

export const METALS = ["gold", "silver"];
export const COLORS = ["red", "blue", "green", "purple", "black", "teal", "orange", "wine", "sky", "olive", "rose", "slate"];
const TINCTURES = [...COLORS, ...METALS];

/** The main figures. "letter" is the first letter of the name. */
export const FIGURES = [
	"sword", "swords", "dagger", "axe", "hammer", "bow", "trident", "helm", "gauntlet", "tower", "anvil", "gear",
	"wolf", "bear", "lion", "stag", "dragon", "ram", "owl", "raven", "serpent", "paw",
	"sun", "moon", "star", "flame", "eye", "mountain", "tree", "leaf", "lotus", "rose", "mushroom",
	"chalice", "book", "hourglass", "potion", "lyre", "mask", "feather", "skull", "key", "anchor", "die", "letter",
];

/** Every part of a crest with its values, in the order of the editor. */
export const CREST_PARTS = {
	figure: FIGURES,
	figureColor: TINCTURES,
	shield: ["heater", "round", "kite", "spanish", "french", "swiss", "hex", "oval", "tournament"],
	field: [
		"plain", "pale", "fess", "bend", "sinister", "chevron", "quarterly", "saltire", "gyronny", "barry", "paly", "bendy",
		"chequy", "lozengy", "pile", "cross", "bar", "sash", "wavy", "embattled", "flanks", "rays",
	],
	color1: TINCTURES,
	color2: TINCTURES,
	accent: ["none", "stars", "discs", "moons", "diamonds", "crosses", "drops", "leaves"],
	rim: ["plain", "bold", "double", "studded", "rope"],
	trim: ["gold", "silver", "iron", "copper"],
	top: ["none", "crown", "battlement", "helm", "horns", "antlers", "plume", "flame", "star", "moon", "skull", "dragon", "raven", "die"],
	side: ["none", "laurel", "wings", "swords", "spears", "cloth", "tentacles", "sunburst"],
	base: ["ribbon", "gem", "bones", "none"],
};
export const PART_NAMES = Object.keys(CREST_PARTS);

// Class name (lower case, first word) to the figures that fit. A Map, because plain objects inherit names such as "constructor".
const CLASS_FIGURES = new Map([
	["fighter", ["sword", "swords", "helm", "tower", "lion"]], ["wizard", ["book", "star", "owl", "hourglass", "eye"]],
	["rogue", ["dagger", "mask", "key", "raven", "die"]], ["barbarian", ["axe", "bear", "ram", "mountain", "paw"]],
	["paladin", ["chalice", "sword", "lion", "sun", "helm"]], ["ranger", ["bow", "wolf", "stag", "tree", "paw"]],
	["monk", ["gauntlet", "lotus", "moon", "mountain", "serpent"]], ["cleric", ["sun", "chalice", "flame", "rose", "hammer"]],
	["druid", ["tree", "leaf", "stag", "bear", "mushroom"]], ["bard", ["lyre", "mask", "feather", "rose", "raven"]],
	["sorcerer", ["flame", "dragon", "star", "die", "trident"]], ["warlock", ["eye", "skull", "serpent", "moon", "anchor"]],
	["artificer", ["gear", "hammer", "potion", "anvil", "key"]],
]);
// A word in the species name to what can stand on the shield.
const SPECIES_TOPS = [
	["tiefling", ["horns", "flame"]], ["dragon", ["dragon", "horns"]], ["elf", ["antlers", "plume", "moon"]], ["dwarf", ["helm", "battlement"]],
	["human", ["crown", "plume"]], ["orc", ["horns", "skull"]], ["gnome", ["star", "die"]], ["aasimar", ["star", "crown"]],
	["goliath", ["battlement", "horns"]],
];

/** FNV-1a, 32 bit. Stable across browsers and runs. */
function hash (text) {
	let h = 0x811c9dc5;
	for (let i = 0; i < text.length; ++i) {
		h ^= text.charCodeAt(i);
		h = Math.imul(h, 0x01000193) >>> 0;
	}
	return h;
}

/** A stable hue (0 to 359) for any text, for example a source id. */
export function hueOf (text) {
	return hash(String(text ?? "").toLowerCase()) % 360;
}

/** A number for one part of one crest. The mix at the end gives similar seeds very different numbers. */
function draw (seed, part) {
	let h = hash(`${part}:${seed}`);
	h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
	h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
	return (h ^ (h >>> 16)) >>> 0;
}

export const pick = (list, seed, part) => list[draw(seed, part) % list.length];
/** True for about `percent` of 100 seeds. */
export const chance = (percent, seed, part) => draw(seed, `${part}?`) % 100 < percent;

/** The figures for a class line such as "Fighter 5 / Wizard 2". Every figure for a class that is not in the list. */
export function classFigures (classes) {
	const first = String(classes ?? "").trim().toLowerCase().split(/[\s/(]/)[0];
	return CLASS_FIGURES.get(first) || FIGURES;
}

function topsOf (species) {
	const text = String(species ?? "").toLowerCase();
	return SPECIES_TOPS.find(([word]) => text.includes(word))?.[1] || null;
}

/** Only the parts and values that this version knows. null when nothing is left. */
export function cleanCrest (value) {
	if (!value || typeof value !== "object" || Array.isArray(value)) return null;
	const out = {};
	for (const part of PART_NAMES) if (Object.hasOwn(value, part) && CREST_PARTS[part].includes(value[part])) out[part] = value[part];
	return Object.keys(out).length ? out : null;
}

/**
 * All parts of a crest. `id` is the seed, and the name is the seed without an id. `crest` has the parts that the
 * player chose. The result is the same for the same input. `letter` is the first letter of the name.
 */
export function crestFor ({id, name, classes, species, crest} = {}) {
	const text = String(name ?? "").trim();
	const seed = String(id || text.toLowerCase());
	const metal = pick(METALS, seed, "metal");
	const color1 = pick(COLORS, seed, "color1");
	// Heraldry puts a metal beside a color. Two colors are the exception, and the figure is a metal then.
	const withMetal = chance(60, seed, "withMetal");
	const color2 = withMetal ? metal : pick(COLORS.filter(c => c !== color1), seed, "color2");
	const figureColor = withMetal ? pick([...METALS.filter(m => m !== metal), "black", metal], seed, "figureColor") : pick(METALS, seed, "figureColor");
	const tops = topsOf(species);
	const some = part => CREST_PARTS[part].filter(v => v !== "none");
	const made = {
		figure: pick(classFigures(classes), seed, "figure"),
		figureColor,
		shield: pick(CREST_PARTS.shield, seed, "shield"),
		field: pick(CREST_PARTS.field, seed, "field"),
		color1,
		color2,
		accent: chance(55, seed, "accent") ? pick(some("accent"), seed, "accent") : "none",
		rim: pick(CREST_PARTS.rim, seed, "rim"),
		trim: pick(CREST_PARTS.trim, seed, "trim"),
		top: tops && chance(60, seed, "species") ? pick(tops, seed, "top") : chance(88, seed, "top") ? pick(some("top"), seed, "top") : "none",
		side: chance(85, seed, "side") ? pick(some("side"), seed, "side") : "none",
		base: chance(60, seed, "base") ? "ribbon" : pick(CREST_PARTS.base, seed, "base"),
	};
	// The first letter or digit. Control characters, symbols and emoji never reach the picture.
	const letter = (Array.from(text).find(ch => /[\p{L}\p{N}]/u.test(ch)) || "?").toUpperCase().slice(0, 2);
	return {...made, ...cleanCrest(crest), letter};
}

/** New random parts. The parts in `locked` keep their value from `now`. `seed` is any random text. */
export function shuffleCrest (now, locked, {seed, classes, species}) {
	const {letter: _letter, ...parts} = crestFor({id: seed, classes, species});
	for (const part of PART_NAMES) if (locked.has(part)) parts[part] = now[part];
	return parts;
}
