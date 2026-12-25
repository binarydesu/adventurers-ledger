// What the data check found: parts of the 5etools data or of a homebrew file that the app cannot read or apply.
// The admin and the uploader see it per file, and a player sees the part that belongs to their character.
import {useEffect, useState} from "react";
import {get} from "../lib/api.js";
import {useT} from "../i18n/index.js";
import {Modal, Spinner} from "./ui.jsx";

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
export function NotAppliedPanel ({warnings, t}) {
	const rows = warnings.filter(w => w.key === "warn.data" && w.params.field !== "startingEquipment");
	if (!rows.length) return null;
	const names = [...new Set(rows.map(w => w.params.name))];
	return <div className="panel" data-testid="not-applied"><div className="panel__head"><h3 className="panel__title">{t("finding.sheet.title")}</h3></div><div className="panel__body">
		<p className="small muted">{t("finding.sheet.hint")}</p>
		<ul className="findings">{names.map(name => <li key={name}><b>{name}</b>{rows.filter(w => w.params.name === name).map((w, i) => <span key={i} className="small">{findingText(t, w.params)}</span>)}</li>)}</ul>
	</div></div>;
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
				{r.names.length ? <span className="small muted">{r.kind ? `${t(`brew.prop.${r.kind}`, {fallback: r.kind})}: ` : ""}{r.names.join(", ")}{r.n > r.names.length ? ` ${t("finding.more", {n: r.n - r.names.length})}` : ""}</span> : null}
			</li>)}</ul>
			{found.total > found.rows.length ? <p className="small muted">{t("finding.moreRows", {n: found.total - found.rows.length})}</p> : null}
		</>}
	</Modal>;
}
