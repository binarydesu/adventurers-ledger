// What the text of a class does not say in a form that a program can read: the order of the features, the numbers of
// multiclassing, the spells of a subclass and the choices. The source has the texts and the columns of the class table.
//
// `features` has the names by level, with ";" between them. A star marks a feature of the subclass. `parts` are parts of
// a text that stand as a feature of their own. `choices` are parts of which a character has one. `points` says what a
// feature costs.

const ability = (...levels) => Object.fromEntries(levels.map(level => [level, "Ability Score Improvement"]));
/** Puts the lists of features together: {4: "A"} and {4: "B"} give {4: "A; B"}. */
function levels (...lists) {
	const out = {};
	for (const [level, names] of lists.flatMap(Object.entries)) out[level] = out[level] ? `${out[level]}; ${names}` : names;
	return out;
}
const USUAL = ability(4, 8, 12, 16, 19);
const USUAL_NEW = {...ability(4, 8, 12, 16), 19: "Epic Boon"};
const subclassAt = (name, ...at) => Object.fromEntries(at.map(level => [level, `${name}*`]));
const newSubclass = (...at) => subclassAt("Subclass Feature", ...at);

const KI = ["Flurry of Blows", "Patient Defense", "Step of the Wind"];
const points = (name, list) => Object.fromEntries(Object.entries(list).map(([feature, amount]) => [feature, {name, ...(amount ? {amount} : {})}]));
const style = (level, ...more) => ({name: "Fighting Style", category: ["FS", ...more], progression: {[level]: 1}});
const styles = (level, type) => ({name: "Fighting Style", featureType: [type], progression: {[level]: 1}});
const invocations = progression => ({name: "Eldritch Invocations", featureType: ["EI"], progression});
const metamagic = progression => ({name: "Metamagic", featureType: ["MM"], progression});
const arcana = {11: {6: 1}, 13: {7: 1}, 15: {8: 1}, 17: {9: 1}};
/** A spell book: six spells at level 1, and two more at each later level. */
const spellBook = {spellsKnownProgressionFixed: [6, ...Array(19).fill(2)], spellsKnownProgressionFixedAllowLowerLevel: true};

const anySpells = (count, upTo, more = "") => Array(count).fill(null).map(() => ({
	choose: `level=${Array.from({length: upTo + 1}, (_, n) => n).join(";")}${more}`,
}));
/** {3: "bless, cure wounds"} gives the lists of names by level. */
const spellNames = lists => Object.fromEntries(Object.entries(lists).map(([level, names]) => [level, names.split(", ")]));
const prepared = lists => [{prepared: spellNames(lists)}];
const lands = (all, more = {}) => Object.entries(all).map(([name, lists]) => ({name, ...more, prepared: spellNames(lists)}));
const oneCantrip = {known: {1: {_: [{choose: "level=0|class=Druid"}]}}};

