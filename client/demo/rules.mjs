// The rules data of the demo of the hosted edition, in the format of 5etools. A visitor without a 5etools copy sees the
// app with it. All names, numbers and texts are invented for this demo. Put no content of a rulebook here.
//
// "DEMO" has what both rules versions use. The classes, species and backgrounds are written once, for the 2024 rules
// ("DEMO24"), and `older` makes the ones for the 2014 rules ("DEMO14") from them. The app looks for the conditions, the
// actions and some tables under the ids of the real books. So these have such an id, but only invented content.
const NEW = "DEMO24";
const OLD = "DEMO14";
const ALL = "DEMO";

const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"];
const SLOTS = [[2, 0, 0], [3, 0, 0], [4, 2, 0], [4, 3, 0], [4, 3, 2], ...Array(15).fill([4, 3, 3])].map(row => [...row, 0, 0, 0, 0, 0, 0]);
const levels = f => Array.from({length: 20}, (_, i) => f(i + 1));
const twice = "You can use this feature twice, and you regain all expended uses when you finish a long rest.";
const once = "Once you use this feature, you can't use it again until you finish a long rest.";
const onceShort = "Once you use this feature, you can't use it again until you finish a short or long rest.";
const PLUS_SCORES = [2, 8, 12, 16, 19].map(level => [level === 2 ? 4 : level, "Ability Score Improvement", "You train an ability. Take the feat Ability Score Improvement or another feat."]);

/** One class with its subclasses. `features` and the features of a subclass are rows of [level, name, text]. */
function classOf ({name, features, subclasses, ...rest}) {
	const title = `${name} Path`;
	const rows = [...features, ...PLUS_SCORES, [3, title, "You choose a path. It gives you features now and at later levels."]].sort((a, b) => a[0] - b[0]);
	const ref = [name, NEW];
	return {
		class: [{
			name, source: NEW, edition: "one", subclassTitle: title,
			classFeatures: rows.map(([level, feature]) => (feature === title ? {classFeature: [feature, ...ref, level].join("|"), gainSubclassFeature: true} : [feature, ...ref, level].join("|"))),
			...rest,
		}],
		classFeature: rows.map(([level, feature, text]) => ({name: feature, source: NEW, className: name, classSource: NEW, level, entries: [text]})),
		subclass: subclasses.map(({name: sub, features: own, ...more}) => ({name: sub, shortName: sub, source: NEW, className: name, classSource: NEW, subclassFeatures: own.map(([level, feature]) => [feature, ...ref, sub, NEW, level].join("|")), ...more})),
		subclassFeature: subclasses.flatMap(({name: sub, features: own}) => own.map(([level, feature, text]) => ({name: feature, source: NEW, className: name, classSource: NEW, subclassShortName: sub, subclassSource: NEW, level, entries: [text]}))),
	};
}

const caster = {casterProgression: "full", cantripProgression: levels(l => (l < 4 ? 3 : l < 10 ? 4 : 5)), preparedSpellsProgression: levels(l => 3 + Math.ceil(l * 0.8))};
const slots = {title: "Spell Slots per Spell Level", colLabels: ["1", "2", "3", "4", "5", "6", "7", "8", "9"], rowsSpellProgression: SLOTS};
const armor = (...kinds) => ({armor: kinds, armorProficiencies: [Object.fromEntries(kinds.map(k => [k, true]))]});
const weapons = (...kinds) => ({weapons: kinds, weaponProficiencies: [Object.fromEntries(kinds.map(k => [k, true]))]});
const skills = (count, ...from) => ({skills: [{choose: {from, count}}]});
const kit = (gold, ...items) => ({defaultData: [{A: [...items.map(item => (typeof item === "string" ? {item: `${item}|demo`} : {item: `${item[0]}|demo`, quantity: item[1]})), {value: 1000}], B: [{value: gold * 100}]}]});

