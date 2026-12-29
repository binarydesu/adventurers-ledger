// The roll tables of the DM on the page "Prepare": the list with a secret roll on each table, and the form. They belong to
// the DM and not to the party, so each party of this DM shows the same list.
import {useEffect, useId, useState} from "react";
import {del, post, put} from "../../lib/api.js";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {useSavedList} from "../../lib/saved-list.js";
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
		setForm({id, version, name, text, start: {name, text}});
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
	const {name, text, start} = form;
	const change = part => onForm(now => ({...now, ...part}));
	const close = () => (name !== start.name || text !== start.text ? setLeaving(true) : onClose());
	const {lines, numbered, ...read} = readTableText(text);
	const problem = lines.length ? read.problem : null; // an empty form is not wrong
	const first = problem?.line ? cutText(lines[problem.line - 1].text, 40) : "";
	/** What the form reads from the text. */
	const reading = () => {
		if (!lines.length) return "";
		if (problem) return t(`rtab.wrong.${problem.why}`, {...problem, first});
		return t(numbered ? "rtab.readNumbers" : "rtab.readPlain", {n: lines.length, die: dieOf(lines)});
	};
	useEffect(() => {
		document.getElementById(`${id}-name`)?.focus();
	}, [id]);

	const save = async e => {
		e.preventDefault();
		if (busy || problem || !name.trim() || !lines.length) return;
		setBusy(true);
		setError(null);
		const data = {name: name.trim(), lines};
		try {
			onSaved(await (form.id ? put(`${ROUTE}/${form.id}`, {...data, version: form.version}) : post(ROUTE, data)));
			onClose();
			return;
		} catch (err) {
			// Another tab changed or deleted the table. The next click on "Save" is then the decision of the DM.
			const why = {409: "changed", 404: "gone"}[form.id && err.status];
			setError({why, message: why ? t(`rtab.${why}`) : err.message});
			if (why) onStale();
			if (why === "gone") change({id: null, version: 0});
		}
		setBusy(false);
	};
	// After a conflict, the form takes the version of the stored table, so that the next "Save" replaces it.
	useEffect(() => {
		if (error?.why === "changed" && current && current.version !== form.version) onForm(now => ({...now, version: current.version}));
	}, [error, current, form, onForm]);

	return <Modal title={t(form.id ? "rtab.editTitle" : "rtab.new")} onClose={close} footer={<>
		<button type="button" className="btn" onClick={close}>{t("common.cancel")}</button>
		<button form={id} className="btn btn-primary" disabled={busy || Boolean(problem) || !name.trim() || !lines.length}>{t("common.save")}</button>
	</>}>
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
