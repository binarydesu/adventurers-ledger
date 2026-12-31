import {useCallback, useEffect, useRef, useState} from "react";
import {get, post, del} from "../lib/api.js";
import {saveCharacterFile} from "../lib/character-file.js";
import {DEMO, IN_SITE, STATIC} from "../lib/edition.js";
import {useApp} from "../lib/app.jsx";
import {usePageLoad} from "../lib/page-load.js";
import {useT} from "../i18n/index.js";
import {navigate} from "../lib/router.js";
import {Confirm, Icon, PageWait} from "../components/ui.jsx";
import {validateCharacter} from "@shared/character.js";
import {levelIsReady} from "@shared/leveling.js";
import {evaluate} from "@shared/engine/evaluate.js";
import {withBookNames} from "@shared/engine/srd-names.js";
import {loadEvaluated} from "../lib/character.js";
import {computeSummary} from "../lib/summary.js";
import {MoreMenu} from "../components/sheet/SheetTop.jsx";
import {CharPortrait} from "../components/portrait/CharPortrait.jsx";
import {PartyAssign} from "../components/party/PartyAssign.jsx";
import {LocalBackup, countOfDm, saveAll} from "../components/storage/LocalBackup.jsx";
import {mayDelete, resumeFolder, useKeepData} from "../lib/keep-data.js";
import {saveIsDue} from "../lib/save-due.js";
import {SiteContent, SiteProblems} from "../components/sources/SiteContent.jsx";
import {StateOffer} from "../components/storage/StateOffer.jsx";
import {Trash} from "../components/storage/Trash.jsx";
import {FoundryDialog} from "../components/sheet/lazy-parts.js";
import {part} from "../lib/parts.jsx";

/** One line for a toast: what an import from Foundry could not match. Null for a file of this app. */
export function importReportMessage (t, report) {
	if (!report) return null;
	const parts = [t("roster.importFoundry")];
	if (report.unmatched.length) {
		const listed = report.unmatched.slice(0, 5).map(u => `${u.name} (${t(`roster.importFoundryKind.${u.kind}`)})`).join(", ");
		const names = listed + (report.unmatched.length > 5 ? ", ..." : "");
		parts.push(t("roster.importFoundryUnmatched", {n: report.unmatched.length, names}));
	}
	if (report.pending) parts.push(t("roster.importFoundryOpen", {n: report.pending}));
	if (report.notes.includes("scoresFinal")) parts.push(t("roster.importFoundryScores"));
	return parts.join(" ");
}

const foundryFile = part(() => import("../lib/foundry-file.js"));

/**
 * Read a character file: JSON of this app or the actor JSON of Foundry VTT. The file is untrusted.
 * Returns the saved character. A Foundry file also gives `report`, the list of what the import could not match.
 */
export async function importCharacterFile (file, idx, t) {
	const {FOUNDRY_LIMITS, importFoundryActor, isFoundryActor, parseFoundryText} = await foundryFile();
	if (file.size > FOUNDRY_LIMITS.fileBytes) throw new Error(t("common.fileTooLarge"));
	const raw = parseFoundryText(await file.text());
	// It would become a character without a name and without content.
	if (raw?.kind === "backup" || !(raw?.data || raw)?.name) throw new Error(t("roster.importNoCharacter"));
	if (isFoundryActor(raw)) {
		const {char, result, report} = importFoundryActor(raw, idx);
		const created = await post("/api/characters", {data: char, summary: computeSummary(result, char)});
		return {...created, report};
	}
	if (file.size > 2 * 1024 * 1024) throw new Error(t("common.fileTooLarge"));
	const data = withBookNames(validateCharacter(raw.data || raw), idx);
	const summary = computeSummary(evaluate(data, idx), data);
	return post("/api/characters", {data, summary});
}

