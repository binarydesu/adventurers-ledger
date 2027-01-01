// The head of the sheet: picture, name, experience points, and the buttons with their menu and dialogs.
import {useState} from "react";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {navigate} from "../../lib/router.js";
import {usePhone} from "../../lib/narrow.js";
import {downloadSheetPdf} from "../../lib/pdf-part.js";
import {countedXp} from "@shared/leveling.js";
import {PortraitPicker} from "../portrait/Portrait.jsx";
import {XpLine} from "../party/Levels.jsx";
import {Icon} from "../ui.jsx";
import {MoreMenu} from "./SheetTop.jsx";
import {restTime} from "./RestDialog.jsx";
import {NumbersDialog} from "./NumbersDialog.jsx";
import {FoundryDialog, OfficialSheetDialog, SourcesDialog} from "./lazy-parts.js";

/** Name, classes, rules version, party and experience points. */
function NameBlock ({C, setState}) {
	const t = useT();
	const {char, leveling, readOnly} = C;
	const {sheet} = C.result;
	const classes = sheet.classes.map(c => `${c.name} ${c.level}${c.subclass ? ` (${c.subclass.name})` : ""}`).join(" / ");
	const setXp = xp => setState(s => {
		s.xp = xp;
	});
	const stopXp = () => setState(s => {
		delete s.xp;
	});
	return <div className="grow">
		<div className="sheet-name-row">
			<div className="sheet-name">{char.name || t("common.unnamed")}</div>
			{C.unsaved ? <span className="small text-danger no-print" role="status">{t("common.notSaved")}</span> : null}
		</div>
		<div className="muted">
			{[sheet.species?.name, classes, sheet.background?.name].filter(Boolean).join(" · ")} <span className="pill">{char.ruleset}</span>{" "}
			{C.party ? <a className="pill" href={`#/party/${C.party.id}`}>{t("sheet.party", {name: C.party.name})}</a> : null}
		</div>
		{leveling.level && (leveling.byXp || leveling.xp !== null)
			? <XpLine leveling={leveling} onSet={!readOnly && leveling.ownXp ? setXp : null} onStop={!readOnly && !leveling.byXp ? stopXp : null} />
			: null}
	</div>;
}

/**
 * The buttons of the sheet. `levelUp` lights up the button for the next level. `onRest(kind)` opens the dialog of a
 * rest, "short" or "long".
 */
function SheetActions ({id, C, shownSheet, idx, setState, update, levelUp, onRest}) {
	const t = useT();
	const {toast} = useApp();
	const phone = usePhone();
	const [official, setOfficial] = useState(false);
	const [foundry, setFoundry] = useState(false);
	const [sources, setSources] = useState(false);
	const [numbers, setNumbers] = useState(false);
	const {char, result, leveling, readOnly, canEditState} = C;
	// How long the rests take, when the party plays with a variant for them.
	const {rests} = C.policy.variants || {};
	const restTitle = key => {
		if (!rests || !key.endsWith("Rest")) return undefined;
		return t("rest.takesTime", {time: restTime(t, key === "sheet.longRest" ? "long" : "short", rests)});
	};
	// A phone has no space for a row of buttons, so these stand in the menu there.
	const restActions = [["sheet.shortRest", "hourglass", () => onRest("short")], ["sheet.longRest", "moon", () => onRest("long")]];
	const editActions = [["sheet.levelUp", "levelup", () => navigate(`/c/${id}/levelup`)], ["sheet.edit", "build", () => navigate(`/c/${id}/build`)]];
	const actions = [...(canEditState ? restActions : []), ...(readOnly ? [] : editActions)];
	const glow = key => (levelUp && key === "sheet.levelUp" ? " btn-glow" : "");
	const startXp = () => setState(s => {
		s.xp = countedXp(0, leveling.level, leveling.steps);
	});
	return <div className="sheet-actions no-print">
		{readOnly ? <span className="pill">{t("sheet.readOnly")}</span> : null}
		{/* On a phone the button leaves the menu when a level is open, so that the player sees it. */}
		{actions.filter(([key]) => !phone || glow(key)).map(([key, , open]) => <button key={key} type="button" className={`btn btn-sm${glow(key)}`}
			title={glow(key) ? t("sheet.levelUpNow") : restTitle(key)} onClick={open}>{t(key)}</button>)}
		<MoreMenu>
			{phone
				? actions.filter(([key]) => !glow(key)).map(([key, icon, open]) => <button key={key} type="button" title={restTitle(key)} onClick={open}>
					<Icon name={icon} /> {t(key)}
				</button>)
				: null}
			<button type="button" aria-haspopup="dialog" onClick={() => setNumbers(true)}><Icon name="list" /> {t("why.title")}</button>
			{readOnly ? null : <button type="button" onClick={() => navigate(`/c/${id}/plan`)}><Icon name="eye" /> {t("plan.button")}</button>}
			{!readOnly && leveling.xp === null && leveling.ownXp && leveling.steps
				? <button type="button" onClick={startXp}><Icon name="star" /> {t("levels.xpStart")}</button>
				: null}
			{readOnly ? null : <button type="button" onClick={() => setSources(true)}><Icon name="search" /> {t("party.sources")}</button>}
			<button type="button" onClick={() => navigate(`/c/${id}/print`)}><Icon name="print" /> {t("sheet.print")}</button>
			<button type="button" onClick={() => downloadSheetPdf({char, result, idx, t, toast})}><Icon name="download" /> {t("pdf.download")}</button>
			<button type="button" onClick={() => setOfficial(true)}><Icon name="sheet" /> {t("pdf.official.button")}</button>
			<button type="button" onClick={() => setFoundry(true)}><Icon name="vtt" /> {t("sheet.exportFoundry")}</button>
		</MoreMenu>
		{numbers ? <NumbersDialog sheet={shownSheet} onClose={() => setNumbers(false)} /> : null}
		{sources ? <SourcesDialog char={char} party={C.party} update={update} onClose={() => setSources(false)} /> : null}
		{foundry ? <FoundryDialog char={char} result={result} idx={idx} onClose={() => setFoundry(false)} /> : null}
		{official ? <OfficialSheetDialog char={char} result={result} idx={idx} onClose={() => setOfficial(false)} /> : null}
	</div>;
}

/** `shownSheet` has the values that the page shows, for example of a Wild Shape form. `portraitSize` is smaller in a narrow window. */
export function SheetHead ({id, C, shownSheet, idx, setState, update, portraitSize, levelUp, onRest}) {
	const t = useT();
	const {char, readOnly} = C;
	const {sheet} = C.result;
	const classNames = sheet.classes.map(c => c.name).join(" / ");
	const setPicture = fields => update({...char, ...fields});
	return <div className="sheet-head">
		{/* It comes and goes with each change, so it takes no space. Else the page moves under the finger. */}
		{C.saving && !C.unsaved ? <span className="sheet-saving muted no-print">{t("common.saving")}</span> : null}
		<PortraitPicker id={id} char={char} classes={classNames} species={sheet.species?.name} size={portraitSize} onChange={readOnly ? null : setPicture} />
		<NameBlock C={C} setState={setState} />
		<SheetActions id={id} C={C} shownSheet={shownSheet} idx={idx} setState={setState} update={update} levelUp={levelUp} onRest={onRest} />
	</div>;
}
