// Party notes: session recaps and handouts. The DM writes them. Players read the ones marked visible.
// The text is always shown as plain text, never as HTML.
import {useCallback, useEffect, useRef, useState} from "react";
import {get, post, put, del} from "../lib/api.js";
import {useApp} from "../lib/app.jsx";
import {usePageLoad} from "../lib/page-load.js";
import {useT} from "../i18n/index.js";
import {useMissedEvents, usePartyEvents} from "../lib/live.js";
import {Confirm, PageWait} from "../components/ui.jsx";
import {Clocks} from "../components/party/Clocks.jsx";
import {EditButtons} from "../components/EditSave.jsx";
import {useRecordSave} from "../lib/use-autosave.js";
import {todayText} from "../components/sheet/Journal.jsx";
import {dropNote, keepNote, keptNote} from "../lib/note-draft.js";
import {LIMITS} from "@shared/character.js";

const newest = (a, b) => String(b.createdAt).localeCompare(String(a.createdAt));

/** The fields of a note. `change(part, delay)` gets what the DM typed. */
function NoteFields ({id, draft, change}) {
	const t = useT();
	return <>
		<div className="row">
			<div className="field">
				<label htmlFor={`${id}-date`}>{t("journal.date")}</label>
				<input id={`${id}-date`} type="text" maxLength={LIMITS.noteDate} value={draft.date} onChange={e => change({date: e.target.value})}
					style={{width: 150}} />
			</div>
			<div className="field grow">
				<label htmlFor={`${id}-title`}>{t("journal.entryTitle")}</label>
				<input id={`${id}-title`} type="text" required maxLength={LIMITS.noteTitle} value={draft.title}
					onChange={e => change({title: e.target.value.replace(/[\r\n]+/g, " ")})} />
			</div>
		</div>
		<div className="field">
			<label htmlFor={`${id}-text`}>{t("journal.text")}</label>
			<textarea id={`${id}-text`} rows={8} maxLength={LIMITS.noteText} value={draft.text} onChange={e => change({text: e.target.value})} />
		</div>
		<label className="row">
			<input type="checkbox" checked={draft.visible} onChange={e => change({visible: e.target.checked}, 0)} /> {t("pnotes.visible")}
		</label>
	</>;
}

const fieldsOf = ({date, title, text, visible}) => ({date, title: title.trim(), text, visible});

/** The form for a new note. `onDraft` gets the fields after each change. */
function NewNoteForm ({initial, onSave, onDraft}) {
	const t = useT();
	const [draft, setFields] = useState(initial);
	const change = part => {
		const next = {...draft, ...part};
		setFields(next);
		onDraft(next);
	};
	const [busy, setBusy] = useState(false);
	return <form className="panel__body" onSubmit={async e => {
		e.preventDefault();
		setBusy(true);
		try {
			await onSave(fieldsOf(draft));
		} finally {
			setBusy(false);
		}
	}}>
		<NoteFields id="pn-new" draft={draft} change={change} />
		<div className="row mt">
			<button className="btn btn-primary btn-sm" disabled={busy || !draft.title.trim()}>{t("pnotes.create")}</button>
		</div>
	</form>;
}

/** The form of a note that exists. It saves each change by itself. */
function NoteEditForm ({note, store, onDone}) {
	const t = useT();
	const {values, change, undo, canUndo, state, problem} = useRecordSave({
		record: note,
		problemOf: (key, value) => (key === "title" && !value.trim() ? t("pnotes.titleMissing") : null),
		send: next => store(note.id, fieldsOf(next)),
	});
	return <form className="panel__body" onSubmit={e => {
		e.preventDefault(); // saved already, so Enter closes
		onDone();
	}}>
		<NoteFields id={`pn-${note.id}`} draft={values} change={change} />
		<div className="row mt">
			<EditButtons size="btn-sm" state={state} problem={problem} canUndo={canUndo} onUndo={undo} onDone={onDone} />
		</div>
	</form>;
}

