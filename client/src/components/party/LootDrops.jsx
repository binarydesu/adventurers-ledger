// Prepared loot of the game master. Only the game master sees this panel, and the server sends the drops to
// nobody else. "Drop" moves loot into the party treasury, where the players see it and claim it.
import {Fragment, useEffect, useState} from "react";
import {post, put, del} from "../../lib/api.js";
import {useApp} from "../../lib/app.jsx";
import {useSavedList} from "../../lib/saved-list.js";
import {useT} from "../../i18n/index.js";
import {Confirm, Icon, SavedNumber, NoList} from "../ui.jsx";
import {CoinName, COIN_ORDER} from "../Coins.jsx";
import {ItemForm, EntryName, BagToggle, LootColumns} from "./LootEntry.jsx";
import {LootGenerator} from "./LootGenerator.jsx";

/** The rows of the entries of one drop. `save(id, change)` stores the drop, `release(id, what)` moves loot to the treasury. */
function DropEntries ({drop, party, openBags, setOpenBags, save, release, setConfirm}) {
	const t = useT();
	return drop.entries.map(entry => {
		const bagOpen = Boolean(openBags[entry.id]);
		const change = fn => save(drop.id, d => ({entries: fn(d.entries)}));
		const inBag = fn => change(list => list.map(e => (e.id === entry.id ? {...e, contents: fn(e.contents)} : e)));
		return <Fragment key={entry.id}>
			<tr>
				<td>
					<EntryName entry={entry} />
					{entry.contents ? <> <BagToggle bag={entry} open={bagOpen} onToggle={() => setOpenBags({...openBags, [entry.id]: !bagOpen})} /></> : null}
				</td>
				<td>{entry.contents ? 1 : <SavedNumber min={1} max={99999} value={entry.qty} aria-label={t("treasury.qtyOf", {name: entry.name})}
					style={{width: 76}}
					onSave={qty => change(list => list.map(e => (e.id === entry.id ? {...e, qty} : e)))} />}</td>
				<td className="treasury__actions">
					<button type="button" className="btn btn-xs btn-primary" aria-label={t("loot.dropEntry", {name: entry.name})}
						onClick={() => release(drop.id, {entryId: entry.id})}>{t("loot.drop")}</button>
					<button type="button" className="plain-btn" aria-label={t("loot.removeEntry", {name: entry.name})} onClick={() => (entry.contents?.length
						? setConfirm({message: t("loot.removeBagConfirm", {name: entry.name}), yes: () => change(list => list.filter(e => e.id !== entry.id))})
						: change(list => list.filter(e => e.id !== entry.id)))}>{"✕"}</button>
				</td>
			</tr>
			{entry.contents && bagOpen ? <>
				{entry.contents.map(inner => <tr key={inner.id} className="bag__row">
					<td className="bag__cell"><EntryName entry={inner} /></td>
					<td><SavedNumber min={1} max={99999} value={inner.qty} aria-label={t("treasury.qtyOf", {name: inner.name})} style={{width: 76}}
						onSave={qty => inBag(list => list.map(c => (c.id === inner.id ? {...c, qty} : c)))} /></td>
					<td className="treasury__actions">
						<button type="button" className="plain-btn" aria-label={t("loot.removeEntry", {name: inner.name})}
							onClick={() => inBag(list => list.filter(c => c.id !== inner.id))}>{"✕"}</button>
					</td>
				</tr>)}
				<tr className="bag__row"><td className="bag__cell" colSpan={3}>
					<ItemForm ruleset={party.ruleset} label={t("loot.intoBag", {name: entry.name})} addLabel={t("loot.putIn")}
						onAdd={async item => Boolean(await inBag(list => [...list, item]))} />
				</td></tr>
			</> : null}
		</Fragment>;
	});
}

/**
 * `onDrops` gets each new list. `opened` is {id}: a drop that the encounter planner made or wants to show. Each new
 * object loads the list again and opens the drop.
 */
