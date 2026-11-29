// Party treasury: shared coins and loot. The DM edits it. Players claim items and coins for their characters.
import {useMemo, useState} from "react";
import {get, post, patch, del} from "../lib/api.js";
import {useApp} from "../lib/app.jsx";
import {useT} from "../i18n/index.js";
import {Modal, IntField} from "./ui.jsx";
import {CoinName} from "./Coins.jsx";
import {entKey} from "@shared/util.js";
import {COINS} from "@shared/treasury.js";

const emptyForm = () => ({cp: "", sp: "", ep: "", gp: "", pp: ""});

/** The amounts of a coin form, or null when a field is not a whole number of at least 0. Empty fields count as 0. */
function formAmounts (form) {
	const out = {};
	for (const k of COINS) {
		const n = form[k] === "" ? 0 : Number(form[k]);
		if (!Number.isSafeInteger(n) || n < 0 || n > 1e9) return null;
		if (n) out[k] = n;
	}
	return out;
}

const amountText = (c, signed = false) => ["pp", "gp", "ep", "sp", "cp"].filter(k => c?.[k]).map(k => `${signed && c[k] > 0 ? "+" : ""}${c[k]} ${k}`).join(", ") || "0";

function CoinFields ({form, onChange, label, max}) {
	const t = useT();
	return <div className="row treasury__coins" role="group" aria-label={label}>
		{COINS.map(k => <label key={k} className="row small"><CoinName type={k} />
			<input type="number" inputMode="numeric" min={0} max={max ?? 1e9} step={1} value={form[k]} aria-label={t("treasury.coinField", {coin: k.toUpperCase()})} onChange={e => onChange({...form, [k]: e.target.value})} style={{width: 84}} />
		</label>)}
	</div>;
}

function HistoryLine ({e, t}) {
	const text = (() => {
		const p = {by: e.by, character: e.characterName, name: e.item?.name, qty: e.item?.qty, count: e.count};
		switch (e.kind) {
			case "coins": return t("treasury.h.coins", {...p, coins: amountText(e.coins, true)});
			case "claim.coins": return t("treasury.h.claim.coins", {...p, coins: amountText(e.coins)});
			case "split": return t("treasury.h.split", {...p, coins: amountText(e.coins)});
			case "item.add": case "item.edit": case "item.remove": case "claim.item": return t(`treasury.h.${e.kind}`, p);
			default: return e.kind;
		}
	})();
	return <div className="small treasury__line"><span>{text}</span> <span className="muted">{new Date(e.at).toLocaleString()}</span></div>;
}

