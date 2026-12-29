// What the data check found: parts of the 5etools data or of a homebrew file that the app cannot read or apply.
// The admin and the uploader see it per file, and a player sees the part that belongs to their character.
import {useEffect, useState} from "react";
import {get, storage} from "../../lib/api.js";
import {useT} from "../../i18n/index.js";
import {Modal, Spinner} from "../ui.jsx";

/** The text of one finding {code, field, value}. A field without a name of its own shows its name in the data. */
export function findingText (t, {code, field, value}) {
	const name = t(`finding.name.${field}`, {fallback: field});
	return t(value ? `finding.${code}.value` : `finding.${code}`, {field: name, value, fallback: t(`finding.${code}`, {field: name, value: ""})});
}

/** The text of a warning of the rules engine. A finding of the data check needs its own words, and so does a score from an item. */
export function warningText (t, {key, params}) {
	if (key === "warn.data") return t(key, {name: params.name, text: findingText(t, params)});
	return key === "warn.featPrereq" && params.item ? t("warn.featPrereq.item", params) : t(key, params);
}

/** What the app could not apply to this character. The starting equipment is only a question of the builder. */
const notApplied = warnings => warnings.filter(w => w.key === "warn.data" && w.params.field !== "startingEquipment");

/** The rows by the name of their entry, at most `max` names. */
function NotAppliedList ({rows, max = Infinity, t}) {
	const names = [...new Set(rows.map(w => w.params.name))].slice(0, max);
	return <ul className="findings">{names.map(name => <li key={name}>
		<b>{name}</b>
		{rows.filter(w => w.params.name === name).map((w, i) => <span key={i} className="small">{findingText(t, w.params)}</span>)}
	</li>)}</ul>;
}

export function NotAppliedPanel ({warnings, t}) {
	const rows = notApplied(warnings);
	if (!rows.length) return null;
	return <div className="panel" data-testid="not-applied">
		<div className="panel__head"><h3 className="panel__title">{t("finding.sheet.title")}</h3></div>
		<div className="panel__body">
			<p className="small muted">{t("finding.sheet.hint")}</p>
			<NotAppliedList rows={rows} t={t} />
		</div>
	</div>;
}

const BANNER_NAMES = 5;
const seenKey = id => `ledger.notApplied.${id}`;
/** A short mark of the rows. Another mark brings the banner back. */
const markOf = rows => String(rows.map(w => JSON.stringify([w.params.name, w.params.code, w.params.field, w.params.value])).sort().join()
	.split("").reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) | 0, 7));

/** The same above the sheet, until the player confirms it. It comes back when the character gets another such part. */
export function NotAppliedBanner ({id, warnings}) {
	const t = useT();
	const rows = notApplied(warnings);
	const mark = markOf(rows);
	const [seen, setSeen] = useState(() => storage.get(seenKey(id)));
	if (!rows.length || seen === mark) return null;
	return <section className="alert alert-warning not-applied no-print" role="status" data-testid="not-applied-banner" aria-label={t("finding.banner.title")}>
		<h3 className="not-applied__title">{t("finding.banner.title")}</h3>
		<p>{t("finding.sheet.hint")}</p>
		<NotAppliedList rows={rows} max={BANNER_NAMES} t={t} />
		<div className="row"><button type="button" className="btn btn-primary" onClick={() => {
			storage.set(seenKey(id), mark);
			setSeen(mark);
		}}>{t("finding.banner.ok")}</button><span className="grow small">{t("finding.banner.more")}</span></div>
	</section>;
}

/** The findings of one homebrew file or of the 5etools data. `url` is the address of the list. */
export function FindingsDialog ({title, url, onClose}) {
	const t = useT();
	const [found, setFound] = useState(null);
	const [error, setError] = useState(null);
	useEffect(() => {
		get(url).then(setFound, e => setError(e.message));
	}, [url]);
	return <Modal title={title} onClose={onClose} footer={<button className="btn" onClick={onClose}>{t("common.close")}</button>}>
		{error ? <div className="alert alert-danger">{error}</div> : !found ? <Spinner label={t("common.loading")} /> : <>
			<p className="small">{t("finding.intro")}</p>
			<ul className="findings" data-testid="findings">{found.rows.map((r, i) => <li key={i}>
				<b>{findingText(t, r)}</b>
				{r.names.length ? <span className="small muted">
					{r.kind ? `${t(`brew.prop.${r.kind}`, {fallback: r.kind})}: ` : ""}
					{r.names.join(", ")}
					{r.n > r.names.length ? ` ${t("finding.more", {n: r.n - r.names.length})}` : ""}
				</span> : null}
			</li>)}</ul>
			{found.total > found.rows.length ? <p className="small muted">{t("finding.moreRows", {n: found.total - found.rows.length})}</p> : null}
		</>}
	</Modal>;
}