export function RosterPage () {
	const t = useT();
	const {toast, idx} = useApp();
	const [list, setList] = useState(null);
	const levelReady = c => c.levelReady ?? levelIsReady({level: c.summary?.level || 0, xp: c.xp, steps: idx?.levelXp?.[c.ruleset]});
	const [confirm, setConfirm] = useState(null);
	const [assign, setAssign] = useState(null);
	const [foundry, setFoundry] = useState(null); // {char, result} of the character in the export dialog.
	const {savedAt, unsavedSince, folder, installed} = useKeepData();
	const [isDm, setIsDm] = useState(false); // a DM without a character also has something to save
	const fileRef = useRef(null);
	const {load, error} = usePageLoad(useCallback(async () => setList((await get("/api/characters")).characters), []));
	useEffect(() => {
		load();
		if (STATIC) countOfDm().then(n => setIsDm(n > 0), () => {});
	}, [load]);

	const showBackup = () => {
		const part = document.getElementById("local-backup");
		part.scrollIntoView({behavior: "smooth", block: "center"});
		part.classList.remove("flash");
		void part.offsetWidth; // restart the animation
		part.classList.add("flash");
		part.querySelector(".btn").focus({preventScroll: true});
	};
	const importFile = async file => {
		const res = await importCharacterFile(file, idx, t);
		const message = importReportMessage(t, res.report);
		toast(message || t("roster.imported", {name: res.character.name}), message && (res.report.unmatched.length || res.report.pending) ? "error" : "info");
		await load();
	};

	const attempt = async work => {
		try {
			await work();
		} catch (e) {
			toast(e.message, "error");
		}
	};
	const clone = c => attempt(async () => {
		await post(`/api/characters/${c.id}/clone`);
		await load();
	});
	const saveFile = c => attempt(() => saveCharacterFile(c.id, c.name));
	const saveFoundry = c => attempt(async () => {
		const {char, result} = await loadEvaluated(c.id, idx);
		setFoundry({char, result});
	});

	if (!list) return <PageWait error={error} retry={load} />;
	// What is due: a folder that no longer takes the copies, or a save of the characters of this browser.
	let due = null;
	if (STATIC && !DEMO && folder?.trouble) {
		const fix = folder.trouble === "permission" ? () => attempt(resumeFolder) : showBackup;
		due = <button type="button" className="btn btn-sm btn-link roster-title__due" onClick={fix}>{t(`keep.title.${folder.trouble}`)}</button>;
	} else if (STATIC && !DEMO && (list.length || isDm) && saveIsDue({savedAt, unsavedSince, mayDelete: mayDelete(installed)})) {
		due = <button type="button" className="btn btn-sm btn-link roster-title__due" onClick={() => attempt(() => saveAll(t, toast))}>
			{savedAt ? t("local.dueChanges", {day: savedAt}) : t("local.due")}
		</button>;
	}
	return <div>
		<div className="section-title roster-title"><span className="grow">{t("roster.title")}</span>
			{/* The part below the characters can be out of view, so a short text leads to it while a file is due. */}
			{due}

			<button className="btn btn-primary" onClick={() => navigate("/new")}><Icon name="plus" size={16} /> {t("roster.new")}</button>
			{/* The static edition has one button for every file, below the characters. */}
			{STATIC ? null : <button className="btn" title={t("roster.importJsonTip")} onClick={() => fileRef.current?.click()}>
				<Icon name="upload" size={16} /> {t("roster.importJson")}
			</button>}
			<input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={async e => {
				const f = e.target.files?.[0];
				e.target.value = "";
				if (f) await importFile(f).catch(err => toast(t("roster.importFailed", {message: err.message}), "error"));
			}} />
		</div>
		{STATIC ? <SiteProblems /> : null}
		{IN_SITE ? <StateOffer onTaken={load} /> : null}
		{!list.length ? <p className="muted">{t("roster.empty")}</p> : null}
		<div className="cards">{list.map(c => {
			const s = c.summary || {};
			// The whole card opens the sheet (the name is the link; the buttons stay separate).
			return <div className="card card--link" key={c.id}>
				<CharPortrait id={c.id} char={c} />
				<div className="card__body">
					<a className="card__name card__link" href={`#/c/${c.id}/sheet`} title={t("roster.openSheet", {name: c.name || t("common.unnamed")})}>
						{c.name || t("common.unnamed")}
					</a>
					<div className="card__sub">{[s.species, s.classes].filter(Boolean).join(" · ") || "—"}</div>
					<div className="row small" style={{marginTop: 3}}>
						<span className="pill">{c.ruleset}</span>
						{s.pending
							? <span className="pill pill--warn">{t("roster.pending", {n: s.pending})}</span>
							: <span className="pill pill--ok">{t("roster.ready")}</span>}
						{c.partyId ? <span className="pill">{t("roster.inParty")}</span> : null}
					</div>
					<div className="card__actions">
						<button type="button" className="btn btn-sm btn-primary" onClick={() => navigate(`/c/${c.id}/sheet`)}>{t("roster.sheet")}</button>
						<button type="button" className="btn btn-sm" onClick={() => navigate(`/c/${c.id}/build`)}>{t("roster.build")}</button>
						<button type="button" className="btn btn-sm" onClick={() => setAssign(c)}>{t("roster.party")}</button>
						{levelReady(c) ? <button type="button" className="btn btn-sm btn-glow" title={t("roster.levelUpNow")}
							onClick={() => navigate(`/c/${c.id}/levelup`)}>
							{t("roster.levelUp")}
						</button> : null}
						<MoreMenu name={t("roster.more", {name: c.name || t("common.unnamed")})}>
							{levelReady(c) ? null : <button type="button" onClick={() => navigate(`/c/${c.id}/levelup`)}>
								<Icon name="levelup" />{t("roster.levelUp")}
							</button>}
							<button type="button" onClick={() => navigate(`/c/${c.id}/print`)}><Icon name="print" />{t("roster.print")}</button>
							<button type="button" onClick={() => clone(c)}><Icon name="clone" />{t("roster.clone")}</button>
							<button type="button" onClick={() => saveFile(c)}><Icon name="download" />{t("roster.exportJson")}</button>
							<button type="button" onClick={() => saveFoundry(c)}><Icon name="vtt" />{t("roster.exportFoundry")}</button>
							<button type="button" onClick={() => setConfirm(c)}><Icon name="trash" />{t("common.delete")}</button>
						</MoreMenu>
					</div>
				</div>
			</div>;
		})}</div>
		<div className="roster-foot">
			{STATIC && !DEMO ? <><LocalBackup canSave={list.length > 0} onRestored={() => load()} onCharacter={importFile} /><SiteContent /></> : null}
			<Trash kind="characters" list={list} onRestored={async row => {
				await load();
				toast(t("trash.restored", {name: row.name || t("common.unnamed")}), "success");
			}} />
		</div>
		{assign ? <PartyAssign character={assign} onClose={() => setAssign(null)} onChanged={load} /> : null}
		{foundry ? <FoundryDialog {...foundry} idx={idx} onClose={() => setFoundry(null)} /> : null}
		{confirm ? <Confirm message={t("roster.deleteConfirm", {name: confirm.name || t("common.unnamed")})} onNo={() => setConfirm(null)} onYes={async () => {
			const c = confirm;
			setConfirm(null);
			try {
				await del(`/api/characters/${c.id}`);
				await load();
			} catch (e) {
				toast(e.message, "error");
			}
		}} /> : null}
	</div>;
}
