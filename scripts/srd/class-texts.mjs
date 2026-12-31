// Texts of the free rules that the source leaves out or has at the wrong place. By version and key of the source. They
// come from the free rules in github.com/foundryvtt/dnd5e (CC BY 4.0).

/** The first words about each subclass of 2014. The source has them only for 2024. */
const SUBCLASSES_2014 = {
	"srd_champion": "The archetypal Champion focuses on the development of raw physical power honed to deadly perfection. Those who model themselves on this archetype combine rigorous training with physical excellence to deal devastating blows.",
	"srd_circle-of-the-land": "The Circle of the Land is made up of mystics and sages who safeguard ancient knowledge and rites through a vast oral tradition. These druids meet within sacred circles of trees or standing stones to whisper primal secrets in Druidic. As a member of this circle, your magic is influenced by the land where you were initiated into the circle's mysterious rites.",
	"srd_college-of-lore": "Bards of the College of Lore know something about most things, collecting bits of knowledge from sources as diverse as scholarly tomes and peasant tales. Whether singing folk ballads in taverns or elaborate compositions in royal courts, these bards use their gifts to hold audiences spellbound.\n\nThe loyalty of these bards lies in the pursuit of beauty and truth, not in fealty to a monarch or following the tenets of a deity.",
	"srd_draconic-bloodline": "Your innate magic comes from draconic magic that was mingled with your blood or that of your ancestors. Most often, sorcerers with this origin trace their descent back to a mighty sorcerer of ancient times who made a bargain with a dragon or who might even have claimed a dragon parent.",
	"srd_hunter": "Emulating the Hunter archetype means accepting your place as a bulwark between civilization and the terrors of the wilderness. As you walk the Hunter's path, you learn specialized techniques for fighting the threats you face, from rampaging ogres and hordes of orcs to towering giants and terrifying dragons.",
	"srd_life-domain": "The Life domain focuses on the vibrant positive energy that sustains all life. The gods of life promote vitality and health through healing the sick and wounded, caring for those in need, and driving away the forces of death and undeath. Almost any non-evil deity can claim influence over this domain.\n\nTable: Life Domain Spells\n| Cleric Level | Spells |\n|---|---|\n| 1st | bless, cure wounds |\n| 3rd | lesser restoration, spiritual weapon |\n| 5th | beacon of hope, revivify |\n| 7th | death ward, guardian of faith |\n| 9th | mass cure wounds, raise dead |",
	"srd_oath-of-devotion": "The Oath of Devotion binds a paladin to the loftiest ideals of justice, virtue, and order. These paladins meet the ideal of the knight in shining armor, acting with honor in pursuit of justice and the greater good. They hold themselves to the highest standards of conduct, and some, for better or worse, hold the rest of the world to the same standards.",
	"srd_path-of-the-berserker": "For some barbarians, rage is a means to an end - that end being violence. The Path of the Berserker is a path of untrammeled fury, slick with blood. As you enter the berserker's rage, you thrill in the chaos of battle, heedless of your own health or well-being.",
	"srd_school-of-evocation": "You focus your study on magic that creates powerful elemental effects such as bitter cold, searing flame, rolling thunder, crackling lightning, and burning acid. Some evokers find employment in military forces, serving as artillery to blast enemy armies from afar. Others use their spectacular power to protect the weak.",
	"srd_the-fiend": "You have made a pact with a fiend from the lower planes of existence, a being whose aims are evil, even if you strive against those aims. Such beings desire the corruption or destruction of all things, ultimately including you.",
	"srd_thief": "You hone your skills in the larcenous arts. Burglars, bandits, cutpurses, and other criminals typically follow this archetype, but so do rogues who prefer to think of themselves as professional treasure seekers, explorers, delvers, and investigators.",
	"srd_way-of-the-open-hand": "Monks of the Way of the Open Hand are the ultimate masters of martial arts combat, whether armed or unarmed. They learn techniques to push and trip their opponents, manipulate ki to heal damage to their bodies, and practice advanced meditation that can protect them from harm.",
};

const NATURES_SANCTUARY = "As a Magic action, you can expend a use of your Wild Shape and cause spectral trees and vines to appear in a 15-foot Cube on the ground within 120 feet of yourself. They last there for 1 minute or until you have the Incapacitated condition or die. You and your allies have Half Cover while in that area, and your allies gain the current Resistance of your Nature's Ward while there.\n\nAs a Bonus Action, you can move the Cube up to 60 feet to ground within 120 feet of yourself.";
const NATURES_WARD = "You are immune to the Poisoned condition, and you have Resistance to a damage type associated with your current land choice in the Circle Spells feature, as shown in the Nature's Ward table.\n\nTable: Nature's Ward\n| Land Type | Resistance |\n|---|---|\n| Arid | Fire |\n| Polar | Cold |\n| Temperate | Lightning |\n| Tropical | Poison |";

export const CLASS_TEXTS = {
	2014: {features: {}, more: {}, subclasses: SUBCLASSES_2014},
	2024: {
		/** Whole texts, by name of the feature. */
		features: {"srd-2024_circle-of-the-land": {"Nature's Ward": NATURES_WARD, "Nature's Sanctuary": NATURES_SANCTUARY}},
		/** Sentences that the source leaves out at the end of a text. */
		more: {
			"srd-2024_fighter": {"Indomitable": "You can use this feature twice before a Long Rest starting at level 13 and three times before a Long Rest starting at level 17."},
			"srd-2024_champion": {"Remarkable Athlete": "In addition, immediately after you score a Critical Hit, you can move up to half your Speed without provoking Opportunity Attacks."},
		},
		subclasses: {},
	},
};
