// The choice of weapon mastery: a list of weapon kinds with their fixed mastery property. The list has filters
// for the property, the weapon category, melee or ranged, the age of the weapon and the source.
import {useMemo} from "react";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {Entries} from "../Entries.jsx";
import {EntityView} from "../EntityView.jsx";
import {FilterList} from "../FilterList.jsx";
import {damageType} from "../../lib/format.js";
import {parseUid, displayName} from "@shared/util.js";
import {fitsCaps} from "@shared/engine/decisions.js";

const lc = s => String(s ?? "").toLowerCase();
// Firearms of later ages are an option of some settings, so the list starts without them.
const LATE_AGES = ["modern", "futuristic"];

/** The mastery properties of a weapon: {name, entries}. `uid` is for example "Sap|XPHB". */
function masteryOf (idx, uid) {
	const text = String(uid?.uid ?? uid);
	const {key} = parseUid(text, "XPHB");
	const entry = idx.itemMasteries.get(key);
	return {name: entry?.name || text.split("|")[0], entries: entry?.entries || []};
}

function weaponRow (idx, option, t) {
	const w = idx.baseitems.get(option.value);
	const masteries = (w?.mastery || []).map(m => masteryOf(idx, m));
	const names = masteries.map(m => m.name);
	const reach = lc(w?.type).startsWith("r") ? t("pool.mastery.ranged") : t("pool.mastery.melee");
	const category = displayName(w?.weaponCategory || "");
	const damage = w?.dmg1 ? `${w.dmg1} ${w.dmgType ? damageType(w.dmgType) : ""}`.trim() : "—";
	const age = w?.age || "standard";
	return {
		key: option.value,
		name: option.label,
		weapon: w,
		masteries,
		values: {mastery: names, category: [category], reach: [reach], age: [age], source: option.source},
		cells: {name: option.label, mastery: names.join(", "), damage, category: `${category}, ${lc(reach)}`, source: option.source},
		sort: {name: option.label, mastery: names.join(", "), damage, category: `${category} ${reach}`, source: option.source},
		sub: `${category} ${lc(reach)}`,
	};
}

export function MasteryPicker ({pool, onToggle, full}) {
	const t = useT();
	const {idx, setPopover} = useApp();
	const rows = useMemo(() => pool.options.map(o => weaponRow(idx, o, t)), [idx, pool.options, t]);
	const filters = useMemo(() => {
		const group = (id, label, name = v => v) => {
			const values = [...new Set(rows.flatMap(r => [r.values[id]].flat()))].filter(Boolean).sort((a, b) => a.localeCompare(b));
			return values.length > 1 ? [{id, label, options: values.map(v => ({value: v, label: name(v)}))}] : [];
		};
		return [
			...group("mastery", t("pool.mastery.property")),
			...group("category", t("pool.mastery.category")),
			...group("reach", t("pool.mastery.reach")),
			...group("age", t("pool.mastery.age"), displayName),
			...group("source", t("filter.source")),
		];
	}, [rows, t]);
	const preset = useMemo(() => {
		const late = LATE_AGES.filter(age => rows.some(r => r.values.age.includes(age)));
		return late.length
			? {state: {age: Object.fromEntries(late.map(age => [age, "out"]))}, label: t("pool.mastery.usual"), clearLabel: t("pool.mastery.all")}
			: null;
	}, [rows, t]);
	// Every property that the list offers, with its rule.
	const rules = useMemo(() => [
		...new Map(rows.flatMap(r => r.masteries).map(m => [m.name, m])).values()
	].sort((a, b) => a.name.localeCompare(b.name)), [rows]);
	const chosen = r => pool.value.includes(r.key);

	return <>
		<p className="small muted">{t("pool.mastery.help")}</p>
		{pool.meleeOnly ? <p className="small muted">{t("pool.mastery.meleeOnly")}</p> : pool.caps?.length
			? <p className="small muted">{t("pool.mastery.capRanged", {n: pool.caps[0].limit})}</p>
			: null}
		<details className="mastery-rules mb">
			<summary>{t("pool.mastery.rules")}</summary>
			<dl>{rules.map(m => <div key={m.name}><dt>{m.name}</dt><dd><Entries entries={m.entries} /></dd></div>)}</dl>
		</details>
		<FilterList rows={rows} filters={filters} preset={preset}
			columns={[
				{id: "name", label: t("pool.mastery.weapon")},
				{id: "mastery", label: t("pool.mastery.property")},
				{id: "damage", label: t("sheet.damage")},
				{id: "category", label: t("pool.mastery.category")},
				{id: "source", label: t("filter.col.source")},
			]}
			onShow={r => setPopover({kind: "item", entity: r.weapon})}
			renderDetail={r => <>
				{r.masteries.map(m => <div key={m.name}><h4 className="rd__h">{m.name}</h4><Entries entries={m.entries} /></div>)}
				<EntityView kind="item" entity={r.weapon} />
			</>}
			action={{
				label: r => (chosen(r) ? t("pool.mastery.chosen") : t("common.select")), active: chosen,
				disabled: r => !chosen(r) && (full || !fitsCaps(pool.value, r.key, pool.caps)), onClick: r => onToggle(r.key)
			}} />
	</>;
}
