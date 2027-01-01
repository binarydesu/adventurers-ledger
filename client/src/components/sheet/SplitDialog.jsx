// The dialog that splits a stack of the inventory: how many go, and into which bag.
import {useState} from "react";
import {useT} from "../../i18n/index.js";
import {IntField, Modal} from "../ui.jsx";

/**
 * `item` is the row of the stack, `places` are the bags that can take the part, as [id, name]. `onSplit(count, container)` gets
 * the quantity of the new stack and its bag, or null for no bag.
 */
export function SplitDialog ({item, name, places, onSplit, onClose}) {
	const t = useT();
	const [count, setCount] = useState(Math.floor(item.qty / 2));
	const [place, setPlace] = useState(item.container || "");
	const submit = e => {
		e.preventDefault();
		onSplit(count, place || null);
	};
	return <Modal title={t("stack.splitTitle", {name})} onClose={onClose} footer={<>
		<button type="button" className="btn" onClick={onClose}>{t("common.cancel")}</button>
		<button type="submit" form="split-dialog" className="btn btn-primary">{t("stack.split")}</button>
	</>}>
		<form id="split-dialog" onSubmit={submit}>
			<div className="item-dialog__row">
				<label className="item-dialog__field"><span>{t("stack.count")}</span>
					<IntField min={1} max={item.qty - 1} value={count} onCommit={setCount} />
				</label>
				{places.length ? <label className="item-dialog__field"><span>{t("stack.place")}</span>
					<select value={place} onChange={e => setPlace(e.target.value)}>
						<option value="">{t("sheet.noBag")}</option>
						{places.map(([id, bagName]) => <option key={id} value={id}>{bagName}</option>)}
					</select>
				</label> : null}
			</div>
			<p className="small muted" role="status">{t("stack.result", {left: item.qty - count, count})}</p>
		</form>
	</Modal>;
}
