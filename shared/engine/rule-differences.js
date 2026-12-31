// Every question that the 2014 and the 2024 rules answer in different ways, with both answers. The rest of the app asks here
// with `ruleFor` and does not compare the version itself.
// Not on this page: which entries and books belong to a version (rules-version.js, core-books.js), a feature with other
// numbers in each version (the rows with `ruleset` in curated.js), and what comes from the tables of the data: the
// experience points for each level, the budgets of fights and the treasure.

/**
 * What a condition does to the rolls and the speed of the character, by its name. attack, check, save and initiative:
 * the roll mode. saveOf: abilities whose saves have disadvantage. fails: abilities whose saves fail. still: speed 0.
 * A condition without a row changes nothing. What depends on the target or on sight is not in the table.
 */
const BAD = "disadvantage";
const CONDITIONS = {
	"2014": {
		blinded: {attack: BAD},
		frightened: {attack: BAD, check: BAD},
		grappled: {still: true},
		invisible: {attack: "advantage"},
		paralyzed: {still: true, fails: ["str", "dex"]},
		petrified: {
			still: true, fails: ["str", "dex"], resist: ["all damage"], immune: ["poison"], conditionImmune: ["poisoned", "disease"],
		},
		poisoned: {attack: BAD, check: BAD},
		prone: {attack: BAD},
		restrained: {still: true, attack: BAD, saveOf: ["dex"]},
		stunned: {still: true, fails: ["str", "dex"]},
		unconscious: {still: true, fails: ["str", "dex"]},
	},
	"2024": {
		blinded: {attack: BAD},
		frightened: {attack: BAD, check: BAD},
		grappled: {still: true},
		incapacitated: {initiative: BAD},
		invisible: {attack: "advantage", initiative: "advantage"},
		paralyzed: {still: true, initiative: BAD, fails: ["str", "dex"]},
		petrified: {still: true, initiative: BAD, fails: ["str", "dex"], resist: ["all damage"], conditionImmune: ["poisoned"]},
		poisoned: {attack: BAD, check: BAD},
		prone: {attack: BAD},
		restrained: {still: true, attack: BAD, saveOf: ["dex"]},
		stunned: {initiative: BAD, fails: ["str", "dex"]},
		unconscious: {still: true, initiative: BAD, attack: BAD, fails: ["str", "dex"]},
	},
};

/**
 * What a new level of a class lets the player replace, one entry of each. "cantrips", "known" and "prepared" are the
 * spell pools of the class. A short code is the type of an option, such as EI for invocations. "fighting style" is the
 * name of a feature. Classes that change their spells at a long rest do that with the spellbook of the sheet.
 */
const LEVEL_SWAPS = {
	"2014": {
		artificer: ["cantrips", "AI"],
		bard: ["known"],
		fighter: ["known", "RN"],
		ranger: ["known"],
		rogue: ["known"],
		sorcerer: ["known"],
		warlock: ["known", "EI"],
	},
	"2024": {
		// Infusions and runes are in books of the 2014 rules that a group with the 2024 rules can use.
		artificer: ["AI"],
		bard: ["cantrips", "prepared"],
		cleric: ["cantrips"],
		druid: ["cantrips"],
		fighter: ["cantrips", "prepared", "fighting style", "RN"],
		monk: ["cantrips", "prepared"],
		rogue: ["cantrips", "prepared"],
		sorcerer: ["cantrips", "prepared", "MM"],
		warlock: ["cantrips", "prepared", "EI"],
	},
};

const never = () => false;

/** Whether a melee weapon is a monk weapon, from {isSimple, isMartial, isLight, isHeavy, isTwoHanded, isShortsword}. */
const MONK_WEAPONS = {
	2014: ({isSimple, isTwoHanded, isHeavy, isShortsword}) => (isSimple && !isTwoHanded && !isHeavy) || isShortsword,
	2024: ({isSimple, isMartial, isLight}) => isSimple || (isMartial && isLight),
};

/**
 * What exhaustion does. `minusD20` and `minusFeet` are for each level. The other numbers are the level from which a rule
 * counts. `modes` are the roll modes of a level.
 */
const EXHAUSTION = {
	2014: {
		minusD20: 0, minusFeet: 0, halfSpeed: 2, noSpeed: 5, halfHitPoints: 4,
		modes: level => ({check: BAD, ...(level >= 3 ? {attack: BAD, save: BAD} : {})}),
	},
	2024: {minusD20: 2, minusFeet: 5, halfSpeed: Infinity, noSpeed: Infinity, halfHitPoints: Infinity, modes: () => null},
};