function NoteCard ({note, isDm, store, onSave, onDelete}) {
	const t = useT();
	const [editing, setEditing] = useState(false);
	return <div className="panel party-note">
		<div className="panel__head">
			<h3 className="panel__title grow">{note.title}</h3>
			{note.date ? <span className="small muted">{note.date}</span> : null}
			{isDm
				? <span className={`pill${note.visible ? " pill--ok" : " pill--warn"}`}>
					{note.visible ? t("pnotes.badgeVisible") : t("pnotes.badgeHidden")}
				</span>
				: null}
		</div>
		{editing ? <NoteEditForm note={note} store={store} onDone={() => setEditing(false)} /> : <div className="panel__body">
			<div className="note-text">{note.text}</div>
			{isDm ? <div className="row mt">
				<button className="btn btn-xs" onClick={() => setEditing(true)}>{t("common.edit")}</button>
				<button className="btn btn-xs" onClick={() => onSave(note.id, {date: note.date, title: note.title, text: note.text, visible: !note.visible})}>
					{note.visible ? t("pnotes.hide") : t("pnotes.show")}
				</button>
				<button className="btn btn-xs btn-danger" onClick={() => onDelete(note)}>{t("common.delete")}</button>
			</div> : null}
		</div>}
	</div>;
}

/** `clocks`: the clocks of the party (useClocks). The page "Group" shows them too. */
export function PartyNotes ({party, clocks}) {
	const t = useT();
	const {toast} = useApp();
	const {id} = party;
	const [notes, setNotes] = useState(null);
	const [confirm, setConfirm] = useState(null);
	const [formKey, setFormKey] = useState(0);
	const [started, setStarted] = useState(() => keptNote(id));
	const heard = useRef(0); // the number of live events, so that a late answer does not replace a newer note
	const {load, error} = usePageLoad(useCallback(async () => {
		for (;;) {
			const before = heard.current;
			const answer = await get(`/api/parties/${id}/notes`);
			if (heard.current === before) return setNotes(answer.notes);
		}
	}, [id]));
	useEffect(() => {
		load();
	}, [load]);
	const connected = usePartyEvents(id, {
		notes: e => {
			heard.current++;
			if (e.op === "upsert") setNotes(list => (list ? [...list.filter(n => n.id !== e.note.id), e.note] : list));
			else if (e.op === "delete") setNotes(list => (list ? list.filter(n => n.id !== e.id) : list));
		},
		party: e => {
			if (!e.deleted) load();
		},
	});
	useMissedEvents(connected, load);
	if (!notes) return <PageWait error={error} retry={load} />;
	const isDm = party.role === "dm";
	const store = async (noteId, fields) => {
		const res = noteId ? await put(`/api/parties/${id}/notes/${noteId}`, fields) : await post(`/api/parties/${id}/notes`, fields);
		setNotes(list => [...(list || []).filter(n => n.id !== res.note.id), res.note]);
	};
	const save = async (noteId, fields) => {
		try {
			await store(noteId, fields);
			return true;
		} catch (e) {
			toast(e.message, "error");
			return false;
		}
	};
	return <div>
		<Clocks clocks={clocks} isDm={isDm} />
		<p className="small muted">{isDm ? t("pnotes.introDm") : t("pnotes.introPlayer")}</p>
		{isDm ? <details className="panel mb" open={Boolean(started)}>
			<summary className="panel__head"><span className="panel__title">{t("pnotes.new")}</span></summary>
			<NewNoteForm key={formKey} initial={{date: todayText(), title: "", text: "", visible: false, ...started}}
				onDraft={note => keepNote(id, note)} onSave={async fields => {
				if (!await save(null, fields)) return;
				dropNote(id);
				setStarted(null);
				setFormKey(k => k + 1);
			}} />
		</details> : null}
		{notes.length
			? notes.slice().sort(newest).map(n => <NoteCard key={n.id} note={n} isDm={isDm} store={store} onSave={save} onDelete={setConfirm} />)
			: <p className="muted">{isDm ? t("pnotes.empty") : t("pnotes.emptyPlayer")}</p>}
		{confirm ? <Confirm message={t("common.confirmDelete", {name: confirm.title})} onNo={() => setConfirm(null)} onYes={async () => {
			const n = confirm;
			setConfirm(null);
			try {
				await del(`/api/parties/${id}/notes/${n.id}`);
				setNotes(list => (list || []).filter(x => x.id !== n.id));
			} catch (e) {
				toast(e.message, "error");
			}
		}} /> : null}
	</div>;
}
