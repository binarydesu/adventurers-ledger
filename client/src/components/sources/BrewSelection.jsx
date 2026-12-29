// Search and selection for a list of homebrew files. The server page and the page "Game data" of the hosted edition use it.
import {useState} from "react";
import {useT} from "../../i18n/index.js";
import {Modal} from "../ui.jsx";

/**
 * What the search shows and what the user selected. `textOf(file)` is what the search reads, and `mayPick(file)` tells
 * which files the user can change.
 */
export function useBrewSelection (list, textOf, mayPick = () => true) {
	const [search, setSearch] = useState("");
	const [picked, setPicked] = useState(() => new Set());
	const needle = search.trim().toLowerCase();
	const shown = needle ? list.filter(b => textOf(b).toLowerCase().includes(needle)) : list;
	const shownOwn = shown.filter(mayPick);
	// A file that is gone from the list is gone from the selection too.
	const selected = list.filter(b => mayPick(b) && picked.has(b.id));
	return {
		search, setSearch, needle, shown, shownOwn, selected,
		selectable: list.some(mayPick),
		hidden: selected.filter(b => !shown.includes(b)).length,
		allShown: shownOwn.length > 0 && shownOwn.every(b => picked.has(b.id)),
		someShown: shownOwn.some(b => picked.has(b.id)),
		has: b => picked.has(b.id),
		clear: () => setPicked(new Set()),
		pick: (ids, on) => setPicked(before => {
			const next = new Set(before);
			for (const id of ids) {
				if (on) next.add(id);
				else next.delete(id);
			}
			return next;
		}),
	};
}

export function BrewSearch ({selection}) {
	const t = useT();
	return <input type="search" className="brew-search" placeholder={t("brew.search")} aria-label={t("brew.search")} value={selection.search}
		onChange={e => selection.setSearch(e.target.value)} />;
}

/** The box for all shown files, the count, and the buttons for the selected files (`children`). */
export function BrewBar ({selection, busy, children}) {
	const t = useT();
	const {needle, shownOwn, selected, hidden, allShown, someShown, pick, clear} = selection;
	return <div className="brew-bar" role="group" aria-label={t("brew.selection")}>
		<label className="brew-check">
			<input type="checkbox" checked={allShown} disabled={busy || !shownOwn.length}
				ref={el => {
					if (el) el.indeterminate = someShown && !allShown;
				}}
				onChange={() => pick(shownOwn.map(b => b.id), !allShown)} />
			<span>{t(needle ? "brew.selectShown" : "brew.selectAll", {n: shownOwn.length})}</span>
		</label>
		<span className="brew-bar__count small">
			<span role="status">{hidden ? t("brew.selectedHidden", {n: selected.length, hidden}) : t("brew.selected", {n: selected.length})}</span>
			{selected.length ? <button type="button" className="btn btn-sm btn-link" onClick={clear}>{t("brew.clearSelection")}</button> : null}
		</span>
		<span className="brew-bar__actions">{children}</span>
	</div>;
}

/** The question before files go. It names all of them, also the ones that the search does not show. */
export function DeleteBrews ({files, idsOf, text, onNo, onYes}) {
	const t = useT();
	return <Modal title={t("brew.delete.title")} onClose={onNo} footer={<>
		<button className="btn" onClick={onNo}>{t("common.cancel")}</button>
		<button className="btn btn-danger" onClick={onYes}>{t("brew.delete.button", {n: files.length})}</button>
	</>}>
		<p>{text}</p>
		<ul className="brew-delete-list">{files.map(b => <li key={b.id}><b>{b.name}</b> <span className="small muted">{idsOf(b)}</span></li>)}</ul>
	</Modal>;
}
