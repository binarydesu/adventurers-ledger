// The hosted edition has no data of its own. On this page, the user chooses the source of the rules data and adds
// homebrew. It is also the first page of a new user, and it works without rules data.
import {useCallback, useEffect, useMemo, useRef, useState} from "react";
import {addBrew, addBrewFrom, brewAddress, chooseAddress, chooseZip, currentChoice, deleteBrews, keepBrewAddress, lastBrewAddress, listBrews,
	loginFor, takeBrews} from "../backend/static/hosted-source.js";
import {MAX_BREWS_SIZE} from "../backend/static/table-invite.js";
import {loginHeaders} from "../backend/static/fetch-loader.js";
import {get, post} from "../lib/api.js";
import {useApp} from "../lib/app.jsx";
import {inviteOf, useRoute} from "../lib/router.js";
import {useT} from "../i18n/index.js";
import {Icon, IconButton} from "../components/ui.jsx";
import {useHasSource} from "../components/sources/useHasSource.js";
import {BrewBar, BrewSearch, DeleteBrews, useBrewSelection} from "../components/sources/BrewSelection.jsx";
import {HomebrewBrowser} from "../components/sources/HomebrewBrowser.jsx";
import {MissingSources, needsOf} from "../components/sources/MissingSources.jsx";
import {AddressOfFile} from "../components/sources/AddressOfFile.jsx";
import {LoginFields, NO_LOGIN} from "../components/sources/LoginFields.jsx";
import {errorText} from "../lib/source-error.js";
import {DEMO_ADDRESS} from "../lib/demo.js";
import {countOfDm, LocalBackup} from "../components/storage/LocalBackup.jsx";

/** Every part of the app gets the new data, and no part keeps the old ones. */
const startAgain = () => window.location.reload();

/** A button that opens the file dialog of the browser. */
function FileButton ({label, accept, multiple = false, disabled, primary = false, onFiles}) {
	const ref = useRef(null);
	return <>
		<button type="button" className={`btn${primary ? " btn-primary" : ""}`} disabled={disabled} onClick={() => ref.current?.click()}>
			<Icon name="upload" size={16} /> {label}
		</button>
		<input ref={ref} type="file" accept={accept} multiple={multiple} className="hidden" aria-label={label} onChange={e => {
			const files = [...e.target.files];
			e.target.value = "";
			if (files.length) onFiles(files);
		}} />
	</>;
}

