// What the text of a magic item does not say in a form that a program reads well: the spells that it casts, and some
// values. A value null takes a field away that the text seems to give.

/** The weight of items in pounds, where the text or the kind of item has one. */
export const ITEM_WEIGHTS = {
	"Bag of Holding": 15, "Bag of Devouring": 15, "Handy Haversack": 5, "Efficient Quiver": 2, "Folding Boat": 4, "Crystal Ball": 3,
	"Apparatus of the Crab": 500, "Mirror of Life Trapping": 50,
};

/** The common item that a magic item is made of, where the source does not name it. */
export const BASE_ITEMS = [
	[/Dragon Scale Mail$/, "scale-mail"], [/^Armor of Invulnerability$/, "plate"], [/^Glamoured Studded/, "studded-leather"],
	[/^Dagger of/, "dagger"], [/^Dwarven Thrower$/, "warhammer"],
	[/^Javelin of/, "javelin"], [/^Mace of/, "mace"], [/^Scimitar of/, "scimitar"], [/^Sun Blade$/, "longsword"], [/^Trident of/, "trident"],
	[/\bShield\b/, "shield"],
];

const COMMON_SPELLS = {
	"Amulet of the Planes": ["plane shift"],
	"Boots of Levitation": {will: ["levitate"]},
	"Candle of Invocation": {limited: {1: ["gate"]}},
	"Cape of the Mountebank": {daily: {1: ["dimension door"]}},
	"Circlet of Blasting": {daily: {"1e": ["scorching ray"]}},
	"Cloak of Arachnida": {daily: {"1e": ["web"]}},
	"Cloak of the Bat": {daily: {"1e": ["polymorph"]}},
	"Crystal Ball": ["scrying"],
	"Crystal Ball of Mind Reading": ["detect thoughts", "scrying"],
	"Crystal Ball of Telepathy": {will: ["scrying"], daily: {"1e": ["suggestion"]}},
	"Crystal Ball of True Seeing": ["scrying"],
	"Cubic Gate": ["gate", "plane shift"],
	"Efreeti Bottle": {limited: {3: ["wish"]}},
	"Eyes of Charming": {charges: {1: ["charm person"]}},
	"Hat of Disguise": {will: ["disguise self"]},
	"Helm of Brilliance": {limited: {10: ["prismatic spray"], 20: ["wall of fire"], 30: ["fireball"], 40: ["daylight"]}},
	"Helm of Comprehending Languages": {will: ["comprehend languages"]},
	"Helm of Telepathy": {will: ["detect thoughts"], daily: {"1e": ["suggestion"]}},
	"Helm of Teleportation": {charges: {1: ["teleport"]}},
	"Necklace of Fireballs": {limited: {9: ["fireball"]}},
	"Oil of Etherealness": ["etherealness"],
	"Oil of Slipperiness": ["freedom of movement"],
	"Potion of Animal Friendship": ["animal friendship"],
	"Potion of Clairvoyance": ["clairvoyance"],
	"Potion of Diminution": ["enlarge/reduce"],
	"Potion of Gaseous Form": ["gaseous form"],
	"Potion of Growth": ["enlarge/reduce"],
	"Potion of Heroism": ["bless"],
	"Potion of Mind Reading": ["detect thoughts"],
	"Potion of Speed": ["haste"],
	"Ring of Animal Influence": {charges: {1: ["animal friendship", "fear", "speak with animals"]}},
	"Ring of Jumping": {will: ["jump"]},
	"Ring of Shooting Stars": {will: ["dancing lights", "light"], charges: {1: ["faerie fire"]}},
	"Ring of Telekinesis": {will: ["telekinesis"]},
	"Ring of Three Wishes": {charges: {1: ["wish"]}},
	"Robe of Stars": {charges: {1: ["magic missile#5"]}},
	"Rod of Alertness": {will: ["detect evil and good", "detect magic", "detect poison and disease", "see invisibility"]},
	"Staff of Charming": {charges: {1: ["charm person", "command", "comprehend languages"]}},
	"Staff of Fire": {charges: {1: ["burning hands"], 3: ["fireball"], 4: ["wall of fire"]}},
	"Staff of Frost": {charges: {1: ["fog cloud"], 4: ["ice storm", "wall of ice"], 5: ["cone of cold"]}},
	"Staff of Healing": {charges: {1: ["cure wounds"], 2: ["lesser restoration"], 5: ["mass cure wounds"]}},
	"Staff of Power": {charges: {
		1: ["magic missile", "ray of enfeeblement"], 2: ["levitate"],
		5: ["cone of cold", "fireball#5", "hold monster", "lightning bolt#5", "wall of force"], 6: ["globe of invulnerability"],
	}},
	"Staff of Swarming Insects": {charges: {4: ["giant insect"], 5: ["insect plague"]}},
	"Staff of the Magi": {
		will: ["arcane lock", "detect magic", "enlarge/reduce", "light", "mage hand", "protection from evil and good"],
		charges: {
			2: ["flaming sphere", "invisibility", "knock", "web"], 3: ["dispel magic"], 4: ["ice storm", "wall of fire"],
			5: ["passwall", "telekinesis"], 7: ["conjure elemental", "fireball#7", "lightning bolt#7", "plane shift"],
		},
	},
	"Trident of Fish Command": {charges: {1: ["dominate beast"]}},
	"Wand of Binding": {charges: {2: ["hold person"], 5: ["hold monster"]}},
	"Wand of Fireballs": {charges: {1: ["fireball"]}},
	"Wand of Lightning Bolts": {charges: {1: ["lightning bolt"]}},
	"Wand of Magic Detection": {charges: {1: ["detect magic"]}},
	"Wand of Magic Missiles": {charges: {1: ["magic missile"]}},
	"Wand of Polymorph": {charges: {1: ["polymorph"]}},
	"Wand of Web": {charges: {1: ["web"]}},
	"Wind Fan": {daily: {"1e": ["gust of wind"]}},
	"Figurine of Wondrous Power, Silver Raven": ["animal messenger"],
};
const onceConjure = {daily: {1: ["conjure elemental"]}};
const gemConjure = {limited: {1: ["conjure elemental"]}};
/** The spells of an item: a list, or by how often it casts them. "fireball#5" is a fireball of level 5. */
export const ITEM_SPELLS = {
	2014: {
		...COMMON_SPELLS,
		"Bowl of Commanding Water Elementals": onceConjure, "Brazier of Commanding Fire Elementals": onceConjure,
		"Censer of Controlling Air Elementals": onceConjure, "Stone of Controlling Earth Elementals": onceConjure,
		"Elemental Gem, Blue Sapphire": gemConjure, "Elemental Gem, Emerald": gemConjure, "Elemental Gem, Red Corundum": gemConjure,
		"Elemental Gem, Yellow Diamond": gemConjure,
		"Deck of Many Things": ["wish"],
		"Medallion of Thoughts": {daily: {"1e": ["detect thoughts"]}},
		"Necklace of Prayer Beads": {other: [
			"bless", "branding smite", "cure wounds", "greater restoration", "lesser restoration", "planar ally", "wind walk",
		]},
		"Orb of Dragonkind": {will: ["detect magic"], charges: {1: ["daylight"], 2: ["death ward"], 3: ["cure wounds#5", "scrying"]}},
		"Plate Armor of Etherealness": {daily: {"1e": ["etherealness"]}},
		"Ring of Air Elemental Command": {charges: {1: ["wind wall"], 2: ["dominate monster", "gust of wind"], 3: ["chain lightning"]}},
		"Ring of Earth Elemental Command": {charges: {2: ["dominate monster", "stone shape"], 3: ["stoneskin", "wall of stone"]}},
		"Ring of Fire Elemental Command": {charges: {1: ["burning hands"], 2: ["dominate monster", "fireball"], 3: ["wall of fire"]}},
		"Ring of Water Elemental Command": {charges: {
			1: ["create or destroy water"], 2: ["dominate monster", "ice storm"], 3: ["control water", "wall of ice"],
		}},
		"Staff of the Woodlands": {
			will: ["pass without trace"],
			charges: {
				1: ["animal friendship", "speak with animals"], 2: ["barkskin", "locate animals or plants"], 3: ["speak with plants"], 5: ["awaken"],
				6: ["wall of thorns"],
			},
		},
		"Wand of Fear": {charges: {1: ["command"]}},
		"Wand of Wonder": {charges: {
			1: [
				"darkness", "detect thoughts", "enlarge/reduce", "faerie fire", "fireball", "gust of wind", "invisibility", "lightning bolt", "slow",
				"stinking cloud",
			],
		}},
	},
	2024: {
		...COMMON_SPELLS,
		"Chime of Opening": ["knock"],
		"Cube of Force": {charges: {1: ["mage armor", "shield"], 3: ["tiny hut"], 4: ["private sanctum", "resilient sphere"], 5: ["wall of force"]}},
		"Dragon Orb": {will: ["detect magic"], charges: {1: ["daylight"], 2: ["death ward"], 3: ["scrying"], 4: ["cure wounds#9"]}},
		"Medallion of Thoughts": {charges: {1: ["detect thoughts"]}},
		"Mysterious Deck": ["wish"],
		"Necklace of Prayer Beads": {other: ["bless", "cure wounds", "greater restoration", "guardian of faith", "shining smite", "wind walk"]},
		"Ring of Elemental Command (Air)": {charges: {0: ["feather fall"], 1: ["wind wall"], 2: ["gust of wind"], 3: ["chain lightning"]}},
		"Ring of Elemental Command (Earth)": {charges: {2: ["stone shape"], 3: ["stoneskin", "wall of stone"], 5: ["earthquake"]}},
		"Ring of Elemental Command (Fire)": {charges: {1: ["burning hands"], 2: ["fireball"], 3: ["wall of fire"], 4: ["fire storm"]}},
		"Ring of Elemental Command (Water)": {charges: {1: ["create or destroy water"], 2: ["ice storm", "water walk"], 3: ["wall of ice"], 5: ["tsunami"]}},
		"Ring of Water Walking": {will: ["water walk"]},
		"Rod of Resurrection": {charges: {1: ["heal"], 5: ["resurrection"]}},
		"Sending Stones": {daily: {"1e": ["sending"]}},
		"Staff of Healing": {will: ["cure wounds"], charges: {2: ["lesser restoration"], 5: ["mass cure wounds"]}},
		"Staff of the Woodlands": {charges: {
			1: ["animal friendship", "speak with animals"], 2: ["barkskin", "locate animals or plants", "pass without trace"],
			3: ["speak with plants"], 5: ["awaken"], 6: ["wall of thorns"],
		}},
		"Wand of Fear": {charges: {1: ["command"], 3: ["fear"]}},
		"Wand of Wonder": {charges: {
			1: [
				"darkness", "enlarge/reduce", "faerie fire", "fireball", "greater restoration", "gust of wind", "invisibility", "lightning bolt",
				"polymorph", "slow", "stinking cloud",
			],
		}},
	},
};

