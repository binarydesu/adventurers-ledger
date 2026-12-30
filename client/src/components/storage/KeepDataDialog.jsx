// The ways to keep the characters for a long time, in the editions without a server.
import {useState} from "react";
import {Modal} from "../ui.jsx";
import {useApp} from "../../lib/app.jsx";
import {HOSTED, IN_SITE} from "../../lib/edition.js";
import {useT} from "../../i18n/index.js";
import {askToKeep, canUseFolder, chooseFolder, install, isTouch, isWebKit, resumeFolder, stopFolder, useKeepData} from "../../lib/keep-data.js";
import {showTime} from "../../lib/show-time.js";
import {useStateCopy} from "../../lib/state-copy.js";

/** The app with the icon of a 5etools site starts with the first page of the site. The Ledger is there only if the menu has it. */
const isInMenu = () => Boolean(document.querySelector("#navigation a[href^=\"ledger.html\"]"));

/** The way of an iPhone, an iPad or a Mac with Safari: an app with its own icon, and the file that takes the characters there. */
function WebKitSteps () {
	const t = useT();
	const addIcon = t(isTouch() ? "keep.step.home" : "keep.step.dock");
	const steps = IN_SITE
		? [t("keep.site.save"), addIcon, t("keep.site.open"), t("keep.site.load")]
		: [t("keep.step.save", {button: t("local.save")}), addIcon, t("keep.step.open"), t("keep.step.load", {button: t("local.restore")})];
	return <>
		<p className="small">{t("keep.webKitText")}</p>
		<ol className="small">{steps.map(step => <li key={step}>{step}</li>)}</ol>
		<p className="small">{t("keep.webKitThen")}</p>
	</>;
}

export function KeepDataDialog ({onClose}) {
	const t = useT();
	const {toast} = useApp();
	const {kept, folder, install: canInstall, installed} = useKeepData();
	const {trouble: copyTrouble} = useStateCopy();
	const [refused, setRefused] = useState(false);
	const [busy, setBusy] = useState(false);
	const run = async job => {
		setBusy(true);
		try {
			await job();
		} catch (e) {
			toast(e.message, "error");
		} finally {
			setBusy(false);
		}
	};
	const webKit = isWebKit();
	return <Modal title={t("keep.title")} onClose={onClose}>
		<p className="small">{t(HOSTED ? "local.noteMore.hosted" : "local.noteMore")}</p>

		<h4 className="section-title">{t("keep.browser")}</h4>
		<p className="small" data-testid="keep-state">{t(kept ? "keep.kept" : "keep.notKept")}{webKit && !installed ? ` ${t("source.safari")}` : null}</p>
		{refused && !kept ? <p className="small" role="status">{t("keep.refused")}</p> : null}
		{kept === false
			? <button type="button" className="btn btn-sm" disabled={busy} onClick={() => run(async () => setRefused(!await askToKeep()))}>
				{t("keep.ask")}
			</button>
			: null}

		{!installed && (HOSTED ? canInstall || webKit : webKit && isInMenu()) ? <>
			<h4 className="section-title">{t("keep.install")}</h4>
			{HOSTED && canInstall ? <>
				<p className="small">{t("keep.installText")}</p>
				<button type="button" className="btn btn-sm" disabled={busy} onClick={() => run(install)}>{t("keep.installNow")}</button>
			</> : <WebKitSteps />}
		</> : null}

		<h4 className="section-title">{t("keep.folder")}</h4>
		{!canUseFolder() ? <p className="small">{t("keep.folderMissing")}</p> : folder ? <>
			<p className="small" data-testid="keep-folder">
				{t("keep.folderNow", {folder: folder.name, file: folder.file})}{" "}
				{folder.at ? t("keep.folderAt", {time: showTime(folder.at)}) : t("keep.folderEmpty")}
			</p>
			<p className="small">{t("keep.folderOlder")}</p>
			{folder.noHomebrew ? <p className="small" role="status"><b>{t("local.savedNoHomebrew")}</b></p> : null}
			{folder.trouble ? <p className="small" role="status"><b>{t(`keep.trouble.${folder.trouble}`)}</b></p> : null}
			<div className="row">
				{folder.trouble === "permission"
					? <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={() => run(resumeFolder)}>{t("keep.allow")}</button>
					: null}
				{folder.trouble === "write"
					? <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={() => run(chooseFolder)}>{t("keep.choose")}</button>
					: null}
				<button type="button" className="btn btn-sm" disabled={busy} onClick={() => run(stopFolder)}>{t("keep.stop")}</button>
			</div>
		</> : <>
			<p className="small">{t("keep.folderText")}</p>
			<button type="button" className="btn btn-sm" disabled={busy} onClick={() => run(chooseFolder)}>{t("keep.choose")}</button>
		</>}

		{IN_SITE ? <>
			<h4 className="section-title">{t("state.site")}</h4>
			<p className="small" data-testid="state-copy">{t("state.siteText")}</p>
			{copyTrouble ? <p className="small" role="status"><b>{t(`state.trouble.${copyTrouble}`)}</b></p> : null}
		</> : null}
	</Modal>;
}
