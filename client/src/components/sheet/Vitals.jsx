// The row above the tabs of the sheet: hit points, death saves, the values of a fight, inspiration and hit dice.
import {useT} from "../../i18n/index.js";
import {DeathSaves, HpBox} from "./HitPoints.jsx";
import {HitDice, Inspiration, StatStrip} from "./SheetTop.jsx";
import {FormHpBox} from "./lazy-parts.js";

/** `form` is the stat block of the active Wild Shape form, or null. `boxRef` is for the tabs, which watch this row. */
export function SheetVitals ({char, st, cur, sheet, form, setState, canEdit, roll, modeOf, onShortRest, boxRef}) {
	const t = useT();
	const formPool = Boolean(st.wildShape?.pool);
	let hpBox;
	if (canEdit && formPool) hpBox = <FormHpBox char={{...char, state: st}} sheet={sheet} form={form} setState={setState} t={t} />;
	else if (canEdit) hpBox = <HpBox char={char} sheet={sheet} setState={setState} />;
	else hpBox = <div className="stat"><div className="label">{t("sheet.hp")}</div><div className="value">{cur} / {sheet.hp.max}</div></div>;
	return <div className="sheet-vitals" ref={boxRef}>
		{hpBox}
		{cur <= 0 && sheet.hp.max > 0 ? <DeathSaves st={st} sheet={sheet} setState={setState} canEdit={canEdit} roll={roll} modeOf={modeOf} /> : null}
		<StatStrip sheet={sheet} form={form} formName={st.wildShape?.name} roll={roll} modeOf={modeOf} />
		<div className="sheet-vitals__side">
			<Inspiration st={st} setState={setState} canEdit={canEdit} ruleset={char.ruleset} />
			<HitDice sheet={sheet} st={st} setState={setState} canEdit={canEdit} onRest={onShortRest} />
		</div>
	</div>;
}
