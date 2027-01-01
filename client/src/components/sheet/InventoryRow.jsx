// One row of the inventory table: an item, or the head of a bag.
import {useT} from "../../i18n/index.js";
import {Icon, IntField, SourceBadge} from "../ui.jsx";
import {DrinkButton} from "./Consumables.jsx";
import {ScrollLine} from "./SpellScroll.jsx";
import {Counter} from "../Counter.jsx";
import {spentUses, usesLeft} from "@shared/engine/counters.js";

/** A symbol that toggles on a click: filled when on, outlined when off. The label is the tooltip and the accessible name. */
function SymbolToggle ({icon, on, disabled, label, onToggle}) {
	return <button type="button" className={`symbol-toggle${on ? " on" : ""}`} aria-pressed={on} aria-label={label} title={label} disabled={disabled}
		onClick={onToggle}>
		<Icon name={icon} size={20} />
	</button>;
}

/**
 * The charges of a wand, or with `isUse` a limit that stands in the text of the item. They are play state, like the other
 * resources. `onSet` is null for a viewer.
 */
export function ChargeLine ({resource, isUse, state, name, onSet}) {
	const t = useT();
	const values = {left: usesLeft(state, resource), max: resource.max, part: resource.origin.part};
	const textKey = resource.origin.part ? "sheet.partUsesLeft" : "sheet.usesLeft";
	return <div className="small inv-item__info inv-charges">
		<span className="muted">{t(isUse ? textKey : "sheet.chargesLeft", values)}</span>
		{onSet ? <Counter max={resource.max} used={spentUses(state, resource)}
			label={isUse ? t("sheet.usesOf", {name: resource.name}) : t("sheet.chargesOf", {name})} onSet={onSet} /> : null}
	</div>;
}

/** What is in a bag and how full it is. `count` is the number of its entries. */
function BagLine ({item, count}) {
	const t = useT();
	const values = {count, weight: item.contentWeight, limit: item.weightLimit};
	let text;
	if (item.weightLimit === null) text = t(item.weightless ? "sheet.bagWeightless" : "sheet.bagContents", values);
	else {
		text = <>
			{t(item.weightless ? "sheet.bagLoadWeightless" : "sheet.bagLoad", values)}
			{item.overLimit ? <> <b className="inv-item__over">{"⚠ "}{t("sheet.bagOver")}</b></> : null}
		</>;
	}
	const full = item.weightLimit ? Math.min(100, Math.round(100 * item.contentWeight / item.weightLimit)) : 0;
	return <div className="small muted inv-item__info">
		{text}
		{item.weightLimit ? <span className="inv-load" aria-hidden="true"><span style={{width: `${full}%`}} /></span> : null}
	</div>;
}

/** A small button beside the name that changes the stacks. `name` says for which item. */
function StackButton ({icon, label, name, help, onClick}) {
	return <>
		{" "}
		<button type="button" className="inv-item__mark" aria-label={name} title={help} onClick={onClick}><Icon name={icon} size={13} />{label}</button>
	</>;
}

/**
 * `handle`: the item can be dragged. `open`: the bag shows its contents. `bagName` is the name of the bag that has the
 * item. `foundInBag`: a search shows the item, so the row names its bag. `bagCount` is the number of entries
 * of a bag. `charges` is the line of the charges, or null. `onSplit` and `onCombine` are null when the row cannot do it.
 */