export function Treasury ({party, treasury, onChange}) {
	const t = useT();
	const {toast, idx, setPopover} = useApp();
	const isDm = party.role === "dm";
	const base = `/api/parties/${party.id}/treasury`;
	const mine = party.members.filter(m => party.myCharacters.includes(m.characterId));
	const [charId, setCharId] = useState(mine[0]?.characterId || "");
	const claimChar = mine.some(m => m.characterId === charId) ? charId : mine[0]?.characterId || "";
	const [dmCoins, setDmCoins] = useState(emptyForm);
	const [claimCoins, setClaimCoins] = useState(emptyForm);
	const [qtys, setQtys] = useState({});
	const [newItem, setNewItem] = useState({name: "", qty: 1, note: "", key: null});
	const [search, setSearch] = useState("");
	const [confirmSplit, setConfirmSplit] = useState(false);
	const [busy, setBusy] = useState(false);

	const allItems = useMemo(() => {
		if (!idx) return [];
		const list = [];
		for (const it of idx.baseitems.values()) if (!(party.ruleset === "2024" && it.edition === "classic") && !(party.ruleset === "2014" && it.edition === "one")) list.push(it);
		for (const it of idx.items.values()) list.push(it);
		return list;
	}, [idx, party.ruleset]);
	const matches = useMemo(() => {
		const q = search.trim().toLowerCase();
		if (q.length < 2) return [];
		return allItems.filter(it => String(it.name).toLowerCase().includes(q)).slice(0, 8);
	}, [allItems, search]);

	if (!treasury) return null;
	const reload = async () => {
		try {
			onChange((await get(base)).treasury);
		} catch { /* the live connection or the next action shows the problem */ }
	};
	/** Run one request. A refusal (for example "someone else was faster") shows its message and reloads the treasury. */
	const run = async (fn, doneMessage) => {
		if (busy) return false;
		setBusy(true);
		try {
			const res = await fn();
			if (res?.treasury) onChange(res.treasury);
			if (doneMessage) toast(doneMessage(res), "success");
			return true;
		} catch (e) {
			toast(e.message, "error");
			await reload();
			return false;
		} finally {
			setBusy(false);
		}
	};
	const dmAmounts = formAmounts(dmCoins);
	const claimAmounts = formAmounts(claimCoins);
	const hasAny = a => a && Object.keys(a).length > 0;
	const showItem = key => (idx?.items.get(key) || idx?.baseitems.get(key)) ?? null;

	return <section className="panel treasury" aria-label={t("treasury.title")}>
		<div className="panel__head"><h3 className="panel__title">{t("treasury.title")}</h3></div>
		<div className="panel__body">
			<div className="stat-row treasury__stats" aria-label={t("treasury.coins")}>
				{["pp", "gp", "ep", "sp", "cp"].map(k => <div key={k} className="stat"><div className="label"><CoinName type={k} /></div><div className="value" data-testid={`treasury-${k}`}>{treasury.coins[k]}</div></div>)}
			</div>

			{isDm ? <div className="mb">
				<CoinFields form={dmCoins} onChange={setDmCoins} label={t("treasury.coinAmounts")} />
				<div className="row mt">
					<button type="button" className="btn btn-sm btn-primary" disabled={busy || !hasAny(dmAmounts)} onClick={async () => {
						if (await run(() => post(`${base}/coins`, {delta: dmAmounts}))) setDmCoins(emptyForm());
					}}>{t("treasury.add")}</button>
					<button type="button" className="btn btn-sm" disabled={busy || !hasAny(dmAmounts)} onClick={async () => {
						const delta = Object.fromEntries(Object.entries(dmAmounts).map(([k, n]) => [k, -n]));
						if (await run(() => post(`${base}/coins`, {delta}))) setDmCoins(emptyForm());
					}}>{t("treasury.take")}</button>
					<span className="grow" />
					<button type="button" className="btn btn-sm" disabled={busy || !party.members.length} onClick={() => setConfirmSplit(true)}>{t("treasury.split")}</button>
				</div>
			</div> : null}

			{mine.length ? <div className="mb">
				<div className="row">
					{mine.length > 1 ? <label className="row small">{t("treasury.claimFor")} <select value={claimChar} onChange={e => setCharId(e.target.value)}>{mine.map(m => <option key={m.characterId} value={m.characterId}>{m.name}</option>)}</select></label>
						: <span className="small">{t("treasury.claimFor")} <b>{mine[0].name}</b></span>}
				</div>
				<div className="row mt">
					<CoinFields form={claimCoins} onChange={setClaimCoins} label={t("treasury.claimCoinAmounts")} max={1e9} />
					<button type="button" className="btn btn-sm btn-primary" disabled={busy || !hasAny(claimAmounts)} onClick={async () => {
						const name = mine.find(m => m.characterId === claimChar)?.name;
						if (await run(() => post(`${base}/claim`, {characterId: claimChar, coins: claimAmounts}), () => t("treasury.claimed", {name}))) setClaimCoins(emptyForm());
					}}>{t("treasury.claimCoins")}</button>
					<button type="button" className="btn btn-sm" disabled={busy} onClick={() => setClaimCoins(Object.fromEntries(COINS.map(k => [k, treasury.coins[k] ? String(treasury.coins[k]) : ""])))}>{t("treasury.claimAll")}</button>
				</div>
			</div> : isDm ? null : <p className="small muted">{t("treasury.noCharacter")}</p>}

			<h4 className="treasury__sub">{t("treasury.items")}</h4>
			{treasury.items.length ? <table className="table"><thead><tr><th>{t("treasury.itemName")}</th><th>{t("treasury.itemQty")}</th><th /></tr></thead><tbody>
				{treasury.items.map(it => {
					const entity = it.key ? showItem(it.key) : null;
					return <tr key={it.id}>
						<td>{entity ? <button type="button" className="rd__ref" onClick={() => setPopover({kind: "item", entity})}>{it.name}</button> : <span>{it.name}</span>}
							{it.note ? <div className="small muted treasury__note">{it.note}</div> : null}</td>
						<td>{isDm ? <IntField min={1} max={99999} value={it.qty} aria-label={t("treasury.qtyOf", {name: it.name})} style={{width: 76}} onCommit={n => run(() => patch(`${base}/items/${it.id}`, {qty: n}))} /> : it.qty}</td>
						<td className="treasury__actions">
							{mine.length ? <>
								<input type="number" inputMode="numeric" min={1} max={it.qty} step={1} value={qtys[it.id] ?? 1} aria-label={t("treasury.claimQty", {name: it.name})} style={{width: 64}}
									onChange={e => setQtys({...qtys, [it.id]: e.target.value})} />
								<button type="button" className="btn btn-xs btn-primary" disabled={busy} onClick={() => {
									const qty = Number(qtys[it.id] ?? 1);
									const name = mine.find(m => m.characterId === claimChar)?.name;
									if (!Number.isSafeInteger(qty) || qty < 1 || qty > it.qty) return toast(t("treasury.badQty", {max: it.qty}), "error");
									run(() => post(`${base}/claim`, {characterId: claimChar, itemId: it.id, qty}), () => t("treasury.claimed", {name}));
								}}>{t("treasury.claim")}</button>
							</> : null}
							{isDm ? <button type="button" className="plain-btn" aria-label={t("treasury.removeItem", {name: it.name})} disabled={busy} onClick={() => run(() => del(`${base}/items/${it.id}`))}>{"✕"}</button> : null}
						</td>
					</tr>;
				})}
			</tbody></table> : <p className="small muted">{t("treasury.noItems")}</p>}

			{isDm ? <form className="treasury__new mt" onSubmit={async e => {
				e.preventDefault();
				const qty = Number(newItem.qty);
				if (!newItem.name.trim() || !Number.isSafeInteger(qty) || qty < 1 || qty > 99999) return;
				const body = {name: newItem.name.trim(), qty, note: newItem.note.trim() || null, key: newItem.key};
				if (await run(() => post(`${base}/items`, body))) {
					setNewItem({name: "", qty: 1, note: "", key: null});
					setSearch("");
				}
			}}>
				<div className="row">
					<input type="text" maxLength={80} required placeholder={t("treasury.itemName")} aria-label={t("treasury.itemName")} value={newItem.name} onChange={e => setNewItem({...newItem, name: e.target.value, key: null})} />
					<input type="number" min={1} max={99999} step={1} aria-label={t("treasury.itemQty")} value={newItem.qty} onChange={e => setNewItem({...newItem, qty: e.target.value})} style={{width: 76}} />
					<input type="text" maxLength={500} placeholder={t("treasury.itemNote")} aria-label={t("treasury.itemNote")} value={newItem.note} onChange={e => setNewItem({...newItem, note: e.target.value})} className="grow" />
					<button className="btn btn-sm btn-primary" disabled={busy}>{t("treasury.addItem")}</button>
				</div>
				{idx ? <div className="row mt">
					<input type="search" placeholder={t("treasury.itemSearch")} aria-label={t("treasury.itemSearch")} value={search} onChange={e => setSearch(e.target.value)} />
					{newItem.key ? <span className="small">{t("treasury.itemLinked", {name: newItem.name})} <button type="button" className="btn btn-xs" onClick={() => setNewItem({...newItem, key: null})}>{t("treasury.unlink")}</button></span> : null}
				</div> : null}
				{matches.length ? <ul className="list-plain treasury__matches">{matches.map(it => <li key={entKey(it.name, it.source)}>
					<button type="button" className="rd__ref" onClick={() => {
						setNewItem({...newItem, name: String(it.name).slice(0, 80), key: entKey(it.name, it.source)});
						setSearch("");
					}}>{it.name}</button> <span className="small muted">{it.source}</span>
				</li>)}</ul> : null}
			</form> : null}

			<h4 className="treasury__sub">{t("treasury.history")}</h4>
			<div className="treasury__history">{treasury.history.length
				? treasury.history.slice().reverse().map(e => <HistoryLine key={e.id} e={e} t={t} />)
				: <p className="small muted">{t("treasury.noHistory")}</p>}</div>
		</div>
		{confirmSplit ? <Modal title={t("treasury.split")} onClose={() => setConfirmSplit(false)} footer={<>
			<button className="btn" onClick={() => setConfirmSplit(false)}>{t("common.cancel")}</button>
			<button className="btn btn-primary" onClick={async () => {
				setConfirmSplit(false);
				await run(() => post(`${base}/split`, {}), res => t("treasury.splitDone", {coins: amountText(res.share)}));
			}}>{t("treasury.split")}</button></>}>
			<p>{t("treasury.splitConfirm", {n: party.members.length})}</p>
		</Modal> : null}
	</section>;
}
