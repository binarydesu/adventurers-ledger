// The dialogs of the inventory: an own item, and the spell of a scroll.
import {useState} from "react";
import {newItemId} from "@shared/engine/equipment.js";
import {setBagMark} from "@shared/engine/bags.js";
import {editEntry, ownEntry, undoEdit} from "@shared/engine/own-items.js";
import {resolveItem} from "@shared/engine/items.js";
import {setScrollSpell} from "@shared/engine/scrolls.js";
import {ItemDialog} from "./lazy-parts.js";
import {ScrollPicker, ScrollDialog} from "./SpellScroll.jsx";

/** The inventory with the fields of the dialog: `entry` with them, or a new own item. */
function savedInventory (inv, entry, fields) {
	if (!entry) return [...inv, ownEntry(fields, newItemId())];
	const edited = inv.map(e => (e.id === entry.id ? editEntry(e, fields) : e));
	return fields.bag === (entry.bag === true) ? edited : setBagMark(edited, entry.id, fields.bag);
}

/** Without `entryId`, the dialog makes a new own item. With one, each change goes to the inventory at once. */
export function OwnItemDialog ({entryId, inv, setInv, idx, ruleset, onAdded, onClose}) {
	const entry = entryId ? inv.find(e => e.id === entryId) : null;
	const [before] = useState(inv);
	// The choice to be a bag stays while the dialog is open, also after the user takes it away.
	const [canBeBag] = useState(() => !entry || Boolean(entry.custom || entry.bag));
	if (entryId && !entry) return null;
	const data = entry && !entry.custom ? resolveItem(idx, {...entry, name: undefined, weight: undefined}) : null;
	const save = fields => {
		setInv(savedInventory(inv, entry, fields));
		if (entry) return;
		onAdded(fields.name.trim());
		onClose();
	};
	return <ItemDialog entry={entry} data={data} ruleset={ruleset} canBeBag={canBeBag} onClose={onClose} onSave={save}
		onUndo={() => setInv(undoEdit(inv, before, entryId))} />;
}

/** `dialog` is {kind: "pick" | "use" | "copy", entryId, itemName, scroll}, or null. */
export function ScrollDialogs ({dialog, inv, setInv, char, update, policy, roll, modeOf, onClose}) {
	if (!dialog) return null;
	if (dialog.kind === "pick") {
		const pick = key => {
			setInv(setScrollSpell(inv, dialog.entryId, key));
			onClose();
		};
		return <ScrollPicker itemName={dialog.itemName} level={dialog.scroll.level} ruleset={char.ruleset} policy={policy} onClose={onClose} onPick={pick} />;
	}
	return <ScrollDialog key={`${dialog.kind}:${dialog.entryId}`} kind={dialog.kind} entryId={dialog.entryId} scroll={dialog.scroll} char={char} update={update}
		roll={roll} rollMode={modeOf} onClose={onClose} />;
}