const CLASSES = {
	bulwark: classOf({
		name: "Bulwark", hd: {number: 1, faces: 10}, proficiency: ["str", "con"], primaryAbility: [{str: true}],
		startingProficiencies: {...skills(2, "athletics", "insight", "intimidation", "perception", "survival"), ...armor("light", "medium", "heavy", "shield"), ...weapons("simple", "martial")},
		startingEquipment: kit(140, "ring coat", "broad sword", "door shield", ["throwing axe", 3], "road pack"),
		multiclassing: {requirements: {str: 13}, proficienciesGained: {...armor("light", "medium", "shield"), ...weapons("martial")}},
		optionalfeatureProgression: [{name: "Shield Tricks", featureType: ["Shield Trick"], progression: {2: 2, 7: 3, 13: 4}}],
		features: [
			[1, "Second Breath", `You breathe in and go on. As a Bonus Action, you regain {@dice 1d10 + 2} hit points. ${twice}`],
			[1, "Wall of One", "While you hold a shield, an enemy that starts its turn beside you cannot move past you without a fight."],
			[2, "Take the Blow", `When an attack hits an ally within 5 feet of you, you can use your Reaction to take the damage in their place. ${onceShort}`],
			[5, "Extra Attack", "You can attack twice when you take the Attack action on your turn."],
			[6, "Loud Voice", `As an Action, you shout one short order. Each ally who hears it can move up to 10 feet at once. ${once}`],
			[9, "Stubborn", `When you fail a saving throw, you can roll it again. ${once}`],
			[11, "Heavy Hand", "The first hit of each of your turns deals {@damage 1d8} additional damage."],
			[14, "Old Scars", "You no longer fear anything that you have beaten before."],
			[18, "Last Gate", `When you would drop to 0 hit points, you drop to 1 hit point instead. ${once}`],
			[20, "Mountain", "Nobody moves you against your will."],
		],
		subclasses: [
			{name: "Gatekeeper", features: [[3, "Closed Gate", `As a Bonus Action, you choose a door, a bridge or a gap of up to 10 feet. For one minute, enemies need twice the movement to pass it. ${onceShort}`], [7, "Watchful Eye", "Nobody surprises you while you stand guard."], [10, "Two Gates", "You can hold two places at the same time with Closed Gate."], [15, "No Way Through", "An enemy that fails to pass you falls down."]]},
			{name: "Wallbreaker", features: [[3, "Crack", `When you hit an object or an enemy in armor, you can deal {@damage 2d6} additional damage. ${twice}`], [7, "Through the Dust", "Rubble and broken ground do not slow you down."], [10, "Aftershock", "Crack also shakes the enemies beside your target."], [15, "Nothing Stands", "You deal double damage to walls and doors."]]},
		],
	}),
	lampwright: classOf({
		name: "Lampwright", hd: {number: 1, faces: 6}, proficiency: ["int", "wis"], primaryAbility: [{int: true}], spellcastingAbility: "int", ...caster,
		spellsKnownProgressionFixed: levels(l => (l === 1 ? 6 : 2)),
		startingProficiencies: {...skills(2, "arcana", "history", "insight", "investigation", "medicine"), ...weapons("simple")},
		startingEquipment: kit(55, "walking staff", "glass lens", "scholar pack"),
		multiclassing: {requirements: {int: 13}},
		classTableGroups: [slots],
		features: [
			[1, "Spellcasting", "You write light into a notebook and read it back as magic. Your notebook holds the spells that you know."],
			[1, "Trim the Wick", `During a short rest, you read your notes again and regain one spell slot of level 1 or 2. ${once}`],
			[2, "Read by Any Light", "You can read each script that you see, as long as you hold a light."],
			[5, "Steady Flame", "Your light never goes out in wind or rain."],
			[6, "Bright Mind", "When you roll a 1 on the damage of a spell, you can roll this die again."],
			[10, "Spare Lens", `You cast one of your level 1 spells without a spell slot. ${once}`],
			[14, "Glass Memory", "You remember each page that you have read in the last year."],
			[18, "Lighthouse", "Allies see your light at any distance, and enemies do not."],
			[20, "Never Dark", "No magic can take the light from the place where you are."],
		],
		subclasses: [
			{name: "Blue Flame", features: [[3, "Cold Burn", "Your fire spells can deal cold damage. You also always have two spells ready."], [6, "Blue Edge", "Your cold spells slow their target by 10 feet until your next turn."], [10, "Frost Glass", "You are resistant to cold damage."], [14, "Winter Lamp", `As an Action, each enemy within 20 feet of you takes {@damage 6d6} cold damage. ${once}`]], additionalSpells: [{prepared: {3: ["ember bolt|demo", "ring of frost|demo"], 5: ["river of sparks|demo"]}}]},
			{name: "Long Shadow", features: [[3, "Second Shadow", "Your shadow can do small things for you, up to 30 feet away. You also always have two spells ready."], [6, "Slip", `As a Bonus Action, you change places with your shadow. ${onceShort}`], [10, "Dim Light", "In dim light, you see as well as in daylight."], [14, "Shade Coat", `You become a shadow for one minute and pass through any gap. ${once}`]], additionalSpells: [{prepared: {3: ["soft steps|demo", "borrowed face|demo"], 5: ["fog bank|demo"]}, known: {3: ["echo|demo#c"]}}]},
		],
	}),
	hearthkeeper: classOf({
		name: "Hearthkeeper", hd: {number: 1, faces: 8}, proficiency: ["wis", "cha"], primaryAbility: [{wis: true}], spellcastingAbility: "wis", ...caster, preparedSpellsChange: "restLong",
		startingProficiencies: {...skills(2, "history", "insight", "medicine", "persuasion", "religion"), ...armor("light", "medium", "shield"), ...weapons("simple")},
		startingEquipment: kit(110, "scale vest", "door shield", "iron ladle", "hearth token", "road pack"),
		multiclassing: {requirements: {wis: 13}, proficienciesGained: armor("light", "medium", "shield")},
		classTableGroups: [slots],
		features: [
			[1, "Spellcasting", "You carry a small flame from the fire at home. It answers you with magic."],
			[1, "Warm Meal", `At the end of a short rest, up to six people who ate your food regain {@dice 1d6} additional hit points each. ${once}`],
			[2, "Rekindle", `As an Action, you share your flame. One creature that you touch regains {@dice 2d8} hit points. ${twice}`],
			[5, "Keep Out the Cold", "Nobody who sleeps at your fire suffers from cold weather."],
			[6, "Open Door", `As a Reaction, when an ally within 30 feet of you takes damage, you reduce it by {@dice 1d10}. ${twice}`],
			[10, "Call Home", `You ask your home for help, and something useful arrives before the next morning. ${once}`],
			[14, "Warm Hands", "Your healing spells also end the condition Poisoned."],
			[18, "Big Table", "Warm Meal counts for up to thirty people."],
			[20, "Hearth of Hearths", "You are at home everywhere. Nobody can banish you."],
		],
		subclasses: [
			{name: "Harvest", features: [[3, "Full Basket", "You always have fresh food for six people. You also always have two spells ready."], [6, "Good Soil", `Plants grow at your word. A field of 20 feet becomes hard to cross for enemies. ${onceShort}`], [10, "Second Helping", "Your healing spells restore 3 additional hit points."], [15, "Golden Field", `Each ally within 30 feet of you regains {@dice 4d8} hit points. ${once}`]], additionalSpells: [{prepared: {3: ["mending song|demo", "bread and salt|demo"], 5: ["wide hearth|demo"]}}]},
			{name: "Storm", features: [[3, "Weather Sense", "You know the weather of the next day. You also always have two spells ready."], [6, "Thunderclap", `When an enemy hits you, you can use your Reaction to deal {@damage 2d8} thunder damage to it. ${twice}`], [10, "Dry Feet", "Rain and waves do not touch you."], [15, "Eye of the Storm", `For one minute, no arrow reaches anybody within 10 feet of you. ${once}`]], additionalSpells: [{prepared: {3: ["thunder knock|demo", "wind at the back|demo"], 5: ["river of sparks|demo"]}}]},
		],
	}),
	wayfarer: classOf({
		name: "Wayfarer", hd: {number: 1, faces: 8}, proficiency: ["dex", "int"], primaryAbility: [{dex: true}],
		startingProficiencies: {...skills(4, "acrobatics", "athletics", "deception", "insight", "investigation", "perception", "sleight of hand", "stealth"), ...armor("light"), ...weapons("simple", "martial")},
		startingEquipment: kit(100, "waxed leather", "short blade", ["knife", 2], "hunting bow", ["arrow", 20], "thief kit", "road pack"),
		multiclassing: {requirements: {dex: 13}, proficienciesGained: armor("light")},
		classTableGroups: [{colLabels: ["Weak Spot"], rows: levels(l => [{type: "dice", toRoll: [{number: Math.ceil(l / 2), faces: 6}], rollable: true}])}],
		features: [
			[1, "Weak Spot", "Once per turn, you deal the additional damage of the class table to an enemy that does not see you or that stands beside one of your allies."],
			[1, "Expertise", "You are very good at two of your skills. Your proficiency bonus counts twice for them."],
			[2, "Light Feet", "As a Bonus Action, you move up to half your speed or you hide."],
			[5, "Not My Face", "When an attacker that you see hits you, you can use your Reaction to halve the damage."],
			[7, "Gone", "When you must save against an effect on an area, you take no damage on a success."],
			[9, "Everybody Knows Somebody", `In each town, you find a person who owes you a favor. ${once}`],
			[11, "Sure Thing", "A roll of 9 or less counts as a 10 for the skills that you are proficient in."],
			[14, "Listen", "You know where each creature within 10 feet of you is, also in the dark."],
			[18, "Never There", "Nobody has advantage against you while you can move."],
			[20, "Lucky Coin", `When you miss or fail, you turn the coin and succeed. ${onceShort}`],
		],
		subclasses: [
			{name: "Roofwalker", features: [[3, "High Road", "You climb as fast as you walk, and a fall of up to 40 feet does not hurt you."], [9, "From Above", "You have advantage on the first attack against an enemy that stands lower than you."], [13, "Chimney Smoke", `As a Bonus Action, you cannot be seen until the end of your next turn. ${onceShort}`], [17, "Whole Town", "You cross a town in the time that others need for one street."]]},
			{name: "Smuggler", features: [[3, "Double Bottom", "Nobody finds what you hide in your bag, your boot or your cart."], [9, "Friendly Guard", "You have advantage when you lie to a person in uniform."], [13, "Quick Trade", `As a Bonus Action, you swap an object that you hold with one that somebody else holds. ${onceShort}`], [17, "Secret Ways", "You always know a second way out."]]},
		],
	}),
};

