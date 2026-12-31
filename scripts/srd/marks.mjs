// Puts the marks of the 5etools format into plain text: dice, difficulty classes, conditions and spells. The app makes
// links and buttons from them, and it finds the rolls of an entry with them.

const CONDITIONS = [
	"blinded", "charmed", "deafened", "frightened", "grappled", "incapacitated", "invisible", "paralyzed", "petrified", "poisoned", "prone",
	"restrained", "stunned", "unconscious",
];
const DIE = /(?<![\w@|{])(\d*d(?:4|6|8|10|12|20|100)(?:\s*[+×x−-]\s*\d+)?)(?![\w|}])/g;
/** What stands between the dice and the word "damage": "8d6 fire damage". */
const DAMAGE_AFTER = /^\)?\s*(?:extra |additional )?(?:(?:[A-Za-z]+(?:,? (?:or|and) [A-Za-z]+)?|\{\{\w+\}\}) )?damage\b/i;

const lower = text => text.toLowerCase();
const dash = text => text.replace(/−/g, "-");

/** Changes the text between the marks that are already there. */
const betweenMarks = (text, change) => text.split(/(\{@[^{}]*\})/).map((part, i) => (i % 2 ? part : change(part))).join("");

function markDice (text) {
	const isDamage = /\bdamage increases (?:by|to)\b/i.test(text);
	return text.replace(DIE, (die, _, at) => {
		const after = text.slice(at + die.length);
		return `{@${isDamage || DAMAGE_AFTER.test(after) ? "damage" : "dice"} ${dash(die)}}`;
	});
}

/**
 * Makes the function that marks a text. `spells` are the names of the spells. The 2024 rules write a condition as "the
 * Prone condition", and the 2014 rules write "prone".
 */
export function makeMarks ({year, player}, spells) {
	const known = new Map(spells.map(name => [lower(name), name]));
	const isNew = year === "2024";
	const spellMark = name => `{@spell ${isNew ? known.get(lower(name)) : lower(name)}|${player}}`;
	// A name of one word, such as "light" or "Shield", is a word of the language too. Only the italics of the source show it.
	const long = spells.filter(name => name.includes(" ")).sort((a, b) => b.length - a.length);
	const longNames = new RegExp(`(?<![\\w@|{])(${long.map(n => (isNew ? n : lower(n))).join("|").replace(/[()]/g, "\\$&")})(?![\\w|}])`, "g");
	const conditions = new RegExp(`(?<![\\w@|{])(${CONDITIONS.map(c => (isNew ? c[0].toUpperCase() + c.slice(1) : c)).join("|")})(?![\\w|}])`, "g");
	const italics = /(?<!\*)\*([^*]+)\*(?!\*)|(?<![\w_])_([^_]+)_(?![\w_])/g;

	const markText = text => {
		const steps = [
			// Bold and in italics at once counts as bold.
			part => part.replace(/\*\*_([^*_]+)_\*\*|\*\*\*([^*]+)\*\*\*/g, (_, a, b) => `**${a || b}**`),
			part => part.replace(italics, (_, a, b) => {
				const inner = (a || b).trim();
				return known.has(lower(inner)) ? spellMark(inner) : `{@i ${inner}}`;
			}),
			part => part.replace(longNames, spellMark),
			part => part.replace(conditions, name => `{@condition ${name}|${player}}`),
			part => part.replace(/\bDC (\d+)\b/g, "{@dc $1}"),
			part => part.replace(/\*\*([^*]+)\*\*/g, "{@b $1}"),
			markDice,
		];
		return steps.reduce((out, step) => betweenMarks(out, step), text);
	};

	/** The same entries with marks in each text. Names of entries and of tables stay plain. */
	return function mark (value) {
		if (typeof value === "string") return markText(value);
		if (Array.isArray(value)) return value.map(mark);
		if (!value || typeof value !== "object") return value;
		const plain = new Set(["type", "name", "caption", "style", "colLabels"]);
		return Object.fromEntries(Object.entries(value).map(([key, v]) => [key, plain.has(key) ? v : mark(v)]));
	};
}
