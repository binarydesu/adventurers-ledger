// Character journal: dated entries with a title and a text. The owner edits them on the sheet.
// The text is always shown as plain text, never as HTML.
import {useState} from "react";
import {useT} from "../../i18n/index.js";
import {Confirm} from "../ui.jsx";
import {LIMITS} from "@shared/character.js";

export function newNoteId () {
	return `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export function todayText () {
	const d = new Date();
	const p = n => String(n).padStart(2, "0");
	return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function JournalTab ({char, update}) {
	const t = useT();
	const journal = char.journal || [];
	const [query, setQuery] = useState("");
	const [del, setDel] = useState(null);
	const total = journal.reduce((sum, e) => sum + e.text.length, 0);
	const q = query.trim().toLowerCase();
	// Newest entry first. The array keeps the order of creation.
	const shown = journal.map((e, i) => ({e, i})).reverse().filter(({e}) => !q || `${e.title}\n${e.date}\n${e.text}`.toLowerCase().includes(q));
	const setEntry = (i, patch) => update({...char, journal: journal.map((e, j) => (j === i ? {...e, ...patch} : e))});
	const full = journal.length >= LIMITS.journalEntries;
	return <div className="journal">
		<p className="small muted">{t("journal.intro")}</p>
		<div className="row mb">
			<button type="button" className="btn btn-primary btn-sm" disabled={full} onClick={() => {
				setQuery("");
				update({...char, journal: [...journal, {id: newNoteId(), date: todayText(), title: "", text: ""}]});
			}}>{t("journal.new")}</button>
			<input type="search" className="grow" aria-label={t("journal.search")} placeholder={t("journal.search")} value={query}
				onChange={e => setQuery(e.target.value)} maxLength={100} />
			<span className="small muted">{t("journal.count", {n: journal.length})}</span>
		</div>
		{full ? <div className="alert alert-warning">{t("journal.limit")}</div> : null}
		{!journal.length ? <p className="muted">{t("journal.empty")}</p> : !shown.length ? <p className="muted">{t("journal.noMatch")}</p> : null}
		{shown.map(({e, i}) => <div key={e.id} className="panel journal__entry">
			<div className="panel__body">
				<div className="row">
					<div className="field">
						<label htmlFor={`jd-${e.id}`}>{t("journal.date")}</label>
						<input id={`jd-${e.id}`} type="text" maxLength={LIMITS.noteDate} value={e.date} onChange={ev => setEntry(i, {date: ev.target.value})}
							style={{width: 150}} />
					</div>
					<div className="field grow">
						<label htmlFor={`jt-${e.id}`}>{t("journal.entryTitle")}</label>
						<input id={`jt-${e.id}`} type="text" maxLength={LIMITS.noteTitle} value={e.title}
							onChange={ev => setEntry(i, {title: ev.target.value.replace(/[\r\n]+/g, " ")})} />
					</div>
					<button type="button" className="btn btn-xs btn-danger" onClick={() => setDel(e)}>{t("journal.delete")}</button>
				</div>
				<div className="field">
					<label htmlFor={`jx-${e.id}`}>{t("journal.text")}</label>
					<textarea id={`jx-${e.id}`} rows={6} maxLength={Math.min(LIMITS.noteText, LIMITS.journalTotal - (total - e.text.length))} value={e.text}
						onChange={ev => setEntry(i, {text: ev.target.value})} />
				</div>
			</div>
		</div>)}
		{del ? <Confirm message={t("common.confirmDelete", {name: del.title || t("journal.untitled")})} onNo={() => setDel(null)} onYes={() => {
			update({...char, journal: journal.filter(e => e.id !== del.id)});
			setDel(null);
		}} /> : null}
	</div>;
}
