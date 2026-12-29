// Loads files of a homebrew repository: one file, or all partner content, each with the files that it depends on.
import {useState} from "react";
import {useT} from "../../i18n/index.js";
import {fetchRepo} from "./brew-index.js";

/** The source abbreviations that a file depends on (5etools `_meta.dependencies`). Throws for a text that is no JSON. */
function dependenciesOf (text) {
	const meta = JSON.parse(text)?._meta;
	return Object.values(meta?.dependencies || {}).flat().filter(s => typeof s === "string");
}

/**
 * The arguments are the ones of HomebrewBrowser, with `index` and `brews` of brew-index.js. `loadOne` loads one file and
 * `loadAll` a list of them. `loading` is the path of the file that loads now, `progress` is {done, total} of a list, and
 * `log` and `summary` have the lines that tell what happened.
 */
export function useBrewLoading ({repo, headers, index, brews, texts, installedSources, upload, finish}) {
	const t = useT();
	const [progress, setProgress] = useState(null);
	const [summary, setSummary] = useState([]);
	const [loading, setLoading] = useState(null);
	const [log, setLog] = useState([]);
	const note = line => setLog(l => [...l, line]);

	// Load a file and, first, the files it depends on.
	const load = async (brew, seen = new Set(), options = {}) => {
		if (seen.has(brew.path)) return;
		seen.add(brew.path);
		const text = await fetchRepo(repo, brew.path, {as: "text", headers});
		let deps;
		try {
			deps = dependenciesOf(text);
		} catch {
			throw new Error(t("brew.notJson"));
		}
		for (const abbr of deps) {
			if (installedSources.has(abbr.toLowerCase())) continue;
			const depPath = index.sources?.[abbr];
			const dep = depPath && brews.find(b => b.path === depPath);
			if (!dep) {
				note(t("brew.depMissing", {source: abbr}));
				continue;
			}
			note(t("brew.depLoading", {name: dep.title}));
			await load(dep, seen, options);
		}
		await upload(text, brew.title, options);
		note(t("brew.loadedOne", {name: brew.title}));
	};

	const loadOne = async brew => {
		setLoading(brew.path);
		setLog([]);
		try {
			await load(brew);
		} catch (e) {
			note(t("brew.loadFailed", {name: brew.title, message: e.message}));
		} finally {
			setLoading(null);
		}
	};

	// One file after the other. A file that fails does not stop the rest, but a limit of the server does: then every
	// further upload would fail too.
	const loadAll = async todo => {
		const seen = new Set();
		const failures = [];
		let done = 0;
		setSummary([]);
		setLog([]);
		for (const [i, brew] of todo.entries()) {
			setProgress({done: i, total: todo.length});
			setLoading(brew.path);
			try {
				await load(brew, seen, {more: true});
				done++;
			} catch (e) {
				failures.push(t("brew.loadFailed", {name: brew.title, message: e.message}));
				if (e.status === 429 || /too many homebrew/i.test(e.message)) {
					failures.push(texts.stopped(todo.length - i - 1));
					break;
				}
			}
		}
		setLoading(null);
		setProgress(null);
		setSummary([t("brew.partners.done", {done, total: todo.length}), ...failures]);
		finish?.();
	};
	return {loading, progress, summary, log, loadOne, loadAll, closeSummary: () => setSummary([])};
}