/** The rules data of the DM, for a player who opened an invite link and has no data yet. */
function DataOfDm ({invite}) {
	const t = useT();
	const {toast} = useApp();
	const [offer, setOffer] = useState(null); // null while the table is asked, then {source} or {error}
	const [attempt, setAttempt] = useState(0);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState(null);
	const [done, setDone] = useState(false);
	const [login, setLogin] = useState(NO_LOGIN);
	const taken = useRef(new Set()); // the ids of the homebrew files that are in this browser already
	const [count, setCount] = useState(0);
	useEffect(() => {
		let live = true;
		setOffer(null);
		post("/api/local/invite/source", {code: invite}).then(r => live && setOffer(r), e => live && setOffer({error: e.message}));
		return () => {
			live = false;
		};
	}, [invite, attempt]);
	const {source} = offer || {};
	const readable = source?.kind === "url" || source?.kind === "login";
	const take = async () => {
		setBusy(true);
		setError(null);
		try {
			// The files first, some at a time: when the table closes now, the next try goes on with the rest.
			const problems = [];
			let rest = source.brews.filter(b => !taken.current.has(b.id) && b.size <= MAX_BREWS_SIZE);
			while (rest.length) {
				setCount(taken.current.size + 1);
				const {files} = await post("/api/local/invite/homebrew", {code: invite, ids: rest.map(b => b.id)});
				if (!files.length) break;
				problems.push(...await takeBrews(files));
				for (const {id} of files) taken.current.add(id);
				rest = rest.filter(b => !taken.current.has(b.id));
			}
			setCount(0);
			const missing = source.brews.filter(b => !taken.current.has(b.id)).map(b => b.name);
			if (missing.length) problems.push(t("source.dm.missing", {files: missing.join(", ")}));
			if (readable) await chooseAddress(source.url, source.images || "", {login});
			for (const message of problems) toast(message, "error");
			if (readable) setTimeout(startAgain, problems.length ? 7000 : 0);
			else {
				setDone(true);
				setBusy(false);
			}
		} catch (e) {
			setCount(0);
			const goOn = taken.current.size ? t("source.dm.goOn", {n: taken.current.size, total: source.brews.length}) : "";
			setError([errorText(t, e), goOn].filter(Boolean).join(" "));
			setBusy(false);
		}
	};
	let action = null;
	if (done) action = <p role="status">{t("source.dm.done")}</p>;
	else if (source && (readable || source.brews.length)) {
		const noLogin = source.kind === "login" && !login.user && !login.pass;
		action = <button type="button" className="btn btn-primary" disabled={busy || noLogin} onClick={take}>
			{t(readable ? "source.dm.use" : "source.dm.useBrews")}
		</button>;
	}
	let progress = "";
	if (count) progress = t("source.dm.loading", {n: count, total: source.brews.length});
	else if (busy) progress = t("source.checking");
	else if (readable) progress = t("source.dm.hint");
	return <div className="panel" data-testid="dm-data">
		<div className="panel__head"><h2 className="panel__title">{t("source.dm.title")}</h2></div>
		<div className="panel__body">
			{!offer ? <p role="status">{t("source.dm.asking")}</p> : offer.error ? <>
				<div className="alert alert-warning" role="alert">{offer.error}</div>
				<p>{t("source.dm.closed")}</p>
				<button type="button" className="btn" onClick={() => setAttempt(attempt + 1)}>{t("common.retry")}</button>
			</> : !source ? <p>{t("source.dm.off")}</p> : <>
				<p>{t(`source.dm.${source.kind}`)}</p>
				{readable ? <p><b className="wrap-any">{source.url}</b></p> : null}
				{source.brews.length ? <p>{t("source.dm.brews", {n: source.brews.length, files: source.brews.map(b => b.name).join(", ")})}</p> : null}
				{source.kind === "login" ? <><p>{t("source.dm.loginNeeded")}</p><LoginFields value={login} onChange={setLogin} required /></> : null}
				{error ? <div className="alert alert-danger" role="alert">{error}</div> : null}
				{action}
				<p className="small muted mt" role="status">{progress}</p>
			</>}
		</div>
	</div>;
}

function SourceForm ({choice}) {
	const t = useT();
	const [kind, setKind] = useState(choice?.kind || "url");
	const [url, setUrl] = useState(choice?.url || "");
	const [images, setImages] = useState(choice?.images || "");
	const [login, setLogin] = useState(choice?.login || NO_LOGIN);
	const typeUrl = text => {
		setUrl(text);
		// The stored login is for one host. It must not go to another one by accident.
		if (choice?.login && !loginFor(text, choice) && login.pass === choice.login.pass) setLogin(NO_LOGIN);
	};
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState(null);
	const use = async job => {
		setBusy(true);
		setError(null);
		try {
			await job();
			startAgain();
		} catch (e) {
			setError(errorText(t, e));
			setBusy(false);
		}
	};
	return <form onSubmit={e => {
		e.preventDefault();
		if (kind === "url") use(() => chooseAddress(url, images, {login}));
	}}>
		<div className="btn-group mb" role="group" aria-label={t("source.kind")}>
			{["url", "zip"].map(k => <button key={k} type="button" className={`btn${kind === k ? " active" : ""}`} aria-pressed={kind === k}
				disabled={busy} onClick={() => {
				setKind(k);
				setError(null);
			}}>{t(`source.kind.${k}`)}</button>)}
		</div>
		{error ? <div className="alert alert-danger" role="alert">{error}</div> : null}
		{kind === "url" ? <div className="field"><label htmlFor="source-url">{t("source.url")}</label>
			<input id="source-url" type="text" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} required
				placeholder="https://" value={url} onChange={e => typeUrl(e.target.value)} />
			<span className="hint">{t("source.urlHint")}</span></div> : null}
		{kind === "url" ? <><LoginFields value={login} onChange={setLogin} /><p className="small muted">{t("source.loginHint")}</p></> : null}
		<div className="field"><label htmlFor="source-images">{t("source.images")}</label>
			<input id="source-images" type="text" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="https://"
				value={images} onChange={e => setImages(e.target.value)} />
			<span className="hint">{t(`source.imagesHint.${kind}`)}</span></div>
		{kind === "url" ? <button className="btn btn-primary" disabled={busy}>{t("source.use")}</button> : <>
			<p className="small muted">{t("source.zipHint")}</p>
			<FileButton label={t("source.zip")} accept=".zip,application/zip" primary disabled={busy}
				onFiles={([file]) => use(() => chooseZip(file, images))} />
		</>}
		<p className="small muted mt" role="status">{busy ? t("source.checking") : t("data.legal")}</p>
	</form>;
}

