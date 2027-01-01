// Shared pieces of the party treasury and of the prepared loot: the form for a new item or bag, the name
// of an entry and the button of a bag.
import {resolveItem, shownItem} from "@shared/engine/items.js";
import {itemVersions} from "@shared/engine/rules-version.js";
import {rulesDefault, splitByRules} from "../../lib/version-filter.js";
import {RulesHint} from "../FilterList.jsx";
import {magicForms} from "@shared/engine/loot-generator.js";
import {TREASURY_LIMITS} from "@shared/treasury.js";
import {useMemo, useState} from "react";
import {useApp} from "../../lib/app.jsx";
import {SourceBadge} from "../ui.jsx";
import {useT} from "../../i18n/index.js";
import {entKey} from "@shared/util.js";
import {ItemDialog} from "../ItemDialog.jsx";

/** `link` says which item of the data it is: {key}, or {variant, base} for a magic form. */
const emptyItem = () => ({name: "", qty: 1, note: "", link: null});
const MATCHES = 12;

/**
 * Name, quantity and note of a new item. The name also searches the item list with its magic forms, such as "+1 Longsword",
 * and a click on a match links the item. "Own item" opens the dialog for an item with rules of its own. `onAdd` gets the
 * item and returns true when it is stored. With `onAddBag`, a second button stores the same fields as an empty bag.
 */
export function ItemForm ({ruleset, label, addLabel, onAdd, onAddBag, busy}) {
	const t = useT();
	const {idx} = useApp();
	const [item, setItem] = useState(emptyItem);
	const [own, setOwn] = useState(false);
	const [allRules, setAllRules] = useState(false);

	const allItems = useMemo(() => {
		if (!idx) return [];
		return [...idx.baseitems.values(), ...idx.items.values()];
	}, [idx]);
	const {matches, others} = useMemo(() => {
		const q = item.name.trim().toLowerCase();
		if (!idx || item.link || q.length < 2) return {matches: [], others: 0};
		const words = q.split(/\s+/);
		const place = name => (name === q ? 0 : name.startsWith(q) ? 1 : 2);
		const found = [
			...allItems, ...magicForms(idx, ruleset)
		].map(it => ({it, name: String(it.name).toLowerCase()})).filter(({name}) => words.every(w => name.includes(w)))
			.map(x => ({...x, at: place(x.name)}))
			.sort((a, b) => a.at - b.at || a.name.length - b.name.length || a.name.localeCompare(b.name))
			.map(({it}) => it);
		// A magic form is built for these rules already.
		const split = allRules ? {fitting: found, others: 0} : splitByRules(found, ruleset, it => (it.variant ? null : itemVersions(idx, it)));
		return {others: split.others, matches: split.fitting.slice(0, MATCHES).map(it => ({
			name: String(it.name).slice(0, 80), source: it.source,
			link: it.variant ? {variant: it.variant, base: it.base} : {key: entKey(it.name, it.source)}
		}))};
	}, [allItems, idx, ruleset, allRules, item.link, item.name]);

	const submit = async bag => {
		const name = item.name.trim();
		const qty = bag ? 1 : Number(item.qty);
		if (!name || !Number.isSafeInteger(qty) || qty < 1 || qty > 99999) return;
		const body = {name, qty, note: item.note.trim() || null, key: null, ...item.link};
		if (await (bag ? onAddBag({...body, contents: []}) : onAdd(body))) {
			setItem(emptyItem());
		}
	};

	return <><form className="treasury__new mt" aria-label={label} onSubmit={e => {
		e.preventDefault();
		submit(false);
	}}>
		<div className="loot-form">
			<input type="text" className="loot-form__name" maxLength={80} required placeholder={t("treasury.itemName")} aria-label={t("treasury.itemName")}
				value={item.name} onChange={e => setItem({...item, name: e.target.value, link: null})} />
			<input type="number" min={1} max={99999} step={1} aria-label={t("treasury.itemQty")} value={item.qty}
				onChange={e => setItem({...item, qty: e.target.value})} className="loot-form__qty" />
			<input type="text" maxLength={500} placeholder={t("treasury.itemNote")} aria-label={t("treasury.itemNote")} value={item.note}
				onChange={e => setItem({...item, note: e.target.value})} className="loot-form__note" />
			<span className="loot-form__send"><button className="btn btn-sm btn-primary" disabled={busy}>{addLabel}</button>
			{onAddBag ? <button type="button" className="btn btn-sm" disabled={busy} onClick={() => submit(true)}>{t("loot.addBag")}</button> : null}
			<button type="button" className="btn btn-sm" aria-haspopup="dialog" disabled={busy
				|| !idx} onClick={() => setOwn(true)}>{`+ ${t("sheet.ownItem")}`}</button></span>
		</div>
		{item.link ? <div className="small mt">
			{t("treasury.itemLinked", {name: item.name})}{" "}
			<button type="button" className="btn btn-xs" onClick={() => setItem({...item, link: null})}>{t("treasury.unlink")}</button>
		</div> : null}
		{matches.length ? <ul className="list-plain treasury__matches">{matches.map(({name, source, link}) =>
			<li key={link.key || `${link.variant} ${link.base}`}>
				<button type="button" className="rd__ref" onClick={() => setItem({...item, name, link})}>{name}</button>{" "}
				<SourceBadge source={source} />
			</li>)}</ul> : null}
		<RulesHint n={others} picked={rulesDefault(ruleset).rules} onShow={() => setAllRules(true)} />
	</form>
	{own ? <ItemDialog canBeBag={false} ruleset={ruleset} textMax={TREASURY_LIMITS.note} onClose={() => setOwn(false)}
		onSave={async ({name, text, weight, qty, rules}) => {
			if (await onAdd({name: name.trim(), qty, note: text.trim() || null, key: null, weight, rules})) setOwn(false);
		}} /> : null}</>;
}

/**
 * The item of a loot entry, or null. A magic variant has no key of its own: its text comes from the variant and its
 * base item. An own item has its rules.
 */
function entityOf (entry, idx) {
	if (entry.key) return (idx?.items.get(entry.key) || idx?.baseitems.get(entry.key)) ?? null;
	if (idx && entry.variant) return resolveItem(idx, {variant: entry.variant, base: entry.base});
	if (!idx || !entry.rules) return null;
	return shownItem(resolveItem(idx, {custom: {name: entry.name, description: entry.note, weight: entry.weight, rules: entry.rules}}));
}

/** The name of a loot entry: a link to the item when it is linked to the item list, with the note below. */
export function EntryName ({entry}) {
	const {idx, setPopover} = useApp();
	const entity = entityOf(entry, idx);
	return <>
		{entity
			? <button type="button" className="rd__ref" onClick={() => setPopover({kind: "item", entity})}>{entry.name}</button>
			: <span>{entry.name}</span>}
		{entry.note ? <div className="small muted treasury__note">{entry.note}</div> : null}
	</>;
}

/** The columns of the treasury and of every loot drop. */
export function LootColumns () {
	return <colgroup><col /><col className="loot-cols__qty" /><col className="loot-cols__act" /></colgroup>;
}

/** The button that opens a bag and closes it again. */
export function BagToggle ({bag, open, onToggle}) {
	const t = useT();
	return <button type="button" className="btn btn-xs bag__toggle" aria-expanded={open}
		aria-label={t(open ? "loot.closeBag" : "loot.openBag", {name: bag.name})} onClick={onToggle}>
		<span aria-hidden="true">{open ? "▾" : "▸"}</span> {t("loot.bagCount", {n: bag.contents.length})}
	</button>;
}
