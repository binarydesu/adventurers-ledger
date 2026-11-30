// Party treasury: shared coins and loot. The DM edits it. Players claim items and coins for their characters.
import {Fragment, useState} from "react";
import {get, post, patch, del} from "../lib/api.js";
import {useApp} from "../lib/app.jsx";
import {useT} from "../i18n/index.js";
import {Modal, Confirm, SavedNumber} from "./ui.jsx";
import {ItemForm, EntryName, BagToggle, LootColumns} from "./LootEntry.jsx";
import {GiveItemDialog} from "./GiveItem.jsx";
import {CoinName, COIN_ORDER} from "./Coins.jsx";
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
	return <div className="treasury__grid" role="group" aria-label={label}>
		{COIN_ORDER.map(k => <label key={k} className="small"><CoinName type={k} />
			<input type="number" inputMode="numeric" min={0} max={max ?? 1e9} step={1} value={form[k]} aria-label={t("treasury.coinField", {coin: k.toUpperCase()})} onChange={e => onChange({...form, [k]: e.target.value})} />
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
			case "loot": return t("treasury.h.loot", {...p, what: [e.what, e.coins ? amountText(e.coins) : null].filter(Boolean).join(", ")});
			case "item.add": case "item.edit": case "item.remove": case "claim.item": case "give.item": return t(`treasury.h.${e.kind}`, p);
			default: return e.kind;
		}
	})();
	return <div className="small treasury__line"><span>{text}</span> <span className="muted">{new Date(e.at).toLocaleString()}</span></div>;
}