export function InventoryRow ({
	item: it, name, rowClass, handle, open, bagName, foundInBag, bagCount, max, readOnly, sheet, roll, change, charges,
	onToggle, onQty, onFold, onShow, onUnpack, onSplit, onCombine, onEdit, onRemove, onScroll,
}) {
	const t = useT();
	// One click takes a piece of what a character uses up. Nobody uses up a bag or a single sword.
	const canUseUp = !readOnly && !it.bag && (it.qty > 1 || !it.canEquip);
	// A bag takes a drop on its own row and on the rows of its contents. A loose item stands for "not in a bag".
	const dropBag = it.bag ? it.id : it.container || "";
	return <tr className={rowClass} data-drop-bag={dropBag} data-bag-head={it.bag ? "" : undefined} data-drag-row={handle ? it.id : undefined}>
		<td>{it.canEquip
			? <SymbolToggle icon="shield" on={!!it.equipped} disabled={readOnly} label={t("sheet.equipped")} onToggle={() => onToggle("equipped")} />
			: <span className="inv-no-toggle" />}</td>
		<td>{it.reqAttune
			? <SymbolToggle icon="attune" on={!!it.attuned} disabled={readOnly} label={t("sheet.attuned")} onToggle={() => onToggle("attuned")} />
			: null}</td>
		<td className="inv-cell"><div className={handle ? "inv-item inv-item--drag" : "inv-item"}>
			<div className={it.bag || handle ? "inv-item__main inv-item__main--slot" : "inv-item__main"}>
				{handle
					? <span className="inv-drag" data-drag-id={it.id} aria-hidden="true" title={t("sheet.dragItem", {name: it.name})}>
						<Icon name="grip" size={16} />
					</span>
					: null}
				{it.bag
					? <button type="button" className="plain-btn inv-item__fold" aria-expanded={open}
						aria-label={t(open ? "sheet.bagClose" : "sheet.bagOpen", {name})} onClick={onFold}>{open ? "▾" : "▸"}</button>
					: null}
				<button className="rd__ref" onClick={onShow}>{name}</button>
				{it.custom ? null : <> <SourceBadge source={it.source} /></>}
				{it.dataName ? <span className="small muted inv-item__data"> {it.dataName}</span> : null}
				{!readOnly && it.packSize ? <>
					{" "}
					<button type="button" className="inv-item__mark" aria-label={t("sheet.unpackOf", {name})} title={t("sheet.unpackHelp", {n: it.packSize})}
						onClick={onUnpack}><Icon name="bag" size={13} />{t("sheet.unpack")}</button>
				</> : null}
				{onSplit ? <StackButton icon="split" label={t("stack.split")} name={t("stack.splitOf", {name})} help={t("stack.splitHelp")}
					onClick={onSplit} /> : null}
				{onCombine ? <StackButton icon="combine" label={t("stack.combine")} name={t("stack.combineOf", {name})} help={t("stack.combineHelp")}
					onClick={onCombine} /> : null}
				{" "}
				<DrinkButton item={it} sheet={sheet} roll={roll} change={change} />
				{foundInBag ? <div className="small muted inv-item__info">{t("sheet.inBag", {name: bagName})}</div> : null}
				{it.note ? <div className="small muted inv-item__info inv-item__note" title={it.note}>{it.note}</div> : null}
				{it.bag ? <BagLine item={it} count={bagCount} /> : null}
				{charges}
				{it.scroll ? <ScrollLine scroll={it.scroll} itemName={name} qty={it.qty} readOnly={readOnly}
					onPick={() => onScroll("pick", name)} onUse={() => onScroll("use", name)} onCopy={() => onScroll("copy", name)} /> : null}
			</div>
		</div></td>
		<td className="inv-amount">
			{canUseUp ? <button type="button" className="plain-btn inv-less" disabled={it.qty < 1} aria-label={t("stack.useOneOf", {name})}
				title={t("stack.useOneOf", {name})} onClick={() => onQty(it.qty - 1)}>{"\u2212"}</button> : null}
			<IntField className="inv-qty" min={0} max={max} disabled={readOnly} value={it.qty} onCommit={onQty}
				aria-label={t("sheet.qtyOf", {name: it.name})} />
		</td>
		<td className="inv-actions">{readOnly ? null : <>
			<button type="button" className="plain-btn inv-actions__edit" aria-haspopup="dialog" aria-label={t("sheet.editOf", {name})}
				title={t("sheet.editOf", {name})} onClick={onEdit}><Icon name="build" size={15} /></button>
			<button className="plain-btn" aria-label={t("common.remove")} title={it.bag ? t("sheet.removeBag") : t("common.remove")}
				onClick={onRemove}>{"✕"}</button>
		</>}</td>
	</tr>;
}
