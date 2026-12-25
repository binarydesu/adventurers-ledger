// The pool of the variant "spell points" on the Spells tab: the counter, and one row for each level of a slot. A cast
// spends points by itself. The buttons are for features that use a spell slot or give one back.
import {useT} from "../i18n/index.js";
import {Counter} from "./Counter.jsx";
import {spellLevelLabel} from "../lib/format.js";
import {HIGH_LEVEL, canMakeSlot, canReturnSlot, makeSlot, pointCost, returnSlot, setPoints, spentPoints} from "@shared/engine/spell-points.js";

export function SpellPoints ({casting, state, setState}) {
	const t = useT();
	const {slots, points} = casting;
	const {used, high, left} = spentPoints(state, slots);
	return <div className="panel spell-pool" data-testid="spell-points">
		<div className="panel__head"><h3 className="panel__title">{t("points.title")}</h3><Counter max={points.max} used={used} meter label={t("points.title")} onSet={v => setState(s => setPoints(s, slots, v))} /></div>
		<div className="panel__body">
			<p className="small muted">{t("points.hint")}{points.level >= HIGH_LEVEL ? ` ${t("points.hintHigh", {level: HIGH_LEVEL})}` : ""}</p>
			<ul className="list-plain spell-points">{Array.from({length: points.level}, (_, i) => i + 1).map(level => {
				const [cost, name, made] = [pointCost(level), spellLevelLabel(level), high.includes(level)];
				const [free, back] = [canMakeSlot(state, slots, level), canReturnSlot(state, slots, level)];
				return <li key={level}>
					<span className="grow"><b>{name}</b> <span className="muted">{t("points.cost", {n: cost})}{made ? ` · ${t("points.made")}` : ""}</span></span>
					<button type="button" className="btn btn-xs" disabled={!free} title={free ? undefined : t(made ? "points.madeHelp" : "points.short", {left})} aria-label={t("points.useLabel", {level: name})} onClick={() => setState(s => makeSlot(s, slots, level))}>{t("points.use")}</button>
					<button type="button" className="btn btn-xs" disabled={!back} title={back ? undefined : t("points.nothingBack")} aria-label={t("points.backLabel", {level: name})} onClick={() => setState(s => returnSlot(s, slots, level))}>{t("points.back")}</button>
				</li>;
			})}</ul>
		</div>
	</div>;
}