export function LootDrops ({party, onTreasury, onDrops, opened}) {
	const t = useT();
	const {toast} = useApp();
	const base = `/api/parties/${party.id}/loot`;
	const [name, setName] = useState("");
	const [openDrops, setOpenDrops] = useState({});
	const [openBags, setOpenBags] = useState({});
	const [confirm, setConfirm] = useState(null);
	const {list: drops, failed, latest, queue, reload} = useSavedList(base, "drops", res => res.treasury && onTreasury(res.treasury));
	useEffect(() => {
		if (drops) onDrops?.(drops);
	}, [drops, onDrops]);
	useEffect(() => {
		if (!opened) return;
		setOpenDrops(o => ({...o, [opened.id]: true}));
		reload();
	}, [opened, reload]);

	/** Store a changed drop. `change` gets the latest drop and returns the fields that differ. */
	const save = (id, change) => queue(list => {
		const drop = list.find(d => d.id === id);
		return drop ? put(`${base}/${id}`, {...drop, ...change(drop)}) : null;
	});
	const release = async (id, what) => {
		const res = await queue(list => {
			const drop = list.find(d => d.id === id);
			return drop ? post(`${base}/${id}/release`, {version: drop.version, ...what}) : null;
		});
		if (res) toast(t("loot.dropped"), "success");
	};
	const add = async drop => {
		const known = new Set(latest.current.map(d => d.id));
		const res = await queue(() => post(base, drop));
		if (!res) return false;
		const made = res.drops.find(d => !known.has(d.id));
		if (made) setOpenDrops(o => ({...o, [made.id]: true}));
		return true;
	};
	const create = async e => {
		e.preventDefault();
		if (name.trim() && await add({name: name.trim()})) setName("");
	};

	const head = <div className="panel__head">
		<h3 className="panel__title">{t("loot.title")}</h3>
		<span className="grow" />
		<span className="pill">{t("loot.private")}</span>
	</div>;
	if (failed) return <section className="panel loot" aria-label={t("loot.title")}>
		{head}
		<div className="panel__body"><NoList retry={reload} /></div>
	</section>;
	if (!drops) return null;

	return <section className="panel loot" aria-label={t("loot.title")}>
		{head}
		<div className="panel__body">
			<p className="small muted">{t("loot.intro")}</p>
			<form className="row mb" onSubmit={create}>
				<input type="text" maxLength={80} required placeholder={t("loot.newPlaceholder")} aria-label={t("loot.newName")} value={name}
					onChange={e => setName(e.target.value)} className="grow" />
				<button className="btn btn-sm btn-primary">{t("loot.create")}</button>
			</form>
			<details className="loot__suggest mb"><summary>{t("gen.title")}</summary>
				<LootGenerator party={party} onKeep={async loot => {
					const done = await add({name: name.trim() || t("gen.name"), ...loot});
					if (done) setName("");
					return done;
				}} />
			</details>
			{drops.length ? drops.map(drop => {
				const open = openDrops[drop.id] ?? drops.length === 1;
				const money = COIN_ORDER.some(k => drop.coins[k] > 0);
				return <section key={drop.id} className="loot__drop" aria-label={drop.name}>
					<div className="row loot__head">
						<button type="button" className="plain-btn loot__name" aria-expanded={open}
							onClick={() => setOpenDrops({...openDrops, [drop.id]: !open})}>
							<span aria-hidden="true">{open ? "▾" : "▸"}</span>{" "}
							<b>{drop.name}</b>{" "}
							<span className="small muted">{t("loot.entries", {n: drop.entries.length})}</span>
						</button>
						<span className="grow" />
						<button type="button" className="btn btn-sm btn-primary" disabled={!drop.entries.length
							&& !money} onClick={() => release(drop.id, {})}>{t("loot.dropAll")}</button>
						<button type="button" className="btn btn-sm" aria-label={t("loot.deleteName", {name: drop.name})}
							title={t("loot.deleteName", {name: drop.name})}
							onClick={() => setConfirm({
								message: t("loot.deleteConfirm", {name: drop.name}), yes: () => queue(() => del(`${base}/${drop.id}`))
							})}>
							<Icon name="trash" size={15} />
						</button>
					</div>
					{open ? <div className="loot__body">
						<div className="row treasury__coins" role="group" aria-label={t("loot.coins")}>
							{COIN_ORDER.map(coin => <label key={coin} className="row small"><CoinName type={coin} />
								<SavedNumber min={0} max={1e9} value={drop.coins[coin] || 0} aria-label={t("treasury.coinField", {coin: coin.toUpperCase()})}
									style={{width: 84}}
									onSave={n => save(drop.id, d => ({coins: {...d.coins, [coin]: n}}))} />
							</label>)}
							<button type="button" className="btn btn-xs" disabled={!money} onClick={() => release(drop.id, {
								coins: true
							})}>{t("loot.dropCoins")}</button>
						</div>
						{drop.entries.length ? <table className="table mt loot-cols">
							<LootColumns />
							<thead><tr><th>{t("treasury.itemName")}</th><th>{t("treasury.itemQty")}</th><th /></tr></thead>
							<tbody>
								<DropEntries drop={drop} party={party} openBags={openBags} setOpenBags={setOpenBags} save={save} release={release}
									setConfirm={setConfirm} />
							</tbody>
						</table> : <p className="small muted mt">{t("loot.emptyDrop")}</p>}
						<ItemForm ruleset={party.ruleset} label={t("loot.addTo", {name: drop.name})} addLabel={t("loot.addItem")}
							onAdd={async item => Boolean(await save(drop.id, d => ({entries: [...d.entries, item]})))}
							onAddBag={async bag => {
								const known = new Set(latest.current.find(d => d.id === drop.id)?.entries.map(e => e.id));
								const res = await save(drop.id, d => ({entries: [...d.entries, bag]}));
								const made = res?.drops.find(d => d.id === drop.id)?.entries.find(e => !known.has(e.id));
								// A new bag opens at once, ready to be filled.
								if (made) setOpenBags(o => ({...o, [made.id]: true}));
								return Boolean(res);
							}} />
					</div> : null}
				</section>;
			}) : <p className="small muted">{t("loot.empty")}</p>}
		</div>
		{confirm ? <Confirm message={confirm.message} onNo={() => setConfirm(null)} onYes={() => {
			confirm.yes();
			setConfirm(null);
		}} /> : null}
	</section>;
}