const trait = (name, ...entries) => ({type: "entries", name, entries});
const SPECIES = [
	{name: "Fenfolk", size: ["M"], speed: {walk: 30, swim: 30}, darkvision: 60, skillProficiencies: [{choose: {from: ["nature", "stealth", "survival"]}}], old: {dex: 2, wis: 1},
		entries: [trait("Marsh Born", "You swim as well as you walk, and you hold your breath for one hour."), trait("Mud on the Boots", "Swamps and wet ground do not slow you down.")]},
	{name: "Stonekin", size: ["M"], speed: 25, darkvision: 60, resist: ["poison"], old: {con: 2, str: 1},
		entries: [trait("Slow Blood", "You are resistant to poison damage."), trait("Read the Rock", "You know how old a wall is and who built it, when you put your hand on it.")]},
	{name: "Emberling", size: ["S", "M"], speed: 30, darkvision: 60, resist: ["fire"], additionalSpells: [{ability: {choose: ["int", "wis", "cha"]}, known: {1: ["candle finger|demo#c"]}}], old: {cha: 2, int: 1},
		entries: [trait("Warm Skin", "You are resistant to fire damage."), trait("Born with a Spark", "You know the cantrip {@spell Candle Finger|DEMO}.")]},
	{name: "Lowlander", size: ["S", "M"], speed: 30, skillProficiencies: [{any: 1}], feats: [{anyFromCategory: {category: ["O"], count: 1}}], old: {str: 1, dex: 1, con: 1, int: 1, wis: 1, cha: 1},
		entries: [trait("Many Trades", "You are proficient in one skill of your choice."), trait("Head Start", "You gain one feat of your choice.")]},
];

const scores = (...from) => [{choose: {weighted: {from, weights: [2, 1]}}}, {choose: {weighted: {from, weights: [1, 1, 1]}}}];
const BACKGROUNDS = [
	{name: "Ferry Hand", ability: scores("str", "con", "wis"), feats: [{"strong swimmer|demo": true}], skillProficiencies: [{athletics: true, perception: true}], toolProficiencies: [{"rope tools": true}], items: ["rope", "knife", "storm lantern"],
		text: "You pulled a ferry across a wide river, in every weather and for all kinds of people. Some of them paid with a story."},
	{name: "Bell Ringer", ability: scores("con", "wis", "cha"), feats: [{"early riser|demo": true}], skillProficiencies: [{religion: true, insight: true}], toolProficiencies: [{"clock tools": true}], items: ["hand bell", "candle", "travel clothes"],
		text: "You rang the bell of a small town. You know what each hour sounds like, and which people come too late."},
	{name: "Map Seller", ability: scores("dex", "int", "cha"), feats: [{"good listener|demo": true}], skillProficiencies: [{investigation: true, persuasion: true}], toolProficiencies: [{"map tools": true}], items: ["empty map", "ink and pen", "travel clothes"],
		text: "You sold maps at the market. About half of them were correct, and now you want to see the other half."},
	{name: "Night Baker", ability: scores("str", "int", "cha"), feats: [{"quick hands|demo": true}], skillProficiencies: [{"sleight of hand": true, stealth: true}], toolProficiencies: [{"baker tools": true}], items: ["flour bag", "knife", "travel clothes"],
		text: "You worked while the town slept. At four in the morning, you saw who walked home and who did not."},
];

