// The panel above the inventory that adds items: the list of all items, magic variants and the button for an own item.
import {useMemo, useState} from "react";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {sourceText} from "../../lib/source-text.js";
import {entKey} from "@shared/util.js";
import {newItemId} from "@shared/engine/equipment.js";
import {MAX_ENTRIES, unpackNew} from "@shared/engine/packs.js";
import {itemVersions} from "@shared/engine/rules-version.js";
import {matchesRules, rulesDefault} from "../../lib/version-filter.js";
import {variantKey} from "@shared/engine/data-index.js";
import {FilterList, itemColumns, itemFilterDefs, itemRow} from "../FilterList.jsx";
import {EntityView} from "../EntityView.jsx";

/** A magic variant, such as "+1 Weapon", on a base item. */
function VariantAdder ({variant, setVariant, inv, setInv, idx, variants, bases}) {
	const t = useT();
	const add = () => {
		setInv([...inv, {id: newItemId(), variant: variant.v, base: variant.base, qty: 1, equipped: false, attuned: false}]);
		setVariant({v: "", base: ""});
	};
	return <div className="row mt">
		<select value={variant.v} onChange={e => setVariant({...variant, v: e.target.value})} aria-label={t("sheet.magicVariant")}>
			<option value="">{t("sheet.magicVariant")}</option>
			{variants.map(v => <option key={variantKey(v)} value={variantKey(v)}>{v.name}</option>)}
		</select>
		<select value={variant.base} onChange={e => setVariant({...variant, base: e.target.value})} aria-label={t("sheet.baseItem")}>
			<option value="">{t("sheet.baseItem")}</option>
			{bases.map(i => <option key={entKey(i.name, i.source)} value={entKey(i.name, i.source)}>{i.name} ({sourceText(idx, i.source)})</option>)}
		</select>
		<button className="btn btn-sm" disabled={!variant.v || !variant.base} onClick={add}>{t("common.add")}</button>
	</div>;
}

/**
 * `added` is the name of the last added item, for the status line. With `off`, the panel does not show. It stays
 * mounted, so that it is as the user left it when it comes back.
 */
export function AddItemPanel ({off, inv, setInv, idx, ruleset, added, setAdded, onOwnItem}) {
	const t = useT();
	const {setPopover} = useApp();
	// The "Add item" list sits above the inventory, so new rows below do not move it.
	const [adding, setAdding] = useState(false);
	const [variant, setVariant] = useState({v: "", base: ""});
	const allItems = useMemo(() => [...idx.baseitems.values(), ...idx.items.values()], [idx]);
	const itemRows = useMemo(() => allItems.map(it => itemRow(it, entKey(it.name, it.source), idx)), [allItems, idx]);
	const itemFilters = useMemo(() => itemFilterDefs(itemRows, t), [itemRows, t]);
	// The selects for a magic variant follow the rules filter of the list above them.
	const [picked, setPicked] = useState(() => rulesDefault(ruleset).rules);
	const variants = useMemo(() => {
		const fitting = [...idx.magicvariants.values()].filter(v => matchesRules({values: {rules: itemVersions(idx, v)}}, picked));
		return fitting.sort((a, b) => a.name.localeCompare(b.name));
	}, [idx, picked]);
	const bases = useMemo(() => allItems.filter(i => idx.baseitems.has(entKey(i.name, i.source)) && (i.weapon || i.armor || i.ac)
		&& matchesRules({values: {rules: itemVersions(idx, i)}}, picked)), [allItems, idx, picked]);
	if (off) return null;
	const addRow = {
		label: () => `+ ${t("common.add")}`,
		onClick: r => {
			const entry = {id: newItemId(), ref: r.key, qty: 1, equipped: false, attuned: false};
			setInv([...inv, ...unpackNew([entry], idx, MAX_ENTRIES - inv.length)]);
			setAdded(r.name);
		},
	};
	return <div className="panel">
		<div className="panel__head"><h3 className="panel__title">{t("sheet.addItem")}</h3><span className="grow" />
			<button type="button" className="btn btn-sm" aria-haspopup="dialog" onClick={onOwnItem}>{`+ ${t("sheet.ownItem")}`}</button>
			<button type="button" className="btn btn-sm" aria-expanded={adding} onClick={() => setAdding(!adding)}>
				{adding ? t("common.close") : `+ ${t("sheet.addItem")}`}
			</button>
		</div>
		{adding ? <div className="panel__body">
			<FilterList waitText={t("sheet.addItemWait")} rows={itemRows} columns={itemColumns(t)} filters={itemFilters}
				onShow={r => setPopover(r.entity)}
				renderDetail={r => <EntityView kind="item" entity={r.entity.entity} />}
				header={added ? <span className="small text-success" role="status">{t("sheet.itemAdded", {name: added})}</span> : null}
				action={addRow} ruleset={ruleset} onState={state => setPicked(state.rules)} />
			<VariantAdder variant={variant} setVariant={setVariant} inv={inv} setInv={setInv} idx={idx} variants={variants} bases={bases} />
		</div> : null}
	</div>;
}
