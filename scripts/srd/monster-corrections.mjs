// What the source has wrong or leaves out in the stat blocks of monsters. The values come from a comparison with other
// data for the same free rules. A value null takes a field away.

export const MONSTER_NAMES = {
	2014: {"Giant Rat (Diseased)": "Diseased Giant Rat"},
	2024: {},
};

const everyRest = "(Recharges after a Short or Long Rest)";
/** Names of actions, where the source leaves out how often a monster has them: "monster/name of the source". */
export const ACTION_NAMES = {
	2014: {
		"Air Elemental/Whirlwind": "Whirlwind (Recharge 4-6)", "Ankheg/Acid Spray": "Acid Spray (Recharge 6)",
		"Blink Dog/Teleport": "Teleport (Recharge 4-6)", "Chain Devil/Animate Chains": `Animate Chains ${everyRest}`,
		"Clay Golem/Haste": "Haste (Recharge 5-6)", "Cloaker/Phantasms": `Phantasms ${everyRest}`,
		"Dragon Turtle/Steam Breath": "Steam Breath (Recharge 5-6)", "Duergar/Enlarge": `Enlarge ${everyRest}`,
		"Duergar/Invisibility": `Invisibility ${everyRest}`,
		"Dust Mephit/Blinding Breath": "Blinding Breath (Recharge 6)", "Ettercap/Web": "Web (Recharge 5-6)",
		"Ghost/Possession": "Possession (Recharge 6)", "Giant Octopus/Ink Cloud": `Ink Cloud ${everyRest}`, "Giant Spider/Web": "Web (Recharge 5-6)",
		"Gibbering Mouther/Blinding Spittle": "Blinding Spittle (Recharge 5-6)", "Gorgon/Petrifying Breath": "Petrifying Breath (Recharge 5-6)",
		"Ice Devil/Wall of Ice": "Wall of Ice (Recharge 6)", "Ice Mephit/Frost Breath": "Frost Breath (Recharge 6)",
		"Knight/Leadership": `Leadership ${everyRest}`, "Nalfeshnee/Horror Nimbus": "Horror Nimbus (Recharge 5-6)",
		"Octopus/Ink Cloud": `Ink Cloud ${everyRest}`, "Steam Mephit/Steam Breath": "Steam Breath (Recharge 6)",
		"Stone Golem/Slow": "Slow (Recharge 5-6)",
		"Storm Giant/Lightning Strike": "Lightning Strike (Recharge 5-6)", "Vrock/Spores": "Spores (Recharge 6)",
		"Water Elemental/Whelm": "Whelm (Recharge 4-6)",
	},
	2024: {},
};

/** Where the source has an action in the wrong list. */
export const ACTION_TYPES = {"Shrieker/Shriek": "REACTION"};

/** Wrong numbers and words in a text: monster -> [[wrong, right]]. */
export const TEXT_CORRECTIONS = {
	2014: {
		"Assassin": [["extra 13 (4d6)", "extra 14 (4d6)"]], "Kraken": [["Attack: +7 to hit", "Attack: +17 to hit"]],
		"Solar": [["190 hit points", "100 hit points"]],
		"Copper Dragon Wyrmling": [["1 5-foot", "15-foot"]], "Remorhaz": [["oft he", "of the"]],
	},
	2024: {
		"Bandit Captain": [[
			/^The captain adds 2 to its AC.*$/,
			"Trigger: The bandit is hit by a melee attack roll while holding a weapon. Response: The bandit adds 2 to its AC against that attack, possibly causing it to miss.",
		]],
	},
};

const each = (names, fields) => Object.fromEntries(names.map(name => [name, fields]));
/** Several lists of corrections together. A monster can stand in more than one of them. */
function merge (...parts) {
	const out = {};
	for (const [name, fields] of parts.flatMap(part => Object.entries(part))) out[name] = {...out[name], ...fields};
	return out;
}
const blindBeyond = {senses: ["blindsight 60 ft. (blind beyond this radius)"]};
const fungus = {senses: ["blindsight 30 ft. (blind beyond this radius)"]};
const PHYSICAL = ["bludgeoning", "piercing", "slashing"];
const swarm = {resist: PHYSICAL, conditionImmune: ["charmed", "frightened", "grappled", "paralyzed", "petrified", "prone", "restrained", "stunned"]};
const heads = {conditionImmune: ["blinded", "charmed", "deafened", "frightened", "stunned", "unconscious"]};
const sees = feet => ({senses: [`Darkvision ${feet} ft. (unimpeded by magical Darkness)`]});
const angel = {conditionImmune: ["charmed", "exhaustion", "frightened"]};

