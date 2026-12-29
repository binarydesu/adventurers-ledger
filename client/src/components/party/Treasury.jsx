// Party treasury: shared coins and loot. The DM edits it. Players claim items and coins for their characters.
import {Fragment, useState} from "react";
import {get, post, patch, del} from "../../lib/api.js";
import {claimUnpacked} from "../../lib/character.js";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {Modal, Confirm, SavedNumber} from "../ui.jsx";
import {ItemForm, EntryName, BagToggle, LootColumns} from "./LootEntry.jsx";
import {GiveItemDialog} from "./GiveItem.jsx";
import {CoinName, COIN_ORDER} from "../Coins.jsx";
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

const amountText = (c, signed = false) => [
	"pp", "gp", "ep", "sp", "cp"
].filter(k => c?.[k]).map(k => `${signed && c[k] > 0 ? "+" : ""}${c[k]} ${k}`).join(", ") || "0";

/** One column for each coin: what the treasury has, and with `form` a field for an amount below it. */
function CoinTable ({coins, form, onChange}) {
	const t = useT();
	return <div className="coin-table" role="group" aria-label={t(form ? "treasury.coinAmounts" : "treasury.coins")}>
		{COIN_ORDER.map(k => <div key={k} className="coin-table__col">
			<CoinName type={k} />
			<b className="coin-table__value" data-testid={`treasury-${k}`}>{coins[k]}</b>
			{form ? <input type="number" inputMode="numeric" min={0} max={1e9} step={1} placeholder="0" value={form[k]}
				aria-label={t("treasury.coinField", {coin: k.toUpperCase()})} onChange={e => onChange({...form, [k]: e.target.value})} /> : null}
		</div>)}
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
	return <div className="small treasury__line">
		<span>{text}</span>{" "}
		<span className="muted">{new Date(e.at).toLocaleString([], {dateStyle: "short", timeStyle: "short"})}</span>
	</div>;
}

/**
 * The requests that change a treasury, one at a time. `run(fn, doneMessage)` returns true when the server took the change.
 * A refusal (for example "someone else was faster") shows its message and reloads the treasury.
 */
function useTreasuryRequests ({base, closed, onChange}) {
	const {toast} = useApp();
	const [sending, setBusy] = useState(false);
	const busy = sending || closed;
	const reload = async () => {
		try {
			onChange((await get(base)).treasury);
		} catch { /* the live connection or the next action shows the problem */ }
	};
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
	return {busy, run};
}

