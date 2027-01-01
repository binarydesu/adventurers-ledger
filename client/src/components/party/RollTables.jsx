// The roll tables of the DM on the page "Prepare": the list with a secret roll on each table, and the form. They belong to
// the DM and not to the party, so each party of this DM shows the same list.
import {useEffect, useId, useRef, useState} from "react";
import {del, post, put} from "../../lib/api.js";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {useSavedList} from "../../lib/saved-list.js";
import {TYPING, useAutosave} from "../../lib/use-autosave.js";
import {EditButtons} from "../EditSave.jsx";
import {Confirm, DieIcon, Icon, Modal, NoList, Spinner} from "../ui.jsx";
import {DM_TABLE_LIMITS, dieOf, readTableText, tableText} from "@shared/dm-tables.js";
import {cutText} from "@shared/roll-table.js";

const ROUTE = "/api/roll-tables";
const NEW = {id: null, version: 0, name: "", lines: []};

export function RollTables ({active, party}) {
	// The list loads when the DM opens the page for the first time.
	const [seen, setSeen] = useState(active);
	if (active && !seen) setSeen(true);
	return seen || active ? <TableList active={active} party={party} /> : null;
}

function TableList ({active, party}) {
	const t = useT();
	const {roll} = useApp();
	const {list, failed, queue, reload} = useSavedList(ROUTE, "rollTables");
	const [results, setResults] = useState({}); // id of a table -> its last roll
	const [form, setForm] = useState(null); // {id, version, name, text, start}: it stays when the DM looks at another page
	const [removing, setRemoving] = useState(null);

	const open = ({id, version, name, lines}) => {
		const text = tableText(lines);
		setForm({id, version, name, text, start: {name, text}, opened: {name, text}});
	};
	const rollOn = async table => {
		const made = await roll({expression: `1${dieOf(table.lines)}`, label: table.name, kind: "other", secret: true, lines: table.lines});
		if (made) setResults(now => ({...now, [table.id]: made}));
	};
	const full = list?.length >= DM_TABLE_LIMITS.tables;
	const tables = () => {
		if (failed) return <NoList retry={reload} />;
		if (!list) return <p><Spinner label={t("common.loading")} /></p>;
		if (!list.length) return <p className="small muted">{t("rtab.empty")}</p>;
		return <ul className="rtab__list">{list.map(table => <TableLine key={table.id} table={table} party={party} result={results[table.id]}
		onRoll={() => rollOn(table)} onEdit={() => open(table)} onDelete={() => setRemoving(table)} />)}</ul>;
	};

	return <section className="panel rtab" aria-label={t("rtab.title")}>
		<div className="panel__head">
			<h3 className="panel__title">{t("rtab.title")}</h3>
			<span className="grow" />
			<span className="pill">{t("loot.private")}</span>
		</div>
		<div className="panel__body">
			<p className="small muted">{t("rtab.intro")}</p>
			<div className="row mb">
				<button type="button" className="btn btn-sm btn-primary" disabled={!list
					|| full} aria-haspopup="dialog" onClick={() => open(NEW)}>{t("rtab.new")}</button>
				{full ? <span className="small muted">{t("rtab.max", {n: DM_TABLE_LIMITS.tables})}</span> : null}
			</div>
			{tables()}
		</div>
		{active && form ? <TableForm form={form} onForm={setForm} current={list?.find(x => x.id === form.id)} onClose={() => setForm(null)}
			onSaved={res => queue(() => res)} onStale={reload} /> : null}
		{removing ? <Confirm message={t("rtab.deleteConfirm", {name: removing.name})} onNo={() => setRemoving(null)} onYes={() => {
			queue(() => del(`${ROUTE}/${removing.id}`));
			setRemoving(null);
		}} /> : null}
	</section>;
}

function TableLine ({table, party, result, onRoll, onEdit, onDelete}) {
	const t = useT();
	const {diceLog, showRoll} = useApp();
	const {name, lines} = table;
	const die = dieOf(lines);
	// The dice log knows when the DM showed the roll there.
	const last = result && (diceLog.find(e => e.id === result.id) || result);
	return <li className="rtab__line">
		<span className="rtab__what"><b className="rtab__name">{name}</b> <span className="small muted">{t("rtab.lines", {n: lines.length})}</span></span>
		<span className="rtab__tools">
			<button type="button" className="btn btn-sm btn-dice" aria-label={t("dice.rollOn", {name, die})} title={t("rtab.rollHelp")} onClick={onRoll}>
				<DieIcon size={15} />{" "}
				{t("common.roll")}{" "}
				{die}
			</button>
			<button type="button" className="btn btn-sm" aria-haspopup="dialog" aria-label={t("rtab.editOf", {name})} onClick={onEdit}>
				{t("common.edit")}
			</button>
			<button type="button" className="btn btn-sm" aria-label={t("loot.deleteName", {name})} title={t("loot.deleteName", {name})} onClick={onDelete}>
				<Icon name="trash" size={15} />
			</button>
		</span>
		<div className="rtab__result" role="status">{last ? <>
			<span key={last.id} className="rtab__text"><b className="rtab__total">{last.result.total}</b> {last.text}</span>
			{last.secret
			? <button type="button" className="btn btn-xs" aria-label={t("dice.showOne", {name})} onClick={() => showRoll(last.id, party.id)}>
			{t("dice.show")}
			</button>
			: <span className="pill pill--ok">{t("rtab.shown")}</span>}
		</> : null}</div>
	</li>;
}

