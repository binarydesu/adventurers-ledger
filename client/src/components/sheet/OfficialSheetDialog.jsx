// Fills the player's own copy of the official character sheet. The file stays in the browser.
import {useEffect, useState} from "react";
import {Modal, Spinner} from "../ui.jsx";
import {useT} from "../../i18n/index.js";
import {fillOfficialSheet, OFFICIAL_SHEET_URL} from "@shared/pdf/sheet-template.js";
import {pdfFileName} from "@shared/pdf/sheet-pdf.js";
import {FORM_LIMITS} from "@shared/pdf/pdf-form.js";
import {downloadPdfBytes} from "../../lib/pdf-download.js";
import {loadTemplate, saveTemplate, forgetTemplate} from "../../lib/template-store.js";

/** What the sheet has no room for, as lines for the player. */
function leftLines (left, t) {
	return [
		left.attacks.length ? t("pdf.official.leftAttacks", {names: left.attacks.join(", ")}) : "",
		left.spells.length ? t("pdf.official.leftSpells", {names: left.spells.join(", ")}) : "",
		left.attuned.length ? t("pdf.official.leftAttuned", {names: left.attuned.join(", ")}) : "",
		left.features ? t("pdf.official.leftFeatures") : "",
	].filter(Boolean);
}

export function OfficialSheetDialog ({char, result, idx, onClose}) {
	const t = useT();
	const [saved, setSaved] = useState(undefined); // undefined: not read yet. null: no file.
	const [error, setError] = useState("");
	const [done, setDone] = useState(null); // The lines about what did not fit.
	const [kept, setKept] = useState(true);
	const [busy, setBusy] = useState(false);
	useEffect(() => {
		loadTemplate().then(setSaved);
	}, []);

	const create = async template => {
		setBusy(true);
		setError("");
		setDone(null);
		try {
			const {bytes, left} = await fillOfficialSheet({template: template.bytes, char, result, idx, t});
			downloadPdfBytes(bytes, pdfFileName(char.name).replace(/\.pdf$/, "-sheet.pdf"));
			setDone(leftLines(left, t));
			return true;
		} catch (e) {
			console.error("Official sheet export failed", e);
			setError(e.code === "template" ? t("pdf.official.wrongFile") : `${t("pdf.failed")} ${e.message}`);
			return false;
		} finally {
			setBusy(false);
		}
	};

	const choose = async event => {
		const input = event.target;
		const file = input.files?.[0];
		input.value = "";
		if (!file) return;
		if (file.size > FORM_LIMITS.bytes) return setError(t("pdf.official.wrongFile"));
		const template = {name: file.name.slice(0, 120), bytes: new Uint8Array(await file.arrayBuffer())};
		if (!await create(template)) return;
		setKept(await saveTemplate(template));
		setSaved(template);
	};

	return <Modal title={t("pdf.official.title")} onClose={onClose}>
		<p className="small">{t("pdf.official.intro")} <a href={OFFICIAL_SHEET_URL} target="_blank" rel="noopener noreferrer">{t("pdf.official.get")}</a></p>
		{saved === undefined ? <Spinner label={t("common.loading")} /> : null}
		{saved ? <>
			<p className="small muted">{t(kept ? "pdf.official.saved" : "pdf.official.notSaved", {name: saved.name})}</p>
			<div className="row mb">
				<button type="button" className="btn btn-primary" disabled={busy} onClick={() => create(saved)}>{t("pdf.official.create")}</button>
				<button type="button" className="btn" disabled={busy} onClick={async () => {
					await forgetTemplate();
					setSaved(null);
					setDone(null);
				}}>{t("pdf.official.forget")}</button>
			</div>
		</> : null}
		{saved !== undefined ? <label className="field">
			<span>{t(saved ? "pdf.official.chooseOther" : "pdf.official.choose")}</span>
			<input type="file" accept="application/pdf,.pdf" disabled={busy} onChange={choose} />
		</label> : null}
		{busy ? <Spinner label={t("common.loading")} /> : null}
		{error ? <div className="alert alert-danger" role="alert">{error}</div> : null}
		{done ? <div className="alert alert-success" role="status">
			<div>{t("pdf.official.done")}</div>
			{done.length ? <ul>{done.map(line => <li key={line}>{line}</li>)}</ul> : null}
		</div> : null}
	</Modal>;
}
