// The row above the tabs of the sheet: hit points, death saves, the values of a fight, inspiration and hit dice.
import {useState} from "react";
import {useT} from "../../i18n/index.js";
import {DeathSaves, HpBox} from "./HitPoints.jsx";
import {HitDice, Inspiration, StatStrip} from "./SheetTop.jsx";
import {FormHpBox, MovementDialog} from "./lazy-parts.js";

/** `boxRef` is for the tabs, which watch this row. */
export function SheetVitals ({char, st, cur, sheet, setState, canEdit, roll, modeOf, onShortRest, boxRef, idx, policy}) {
	const t = useT();
	const [showsMovement, setShowsMovement] = useState(false);
	const formPool = Boolean(st.wildShape?.pool);
	let hpBox;
	if (canEdit && formPool) hpBox = <FormHpBox char={{...char, state: st}} sheet={sheet} setState={setState} t={t} />;
	else if (canEdit) hpBox = <HpBox char={char} sheet={sheet} setState={setState} />;
	else hpBox = <div className="stat"><div className="label">{t("sheet.hp")}</div><div className="value">{cur} / {sheet.hp.max}</div></div>;
	return <div className="sheet-vitals" ref={boxRef}>
		{hpBox}
		{cur <= 0 && sheet.hp.max > 0 ? <DeathSaves st={st} sheet={sheet} setState={setState} canEdit={canEdit} roll={roll} modeOf={modeOf} /> : null}
		<StatStrip sheet={sheet} roll={roll} modeOf={modeOf} onMovement={() => setShowsMovement(true)} />
		{showsMovement ? <MovementDialog char={{...char, state: st}} sheet={sheet} idx={idx} policy={policy} roll={roll}
			setState={canEdit ? setState : null} onClose={() => setShowsMovement(false)} /> : null}
		<div className="sheet-vitals__side">
			<Inspiration st={st} setState={setState} canEdit={canEdit} ruleset={char.ruleset} />
			<HitDice sheet={sheet} st={st} setState={setState} canEdit={canEdit} onRest={onShortRest} />
		</div>
	</div>;
}