const feat = (name, category, text, more = {}) => ({name, source: ALL, category, entries: [text], ...more});
const plusOne = (...from) => ({prerequisite: [{level: 4}], ability: [{choose: {from}}]});
const FEATS = [
	feat("Strong Swimmer", "O", "You swim without effort, also in armor. You are proficient in one more skill.", {skillProficiencies: [{choose: {from: ["athletics", "survival"]}}]}),
	feat("Early Riser", "O", "Four hours of sleep are enough for you. Nobody finds you asleep after sunrise."),
	feat("Good Listener", "O", "You hear what people leave out. You are proficient in one more skill.", {skillProficiencies: [{choose: {from: ["insight", "perception"]}}]}),
	feat("Quick Hands", "O", "You draw, close or hand over one object without an action on each of your turns."),
	feat("Small Magic", "O", "You learned a trick from a neighbor. You know two cantrips.", {additionalSpells: [{ability: {choose: ["int", "wis", "cha"]}, known: {_: [{choose: "level=0|class=Lampwright", count: 2}]}}]}),
	feat("Ability Score Improvement", "G", "Increase one ability score by 2, or two ability scores by 1. No score goes above 20.", {prerequisite: [{level: 4}], repeatable: true, ability: [{choose: {from: ABILITIES, amount: 2}}, {choose: {from: ABILITIES, count: 2}}]}),
	feat("Bridge Fighter", "G", "You fight well where there is no room. You never lose your balance on a narrow place.", plusOne("str", "dex")),
	feat("Thick Skin", "G", "You are resistant to cold damage.", {...plusOne("con", "str"), resist: ["cold"]}),
	feat("Letters Home", "G", "You write to many people. In each town, one of them knows you.", plusOne("int", "wis", "cha")),
	feat("Long Stride", "G", "Your legs know the road. You walk a third day without a rest.", plusOne("dex", "con")),
];

const OPTIONS = [
	["Quick Strap", "You put your shield on or take it off without an action."], ["Loud Shield", "You hit your shield. Each creature within 30 feet looks at you."],
	["Roof of Wood", "You hold your shield over an ally beside you. Arrows do not hit them until your next turn."], ["Sled", "You slide down a slope on your shield, up to 60 feet."], ["Mirror Side", "You polished the inside. You can look around a corner."],
].map(([name, text]) => ({name, source: ALL, featureType: ["Shield Trick"], entries: [text]}));

const minute = {type: "timed", duration: {type: "minute", amount: 1}};
const focus = {duration: [{...minute, concentration: true}]};
const reach = feet => ({range: {type: "point", distance: feet ? {type: "feet", amount: feet} : {type: "touch"}}});
const self = {range: {type: "point", distance: {type: "self"}}};
const bonus = {time: [{number: 1, unit: "bonus"}]};
const reaction = condition => ({time: [{number: 1, unit: "reaction", condition}]});
const higher = text => ({entriesHigherLevel: [{type: "entries", name: "With a Higher Slot", entries: [text]}]});
const LAMP = ["Lampwright"];
const HEARTH = ["Hearthkeeper"];
const BOTH = [...LAMP, ...HEARTH];
const spell = (name, level, school, classes, text, extra = {}) => ({
	name, source: ALL, level, school, time: [{number: 1, unit: "action"}], ...reach(60), components: {v: true, s: true}, duration: [{type: "instant"}], entries: [text],
	classes: {fromClassList: classes.flatMap(c => [NEW, OLD].map(source => ({name: c, source})))}, ...extra,
});
const cantripDamage = (type, faces) => ({scalingLevelDice: {label: `${type} damage`, scaling: Object.fromEntries([[1, 1], [5, 2], [11, 3], [17, 4]].map(([l, n]) => [l, `${n}d${faces}`]))}, damageInflict: [type]});
const save = (ability, type) => ({savingThrow: [ability], damageInflict: [type]});
const SPELLS = [
	spell("Candle Finger", 0, "V", BOTH, "A small flame stands on your finger. Throw it at a creature. On a hit, it takes {@damage 1d10} fire damage.", {...reach(90), spellAttack: ["R"], ...cantripDamage("fire", 10)}),
	spell("Cold Draft", 0, "N", LAMP, "A cold wind goes through one creature. It must succeed on a Constitution saving throw or take {@damage 1d8} cold damage.", {savingThrow: ["constitution"], ...cantripDamage("cold", 8)}),
	spell("Echo", 0, "I", LAMP, "A place that you see makes one sound that you know, as loud as you want.", {components: {s: true}}),
	spell("Tidy Up", 0, "T", BOTH, "You clean, dry or fold one object that is not larger than a cart.", reach(30)),
	spell("Floating Lamp", 0, "V", BOTH, "A light floats beside you for one hour. It goes where you point.", {duration: [{type: "timed", duration: {type: "hour", amount: 1}}], ...reach(0)}),
	spell("Scold", 0, "E", HEARTH, "You say a true and unpleasant sentence. The creature must succeed on a Wisdom saving throw or take {@damage 1d6} psychic damage.", {savingThrow: ["wisdom"], ...cantripDamage("psychic", 6), components: {v: true}}),
	spell("Small Comfort", 0, "A", HEARTH, "One creature that you touch gains 1 temporary hit point and a warm feeling.", reach(0)),
	spell("Ember Bolt", 1, "V", LAMP, "Three embers fly to creatures that you choose. Each one deals {@damage 1d4 + 1} fire damage and does not miss.", {...reach(120), damageInflict: ["fire"], ...higher("You throw one more ember for each slot level above 1.")}),
	spell("Ring of Frost", 1, "V", LAMP, "Ice breaks out of the ground around you. Each creature within 10 feet must make a Constitution saving throw. It takes {@damage 2d8} cold damage on a failure, or half as much on a success.", {...self, ...save("constitution", "cold"), ...higher("The damage increases by {@scaledamage 2d8|1-9|1d8} for each slot level above 1.")}),
	spell("Glass Wall", 1, "A", LAMP, "A pane of glass stops the attack. Your armor class is 5 higher until the start of your next turn.", {...self, ...reaction("which you take when an attack hits you")}),
	spell("Soft Steps", 1, "T", LAMP, "For one hour, one creature that you touch makes no sound when it walks.", {...reach(0), duration: [{type: "timed", duration: {type: "hour", amount: 1}}]}),
	spell("Read the Dust", 1, "D", BOTH, "The dust in a room shows who was here in the last three days.", {...self, meta: {ritual: true}, time: [{number: 1, unit: "minute"}]}),
	spell("Mending Song", 1, "A", HEARTH, "You sing to one creature that you touch. It regains {@dice 2d8} hit points.", {...reach(0), miscTags: ["HL"], ...higher("The healing increases by {@scaledice 2d8|1-9|1d8} for each slot level above 1.")}),
	spell("Kind Shout", 1, "A", HEARTH, "You call the name of a friend. They regain {@dice 1d6 + 2} hit points and stand up.", {...bonus, components: {v: true}, miscTags: ["HL"], ...higher("The healing increases by {@scaledice 1d6|1-9|1d6} for each slot level above 1.")}),
	spell("Bread and Salt", 1, "E", HEARTH, "Up to three creatures share your bread. For one minute, each of them adds {@dice 1d4} to its saving throws.", {...reach(30), ...focus}),
	spell("Thunder Knock", 1, "V", BOTH, "You knock on the air. A creature must make a Strength saving throw. It takes {@damage 2d6} thunder damage and falls down on a failure.", {...reach(30), ...save("strength", "thunder"), ...higher("The damage increases by {@scaledamage 2d6|1-9|1d6} for each slot level above 1.")}),
	spell("Borrowed Face", 2, "I", LAMP, "For one hour, you look like somebody whom you met in the last week.", {...self, duration: [{type: "timed", duration: {type: "hour", amount: 1}}]}),
	spell("Rope Trickle", 2, "T", LAMP, "Rope, chains and nets within 30 feet become water for one minute.", {...reach(30), ...focus}),
	spell("Burning Page", 2, "V", LAMP, "A burning page hits one creature. On a hit, it takes {@damage 4d6} fire damage.", {spellAttack: ["R"], damageInflict: ["fire"], ...higher("The damage increases by {@scaledamage 4d6|2-9|1d6} for each slot level above 2.")}),
	spell("Wind at the Back", 2, "T", BOTH, "For one minute, the speed of up to four creatures increases by 10 feet.", {...reach(30), ...focus}),
	spell("Honest Table", 2, "E", HEARTH, "For ten minutes, nobody who sits at your table can tell a lie.", {...reach(10), savingThrow: ["charisma"], duration: [{type: "timed", duration: {type: "minute", amount: 10}}]}),
	spell("Warm Blanket", 2, "A", HEARTH, "One creature that you touch is resistant to cold damage and to fire damage for one hour.", {...reach(0), duration: [{type: "timed", duration: {type: "hour", amount: 1}, concentration: true}]}),
	spell("River of Sparks", 3, "V", BOTH, "Sparks run in a line of 60 feet. Each creature in it must make a Dexterity saving throw. It takes {@damage 6d6} lightning damage on a failure, or half as much on a success.", {...self, ...save("dexterity", "lightning"), ...higher("The damage increases by {@scaledamage 6d6|3-9|1d6} for each slot level above 3.")}),
	spell("Fog Bank", 3, "C", LAMP, "Thick fog fills a ball of 40 feet. Nobody sees through it for one minute.", {...reach(120), ...focus}),
	spell("Paper Bird", 3, "C", LAMP, "A folded bird carries you and one friend up to 100 feet through the air.", self),
	spell("Wide Hearth", 3, "A", HEARTH, "Up to six creatures within 30 feet of your fire regain {@dice 3d6} hit points each.", {...self, miscTags: ["HL"], ...higher("The healing increases by {@scaledice 3d6|3-9|1d6} for each slot level above 3.")}),
	spell("Send Them Home", 3, "A", HEARTH, "One creature must succeed on a Charisma saving throw or it walks home for one minute.", {savingThrow: ["charisma"], ...focus}),
];