/** The files in this browser. `onDelete` gets the files that the user wants to delete. */
function BrewFiles ({list, busy, onDelete}) {
	const t = useT();
	const sorted = useMemo(() => [...list].sort((a, b) => a.name.localeCompare(b.name)), [list]);
	const selection = useBrewSelection(sorted, b => [b.name, ...b.sources].join("\n"));
	const {shown, selected, pick, has} = selection;
	return <div className="own-brews mb">
		<BrewSearch selection={selection} />
		<BrewBar selection={selection} busy={busy}>
			<button type="button" className="btn btn-sm btn-danger" disabled={busy || !selected.length} onClick={() => onDelete(selected)}>
				<Icon name="trash" size={14} /> {t("common.delete")}
			</button>
		</BrewBar>
		{shown.length ? <ul className="own-brews__list">{shown.map(b => <li key={b.id} className={has(b) ? "selected" : undefined}>
			<label className="brew-check">
				<input type="checkbox" checked={has(b)} disabled={busy} onChange={e => pick([b.id], e.target.checked)} /><span>{b.name}</span>
			</label>
			<IconButton icon="trash" variant="danger" label={t("common.delete")} aria-label={t("source.brewDelete", {name: b.name})} disabled={busy}
				onClick={() => onDelete([b])} />
		</li>)}</ul> : <p className="muted">{t("brew.noMatch")}</p>}
	</div>;
}

function Homebrew () {
	const t = useT();
	const {toast} = useApp();
	const [list, setList] = useState(null);
	const [busy, setBusy] = useState(false);
	const [asked, setAsked] = useState(null);
	const [address, setAddress] = useState(lastBrewAddress);
	const [error, setError] = useState(null);
	const [repo, setRepo] = useState(null);
	const headers = useMemo(() => (repo ? loginHeaders(loginFor(repo)) : {}), [repo]);
	const [added, setAdded] = useState(false); // files from the list that the app uses after the next start
	const fresh = useRef(0);
	const [needs, setNeeds] = useState([]); // of the files that the user added alone
	const installed = useMemo(() => new Set((list || []).flatMap(b => b.sources)), [list]);
	const has = useHasSource(installed);
	const load = useCallback(() => listBrews().then(setList, e => toast(e.message, "error")), [toast]);
	useEffect(() => {
		load();
	}, [load]);
	// The files are stored. If one of them needs a source that is missing, the page stays and names it.
	const takeNeeds = async stored => {
		const found = stored.map(({name, text}) => needsOf(name, text));
		const sources = new Set((await listBrews()).flatMap(b => b.sources));
		if (found.every(n => n.sources.every(s => has(s) || sources.has(s.toLowerCase())))) return false;
		setNeeds(found);
		setAdded(true);
		return true;
	};
	const add = async files => {
		setBusy(true);
		setNeeds([]);
		const failed = [];
		const stored = [];
		for (const file of files) await addBrew(file).then(brew => stored.push(brew), e => failed.push(e.message));
		const stays = await takeNeeds(stored);
		if (!failed.length && !stays) return startAgain();
		// The page stays, so that the user can read why. The next start has the files that worked.
		for (const message of failed) toast(message, "error");
		if (stored.length && !stays) setTimeout(startAgain, 7000);
		else setBusy(false);
		return load();
	};
	const addFrom = async () => {
		setError(null);
		setRepo(null);
		setNeeds([]);
		setBusy(true);
		try {
			const {file, repo: folder} = brewAddress(address);
			const stored = file ? await addBrewFrom(file) : null;
			keepBrewAddress(address);
			if (stored && !await takeNeeds([stored])) return startAgain();
			if (stored) await load();
			setRepo(folder);
		} catch (e) {
			setError(errorText(t, e));
		}
		return setBusy(false);
	};
	const addFromList = async (text, name, {more = false} = {}) => {
		await addBrew(new File([text], name));
		fresh.current++;
		await load();
		if (!more) setAdded(true);
	};
	const deleteAsked = () => {
		setBusy(true);
		deleteBrews(asked.map(b => b.id)).then(startAgain, e => {
			toast(e.message, "error");
			setAsked(null);
			setBusy(false);
			load();
		});
	};
	return <div className="panel" data-testid="homebrew">
		<div className="panel__head"><h2 className="panel__title">{t("source.brewTitle")}</h2></div>
		<div className="panel__body">
			<p className="small">{t("source.brewIntro")}</p>
			{list?.length ? <BrewFiles list={list} busy={busy} onDelete={setAsked} /> : <p className="muted">{t("source.brewNone")}</p>}
			<FileButton label={t("source.brewAdd")} accept="application/json,.json" multiple disabled={busy || !list} onFiles={add} />
			<form className="mt" onSubmit={e => {
				e.preventDefault();
				addFrom();
			}}>
				<div className="field"><label htmlFor="brew-address">{t("source.brewAddress")}</label>
					<input id="brew-address" type="text" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} required
						placeholder="https://" value={address} onChange={e => setAddress(e.target.value)} />
					<span className="hint">{t("source.brewAddressHint")}</span></div>
				{error ? <div className="alert alert-danger" role="alert">{error}</div> : null}
				<button className="btn" disabled={busy || !list}>{t("source.brewOpen")}</button>
			</form>
			<MissingSources needs={needs} installedSources={installed} onClose={() => setNeeds([])} />
			{added ? <div className="alert alert-info mt" role="status">
				{t("source.brewAdded")} <button type="button" className="btn btn-sm btn-primary" onClick={startAgain}>{t("source.brewApply")}</button>
			</div> : null}
			{repo ? <div className="mt">
				<HomebrewBrowser key={repo} repo={repo} installedSources={installed} headers={headers} upload={addFromList}
					finish={() => setAdded(fresh.current > 0)} bulk texts={{
						intro: t("source.brewRepoIntro", {address: repo}),
						installed: t("source.brewInstalled"),
						error: message => t("source.brewRepoError", {message}),
						confirm: n => t("source.brewPartners", {n}),
						stopped: n => t("source.brewPartnersStopped", {n}),
					}} />
			</div> : null}
		</div>
		{asked
			? <DeleteBrews files={asked} idsOf={b => b.sources.join(", ")} text={t("source.brewDeleteConfirm")} onNo={() => setAsked(null)}
				onYes={deleteAsked} />
			: null}
	</div>;
}

