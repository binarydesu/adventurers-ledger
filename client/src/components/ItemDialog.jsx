// The dialog for an own item, new or changed, and for the own name, note and weight of an item of the data. The sheet, the
// treasury and the loot drops use it. The rules are in @shared/engine/own-items.js and @shared/engine/item-rules.js.
import {useEffect, useRef, useState} from "react";
import {useApp} from "../lib/app.jsx";
import {useT} from "../i18n/index.js";
import {ItemKind, ItemMagic, ItemTemplate, ItemValues} from "./ItemRules.jsx";
import {Modal} from "./ui.jsx";
import {EditButtons} from "./EditSave.jsx";
import {getAnyItem} from "@shared/engine/data-index.js";
import {templateRules} from "@shared/engine/items.js";
import {rulesDraft, rulesOfDraft} from "@shared/engine/item-form.js";
import {isMagic, kindGroup} from "@shared/engine/item-rules.js";
import {ITEM_DESCRIPTION_MAX, ITEM_NAME_MAX, ITEM_NOTE_MAX, parseWeightText} from "@shared/engine/own-items.js";

/**
 * `entry` is the inventory entry to change, or null for a new own item. `data` is the item as the data has it,
 * {name, weight}, for an entry that is not an own item. `canBeBag` offers to use the item as a bag.
 * `textMax` is the length of the description of an own item. `onSave(fields)` gets {name, text, weight, qty, bag, rules}. The
 * rules are only for an own item, and null when it does nothing. For a new item, the button calls it, and does not take a
 * second click while it runs. An entry saves each valid change by itself, and `onUndo` takes all of them back.
 */
