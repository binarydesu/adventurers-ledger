// Advantage and disadvantage without modifier keys (touch screens). Shift and Ctrl (Cmd on a Mac) still work with a mouse.
import {useT} from "../../i18n/index.js";
import {disadvantageKey} from "../../lib/roll-keys.js";

/** `conditions`: a condition changes rolls, so the next roll can leave it out. */
export function RollModeBar ({mode, onMode, conditions, ignoreConditions, onIgnoreConditions}) {
	const t = useT();
	return <div className="row roll-mode no-print" role="group" aria-label={t("sheet.rollMode")}>
		<span className="small muted roll-mode__name">{t("sheet.rollMode")}:</span>
		<span className="btn-group">
			{["normal", "advantage", "disadvantage"].map(m => <button key={m} type="button" className={`btn btn-sm${mode === m ? " active" : ""}`}
				aria-pressed={mode === m} onClick={() => onMode(m)}>{t(`sheet.rollMode.${m}`)}</button>)}
		</span>
		<span className="small muted hide-touch">{t("sheet.rollModeKeys", {key: disadvantageKey()})}</span>
		{conditions
			? <button type="button" className={`btn btn-sm${ignoreConditions ? " active" : ""}`} aria-pressed={ignoreConditions}
				title={t("sheet.ignoreConditionsHelp")} onClick={() => onIgnoreConditions(!ignoreConditions)}>{t("sheet.ignoreConditions")}</button>
			: null}
	</div>;
}
