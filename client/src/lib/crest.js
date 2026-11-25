// A default picture for a character without a portrait: a heraldic crest.
// The name sets the colors and the field pattern. The first class sets the emblem.
// All shapes here are drawn for this app. They contain no game content and no book art.

/** Field patterns of the shield. "plain" has one color, the others add a second color. */
export const FIELDS = ["plain", "pale", "fess", "bend", "chevron"];

/** Emblems as SVG paths in a 24 x 24 box. The crest draws them as white lines. */
export const EMBLEMS = {
	sword: "M12 3V15M8 15H16M12 15V21M10 5L12 3L14 5",
	star: "M12 3L14 10L21 12L14 14L12 21L10 14L3 12L10 10Z",
	dagger: "M12 2L15 13H9ZM9 13H15M12 13V21M9.5 17H14.5",
	axe: "M7 21L15 5M15 5C19 4 21 7 20 10C18 9 16 9 15 9M15 5C13 4 10 5 9 7",
	shield: "M12 3L19 6V12C19 17 15 20 12 21C9 20 5 17 5 12V6ZM12 8V16M8.5 11H15.5",
	bow: "M7 3C14 6 14 18 7 21M7 3V21M7 12H21M18 9L21 12L18 15",
	fist: "M12 3A9 9 0 1 0 12 21A9 9 0 1 0 12 3M12 8A4 4 0 1 0 12 16A4 4 0 1 0 12 8",
	sun: "M12 8A4 4 0 1 0 12 16A4 4 0 1 0 12 8M12 2V5M12 19V22M2 12H5M19 12H22M5 5L7 7M17 17L19 19M5 19L7 17M17 7L19 5",
	leaf: "M5 19C5 10 11 5 20 4C20 13 15 19 6 19M5 19L14 10",
	note: "M9 18V5L19 3V16M9 18A3 3 0 1 1 3 18A3 3 0 1 1 9 18M19 16A3 3 0 1 1 13 16A3 3 0 1 1 19 16",
	flame: "M12 3C13 8 18 10 18 15A6 6 0 0 1 6 15C6 12 8 11 9 8C10 10 11 10 12 3Z",
	eye: "M2 12C6 5 18 5 22 12C18 19 6 19 2 12ZM12 9A3 3 0 1 0 12 15A3 3 0 1 0 12 9",
	gear: "M10 3H14L15 6L18 5L20 8L18 10V14L20 16L18 19L15 18L14 21H10L9 18L6 19L4 16L6 14V10L4 8L6 5L9 6ZM12 9A3 3 0 1 0 12 15A3 3 0 1 0 12 9",
};

// Class name (lower case, first word) to emblem. A Map, because plain objects inherit names such as "constructor".
const CLASS_EMBLEM = new Map([
	["fighter", "sword"], ["wizard", "star"], ["rogue", "dagger"], ["barbarian", "axe"], ["paladin", "shield"],
	["ranger", "bow"], ["monk", "fist"], ["cleric", "sun"], ["druid", "leaf"], ["bard", "note"],
	["sorcerer", "flame"], ["warlock", "eye"], ["artificer", "gear"],
]);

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

/** The emblem key for a class line such as "Fighter 5 / Wizard 2", or null for an unknown class. */
export function classEmblem (classes) {
	const first = String(classes ?? "").trim().toLowerCase().split(/[\s/(]/)[0];
	return CLASS_EMBLEM.get(first) ?? null;
}

/** Everything the picture needs, from the name and the class line. The result is stable for the same input. */
export function crestFor ({name, classes} = {}) {
	const text = String(name ?? "").trim();
	const h = hash(text.toLowerCase());
	// The first letter or digit. Control characters, symbols and emoji never reach the picture.
	const letter = (Array.from(text).find(ch => /[\p{L}\p{N}]/u.test(ch)) || "?").toUpperCase().slice(0, 2);
	return {
		hue: h % 360,
		hue2: (h % 360 + 40 + (h >>> 9) % 80) % 360,
		field: FIELDS[(h >>> 4) % FIELDS.length],
		emblem: classEmblem(classes),
		letter,
	};
}
