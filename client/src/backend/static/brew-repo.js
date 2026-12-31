// Homebrew by its source abbreviations, from a repository in the format of the 5etools homebrew repository.
import {fetchRepo} from "../../components/sources/brew-index.js";
import {isLimit, loadWithNeeds} from "../../components/sources/brew-needs.js";

const INDEX = "_generated/index-sources.json";
const titleOf = path => path.split("/").pop().replace(/\.json$/i, "");

/**
 * Load the files of `sources` with the files that they need. `installed()` gives the abbreviations that are there, in lower
 * case, and `add(text, name)` stores a file. Gives the abbreviations that are still missing.
 */
export async function loadFromRepo (sources, {repo, installed, add, read = fetchRepo}) {
	let index;
	try {
		index = new Map(Object.entries(await read(repo, INDEX)).map(([source, path]) => [source.toLowerCase(), path]));
	} catch {
		return sources;
	}
	let have = await installed();
	const find = source => {
		const path = index.get(source.toLowerCase());
		return typeof path === "string" ? {path, title: titleOf(path)} : null;
	};
	const ctx = {
		find, has: source => have.has(source.toLowerCase()), read: path => read(repo, path, {as: "text"}),
		upload: async (text, title) => {
			await add(text, title);
			have = await installed();
		},
		onNeed () {}, onMissing () {}, onFailed () {}, onLoaded () {},
	};
	for (const source of sources) {
		const brew = ctx.has(source) ? null : find(source);
		try {
			if (brew) await loadWithNeeds(brew, ctx);
		} catch (e) {
			if (isLimit(e)) break;
		}
	}
	return sources.filter(source => !have.has(source.toLowerCase()));
}
