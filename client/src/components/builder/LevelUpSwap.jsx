// The choices that the new level lets the player replace.
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {sourceText} from "../../lib/source-text.js";
import {spellLevelLabel} from "../../lib/format.js";

/** One choice that the new level lets the player replace: the old entry and the new one. */
function SwapRow ({swap, value, onChange}) {
	const t = useT();
	const {idx} = useApp();
	const name = t(swap.labelKey, swap.params);
	const levels = [...new Set(swap.options.map(o => o.level ?? null))];
	const option = o => <option key={o.value} value={o.value}>{o.label}{o.source ? ` (${sourceText(idx, o.source)})` : ""}</option>;
	const ofLevel = l => <optgroup key={l} label={spellLevelLabel(l || 0)}>{swap.options.filter(o => (o.level ?? null) === l).map(option)}</optgroup>;
	const pickOld = from => onChange(from ? {from, to: value?.to || ""} : null);
	return <div className="level-swap" data-testid="level-swap">
		<span className="level-swap__label">{name}</span>
		<select value={value?.from || ""} aria-label={t("levelup.swapFrom", {name})} onChange={e => pickOld(e.target.value)}>
			<option value="">{t("levelup.swapKeep")}</option>
			{swap.value.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
		</select>
		{value?.from ? <>
			<span className="small">{t("levelup.swapWith")}</span>
			<select value={value.to} aria-label={t("levelup.swapTo", {name})} onChange={e => onChange({...value, to: e.target.value})}>
				<option value="">{t("levelup.swapPick")}</option>
				{levels.length > 1 ? levels.map(ofLevel) : swap.options.map(option)}
			</select>
		</> : null}
	</div>;
}

/** `values` is {decision id: {from, to}}. */
export function LevelUpSwaps ({offered, values, onChange}) {
	const t = useT();
	return <div className="panel"><div className="panel__head"><h3 className="panel__title">{t("levelup.swap")}</h3></div><div className="panel__body">
		<p className="small muted">{t("levelup.swapHint")}</p>
		{offered.map(s => <SwapRow key={s.id} swap={s} value={values[s.id]} onChange={v => onChange({...values, [s.id]: v})} />)}
	</div></div>;
}
