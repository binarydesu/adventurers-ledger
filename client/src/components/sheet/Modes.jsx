// The Mode of a feature, for example the model of an armor: what the player picks during play. The rules are in
// @shared/engine/modes.js. The Features tab and the dialog of a rest show it.
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {aboutFeature} from "@shared/engine/text-numbers.js";
import {setMode} from "@shared/engine/modes.js";
import {capital} from "@shared/util.js";

/** One Mode as a labeled list. `none` is the text for no pick. Without `onPick`, it is only text. With `sheet`, the name opens the text of the feature. */
export function ModeField ({mode, value = mode.value, onPick, sheet = null, none: noneText}) {
	const t = useT();
	const {setPopover} = useApp();
	const none = noneText || t("sheet.modeNone");
	return <div className="mode-field" data-testid="mode">
		{sheet ? <button type="button" className="plain-btn attack-name" title={t("common.details")}
			onClick={() => setPopover({kind: "feature", entity: mode.feature, about: aboutFeature(mode.feature, sheet)})}>
			<b>{mode.name}</b>{" "}
			<span className="small muted">ⓘ</span>
		</button> : <b>{mode.name}</b>}
		{onPick ? <select aria-label={mode.name} value={value || ""} onChange={e => onPick(e.target.value || null)}>
			<option value="">{none}</option>
			{mode.options.map(o => <option key={o.value} value={o.value}>{capital(o.label)}</option>)}
		</select> : <span className={value ? "" : "muted"}>{capital(mode.options.find(o => o.value === value)?.label || none)}</span>}
	</div>;
}

/** The Modes of one group of features on the sheet. `setState` is null for somebody who cannot change the play state. */
export function ModeList ({modes, setState, sheet}) {
	return modes.map(mode => <ModeField key={mode.id} mode={mode} sheet={sheet}
		onPick={setState ? value => setState(s => setMode(s, mode.id, value)) : null} />);
}