const item = (name, type, weight, gold, extra = {}) => ({name, source: ALL, type: `${type}|${ALL}`, rarity: "none", weight, value: Math.round(gold * 100), ...extra});
const weapon = (name, category, dmg1, dmgType, weight, gold, property = [], extra = {}) => item(name, extra.range && !property.includes("T") ? "R" : "M", weight, gold, {weapon: true, weaponCategory: category, dmg1, dmgType, ...(property.length ? {property: property.map(p => `${p}|${ALL}`)} : {}), ...extra});
const BASE_ITEMS = [
	weapon("Knife", "simple", "1d4", "P", 1, 2, ["F", "L", "T"], {range: "20/60"}),
	weapon("Walking Staff", "simple", "1d6", "B", 4, 0.2, ["V"], {dmg2: "1d8"}),
	weapon("Iron Ladle", "simple", "1d6", "B", 2, 1, ["L"]),
	weapon("Boat Hook", "simple", "1d6", "P", 3, 1, ["T", "V"], {range: "20/60", dmg2: "1d8"}),
	weapon("Sling Bow", "simple", "1d6", "P", 3, 25, ["A", "2H"], {range: "80/320", ammoType: "arrow|demo"}),
	weapon("Short Blade", "martial", "1d6", "S", 2, 10, ["F", "L"]),
	weapon("Broad Sword", "martial", "1d8", "S", 3, 15, ["V"], {dmg2: "1d10"}),
	weapon("Throwing Axe", "martial", "1d6", "S", 2, 5, ["L", "T"], {range: "20/60"}),
	weapon("Gate Hammer", "martial", "2d6", "B", 10, 20, ["H", "2H"]),
	weapon("Long Hook", "martial", "1d10", "P", 6, 20, ["H", "R", "2H"]),
	weapon("Hunting Bow", "martial", "1d8", "P", 2, 50, ["A", "H", "2H"], {range: "150/600", ammoType: "arrow|demo"}),
	item("Waxed Leather", "LA", 10, 10, {ac: 11, armor: true}),
	item("Riveted Leather", "LA", 13, 45, {ac: 12, armor: true}),
	item("Scale Vest", "MA", 20, 50, {ac: 14, armor: true}),
	item("Ring Coat", "HA", 40, 75, {ac: 16, armor: true, stealth: true, strength: "13"}),
	item("Door Shield", "S", 6, 10, {ac: 2}),
	item("Arrow", "A", 0.05, 0.05),
	item("Glass Lens", "SCF", 1, 10, {scfType: "arcane"}),
	item("Hearth Token", "SCF", 1, 5, {scfType: "holy"}),
];
const TOOLS = ["Rope Tools", "Clock Tools", "Map Tools", "Baker Tools", "Thief Kit"].map(name => item(name, "AT", 4, 15, {entries: ["You add your proficiency bonus when you work with these tools and know them."]}));
const pack = (name, gold, ...contents) => item(name, "G", 20, gold, {packContents: contents.map(([thing, quantity]) => ({item: `${thing}|demo`, quantity})), entries: ["Everything that you need for some days, already packed."]});
const magic = (name, rarity, text, extra = {}) => ({name, source: ALL, rarity, wondrous: true, weight: 1, entries: [text], ...extra});
const ITEMS = [
	...TOOLS,
	item("Backpack", "G", 5, 2, {containerCapacity: {weight: [30]}}),
	item("Rope", "G", 5, 1, {entries: ["Fifty feet of good rope."]}),
	item("Storm Lantern", "G", 2, 5, {entries: ["It gives light for six hours and stays on in the rain."]}),
	item("Candle", "G", 0.1, 0.01),
	item("Hand Bell", "G", 0.5, 1),
	item("Empty Map", "G", 0.1, 1),
	item("Ink and Pen", "G", 0.2, 5),
	item("Flour Bag", "G", 3, 0.1),
	item("Travel Clothes", "G", 4, 2),
	item("Road Food", "G", 1, 0.5, {entries: ["Food for one day. It is dry, and it keeps."]}),
	item("Water Skin", "G", 5, 0.2),
	item("Bed Roll", "G", 7, 1),
	item("Notebook", "G", 3, 10),
	pack("Road Pack", 12, ["backpack", 1], ["bed roll", 1], ["rope", 1], ["road food", 5], ["water skin", 1]),
	pack("Scholar Pack", 30, ["backpack", 1], ["notebook", 1], ["ink and pen", 1], ["candle", 10], ["road food", 3]),
	{name: "Potion of Good Soup", source: ALL, type: `P|${ALL}`, rarity: "common", weight: 0.5, value: 5000, entries: ["You regain {@dice 2d4 + 2} hit points when you drink this potion. It tastes of leek."]},
	{name: "Potion of Better Soup", source: ALL, type: `P|${ALL}`, rarity: "uncommon", weight: 0.5, entries: ["You regain {@dice 4d4 + 4} hit points when you drink this potion. It tastes of leek and butter."]},
	magic("Coat of Many Pockets", "uncommon", "Your armor class and your saving throws are 1 higher while you wear this coat.", {reqAttune: true, bonusAc: "+1", bonusSavingThrow: "+1", weight: 3}),
	magic("Ferryman's Gloves", "uncommon", "Your Strength score is 18 while you wear these gloves.", {reqAttune: true, ability: {static: {str: 18}}}),
	magic("Lantern of Last Night", "rare", "The lantern shows what happened in this place last night. It has 3 charges, and all of them come back at dawn.", {reqAttune: true, charges: 3, recharge: "dawn", rechargeAmount: 3}),
	magic("Bag with No Bottom", "rare", "The bag holds 500 pounds and always weighs 10 pounds.", {weight: 10, containerCapacity: {weight: [500], weightless: true}}),
	magic("Boots of the Second Step", "rare", "Once on each of your turns, you can step on the air as if it were solid."),
	magic("Whistle for Rain", "uncommon", "It rains within one hour after you blow this whistle."),
];
const plus = (n, rarity, what, field, requires) => ({name: `+${n} ${what}`, source: ALL, type: `GV|${ALL}`, requires, inherits: {namePrefix: `+${n} `, source: ALL, rarity, [field]: `+${n}`, entries: [what === "Weapon" ? `You have a bonus of +${n} to the attack rolls and the damage rolls with this weapon.` : `Your armor class is ${n} higher while you wear this.`]}});
const VARIANTS = [1, 2].flatMap(n => [plus(n, n === 1 ? "uncommon" : "rare", "Weapon", "bonusWeapon", [{weapon: true}]), plus(n, n === 1 ? "rare" : "very rare", "Armor", "bonusAc", [{armor: true}])]);
const PROPERTIES = {A: ["Ammunition", "You need one piece of ammunition for each shot."], F: ["Finesse", "You choose Strength or Dexterity for the attack and the damage."], H: ["Heavy", "Weak or small people have trouble with this weapon."], L: ["Light", "You can fight with one in each hand."], R: ["Reach", "It reaches 5 feet farther."], T: ["Thrown", "You can throw it."], V: ["Versatile", "It deals more damage when you hold it with two hands."], "2H": ["Two-Handed", "You need both hands."]};
const TYPES = {M: "Melee Weapon", R: "Ranged Weapon", LA: "Light Armor", MA: "Medium Armor", HA: "Heavy Armor", S: "Shield", A: "Ammunition", SCF: "Spellcasting Focus", AT: "Artisan's Tools", G: "Adventuring Gear", P: "Potion"};

