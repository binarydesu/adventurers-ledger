// Reads the free rules (SRD) from a copy of github.com/open5e/open5e-api. Its files have one row for each entry, with a
// key (`pk`) and `fields`. Rows of other files name an entry by its key in `parent`.
import fs from "node:fs/promises";
import path from "node:path";

const FOLDER = "data/v2/wizards-of-the-coast";

/** The two versions of the rules, with what differs between them. */
export const EDITIONS = {
	2014: {year: "2014", folder: "srd-2014", prefix: "srd_", player: "PHB", dm: "DMG", monsters: "MM", edition: "classic"},
	2024: {year: "2024", folder: "srd-2024", prefix: "srd-2024_", player: "XPHB", dm: "XDMG", monsters: "XMM", edition: "one"},
};

const ABILITY = /\b(strength|dexterity|constitution|intelligence|wisdom|charisma)(?= (?:saving throw|check|\())/g;
/** The same characters in all texts, and the names of the abilities as the rules write them. The app says "the DM". */
function clean (value) {
	if (typeof value !== "string") return value;
	return value.replace(/[’‘]/g, "'").replace(/[“”]/g, "\"").replace(/\u00a0/g, " ").replace(
		/\bsuch those\b/g, "such as those"
	).replace(/\bGM(?=s?\b)/g, "DM").replace(
		/\bGame Master\b/g, "Dungeon Master"
	).replace(
		ABILITY, name => name[0].toUpperCase() + name.slice(1)
	);
}
const cleanFields = fields => Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, clean(value)]));

/** Loads one version: {...edition, rows(file), children(file, key)}. A row is {key, ...fields}. */
export async function readEdition (root, year) {
	const edition = EDITIONS[year];
	const folder = path.join(root, FOLDER, edition.folder);
	const files = new Map();
	for (const file of await fs.readdir(folder)) {
		const rows = JSON.parse(await fs.readFile(path.join(folder, file), "utf8"));
		files.set(file.replace(/\.json$/, ""), rows.map(({pk, fields}) => ({...cleanFields(fields), key: String(pk)})));
	}
	return {
		...edition,
		rows: file => files.get(file) || [],
		children: (file, key) => (files.get(file) || []).filter(row => row.parent === key),
	};
}
