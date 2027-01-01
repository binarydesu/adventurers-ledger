// The drawn character: a small pixel picture that stands in for a portrait. This file knows its parts and picks
// them. The drawings are in client/src/lib/avatar-art.js. All of them are made for this app.
//
// As with the crest, the id of the character picks every part. The species picks the head, the skin and the horns,
// and the class picks the clothes and the gear. A player can change each part. The character stores them in `avatar`.
import {chance, pick} from "./crest.js";

const SKINS = ["porcelain", "fair", "peach", "tan", "olive", "brown", "umber", "ebony"];
const WILD_SKINS = ["ash", "slate", "green", "moss", "red", "violet", "blue", "teal", "bronze", "gold", "silver", "black", "white", "orange"];
const HAIR_COLORS = ["black", "brown", "chestnut", "auburn", "ginger", "blond", "ash", "white", "blue", "green", "violet", "red"];
const CLOTHES = ["crimson", "wine", "orange", "gold", "olive", "green", "teal", "sky", "blue", "violet", "rose", "brown", "slate", "black", "white"];

/** Heads with a human face. The others have a face of their own, so a beard and a mouth do not fit them. */
const FACES = ["oval", "square", "narrow", "round"];

/** Every part of the picture with its values, in the order of the editor. */
export const AVATAR_PARTS = {
	head: [...FACES, "dragon", "cat", "bird", "metal", "skull"],
	skin: [...SKINS, ...WILD_SKINS],
	ears: ["round", "pointed", "long", "fins", "none"],
	horns: ["none", "small", "curved", "ram", "straight", "antlers"],
	eyes: ["calm", "wide", "stern", "sly", "closed", "glow"],
	eyeColor: ["brown", "green", "blue", "gray", "gold", "red", "violet", "white"],
	mouth: ["calm", "smile", "grin", "serious", "tusks", "fangs"],
	mark: ["none", "scar", "freckles", "paint", "rune", "patch", "glasses", "blush"],
	hair: ["none", "crew", "short", "swept", "curly", "wild", "bob", "long", "braids", "ponytail", "bun", "mohawk", "undercut"],
	hairColor: HAIR_COLORS,
	beard: ["none", "stubble", "moustache", "goatee", "short", "full", "braided"],
	hat: ["none", "hood", "wizard", "helm", "horned", "crown", "circlet", "bandana", "feather", "wreath"],
	outfit: ["tunic", "leather", "chain", "plate", "robe", "fur", "coat", "vest", "wrap"],
	color1: CLOTHES,
	color2: CLOTHES,
	neck: ["none", "cloak", "scarf", "amulet", "pauldrons", "beads"],
	gear: ["none", "sword", "swords", "axe", "hammer", "spear", "bow", "staff", "lute", "book"],
	back: ["none", "feathers", "bat"],
	scene: ["plain", "sunset", "night", "forest", "peaks", "cave", "flames", "arcane", "sea", "rays"],
	sceneColor: CLOTHES,
};
export const AVATAR_NAMES = Object.keys(AVATAR_PARTS);
export const AVATAR_COLORS = new Set(["skin", "eyeColor", "hairColor", "color1", "color2", "sceneColor"]);

/** The parts of the editor in groups. */
export const AVATAR_GROUPS = {
	head: ["head", "skin", "ears", "horns"],
	face: ["eyes", "eyeColor", "mouth", "mark"],
	hair: ["hair", "hairColor", "beard"],
	clothes: ["outfit", "color1", "color2", "neck", "hat"],
	gear: ["gear", "back"],
	scene: ["scene", "sceneColor"],
};

/** Parts that have no effect with this head. The editor hides them. */
export function hiddenParts (parts) {
	const out = new Set();
	if (!FACES.includes(parts.head)) for (const p of ["mouth", "beard", "ears"]) out.add(p);
	if (parts.eyes === "closed") out.add("eyeColor");
	if (parts.hair === "none" && (out.has("beard") || parts.beard === "none")) out.add("hairColor");
	return out;
}

