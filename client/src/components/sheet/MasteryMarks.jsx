// The marks of a figure for a weapon mastery, such as "Vex, from Mira": the labels that show them, and the lists that set
// them. A mark reminds the table. What it is made of stands in @shared/mastery-marks.js.
import {useState} from "react";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {MAX_MARKS, isSameMark} from "@shared/mastery-marks.js";
import {masteryOf} from "@shared/engine/mastery-rules.js";
import {displayName} from "@shared/util.js";

/** The name of the mastery of a mark. The data can lack it, for example homebrew that is gone. */
export const markName = (idx, mark) => idx?.itemMasteries.get(mark.mastery)?.name || displayName(mark.mastery.split("|")[0]);

/** Who set the mark and when it ends: "from Mira, until the end of their next turn". */
export const markText = (t, {by, until}) => (by ? t(`marks.from.${until}`, {name: by}) : t(`marks.until.${until}`));

/** What the window with the rule of a mastery shows, or null without a text in the data. */
export function masteryPopover (idx, key) {
	const {entity} = masteryOf(idx, key);
	return entity ? {kind: "feature", entity: {name: entity.name, source: entity.source, entries: entity.entries}} : null;
}

/** The marks of a figure as labels. A click opens the rule. `who` is the name of the figure. */
export function MarkLabels ({marks, who}) {
	const t = useT();
	const {idx, setPopover} = useApp();
	if (!marks?.length) return null;
	return <span className="cond-list" role="group" aria-label={t("marks.of", {name: who})}>
		{marks.map(mark => {
			const text = <><b>{markName(idx, mark)}</b> {markText(t, mark)}</>;
			const rule = idx ? masteryPopover(idx, mark.mastery) : null;
			return rule
				? <button key={mark.id} type="button" className="cond-chip cond-chip--mark" title={t("common.details")}
					onClick={() => setPopover(rule)}>{text}</button>
				: <span key={mark.id} className="cond-chip cond-chip--mark">{text}</span>;
		})}
	</span>;
}

/**
 * Sets the marks of a figure in the initiative: the DM selects the attacker and then the masteries. `attackers` are the
 * other figures, and `first` is the id of the one that the list starts with. `offered` comes from `lastingMasteries`.
 */
export function MarkPicker ({offered, marks, attackers, first, onToggle}) {
	const t = useT();
	const [chosen, setChosen] = useState(first || "");
	const attacker = attackers.find(c => c.id === chosen);
	const from = attacker ? {by: attacker.name, byId: attacker.id} : {};
	return <section className="mark-picker">
		<h4 className="section-title">{t("effects.title")}</h4>
		<label className="row small mark-picker__from">{t("marks.attacker")}
			<select value={attacker ? chosen : ""} onChange={e => setChosen(e.target.value)}>
				<option value="">{t("marks.nobody")}</option>
				{attackers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
			</select>
		</label>
		<div className="chips">{offered.map(({key, name, until}) => {
			const mark = {mastery: key, until, ...from};
			const isOn = marks.some(m => isSameMark(m, mark));
			return <button key={key} type="button" className={`chip${isOn ? " on" : ""}`} aria-pressed={isOn} disabled={!isOn && marks.length >= MAX_MARKS}
				title={markText(t, mark)} onClick={() => onToggle(mark, name, isOn)}>{name}</button>;
		})}</div>
		<MarkList marks={marks} onEnd={onToggle} />
	</section>;
}

/** All marks of a figure in the dialog, each with its end and a button that removes it. */
function MarkList ({marks, onEnd}) {
	const t = useT();
	const {idx} = useApp();
	return <ul className="list-plain">{marks.map(mark => {
		const name = markName(idx, mark);
		return <li key={mark.id} className="effect-row">
			<span className="grow"><b>{name}</b> <span className="small muted">{markText(t, mark)}</span></span>
			<button type="button" className="btn btn-sm" aria-label={t("marks.endOf", {name, text: markText(t, mark)})}
				onClick={() => onEnd(mark, name, true)}>{t("effects.end")}</button>
		</li>;
	})}</ul>;
}

/** The masteries in the dialog "Add an effect" of a character. The player or the DM types who attacked. */
export function MarkRows ({offered, count, onAdd}) {
	const t = useT();
	const [by, setBy] = useState("");
	if (!offered.length) return null;
	const from = by.trim() ? {by: by.trim()} : {};
	return <>
		<h4 className="section-title">{t("marks.title")}</h4>
		<p className="small muted">{t("marks.help")}</p>
		<label className="row small mark-picker__from">{t("marks.attacker")}
			<input type="text" maxLength={80} value={by} placeholder={t("marks.attackerHint")} onChange={e => setBy(e.target.value)} />
		</label>
		<ul className="list-plain">{offered.map(({key, name, until}) => <li key={key} className="effect-row">
			<span className="grow"><b>{name}</b> <span className="small muted effect-row__text">{t(`marks.until.${until}`)}</span></span>
			<button type="button" className="btn btn-sm" disabled={count >= MAX_MARKS} aria-label={t("effects.addOf", {name})}
				onClick={() => onAdd({mastery: key, until, ...from})}>{t("common.add")}</button>
		</li>)}</ul>
	</>;
}
