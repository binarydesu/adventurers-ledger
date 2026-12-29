import {useRef, useState} from "react";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {downloadBackup, previewRestore, applyRestore} from "../../lib/backup.js";
import {Modal} from "../ui.jsx";

const LEFT_OUT = {homebrew: "backup.leftOut.homebrew", roll: "backup.leftOut.roll"};
const KINDS = [
	["characters", "backup.row.characters"], ["parties", "backup.row.parties"], ["homebrew", "backup.row.homebrew"], ["npcs", "backup.row.npcs"],
	["rollTables", "backup.row.rollTables"]
];

/** What the checked file would change, with the button to restore it. */
function Summary ({summary: s, busy, blocked, onRestore, onCancel}) {
	const t = useT();
	return <div aria-live="polite">
		<h4 className="section-title">{t("backup.summary.title", {
			date: new Date(s.bundle.createdAt).toLocaleString(), version: s.bundle.appVersion
		})}</h4>
		{s.newAdmins.length ? <div className="alert alert-warning" role="alert">
			<b>{t("backup.newAdmins", {n: s.newAdmins.length, names: s.newAdmins.join(", ")})}</b>
		</div> : null}
		{blocked ? <div className="alert alert-danger" role="alert">
			<b>{t("backup.conflicts")}</b>
			<ul className="list-plain">{s.conflicts.map((c, i) => <li key={i}>{c.message}</li>)}</ul>
		</div> : null}
		<table className="table backup-table">
			<thead>
				<tr>
					<th scope="col" />
					<th scope="col">{t("backup.col.inFile")}</th>
					<th scope="col">{t("backup.col.new")}</th>
					<th scope="col">{t("backup.col.replaced")}</th>
					<th scope="col">{t("backup.col.same")}</th>
				</tr>
			</thead>
			<tbody>{KINDS.map(([k, label]) => <tr key={k}>
				<th scope="row">{t(label)}</th>
				<td>{s[k].inBundle}</td><td>{s[k].added}</td><td>{s[k].overwritten.length}</td><td>{s[k].identical}</td>
			</tr>)}</tbody>
		</table>
		<p className="small mt">{t("backup.accounts", {
			n: s.users.inBundle, same: s.users.unchanged, mapped: s.users.mapped.length, added: s.users.added.length
		})}</p>
		{s.users.added.length ? <ul className="list-plain small">{s.users.added.map(u => <li key={u.username}>
			{u.username}{" "}
			<span className="muted">({u.role}{u.hasPassword ? "" : `, ${t("backup.noPassword")}`})</span>
		</li>)}</ul> : null}
		{s.users.mapped.length ? <p className="small muted">{t("backup.mapped", {names: s.users.mapped.map(m => m.local).join(", ")})}</p> : null}
		{KINDS.some(([k]) => s[k].overwritten.length) ? <details className="small">
			<summary>{t("backup.replacedList")}</summary>
			<ul className="list-plain">{KINDS.flatMap(([k, label]) => s[k].overwritten.slice(0, 50).map(o => <li key={`${k}${o.id}`}>
				{t(label)}
				: {o.name || o.id}
			</li>))}</ul>
		</details> : null}
		{s.contentPolicy.changed ? <p className="small">{t("backup.policyChanges")}</p> : null}
		{s.leftOut.length ? <div className="alert alert-warning">
			<b>{t("backup.leftOut")}</b>
			<ul className="list-plain">{s.leftOut.map((x, i) => <li key={i}>{t(LEFT_OUT[x.kind], {name: x.name})}</li>)}</ul>
		</div> : null}
		{s.stays.length ? <div className="small">
			<p>{t("backup.stays")}</p>
			<ul className="list-plain">{s.stays.map((x, i) => <li key={i}>{t("backup.stays.row", x)}</li>)}</ul>
		</div> : null}
		{s.repairs ? <p className="small muted">{t("backup.repairs", {n: s.repairs})}</p> : null}
		<div className="row mt">
			<button type="button" className="btn btn-danger" disabled={busy || blocked}
				onClick={onRestore}>{t("backup.restoreNow")}</button>
			<button type="button" className="btn" disabled={busy} onClick={onCancel}>{t("common.cancel")}</button>
		</div>
	</div>;
}