/** A word in the species name, and the values that fit it. The first match counts. */
const SPECIES = [
	["dragonborn", {
		head: ["dragon"], skin: ["red", "blue", "green", "black", "white", "bronze", "gold", "silver"], hair: ["none"],
		horns: ["none", "small", "straight"],
	}],
	["kobold", {head: ["dragon"], skin: ["red", "orange", "green", "blue"], hair: ["none"], horns: ["small"]}],
	["lizard", {head: ["dragon"], skin: ["green", "moss", "teal", "slate"], hair: ["none"], horns: ["none"]}],
	["tortle", {head: ["dragon"], skin: ["moss", "olive", "teal"], hair: ["none"], horns: ["none"]}],
	["yuan", {head: ["dragon", "narrow"], skin: ["green", "moss", "olive"], hair: ["none"], horns: ["none"]}],
	["tabaxi", {head: ["cat"], skin: ["orange", "tan", "black", "white", "ash", "gold"], hair: ["none"], horns: ["none"]}],
	["leonin", {head: ["cat"], skin: ["gold", "tan", "orange"], hair: ["long", "wild"], horns: ["none"]}],
	["aarakocra", {head: ["bird"], skin: ["blue", "red", "white", "brown", "gold"], hair: ["none"], horns: ["none"], back: ["feathers"]}],
	["owlin", {head: ["bird"], skin: ["brown", "white", "ash"], hair: ["none"], horns: ["none"], back: ["feathers"]}],
	["kenku", {head: ["bird"], skin: ["black", "slate"], hair: ["none"], horns: ["none"]}],
	["warforged", {
		head: ["metal"], skin: ["bronze", "silver", "slate", "gold"], hair: ["none"], horns: ["none"], eyes: ["glow"],
		eyeColor: ["gold", "blue", "red", "green"],
	}],
	["autognome", {
		head: ["metal"], skin: ["bronze", "gold", "silver"], hair: ["none"], horns: ["none"], eyes: ["glow"],
		eyeColor: ["gold", "blue", "green"],
	}],
	["tiefling", {
		head: FACES, skin: ["red", "violet", "blue", "ash", "slate"], horns: ["small", "curved", "ram", "straight"],
		ears: ["pointed"], eyeColor: ["gold", "red", "white", "violet"],
	}],
	["satyr", {head: FACES, horns: ["small", "ram", "curved"], ears: ["pointed"]}],
	["minotaur", {head: ["square"], skin: ["brown", "umber", "tan"], horns: ["curved"], ears: ["long"]}],
	["firbolg", {head: ["square", "round"], skin: ["ash", "slate", "tan", "blue"], ears: ["long"]}],
	["orc", {head: ["square", "oval"], skin: ["green", "moss", "ash", "slate"], ears: ["pointed"], mouth: ["tusks"]}],
	["goblin", {head: ["narrow", "round"], skin: ["green", "moss", "orange", "gold"], ears: ["long"], mouth: ["fangs", "grin", "tusks"]}],
	["bugbear", {head: ["square"], skin: ["brown", "orange", "umber"], ears: ["long"], mouth: ["fangs"], hair: ["wild"]}],
	["drow", {head: ["narrow", "oval"], skin: ["slate", "violet", "black"], ears: ["pointed"], hairColor: ["white", "ash"]}],
	["half-elf", {head: FACES, ears: ["pointed"]}],
	["elf", {head: ["narrow", "oval"], ears: ["long", "pointed"], beard: ["none"]}],
	["eladrin", {head: ["narrow", "oval"], ears: ["long"], hairColor: ["green", "blond", "white", "auburn", "blue"], beard: ["none"]}],
	["dwarf", {head: ["square", "round"], ears: ["round"], beard: ["short", "full", "full", "braided", "braided", "none"]}],
	["gnome", {head: ["round"], ears: ["pointed", "round"], beard: ["none", "none", "moustache", "goatee", "full"]}],
	["halfling", {head: ["round", "oval"], ears: ["pointed", "round"], hair: ["curly", "short", "bun", "bob", "wild"], beard: ["none"]}],
	["aasimar", {eyes: ["glow", "calm"], eyeColor: ["gold", "white", "blue"], back: ["none", "none", "feathers"]}],
	["goliath", {
		head: ["square"], skin: ["ash", "slate", "silver"], hair: ["none", "none", "ponytail", "crew"],
		mark: ["paint", "rune", "scar"],
	}],
	["genasi", {skin: ["blue", "teal", "red", "orange", "slate"], hairColor: ["red", "white", "blue", "green"], eyes: ["glow", "calm"]}],
	["triton", {skin: ["blue", "teal"], ears: ["fins"], hairColor: ["blue", "green", "white"]}],
	["merfolk", {skin: ["blue", "teal"], ears: ["fins"], hairColor: ["blue", "green", "red"]}],
	["dhampir", {skin: ["porcelain", "ash", "white"], mouth: ["fangs"], eyeColor: ["red", "gold"]}],
	["reborn", {skin: ["ash", "porcelain", "slate"], mark: ["scar", "patch"]}],
	["skeleton", {head: ["skull"], skin: ["white"], hair: ["none"], horns: ["none"], eyes: ["glow"]}],
	["changeling", {skin: ["white", "ash"], hairColor: ["white", "ash"], eyeColor: ["white", "gray"]}],
	["fairy", {ears: ["pointed"], back: ["feathers"], hairColor: ["green", "violet", "blue", "ginger", "blond"]}],
];
/** The first word of the class line, and the values that fit it. */
const CLASSES = new Map([
	["fighter", {
		outfit: ["chain", "plate", "leather"], hat: ["none", "none", "helm", "bandana"],
		gear: ["sword", "axe", "spear", "hammer"], neck: ["pauldrons", "cloak", "none"],
	}],
	["paladin", {
		outfit: ["plate", "chain"], hat: ["none", "none", "helm", "circlet"], gear: ["sword", "hammer"],
		neck: ["cloak", "pauldrons", "amulet"],
	}],
	["barbarian", {
		outfit: ["fur", "wrap"], hat: ["none", "none", "horned"], gear: ["axe", "hammer"], neck: ["none", "beads", "pauldrons"],
		hair: ["wild", "mohawk", "braids", "long", "undercut"],
	}],
	["ranger", {outfit: ["leather", "coat"], hat: ["hood", "none", "feather"], gear: ["bow", "swords", "spear"], neck: ["cloak", "scarf"]}],
	["rogue", {outfit: ["leather", "coat", "vest"], hat: ["hood", "none", "bandana"], gear: ["swords", "none"], neck: ["scarf", "cloak"]}],
	["monk", {
		outfit: ["wrap"], hat: ["none", "none", "circlet"], gear: ["staff", "none"], neck: ["beads", "none"],
		hair: ["none", "bun", "crew", "ponytail"],
	}],
	["cleric", {
		outfit: ["robe", "chain", "vest"], hat: ["none", "none", "circlet", "hood"], gear: ["hammer", "book", "staff"],
		neck: ["amulet"],
	}],
	["druid", {
		outfit: ["fur", "robe", "leather"], hat: ["wreath", "none", "hood"], gear: ["staff", "none"],
		neck: ["beads", "none", "cloak"],
	}],
	["bard", {outfit: ["vest", "coat", "tunic"], hat: ["feather", "none"], gear: ["lute"], neck: ["scarf", "none", "amulet"]}],
	["wizard", {outfit: ["robe"], hat: ["wizard", "none", "hood"], gear: ["staff", "book"], neck: ["none", "amulet", "cloak"]}],
	["sorcerer", {
		outfit: ["robe", "coat"], hat: ["none", "none", "circlet"], gear: ["none", "staff"], neck: ["amulet", "cloak", "none"],
		scene: ["flames", "arcane", "rays", "night"],
	}],
	["warlock", {
		outfit: ["robe", "coat"], hat: ["hood", "none"], gear: ["book", "staff", "none"], neck: ["amulet", "cloak"],
		scene: ["night", "arcane", "cave", "flames"],
	}],
	["artificer", {
		outfit: ["vest", "leather", "coat"], hat: ["none", "bandana"], gear: ["hammer", "book"], neck: ["scarf", "none"],
		mark: ["glasses", "glasses", "none"],
	}],
]);

