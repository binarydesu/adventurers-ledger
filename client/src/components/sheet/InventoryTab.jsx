// The inventory of the sheet: the loose items, the bags with their contents and a search.
import {useState} from "react";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {aboutFeature} from "@shared/engine/text-numbers.js";
import {moveEntry, removeEntries, canMoveEntry} from "@shared/engine/bags.js";
import {unpackEntry} from "@shared/engine/packs.js";
import {detailsOf} from "@shared/engine/items.js";
import {setSpent} from "@shared/engine/counters.js";
import {combineEntries, equalStacks, splitEntry} from "@shared/engine/stacks.js";
import {Icon} from "../ui.jsx";
import {BagDrag} from "./BagDrag.jsx";
import {AddItemPanel} from "./AddItemPanel.jsx";
import {ChargeLine, InventoryRow} from "./InventoryRow.jsx";
import {loadReasons} from "./reason-text.js";
import {OwnItemDialog, ScrollDialogs} from "./InventoryDialogs.jsx";
import {SplitDialog} from "./SplitDialog.jsx";

/** Bags with the same name get a number, so that the lists can tell them apart. */
function namesOfBags (bags) {
	return new Map(bags.map(bag => {
		const same = bags.filter(b => b.name === bag.name);
		return [bag.id, same.length > 1 ? `${bag.name} (${same.indexOf(bag) + 1})` : bag.name];
	}));
}

/** The items whose name, name in the data or note has the text. */
function search (items, needle) {
	return items.filter(it => [it.name, it.dataName, it.note].some(x => x?.toLowerCase().includes(needle)));
}

/** The table of the loose items, of one bag or of a search. The table of a bag has its headings only for a screen reader. */
function ItemTable ({rows, more = ""}) {
	const t = useT();
	return <table className={`table inv-table${more}`}><thead><tr>
		<th><span className="inv-th-text">{t("sheet.equipped")}</span><span className="inv-th-icon"><Icon name="shield" size={15} /></span></th>
		<th><span className="inv-th-text">{t("sheet.attuned")}</span><span className="inv-th-icon"><Icon name="attune" size={15} /></span></th>
		<th className="inv-cell">{t("sheet.item")}</th><th className="inv-amount">{t("sheet.qty")}</th><th /></tr></thead><tbody>{rows}</tbody></table>;
}

/** The only row of an open bag without contents. */
function EmptyBagRow ({id, canDrag}) {
	const t = useT();
	return <tr className="inv-row--inside" data-drop-bag={id}>
		<td /><td />
		<td className="inv-cell" colSpan={3}>
			<div className={canDrag ? "inv-item inv-item--empty small muted" : "inv-item small muted"}>{t("sheet.bagEmpty")}</div>
		</td>
	</tr>;
}