export function ItemDialog ({entry, data, canBeBag = !entry, ruleset, textMax = ITEM_DESCRIPTION_MAX, onSave, onUndo, onClose}) {
	const t = useT();
	const {idx} = useApp();
	const own = !entry || Boolean(entry.custom);
	const [name, setName] = useState((own ? entry?.custom.name : entry.name) || "");
	const [text, setText] = useState((own ? entry?.custom.description : entry.notes) || "");
	const startWeight = own ? entry?.custom.weight || "" : entry.weight ?? "";
	const [weightText, setWeightText] = useState(String(startWeight));
	const [qty, setQty] = useState("1");
	const [bag, setBag] = useState(entry?.bag === true);
	const [draft, setDraft] = useState(() => {
		const rules = entry?.custom?.rules;
		// Rules from before the kinds have only the template.
		return rulesDraft(rules?.base && !rules.kind ? {...templateRules(idx, rules.base), ...rules} : rules);
	});
	const {rules, bad} = rulesOfDraft(draft);
	const [magicOpen, setMagicOpen] = useState(() => isMagic(rules));
	// The name that a template gave goes with it when the user picks another kind or another template.
	const [givenName, setGivenName] = useState("");
	const ownName = name === givenName ? "" : name;
	const changeDraft = next => {
		setDraft(next);
		if (next.kind !== draft.kind) setName(ownName);
		// The part "Magic" opens for a ring, a wand and the like, and for a magic template.
		if ((next.kind !== draft.kind && kindGroup(next.kind) === "magic")
			|| (next.base && next.base !== draft.base && isMagic(rulesOfDraft(next).rules))) setMagicOpen(true);
	};
	// An own item weighs as much as its template until the player says something else.
	const baseWeight = (draft.base && getAnyItem(idx, draft.base)?.weight) || 0;
	const weight = parseWeightText(weightText);
	const count = /^\d{1,5}$/.test(qty.trim()) ? Number(qty) : 0;
	const ready = Boolean(weight) && (!own || Boolean(name.trim())) && (Boolean(entry) || count > 0) && !bad.size;
	const [busy, setBusy] = useState(false);
	const fields = () => ({name, text, weight: own ? weight.value ?? baseWeight : weight.value, qty: count, bag, ...(own ? {rules} : {})});
	// An entry saves by itself: each change of a field, but not the opening of the dialog.
	const typed = {name, text, weightText, bag, draft};
	const [opened] = useState(typed);
	const saved = useRef(JSON.stringify(typed));
	const [changed, setChanged] = useState(false);
	useEffect(() => {
		const now = JSON.stringify(typed);
		if (!entry || !ready || now === saved.current) return;
		saved.current = now;
		setChanged(true);
		onSave(fields());
		// eslint-disable-next-line react-hooks/exhaustive-deps -- only after a change of a field
	}, [JSON.stringify(typed), ready]);
	const undo = () => {
		saved.current = JSON.stringify(opened);
		setName(opened.name);
		setText(opened.text);
		setWeightText(opened.weightText);
		setBag(opened.bag);
		setDraft(opened.draft);
		setChanged(false);
		onUndo();
	};
	const problem = () => {
		if (own && !name.trim()) return t("item.nameMissing");
		return !weight || bad.size ? t("item.wrongField") : null;
	};
	const save = async e => {
		e.preventDefault();
		if (entry) return onClose(); // it is saved, so Enter closes
		if (!ready || busy) return;
		setBusy(true);
		await onSave(fields());
		setBusy(false);
	};
	const title = entry ? t("item.editTitle", {name: entry.custom?.name || entry.name || data?.name || ""}) : t("item.newTitle");
	const footer = entry
		? <EditButtons state={changed ? {status: "saved"} : null} problem={problem()} canUndo={changed} onUndo={undo} onDone={onClose} />
		: <>
			<button type="button" className="btn" onClick={onClose}>{t("common.cancel")}</button>
			<button type="submit" form="item-dialog" className="btn btn-primary" disabled={!ready || busy}>{t("item.add")}</button>
		</>;
	return <Modal title={title} onClose={onClose} footer={footer}>
		<form id="item-dialog" className="item-dialog" onSubmit={save}>
			{own ? <>
				<ItemKind draft={draft} onChange={changeDraft} />
				<ItemTemplate draft={draft} ruleset={ruleset} onChange={changeDraft} onPick={item => {
					const given = item.name.slice(0, ITEM_NAME_MAX);
					setGivenName(given);
					setName(ownName.trim() ? name : given);
				}} />
			</> : <p className="small muted">{t("item.rulesStay")}</p>}
			<label className="item-dialog__field"><span>{t("item.name")}</span>
				<input type="text" maxLength={ITEM_NAME_MAX} value={name} placeholder={own ? "" : data?.name} onChange={e => setName(e.target.value)} />
				{own ? null : <span className="small muted">{t("item.nameDataHint", {name: data?.name})}</span>}
			</label>
			{own ? <ItemValues draft={draft} bad={bad} onChange={changeDraft} /> : null}
			<label className="item-dialog__field"><span>{t(own ? "item.description" : "item.note")}</span>
				<textarea rows={4} maxLength={own ? textMax : ITEM_NOTE_MAX} value={text} onChange={e => setText(e.target.value)} />
			</label>
			<div className="item-dialog__row">
				<label className="item-dialog__field"><span>{t("item.weight")}</span>
					<input type="text" inputMode="decimal" maxLength={8} value={weightText} placeholder={own ? String(baseWeight) : String(data?.weight || 0)}
						aria-invalid={!weight} className={weight ? "" : "invalid"} onChange={e => setWeightText(e.target.value)} />
				</label>
				{entry ? null : <label className="item-dialog__field"><span>{t("item.qty")}</span>
					<input type="text" inputMode="numeric" maxLength={5} value={qty} onChange={e => setQty(e.target.value)} />
				</label>}
			</div>
			{!weight ? <p className="small text-danger" role="alert">{t("item.weightBad")}</p>
				: own ? null : <p className="small muted">{t("item.weightDataHint", {weight: data?.weight || 0})}</p>}
			{!canBeBag ? null : <label className="item-dialog__check">
				<input type="checkbox" checked={bag} onChange={e => setBag(e.target.checked)} />{" "}
				<span>{t("item.bag")}</span>
			</label>}
			{own ? <details className="item-rules" open={magicOpen} onToggle={e => setMagicOpen(e.currentTarget.open)}><summary>{t("itemRules.magic")}</summary>
				<p className="small muted">{t("itemRules.help")}</p>
				<ItemMagic draft={draft} bad={bad} onChange={changeDraft} />
			</details> : null}
		</form>
	</Modal>;
}
