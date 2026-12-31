// The homebrew files of a folder, in the form that `buildCompendium` takes.
import fs from "node:fs/promises";
import path from "node:path";

/** Reads all files (.json) of a folder and of the folders in it, always in the same order. Without a folder, it gives an empty list. */
export async function readHomebrew (folder) {
	const files = folder ? (await fs.readdir(folder, {recursive: true})).filter(name => name.endsWith(".json")).sort() : [];
	return Promise.all(files.map(async (name, i) => ({id: `b${i}`, name, data: JSON.parse(await fs.readFile(path.join(folder, name), "utf8"))})));
}