export function InventoryTab ({char, sheet, update, change, setState, canEditState, readOnly, canAdd, idx, policy, roll, modeOf}) {
	const t = useT();
	const {setPopover, toast} = useApp();
	// The open dialog of an item: {entryId} to change one, {} for a new own item.
	const [itemDialog, setItemDialog] = useState(null);
	// The open dialog of a spell scroll: {kind: "pick" | "use" | "copy", entryId, itemName, scroll}.
	const [scrollDialog, setScrollDialog] = useState(null);
	// The id of the stack that the open dialog splits.
	const [splitId, setSplitId] = useState(null);
	const [added, setAdded] = useState(null);
	const inv = char.inventory || [];
	const setInv = next => update({...char, inventory: next});
	// Where the party lets only the DM add items, a quantity can go down, and back up to what it was since the
	// sheet opened, so that a slip of the finger can be put right.
	const [mostSeen] = useState(() => new Map());
	const mostOf = it => {
		mostSeen.set(it.id, Math.max(mostSeen.get(it.id) ?? 0, it.qty));
		return canAdd ? 99999 : mostSeen.get(it.id);
	};
	// All bags start open.
	const [closedBags, setClosedBags] = useState(() => new Set());
	const setBagOpen = (id, open) => setClosedBags(before => {
		const next = new Set(before);
		if (open) next.delete(id);
		else next.add(id);
		return next;
	});
	const bags = sheet.inventory.filter(it => it.bag);
	const bagNames = namesOfBags(bags);
	const bagIds = new Set(bags.map(b => b.id));
	const contentsOf = bagId => sheet.inventory.filter(it => it.container === bagId);
	// A search lists the items that fit, also those in closed bags, each with its bag.
	const [query, setQuery] = useState("");
	const needle = query.trim().toLowerCase();
	const found = needle ? search(sheet.inventory, needle) : null;
	// The bag that takes a dragged item opens.
	const putIn = (id, bagId) => {
		setInv(moveEntry(inv, id, bagId));
		if (bagId) setBagOpen(bagId, true);
	};
	const canDrag = !readOnly && bags.length > 0 && !found;
	const dragName = id => {
		const it = sheet.inventory.find(x => x.id === id);
		return it ? `${it.name}${it.qty > 1 ? ` × ${it.qty}` : ""}` : "";
	};
	const changeEntry = (id, fields) => setInv(inv.map(x => (x.id === id ? {...x, ...fields(x)} : x)));
	const unpack = id => {
		const next = unpackEntry(char, idx, id);
		if (next) update(next);
		else toast(t("sheet.unpackFull"), "error");
	};
	const split = (it, count, bagId) => {
		const next = splitEntry(char, it.id, count, {container: bagId});
		setSplitId(null);
		if (!next) return toast(t("sheet.unpackFull"), "error");
		// The part that left does not come back by typing a higher quantity.
		mostSeen.set(it.id, it.qty - count);
		update(next);
		if (bagId) setBagOpen(bagId, true);
	};
	const stackOf = new Map(equalStacks(inv, sheet.inventory).flatMap(ids => ids.map(id => [id, ids])));
	const combine = it => {
		const next = combineEntries(char, it.id, stackOf.get(it.id));
		if (next) update(next);
		else toast(t("stack.tooMany"), "error");
	};
	const counterLine = (r, it, name) => {
		const setUsed = n => setState(s => {
			setSpent(s, r, n);
		});
		return <ChargeLine key={r.id} resource={r} isUse={r.id !== it.chargeId} state={char.state} name={name} onSet={canEditState ? setUsed : null} />;
	};
	const counterLines = (it, name) => sheet.resources.filter(r => it.counterIds.includes(r.id)).map(r => counterLine(r, it, name));
	const rowOf = it => {
		const name = bagNames.get(it.id) || it.name;
		let rowClass;
		if (it.bag) rowClass = "inv-row--bag";
		else if (it.container && !found) rowClass = "inv-row--inside";
		const open = it.bag && !closedBags.has(it.id);
		return <InventoryRow key={it.id} item={it} name={name} rowClass={rowClass} handle={canDrag && !it.bag} open={open}
			foundInBag={Boolean(found && it.container)} bagName={bagNames.get(it.container)} bagCount={contentsOf(it.id).length}
			max={mostOf(it)} readOnly={readOnly} sheet={sheet} roll={roll} change={change} charges={counterLines(it, name)}
			onToggle={field => changeEntry(it.id, x => ({[field]: !x[field]}))}
			onQty={n => changeEntry(it.id, () => ({qty: n}))}
			onFold={() => setBagOpen(it.id, !open)}
			onShow={() => setPopover({kind: "item", entity: detailsOf(idx, inv.find(e => e.id === it.id)), about: aboutFeature({}, sheet)})}
			onUnpack={() => unpack(it.id)}
			onSplit={!readOnly && it.qty > 1 ? () => setSplitId(it.id) : null}
			onCombine={!readOnly && stackOf.has(it.id) ? () => combine(it) : null}
			onEdit={() => setItemDialog({entryId: it.id})}
			onRemove={() => setInv(removeEntries(inv, [it.id]))}
			onScroll={(kind, itemName) => setScrollDialog({kind, entryId: it.id, itemName, scroll: it.scroll})} />;
	};
	// Each bag has a box of its own below the loose items, with its contents while it is open.
	const loose = sheet.inventory.filter(it => !it.container && !it.bag);
	const bagRowsOf = bag => {
		if (closedBags.has(bag.id)) return null;
		const contents = contentsOf(bag.id);
		return contents.length ? contents.map(rowOf) : <EmptyBagRow id={bag.id} canDrag={canDrag} />;
	};
	const tables = () => {
		if (found) return <ItemTable rows={found.map(rowOf)} />;
		return <>
			{loose.length || !bags.length ? <ItemTable rows={loose.map(rowOf)} /> : <p className="small muted">{t("sheet.allInBags")}</p>}
			{bags.length ? <div className="inv-bags">{bags.map(bag => <section key={bag.id} className={`inv-bag${bag.overLimit ? " inv-bag--over" : ""}`}
				aria-label={bagNames.get(bag.id)} data-drop-bag={bag.id}>
				<ItemTable rows={<>{rowOf(bag)}{bagRowsOf(bag)}</>} more=" inv-table--bag" />
			</section>)}</div> : null}
		</>;
	};
	const splitItem = sheet.inventory.find(it => it.id === splitId && it.qty > 1);
	return <>
		{!readOnly && !canAdd ? <p className="small muted" data-testid="add-item-off">{t("sheet.addItemOff")}</p> : null}
		<AddItemPanel off={readOnly || !canAdd} inv={inv} setInv={setInv} idx={idx} ruleset={char.ruleset} added={added} setAdded={setAdded}
			onOwnItem={() => setItemDialog({})} />
		<div className="panel"><div className="panel__body">
			<div className="inv-top">
				{sheet.inventory.length
					? <input type="search" className="inv-search" value={query} placeholder={t("sheet.inventorySearch")} aria-label={t("sheet.inventorySearch")}
						onChange={e => setQuery(e.target.value)} />
					: null}
				<p className="small muted">
					<span className={sheet.carry.isOver ? "carry-over text-danger" : ""} title={loadReasons(t, sheet.carry)}>
						{t(sheet.carry.isOver ? "sheet.carryOver" : "sheet.carry", {weight: sheet.carry.weight, capacity: sheet.carry.capacity})}
					</span>
					{" · "}{t("sheet.attuned")}: {sheet.attunement.count}/{sheet.attunement.max}
				</p>
			</div>
			{found && !found.length ? <p className="muted" role="status">{t("sheet.inventorySearchEmpty", {text: query.trim()})}</p> : null}
			<BagDrag disabled={!canDrag} canDrop={(id, bagId) => canMoveEntry(inv, bagIds, id, bagId)} onDrop={putIn} nameOf={dragName}
				placeLabel={bagId => (bagId ? t("sheet.inBag", {name: bagNames.get(bagId)}) : t("sheet.noBag"))} outLabel={t("sheet.dropNoBag")}>
				<div className="inventory">{tables()}</div>
			</BagDrag>
		</div></div>
		{itemDialog ? <OwnItemDialog key={itemDialog.entryId || "new"} entryId={itemDialog.entryId} inv={inv} setInv={setInv} idx={idx} ruleset={char.ruleset}
			onAdded={setAdded} onClose={() => setItemDialog(null)} /> : null}
		{splitItem ? <SplitDialog key={splitId} item={splitItem} name={bagNames.get(splitId) || splitItem.name}
			places={splitItem.bag ? [] : bags.map(bag => [bag.id, bagNames.get(bag.id)])}
			onSplit={(count, bagId) => split(splitItem, count, bagId)} onClose={() => setSplitId(null)} /> : null}
		<ScrollDialogs dialog={scrollDialog} inv={inv} setInv={setInv} char={char} update={update} policy={policy} roll={roll} modeOf={modeOf}
			onClose={() => setScrollDialog(null)} />
	</>;
}