export function Treasury ({party, treasury, onChange}) {
	const t = useT();
	const {toast} = useApp();
	const isDm = party.role === "dm";
	const base = `/api/parties/${party.id}/treasury`;
	const mine = party.members.filter(m => party.myCharacters.includes(m.characterId));
	const [charId, setCharId] = useState(mine[0]?.characterId || "");
	const claimChar = mine.some(m => m.characterId === charId) ? charId : mine[0]?.characterId || "";
	const [dmCoins, setDmCoins] = useState(emptyForm);
	const [claimCoins, setClaimCoins] = useState(emptyForm);
	const [qtys, setQtys] = useState({});
	const [openBags, setOpenBags] = useState({});
	const [removeBag, setRemoveBag] = useState(null);
	const [confirmSplit, setConfirmSplit] = useState(false);
	const [giving, setGiving] = useState(false);
	const [busy, setBusy] = useState(false);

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

	/** Take `qty` of a treasury entry for the chosen character. `bagId` names the bag that holds it. */
	const claim = (entry, qty, bagId = null) => {
		const name = mine.find(m => m.characterId === claimChar)?.name;
		if (!Number.isSafeInteger(qty) || qty < 1 || qty > entry.qty) return toast(t("treasury.badQty", {max: entry.qty}), "error");
		return run(() => post(`${base}/claim`, {characterId: claimChar, itemId: entry.id, qty, ...(bagId ? {bagId} : {})}), () => t("treasury.claimed", {name}));
	};
	const actions = (entry, bagId = null) => <td className="treasury__actions">
		{!mine.length ? null : entry.contents
			? <button type="button" className="btn btn-xs btn-primary" disabled={busy} aria-label={t("loot.takeBag", {name: entry.name})} onClick={() => claim(entry, 1)}>{t("loot.takeAll")}</button>
			: <>
				<input type="number" inputMode="numeric" min={1} max={entry.qty} step={1} value={qtys[entry.id] ?? 1} aria-label={t("treasury.claimQty", {name: entry.name})} className="treasury__claimqty"
					onChange={e => setQtys({...qtys, [entry.id]: e.target.value})} />
				<button type="button" className="btn btn-xs btn-primary" disabled={busy} onClick={() => claim(entry, Number(qtys[entry.id] ?? 1), bagId)}>{t("treasury.claim")}</button>
			</>}
		{isDm ? <button type="button" className="plain-btn" aria-label={t("treasury.removeItem", {name: entry.name})} disabled={busy} onClick={() => {
			if (entry.contents?.length) setRemoveBag(entry);
			else run(() => del(bagId ? `${base}/items/${bagId}/contents/${entry.id}` : `${base}/items/${entry.id}`));
		}}>{"✕"}</button> : null}
	</td>;

	return <section className="panel treasury" aria-label={t("treasury.title")}>
		<div className="panel__head"><h3 className="panel__title">{t("treasury.title")}</h3></div>
		<div className="panel__body">
			<div className="stat-row treasury__stats" aria-label={t("treasury.coins")}>
				{COIN_ORDER.map(k => <div key={k} className="stat"><div className="label"><CoinName type={k} /></div><div className="value" data-testid={`treasury-${k}`}>{treasury.coins[k]}</div></div>)}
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
					<span className="grow" />
					<button type="button" className="btn btn-sm" onClick={() => setGiving(true)}>{t("give.open")}</button>
				</div>
				<div className="mt">
					<CoinFields form={claimCoins} onChange={setClaimCoins} label={t("treasury.claimCoinAmounts")} max={1e9} />
				</div>
				<div className="row mt">
					<button type="button" className="btn btn-sm btn-primary" disabled={busy || !hasAny(claimAmounts)} onClick={async () => {
						const name = mine.find(m => m.characterId === claimChar)?.name;
						if (await run(() => post(`${base}/claim`, {characterId: claimChar, coins: claimAmounts}), () => t("treasury.claimed", {name}))) setClaimCoins(emptyForm());
					}}>{t("treasury.claimCoins")}</button>
					<button type="button" className="btn btn-sm" disabled={busy} onClick={() => setClaimCoins(Object.fromEntries(COINS.map(k => [k, treasury.coins[k] ? String(treasury.coins[k]) : ""])))}>{t("treasury.claimAll")}</button>
				</div>
			</div> : isDm ? null : <p className="small muted">{t("treasury.noCharacter")}</p>}

			<h4 className="treasury__sub">{t("treasury.items")}</h4>
			{treasury.items.length ? <table className="table loot-cols loot-cols--outer"><LootColumns /><thead><tr><th>{t("treasury.itemName")}</th><th>{t("treasury.itemQty")}</th><th /></tr></thead><tbody>
				{treasury.items.map(it => {
					const open = Boolean(openBags[it.id]);
					return <Fragment key={it.id}>
						<tr>
							<td><EntryName entry={it} />{it.contents ? <> <BagToggle bag={it} open={open} onToggle={() => setOpenBags({...openBags, [it.id]: !open})} /></> : null}</td>
							<td>{isDm && !it.contents ? <SavedNumber min={1} max={99999} value={it.qty} aria-label={t("treasury.qtyOf", {name: it.name})} style={{width: 76}} onSave={n => run(() => patch(`${base}/items/${it.id}`, {qty: n}))} /> : it.qty}</td>
							{actions(it)}
						</tr>
						{it.contents && open ? (it.contents.length ? it.contents.map(inner => <tr key={inner.id} className="bag__row">
							<td className="bag__cell"><EntryName entry={inner} /></td>
							<td>{inner.qty}</td>
							{actions(inner, it.id)}
						</tr>) : <tr className="bag__row"><td className="bag__cell small muted" colSpan={3}>{t("loot.bagEmpty")}</td></tr>) : null}
					</Fragment>;
				})}
			</tbody></table> : <p className="small muted">{t("treasury.noItems")}</p>}

			{isDm ? <ItemForm ruleset={party.ruleset} label={t("treasury.addItem")} addLabel={t("treasury.addItem")} busy={busy}
				onAdd={item => run(() => post(`${base}/items`, item))} /> : null}

			<h4 className="treasury__sub">{t("treasury.history")}</h4>
			<div className="treasury__history">{treasury.history.length
				? treasury.history.slice().reverse().map(e => <HistoryLine key={e.id} e={e} t={t} />)
				: <p className="small muted">{t("treasury.noHistory")}</p>}</div>
		</div>
		{giving && claimChar ? <GiveItemDialog party={party} characters={mine} characterId={claimChar} onCharacter={setCharId} onGiven={onChange} onClose={() => setGiving(false)} /> : null}
		{removeBag ? <Confirm message={t("loot.removeBagConfirm", {name: removeBag.name})} onNo={() => setRemoveBag(null)} onYes={() => {
			const bag = removeBag;
			setRemoveBag(null);
			run(() => del(`${base}/items/${bag.id}`));
		}} /> : null}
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