/** `closed`: the table of the game master is not open, so nothing can move. */
export function Treasury ({party, treasury, closed = false, onChange}) {
	const t = useT();
	const {idx, toast} = useApp();
	const isDm = party.role === "dm";
	const base = `/api/parties/${party.id}/treasury`;
	const mine = party.members.filter(m => party.myCharacters.includes(m.characterId));
	const [charId, setCharId] = useState(mine[0]?.characterId || "");
	const claimChar = mine.some(m => m.characterId === charId) ? charId : mine[0]?.characterId || "";
	const [coins, setCoins] = useState(emptyForm);
	const [qtys, setQtys] = useState({});
	const [openBags, setOpenBags] = useState({});
	const [removeBag, setRemoveBag] = useState(null);
	const [confirmSplit, setConfirmSplit] = useState(false);
	const [giving, setGiving] = useState(false);
	const {busy, run} = useTreasuryRequests({base, closed, onChange});

	if (!treasury) return null;
	const amounts = formAmounts(coins);
	const hasAmount = Boolean(amounts) && Object.keys(amounts).length > 0;
	/** Send the typed coins, and empty the fields when the server took them. */
	const sendCoins = async (fn, message) => {
		if (await run(fn, message)) setCoins(emptyForm());
	};

	/** Take `qty` of a treasury entry for the chosen character. `bagId` names the bag that holds it. */
	const claim = (entry, qty, bagId = null) => {
		const name = mine.find(m => m.characterId === claimChar)?.name;
		if (!Number.isSafeInteger(qty) || qty < 1 || qty > entry.qty) return toast(t("treasury.badQty", {max: entry.qty}), "error");
		const send = () => post(`${base}/claim`, {characterId: claimChar, itemId: entry.id, qty, ...(bagId ? {bagId} : {})});
		return run(() => claimUnpacked(claimChar, party, idx, entry, send), () => t("treasury.claimed", {name}));
	};
	const actions = (entry, bagId = null) => <td className="treasury__actions">
		{!mine.length ? null : entry.contents
			? <button type="button" className="btn btn-xs btn-primary" disabled={busy} aria-label={t("loot.takeBag", {name: entry.name})}
				onClick={() => claim(entry, 1)}>{t("loot.takeAll")}</button>
			: <>
				{/* One piece needs no number. */}
				{entry.qty === 1 ? null : <input type="number" inputMode="numeric" min={1} max={entry.qty} step={1} value={qtys[entry.id] ?? 1}
					aria-label={t("treasury.claimQty", {name: entry.name})} className="treasury__claimqty"
					onChange={e => setQtys({...qtys, [entry.id]: e.target.value})} />}
				<button type="button" className="btn btn-xs btn-primary" disabled={busy}
					onClick={() => claim(entry, entry.qty === 1 ? 1 : Number(qtys[entry.id] ?? 1), bagId)}>{t("treasury.claim")}</button>
			</>}
		{isDm ? <button type="button" className="plain-btn" aria-label={t("treasury.removeItem", {name: entry.name})} disabled={busy} onClick={() => {
			if (entry.contents?.length) setRemoveBag(entry);
			else run(() => del(bagId ? `${base}/items/${bagId}/contents/${entry.id}` : `${base}/items/${entry.id}`));
		}}>{"✕"}</button> : null}
	</td>;

	return <section className="panel treasury" aria-label={t("treasury.title")}>
		<div className="panel__body treasury__body">
			<div className="treasury__main">
			{mine.length ? <div className="row treasury__who">
				{mine.length > 1 ? <label className="row small">
					{t("treasury.claimFor")}{" "}
					<select value={claimChar} onChange={e => setCharId(e.target.value)}>
						{mine.map(m => <option key={m.characterId} value={m.characterId}>{m.name}</option>)}
					</select>
				</label>
					: <span className="small">{t("treasury.claimFor")} <b>{mine[0].name}</b></span>}
				<span className="grow" />
				<button type="button" className="btn btn-sm" disabled={busy} onClick={() => setGiving(true)}>{t("give.open")}</button>
			</div> : isDm ? null : <p className="small muted">{t("treasury.noCharacter")}</p>}
			<CoinTable coins={treasury.coins} form={isDm || mine.length ? coins : null} onChange={setCoins} />
			{isDm || mine.length ? <div className="row treasury__buttons">
				{isDm ? <>
					<button type="button" className="btn btn-sm btn-primary" disabled={busy || !hasAmount}
						onClick={() => sendCoins(() => post(`${base}/coins`, {delta: amounts}))}>{t("treasury.add")}</button>
					<button type="button" className="btn btn-sm" disabled={busy || !hasAmount}
						onClick={() => sendCoins(() => post(`${base}/coins`, {
							delta: Object.fromEntries(Object.entries(amounts).map(([k, n]) => [k, -n]))
						}))}>{t("treasury.take")}</button>
				</> : null}
				{mine.length ? <>
					<button type="button" className={`btn btn-sm${isDm ? "" : " btn-primary"}`} disabled={busy || !hasAmount} onClick={() => {
						const name = mine.find(m => m.characterId === claimChar)?.name;
						sendCoins(() => post(`${base}/claim`, {characterId: claimChar, coins: amounts}), () => t("treasury.claimed", {name}));
					}}>{t("treasury.claimCoins")}</button>
					<button type="button" className="btn btn-sm" disabled={busy}
						onClick={() => setCoins(Object.fromEntries(COINS.map(k => [
							k, treasury.coins[k] ? String(treasury.coins[k]) : ""
						])))}>{t("treasury.claimAll")}</button>
				</> : null}
				{isDm ? <button type="button" className="btn btn-sm treasury__split" disabled={busy || !party.members.length}
					onClick={() => setConfirmSplit(true)}>{t("treasury.split")}</button> : null}
			</div> : null}

			<h4 className="treasury__sub">{t("treasury.items")}</h4>
			{treasury.items.length ? <table className="table loot-cols">
				<LootColumns />
				<thead><tr><th>{t("treasury.itemName")}</th><th>{t("treasury.itemQty")}</th><th /></tr></thead>
				<tbody>
					{treasury.items.map(it => {
						const open = Boolean(openBags[it.id]);
						return <Fragment key={it.id}>
							<tr>
								<td>
									<EntryName entry={it} />
									{it.contents ? <> <BagToggle bag={it} open={open} onToggle={() => setOpenBags({...openBags, [it.id]: !open})} /></> : null}
								</td>
								<td>{isDm && !it.contents ? <SavedNumber min={1} max={99999} value={it.qty} aria-label={t("treasury.qtyOf", {name: it.name})}
									style={{width: 76}} onSave={n => run(() => patch(`${base}/items/${it.id}`, {qty: n}))} /> : it.qty}</td>
								{actions(it)}
							</tr>
							{it.contents && open ? (it.contents.length ? it.contents.map(inner => <tr key={inner.id} className="bag__row">
								<td className="bag__cell"><EntryName entry={inner} /></td>
								<td>{inner.qty}</td>
								{actions(inner, it.id)}
							</tr>) : <tr className="bag__row"><td className="bag__cell small muted" colSpan={3}>{t("loot.bagEmpty")}</td></tr>) : null}
						</Fragment>;
					})}
				</tbody>
			</table> : <p className="small muted">{t("treasury.noItems")}</p>}

			{isDm ? <ItemForm ruleset={party.ruleset} label={t("treasury.addItem")} addLabel={t("treasury.addItem")} busy={busy}
				onAdd={item => run(() => post(`${base}/items`, item))} /> : null}
			</div>

			<div className="treasury__side">
			<h4 className="treasury__sub">{t("treasury.history")}</h4>
			<div className="treasury__history">{treasury.history.length
				? treasury.history.slice().reverse().map(e => <HistoryLine key={e.id} e={e} t={t} />)
				: <p className="small muted">{t("treasury.noHistory")}</p>}</div>
			</div>
		</div>
		{giving && claimChar ? <GiveItemDialog party={party} characters={mine} characterId={claimChar} onCharacter={setCharId} onGiven={onChange}
			onClose={() => setGiving(false)} /> : null}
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