const hit = (name, bonusToHit, average, dice, type, then = "") => ({name, entries: [`{@atk mw} {@hit ${bonusToHit}} to hit, reach 5 ft., one target. {@h}${average} ({@damage ${dice}}) ${type} damage.${then}`]});
const monster = (name, cr, type, size, ac, [average, formula], speed, abilities, passive, environment, action, traits = []) => ({
	name, source: ALL, size: [size], type, alignment: ["U"], ac: [ac], hp: {average, formula}, speed, ...Object.fromEntries(ABILITIES.map((a, i) => [a, abilities[i]])), passive, senses: ["darkvision 60 ft."], languages: ["\u2014"], cr, environment, treasure: ["any"],
	...(traits.length ? {trait: traits.map(([n, text]) => ({name: n, entries: [text]}))} : {}), action,
});
const MONSTERS = [
	monster("Marsh Rat", "0", "beast", "T", 11, [2, "1d4"], {walk: 20, swim: 20}, [3, 12, 10, 2, 10, 4], 10, ["swamp"], [hit("Bite", 3, 1, "1", "piercing")]),
	monster("Lantern Moth", "1/8", "beast", "S", 13, [7, "2d6"], {walk: 5, fly: 40}, [5, 16, 11, 2, 12, 6], 11, ["forest", "swamp"], [hit("Dust", 5, 5, "1d4 + 3", "poison", " The target cannot see until the end of its next turn.")], [["Drawn to Light", "The moth always flies to the brightest light within 60 feet."]]),
	monster("Toll Thief", "1/4", "humanoid", "M", 12, [13, "3d8"], {walk: 30}, [11, 14, 10, 11, 10, 13], 12, ["hill", "urban"], [hit("Short Blade", 4, 5, "1d6 + 2", "slashing"), {name: "Sling Bow", entries: ["{@atk rw} {@hit 4} to hit, range 80/320 ft., one target. {@h}5 ({@damage 1d6 + 2}) piercing damage."]}], [["Know the Exits", "The thief leaves a fight when half of its friends are down."]]),
	monster("Bog Wolf", "1/2", "beast", "M", 13, [19, "3d8 + 6"], {walk: 40, swim: 30}, [15, 14, 14, 3, 12, 6], 13, ["swamp", "forest"], [hit("Bite", 4, 7, "1d10 + 2", "piercing", " The target must succeed on a {@dc 12} Strength saving throw or fall down.")], [["Pack Hunter", "The wolf has advantage on an attack when one of its friends stands beside the target."]]),
	monster("Toll Captain", "2", "humanoid", "M", 15, [52, "8d8 + 16"], {walk: 30}, [16, 14, 14, 12, 11, 15], 12, ["hill", "urban"], [{name: "Multiattack", entries: ["The captain attacks twice with the broad sword."]}, hit("Broad Sword", 5, 7, "1d8 + 3", "slashing")], [["Pay First", "A person who gave the captain money today is not attacked first."]]),
	monster("Drowned Bell", "3", "construct", "L", 17, [59, "7d10 + 21"], {walk: 20}, [18, 6, 17, 3, 13, 5], 11, ["swamp", "coastal"], [hit("Slam", 6, 13, "2d8 + 4", "bludgeoning"), {name: "Toll {@recharge 5}", entries: ["The bell rings. Each creature within 30 feet must succeed on a {@dc 13} Constitution saving throw. It takes 14 ({@damage 4d6}) thunder damage on a failure, or half as much on a success."]}], [["Under Water", "The bell does not breathe, and it rings as loud under water."]]),
	monster("Reed Giant", "5", "giant", "H", 14, [105, "10d12 + 40"], {walk: 40, swim: 40}, [21, 10, 19, 7, 14, 9], 15, ["swamp"], [{name: "Multiattack", entries: ["The giant attacks twice with its fists."]}, hit("Fist", 8, 18, "3d8 + 5", "bludgeoning"), {name: "Throw a Boat", entries: ["{@atk rw} {@hit 8} to hit, range 60/180 ft., one target. {@h}27 ({@damage 4d10 + 5}) bludgeoning damage."]}]),
	monster("Old Mother Fog", "8", "elemental", "H", 15, [142, "15d12 + 45"], {walk: 0, fly: {number: 50, condition: "(hover)"}}, [12, 18, 17, 14, 18, 16], 17, ["swamp", "coastal"], [{name: "Multiattack", entries: ["The fog touches three creatures."]}, hit("Cold Touch", 7, 13, "2d8 + 4", "cold"), {name: "Swallow the Road {@recharge 6}", entries: ["Everybody within 60 feet must succeed on a {@dc 16} Wisdom saving throw or walk in the wrong direction for one minute."]}], [["Fog", "The fog moves through each gap that air can pass."]]),
];