/** Each question with its answer for both versions. */
export const RULES = {
	__proto__: null,

	// ----- Making a character -----
	/** Which part of the origin gives the ability increases. */
	abilityIncreasesFrom: {2014: "species", 2024: "background"},
	/** A custom background lets the player pick the feature of another background. */
	customBackgroundHasFeature: {2014: true, 2024: false},
	/** The languages that every character has: some fixed ones and a choice of others. */
	creationLanguages: {2014: null, 2024: {known: "common", kind: "standard", count: 2}},
	/** The name of the group of languages that are not standard. */
	uncommonLanguages: {2014: "exotic", 2024: "rare"},
	/** What "Ability Score Improvement" gives: points or a feat, or only feats. */
	improvement: {2014: "pointsOrFeat", 2024: "feat"},
	/** The feature "Epic Boon" of a class also lets the player take another feat. */
	epicBoonTakesAnyFeat: {2014: false, 2024: true},
	/** What a new level of a class lets the player replace. */
	levelSwaps: LEVEL_SWAPS,
	/** When two parts of the origin give the same proficiency: choose another one, or only a note. */
	sameProficiencyTwice: {2014: "replace", 2024: "note"},
	/** The tool of the starting equipment is the one of the proficiency. In the 2014 rules, that is only a proposal. */
	startingToolIsFixed: {2014: false, 2024: true},
	hasWeaponMasteries: {2014: false, 2024: true},
	/** For a prerequisite, spells of a species or a feat make a character a caster too. */
	anySpellMakesCaster: {2014: true, 2024: false},

	// ----- Spells -----
	/** Who casts rituals: a class with the feature for it, or everybody with a prepared ritual. */
	ritualsNeedFeature: {2014: true, 2024: false},
	/** How the levels of a half caster count for the spell slots of several classes. */
	roundHalfCaster: {2014: Math.floor, 2024: Math.ceil},
	/** The highest DC of a concentration save. */
	concentrationLimit: {2014: Infinity, 2024: 30},

	// ----- Fights -----
	/** Fighting with two light weapons works with ranged weapons too. */
	lightRangedWeapons: {2014: false, 2024: true},
	/** The damage of a rage counts for a ranged attack with Strength too. */
	rageDamageAtRange: {2014: false, 2024: true},
	isMonkWeapon: MONK_WEAPONS,
	/** "A weapon attack" can be an unarmed strike. */
	strikeIsWeaponAttack: {2014: true, 2024: false},
	/** What a shield without training does. */
	untrainedShield: {
		2014: {givesArmorClass: true, givesDisadvantage: true, warning: "warn.shieldProficiency"},
		2024: {givesArmorClass: false, givesDisadvantage: false, warning: "warn.shieldNoTraining"},
	},
	/** Who has disadvantage with a heavy weapon: small characters, or those with a low ability score. */
	heavyWeaponsNeed: {2014: "size", 2024: "score"},
	/** What drinking a potion costs. */
	drinkCosts: {2014: "action", 2024: "bonus"},

	// ----- The body -----
	exhaustion: EXHAUSTION,
	conditions: CONDITIONS,
	/** Heavy armor never slows this species, by its name in lower case. */
	neverSlowedByArmor: {2014: name => name.includes("dwarf"), 2024: never},
	/** A change of the speed for a time counts for flying, climbing and swimming too. */
	timedSpeedForAllKinds: {2014: false, 2024: true},
	/** Jack of All Trades counts for each check without the proficiency bonus, also for initiative. Else it needs a skill. */
	jackCountsWithoutSkill: {2014: true, 2024: false},
	/** The rules have the variant with slower characters under a heavy load. */
	hasEncumbrance: {2014: true, 2024: false},
	/** What a character keeps in a Wild Shape form, and whether the form has hit points of its own. */
	wildShape: {2014: {keepsSpecies: true, hasOwnHitPoints: true}, 2024: {keepsSpecies: false, hasOwnHitPoints: false}},

	// ----- Rests and counters -----
	/** The hit dice that a long rest gives back. */
	hitDiceBack: {2014: "half", 2024: "all"},
	/** The fewest hit points that a spent hit die gives. */
	hitDieMinimum: {2014: 0, 2024: 1},
	/** Counters that all classes of a character share. A second class with the feature gives its effects, but no more uses. */
	sharedCounters: {2014: ["channel divinity"], 2024: []},

	// ----- For the DM -----
	/** The difficulties of a fight, the easy one first. */
	difficulties: {2014: ["easy", "medium", "hard", "deadly"], 2024: ["low", "moderate", "high"]},
	/** The number in the table is where a difficulty starts, or where it ends. */
	budgetIs: {2014: "start", 2024: "end"},
	/** Many monsters count more than their experience points. */
	crowdsCountMore: {2014: true, 2024: false},
	/** The books have a table with the magic items for the levels of a group. */
	hasItemsByTier: {2014: false, 2024: true},
	/** The words of an attack in a stat block: "Melee Weapon Attack: +5 to hit", or "Melee Attack Roll: +5". */
	attackText: {2014: "long", 2024: "short"},
};

/** The answer of a rules version to a question of `RULES`. Without a version, it is the one of the 2024 rules. */
export function ruleFor (ruleset, question) {
	const answers = RULES[question];
	if (!answers) throw new Error(`No rule "${question}"`);
	return answers[ruleset === "2014" ? "2014" : "2024"];
}

/** What exhaustion takes from each d20 roll and from each speed. The 2014 rules have roll modes and other steps for it. */
export function exhaustionLoss (ruleset, level) {
	const {minusD20, minusFeet} = ruleFor(ruleset, "exhaustion");
	const steps = Math.max(0, level || 0);
	return {d20: minusD20 * steps, speed: minusFeet * steps};
}
