// The tables of the free rules that the encounter planner needs, as the pages of a book in the 5etools format. The 2014
// free rules have no table for the difficulty of an encounter, and no free rules say how much treasure a group finds.
// The Open5e data lacks the budget and the steps of the experience points, so they stand here, from the SRD 5.2.

const STEPS = [0, 300, 900, 2700, 6500, 14000, 23000, 34000, 48000, 64000, 85000, 100000, 120000, 140000, 165000, 195000, 225000, 265000, 305000, 355000];
/** Experience points for each character: low, moderate and high difficulty for the levels 1 to 20. */
const BUDGET = [
	[50, 75, 100], [100, 150, 200], [150, 225, 400], [250, 375, 500], [500, 750, 1100], [600, 1000, 1400], [750, 1300, 1700], [1000, 1700, 2100],
	[1300, 2000, 2600], [1600, 2300, 3100],
	[1900, 2900, 4100], [2200, 3700, 4700], [2600, 4200, 5400], [2900, 4900, 6200], [3300, 5400, 7800], [3800, 6100, 9800], [4500, 7200, 11700],
	[5000, 8700, 14200], [5500, 10700, 17200], [6400, 13200, 22000],
];
const FRACTIONS = {"⅛": "1/8", "¼": "1/4", "½": "1/2"};

const text = number => number.toLocaleString("en-US");
const bookOf = (caption, colLabels, rows) => ({data: [{type: "section", name: caption, entries: [{type: "table", caption, colLabels, rows}]}]});

const advancement = () => bookOf(
	"Character Advancement", ["Level", "Experience Points", "Proficiency Bonus"],
	STEPS.map((xp, i) => [String(i + 1), text(xp), `+${2 + Math.floor(i / 4)}`])
);
const budget = () => bookOf("XP Budget per Character", ["Party's Level", "Low", "Moderate", "High"], BUDGET.map((row, i) => [String(i + 1), ...row.map(text)]));

function ratings (edition) {
	const {desc} = edition.rows("Rule").find(row => row.key === "srd_monsters_experience-points-by-cr");
	const rows = [...desc.matchAll(/^\|\s*([\d⅛¼½]+)\s*\|\s*([^|]*?)\s*\|/gm)].map(([, cr, xp]) => [FRACTIONS[cr] || cr, xp]);
	return bookOf("Experience Points by Challenge Rating", ["CR", "XP"], rows);
}

/** The books by the name of their file: {"book-xphb": {data}, ...}. `old` are the 2014 rules. */
export const tableBooks = old => ({"book-phb": advancement(), "book-xphb": advancement(), "book-xdmg": budget(), "book-xmm": ratings(old)});