/** `form` is the table with what the DM typed, and `current` is the stored table now, or nothing for a new one. */
function TableForm ({form, onForm, current, onClose, onSaved, onStale}) {
	const t = useT();
	const id = useId();
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState(null);
	const [leaving, setLeaving] = useState(false);
	const {name, text, start, opened} = form;
	const change = part => onForm(now => ({...now, ...part}));
	const {lines, numbered, ...read} = readTableText(text);
	const problem = lines.length ? read.problem : null; // an empty form is not wrong
	const first = problem?.line ? cutText(lines[problem.line - 1].text, 40) : "";
	const ready = !problem && Boolean(name.trim()) && lines.length > 0;
	const unsaved = name !== start.name || text !== start.text;
	const conflict = error?.why === "changed";
	/** What the form reads from the text. */
	const reading = () => {
		if (!lines.length) return "";
		if (problem) return t(`rtab.wrong.${problem.why}`, {...problem, first});
		return t(numbered ? "rtab.readNumbers" : "rtab.readPlain", {n: lines.length, die: dieOf(lines)});
	};
	useEffect(() => {
		document.getElementById(`${id}-name`)?.focus();
	}, [id]);

	/** Why the server refused. Another tab changed or deleted the table. */
	const failed = err => {
		const why = {409: "changed", 404: "gone"}[form.id && err.status];
		setError({why, message: why ? t(`rtab.${why}`) : err.message});
		if (why) onStale();
		if (why === "gone") change({id: null, version: 0});
	};
	// A table that exists saves itself. The version is the one of the last answer.
	const version = useRef(form.version);
	const {state, queue} = useAutosave({
		send: async fields => {
			const res = await put(`${ROUTE}/${form.id}`, {name: fields.name.trim(), lines: readTableText(fields.text).lines, version: version.current});
			version.current = res.rollTables.find(x => x.id === form.id).version;
			return res;
		},
		onSaved: ({name, text}, res) => {
			change({version: version.current, start: {name, text}});
			setError(null);
			onSaved(res);
		},
		onError: ({code, message}) => failed({status: code, message}),
	});
	useEffect(() => {
		if (!form.id || conflict) return;
		if (!ready) queue.cancel();
		else if (unsaved) queue.change({name, text}, TYPING);
		// eslint-disable-next-line react-hooks/exhaustive-deps -- only after a change of the fields or of what is stored
	}, [name, text, start, conflict]);

	/** After a conflict: the DM keeps this form, or takes the stored table. */
	const replace = () => {
		version.current = current.version;
		setError(null);
		queue.change({name, text}, 0);
	};
	const loadNewest = () => {
		version.current = current.version;
		const stored = {name: current.name, text: tableText(current.lines)};
		change({...stored, version: current.version, start: stored, opened: stored});
		setError(null);
	};
	// A form that exists closes without a question, unless something in it cannot be saved.
	const close = () => (unsaved && (!form.id || !ready || error || state?.status === "error") ? setLeaving(true) : onClose());

	const save = async e => {
		e.preventDefault();
		if (form.id) return ready && !conflict ? close() : undefined; // saved already, so Enter closes
		if (busy || !ready) return;
		setBusy(true);
		setError(null);
		try {
			onSaved(await post(ROUTE, {name: name.trim(), lines}));
			onClose();
			return;
		} catch (err) {
			failed(err);
		}
		setBusy(false);
	};

	const footer = form.id ? <>
		{conflict && current ? <>
			<button type="button" className="btn" onClick={loadNewest}>{t("rtab.loadNewest")}</button>
			<button type="button" className="btn" disabled={!ready} onClick={replace}>{t("rtab.replace")}</button>
			<button type="button" className="btn btn-primary" onClick={close}>{t("common.close")}</button>
		</> : <EditButtons state={state} problem={ready ? null : t("rtab.unfinished")} canUndo={name !== opened.name || text !== opened.text}
			onUndo={() => change(opened)} onDone={close} />}
	</> : <>
		<button type="button" className="btn" onClick={close}>{t("common.cancel")}</button>
		<button form={id} className="btn btn-primary" disabled={busy || !ready}>{t("common.save")}</button>
	</>;

	return <Modal title={t(form.id ? "rtab.editTitle" : "rtab.new")} onClose={close} footer={footer}>
		<form id={id} className="rtab-form" onSubmit={save}>
			<div className="field">
				<label htmlFor={`${id}-name`}>{t("rtab.name")}</label>
				<input id={`${id}-name`} type="text" autoComplete="off" required maxLength={DM_TABLE_LIMITS.name} placeholder={t("rtab.nameHint")} value={name}
					onChange={e => change({name: e.target.value})} />
			</div>
			<div className="field">
				<label htmlFor={`${id}-lines`}>{t("rtab.results")}</label>
				<p className="small muted" id={`${id}-help`}>{t("rtab.resultsHelp")}</p>
				<textarea id={`${id}-lines`} rows={10} required aria-invalid={Boolean(problem)} aria-describedby={`${id}-help ${id}-read`}
					placeholder={t("rtab.example")} value={text} onChange={e => change({text: e.target.value})} />
				<p className={`small rtab-form__read${problem ? " text-danger" : ""}`} id={`${id}-read`} role="status">
					{reading()}
				</p>
			</div>
			{error ? <div className="alert alert-danger" role="alert">{error.message}</div> : null}
		</form>
		{leaving ? <Confirm action={t("rtab.discard")} message={t("rtab.discardConfirm")} onNo={() => setLeaving(false)} onYes={onClose} /> : null}
	</Modal>;
}
