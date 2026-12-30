// Loads files of a homebrew repository: one file, or all partner content, each with the files that it needs.
import {useMemo, useState} from "react";
import {useT} from "../../i18n/index.js";
import {useApp} from "../../lib/app.jsx";
import {SOURCE_NAMES} from "@shared/source-names.js";
import {fetchRepo} from "./brew-index.js";
import {isLimit, loadWithNeeds} from "./brew-needs.js";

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
	const {idx} = useApp();
	const official = useMemo(() => new Set([...Object.keys(SOURCE_NAMES), ...(idx?.sources || []).filter(s => !s.homebrew).map(s => s.id)]
		.map(id => id.toLowerCase())), [idx]);

	// The files that a file needs load with it. An official source is no file of the repository.
	const has = source => {
		const id = source.toLowerCase();
		return installedSources.has(id) || official.has(id);
	};
	const find = source => {
		const path = index.sources?.[source];
		return path && brews.find(b => b.path === path);
	};
	const read = async path => {
		const text = await fetchRepo(repo, path, {as: "text", headers});
		try {
			JSON.parse(text);
		} catch {
			throw new Error(t("brew.notJson"));
		}
		return text;
	};
	const failedLine = (brew, e) => t("brew.loadFailed", {name: brew.title, message: e.message});
	const load = (brew, {seen, options, onFailed}) => loadWithNeeds(brew, {
		read, find, has, onFailed,
		upload: (text, title) => upload(text, title, options),
		onNeed: need => note(t("brew.depLoading", {name: need.title})),
		onMissing: source => note(t("brew.depMissing", {source})),
		onLoaded: loaded => note(t("brew.loadedOne", {name: loaded.title})),
	}, seen);

	const loadOne = async brew => {
		setLoading(brew.path);
		setLog([]);
		try {
			await load(brew, {onFailed: (need, e) => note(failedLine(need, e))});
		} catch (e) {
			note(failedLine(brew, e));
		} finally {
			setLoading(null);
		}
	};

	// One file after the other. A file that fails does not stop the rest, but a limit of the server does: then every
	// further upload would fail too.
	const loadAll = async todo => {
		const seen = new Set();
		const failures = new Set(); // a needed file can fail again as a file of the list
		const fail = (brew, e) => failures.add(failedLine(brew, e));
		let done = 0;
		setSummary([]);
		setLog([]);
		for (const [i, brew] of todo.entries()) {
			setProgress({done: i, total: todo.length});
			setLoading(brew.path);
			try {
				await load(brew, {seen, options: {more: true}, onFailed: fail});
				done++;
			} catch (e) {
				fail(brew, e);
				if (isLimit(e)) {
					failures.add(texts.stopped(todo.length - i - 1));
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
