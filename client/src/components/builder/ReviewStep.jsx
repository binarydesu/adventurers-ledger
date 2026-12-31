// The builder step "Review": what is still open, the warnings of the rules, and the character in short.
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {stepLabel, stepOf} from "../../lib/builder-steps.js";
import {fill, open} from "@shared/engine/decisions.js";
import {equipmentMissing} from "@shared/engine/equipment.js";
import {randomStartingEquipment} from "@shared/engine/random-character.js";
import {DieIcon} from "../ui.jsx";
import {warningText} from "../sources/Findings.jsx";
import {ReviewOverview} from "./ReviewOverview.jsx";

export function ReviewStep ({ctx}) {
	const t = useT();
	const {idx} = useApp();
	const {char, update, result} = ctx;
	const missing = open(result);
	const noGear = equipmentMissing(char, idx);
	const fillAll = () => {
		const next = fill(char, idx, {sourcePolicy: ctx.policy}).char;
		update(equipmentMissing(next, idx) ? randomStartingEquipment(next, idx, {sourcePolicy: ctx.policy}) : next);
	};
	return <>
		<h3 className="section-title">{t("builder.readyTitle")}</h3>
		{!missing.length && !noGear ? <div className="alert alert-success">{t("builder.ready")}</div> : <>
			<p>{t("builder.notReady", {n: missing.length + (noGear ? 1 : 0)})}</p>
			<ul className="checklist">
				{missing.map(c => <li key={c.id}>
					<a href={`#/c/${ctx.id}/build/${stepOf(c)}`}>{t(stepLabel(stepOf(c), char.ruleset))}</a>
					{c.id === stepOf(c) ? null : `: ${t(c.labelKey, c.params)}`}
				</li>)}
				{noGear ? <li><a href={`#/c/${ctx.id}/build/equipment`}>{t("builder.step.equipment")}</a>: {t("builder.gearOpen")}</li> : null}
			</ul>
			<button className="btn" onClick={fillAll}><DieIcon /> {t("builder.randomRest")}</button>
		</>}
		{result.warnings.length ? <>
			<h3 className="section-title">{t("builder.warnings")}</h3>
			<ul>{result.warnings.map((w, i) => <li key={i} className="small">{warningText(t, w)}</li>)}</ul>
		</> : null}
		<h3 className="section-title">{t("builder.summary")}</h3>
		<ReviewOverview id={ctx.id} char={char} result={result} />
	</>;
}