export const MONSTER_CORRECTIONS = {
	2014: merge(
		each(
			["Animated Armor", "Black Pudding", "Flying Sword", "Gelatinous Cube", "Gray Ooze", "Ochre Jelly", "Rug of Smothering", "Shambling Mound"],
			blindBeyond
		),
		each(["Shrieker", "Violet Fungus"], fungus),
		{
			"Grimlock": {senses: ["blindsight 30 ft. or 10 ft. while deafened (blind beyond this radius)"]},
			"Hunter Shark": {senses: ["blindsight 30 ft."]}, "Wererat": {senses: ["darkvision 60 ft. (rat form only)"]},
			"Archmage": {resist: [{special: "damage from spells"}, {resist: PHYSICAL, preNote: "nonmagical", note: "(from stoneskin)", cond: true}]},
			"Wight": {
				resist: ["necrotic", {resist: PHYSICAL, note: "from nonmagical attacks not made with silvered weapons", cond: true}],
				immune: ["poison"], conditionImmune: ["exhaustion", "poisoned"],
			},
			"Black Bear": {skill: {perception: "+3"}}, "Swarm of Ravens": {skill: {perception: "+5"}},
			"Half-Red Dragon Veteran": {skill: {athletics: "+5", perception: "+2"}},
			"Lich": {skill: {arcana: "+19", history: "+12", insight: "+9", perception: "+9"}},
			"Night Hag": {skill: {deception: "+6", insight: "+5", perception: "+5", stealth: "+5"}},
			"Spy": {skill: {
				"deception": "+5", "insight": "+4", "investigation": "+5", "perception": "+6", "persuasion": "+5", "sleight of hand": "+4",
				"stealth": "+4",
			}},
			"Blink Dog": {passive: 13}, "Bone Devil": {passive: 12}, "Chain Devil": {passive: 11, cr: "8"}, "Spider": {passive: 10},
			"Manticore": {languages: ["Common"]},
			"Ice Devil": {immune: ["cold", "fire", "poison"]}, "Zombie": {immune: ["poison"]}, "Mummy Lord": {vulnerable: ["fire"]},
			"Crocodile": {speed: {walk: 20, swim: 30}}, "Priest": {speed: {walk: 30}}, "Young Blue Dragon": {speed: {walk: 40, burrow: 20, fly: 80}},
			"Werebear": {speed: {walk: {number: 30, condition: "(40 ft., climb 30 ft. in bear or hybrid form)"}}},
			"Wereboar": {speed: {walk: {number: 30, condition: "(40 ft. in boar form)"}}},
			"Weretiger": {speed: {walk: {number: 30, condition: "(40 ft. in tiger form)"}}},
			"Werewolf": {speed: {walk: {number: 30, condition: "(40 ft. in wolf form)"}}},
			"Cult Fanatic": {hp: {average: 33, formula: "6d8 + 6"}}, "Duergar": {hp: {average: 26, formula: "4d8 + 8"}},
			"Reef Shark": {hp: {average: 22, formula: "4d8 + 4"}}, "Giant Elk": {ac: [14]},
			"Swarm of Spiders": {conditionImmune: swarm.conditionImmune},
		},
	),
	2024: merge(
		each(
			[
				"Archmage", "Assassin", "Bandit", "Bandit Captain", "Berserker", "Commoner", "Cultist", "Cultist Fanatic", "Druid", "Gladiator",
				"Guard", "Guard Captain", "Knight", "Mage", "Mummy", "Mummy Lord", "Noble", "Pirate", "Pirate Captain", "Priest", "Priest Acolyte",
				"Scout", "Spy", "Tough", "Tough Boss", "Vampire", "Vampire Familiar", "Vampire Spawn", "Warrior Infantry", "Warrior Veteran",
				"Werebear", "Wereboar", "Wererat", "Weretiger", "Werewolf", "Wraith",
			],
			{size: ["S", "M"]}
		),
		each(
			[
				"Badger", "Bat", "Cat", "Crab", "Flying Snake", "Frog", "Hawk", "Homunculus", "Imp", "Lizard", "Owl", "Piranha", "Pseudodragon",
				"Quasit", "Rat", "Raven", "Scorpion", "Seahorse", "Sphinx of Wonder", "Spider", "Sprite", "Stirge", "Venomous Snake", "Weasel",
				"Will-o'-Wisp",
			],
			{size: ["T"]}
		),
		each(
			[
				"Swarm of Bats", "Swarm of Crawling Claws", "Swarm of Insects", "Swarm of Piranhas", "Swarm of Rats", "Swarm of Ravens",
				"Swarm of Venomous Snakes",
			],
			swarm
		),
		{"Swarm of Crawling Claws": {
			conditionImmune: [
				"charmed", "exhaustion", "frightened", "grappled", "incapacitated", "paralyzed", "petrified", "poisoned", "prone", "restrained",
				"stunned",
			],
		}},
		each(["Clay Golem", "Couatl", "Fire Elemental", "Invisible Stalker", "Tarrasque"], {resist: PHYSICAL}),
		each(["Awakened Tree", "Treant"], {resist: ["bludgeoning", "piercing"], vulnerable: ["fire"]}),
		each(["Ghost", "Specter"], {resist: ["acid", "bludgeoning", "cold", "fire", "lightning", "piercing", "slashing", "thunder"]}),
		each(["Awakened Shrub", "Dust Mephit", "Ice Mephit", "Mummy", "Mummy Lord"], {vulnerable: ["fire"]}),
		each(["Magma Mephit", "Salamander"], {vulnerable: ["cold"]}),
		each(["Minotaur Skeleton", "Skeleton", "Warhorse Skeleton"], {vulnerable: ["bludgeoning"]}),
		each(["Death Dog", "Ettin", "Hydra"], heads), each(["Deva", "Planetar"], angel),
		each(["Shrieker Fungus", "Violet Fungus"], {conditionImmune: ["blinded", "charmed", "deafened", "frightened"]}),
		each(["Cloaker", "Knight"], {conditionImmune: ["frightened"]}), each(["Doppelganger", "Night Hag"], {conditionImmune: ["charmed"]}),
		each(["Barbed Devil", "Bearded Devil", "Bone Devil", "Chain Devil", "Imp", "Lemure"], sees(120)), {"Horned Devil": sees(150)},
		{
			"Awakened Shrub": {resist: ["piercing"]}, "Air Elemental": {resist: [...PHYSICAL, "lightning"]},
			"Chain Devil": {resist: [...PHYSICAL, "cold"]}, "Will-o'-Wisp": {resist: [...PHYSICAL, "acid", "cold", "fire", "necrotic"]},
			"Wraith": {resist: [...PHYSICAL, "acid", "cold", "fire"]},
			"Half-Dragon": {resist: [{special: "the damage type of the Draconic Origin trait below"}]},
			"Archmage": {conditionImmune: [{conditionImmune: ["charmed"], note: "(with Mind Blank)", cond: true}]},
			"Vampire Familiar": {conditionImmune: [{conditionImmune: ["charmed"], note: "(except from its vampire master)", cond: true}]},
			"Cockatrice": {conditionImmune: ["petrified"]}, "Gibbering Mouther": {conditionImmune: ["prone"]},
			"Gorgon": {conditionImmune: ["exhaustion", "petrified"]},
			"Gray Ooze": {conditionImmune: ["blinded", "charmed", "deafened", "exhaustion", "frightened", "grappled", "prone", "restrained"]},
			"Rakshasa": {
				conditionImmune: ["charmed", "frightened"],
				vulnerable: [{vulnerable: ["piercing"], note: "from weapons wielded by creatures under the effect of a Bless spell", cond: true}],
			},
			"Earth Elemental": {vulnerable: ["thunder"]}, "Shadow": {vulnerable: ["radiant"]},
			"Black Pudding": {immune: ["acid", "cold", "lightning", "slashing"]}, "Ochre Jelly": {immune: ["lightning", "slashing"]},
			"Clay Golem": {speed: {walk: 20}}, "Swarm of Insects": {speed: {walk: 20, climb: 20}},
			"Giant Frog": {skill: {perception: "+2", stealth: "+3"}}, "Panther": {skill: {perception: "+4", stealth: "+7"}}, "Octopus": {con: 11},
			...Object.fromEntries([["Werebear", "bear"], ["Wereboar", "boar"], ["Weretiger", "tiger"], ["Werewolf", "wolf"]].map(
				([name, form]) => [name, {speed: {walk: {number: 30, condition: `(40 ft.${form === "bear" ? ", climb 30 ft." : ""} in ${form} form)`}}}]
			)),
		},
	),
};
