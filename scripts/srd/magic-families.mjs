// Items that the source has in one row and the 5etools format in several ("Dragon Scale Mail" has ten kinds), and the
// forms that common weapons and armor can have ("Adamantine Chain Mail").

const DAMAGE = ["acid", "cold", "fire", "force", "lightning", "necrotic", "poison", "psychic", "radiant", "thunder"];
const PHYSICAL = ["bludgeoning", "piercing", "slashing"];
const DRAGONS = {
	Black: "acid", Blue: "lightning", Brass: "fire", Bronze: "lightning", Copper: "acid", Gold: "fire", Green: "poison", Red: "fire", Silver: "cold",
	White: "cold",
};
const GIANTS = {Hill: 21, Frost: 23, Stone: 23, Fire: 25, Cloud: 27, Storm: 29};
const BELT_RARITY = {Hill: "rare", Frost: "very rare", Stone: "very rare", Fire: "very rare", Cloud: "legendary", Storm: "legendary"};
const POTION_RARITY = {Hill: "uncommon", Frost: "rare", Stone: "rare", Fire: "rare", Cloud: "very rare", Storm: "legendary"};
const CARPETS = {"3 ft. × 5 ft.": 80, "4 ft. × 6 ft.": 60, "5 ft. × 7 ft.": 40, "6 ft. × 9 ft.": 30};
const HEALING = {
	"Potion of Healing": "common", "Potion of Greater Healing": "uncommon", "Potion of Superior Healing": "rare",
	"Potion of Supreme Healing": "very rare",
};
const SCROLLS = {
	Cantrip: "common", 1: "common", 2: "uncommon", 3: "uncommon", 4: "rare", 5: "rare", 6: "very rare", 7: "very rare", 8: "very rare",
	9: "legendary",
};
const RINGS = {
	Air: {2014: {resist: ["lightning"], modifySpeed: {equal: {fly: "walk"}}}, 2024: {resist: ["lightning"], modifySpeed: {equal: {fly: "walk"}}}},
	Earth: {2014: {resist: ["acid"]}, 2024: {resist: ["acid"]}},
	Fire: {2014: {resist: ["fire"], immune: ["fire"]}, 2024: {immune: ["fire"]}},
	Water: {2014: {resist: ["cold"], modifySpeed: {static: {swim: 60}}}, 2024: {modifySpeed: {static: {swim: 60}}}},
};
const TOKENS = {Anchor: "uncommon", Bird: "rare", Fan: "uncommon", "Swan Boat": "rare", Tree: "uncommon", Whip: "rare"};
const HORNS = {Silver: "rare", Brass: "rare", Bronze: "very rare", Iron: "legendary"};
const GEMS = ["Blue Sapphire", "Emerald", "Red Corundum", "Yellow Diamond"];
const GOLEMS = ["Clay", "Flesh", "Iron", "Stone"];
const BAGS = ["Gray", "Rust", "Tan"];

const capital = word => word[0].toUpperCase() + word.slice(1);

/** The members of a family from its one row: `make(row)` gives [name, {rarity, fields}] for each. */
const each = (row, group, make, more = {}) => ({
	row, group, ...more,
	members: ([first], context) => make(context).map(([name, {rarity = first.rarity, ...rest} = {}]) => ({...first, ...rest, name, rarity})),
});
/** Rows that only need another name: "Horn of Valhalla (Brass)" is "Horn of Valhalla, Brass". */
const renamed = (
	row, group, name = text => text.replace(/ \((.+)\)$/, (_, kind) => `, ${kind.replace(/\b[a-z]/g, c => c.toUpperCase())}`)
) => ({row, group, members: rows => rows.map(r => ({...r, name: name(r.name)}))});

const resistance = kind => each(
	new RegExp(`^${kind} of Resistance$`), `${kind} of Resistance`,
	() => DAMAGE.map(type => [`${kind} of ${capital(type)} Resistance`, {fields: {resist: [type]}}])
);
const dragonScale = each(
	/^Dragon Scale Mail$/, "Dragon Scale Mail",
	() => Object.entries(DRAGONS).map(([color, type]) => [`${color} Dragon Scale Mail`, {fields: {resist: [type]}}])
);
const carpets = each(/^Carpet of Flying$/, "Carpet of Flying", () => Object.keys(CARPETS).map(size => [`Carpet of Flying, ${size}`]));
const golems = each(/^Manual of Golems$/, "Manual of Golems", () => GOLEMS.map(kind => [`Manual of ${kind} Golems`]));
const gems = each(/^Elemental Gem$/, "Elemental Gem", () => GEMS.map(kind => [`Elemental Gem, ${kind}`]));
const bags = each(/^Bag of Tricks$/, "Bag of Tricks", () => BAGS.map(kind => [`Bag of Tricks, ${kind}`]));
const rings = each(
	/^Ring of Elemental Command$/, "Ring of Elemental Command",
	({edition}) => Object.keys(RINGS).map(plane => [
		edition.year === "2024" ? `Ring of Elemental Command (${plane})` : `Ring of ${plane} Elemental Command`,
		{fields: {resist: undefined, modifySpeed: undefined, ...RINGS[plane][edition.year]}},
	])
);
const strength = (what, rarities) => ({
	row: new RegExp(`^${what} of (?:\\w+ Giant|Giant) Strength`), group: `${what} of Giant Strength`,
	members: ([first]) => Object.keys(GIANTS).map(giant => ({
		...first, category: what === "Potion" ? "potion" : first.category, name: `${what} of ${giant} Giant Strength`, rarity: rarities[giant],
		fields: {ability: {static: {str: GIANTS[giant]}}},
	})),
});

