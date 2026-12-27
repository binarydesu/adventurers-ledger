// Two invented sidekick classes, one that fights and one that casts spells. The names and the texts are made up. Only the
// form of the sentences that the app reads counts, so each of them is there once.
const block = (className, source) => (name, level, ...entries) => ({name, source, className, classSource: source, level, entries: [`{@i level ${level} of the ${className}}`, ...entries]});
const ref = f => `${f.name}|${f.className}|${f.classSource}|${f.level}`;
const cls = (name, source, features, more = {}) => ({name, source, isSidekick: true, classFeatures: features.map(ref), ...more});
const GROW = "At 4th level and again at 6th and 9th level, the helper increases one ability score of your choice by 2, or the helper increases two ability scores of your choice by 1. No score can go above 20.";

/** {class, classFeature} for a source: the "Lantern Bearer", who fights, and has all kinds of choices but spells. */
export function sidekickData (source, {more = ""} = {}) {
	const name = `Lantern Bearer${more}`;
	const f = block(name, source);
	const features = [
		{...f("Who Can Join", 1), type: "inset", entries: ["The creature must like {@b lamps}."]},
		f("Lamp Lessons", 1, "The helper gains proficiency in one saving throw of your choice: Strength, Dexterity, or Wisdom.", "It also gains proficiency in two skills of your choice from the following list: {@skill Stealth}, {@skill Perception}, {@skill Animal Handling}, and {@skill Nature}."),
		f(`Way of Light${more}`, 1, "A helper has a habit. Choose one of the following habits:", {type: "list", style: "list-hang-notitle", items: [
			{type: "item", name: "Bright", entry: "The helper gains a +2 bonus to all attack rolls."}, {type: "item", name: "Dim", entry: "The helper hides its lamp as a reaction."},
		]}),
		f("Quick Wick", 2, "The helper lights a lamp as a bonus action.", "At 5th level, choose two more of the helper's skill proficiencies."),
		f("Trained Eye", 3, "Choose one of the helper's skill proficiencies. The bonus is doubled."),
		...[4, 6, 9].map(level => f("Growth", level, GROW)),
		f("Thick Coat", 7, "The helper's Armor Class increases by 1."),
		f("Favorite Trick", 8, "Choose one school of magic. The helper knows its smell."),
		f("Calm Mind", 10, "The helper gains proficiency in one of the following saving throws of your choice: Wisdom or Charisma."),
	];
	return {class: [cls(name, source, features)], classFeature: features};
}

/**
 * A class that casts spells, the "Moss Speaker". Its first feature has a table with the spell list and the ability of
 * each role. `classes` are the classes of the spell lists. Without `table`, the app cannot read the roles.
 */
export function casterData (source, {more = "", table = true, classes = ["Wizard", "Priest"]} = {}) {
	const f = block(`Moss Speaker${more}`, source);
	const rows = [[`Dry${more}`, `{@filter ${classes[0]}|spells|class=${classes[0]}}`, "Intelligence"], ["Wet", `{@filter ${classes.join(" and ")}|spells|class=${classes.join(";")}}`, "Wisdom"]];
	const features = [
		f("Spellcasting", 1, "The moss whispers. Take one of the paths in the table.", {type: "table", colLabels: ["Path", "Spells of", "Ability"], rows: table ? rows : [["Dry", "of the stones", "Mud"]]}, {type: "entries", name: "First Words", entries: [
			"The helper can start with these:", {type: "list", items: [{type: "item", name: `Dry${more}:`, entry: "{@spell bolt|tst}, {@spell spark|tst}"}, {type: "item", name: "Wet:", entry: "{@spell mend wounds|tst}, {@spell chill|tst}, {@spell glimmer|tst}, {@spell no such spell}"}, "It learns more later."]},
		]}),
		f("Damp Words", 2, "The helper adds its spellcasting ability modifier to the damage of its cantrips."),
	];
	const levels = 5;
	return {class: [cls(`Moss Speaker${more}`, source, features, {
		casterProgression: "artificer", cantripProgression: [1, 1, 2, 2, 2], spellsKnownProgression: [1, 2, 3, 3, 4],
		classTableGroups: [{colLabels: ["Moss"], rows: Array(levels).fill([1])}, {title: "Slots", colLabels: ["{@filter 1st|spells|level=1}", "{@filter 2nd|spells|level=2}"], rows: [[2, 0], [2, 0], [3, 0], [3, 0], [4, 2]]}],
	})], classFeature: features};
}
export const casterKey = source => `moss speaker|${source}`.toLowerCase();
export const sidekickKey = (source, more = "") => `lantern bearer${more}|${source}`.toLowerCase();
