// The page "Backup & data" of the hosted edition: the data source, the file with all characters, and homebrew. Without a
// data source, it is the first page that the user sees.
import {useCallback, useEffect, useRef, useState} from "react";
import {hostedSetup, siteContentInfo} from "@backend";
import {get} from "../lib/api.js";
import {useApp} from "../lib/app.jsx";
import {useT} from "../i18n/index.js";
import {Confirm, Icon} from "../components/ui.jsx";
import {LocalBackup} from "../components/LocalBackup.jsx";
import {importCharacterFile, importReportMessage} from "./Roster.jsx";

const ZIP = "zip";
/** A button that opens the file dialog. */
function FileButton ({accept, multiple, primary, disabled, label, onFiles}) {
	const ref = useRef(null);
	return <>
		<button type="button" className={`btn${primary ? " btn-primary" : ""}`} disabled={disabled} onClick={() => ref.current?.click()}><Icon name="upload" size={16} /> {label}</button>
		<input ref={ref} type="file" accept={accept} multiple={multiple} className="hidden" aria-label={label} onChange={e => {
			const files = [...e.target.files];
			e.target.value = "";
			if (files.length) onFiles(files);
		}} />
	</>;
}

/** Runs a job that starts the page again. So it stays busy, unless the job fails. */
function useJob () {
	const t = useT();
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState(null);
	const run = async job => {
		setBusy(true);
		setError(null);
		try {
			await job();
		} catch (e) {
			setError(errorText(t, e));
			setBusy(false);
		}
	};
	return {busy, error, setError, run};
}

/** An error of the data source or of the ZIP reader has a code. Any other one comes from the browser, such as a full disk. */
function errorText (t, e) {
	const key = `source.error.${e.code}`;
	const text = typeof e.code === "string" ? t(key, {file: e.file, fallback: ""}) : "";
	return text || t("source.error.other", {message: e.message});
}

function SourceForm () {
	const t = useT();
	const {source} = hostedSetup;
	const [kind, setKind] = useState(source?.kind || ZIP);
	const [url, setUrl] = useState(source?.url || "");
	const {busy, error, run} = useJob();
	return <div className="panel" data-testid="data-source">
		<div className="panel__head"><h2 className="panel__title">{t("source.title")}</h2></div>
		<div className="panel__body">
			{source ? <p>{source.kind === ZIP ? t("source.now.zip", {name: source.name, date: source.at.slice(0, 10)}) : t("source.now.url", {url: source.url})}</p> : null}
			<div className="btn-group mb">
				<button type="button" className={`btn btn-sm${kind === ZIP ? " active" : ""}`} aria-pressed={kind === ZIP} onClick={() => setKind(ZIP)}>{t("source.kind.zip")}</button>
				<button type="button" className={`btn btn-sm${kind === "url" ? " active" : ""}`} aria-pressed={kind === "url"} onClick={() => setKind("url")}>{t("source.kind.url")}</button>
			</div>
			{kind === ZIP ? <>
				<p>{t("source.zip.help")}</p>
				<FileButton accept=".zip,application/zip,application/x-zip-compressed" primary={!source} disabled={busy} label={t(busy ? "source.busy" : "source.zip.pick")} onFiles={([file]) => run(() => hostedSetup.useZip(file))} />
			</> : <form onSubmit={e => {
				e.preventDefault();
				run(() => hostedSetup.useUrl(url));
			}}>
				<div className="field"><label htmlFor="source-url">{t("source.url")}</label>
					<input id="source-url" type="text" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={300} required placeholder="https://" value={url} onChange={e => setUrl(e.target.value)} />
					<span className="hint">{t("source.url.help")}</span></div>
				<button className={`btn${source ? "" : " btn-primary"}`} disabled={busy}>{t(busy ? "source.busy" : "source.url.use")}</button>
			</form>}
			{error ? <div className="alert alert-danger mt" role="alert">{error}</div> : null}
			<p className="small muted mt">{t("source.legal")}</p>
		</div>
	</div>;
}

function BrewPanel () {
	const t = useT();
	useApp(); // the problems come with the rules data
	const [list, setList] = useState([]);
	const [remove, setRemove] = useState(null);
	const {busy, error, setError, run} = useJob();
	useEffect(() => {
		hostedSetup.brews().then(setList).catch(e => setError(e.message));
	}, [setError]);
	const problems = siteContentInfo()?.problems || [];
	return <div className="panel" data-testid="homebrew">
		<div className="panel__head"><h2 className="panel__title">{t("brew.title")}</h2></div>
		<div className="panel__body">
			<p>{t("ownBrew.intro")}</p>
			{list.length ? <ul className="rd__list">{list.map(b => <li key={b.id} className="row mb">
				<span className="grow">{b.name} <span className="muted small">{t("ownBrew.size", {kb: Math.max(1, Math.round(b.size / 1024))})}</span></span>
				<button type="button" className="btn btn-sm" disabled={busy} aria-label={t("ownBrew.removeOne", {name: b.name})} onClick={() => setRemove(b)}><Icon name="trash" size={16} /> {t("common.remove")}</button>
			</li>)}</ul> : null}
			{problems.length ? <div className="alert alert-warning small" role="status">{t("site.problems", {n: problems.length})}<ul>{problems.map((p, i) => <li key={i}>{p}</li>)}</ul></div> : null}
			<FileButton multiple accept="application/json,.json" disabled={busy} label={t(busy ? "source.busy" : "ownBrew.add")} onFiles={files => run(() => hostedSetup.addBrews(files))} />
			{error ? <div className="alert alert-danger mt" role="alert">{error}</div> : null}
		</div>
		{remove ? <Confirm message={t("ownBrew.removeConfirm", {name: remove.name})} action={t("common.remove")} onNo={() => setRemove(null)} onYes={() => {
			setRemove(null);
			run(() => hostedSetup.removeBrew(remove.id));
		}} /> : null}
	</div>;
}

/** The file with all characters works also when the data source does not. The file of one character needs the rules data. */
function BackupPanel () {
	const t = useT();
	const {idx, toast} = useApp();
	const [list, setList] = useState([]);
	const load = useCallback(async () => setList((await get("/api/characters")).characters), []);
	useEffect(() => {
		load().catch(e => toast(e.message, "error"));
	}, [load, toast]);
	return <div className="panel">
		<div className="panel__head"><h2 className="panel__title">{t("local.title")}</h2></div>
		<div className="panel__body">
			<LocalBackup list={list} onRestored={load} onCharacter={async file => {
				if (!idx) throw new Error(t("local.needsData"));
				const res = await importCharacterFile(file, idx);
				toast(importReportMessage(t, res.report) || t("roster.imported", {name: res.character.name}));
				await load();
			}} />
			<details className="small"><summary>{t("local.phone")}</summary><p>{t("local.phoneHelp")}</p></details>
		</div>
	</div>;
}

export function HostedPage ({first = false}) {
	const t = useT();
	const [has, setHas] = useState(false);
	useEffect(() => {
		if (first) get("/api/characters").then(r => setHas(r.characters.length > 0)).catch(() => {});
	}, [first]);
	if (first) return <div data-testid="first-start">
		<h2 className="section-title">{t("source.first.title")}</h2>
		<p>{t("source.first.intro")}</p>
		<SourceForm />
		{has ? <BackupPanel /> : null}
	</div>;
	return <div>
		<h2 className="section-title">{t("nav.data")}</h2>
		<BackupPanel />
		<BrewPanel />
		<SourceForm />
	</div>;
}
