// The rules data of the demo of the hosted edition: the free rules for the 2014 and the 2024 version (SRD 5.1 and SRD
// 5.2, CC BY 4.0) from client/demo/srd, and a few invented lists. The form is the one of a 5etools copy, with the same names
// and the same sources, so a character from the demo works with the full data. A script writes client/demo/srd, see
// scripts/srd/build.mjs. No other content of a book belongs here.
import fs from "node:fs";
import {fileURLToPath} from "node:url";
import {ITEMS_BY_LEVEL, LIFE, LOOT, NAMES} from "./extras.mjs";

const FOLDER = fileURLToPath(new URL("srd/", import.meta.url));

/** The sources have the ids of the 5etools data. The names say what the demo really has. */
const book = (id, name, published) => ({id, name, group: "core", published});
const BOOKS = [
	book("XPHB", "Free rules 2024: characters", "2024-09-17"), book("XDMG", "Free rules 2024: magic items", "2024-11-12"), book("XMM", "Free rules 2024: monsters", "2025-02-18"),
	book("PHB", "Free rules 2014: characters", "2014-08-19"), book("DMG", "Free rules 2014: magic items", "2014-12-09"), book("MM", "Free rules 2014: monsters", "2014-09-30"),
];

/** All files: {"class/index.json": {...}, ...}, as in the folder "data" of a 5etools copy. */
export function demoRules () {
	const names = fs.readdirSync(FOLDER, {recursive: true}).map(name => name.replace(/\\/g, "/")).filter(name => name.endsWith(".json")).sort();
	const files = Object.fromEntries(names.map(name => [name, JSON.parse(fs.readFileSync(`${FOLDER}${name}`, "utf8"))]));
	files["book/book-xdmg.json"].data.push({type: "section", name: "Treasure", entries: [ITEMS_BY_LEVEL]});
	return {...files, "books.json": {book: BOOKS}, "adventures.json": {adventure: []}, "names.json": NAMES, "life.json": LIFE, "loot.json": LOOT};
}