const table = (caption, rows) => ({type: "table", caption, colLabels: [], rows});
const book = (...tables) => ({data: [{type: "section", name: "Tables of the demo", entries: tables}]});
const budget = (...steps) => levels(l => [String(l), ...steps.map(n => (n * l * (l + 3)).toLocaleString("en-US"))]);
const RATINGS = ["0", "1/8", "1/4", "1/2", ...levels(String)];
const roll100 = extra => [{min: 1, max: 100, ...extra}];
const things = names => ({choose: {fromItems: names.map(n => `${n}|${ALL}`)}});
const LOOT = {
	individual: [{name: "Pockets", source: "XDMG", crMin: 0, crMax: 4, table: roll100({coins: {sp: "3d6", gp: "1d6"}})}, {name: "Purses", source: "XDMG", crMin: 5, table: roll100({coins: {gp: "4d10"}})}],
	hoard: [{name: "Small hoard", source: "XDMG", crMin: 0, crMax: 4, coins: {sp: "4d6*10", gp: "3d6*5"}, table: roll100({magicItems: [{type: "randomByLevel", amount: "1d2"}]})}, {name: "Large hoard", source: "XDMG", crMin: 5, coins: {gp: "4d6*50"}, table: roll100({magicItems: [{type: "randomByLevel", amount: "1d3"}]})}],
	gems: [{type: 10, source: "XDMG", table: ["River glass (green)", "Smooth amber (gold)"]}],
	artObjects: [{type: 25, source: "XDMG", table: ["Carved boat of bone", "Silver bell without a clapper"]}],
	magicItems: ["arcana", "armaments", "implements", "relics"].flatMap(theme => Object.entries({
		common: things(["Potion of Good Soup"]), uncommon: things(["Potion of Better Soup", "Coat of Many Pockets", "Ferryman's Gloves", "Whistle for Rain"]), rare: things(["Lantern of Last Night", "Bag with No Bottom", "Boots of the Second Step"]),
	}).map(([rarity, choice]) => ({type: `${theme}.${rarity}`, source: "XDMG", table: roll100(choice)}))),
};

const timed = unit => ({time: [{number: 1, unit}]});
const forBoth = (list, extra = () => ({})) => ["XPHB", "PHB"].flatMap(source => list.map(([name, text, ...rest]) => ({name, source, entries: [text], ...extra(...rest)})));
const CONDITIONS = forBoth([
	["Blinded", "You cannot see. Your attacks have disadvantage."], ["Frightened", "Something scares you. Your attacks and ability checks have disadvantage while you see it."],
	["Grappled", "Somebody holds you. Your speed is 0."], ["Poisoned", "You feel sick. Your attacks and ability checks have disadvantage."],
	["Prone", "You lie on the ground. Your attacks have disadvantage until you stand up."], ["Stunned", "Your head spins, and you cannot act."],
]);
const ACTIONS = forBoth([
	["Run", "You move twice as far on this turn.", "action"], ["Guard Yourself", "Attacks against you have disadvantage until your next turn.", "action"], ["Help a Friend", "The next check or attack of a friend has advantage.", "action"],
	["Hide", "You try to get out of sight.", "action"], ["Wait for It", "You say what you wait for, and you act when it happens.", "action"], ["Strike as They Leave", "You attack an enemy that walks away from you.", "reaction"],
], timed);

