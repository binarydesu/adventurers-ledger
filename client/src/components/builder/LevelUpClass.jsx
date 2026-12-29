// The class and the hit points of the new level.
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {sourceText} from "../../lib/source-text.js";
import {classKey} from "@shared/engine/data-index.js";
import {multiclassRequirement, requirementText} from "@shared/engine/multiclass.js";
import {averageHp} from "@shared/engine/hit-points.js";
import {fmtMod} from "@shared/util.js";
import {cryptoRandInt} from "@shared/dice.js";
import {DieIcon} from "../ui.jsx";

/** The classes of the character with their next level, and the list of new classes. */
function ClassPicker ({choice, classes, onPick}) {
	const t = useT();
	const {idx} = useApp();
	const {current, chosenKey, newClasses, isNew, unmet} = choice;
	const nextLevelOf = k => (classes.find(c => c.key === k)?.level || 0) + 1;
	return <>
		<div className="chips mb">
			{current.map(k => <button key={k} className={`chip${chosenKey === k ? " on" : ""}`} onClick={() => chosenKey !== k && onPick(k)}>
				{idx.classes.get(k)?.name} {nextLevelOf(k)}
			</button>)}
		</div>
		{newClasses.length ? <label className="row small">{t("levelup.newClass")}:
			<select value={isNew ? chosenKey : ""} onChange={e => onPick(e.target.value || null)}>
				<option value="">{"—"}</option>
				{newClasses.map(c => {
					const text = requirementText(multiclassRequirement(c));
					return <option key={classKey(c)} value={classKey(c)}>{c.name} ({sourceText(idx, c.source)}){text ? ` — ${text}` : ""}</option>;
				})}
			</select>
		</label> : null}
		{unmet.map(n => <div key={n.name} className="alert alert-warning mt" data-testid="multiclass-warning">
			{t("warn.multiclassPrereq", {cls: n.name})} ({requirementText(n.requirement)})
		</div>)}
	</>;
}

/** `mode` is "avg" or "roll". A party can allow the average only. */
function HpPicker ({faces, mode, rolled, onMode, onRolled, averageOnly, con}) {
	const t = useT();
	const roll = () => {
		onMode("roll");
		onRolled(cryptoRandInt(faces));
	};
	return <div className="row">
		<button className={`btn btn-sm${mode === "avg" ? " active" : ""}`} onClick={() => onMode("avg")}>{t("levelup.avg", {n: averageHp(faces)})}</button>
		{averageOnly
			? <span className="small muted">{t("levels.averageHp")}</span>
			: <button className={`btn btn-sm${mode === "roll" ? " active" : ""}`} onClick={roll}><DieIcon /> {t("levelup.roll", {die: `d${faces}`})}</button>}
		{mode === "roll" && rolled ? <span>{t("levelup.rolled", {n: rolled})}</span> : null}
		<span className="muted small">{t("levelup.plusCon", {mod: fmtMod(con)})}</span>
	</div>;
}

export function LevelUpClass ({choice, sheet, onPick, hpMode, rolled, onMode, onRolled, averageOnly}) {
	const t = useT();
	const faces = choice.chosen?.hd?.faces || 8;
	return <div className="panel"><div className="panel__body">
		<h3>{t("levelup.class")}</h3>
		<ClassPicker choice={choice} classes={sheet.classes} onPick={onPick} />
		<h3 className="mt">{t("levelup.hp")}</h3>
		<HpPicker faces={faces} mode={hpMode} rolled={rolled} onMode={onMode} onRolled={onRolled} averageOnly={averageOnly} con={sheet.mod.con} />
	</div></div>;
}
