// Shared pieces of the party treasury and of the prepared loot: the form for a new item or bag, and a
// number field that saves only a finished number.
import {useEffect, useMemo, useState} from "react";
import {useApp} from "../lib/app.jsx";
import {useT} from "../i18n/index.js";
import {entKey} from "@shared/util.js";

const emptyItem = () => ({name: "", qty: 1, note: "", key: null});

/**
 * A number that goes to the server. It saves on Enter and when the field loses the focus, not on each key:
 * otherwise "25" would save "2" first, and the answer would overwrite what is still being typed.
 */
export function SavedNumber ({value, min, max, onSave, ...rest}) {
	const [text, setText] = useState(String(value));
	useEffect(() => setText(String(value)), [value]);
	const number = Number(text);
	const valid = text.trim() !== "" && Number.isSafeInteger(number) && number >= min && number <= max;
	const save = () => {
		if (!valid) setText(String(value));
		else if (number !== value) onSave(number);
	};
	return <input type="number" inputMode="numeric" min={min} max={max} step={1} value={text} aria-invalid={!valid}
		onChange={e => setText(e.target.value)} onBlur={save}
		onKeyDown={e => {
			if (e.key !== "Enter") return;
			e.preventDefault();
			save();
		}} {...rest} />;
}

/**
 * Name, quantity and note of a new item, with a search in the item list. `onAdd` gets the item and returns
 * true when it is stored. With `onAddBag`, a second button stores the same fields as an empty bag.
 */
export function ItemForm ({ruleset, label, addLabel, onAdd, onAddBag, busy}) {
	const t = useT();
	const {idx} = useApp();
	const [item, setItem] = useState(emptyItem);
	const [search, setSearch] = useState("");

	const allItems = useMemo(() => {
		if (!idx) return [];
		const list = [];
		for (const it of idx.baseitems.values()) if (!(ruleset === "2024" && it.edition === "classic") && !(ruleset === "2014" && it.edition === "one")) list.push(it);
		for (const it of idx.items.values()) list.push(it);
		return list;
	}, [idx, ruleset]);
	const matches = useMemo(() => {
		const q = search.trim().toLowerCase();
		if (q.length < 2) return [];
		return allItems.filter(it => String(it.name).toLowerCase().includes(q)).slice(0, 8);
	}, [allItems, search]);

	const submit = async bag => {
		const name = item.name.trim();
		const qty = bag ? 1 : Number(item.qty);
		if (!name || !Number.isSafeInteger(qty) || qty < 1 || qty > 99999) return;
		const body = {name, qty, note: item.note.trim() || null, key: item.key};
		if (await (bag ? onAddBag({...body, contents: []}) : onAdd(body))) {
			setItem(emptyItem());
			setSearch("");
		}
	};

	return <form className="treasury__new mt" aria-label={label} onSubmit={e => {
		e.preventDefault();
		submit(false);
	}}>
		<div className="row">
			<input type="text" maxLength={80} required placeholder={t("treasury.itemName")} aria-label={t("treasury.itemName")} value={item.name} onChange={e => setItem({...item, name: e.target.value, key: null})} />
			<input type="number" min={1} max={99999} step={1} aria-label={t("treasury.itemQty")} value={item.qty} onChange={e => setItem({...item, qty: e.target.value})} style={{width: 76}} />
			<input type="text" maxLength={500} placeholder={t("treasury.itemNote")} aria-label={t("treasury.itemNote")} value={item.note} onChange={e => setItem({...item, note: e.target.value})} className="grow" />
			<button className="btn btn-sm btn-primary" disabled={busy}>{addLabel}</button>
			{onAddBag ? <button type="button" className="btn btn-sm" disabled={busy} onClick={() => submit(true)}>{t("loot.addBag")}</button> : null}
		</div>
		{idx ? <div className="row mt">
			<input type="search" placeholder={t("treasury.itemSearch")} aria-label={t("treasury.itemSearch")} value={search} onChange={e => setSearch(e.target.value)} />
			{item.key ? <span className="small">{t("treasury.itemLinked", {name: item.name})} <button type="button" className="btn btn-xs" onClick={() => setItem({...item, key: null})}>{t("treasury.unlink")}</button></span> : null}
		</div> : null}
		{matches.length ? <ul className="list-plain treasury__matches">{matches.map(it => <li key={entKey(it.name, it.source)}>
			<button type="button" className="rd__ref" onClick={() => {
				setItem({...item, name: String(it.name).slice(0, 80), key: entKey(it.name, it.source)});
				setSearch("");
			}}>{it.name}</button> <span className="small muted">{it.source}</span>
		</li>)}</ul> : null}
	</form>;
}

/** The name of a loot entry: a link to the item when it is linked to the item list, with the note below. */
export function EntryName ({entry}) {
	const {idx, setPopover} = useApp();
	const entity = entry.key ? (idx?.items.get(entry.key) || idx?.baseitems.get(entry.key)) ?? null : null;
	return <>
		{entity ? <button type="button" className="rd__ref" onClick={() => setPopover({kind: "item", entity})}>{entry.name}</button> : <span>{entry.name}</span>}
		{entry.note ? <div className="small muted treasury__note">{entry.note}</div> : null}
	</>;
}

/** The button that opens a bag and closes it again. */
export function BagToggle ({bag, open, onToggle}) {
	const t = useT();
	return <button type="button" className="btn btn-xs bag__toggle" aria-expanded={open} aria-label={t(open ? "loot.closeBag" : "loot.openBag", {name: bag.name})} onClick={onToggle}>
		<span aria-hidden="true">{open ? "▾" : "▸"}</span> {t("loot.bagCount", {n: bag.contents.length})}
	</button>;
}