const names = (name, female, male, family) => ({name, source: NEW, tables: Object.entries({Female: female, Male: male, Family: family}).map(([option, list]) => ({option, table: list.map((result, i) => ({min: i + 1, max: i + 1, result}))}))});
const NAMES = [
	names("Fenfolk", ["Mara", "Sedge", "Ilse", "Wren"], ["Tobin", "Reed", "Osk", "Pell"], ["Tidewell", "Lowbridge", "Marshlight", "Eelcatcher"]),
	names("Stonekin", ["Hild", "Berta", "Gritt", "Una"], ["Oskar", "Bram", "Dorn", "Ulf"], ["Flint", "Undergate", "Coldwall", "Slate"]),
	names("Emberling", ["Asha", "Cinder", "Lio", "Pim"], ["Tarn", "Fitz", "Sol", "Wick"], ["Brightcoal", "Halfcandle", "Kettle", "Ashby"]),
	names("Lowlander", ["Anna", "Jory", "Nell", "Greet"], ["Hanno", "Piet", "Lars", "Milo"], ["Barley", "Crossroad", "Millward", "Tenpenny"]),
];
const LIFE = {
	lifeClass: Object.values(CLASSES).map(({class: [{name}]}, i) => ({name, source: NEW, reasons: [["Somebody had to stand at the gate, and nobody else did.", "You broke a door to save a friend, and it felt right."], ["You found a notebook that glowed at night.", "Your teacher left, and the lamps still needed care."], ["The fire at home never went out while you were there.", "You cooked for an army and learned more than recipes."], ["The road was more interesting than the town.", "Somebody chased you, and you were faster."]][i]})),
	lifeBackground: BACKGROUNDS.map(({name, text}) => ({name, source: NEW, reasons: [text]})),
	lifeTrinket: ["a key without a door", "a dry flower from a place that you never saw", "a coin with two different heads", "a letter that you may not open yet"],
};

const again = text => text.replaceAll(NEW, OLD);
/** An entry of the 2024 rules as one of the 2014 rules. */
const older = entry => ({...JSON.parse(again(JSON.stringify(entry))), ...(entry.edition ? {edition: "classic"} : {})});

/** All files: {"class/index.json": {...}, ...}, as in the folder "data" of a 5etools copy. */
export function demoRules () {
	const files = {
		"class/index.json": Object.fromEntries(Object.keys(CLASSES).map(id => [id, `class-${id}.json`])),
		"races.json": {
			race: SPECIES.flatMap(({old, ...species}) => [
				{...species, source: NEW, edition: "one"},
				{...species, feats: undefined, source: OLD, edition: "classic", ability: [old], languageProficiencies: [{common: true, anyStandard: 1}]},
			]),
			subrace: [],
		},
		"backgrounds.json": {
			background: BACKGROUNDS.flatMap(({ability, feats, items, text, ...background}) => {
				const all = {...background, startingEquipment: [{A: [...items.map(i => ({item: `${i}|demo`})), {value: 1000}], B: [{value: 5000}]}], entries: [text]};
				return [{...all, source: NEW, edition: "one", ability, feats}, {...all, source: OLD, edition: "classic", languageProficiencies: [{anyStandard: 1}]}];
			}),
		},
		"feats.json": {feat: FEATS},
		"optionalfeatures.json": {optionalfeature: OPTIONS},
		"spells/index.json": {demo: "spells-demo.json"},
		"spells/spells-demo.json": {spell: SPELLS},
		"items-base.json": {
			baseitem: BASE_ITEMS, itemMastery: [],
			itemProperty: Object.entries(PROPERTIES).map(([abbreviation, [name, text]]) => ({abbreviation, source: ALL, entries: [{type: "entries", name, entries: [text]}]})),
			itemType: Object.entries(TYPES).map(([abbreviation, name]) => ({abbreviation, source: ALL, name})),
		},
		"items.json": {item: ITEMS, itemGroup: []},
		"magicvariants.json": {magicvariant: VARIANTS},
		"languages.json": {language: [["Common", "standard"], ["Marsh Sign", "standard"], ["Old Stone", "standard"], ["Market Talk", "standard"], ["Bell Code", "rare"], ["Whisper", "rare"]].map(([name, type]) => ({name, source: ALL, type}))},
		"conditionsdiseases.json": {condition: CONDITIONS, status: [], disease: []},
		"actions.json": {action: ACTIONS},
		"skills.json": {skill: []},
		"senses.json": {sense: []},
		// Without a year, a book counts for both rules versions.
		"books.json": {book: [{id: ALL, name: "Demo", group: "core"}, {id: NEW, name: "Demo (2024 rules)", group: "core", published: "2026-01-01"}, {id: OLD, name: "Demo (2014 rules)", group: "core", published: "2016-01-01"}]},
		"adventures.json": {adventure: []},
		"bestiary/index.json": {demo: "bestiary-demo.json"},
		"bestiary/bestiary-demo.json": {monster: MONSTERS},
		"book/book-xphb.json": book(table("Character Advancement", levels(l => [String(l), ((l - 1) * l * 250).toLocaleString("en-US"), `+${1 + Math.ceil(l / 4)}`]))),
		"book/book-xdmg.json": book(table("XP Budget per Character", budget(12, 18, 27)), table("Magic Items Awarded by Level", [["1\u20134", "3", "3", "1", "0", "0"], ["5\u201320", "3", "5", "4", "0", "0"]])),
		"book/book-dmg.json": book(table("XP Thresholds by Character Level", budget(6, 12, 18, 27)), table("Encounter Multipliers", [["1", "\u00d71"], ["2", "\u00d71.5"], ["3-6", "\u00d72"], ["7 or more", "\u00d73"]])),
		"book/book-xmm.json": book(table("Experience Points by Challenge Rating", RATINGS.map((cr, i) => [cr, String(i < 4 ? [5, 20, 45, 90][i] : Math.round(((i - 3) ** 1.7) * 18) * 10)]))),
		"loot.json": LOOT,
		"names.json": {name: NAMES},
		"life.json": LIFE,
	};
	for (const [id, file] of Object.entries(CLASSES)) files[`class/class-${id}.json`] = Object.fromEntries(Object.entries(file).map(([prop, list]) => [prop, [...list, ...list.map(older)]]));
	return files;
}
