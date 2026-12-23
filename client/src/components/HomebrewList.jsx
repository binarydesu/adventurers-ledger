// The homebrew files on the server. Each file has its own buttons. Selected files can also be deleted,
// switched off or switched on in one step.
import {useEffect, useState} from "react";
import {post, put, del} from "../lib/api.js";
import {useApp} from "../lib/app.jsx";
import {useT} from "../i18n/index.js";
import {Confirm, Icon, IconButton, Modal} from "./ui.jsx";
import {FindingsDialog} from "./Findings.jsx";

/** Height of the page menu, which sticks to the top of the window. It can take two lines. */
function useMenuHeight () {
	const [height, setHeight] = useState(0);
	useEffect(() => {
		const menu = document.querySelector(".page__nav");
		if (!menu) return;
		const watch = new ResizeObserver(() => setHeight(menu.offsetHeight));
		watch.observe(menu);
		return () => watch.disconnect();
	}, []);
	return height;
}

const searchText = b => [b.name, b.uploadedBy, ...b.sources.flatMap(s => [s.json, s.abbreviation, s.full])].join("\n").toLowerCase();
const sourceIds = b => b.sources.map(s => s.json).join(", ");

export function HomebrewList ({list, isAdmin, reload}) {
	const t = useT();
	const {toast, loadData} = useApp();
	const menuHeight = useMenuHeight();
	const [search, setSearch] = useState("");
	const [picked, setPicked] = useState(() => new Set());
	const [askMany, setAskMany] = useState(null);
	const [askOne, setAskOne] = useState(null);
	const [showFindings, setShowFindings] = useState(null);
	const [failed, setFailed] = useState([]);
	const [busy, setBusy] = useState(false);

	const mayManage = b => b.mine || isAdmin;
	const needle = search.trim().toLowerCase();
	const shown = needle ? list.filter(b => searchText(b).includes(needle)) : list;
	const selectable = list.some(mayManage);
	const shownOwn = shown.filter(mayManage);
	// A file that is gone from the list is gone from the selection too.
	const selected = list.filter(b => mayManage(b) && picked.has(b.id));
	const hidden = selected.filter(b => !shown.includes(b)).length;
	const allShown = shownOwn.length > 0 && shownOwn.every(b => picked.has(b.id));
	const someShown = shownOwn.some(b => picked.has(b.id));
	const canSwitch = off => selected.some(b => !b.quarantined && Boolean(b.disabled) !== off);

	const pick = (ids, on) => setPicked(before => {
		const next = new Set(before);
		for (const id of ids) {
			if (on) next.add(id);
			else next.delete(id);
		}
		return next;
	});
	const refresh = () => reload().catch(e => toast(e.message, "error"));

	/** Delete, switch off or switch on several files with one request. */
	const changeMany = async (action, files) => {
		// As with the button of a row, a file in quarantine cannot be switched.
		const quarantined = action === "delete" ? [] : files.filter(b => b.quarantined);
		const sent = files.filter(b => !quarantined.includes(b));
		setBusy(true);
		setFailed([]);
		try {
			const res = await post("/api/homebrew/bulk", {action, ids: sent.map(b => b.id)});
			// The server knows no name for a file that is gone, but this list still has it.
			const names = new Map(sent.map(b => [b.id, b.name]));
			setFailed([...res.failed.map(f => ({...f, name: f.name || names.get(f.id)})), ...quarantined.map(b => ({id: b.id, name: b.name, reason: "quarantined"}))]);
			// Files that are done leave the selection. The others stay selected.
			pick(res.done, false);
			if (res.done.length) {
				toast(t(`brew.done.${action}`, {n: res.done.length}), "success");
				setTimeout(loadData, 1500);
			}
		} catch (e) {
			toast(e.message, "error");
		}
		await refresh();
		setBusy(false);
	};

	// An empty list keeps the rest of the page: a failure of the last action must stay in sight.
	return <div>
		{list.length ? <input type="search" className="brew-search" placeholder={t("brew.search")} aria-label={t("brew.search")} value={search} onChange={e => setSearch(e.target.value)} /> : null}
		{selectable || failed.length ? <div className="brew-sticky" style={{top: menuHeight}}>
			{selectable ? <div className="brew-bar" role="group" aria-label={t("brew.selection")}>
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
					{selected.length ? <button type="button" className="btn btn-sm btn-link" onClick={() => setPicked(new Set())}>{t("brew.clearSelection")}</button> : null}
				</span>
				<span className="brew-bar__actions">
					<button type="button" className="btn btn-sm" disabled={busy || !canSwitch(false)} onClick={() => changeMany("enable", selected)}><Icon name="eye" size={14} /> {t("brew.switchOn")}</button>
					<button type="button" className="btn btn-sm" disabled={busy || !canSwitch(true)} onClick={() => changeMany("disable", selected)}><Icon name="eyeoff" size={14} /> {t("brew.switchOff")}</button>
					<button type="button" className="btn btn-sm btn-danger" disabled={busy || !selected.length} onClick={() => setAskMany(selected)}><Icon name="trash" size={14} /> {t("common.delete")}</button>
				</span>
			</div> : null}
			{failed.length ? <div className="alert alert-warning brew-failed" role="alert">
				<div className="brew-failed__head"><b>{t("brew.failed.title")}</b><button type="button" className="plain-btn" aria-label={t("common.close")} onClick={() => setFailed([])}>{"✕"}</button></div>
				<ul>{failed.map(f => <li key={f.id}>{t("brew.failed.line", {name: f.name || f.id, reason: t(`brew.failed.${f.reason}`)})}</li>)}</ul>
			</div> : null}
		</div> : null}
		{shown.length ? <table className={selectable ? "table brew-table brew-table--select" : "table brew-table"}><tbody>{shown.map(b => {
			const own = mayManage(b);
			const boxId = `brew-${b.id}`;
			return <tr key={b.id} className={[b.disabled ? "row--off" : "", own && picked.has(b.id) ? "selected" : ""].join(" ").trim() || undefined}>
				{selectable ? <td className="brew-cell-check">{own ? <label className="brew-check">
					<input type="checkbox" id={boxId} aria-label={t("brew.selectOne", {name: b.name})} checked={picked.has(b.id)} disabled={busy} onChange={e => pick([b.id], e.target.checked)} />
				</label> : null}</td> : null}
				<td className="brew-cell-main">
					{own ? <label className="brew-name" htmlFor={boxId}><b>{b.name}</b></label> : <span className="brew-name"><b>{b.name}</b></span>}
					{b.disabled ? <span className="tag tag-off">{t("brew.off")}</span> : null}
					<div className="small muted">{sourceIds(b)}</div>
					{b.disabled ? <div className="small muted">{t("brew.offHint")}</div> : null}
					{b.quarantined ? <div className="small text-danger">{t("brew.quarantined")} <span className="muted">({b.quarantined.reason})</span></div> : null}
					{own && b.findings ? <div><button type="button" className="btn btn-sm btn-link brew-findings" onClick={() => setShowFindings(b)}>{b.findings === 1 ? t("finding.one") : t("finding.count", {n: b.findings})}</button></div> : null}
				</td>
				<td className="brew-cell-count small">{t("brew.entries", {count: b.count})}</td>
				<td className="brew-cell-by small muted">{t("brew.by", {user: b.uploadedBy})}</td>
				<td className="brew-cell-actions">
					<span className="icon-row">
						{b.quarantined && isAdmin ? <IconButton icon="unlock" label={t("brew.release")} onClick={async () => {
							await post(`/api/homebrew/${b.id}/release`).catch(e => toast(e.message, "error"));
							await refresh();
							setTimeout(loadData, 3000);
						}} /> : null}
						{own && !b.quarantined ? <IconButton icon={b.disabled ? "eye" : "eyeoff"} label={b.disabled ? t("brew.switchOn") : t("brew.switchOff")} onClick={async () => {
							await put(`/api/homebrew/${b.id}`, {enabled: Boolean(b.disabled)}).catch(e => toast(e.message, "error"));
							await refresh();
							setTimeout(loadData, 1500);
						}} /> : null}
						{own ? <IconButton icon="trash" variant="danger" label={t("common.delete")} onClick={() => setAskOne(b)} /> : null}
					</span>
				</td>
			</tr>;
		})}</tbody></table> : <p className="muted mt">{list.length ? t("brew.noMatch") : t("brew.empty")}</p>}
		{showFindings ? <FindingsDialog title={t("finding.title", {name: showFindings.name})} url={`/api/homebrew/${showFindings.id}/findings`} onClose={() => setShowFindings(null)} /> : null}
		{askOne ? <Confirm message={t("common.confirmDelete", {name: askOne.name})} onNo={() => setAskOne(null)} onYes={async () => {
			const b = askOne;
			setAskOne(null);
			await del(`/api/homebrew/${b.id}`).catch(e => toast(e.message, "error"));
			await refresh();
			setTimeout(loadData, 1500);
		}} /> : null}
		{askMany ? <Modal title={t("brew.delete.title")} onClose={() => setAskMany(null)} footer={<>
			<button className="btn" onClick={() => setAskMany(null)}>{t("common.cancel")}</button>
			<button className="btn btn-danger" onClick={() => {
				const files = askMany;
				setAskMany(null);
				changeMany("delete", files);
			}}>{t("brew.delete.button", {n: askMany.length})}</button>
		</>}>
			<p>{t("brew.delete.confirm")}</p>
			<ul className="brew-delete-list">{askMany.map(b => <li key={b.id}><b>{b.name}</b> <span className="small muted">{sourceIds(b)}</span></li>)}</ul>
		</Modal> : null}
	</div>;
}
