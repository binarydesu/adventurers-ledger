// The dialog for an own item, new or changed, and for the own name, note and weight of an item of the data. The sheet, the
// treasury and the loot drops use it. The rules are in @shared/engine/own-items.js and @shared/engine/item-rules.js.
import {useState} from "react";
import {useApp} from "../lib/app.jsx";
import {useT} from "../i18n/index.js";
import {ItemRules} from "./ItemRules.jsx";
import {Modal} from "./ui.jsx";
import {getAnyItem} from "@shared/engine/data-index.js";
import {isWeaponBase} from "@shared/engine/items.js";
import {rulesDraft, rulesOfDraft} from "@shared/engine/item-rules.js";
import {ITEM_DESCRIPTION_MAX, ITEM_NAME_MAX, ITEM_NOTE_MAX, parseWeightText} from "@shared/engine/own-items.js";

/**
 * `entry` is the inventory entry to change, or null for a new own item. `data` is the item as the data has it,
 * {name, weight}, for an entry that is not an own item. `canBeBag` offers to use the item as a bag.
 * `textMax` is the length of the description of an own item. `onSave(fields)` gets {name, text, weight, qty, bag, rules}. The
 * rules are only for an own item, and null when it does nothing. While it runs, the button does not take a second click.
 */
export function ItemDialog ({entry, data, canBeBag = !entry, ruleset, textMax = ITEM_DESCRIPTION_MAX, onSave, onClose}) {
	const t = useT();
	const {idx} = useApp();
	const own = !entry || Boolean(entry.custom);
	const [name, setName] = useState((own ? entry?.custom.name : entry.name) || "");
	const [text, setText] = useState((own ? entry?.custom.description : entry.notes) || "");
	const startWeight = own ? entry?.custom.weight || "" : entry.weight ?? "";
	const [weightText, setWeightText] = useState(String(startWeight));
	const [qty, setQty] = useState("1");
	const [bag, setBag] = useState(entry?.bag === true);
	const [draft, setDraft] = useState(() => rulesDraft(entry?.custom?.rules));
	const {rules, bad} = rulesOfDraft(draft, isWeaponBase(idx, draft.base));
	// An own item weighs as much as its base item until the player says something else.
	const baseWeight = (draft.base && getAnyItem(idx, draft.base)?.weight) || 0;
	const weight = parseWeightText(weightText);
	const count = /^\d{1,5}$/.test(qty.trim()) ? Number(qty) : 0;
	const ready = Boolean(weight) && (!own || Boolean(name.trim())) && (Boolean(entry) || count > 0) && !bad.size;
	const [busy, setBusy] = useState(false);
	const save = async e => {
		e.preventDefault();
		if (!ready || busy) return;
		setBusy(true);
		await onSave({name, text, weight: own ? weight.value ?? baseWeight : weight.value, qty: count, bag, ...(own ? {rules} : {})});
		setBusy(false);
	};
	const title = entry ? t("item.editTitle", {name: entry.custom?.name || entry.name || data?.name || ""}) : t("item.newTitle");
	return <Modal title={title} onClose={onClose} footer={<>
		<button type="button" className="btn" onClick={onClose}>{t("common.cancel")}</button>
		<button type="submit" form="item-dialog" className="btn btn-primary" disabled={!ready || busy}>{t(entry ? "item.save" : "item.add")}</button>
	</>}>
		<form id="item-dialog" className="item-dialog" onSubmit={save}>
			{own ? null : <p className="small muted">{t("item.rulesStay")}</p>}
			<label className="item-dialog__field"><span>{t("item.name")}</span>
				<input type="text" maxLength={ITEM_NAME_MAX} value={name} placeholder={own ? "" : data?.name} onChange={e => setName(e.target.value)} />
				{own ? null : <span className="small muted">{t("item.nameDataHint", {name: data?.name})}</span>}
			</label>
			<label className="item-dialog__field"><span>{t(own ? "item.description" : "item.note")}</span>
				<textarea rows={4} maxLength={own ? textMax : ITEM_NOTE_MAX} value={text} onChange={e => setText(e.target.value)} />
			</label>
			<div className="item-dialog__row">
				<label className="item-dialog__field"><span>{t("item.weight")}</span>
					<input type="text" inputMode="decimal" maxLength={8} value={weightText} placeholder={own ? String(baseWeight) : String(data?.weight || 0)} aria-invalid={!weight} className={weight ? "" : "invalid"} onChange={e => setWeightText(e.target.value)} />
				</label>
				{entry ? null : <label className="item-dialog__field"><span>{t("item.qty")}</span>
					<input type="text" inputMode="numeric" maxLength={5} value={qty} onChange={e => setQty(e.target.value)} />
				</label>}
			</div>
			{!weight ? <p className="small text-danger" role="alert">{t("item.weightBad")}</p>
				: own ? null : <p className="small muted">{t("item.weightDataHint", {weight: data?.weight || 0})}</p>}
			{!canBeBag ? null : <label className="item-dialog__check"><input type="checkbox" checked={bag} onChange={e => setBag(e.target.checked)} /> <span>{t("item.bag")}</span></label>}
			{own ? <details className="item-rules" open={Boolean(entry?.custom.rules) || undefined}><summary>{t("itemRules.title")}</summary>
				<p className="small muted">{t("itemRules.help")}</p>
				<ItemRules draft={draft} bad={bad} ruleset={ruleset} onChange={setDraft} />
			</details> : null}
		</form>
	</Modal>;
}
