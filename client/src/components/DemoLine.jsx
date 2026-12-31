// The line at the top of each page of the demo. Its dialog has the two notices that the license of the free rules asks for.
import {useState} from "react";
import {endDemo} from "../lib/demo.js";
import {Modal} from "./ui.jsx";
import {useT} from "../i18n/index.js";

/** The words of the notices are the ones that the documents give. Do not change or translate them. */
const SRD_NOTICES = [
	"This work includes material from the System Reference Document 5.2 (“SRD 5.2”) by Wizards of the Coast LLC, "
	+ "available at https://www.dndbeyond.com/srd. "
	+ "The SRD 5.2 is licensed under the Creative Commons Attribution 4.0 International License, "
	+ "available at https://creativecommons.org/licenses/by/4.0/legalcode.",
	"This work includes material taken from the System Reference Document 5.1 (“SRD 5.1”) by Wizards of the Coast LLC "
	+ "and available at https://dnd.wizards.com/resources/systems-reference-document. "
	+ "The SRD 5.1 is licensed under the Creative Commons Attribution 4.0 International License "
	+ "available at https://creativecommons.org/licenses/by/4.0/legalcode.",
];

export function DemoLine () {
	const t = useT();
	const [ending, setEnding] = useState(false);
	const [showSources, setShowSources] = useState(false);
	return <div className="demo-line no-print" role="region" aria-label={t("demo.name")}>
		<span className="demo-line__text">
			{t("demo.line")}
			{" "}<button type="button" className="btn btn-sm btn-link" onClick={() => setShowSources(true)}>{t("demo.sources")}</button>
		</span>
		<button type="button" className="btn btn-sm" disabled={ending} onClick={() => {
			setEnding(true);
			endDemo();
		}}>{t("demo.end")}</button>
		{showSources ? <Modal title={t("demo.sources.title")} onClose={() => setShowSources(false)}>
			<p>{t("demo.sources.intro")}</p>
			{SRD_NOTICES.map(notice => <p key={notice} className="demo-notice" lang="en">{notice}</p>)}
			<p>{t("demo.sources.changes")}</p>
		</Modal> : null}
	</div>;
}
