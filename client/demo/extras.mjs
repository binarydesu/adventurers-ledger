// What the demo needs besides the free rules: names, reasons to go on an adventure, and treasure. The free rules have
// none of these, so everything here is invented. It uses only the names of species, classes and backgrounds.

const NOW = "XPHB";
const numbered = list => list.map((result, i) => ({min: i + 1, max: i + 1, result}));
const names = (name, Female, Male, Family) => ({name, source: NOW, tables: Object.entries({Female, Male, Family}).map(([option, list]) => ({option, table: numbered(list)}))});

export const NAMES = {name: [
	names("Dragonborn", ["Varra", "Shessik", "Ondra", "Kessa"], ["Torvax", "Rhuun", "Balikar", "Zedd"], ["Emberthroat", "Coldscale", "Oathwing", "Brasshorn"]),
	names("Dwarf", ["Hild", "Berta", "Gritt", "Una"], ["Oskar", "Bram", "Dorn", "Ulf"], ["Flint", "Undergate", "Coldwall", "Slate"]),
	names("Elf", ["Sedge", "Ilse", "Wren", "Liriel"], ["Reed", "Osk", "Faelan", "Pell"], ["Marshlight", "Longshadow", "Silverbirch", "Dewfall"]),
	names("Gnome", ["Pim", "Cinder", "Lio", "Tilly"], ["Wick", "Fitz", "Nob", "Tarn"], ["Halfcandle", "Kettle", "Brightcoal", "Cogsworthy"]),
	names("Goliath", ["Asha", "Ruune", "Stava", "Mirk"], ["Gorm", "Haldor", "Brukk", "Tane"], ["Skystep", "Stonesong", "Highpass", "Thunderlap"]),
	names("Half-Elf", ["Mara", "Elin", "Wren", "Jory"], ["Tobin", "Pell", "Reed", "Milo"], ["Tidewell", "Lowbridge", "Marshlight", "Crossroad"]),
	names("Half-Orc", ["Greet", "Uska", "Varga", "Nell"], ["Hargu", "Piet", "Bram", "Gorm"], ["Ironhand", "Millward", "Coldwall", "Oxshoulder"]),
	names("Halfling", ["Nell", "Tilly", "Greet", "Posy"], ["Milo", "Piet", "Hob", "Lars"], ["Barley", "Tenpenny", "Goodpot", "Underhedge"]),
	names("Human", ["Mara", "Anna", "Jory", "Ilse"], ["Tobin", "Hanno", "Lars", "Osk"], ["Tidewell", "Lowbridge", "Crossroad", "Millward"]),
	names("Orc", ["Uska", "Varga", "Shura", "Yemma"], ["Hargu", "Brukk", "Dench", "Tarn"], ["Ironhand", "Longstride", "Oxshoulder", "Redmoon"]),
	names("Tiefling", ["Asha", "Vesper", "Lio", "Ember"], ["Sol", "Cairn", "Fitz", "Malik"], ["Ashby", "Halfmoon", "Darkwater", "Nightingale"]),
]};

/** Why somebody has the class or the background, for the box "Random backstory". */
const CLASS_REASONS = {
	Barbarian: ["You broke a door to save a friend, and it felt right.", "Your village had one rule: whoever is angry goes outside. You went far."],
	Bard: ["A stranger paid for your song with a map.", "You know every inn on this road, and every inn knows you."],
	Cleric: ["You prayed for rain, and somebody answered.", "The old priest left you the keys and no explanation."],
	Druid: ["You slept in a forest for one night and woke up in spring.", "A tree fell, and you heard it ask for help."],
	Fighter: ["Somebody had to stand at the gate, and nobody else did.", "You learned to fight from a person who hated fighting."],
	Monk: ["You carried water up a mountain for ten years. Then you came down.", "A quiet teacher found you in a loud place."],
	Paladin: ["You gave your word once, and you still mean it.", "You saw an injustice, and everybody else looked away."],
	Ranger: ["You followed a track that nobody else could see.", "Your home burned, and the forest took you in."],
	Rogue: ["The lock was open. You are almost sure of it.", "You owed money to the wrong person, and you learned fast."],
	Sorcerer: ["The candles in your room lit themselves on your birthday.", "Your family never talks about your great-grandmother."],
	Warlock: ["You read the small print, and you signed it anyway.", "Something in a well knew your name."],
	Wizard: ["You found a notebook that glowed at night.", "Your teacher left, and the lamps still burn."],
};
const BACKGROUND_REASONS = {
	Acolyte: ["You swept the temple before you were allowed to speak in it."], Criminal: ["You were never caught, only once almost."],
	Sage: ["You read all the books of the town, and then you had to leave the town."], Soldier: ["The war ended, and nobody told you what comes next."],
};
const reasonsOf = plans => Object.entries(plans).map(([name, texts]) => ({name, source: NOW, reasons: texts}));

export const LIFE = {
	lifeClass: reasonsOf(CLASS_REASONS), lifeBackground: reasonsOf(BACKGROUND_REASONS),
	lifeTrinket: ["a key without a door", "a dry flower from a place that you never saw", "a coin with two different heads", "a letter that you may not open yet"],
};

const DM = "XDMG";
const roll100 = extra => [{min: 1, max: 100, ...extra}];
const hoard = (name, crMin, crMax, coins, amount) => ({name, source: DM, crMin, ...(crMax ? {crMax} : {}), coins, table: roll100({magicItems: [{type: "randomByLevel", amount}]})});
/** The treasure of the loot generator. A theme gives any magic item of the rarity. */
export const LOOT = {
	individual: [{name: "Pockets", source: DM, crMin: 0, crMax: 4, table: roll100({coins: {sp: "3d6", gp: "1d6"}})}, {name: "Purses", source: DM, crMin: 5, table: roll100({coins: {gp: "4d10"}})}],
	hoard: [hoard("Small hoard", 0, 4, {sp: "4d6*10", gp: "3d6*5"}, "1d2"), hoard("Large hoard", 5, null, {gp: "4d6*50"}, "1d3")],
	gems: [{type: 10, source: DM, table: ["River glass (green)", "Smooth amber (gold)"]}],
	artObjects: [{type: 25, source: DM, table: ["Carved boat of bone", "Silver bell without a clapper"]}],
	magicItems: ["arcana", "armaments", "implements", "relics"].flatMap(theme => ["common", "uncommon", "rare", "very rare", "legendary"].map(rarity => ({type: `${theme}.${rarity}`, source: DM, table: roll100({choose: {fromMatching: {rarity}}})}))),
};
/** How many magic items a group finds, for the loot generator: common to legendary. */
export const ITEMS_BY_LEVEL = {type: "table", caption: "Magic Items Awarded by Level", colLabels: ["Levels", "Common", "Uncommon", "Rare", "Very Rare", "Legendary"], rows: [["1\u20134", "3", "3", "1", "0", "0"], ["5\u201310", "3", "5", "3", "1", "0"], ["11\u201316", "2", "4", "5", "3", "1"], ["17\u201320", "0", "2", "4", "4", "2"]]};