const body = ["light", "medium", "shield"];
export const CLASS_PLANS = {
	2014: {
		Barbarian: {
			title: "Primal Path", needs: {str: 13}, gains: {weapons: ["simple", "martial"], armor: ["shield"]},
			features: levels(
				{
					1: "Rage; Unarmored Defense", 2: "Danger Sense; Reckless Attack", 3: "Primal Path*", 5: "Extra Attack; Fast Movement",
					7: "Feral Instinct", 9: "Brutal Critical (1 die)", 11: "Relentless Rage", 13: "Brutal Critical (2 dice)", 15: "Persistent Rage",
					17: "Brutal Critical (3 dice)", 18: "Indomitable Might", 20: "Primal Champion",
				},
				USUAL, {6: "Path Feature*", 10: "Path feature*", 14: "Path feature*"}
			),
			subclass: {name: "Path of the Berserker", shortName: "Berserker", at: 3},
		},
		Bard: {
			title: "Bard College", needs: {cha: 13}, gains: {skills: 1, instruments: 1, armor: ["light"]}, caster: "full", ability: "cha", known: true,
			more: {additionalSpells: [{name: "Magical Secrets", known: {10: anySpells(2, 5), 14: anySpells(2, 7), 18: [{choose: ""}, {choose: ""}]}}]},
			features: levels(
				{
					1: "Bardic Inspiration; Spellcasting", 2: "Jack of All Trades; Song of Rest (d6)", 3: "Bard College*; Expertise",
					5: "Bardic Inspiration (d8); Font of Inspiration", 6: "Countercharm; Bard College feature*", 9: "Song of Rest (d8)",
					10: "Bardic Inspiration (d10); Expertise; Magical Secrets", 13: "Song of Rest (d10)",
					14: "Magical Secrets; Bard College feature*", 15: "Bardic Inspiration (d12)", 17: "Song of Rest (d12)", 18: "Magical Secrets",
					20: "Superior Inspiration",
				},
				USUAL
			),
			subclass: {
				name: "College of Lore", shortName: "Lore", at: 3,
				more: {additionalSpells: [{name: "Additional Magical Secrets", known: {6: anySpells(2, 3)}}]},
			},
		},
		Cleric: {
			title: "Divine Domain", needs: {wis: 13}, gains: {armor: body}, caster: "full", ability: "wis", prepares: "<$level$> + <$wis_mod$>",
			features: levels(
				{
					1: "Spellcasting; Divine Domain*", 2: "Channel Divinity; Divine Domain feature*", 5: "Destroy Undead (CR 1/2)",
					6: "Channel Divinity; Divine Domain feature*", 8: "Destroy Undead (CR 1); Divine Domain feature*", 10: "Divine Intervention",
					11: "Destroy Undead (CR 2)", 14: "Destroy Undead (CR 3)", 17: "Destroy Undead (CR 4); Divine Domain feature*",
					18: "Channel Divinity", 20: "Divine Intervention Improvement",
				},
				USUAL
			),
			parts: {"Channel Divinity": ["Channel Divinity: Turn Undead"]},
			points: points("Channel Divinity", {"Channel Divinity: Turn Undead": 0, "Channel Divinity: Preserve Life": 0}),
			subclass: {
				name: "Life Domain", shortName: "Life", at: 1,
				more: {additionalSpells: prepared({
					1: "bless, cure wounds", 3: "lesser restoration, spiritual weapon", 5: "beacon of hope, revivify",
					7: "death ward, guardian of faith", 9: "mass cure wounds, raise dead",
				})},
			},
		},
		Druid: {
			title: "Druid Circle", needs: {wis: 13}, gains: {armor: body}, caster: "full", ability: "wis", prepares: "<$level$> + <$wis_mod$>",
			features: levels(
				{
					1: "Druidic; Spellcasting", 2: "Wild Shape; Druid Circle*", 4: "Wild Shape Improvement", 6: "Druid Circle feature*",
					8: "Wild Shape Improvement", 10: "Druid Circle feature*", 14: "Druid Circle feature*", 18: "Beast Spells; Timeless Body",
					20: "Archdruid",
				},
				USUAL
			),
			subclass: {
				name: "Circle of the Land", shortName: "Land", at: 2, with: {2: "Bonus Cantrip; Natural Recovery; Circle Spells"},
				more: {
					additionalSpells: lands({
						Arctic: {
							3: "hold person, spike growth", 5: "sleet storm, slow", 7: "freedom of movement, ice storm",
							9: "commune with nature, cone of cold",
						},
						Coast: {
							3: "mirror image, misty step", 5: "water breathing, water walk", 7: "control water, freedom of movement",
							9: "conjure elemental, scrying",
						},
						Desert: {
							3: "blur, silence", 5: "create food and water, protection from energy", 7: "blight, hallucinatory terrain",
							9: "insect plague, wall of stone",
						},
						Forest: {
							3: "barkskin, spider climb", 5: "call lightning, plant growth", 7: "divination, freedom of movement",
							9: "commune with nature, tree stride",
						},
						Grassland: {
							3: "invisibility, pass without trace", 5: "daylight, haste", 7: "divination, freedom of movement",
							9: "dream, insect plague",
						},
						Mountain: {
							3: "spider climb, spike growth", 5: "lightning bolt, meld into stone", 7: "stone shape, stoneskin",
							9: "passwall, wall of stone",
						},
						Swamp: {
							3: "darkness, acid arrow", 5: "water walk, stinking cloud", 7: "freedom of movement, locate creature",
							9: "insect plague, scrying",
						},
					}, oneCantrip),
				},
			},
		},
		Fighter: {
			title: "Martial Archetype", needs: {or: [{str: 13, dex: 13}]}, gains: {weapons: ["simple", "martial"], armor: body},
			more: {optionalfeatureProgression: [styles(1, "FS:F")]}, options: {"Fighting Style": "FS:F"},
			features: levels(
				{
					1: "Fighting Style; Second Wind", 2: "Action Surge", 3: "Martial Archetype*", 5: "Extra Attack", 7: "Martial Archetype feature*",
					9: "Indomitable", 10: "Martial Archetype feature*", 11: "Extra Attack (2)", 13: "Indomitable (two uses)",
					15: "Martial Archetype feature*", 17: "Action Surge (two uses); Indomitable (three uses)", 18: "Martial Archetype feature*",
					20: "Extra Attack (3)",
				},
				USUAL, ability(6, 14)
			),
			subclass: {name: "Champion", shortName: "Champion", at: 3, more: {optionalfeatureProgression: [styles(10, "FS:F")]}},
		},
		Monk: {
			title: "Monastic Tradition", needs: {dex: 13, wis: 13}, gains: {weapons: ["simple", "shortsword"]},
			features: levels(
				{
					1: "Martial Arts; Unarmored Defense", 2: "Ki; Unarmored Movement", 3: "Deflect Missiles; Monastic Tradition*", 4: "Slow Fall",
					5: "Extra Attack; Stunning Strike", 6: "Ki-Empowered Strikes; Monastic Tradition feature*", 7: "Evasion; Stillness of Mind",
					9: "Unarmored Movement improvement", 10: "Purity of Body", 11: "Monastic Tradition feature*", 13: "Tongue of the Sun and Moon",
					14: "Diamond Soul", 15: "Timeless Body", 17: "Monastic Tradition feature*", 18: "Empty Body", 20: "Perfect Self",
				},
				USUAL
			),
			parts: {Ki: KI},
			points: points(
				"Ki",
				{...Object.fromEntries(KI.map(name => [name, 0])), "Stunning Strike": 1, "Diamond Soul": 1, "Empty Body": 4, "Quivering Palm": 3}
			),
			subclass: {
				name: "Way of the Open Hand", shortName: "Open Hand", at: 3,
				more: {additionalSpells: [{innate: {11: {daily: {1: ["sanctuary"]}}}, ability: "wis"}]},
			},
		},
		Paladin: {
			title: "Sacred Oath", needs: {str: 13, cha: 13}, gains: {weapons: ["simple", "martial"], armor: body}, caster: "1/2", ability: "cha",
			prepares: "<$level$> / 2 + <$cha_mod$>",
			more: {optionalfeatureProgression: [styles(2, "FS:P")]}, options: {"Fighting Style": "FS:P"},
			features: levels(
				{
					1: "Divine Sense; Lay on Hands", 2: "Divine Smite; Fighting Style; Spellcasting", 3: "Divine Health; Sacred Oath*",
					5: "Extra Attack", 6: "Aura of Protection", 7: "Sacred Oath feature*", 10: "Aura of Courage", 11: "Improved Divine Smite",
					14: "Cleansing Touch", 15: "Sacred Oath feature*", 18: "Aura improvements", 20: "Sacred Oath feature*",
				},
				USUAL
			),
			parts: {"Sacred Oath": ["Channel Divinity"]}, points: points("Channel Divinity", {"Sacred Weapon": 0, "Turn the Unholy": 0}),
			subclass: {
				name: "Oath of Devotion", shortName: "Devotion", at: 3, with: {3: "Tenets of Devotion; Oath Spells; Channel Divinity"},
				parts: {"Channel Divinity": ["Sacred Weapon", "Turn the Unholy"]},
				more: {additionalSpells: prepared({
					3: "protection from evil and good, sanctuary", 5: "lesser restoration, zone of truth", 9: "beacon of hope, dispel magic",
					13: "freedom of movement, guardian of faith", 17: "commune, flame strike",
				})},
			},
		},
		Ranger: {
			title: "Ranger Archetype", needs: {dex: 13, wis: 13}, gains: {skills: 1, ownSkills: true, weapons: ["simple", "martial"], armor: body},
			caster: "1/2", ability: "wis", known: true,
			more: {optionalfeatureProgression: [styles(2, "FS:R")]}, options: {"Fighting Style": "FS:R"},
			features: levels(
				{
					1: "Favored Enemy; Natural Explorer", 2: "Fighting Style; Spellcasting", 3: "Primeval Awareness; Ranger Archetype*",
					5: "Extra Attack", 6: "Favored Enemy and Natural Explorer improvements", 7: "Ranger Archetype feature*", 8: "Land's Stride",
					10: "Hide in Plain Sight; Natural Explorer improvement", 11: "Ranger Archetype feature*", 14: "Favored Enemy improvement; Vanish",
					15: "Ranger Archetype feature*", 18: "Feral Senses", 20: "Foe Slayer",
				},
				USUAL
			),
			subclass: {
				name: "Hunter", shortName: "Hunter", at: 3,
				choices: {
					"Hunter's Prey": ["Colossus Slayer", "Giant Killer", "Horde Breaker"],
					"Defensive Tactics": ["Escape the Horde", "Multiattack Defense", "Steel Will"], "Multiattack": ["Volley", "Whirlwind Attack"],
					"Superior Hunter's Defense": ["Evasion", "Stand Against the Tide", "Uncanny Dodge"],
				},
			},
		},
		Rogue: {
			title: "Roguish Archetype", needs: {dex: 13}, gains: {skills: 1, ownSkills: true, tools: ["thieves' tools"], armor: ["light"]},
			features: levels(
				{
					1: "Expertise; Sneak Attack; Thieves' Cant", 2: "Cunning Action", 3: "Roguish Archetype*", 5: "Uncanny Dodge", 6: "Expertise",
					7: "Evasion", 9: "Roguish Archetype feature*", 11: "Reliable Talent", 13: "Roguish Archetype feature*", 14: "Blindsense",
					15: "Slippery Mind", 17: "Roguish Archetype feature*", 18: "Elusive", 20: "Stroke of Luck",
				},
				USUAL, ability(10)
			),
			subclass: {name: "Thief", shortName: "Thief", at: 3},
		},
		Sorcerer: {
			title: "Sorcerous Origin", needs: {cha: 13}, gains: {}, caster: "full", ability: "cha", known: true,
			more: {optionalfeatureProgression: [metamagic({3: 2, 10: 3, 17: 4})]}, options: {Metamagic: "MM"},
			features: levels(
				{
					1: "Spellcasting; Sorcerous Origin*", 2: "Font of Magic", 3: "Metamagic", 6: "Sorcerous Origin feature*", 10: "Metamagic",
					14: "Sorcerous Origin feature*", 17: "Metamagic", 18: "Sorcerous Origin feature*", 20: "Sorcerous Restoration",
				},
				USUAL
			),
			parts: {"Font of Magic": ["Sorcery Points", "Flexible Casting"]},
			points: points("Sorcery Point", {"Elemental Affinity": 0, "Draconic Presence": 5}),
			subclass: {name: "Draconic Bloodline", shortName: "Draconic", at: 1},
		},
		Warlock: {
			title: "Otherworldly Patron", needs: {cha: 13}, gains: {weapons: ["simple"], armor: ["light"]}, caster: "pact", ability: "cha", known: true,
			more: {
				optionalfeatureProgression: [
					invocations([0, 2, 2, 2, 3, 3, 4, 4, 5, 5, 5, 6, 6, 6, 7, 7, 7, 8, 8, 8]),
					{name: "Pact Boon", featureType: ["PB"], progression: {3: 1}},
				],
				spellsKnownProgressionFixedByLevel: arcana,
			},
			options: {"Pact Boon": "PB"},
			features: levels(
				{
					1: "Otherworldly Patron*; Pact Magic", 2: "Eldritch Invocations", 3: "Pact Boon", 6: "Otherworldly Patron feature*",
					10: "Otherworldly Patron feature*", 11: "Mystic Arcanum (6th level)", 13: "Mystic Arcanum (7th level)",
					14: "Otherworldly Patron feature*", 15: "Mystic Arcanum (8th level)", 17: "Mystic Arcanum (9th level)", 20: "Eldritch Master",
				},
				USUAL
			),
			subclass: {
				name: "The Fiend", shortName: "Fiend", at: 1,
				more: {additionalSpells: [{
					expanded: spellNames({
						s1: "burning hands, command", s2: "blindness/deafness, scorching ray", s3: "fireball, stinking cloud",
						s4: "fire shield, wall of fire", s5: "flame strike, hallow",
					}),
				}]},
			},
		},
		Wizard: {
			title: "Arcane Tradition", needs: {int: 13}, gains: {}, caster: "full", ability: "int", prepares: "<$level$> + <$int_mod$>", more: spellBook,
			features: levels(
				{
					1: "Arcane Recovery; Spellcasting", 2: "Arcane Tradition*", 6: "Arcane Tradition feature*", 10: "Arcane Tradition feature*",
					14: "Arcane Tradition feature*", 18: "Spell Mastery", 20: "Signature Spells",
				},
				USUAL
			),
			subclass: {name: "School of Evocation", shortName: "Evocation", at: 2},
		},
	},
	2024: {
		Barbarian: {
			title: "Barbarian Subclass", gains: {weapons: ["martial"], armor: ["shield"]}, masteries: {1: 2, 4: 3, 10: 4},
			features: levels(
				{
					1: "Rage; Unarmored Defense; Weapon Mastery", 2: "Danger Sense; Reckless Attack", 3: "Barbarian Subclass*; Primal Knowledge",
					5: "Extra Attack; Fast Movement", 7: "Feral Instinct; Instinctive Pounce", 9: "Brutal Strike", 11: "Relentless Rage",
					13: "Improved Brutal Strike", 15: "Persistent Rage", 17: "Improved Brutal Strike", 18: "Indomitable Might", 20: "Primal Champion",
				},
				USUAL_NEW, newSubclass(6, 10, 14)
			),
			subclass: {name: "Path of the Berserker", shortName: "Berserker", at: 3},
		},
		Bard: {
			title: "Bard Subclass", gains: {skills: 1, instruments: 1, armor: ["light"]}, caster: "full", ability: "cha", change: "level",
			more: {additionalSpells: [{
				expanded: {
					10: [{all: "level=1;2;3;4;5|class=Cleric;Druid;Wizard"}],
					...Object.fromEntries([6, 7, 8, 9].map(n => [`s${n}`, [{all: `level=${n}|class=Cleric;Druid;Wizard`}]])),
				},
				prepared: spellNames({20: "power word heal, power word kill"}),
			}]},
			features: levels(
				{
					1: "Bardic Inspiration; Spellcasting", 2: "Expertise; Jack of All Trades", 3: "Bard Subclass*", 5: "Font of Inspiration",
					7: "Countercharm", 9: "Expertise", 10: "Magical Secrets", 18: "Superior Inspiration", 20: "Words of Creation",
				},
				USUAL_NEW, newSubclass(6, 14)
			),
			subclass: {
				name: "College of Lore", shortName: "Lore", at: 3,
				more: {additionalSpells: [{prepared: {6: anySpells(2, 3, "|class=Cleric;Druid;Wizard")}}]},
			},
		},
		Cleric: {
			title: "Cleric Subclass", gains: {armor: body}, caster: "full", ability: "wis", change: "restLong",
			features: levels(
				{
					1: "Spellcasting; Divine Order", 2: "Channel Divinity", 3: "Cleric Subclass*", 5: "Sear Undead", 7: "Blessed Strikes",
					10: "Divine Intervention", 14: "Improved Blessed Strikes", 20: "Greater Divine Intervention",
				},
				USUAL_NEW, newSubclass(6, 17)
			),
			parts: {"Channel Divinity": ["Divine Spark", "Turn Undead"]},
			choices: {"Divine Order": ["Protector", "Thaumaturge"], "Blessed Strikes": ["Divine Strike", "Potent Spellcasting"]},
			points: points("Channel Divinity", {"Divine Spark": 0, "Turn Undead": 0, "Preserve Life": 0}),
			subclass: {
				name: "Life Domain", shortName: "Life", at: 3, with: {3: "Life Domain Spells; Disciple of Life; Preserve Life"},
				more: {additionalSpells: prepared({
					3: "aid, bless, cure wounds, lesser restoration", 5: "mass healing word, revivify", 7: "aura of life, death ward",
					9: "greater restoration, mass cure wounds",
				})},
			},
		},
		Druid: {
			title: "Druid Subclass", gains: {armor: ["light", "shield"]}, caster: "full", ability: "wis", change: "restLong",
			more: {additionalSpells: prepared({1: "speak with animals", 2: "find familiar"})},
			features: levels(
				{
					1: "Druidic; Primal Order; Spellcasting", 2: "Wild Companion; Wild Shape", 3: "Druid Subclass*", 5: "Wild Resurgence",
					7: "Elemental Fury", 15: "Improved Elemental Fury", 18: "Beast Spells", 20: "Archdruid",
				},
				USUAL_NEW, newSubclass(6, 10, 14)
			),
			choices: {"Primal Order": ["Magician", "Warden"], "Elemental Fury": ["Potent Spellcasting", "Primal Strike"]},
			subclass: {
				name: "Circle of the Land", shortName: "Land", at: 3, with: {3: "Circle of the Land Spells; Land's Aid"},
				more: {
					additionalSpells: lands({
						"Arid Land": {3: "blur, burning hands, fire bolt", 5: "fireball", 7: "blight", 9: "wall of stone"},
						"Polar Land": {3: "fog cloud, hold person, ray of frost", 5: "sleet storm", 7: "ice storm", 9: "cone of cold"},
						"Temperate Land": {3: "misty step, shocking grasp, sleep", 5: "lightning bolt", 7: "freedom of movement", 9: "tree stride"},
						"Tropical Land": {3: "acid splash, ray of sickness, web", 5: "stinking cloud", 7: "polymorph", 9: "insect plague"},
					}),
				},
			},
		},
		Fighter: {
			title: "Fighter Subclass", gains: {weapons: ["martial"], armor: body}, masteries: {1: 3, 4: 4, 10: 5, 16: 6}, feats: [style(1)],
			features: levels(
				{
					1: "Fighting Style; Second Wind; Weapon Mastery", 2: "Action Surge; Tactical Mind", 3: "Fighter Subclass*",
					5: "Extra Attack; Tactical Shift", 9: "Indomitable; Tactical Master", 11: "Two Extra Attacks", 13: "Indomitable; Studied Attacks",
					17: "Action Surge; Indomitable", 20: "Three Extra Attacks",
				},
				USUAL_NEW, ability(6, 14), newSubclass(7, 10, 15, 18)
			),
			subclass: {name: "Champion", shortName: "Champion", at: 3, more: {featProgression: [style(7)]}},
		},
		Monk: {
			title: "Monk Subclass", gains: {},
			features: levels(
				{
					1: "Martial Arts; Unarmored Defense", 2: "Monk's Focus; Unarmored Movement; Uncanny Metabolism",
					3: "Deflect Attacks; Monk Subclass*", 4: "Slow Fall", 5: "Extra Attack; Stunning Strike", 6: "Empowered Strikes", 7: "Evasion",
					9: "Acrobatic Movement", 10: "Heightened Focus; Self-Restoration", 13: "Deflect Energy", 14: "Disciplined Survivor",
					15: "Perfect Focus", 18: "Superior Defense", 20: "Body and Mind",
				},
				USUAL_NEW, newSubclass(6, 11, 17)
			),
			parts: {"Martial Arts": ["Bonus Unarmed Strike", "Martial Arts Die", "Dexterous Attacks"], "Monk's Focus": KI},
			points: points(
				"Focus Point",
				{
					...Object.fromEntries(KI.map(name => [name, 0])), "Deflect Attacks": 0, "Stunning Strike": 0, "Disciplined Survivor": 0,
					"Superior Defense": 3, "Quivering Palm": 4,
				}
			),
			subclass: {name: "Warrior of the Open Hand", shortName: "Open Hand", at: 3},
		},
		Paladin: {
			title: "Paladin Subclass", gains: {weapons: ["martial"], armor: body}, caster: "artificer", ability: "cha", change: "restLong",
			masteries: {1: 2}, feats: [style(2, "FS:P")],
			more: {additionalSpells: prepared({2: "divine smite", 5: "find steed"})},
			features: levels(
				{
					1: "Lay on Hands; Spellcasting; Weapon Mastery", 2: "Fighting Style; Paladin's Smite", 3: "Channel Divinity; Paladin Subclass*",
					5: "Extra Attack; Faithful Steed", 6: "Aura of Protection", 9: "Abjure Foes", 10: "Aura of Courage", 11: "Radiant Strikes",
					14: "Restoring Touch", 18: "Aura Expansion",
				},
				USUAL_NEW, newSubclass(7, 15, 20)
			),
			parts: {"Channel Divinity": ["Divine Sense"]}, points: points("Channel Divinity", {"Divine Sense": 0, "Abjure Foes": 0, "Sacred Weapon": 0}),
			subclass: {
				name: "Oath of Devotion", shortName: "Devotion", at: 3, with: {3: "Oath of Devotion Spells; Sacred Weapon"},
				more: {additionalSpells: prepared({
					3: "protection from evil and good, shield of faith", 5: "aid, zone of truth", 9: "beacon of hope, dispel magic",
					13: "freedom of movement, guardian of faith", 17: "commune, flame strike",
				})},
			},
		},
		Ranger: {
			title: "Ranger Subclass", gains: {skills: 1, ownSkills: true, weapons: ["martial"], armor: body}, caster: "artificer", ability: "wis",
			change: "restLong", masteries: {1: 2}, feats: [style(2, "FS:R")],
			more: {additionalSpells: prepared({1: "hunter's mark"})},
			features: levels(
				{
					1: "Favored Enemy; Spellcasting; Weapon Mastery", 2: "Deft Explorer; Fighting Style", 3: "Ranger Subclass*", 5: "Extra Attack",
					6: "Roving", 9: "Expertise", 10: "Tireless", 13: "Relentless Hunter", 14: "Nature's Veil", 17: "Precise Hunter",
					18: "Feral Senses", 20: "Foe Slayer",
				},
				USUAL_NEW, newSubclass(7, 11, 15)
			),
			subclass: {name: "Hunter", shortName: "Hunter", at: 3},
		},
		Rogue: {
			title: "Rogue Subclass", gains: {skills: 1, ownSkills: true, tools: ["thieves' tools"], armor: ["light"]}, masteries: {1: 2},
			features: levels(
				{
					1: "Expertise; Sneak Attack; Thieves' Cant; Weapon Mastery", 2: "Cunning Action", 3: "Rogue Subclass*; Steady Aim",
					5: "Cunning Strike; Uncanny Dodge", 6: "Expertise", 7: "Evasion; Reliable Talent", 11: "Improved Cunning Strike",
					14: "Devious Strikes", 15: "Slippery Mind", 18: "Elusive", 20: "Stroke of Luck",
				},
				USUAL_NEW, ability(10), newSubclass(9, 13, 17)
			),
			parts: {
				"Cunning Strike": ["Poison (Cost: 1d6)", "Trip (Cost: 1d6)", "Withdraw (Cost: 1d6)"],
				"Devious Strikes": ["Daze (Cost: 2d6)", "Knock Out (Cost: 6d6)", "Obscure (Cost: 3d6)"],
			},
			subclass: {name: "Thief", shortName: "Thief", at: 3},
		},
		Sorcerer: {
			title: "Sorcerer Subclass", gains: {}, caster: "full", ability: "cha", change: "level",
			more: {optionalfeatureProgression: [metamagic({2: 2, 10: 4, 17: 6})]}, options: {"Metamagic Options": "MM"},
			features: levels(
				{
					1: "Innate Sorcery; Spellcasting", 2: "Font of Magic; Metamagic; Metamagic Options", 3: "Sorcerer Subclass*",
					5: "Sorcerous Restoration", 7: "Sorcery Incarnate", 10: "Metamagic", 17: "Metamagic", 20: "Arcane Apotheosis",
				},
				USUAL_NEW, newSubclass(6, 14, 18)
			),
			points: points("Sorcery Point", {"Sorcery Incarnate": 2, "Dragon Wings": 3}),
			subclass: {
				name: "Draconic Sorcery", shortName: "Draconic", at: 3, with: {3: "Draconic Resilience; Draconic Spells"},
				more: {additionalSpells: prepared({
					3: "alter self, chromatic orb, command, dragon's breath", 5: "fear, fly", 7: "arcane eye, charm monster",
					9: "legend lore, summon dragon",
				})},
			},
		},
		Warlock: {
			title: "Warlock Subclass", gains: {armor: ["light"]}, caster: "pact", ability: "cha", change: "level",
			more: {
				optionalfeatureProgression: [invocations([1, 3, 3, 3, 5, 5, 6, 6, 7, 7, 7, 8, 8, 8, 9, 9, 9, 10, 10, 10])],
				spellsKnownProgressionFixedByLevel: arcana, additionalSpells: prepared({9: "contact other plane"}),
			},
			options: {"Eldritch Invocation Options": "EI"},
			features: levels(
				{
					1: "Eldritch Invocations; Eldritch Invocation Options; Pact Magic", 2: "Magical Cunning", 3: "Warlock Subclass*",
					9: "Contact Patron", 11: "Mystic Arcanum", 13: "Mystic Arcanum", 15: "Mystic Arcanum", 17: "Mystic Arcanum",
					20: "Eldritch Master",
				},
				USUAL_NEW, newSubclass(6, 10, 14)
			),
			subclass: {
				name: "Fiend Patron", shortName: "Fiend", at: 3, with: {3: "Dark One's Blessing; Fiend Spells"},
				more: {additionalSpells: prepared({
					3: "burning hands, command, scorching ray, suggestion", 5: "fireball, stinking cloud", 7: "fire shield, wall of fire",
					9: "geas, insect plague",
				})},
			},
		},
		Wizard: {
			title: "Wizard Subclass", gains: {}, caster: "full", ability: "int", change: "restLong", more: spellBook,
			features: levels(
				{
					1: "Arcane Recovery; Ritual Adept; Spellcasting", 2: "Scholar", 3: "Wizard Subclass*", 5: "Memorize Spell", 18: "Spell Mastery",
					20: "Signature Spells",
				},
				USUAL_NEW, newSubclass(6, 10, 14)
			),
			subclass: {
				name: "Evoker", shortName: "Evoker", at: 3,
				more: {additionalSpells: [{
					known: Object.fromEntries([3, 5, 7, 9, 11, 13, 15, 17].map((level, i) => [level, anySpells(i ? 1 : 2, i + 2, "|class=Wizard|school=V")])),
				}]},
			},
		},
	},
};

