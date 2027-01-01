// The monsters of one encounter: the table of its rows, and the dialog that adds more.
import {useCallback, useEffect, useMemo, useState} from "react";
import {Modal} from "../ui.jsx";
import {MonsterBrowser} from "../MonsterBrowser.jsx";
import {BrowserFavorites} from "../sheet/Favorites.jsx";
import {kindsOf} from "./encounter-monsters.js";
import {monsterXp, xpTable} from "@shared/engine/encounter.js";
import {ENCOUNTER_LIMITS, monsterId, rowId} from "@shared/encounter-plan.js";

/**
 * The round in which a monster arrives. An empty field and round 1 mean that it is there from the start. `onSave` returns false
 * when it cannot be this round.
 */
function ArrivalField ({value, name, onSave, t}) {
	const [text, setText] = useState(String(value ?? ""));
	useEffect(() => setText(String(value ?? "")), [value]);
	const save = () => {
		const n = Math.trunc(Number(text));
		const next = text.trim() && n > 1 ? Math.min(ENCOUNTER_LIMITS.arrives, n) : undefined;
		setText(String(next ?? ""));
		if (next !== value && onSave(next) === false) setText(String(value ?? ""));
	};
	return <input type="number" inputMode="numeric" min={1} max={ENCOUNTER_LIMITS.arrives} placeholder="1" value={text}
		aria-label={t("enc.arrivesOf", {name})} title={t("enc.arrivesHelp")}
		onChange={e => setText(e.target.value)} onBlur={save} onKeyDown={e => e.key === "Enter" && save()} />;
}

/** The name of a monster with its marks. The name opens the stat block when there is one. */
function MonsterName ({monster: m, onRead, t}) {
	const read = () => onRead({k: m.key, npcId: m.npcId, name: m.name});
	const name = m.entry || m.npc ? <button type="button" className="rd__ref" onClick={read}>{m.name}</button> : m.name;
	const kind = () => {
		if (m.npcId) return <span className="pill">{t("npc.one")}</span>;
		return m.entry ? null : <span className="small muted">{t("enc.gone")}</span>;
	};
	return <span>{name} {kind()} {m.deleted ? <span className="pill pill--warn">{t("enc.deleted")}</span> : null}</span>;
}

/** One row. `name` is the name that tells it from the other rows of its kind. */
function MonsterRow ({monster: m, name, xp, token, onRead, onArrival, onSplit, onCount, onRemove, t}) {
	return <tr>
		<td><span className="with-token">{token}<MonsterName monster={m} onRead={onRead} t={t} /></span></td>
		<td className="enc-monsters__cr">{m.cr ?? "–"}</td>
		<td className="enc-monsters__xp">{xp == null ? "–" : (xp * m.count).toLocaleString()}</td>
		<td className="enc-monsters__arrives"><span className="enc-arrives"><ArrivalField value={m.arrives} name={name} onSave={onArrival} t={t} />
			<button type="button" className="btn btn-xs" aria-label={t("enc.splitOf", {name})} title={t(m.count < 2 ? "enc.splitOne" : "enc.splitHelp")}
				disabled={m.count < 2} onClick={onSplit}>{t("enc.split")}</button></span></td>
		<td className="enc-monsters__count"><span className="enc-count">
			<button type="button" className="btn btn-xs" aria-label={t("enc.fewer", {name})} disabled={m.count <= 1} onClick={() => onCount(-1)}>−</button>
			<b>{m.count}</b>
			<button type="button" className="btn btn-xs" aria-label={t("enc.more", {name})} disabled={m.count >= ENCOUNTER_LIMITS.count}
				onClick={() => onCount(1)}>+</button>
			<button type="button" className="plain-btn" aria-label={t("enc.remove", {name})} onClick={onRemove}>✕</button>
		</span></td>
	</tr>;
}

/**
 * The rows of an encounter with their facts (see withFacts). `changes` has what stores a change: `changeCount`, `split`,
 * `setArrival` and `save`, as useEncounters gives them.
 */
export function MonsterTable ({encounter, monsters, tables, tokenOf, changes, onRead, t}) {
	const rowsOfKind = m => monsters.filter(x => monsterId(x) === monsterId(m));
	const remove = id => changes.save(encounter.id, x => ({monsters: x.monsters.filter(y => rowId(y) !== id)}));
	return <table className="table loot-cols enc-monsters">
		<colgroup>
			<col /><col className="enc-monsters__cr" /><col className="enc-monsters__xp" />
			<col className="enc-monsters__arrives" /><col className="enc-monsters__count" />
		</colgroup>
		<thead><tr>
			<th>{t("enc.monster")}</th>
			<th className="enc-monsters__cr">{t("enc.crHead")}</th>
			<th className="enc-monsters__xp">{t("enc.xpHead")}</th>
			<th className="enc-monsters__arrives">{t("enc.arrives")}</th>
			<th className="enc-monsters__count">{t("treasury.itemQty")}</th>
		</tr></thead>
		<tbody>{monsters.map(m => {
			const id = rowId(m);
			const same = rowsOfKind(m);
			const name = same.length > 1 ? t("enc.wave", {name: m.name, n: m.arrives || 1}) : m.name; // the labels of two rows must differ
			// The key does not have the round, so that a field keeps the focus after a new round.
			return <MonsterRow key={`${monsterId(m)}|${same.indexOf(m)}`} monster={m} name={name} xp={monsterXp(m, xpTable(tables))}
				token={tokenOf(m.npc?.token)} onRead={onRead} onArrival={arrives => changes.setArrival(encounter, id, arrives)}
				onSplit={() => changes.split(encounter, id)}
				onCount={by => changes.changeCount(encounter.id, id, by)} onRemove={() => remove(id)} t={t} />;
		})}</tbody>
	</table>;
}

/** The dialog with all monsters and the NPCs of the DM. It stays open, so that several kinds can be added one after another. */
export function AddMonsters ({encounter, monsters, npcs, ruleset, onAdd, onClose, t}) {
	const kinds = useMemo(() => kindsOf(monsters), [monsters]);
	const marksFor = useCallback(m => {
		const have = kinds.get(m.k);
		return have ? <span className="pill pill--ok">{have.count}×</span> : null;
	}, [kinds]);
	const chosen = [...kinds.values()].map(m => `${m.count}× ${m.name}`).join(", ");
	const footer = <>
		<div className="picker__chosen small">{monsters.length ? chosen : <span className="muted">{t("enc.noMonsters")}</span>}</div>
		<button type="button" className="btn btn-primary" onClick={onClose}>{t("common.done")}</button>
	</>;
	return <Modal title={t("enc.addTitle", {name: encounter.name})} onClose={onClose} variant="picker" footer={footer}>
		<BrowserFavorites storeKey="ledger.monsterFavorites">
			<MonsterBrowser ruleset={ruleset} favorites="monster" forDm npcs={npcs} marksFor={marksFor}
				action={{label: () => `+ ${t("common.add")}`, onClick: r => onAdd(r.entry)}} />
		</BrowserFavorites>
	</Modal>;
}
