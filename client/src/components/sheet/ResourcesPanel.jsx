// The counted resources of the sheet: uses of features, charges of items and own resources.
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {aboutFeature} from "@shared/engine/text-numbers.js";
import {setSpent, spentUses} from "@shared/engine/counters.js";
import {Counter} from "../Counter.jsx";

/** "New day: +1d6+1" for the charges of an item, "Long rest" and so on for the other resources. */
function rechargeText (t, r) {
	return r.amount ? t("sheet.recharge.dayAmount", {amount: r.amount}) : t(`sheet.recharge.${r.recharge}`);
}

/** The entry that a click on a resource shows: a spell, an item or the feature it comes from. */
function detailsOfResource (r, char, {sheet, features, idx}) {
	// The resource name opens the feature it comes from. The label can differ ("Lay on Hands (pool)"), so the origin counts too.
	const entry = r.origin?.type === "item" && r.origin.entryId ? char.inventory?.find(e => e.id === r.origin.entryId) : null;
	const item = entry ? idx.items.get(entry.ref) || idx.baseitems.get(entry.ref) : null;
	const feature = item ? null : features?.find(f => f.name === r.name) || features?.find(f => f.name === r.origin?.name);
	const spell = r.origin?.spell ? idx.spells.get(r.origin.spell) : null;
	if (spell) return {kind: "spell", entity: spell};
	if (item) return {kind: "item", entity: item, about: aboutFeature({}, sheet)};
	if (feature) return {kind: "feature", entity: feature, about: aboutFeature(feature, sheet)};
	return null;
}

export function ResourcesPanel ({char, sheet, setState, features, idx}) {
	const t = useT();
	const {setPopover} = useApp();
	if (!sheet.resources.length) return null;
	const nameOf = r => {
		const details = detailsOfResource(r, char, {sheet, features, idx});
		if (!details) return <b>{r.name}</b>;
		return <button type="button" className="plain-btn attack-name" title={t("common.details")} onClick={() => setPopover(details)}>
			<b>{r.name}</b> <span className="small muted">ⓘ</span>
		</button>;
	};
	const setUsed = (r, n) => setState(s => {
		setSpent(s, r, n);
	});
	return <div className="panel">
		<div className="panel__head"><h3 className="panel__title">{t("sheet.resources")}</h3></div>
		<div className="panel__body"><ul className="list-plain">{sheet.resources.map(r => <li key={r.id}>
			<span className="grow">
				{nameOf(r)}{" "}
				<span className="small muted">({r.origin?.spell ? `${t("sheet.resourceSpell")}, ` : ""}{rechargeText(t, r)})</span>
			</span>
			{r.unlimited
				? <span className="small">{t("sheet.unlimited")}</span>
				: <Counter max={r.max} used={spentUses(char.state, r)} label={r.name} onSet={n => setUsed(r, n)} />}
		</li>)}</ul></div>
	</div>;
}
