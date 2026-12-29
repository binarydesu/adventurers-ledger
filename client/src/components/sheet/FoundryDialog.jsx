// The export for Foundry VTT: the actor file, and the macro that completes the character with the module Plutonium.
import {useRef} from "react";
import {Modal} from "../ui.jsx";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {downloadJson} from "../../lib/download.js";
import {exportFoundryActor, foundryFileName} from "@shared/foundry/export.js";
import macro from "../../foundry/plutonium-macro.js?raw";

export function FoundryDialog ({char, result, idx, onClose}) {
	const t = useT();
	const {session, toast} = useApp();
	const text = useRef(null);
	const download = () => {
		// The picture of the character is not part of the file.
		downloadJson(foundryFileName(char.name), exportFoundryActor(char, result, idx, {website: session?.fivetoolsUrl || null}));
		toast(t("foundry.downloaded"), "success");
	};
	const copy = async () => {
		try {
			await navigator.clipboard.writeText(macro);
		} catch {
			// Without HTTPS, the browser has only the old way.
			text.current.select();
			document.execCommand("copy");
		}
		toast(t("foundry.macroCopied"), "success");
	};
	return <Modal title={t("foundry.title")} onClose={onClose}>
		<p className="small">{t("foundry.intro")}</p>
		<button type="button" className="btn btn-primary mb" onClick={download}>{t("foundry.download")}</button>
		<h4 className="section-title">{t("foundry.plutonium")}</h4>
		<p className="small">{t("foundry.plutoniumText")}</p>
		<ol className="small">
			<li>{t("foundry.step1")}</li>
			<li>{t("foundry.step2")}</li>
			<li>{t("foundry.step3")}</li>
		</ol>
		<textarea ref={text} readOnly rows={4} value={macro} aria-label={t("foundry.macro")} />
		<div className="row mt"><button type="button" className="btn" onClick={copy}>{t("foundry.copyMacro")}</button></div>
		<p className="small muted">{t("foundry.macroRight")}</p>
	</Modal>;
}
