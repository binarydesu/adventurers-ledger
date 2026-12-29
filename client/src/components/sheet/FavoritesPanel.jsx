// The stars on the sheet and the "Favorites" box of the Main tab. A row of the box does the same as the row of the
// original list, because both get the same functions. The rules are in @shared/engine/favorites.js.
import {createContext, useContext, useMemo, useState} from "react";
import {storage} from "../../lib/api.js";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {Icon} from "../ui.jsx";
import {Counter} from "../Counter.jsx";
import {CastDialog, useCast} from "./CastDialog.jsx";
import {RollBonus} from "../RollBonus.jsx";
import {DrinkButton} from "./Consumables.jsx";
import {damageType} from "../../lib/format.js";
import {ExtraDamage} from "./ExtraDamage.jsx";
import {displayName} from "@shared/util.js";
import {detailsOf} from "@shared/engine/items.js";
import {FAVORITE_KINDS, FAVORITE_RE, MAX_FAVORITES, favoriteId, favoriteRows, favoritesOf, toggleFavorite} from "@shared/engine/favorites.js";
import {spellBoxes} from "@shared/engine/spell-list.js";
import {setSpent, spentUses, usesLeft} from "@shared/engine/counters.js";

/** {list, toggle} of the open sheet. `toggle` is null in a read-only view, and then no star shows. */
const Favorites = createContext({list: [], toggle: null});

export function FavoritesProvider ({char, change, children}) {
	const value = useMemo(() => ({list: char.favorites || [], toggle: change ? id => change(c => toggleFavorite(c, id)) : null}), [char.favorites, change]);
	return <Favorites.Provider value={value}>{children}</Favorites.Provider>;
}

/** Favorites that belong to the user of this browser and not to a character, for example the monsters of the DM. */
export function BrowserFavorites ({storeKey, children}) {
	const [list, setList] = useState(() => {
		const saved = storage.get(storeKey, []);
		return Array.isArray(saved) ? saved.filter(f => typeof f === "string" && FAVORITE_RE.test(f)).slice(0, MAX_FAVORITES) : [];
	});
	const value = useMemo(() => ({list, toggle: id => {
		const next = list.includes(id) ? list.filter(x => x !== id) : [...list, id];
		storage.set(storeKey, next);
		setList(next);
	}}), [list, storeKey]);
	return <Favorites.Provider value={value}>{children}</Favorites.Provider>;
}

/** The ids of the favorites of one kind. */
export function useFavorites (kind) {
	const {list} = useContext(Favorites);
	return useMemo(() => favoritesOf(list, kind), [list, kind]);
}

export function Star ({kind, id, name}) {
	const t = useT();
	const {list, toggle} = useContext(Favorites);
	if (!toggle) return null;
	const key = favoriteId(kind, id);
	const on = list.includes(key);
	const full = !on && list.length >= MAX_FAVORITES;
	const label = full ? t("favorites.full", {max: MAX_FAVORITES}) : t(on ? "favorites.remove" : "favorites.add", {name});
	return <button type="button" className={`fav-star no-print${on ? " on" : ""}`} aria-pressed={on} aria-label={label} title={label} disabled={full}
		onClick={() => toggle(key)}><Icon name="star" size={15} /></button>;
}

/** `attacks` and `rollSkill` are the functions that the Attacks box and the skill list use. */
export function FavoritesPanel ({char, sheet, result, idx, attacks, rollSkill, change, setState, canEditState, roll, modeOf}) {
	const t = useT();
	const {setPopover} = useApp();
	const casting = useCast({char, sheet, idx, setState});
	const wanted = char.favorites?.length > 0;
	const spells = useMemo(() => {
		const out = new Map();
		if (!wanted) return out;
		const {boxes, other} = spellBoxes(result, idx);
		for (const {groups, block} of [...boxes, ...(other ? [{groups: other.groups, block: null}] : [])]) {
			for (const row of groups.flatMap(g => g.rows)) if (!out.has(row.key)) out.set(row.key, {row, block});
		}
		return out;
	}, [result, idx, wanted]);
	const rows = favoriteRows(char, sheet, spells);
	if (!FAVORITE_KINDS.some(kind => rows[kind].length)) return null;
	const line = (kind, id, name, main, more) => <li key={`${kind}:${id}`} data-favorite={kind}>
		<Star kind={kind} id={id} name={name} />
		<span className="grow">{main}</span>
		{more}
	</li>;
	return <div className="panel favorites-panel" data-testid="favorites">
		<div className="panel__head"><h3 className="panel__title">{t("favorites.title")}</h3></div>
		<div className="panel__body"><ul className="list-plain">
			{rows.attack.map(a => line("attack", a.id, a.name, <b>{a.name}</b>, <>
				<button type="button" className="rollable" title={t("sheet.toHit")} aria-label={`${a.name}: ${t("sheet.toHit")}`}
					onClick={e => attacks.attack(e, a)}><RollBonus value={a.toHitDice ?? a.toHit} mods={sheet.rollMods} tags={["attack"]} /></button>
				{a.damage ? <span>
					<button type="button" className="rollable" title={t("sheet.damage")} aria-label={`${a.name}: ${t("sheet.damage")}`}
						onClick={() => attacks.damage(a, a.damage)}>{a.damage}</button>{" "}
					<span className="small muted">{damageType(a.damageType)}</span>
					<ExtraDamage a={a} damage={attacks.damage} />
				</span> : null}
			</>))}
			{rows.skill.map(s => {
				const name = t(`skill.${s.id}`, {fallback: displayName(s.id)});
				return line("skill", s.id, name, <b>{name}</b>, <button type="button" className="rollable" aria-label={`${name}: ${t("common.roll")}`}
					onClick={e => rollSkill(e, s.id)}><RollBonus value={s.dice ?? s.total} mods={sheet.rollMods} tags={["check", `skill.${s.id}`]} /></button>);
			})}
			{rows.spell.map(({row, block}) => {
				const sp = idx.spells.get(row.key);
				return line("spell", row.key, sp.name, <button type="button" className="rd__ref" onClick={() => setPopover({
					kind: "spell", entity: sp
				})}>{sp.name}</button>,
					canEditState ? <button type="button" className="btn btn-xs" aria-haspopup="dialog" aria-label={t("cast.title", {spell: sp.name})}
						onClick={() => casting.open(row, block)}>{t("cast.button")}</button> : null);
			})}
			{rows.resource.map(r => line("resource", r.id, r.name, <b>{r.name}</b>, r.unlimited ? <span className="small">{t("sheet.unlimited")}</span>
				: canEditState ? <Counter max={r.max} used={spentUses(char.state, r)} label={r.name} onSet={n => setState(s => {
					setSpent(s, r, n);
				})} /> : <span className="small">{usesLeft(char.state, r)} / {r.max}</span>))}
			{rows.item.map(it => {
				const entry = char.inventory.find(e => e.id === it.id);
				return line("item", it.id, it.name, <>
					<button type="button" className="rd__ref" onClick={() => setPopover({kind: "item", entity: detailsOf(idx, entry)})}>{it.name}</button>
					{it.qty === 1 ? null : <span className="small muted"> × {it.qty}</span>}
				</>,
					<DrinkButton item={it} sheet={sheet} roll={roll} change={change} />);
			})}
		</ul></div>
		{casting.cast ? <CastDialog key={casting.cast.open} cast={casting.cast} char={char} sheet={sheet} idx={idx} setState={setState} roll={roll}
			modeOf={modeOf} onClose={casting.close} /> : null}
	</div>;
}