const everyDawn = {recharge: "dawn"};
const horn = {recharge: "dawn", rechargeAmount: "{@dice 1d3}"};
const climbsLikeWalking = {modifySpeed: {equal: {climb: "walk"}}};
const allDamage = ["acid", "bludgeoning", "cold", "fire", "force", "lightning", "necrotic", "piercing", "poison", "psychic", "radiant", "slashing", "thunder"];
const elemental = (plane, fields) => [`Ring of Elemental Command (${plane})`, fields];

export const ITEM_CORRECTIONS = {
	both: {
		"Bag of Holding": {containerCapacity: {weight: [500], weightless: true}},
		"Belt of Dwarvenkind": {resist: ["poison"], grantsLanguage: true},
		"Boots of Speed": {modifySpeed: {multiply: {walk: 2}}},
		"Boots of Striding and Springing": {modifySpeed: {static: {walk: 30}}},
		"Cloak of Arachnida": climbsLikeWalking, "Slippers of Spider Climbing": climbsLikeWalking, "Potion of Climbing": climbsLikeWalking,
		"Cloak of the Bat": {modifySpeed: null},
		"Potion of Flying": {modifySpeed: {equal: {fly: "walk"}}},
		"Wings of Flying": {modifySpeed: {static: {fly: 60}}},
		"Bracers of Archery": {grantsProficiency: true, bonusWeaponDamage: "+2"},
		"Eyes of Charming": {...everyDawn, rechargeAmount: 3},
		"Pipes of Haunting": horn, "Pipes of the Sewers": horn,
		"Bag of Tricks, Gray": everyDawn, "Bag of Tricks, Rust": everyDawn, "Bag of Tricks, Tan": everyDawn,
		"Ring of Three Wishes": {charges: 3},
		"Robe of Stars": {charges: 6, ...everyDawn, rechargeAmount: "{@dice 1d6}"},
		"Manual of Bodily Health": {ability: {con: 2}}, "Manual of Gainful Exercise": {ability: {str: 2}}, "Manual of Quickness of Action": {ability: {dex: 2}},
		"Tome of Clear Thought": {ability: {int: 2}}, "Tome of Leadership and Influence": {ability: {cha: 2}}, "Tome of Understanding": {ability: {wis: 2}},
		"Hammer of Thunderbolts": {ability: {str: 4}},
		"Periapt of Proof against Poison": {immune: ["poison"], conditionImmune: ["poisoned"]},
		"Robe of the Archmagi": {bonusSpellAttack: "+2", bonusSpellSaveDc: "+2"},
		"Stone of Good Luck": {bonusSavingThrow: "+1", bonusAbilityCheck: "+1"},
		"Ioun Stone, Mastery": {bonusProficiencyBonus: "+1"},
		"Dwarven Thrower": {reqAttune: "by a dwarf", reqAttuneTags: [{race: "dwarf"}]},
		"Talisman of Pure Good": {reqAttuneTags: [{alignment: ["G"]}]}, "Talisman of Ultimate Evil": {reqAttuneTags: [{alignment: ["E"]}]},
		"Sun Blade": {dmgType: "R"},
		"Potion of Healing": {value: 5000},
		"Figurine of Wondrous Power, Ivory Goats": {recharge: null, rechargeAmount: null, charges: null},
	},
	2014: {
		"Cube of Force": {charges: 36}, "Staff of Charming": {charges: 10}, "Demon Armor": {bonusWeapon: "+1"}, "Oil of Sharpness": {bonusWeapon: "+3"},
		"Dwarven Thrower": {property: ["T", "V"], range: "20/60"}, "Sun Blade": {dmgType: "R", property: ["F", "V"]},
		"Elven Chain": {grantsProficiency: true}, "Handy Haversack": {containerCapacity: {weight: [20, 20, 80], weightless: true}},
		"Periapt of Health": {conditionImmune: ["disease"]}, "Ring of Shooting Stars": {reqAttune: "outdoors at night"},
		"Horn of Valhalla, Silver": {reqAttune: null}, "Figurine of Wondrous Power, Ebony Fly": {reqAttune: null},
		"Ring of Fire Elemental Command": {immune: null}, "Ring of Water Elemental Command": {resist: null, modifySpeed: null},
		"Staff of Swarming Insects": {rarity: "rare"}, "Staff of the Python": {rarity: "uncommon"}, "Ioun Stone, Agility": {rarity: "very rare"},
		"Winged Boots": {modifySpeed: {equal: {fly: "walk"}}},
	},
	2024: {
		"Armor of Invulnerability": {resist: ["bludgeoning", "piercing", "slashing"]}, "Oil of Sharpness": {bonusWeapon: "+3"},
		"Talisman of Ultimate Evil": {reqAttuneTags: null},
		"Bag of Holding": {weight: 5, containerCapacity: {weight: [500], weightless: true}}, "Cube of Force": {charges: 10},
		"Sun Blade": {dmgType: "R", property: ["F|XPHB", "V|XPHB"]},
		"Dwarven Thrower": {
			property: ["T|XPHB", "V|XPHB"], range: "20/60", reqAttune: "by a dwarf or a creature attuned to a Belt of Dwarvenkind",
			reqAttuneTags: [{race: "dwarf"}],
		},
		"Handy Haversack": {containerCapacity: {weight: [200, 200, 500], weightless: true}},
		"Staff of Withering": {reqAttune: "by a cleric, druid, or warlock", reqAttuneTags: [{class: "cleric"}, {class: "druid"}, {class: "warlock"}]},
		"Winged Boots": {modifySpeed: {static: {fly: 30}}, charges: 4, ...everyDawn, rechargeAmount: "{@dice 1d4}"},
		"Talisman of Pure Good": {reqAttune: "by a cleric or paladin", reqAttuneTags: [{class: "cleric"}, {class: "paladin"}]},
		"Potion of Invulnerability": {resist: allDamage}, "Shield of the Cavalier": {bonusAc: "+2"},
		"Rod of Resurrection": {...everyDawn, rechargeAmount: 1},
		"Quarterstaff of the Acrobat": {property: ["T|XPHB", "V|XPHB"], range: "30/120", light: [{dim: 10}], bonusAc: null},
		"Spell Scroll (Cantrip)": {value: 3000}, "Spell Scroll (Level 1)": {value: 5000},
		...Object.fromEntries(["+1", "+2", "+3"].map(
			bonus => [`${bonus} Wand of the War Mage`, {reqAttune: "by a spellcaster", reqAttuneTags: [{spellcasting: true}]}]
		)),
		...Object.fromEntries([
			elemental("Air", {resist: ["lightning"]}), elemental("Earth", {resist: ["acid"]}), elemental("Fire", {immune: ["fire"]}),
			elemental("Water", {modifySpeed: {static: {swim: 60}}}),
		]),
	},
};
