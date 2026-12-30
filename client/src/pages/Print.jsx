// Printer-friendly character sheet (use the browser's "Save as PDF").
import {useEffect, useMemo, useState} from "react";
import {useApp} from "../lib/app.jsx";
import {useT} from "../i18n/index.js";
import {useCharacter} from "../lib/character.js";
import {PageWait} from "../components/ui.jsx";
import {Entries} from "../components/Entries.jsx";
import {PrintStats} from "../components/sheet/PrintStats.jsx";
import {PrintSpells} from "../components/sheet/PrintSpells.jsx";
import {sheetSpells} from "@shared/engine/spell-list.js";
import {aboutFeature} from "@shared/engine/text-numbers.js";
import {downloadSheetPdf} from "../lib/pdf-part.js";
import {OfficialSheetDialog} from "../components/sheet/lazy-parts.js";
import {SpellCards} from "../components/sheet/SpellCards.jsx";

export function PrintPage ({id}) {
	const t = useT();
	const {idx, toast} = useApp();
	const C = useCharacter(id);
	const [official, setOfficial] = useState(false);
	const [view, setView] = useState("sheet");
	const spells = useMemo(() => (C.result && idx ? sheetSpells(C.result, idx) : []), [C.result, idx]);
	useEffect(() => {
		document.title = C.char?.name ? `${C.char.name} - ${t("app.name")}` : t("app.name");
		return () => (document.title = t("app.name"));
	}, [C.char?.name, t]);
	if (C.error || !C.char || !C.result) return <PageWait error={C.error} retry={C.reload} />;
	const {char, result} = C;
	const s = result.sheet;
	const {missing} = s.spellcasting;
	const d = char.details || {};
	const hasSpells = spells.some(x => x.ready.length || x.book.length);
	const choice = hasSpells ? <div className="row no-print mb print-choice" role="group" aria-label={t("cards.what")}>
		{["sheet", "cards"].map(v => <button key={v} type="button" className={`btn${view === v ? " active" : ""}`} aria-pressed={view === v}
			onClick={() => setView(v)}>{t(`cards.view.${v}`)}</button>)}
		{view === "cards" ? <a href={`#/c/${id}/sheet`}>{t("common.back")}</a> : null}
	</div> : null;
	if (hasSpells && view === "cards") return <div className="print">{choice}<SpellCards result={result} idx={idx} spells={spells} /></div>;
	return <div className="print">
		{choice}
		<div className="row no-print mb">
			<button className="btn btn-primary" onClick={() => window.print()}>{t("sheet.print")}</button>
			<button className="btn" onClick={() => downloadSheetPdf({char, result, idx, t, toast})}>{t("pdf.download")}</button>
			<button className="btn" onClick={() => setOfficial(true)}>{t("pdf.official.button")}</button>
			<a href={`#/c/${id}/sheet`}>{t("common.back")}</a>
		</div>
		{official ? <OfficialSheetDialog char={char} result={result} idx={idx} onClose={() => setOfficial(false)} /> : null}
		<PrintStats char={char} sheet={s} />
		{spells.length || missing.length ? <PrintSpells spellcasting={s.spellcasting} spells={spells} /> : null}
		<div className="print-page"><div className="stats">
			<div className="stats__name"><span>{t("sheet.features")}</span></div>
			{result.features.filter(f => !f.hiddenInList).map((f, i) => <div key={i}>
				<h4 className="rd__h rd__h--2">{f.name}</h4><Entries entries={f.entries} ctx={{about: aboutFeature(f, s)}} />
			</div>)}
			{d.backstory ? <><h4 className="rd__h rd__h--1">{t("details.backstory")}</h4><p style={{whiteSpace: "pre-wrap"}}>{d.backstory}</p></> : null}
		</div></div>
	</div>;
}