/** The source has other names for some features. */
export const FEATURE_NAMES = {
	2014: {},
	2024: {
		"Studdied Attacks": "Studied Attacks", "Unarmoed Movement": "Unarmored Movement", "Magic Cunning": "Magical Cunning",
		"Lay On Hands": "Lay on Hands",
	},
};

const nth = level => `${level}th`;
const at = (level, text) => `At ${nth(level)} level, ${text}`;
/**
 * The texts of features that come back at a later level, by class. The source has all levels in one text. A name without
 * an entry here has the whole text again.
 */
export const LATER_TEXTS = {
	2014: {
		Barbarian: {
			"Brutal Critical (2 dice)": level => at(
				level, "you can roll two additional weapon damage dice when determining the extra damage for a critical hit with a melee attack."
			),
			"Brutal Critical (3 dice)": level => at(
				level, "you can roll three additional weapon damage dice when determining the extra damage for a critical hit with a melee attack."
			),
		},
		Bard: {
			...Object.fromEntries(["d8", "d10", "d12"].flatMap(
				die => [
					[`Bardic Inspiration (${die})`, level => at(level, `your Bardic Inspiration die becomes a ${die}.`)],
					[`Song of Rest (${die})`, level => at(level, `the extra hit points of your Song of Rest increase to 1${die}.`)],
				]
			)),
			"Expertise": level => at(
				level,
				"you can choose another two skill proficiencies. Your proficiency bonus is doubled for any ability check you make that uses either of the chosen proficiencies."
			),
			"Magical Secrets": level => at(
				level,
				"you choose two additional spells from any class, including this one. A spell you choose must be of a level you can cast, or a cantrip. The chosen spells count as bard spells for you and are included in the number in the Spells Known column of the Bard table."
			),
		},
		Cleric: {
			"Channel Divinity": level => `Beginning at ${nth(level)} level, you can use your Channel Divinity ${level === 6 ? "twice" : "three times"} between rests.`,
			...Object.fromEntries([1, 2, 3, 4].map(
				cr => [
					`Destroy Undead (CR ${cr})`,
					level => `Starting at ${nth(level)} level, when an undead of challenge rating ${cr} or lower fails its saving throw against your Turn Undead feature, the creature is instantly destroyed.`,
				]
			)),
			"Divine Intervention Improvement": level => at(level, "your call for intervention succeeds automatically, no roll required."),
		},
		Druid: {"Wild Shape Improvement": level => at(level, "your Wild Shape improves as shown on the Beast Shapes table.")},
		Fighter: {
			"Extra Attack (2)": level => at(level, "you can attack three times whenever you take the Attack action on your turn."),
			"Extra Attack (3)": level => at(level, "you can attack four times whenever you take the Attack action on your turn."),
			"Indomitable (two uses)": level => at(level, "you can use Indomitable twice between long rests."),
			"Indomitable (three uses)": level => at(level, "you can use Indomitable three times between long rests."),
			"Action Surge (two uses)": level => at(level, "you can use Action Surge twice before a rest, but only once on the same turn."),
		},
		Monk: {"Unarmored Movement improvement": level => at(
			level, "you gain the ability to move along vertical surfaces and across liquids on your turn without falling during the move."
		)},
		Paladin: {"Aura improvements": level => at(level, "the range of your Aura of Protection and Aura of Courage increases to 30 feet.")},
		Ranger: {
			"Favored Enemy and Natural Explorer improvements": level => [
				at(level, "you choose one additional favored terrain."),
				at(level, "you choose one additional favored enemy, as well as an associated language."),
			],
			"Natural Explorer improvement": level => at(level, "you choose one additional favored terrain."),
			"Favored Enemy improvement": level => at(level, "you choose one additional favored enemy, as well as an associated language."),
		},
		Rogue: {"Expertise": level => at(
			level, "you can choose two more of your proficiencies (in skills or with thieves' tools) to gain the benefit of Expertise."
		)},
		Sorcerer: {"Metamagic": level => at(level, "you learn an additional Metamagic option.")},
		Warlock: Object.fromEntries(["7th", "8th", "9th"].map(
			spell => [
				`Mystic Arcanum (${spell} level)`,
				level => [
					at(
						level,
						`your patron bestows upon you a magical secret called an arcanum. Choose one ${spell}-level spell from the warlock spell list as this arcanum.`
					),
					"You can cast your arcanum spell once without expending a spell slot. You must finish a long rest before you can do so again.",
				],
			]
		)),
	},
	2024: {
		Barbarian: {
			"Improved Brutal Strike": () => "The extra damage of your Brutal Strike increases to 2d10. In addition, you can use two different Brutal Strike effects whenever you use your Brutal Strike feature.",
		},
		Bard: {"Expertise": () => "You gain Expertise in two of your skill proficiencies of your choice."},
		Rogue: {"Expertise": () => "You gain Expertise in two of your skill proficiencies of your choice."},
		Warlock: {
			"Mystic Arcanum": level => `You gain a level ${{13: 7, 15: 8, 17: 9}[level]} Warlock spell of your choice as another arcanum. You can cast it once without expending a spell slot, and you must finish a Long Rest before you can cast it in this way again.`,
		},
	},
};