export function GameDataPage () {
	const t = useT();
	const route = useRoute();
	const {toast} = useApp();
	const choice = currentChoice();
	const [count, setCount] = useState(null);
	const [address, setAddress] = useState(null); // of the rules data, from a file
	const load = useCallback(() => Promise.all([get("/api/characters"), countOfDm()])
		.then(([r, ofDm]) => setCount({characters: r.characters.length, ofDm}), e => toast(e.message, "error")), [toast]);
	useEffect(() => {
		load();
	}, [load]);
	const hasDocuments = Boolean(count?.characters || count?.ofDm);
	return <div className="game-data">
		{choice ? null : <>
			<h2 className="section-title">{t("source.welcome")}</h2>
			<p>{t("source.intro")}</p>
			{route.name === "join" ? <>
				<div className="alert alert-info">{t("source.invite")}</div>
				<DataOfDm invite={inviteOf(route)} />
			</> : DEMO_ADDRESS ? <div className="panel" data-testid="demo">
				<div className="panel__head"><h2 className="panel__title">{t("demo.title")}</h2></div>
				<div className="panel__body"><p>{t("demo.intro")}</p><a className="btn btn-primary" href={DEMO_ADDRESS}>{t("demo.start")}</a></div>
			</div> : null}
		</>}
		<div className="panel" data-testid="source">
			<div className="panel__head"><h2 className="panel__title">{t(!choice && route.name === "join" ? "source.own" : "source.title")}</h2></div>
			<div className="panel__body">
				{choice ? <p data-testid="source-now">{t(`source.now.${choice.kind}`, {name: choice.url || choice.name})}</p> : null}
				<SourceForm choice={choice} />
			</div>
		</div>
		{choice ? <Homebrew /> : null}
		<h2 className="section-title">{t("source.characters")}</h2>
		<LocalBackup canSave={count?.characters > 0} loadOnly={!choice && !hasDocuments} onRestored={found => {
			setAddress(found);
			return load();
		}} onCharacter={() => {
			throw new Error(t("source.dataFirst"));
		}} />
		{address ? <AddressOfFile address={address} onDone={startAgain} /> : null}
	</div>;
}