/** The stones of the 2024 rules stand in one paragraph: "Absorption (Very Rare). While ...". */
const stones = {
	row: /^Ioun Stone$/, group: "Ioun Stone",
	members ([row]) {
		const [intro, ...rest] = row.desc.split(/(?<=\. |^)([A-Z][a-z]+(?: Absorption)?) \((Rare|Very Rare|Legendary)\)\. /);
		return Array.from({length: rest.length / 3}, (_, i) => rest.slice(i * 3, i * 3 + 3)).map(([name, rarity, text]) => ({
			...row, category: "wondrous-item", requires_attunement: true, rarity, name: `Ioun Stone, ${name}`,
			desc: `${intro.trim()}\n\n${text.trim()}`,
		}));
	},
};
/** The row of the stone of fortitude has the wrong name, and the stone of absorption is in magic-texts.mjs. */
const stones2014 = renamed(/^Ioun Stone/, "Ioun Stone", name => name.replace(/ \((.+)\)$/, (_, kind) => `, ${kind === "Absorption" ? "Fortitude" : kind}`));
const healing = each(/^Potions of Healing$/, "Potions of Healing", () => Object.entries(HEALING).map(([name, rarity]) => [name, {rarity, category: "potion"}]));
const scrolls = each(
	/^Spell Scroll$/, "Spell Scroll",
	() => Object.entries(SCROLLS).map(([level, rarity]) => [
		`Spell Scroll (${level === "Cantrip" ? level : `Level ${level}`})`,
		{rarity, category: "scroll", fields: {spellScrollLevel: Number(level) || 0}},
	])
);
const scrolls2014 = {
	row: /^Spell Scroll/, group: null,
	members: rows => rows.map(row => ({...row, fields: {spellScrollLevel: Number(row.name.match(/\((\d)/)?.[1]) || 0}})),
};
const armorOfVulnerability = {
	row: /^Armor of Vulnerability$/, group: "Armor of Vulnerability",
	members: ([row]) => PHYSICAL.map(type => ({
		...row, name: `Armor of Vulnerability (${capital(type)})`, armor: "srd_plate",
		fields: {resist: [type], vulnerable: PHYSICAL.filter(other => other !== type)},
	})),
};
const tokens = each(/^Feather Token$/, "Feather Token", () => Object.keys(TOKENS).map(kind => [`Feather Token, ${kind}`]));
const horns = each(/^Horn of Valhalla$/, "Horn of Valhalla", () => Object.entries(HORNS).map(([metal, rarity]) => [`Horn of Valhalla, ${metal}`, {rarity}]));
const warMage = renamed(/^Wand of the War Mage/, "Wand of the War Mage", name => `${name.match(/\+\d/)[0]} Wand of the War Mage`);
const wands = {...warMage, members: rows => warMage.members(rows).map(row => ({...row, fields: {bonusSpellAttack: row.name.slice(0, 2)}}))};
const luckstone = renamed(/^Stone of Good Luck/, null, () => "Stone of Good Luck");
const figurines = renamed(/^Figurine of Wondrous Power/, "Figurine of Wondrous Power", name => name.replace(/ \((.+)\)$/, ", $1").replace("Stead", "Steed"));

export const FAMILIES = {
	2014: [
		resistance("Potion"), resistance("Ring"), dragonScale, carpets, golems, gems, bags, rings, strength("Belt", BELT_RARITY),
		strength("Potion", POTION_RARITY), stones2014, scrolls2014, armorOfVulnerability, tokens, renamed(/^Horn of Valhalla/, "Horn of Valhalla"),
		wands, luckstone, figurines,
	],
	2024: [
		resistance("Potion"), resistance("Ring"), dragonScale, carpets, golems, gems, bags, rings, strength("Belt", BELT_RARITY),
		strength("Potion", POTION_RARITY), stones, healing, scrolls, renamed(/^Feather Token/, "Feather Token"), horns, wands, luckstone, figurines,
	],
};

// ---------------------------------------------------------------- forms of common weapons and armor
const kinds = year => (types, player) => types.map(type => ({type: year === "2024" ? `${type}|${player}` : type}));
const old = kinds("2014");
const now = types => kinds("2024")(types, "XPHB");
const ARMOR = ["LA", "MA", "HA"];
const METAL = ["MA", "HA"];
const HIDE = {name: "Hide Armor"};
const named = (...names) => names.map(name => ({name, source: "XPHB"}));
const SWORDS = ["Glaive", "Greatsword", "Longsword", "Rapier", "Scimitar", "Shortsword"];
const CUTTING = SWORDS.filter(name => !["Rapier", "Shortsword"].includes(name));
const MELEE = now(["M"]);
const ANY = [{weaponCategory: "simple"}, {weaponCategory: "martial"}];
const WEAPON_RARITY = ["uncommon", "rare", "very rare"];
const ARMOR_RARITY = ["rare", "very rare", "legendary"];

const plus = make => [1, 2, 3].map(n => make(`+${n}`, n - 1));
/** "+1 Weapon" and its siblings. `texts` has the words of each version. */
const bonusForms = (year, {ammunition, armor, shield, weapon}) => {
	const types = year === "2024" ? now : old;
	return [
		...plus((bonus, i) => ({
			name: `${bonus} Ammunition`, prefix: bonus, row: /^Ammunition \(\+/, rows: /^Ammunition \(\+/, text: ammunition, rarity: WEAPON_RARITY[i],
			ammo: true, requires: types(["A"]), fields: {bonusWeapon: bonus}, fixed: true,
		})),
		...plus((bonus, i) => ({
			name: `${bonus} Armor`, prefix: bonus, row: /^Plate Armor \(\+/, rows: /(?:Armor|Mail|Shirt|Breastplate) \(\+\d\)$/, text: armor,
			rarity: ARMOR_RARITY[i], requires: types(ARMOR), fields: {bonusAc: bonus}, fixed: true,
		})),
		...plus((bonus, i) => ({
			name: `${bonus} Shield (*)`, prefix: bonus, row: /^Shield \(\+/, rows: /^Shield \(\+/, text: shield, rarity: WEAPON_RARITY[i],
			requires: types(["S"]), fields: {bonusAc: bonus}, fixed: true,
		})),
		...plus((bonus, i) => ({
			name: `${bonus} Weapon`, prefix: bonus, row: /^Longsword \(\+/, rows: /^(?!Wand).* \(\+\d\)$/, text: weapon, rarity: WEAPON_RARITY[i],
			requires: [{weapon: true}], ...(year === "2014" ? {excludes: {net: true}} : {}), fields: {bonusWeapon: bonus}, fixed: true,
		})),
	];
};
const resistForms = types => DAMAGE.map(type => ({
	name: `Armor of ${capital(type)} Resistance`, suffix: `of ${capital(type)} Resistance`, row: /^Armor of Resistance/, requires: types(ARMOR),
	fields: {resist: [type]}, fixed: true,
}));
const form = (name, row, requires, more = {}) => ({
	name,
	...(name.includes(" of ") ? {suffix: name.slice(name.indexOf("of "))} : {prefix: name.replace(/ (?:Armor|Sword|Weapon|Axe|Plate|Chain)$/, "")}),
	row, requires, ...more,
});
const SWORD = [{sword: true}];
const SHARP = [{sword: true, dmgType: "S"}];

export const VARIANTS = {
	2014: [
		...bonusForms("2014", {
			ammunition: "You have a bonus to attack and damage rolls made with this piece of magic ammunition. The bonus is determined by the rarity of the ammunition. Once it hits a target, the ammunition is no longer magical.",
			armor: "You have a bonus to AC while wearing this armor. The bonus is determined by its rarity.",
			shield: "While holding this shield, you have a bonus to AC determined by the shield's rarity. This bonus is in addition to the shield's normal bonus to AC.",
		}),
		form("Adamantine Armor", /^Adamantine/, old(METAL), {excludes: HIDE}), ...resistForms(old),
		form("Arrow of Slaying (*)", /^Arrow of Slaying/, [{arrow: true}, {bolt: true}], {suffix: "of Slaying", ammo: true}),
		form("Berserker Axe", /^Berserker Axe/, [{axe: true}]), form("Dancing Sword", /^Dancing/, SWORD),
		form("Defender", /^Defender/, SWORD, {fields: {bonusAc: undefined}}),
		form("Dragon Slayer", /^Dragon Slayer/, SWORD), form("Flame Tongue", /^Flame Tongue/, SWORD, {fields: {resist: undefined}}),
		form("Frost Brand", /^Frost Brand/, SWORD), form("Giant Slayer", /^Giant Slayer/, [{axe: true}, ...SWORD]),
		form("Holy Avenger", /^Holy Avenger/, SWORD, {attune: "by a paladin", fields: {reqAttuneTags: [{class: "paladin"}]}}),
		form("Luck Blade", /^Luck Blade/, SWORD, {fields: {charges: "{@dice 1d4 - 1}", attachedSpells: {charges: {1: ["wish"]}}}}),
		form("Mithral Armor", /^Mithral/, old(METAL), {excludes: HIDE, fields: {strength: null, stealth: false}}),
		form("Nine Lives Stealer", /^Nine Lives/, SWORD, {fields: {charges: "{@dice 1d8 + 1}"}}),
		form("Sword of Life Stealing", /^Sword of Life/, SWORD), form("Sword of Sharpness", /^Sword of Sharp/, SHARP),
		form("Sword of Wounding", /^Sword of Wound/, SWORD),
		form("Vicious Weapon", /^Vicious/, [{weapon: true}], {excludes: {net: true}}), form("Vorpal Sword", /^Vorpal/, SHARP),
	],
	2024: [
		...bonusForms("2024", {}),
		form("Adamantine Armor", /^Adamantine/, now(METAL), {excludes: HIDE}), ...resistForms(now),
		form("Ammunition of Slaying", /^Ammunition of/, now(["A"]), {ammo: true}),
		...PHYSICAL.map(type => form(
			`Armor of Vulnerability (${capital(type)})`, /^Armor of Vuln/, now(ARMOR),
			{fields: {resist: [type], vulnerable: PHYSICAL.filter(other => other !== type)}}
		)),
		form("Berserker Axe", /^Berserker/, named("Battleaxe", "Greataxe", "Halberd")), form("Dancing Sword", /^Dancing/, named(...SWORDS)),
		form("Defender", /^Defender/, MELEE, {fields: {bonusAc: undefined}}),
		form("Demon Armor", /^Demon /, now(ARMOR), {fields: {bonusWeapon: undefined, grantsLanguage: true}}),
		form("Dragon Slayer", /^Dragon Slayer/, ANY), form("Dwarven Plate", /^Dwarven (?:Half )?Plate/, named("Half Plate Armor", "Plate Armor")),
		form("Elven Chain", /^Elven Chain/, named("Chain Mail", "Chain Shirt"), {fields: {grantsProficiency: true}}),
		form("Energy Bow", /^Energy Bow/, named("Longbow", "Shortbow"), {prefix: "Energy", fields: {light: [{bright: 20, dim: 40}]}}),
		form("Flame Tongue", /^Flame Tongue/, MELEE, {fields: {light: [{bright: 40, dim: 80}]}}),
		form("Frost Brand", /^Frost Brand/, named(...SWORDS)), form("Giant Slayer", /^Giant Slayer/, ANY),
		form("Hammer of Thunderbolts", /^Hammer of/, named("Maul", "Warhammer"), {fields: {ability: {str: 4}}}),
		form("Holy Avenger", /^Holy Avenger/, ANY, {attune: "by a paladin", fields: {reqAttuneTags: [{class: "paladin"}]}}),
		form(
			"Luck Blade", /^Luck Blade/, named(...SWORDS, "Sickle"),
			{prefix: "Luck", fields: {charges: "{@dice 1d3}", attachedSpells: {charges: {1: ["wish|xphb"]}}}}
		),
		form("Mithral Armor", /^Mithral/, now(METAL), {excludes: HIDE, fields: {strength: null, stealth: false}}),
		form("Nine Lives Stealer", /^Nine Lives/, ANY, {fields: {charges: "{@dice 1d8 + 1}"}}),
		form("Oathbow", /^Oathbow/, named("Longbow", "Shortbow"), {prefix: "Oath"}),
		form(
			"Plate Armor of Etherealness (*)", /of Etherealness$/, named("Half Plate Armor", "Plate Armor"),
			{
				suffix: "of Etherealness", rows: /Plate Armor of Etherealness$/, row: /Plate Armor of Etherealness$/,
				fields: {attachedSpells: {daily: {"1e": ["etherealness|xphb"]}}},
			}
		),
		form("Sword of Life Stealing", /of Life Stealing$/, named(...SWORDS)),
		form("Sword of Sharpness", /(?<!Oil )of Sharpness$/, named(...CUTTING)), form("Sword of Wounding", /of Wounding$/, named(...SWORDS)),
		form("Vicious Weapon", /^Vicious/, ANY), form("Vorpal Sword", /^Vorpal/, named(...CUTTING)), form("Weapon of Warning", /^Weapon of Warning/, ANY),
	],
};