/** Only the parts and values that this version knows. null when nothing is left. */
export function cleanAvatar (value) {
	if (!value || typeof value !== "object" || Array.isArray(value)) return null;
	const out = {};
	for (const part of AVATAR_NAMES) if (Object.hasOwn(value, part) && AVATAR_PARTS[part].includes(value[part])) out[part] = value[part];
	return Object.keys(out).length ? out : null;
}

/**
 * All parts of the picture. `id` is the seed, and the name is the seed without an id. `avatar` has the parts that
 * the player chose. The result is the same for the same input.
 */
export function avatarFor ({id, name, classes, species, avatar} = {}) {
	const seed = `avatar:${id || String(name ?? "").trim().toLowerCase()}`;
	const kin = String(species ?? "").toLowerCase();
	const bySpecies = SPECIES.find(([word]) => kin.includes(word))?.[1] || {};
	const byClass = CLASSES.get(String(classes ?? "").trim().toLowerCase().split(/[\s/(]/)[0]) || {};
	const some = part => AVATAR_PARTS[part].filter(v => v !== "none");
	/** The values of the species first, then the ones of the class, then the usual ones. */
	const take = (part, usual) => pick((bySpecies[part] || byClass[part] || usual).filter(v => AVATAR_PARTS[part].includes(v)), seed, part);
	const color1 = take("color1", CLOTHES);
	const made = {
		head: take("head", FACES),
		skin: take("skin", SKINS),
		ears: take("ears", ["round"]),
		horns: take("horns", ["none"]),
		eyes: take("eyes", ["calm", "calm", "wide", "stern", "sly"]),
		eyeColor: take("eyeColor", ["brown", "green", "blue", "gray", "brown"]),
		mouth: take("mouth", ["calm", "smile", "grin", "serious"]),
		mark: take("mark", chance(45, seed, "mark") ? some("mark") : ["none"]),
		hair: take("hair", some("hair")),
		hairColor: take("hairColor", ["black", "brown", "chestnut", "auburn", "ginger", "blond", "ash", "white"]),
		beard: take("beard", chance(28, seed, "beard") ? some("beard").filter(v => v !== "braided") : ["none"]),
		hat: take("hat", ["none", "none", "hood", "circlet", "bandana", "feather"]),
		outfit: take("outfit", AVATAR_PARTS.outfit),
		color1,
		color2: pick(CLOTHES.filter(c => c !== color1), seed, "color2"),
		neck: take("neck", AVATAR_PARTS.neck),
		gear: take("gear", AVATAR_PARTS.gear),
		back: take("back", ["none"]),
		scene: take("scene", AVATAR_PARTS.scene),
		sceneColor: pick(CLOTHES.filter(c => c !== color1), seed, "sceneColor"),
	};
	return {...made, ...cleanAvatar(avatar)};
}

/** New random parts. The parts in `locked` keep their value from `now`. `seed` is any random text. */
export function shuffleAvatar (now, locked, {seed, classes, species}) {
	const parts = avatarFor({id: seed, classes, species});
	for (const part of AVATAR_NAMES) if (locked.has(part)) parts[part] = now[part];
	return parts;
}

// --- Which picture a character shows --------------------------------------------------------------------

export const PICTURES = ["avatar", "crest", "portrait"];

/**
 * The kind of picture. `portrait` says if there is an uploaded one. Without a choice of the player, an uploaded
 * picture counts first, then a crest that the player made before the drawn character came, then the drawn character.
 * `automatic` is the kind for a character without an own picture and without a drawing of the player. An edition
 * without the editors gives "initials".
 */
export function pictureKind ({picture, portrait, crest, avatar}, {automatic = "avatar"} = {}) {
	if (picture === "portrait" ? portrait : PICTURES.includes(picture)) return picture;
	return portrait ? "portrait" : crest ? "crest" : avatar ? "avatar" : automatic;
}

/** The first letter of the first and of the last word of a name, upper case. "?" for a name without a letter or a digit. */
export function initialsOf (name) {
	const firsts = String(name ?? "").split(/[\s-]+/u).map(word => word.match(/[\p{L}\p{N}]/u)?.[0]).filter(Boolean);
	const ends = firsts.length > 1 ? [firsts[0], firsts.at(-1)] : firsts;
	return ends.map(letter => Array.from(letter.toUpperCase())[0]).join("") || "?";
}