/** Admin page: download a backup, check a backup file, and restore it after a confirmation. */
export function BackupPanel ({onRestored}) {
	const t = useT();
	const {toast} = useApp();
	const [passwords, setPasswords] = useState(false);
	const [busy, setBusy] = useState(false);
	const [file, setFile] = useState(null);
	const [plan, setPlan] = useState(null);
	const [error, setError] = useState(null);
	const [askConfirm, setAskConfirm] = useState(false);
	const [done, setDone] = useState(null);
	const input = useRef(null);

	const reset = () => {
		setFile(null);
		setPlan(null);
		setError(null);
		setAskConfirm(false);
		if (input.current) input.current.value = "";
	};

	const download = async () => {
		setBusy(true);
		try {
			await downloadBackup(passwords);
			toast(t("backup.downloaded"), "success");
		} catch (e) {
			toast(e.message, "error");
		} finally {
			setBusy(false);
		}
	};

	const pick = async f => {
		reset();
		setDone(null);
		if (!f) return;
		setFile(f);
		setBusy(true);
		try {
			setPlan(await previewRestore(f));
		} catch (e) {
			setError(e.message);
		} finally {
			setBusy(false);
		}
	};

	const restore = async () => {
		setAskConfirm(false);
		setBusy(true);
		try {
			const res = await applyRestore(file, plan.confirm);
			setDone(res.preRestore);
			reset();
			onRestored?.();
		} catch (e) {
			setError(e.message);
		} finally {
			setBusy(false);
		}
	};

	const s = plan?.summary;
	const blocked = Boolean(s?.conflicts.length);
	return <div className="panel">
		<div className="panel__head"><h2 className="panel__title">{t("backup.title")}</h2></div>
		<div className="panel__body">
			<p className="small">{t("backup.intro")}</p>
			<div className="row mb wrap">
				<button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={download}>{t("backup.download")}</button>
				<label className="row small">
					<input type="checkbox" checked={passwords} onChange={e => setPasswords(e.target.checked)} />
					{t("backup.passwords")}
				</label>
			</div>
			<p className="small muted">{t(passwords ? "backup.passwordsOn" : "backup.passwordsOff")}</p>

			<h3 className="section-title mt">{t("backup.restoreTitle")}</h3>
			<p className="small">{t("backup.restoreHint")}</p>
			{done ? <div className="alert alert-success">{t("backup.done", {file: done})}</div> : null}
			<div className="field">
				<label htmlFor="backup-file">{t("backup.pickFile")}</label>
				<input id="backup-file" ref={input} type="file" accept=".gz,application/gzip" disabled={busy}
					onChange={e => pick(e.target.files?.[0] || null)} />
			</div>
			{busy && file ? <p className="small muted">{t("backup.checking")}</p> : null}
			{error ? <div className="alert alert-danger" role="alert">{error}</div> : null}
			{s ? <Summary summary={s} busy={busy} blocked={blocked} onRestore={() => setAskConfirm(true)} onCancel={reset} /> : null}
		</div>
		{askConfirm && s ? <Modal title={t("backup.confirmTitle")} onClose={() => setAskConfirm(false)} footer={<>
			<button className="btn" onClick={() => setAskConfirm(false)}>{t("common.cancel")}</button>
			<button className="btn btn-danger" onClick={restore}>{t("backup.restoreNow")}</button>
		</>}>
			<p>{t("backup.confirmText", {
				c: s.characters.added + s.characters.overwritten.length, p: s.parties.added + s.parties.overwritten.length,
				h: s.homebrew.added + s.homebrew.overwritten.length, n: s.npcs.added + s.npcs.overwritten.length,
				r: s.rollTables.added + s.rollTables.overwritten.length, u: s.users.added.length
			})}</p>
			{s.newAdmins.length ? <p><b>{t("backup.newAdmins", {n: s.newAdmins.length, names: s.newAdmins.join(", ")})}</b></p> : null}
		</Modal> : null}
	</div>;
}
