// The equipment shop: buy items with the coins of the character. Prices come from the rules data. A purchase
// goes into the inventory at once. What was bought while the shop is open can be returned for the full price.
import {useMemo, useState} from "react";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {IntField} from "../ui.jsx";
import {EntityView} from "../EntityView.jsx";
import {FilterList, itemColumns, itemFilterDefs, itemRow} from "../FilterList.jsx";
import {walletCp, priceOf, buy, giveBack, forSale} from "@shared/engine/shop.js";
import {Money, CoinName, COIN_ORDER} from "../Coins.jsx";
import {makeSourceFilter} from "@shared/engine/sources.js";
import {entKey} from "@shared/util.js";

const isMagic = item => Boolean(item.rarity) && item.rarity !== "none";

/** The shop of the character editor. It stands behind a button, because its list is long. */
export function ShopPanel ({char, update, policy}) {
	const t = useT();
	const [open, setOpen] = useState(false);
	return <div className="panel">
		<div className="panel__head"><h3 className="panel__title">{t("shop.title")}</h3><span className="grow" />
			<button type="button" className="btn btn-sm" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? t("shop.close") : t("shop.open")}</button>
		</div>
		{open ? <div className="panel__body"><Shop char={char} update={update} policy={policy} /></div> : null}
	</div>;
}

function Shop ({char, update, policy}) {
	const t = useT();
	const {idx, setPopover} = useApp();
	const [magic, setMagic] = useState(false);
	const [bought, setBought] = useState([]); // [{entryId, ref, name, price, qty}]
	const wallet = walletCp(char.currency);

	// Everything on sale for the ruleset from the allowed sources.
	const goods = useMemo(() => {
		const allowed = makeSourceFilter(policy);
		const context = {
			ruleset: char.ruleset,
			exists: uid => {
				const key = String(uid).toLowerCase();
				return idx.items.has(key) || idx.baseitems.has(key);
			},
			yearOf: source => idx.sourceById.get(String(source).toLowerCase())?.edition,
		};
		const found = new Map();
		for (const item of [...idx.baseitems.values(), ...idx.items.values()]) {
			if (allowed(item.source) && forSale(item, context)) found.set(entKey(item.name, item.source), item);
		}
		return [...found];
	}, [idx, char.ruleset, policy]);
	const rows = useMemo(() => goods.filter(([, item]) => magic || !isMagic(item)).map(([key, item]) => itemRow(item, key, idx)), [goods, magic, idx]);
	// The price is the filter that a buyer needs most, so it stands above the list.
	const filters = useMemo(() => itemFilterDefs(rows, t).map(f => (f.id === "cost" ? {
		...f, inline: true, quick: wallet ? [{label: t("shop.affordable"), range: {to: wallet / 100}}] : []
	} : f)), [rows, wallet, t]);
	const priceOfRow = r => priceOf(r.entity.entity);

	const purchase = r => {
		const price = priceOfRow(r);
		const before = bought.find(b => b.ref === r.key && char.inventory?.some(e => e.id === b.entryId));
		const out = buy(char, r.key, price, {entryId: before?.entryId});
		if (!out) return;
		update(out.char);
		setBought(list => (list.some(b => b.entryId === out.entryId)
			? list.map(b => (b.entryId === out.entryId ? {...b, qty: b.qty + 1} : b))
			: [...list, {entryId: out.entryId, ref: r.key, name: r.name, price, qty: 1}]));
	};
	const takeBack = b => {
		const out = giveBack(char, b.entryId, b.price);
		if (out) update(out);
		// An entry that is gone (removed on the inventory list) cannot be returned any more.
		setBought(list => list.map(x => (x.entryId === b.entryId ? {...x, qty: out ? x.qty - 1 : 0} : x)).filter(x => x.qty > 0));
	};
	const spent = bought.reduce((sum, b) => sum + b.price * b.qty, 0);

	return <div className="shop">
		<p className="small muted">{t("shop.intro")}</p>
		<div className="row mb shop__money">
			<span>{t("shop.money")} <b data-testid="shop-money"><Money cp={wallet} /></b></span>
			{COIN_ORDER.map(coin => <label key={coin} className="row small"><CoinName type={coin} />
				<IntField min={0} max={1e9} value={char.currency?.[coin] || 0} aria-label={t("shop.coin", {coin: coin.toUpperCase()})}
					onCommit={n => update({...char, currency: {cp: 0, sp: 0, ep: 0, gp: 0, pp: 0, ...char.currency, [coin]: n}})} />
			</label>)}
		</div>
		{!wallet ? <p className="small"><span className="tag tag-optional">{t("shop.noMoneyTag")}</span> {t("shop.noMoney")}</p> : null}
		{bought.length ? <div className="shop__bought mb">
			<h4 className="rd__h">{t("shop.bought")}</h4>
			<table className="table">
				<thead><tr><th>{t("filter.col.name")}</th><th>{t("shop.qty")}</th><th>{t("shop.each")}</th><th>{t("shop.sum")}</th><th /></tr></thead>
				<tbody>
					{bought.map(b => <tr key={b.entryId}><td>{b.name}</td><td>{b.qty}</td><td><Money cp={b.price} /></td><td><Money cp={b.price * b.qty} /></td>
						<td className="right">
							<button type="button" className="btn btn-xs" aria-label={t("shop.returnOne", {
								name: b.name
							})} onClick={() => takeBack(b)}>{t("shop.return")}</button>
						</td></tr>)}
				</tbody>
			</table>
			<p className="small">{t("shop.spent")} <Money cp={spent} /> <span className="muted">{t("shop.returnHint")}</span></p>
		</div> : null}
		<label className="row small mb"><input type="checkbox" checked={magic} onChange={e => setMagic(e.target.checked)} /> {t("shop.magic")}</label>
		<FilterList rows={rows} columns={itemColumns(t)} filters={filters}
			onShow={r => setPopover(r.entity)}
			renderDetail={r => <EntityView kind="item" entity={r.entity.entity} />}
			action={{label: () => t("shop.buy"), disabled: r => priceOfRow(r) > wallet, onClick: purchase}} />
	</div>;
}
