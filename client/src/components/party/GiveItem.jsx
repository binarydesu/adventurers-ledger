// A player puts an item of an own character into the party treasury, for the others to claim.
import {useCallback, useEffect, useRef, useState} from "react";
import {get, patch, post} from "../../lib/api.js";
import {useApp} from "../../lib/app.jsx";
import {effectivePolicy} from "../../lib/source-policy.js";
import {computeSummary} from "../../lib/summary.js";
import {makeSender} from "../../lib/save-queue.js";
import {useT} from "../../i18n/index.js";
import {Modal, Spinner} from "../ui.jsx";
import {evaluate} from "@shared/engine/evaluate.js";
import {repairItemRefs} from "@shared/engine/equipment.js";
import {diffFields} from "@shared/character-fields.js";

/** The inventory in the order of the sheet: each bag with its contents right after it. */
function inOrder (inventory) {
	const have = inventory.filter(it => it.qty > 0);
	return have.filter(it => !it.container).flatMap(it => [it, ...have.filter(x => x.container === it.id)]);
}

export function GiveItemDialog ({party, characters, characterId, onCharacter, onGiven, onClose}) {
	const t = useT();
	const {idx, toast} = useApp();
	const [state, setState] = useState(null); // {id, version, items}
	const [qtys, setQtys] = useState({});
	const [busy, setBusy] = useState(false);

	const asked = useRef(null); // the newest load. An answer for the character before does not count.
	const load = useCallback(async () => {
		const own = asked.current = {};
		setState(null);
		setQtys({});
		try {
			const res = await get(`/api/characters/${encodeURIComponent(characterId)}`);
			let {version, data} = res.character;
			const policy = {sourcePolicy: effectivePolicy(data, party)};
			// An own item that is only an item reference in text is saved as the item first. The treasury then gets the item.
			const repaired = repairItemRefs(data, idx);
			if (repaired !== data) {
				const changes = diffFields(data, repaired).map(c => ({...c, age: 0}));
				const saved = await patch(`/api/characters/${encodeURIComponent(characterId)}`, {
					sender: makeSender(), version, changes, summary: computeSummary(evaluate(repaired, idx, policy), repaired)
				});
				version = saved.version;
				data = saved.data || repaired;
			}
			if (asked.current === own) setState({id: characterId, version, items: evaluate(data, idx, policy).sheet.inventory});
		} catch (e) {
			if (asked.current !== own) return;
			toast(e.message, "error");
			onClose();
		}
		// The dialog loads again only for another character, not when the party view updates.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [characterId, idx]);

	useEffect(() => {
		load();
	}, [load]);

	const give = async (item, qty) => {
		if (!Number.isSafeInteger(qty) || qty < 1 || qty > item.qty) return toast(t("give.badQty", {max: item.qty}), "error");
		setBusy(true);
		try {
			const names = Object.fromEntries([item, ...state.items.filter(x => x.container === item.id)].map(x => [x.id, x.name]));
			const res = await post(`/api/parties/${party.id}/treasury/give`, {characterId: state.id, entryId: item.id, qty, version: state.version, names});
			onGiven(res.treasury);
			toast(t("give.done", {name: item.name}), "success");
		} catch (e) {
			toast(e.message, "error");
		} finally {
			// The list shows what the character has now, also after a refusal.
			await load();
			setBusy(false);
		}
	};

	const items = state ? inOrder(state.items) : [];
	return <Modal title={t("give.title")} onClose={onClose} footer={<button type="button" className="btn" onClick={onClose}>{t("common.close")}</button>}>
		<p className="small">{t("give.intro")}</p>
		{characters.length > 1 ? <label className="row small">
			{t("give.from")}{" "}
			<select value={characterId} disabled={busy} onChange={e => onCharacter(e.target.value)}>{characters.map(m => <option key={m.characterId}
				value={m.characterId}>{m.name}</option>)}</select>
		</label> : null}
		{!state ? <Spinner label={t("common.loading")} /> : null}
		{state && !items.length ? <p className="small muted">{t("give.empty")}</p> : null}
		{state && items.length ? <table className="table give-table">
			<thead><tr><th>{t("treasury.itemName")}</th><th>{t("treasury.itemQty")}</th><th /></tr></thead>
			<tbody>{items.map(item => {
				const inside = state.items.filter(x => x.container === item.id && x.qty > 0).length;
				// A bag with contents goes as a whole, so it has no quantity to choose.
				const whole = inside > 0 || item.qty === 1;
				return <tr key={item.id} className={item.container ? "bag__row" : undefined}>
					<td className={item.container ? "bag__cell" : undefined}>
						{item.name}
						{inside ? <span className="small muted"> {t("give.inside", {n: inside})}</span> : null}
					</td>
					<td>
						{whole ? item.qty : <input type="number" inputMode="numeric" min={1} max={item.qty} step={1} value={qtys[item.id] ?? 1}
							aria-label={t("give.qtyOf", {
								name: item.name
							})} style={{width: 64}} onChange={e => setQtys({...qtys, [item.id]: e.target.value})} />}
						{whole ? null : <span className="small muted"> / {item.qty}</span>}
					</td>
					<td className="give-table__act">
						<button type="button" className="btn btn-xs btn-primary" disabled={busy} aria-label={t("give.putName", {name: item.name})}
							onClick={() => give(item, whole ? 1 : Number(qtys[item.id] ?? 1))}>{t("give.put")}</button>
					</td>
				</tr>;
			})}</tbody>
		</table> : null}
	</Modal>;
}
