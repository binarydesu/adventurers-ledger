// The encounter planner of the game master: monsters against the group, how hard the fight is, suggestions, a note and
// loot. Only the game master sees it. The rules are in shared/engine/encounter.js.
import {useCallback, useEffect, useMemo, useState} from "react";
import {get, post, put, del, storage} from "../../lib/api.js";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {navigate} from "../../lib/router.js";
import {AwardDialog} from "./Levels.jsx";
import {useSavedList} from "../../lib/saved-list.js";
import {useGameTables} from "../../lib/game-tables.js";
import {allowedMonsters, npcType} from "../../lib/monster-list.js";
import {Confirm, DieIcon, Icon, Modal, NoList, Spinner} from "../ui.jsx";
import {MonsterBrowser, useMonsterList} from "../sheet/Companions.jsx";
import {MonsterModal} from "../MonsterStat.jsx";
import {useTokens} from "../Token.jsx";
import {BrowserFavorites} from "../sheet/FavoritesPanel.jsx";
import {LootGenerator} from "./LootGenerator.jsx";
import {assess, carriesTreasure, suggestEncounters, suggestionPool, xpTable, DIFFICULTIES, SHAPES} from "@shared/engine/encounter.js";
import {ENCOUNTER_LIMITS, fighters, monsterId, moveRow, rowId, splitRow} from "@shared/encounter-plan.js";
import {addCombatants, addWaiting, monsterFields, newMonsters, newPlayer, newSidekick, npcFields, numbersOf, waitingOf, MAX_COMBATANTS} from "@shared/initiative.js";
import {newItemId} from "@shared/engine/item-id.js";
import {rollDice, d20Expr} from "@shared/dice.js";
import {crToNumber} from "@shared/util.js";

const IDEAS = 12;
const TONE = {trivial: "ok", low: "ok", easy: "ok", moderate: "warn", medium: "ok", high: "bad", hard: "warn", deadly: "bad", over: "bad"};
const capital = s => s[0].toUpperCase() + s.slice(1);
const short = n => String(Math.round(n * 100) / 100);

/** The difficulty in one word. Without the tables of the books, the benchmark decides. */
function Rating ({result, t}) {
	if (!result.count) return null;
	const key = result.rating || (result.benchmark ? (result.benchmark.deadly ? "benchDeadly" : "benchFine") : null);
	return key ? <span className={`pill pill--${TONE[result.rating] || (result.benchmark.deadly ? "bad" : "ok")}`}>{t(`enc.rating.${key}`)}</span> : null;
}

/** The experience points on a scale with the difficulties of the group. */
function Scale ({result, ruleset, t}) {
	const {budgets, adjusted} = result;
	const top = Math.max(budgets.at(-1).xp * 1.25, adjusted * 1.05);
	// 2024: a difficulty ends at its budget. 2014: it starts there.
	const marks = ruleset === "2024" ? [0, ...budgets.map(b => b.xp)] : budgets.map(b => b.xp);
	const share = xp => `${Math.min(100, (xp / top) * 100)}%`;
	return <div className="enc-scale">
		<div className="enc-scale__track" aria-hidden="true">
			{marks.map((from, i) => <span key={from} className={`enc-scale__zone enc-scale__zone--${ruleset === "2024" ? i + 1 : i}`} style={{left: share(from), right: `calc(100% - ${share(marks[i + 1] ?? top)})`}} />)}
			{adjusted ? <span className="enc-scale__at" style={{left: share(adjusted)}} /> : null}
		</div>
		<div className="small muted row wrap">{budgets.map(b => <span key={b.id} className={result.rating === b.id ? "enc-scale__now" : ""}>{t(ruleset === "2024" ? "enc.upTo" : "enc.from", {name: t(`enc.rating.${b.id}`), xp: b.xp.toLocaleString()})}</span>)}</div>
	</div>;
}

/** The round in which a monster arrives. An empty field and round 1 mean that it is there from the start. `onSave` returns false when it cannot be this round. */
function ArrivalField ({value, name, onSave, t}) {
	const [text, setText] = useState(String(value ?? ""));
	useEffect(() => setText(String(value ?? "")), [value]);
	const save = () => {
		const n = Math.trunc(Number(text));
		const next = text.trim() && n > 1 ? Math.min(ENCOUNTER_LIMITS.arrives, n) : undefined;
		setText(String(next ?? ""));
		if (next !== value && onSave(next) === false) setText(String(value ?? ""));
	};
	return <input type="number" inputMode="numeric" min={1} max={ENCOUNTER_LIMITS.arrives} placeholder="1" value={text} aria-label={t("enc.arrivesOf", {name})} title={t("enc.arrivesHelp")}
		onChange={e => setText(e.target.value)} onBlur={save} onKeyDown={e => e.key === "Enter" && save()} />;
}

function Difficulty ({result, later, ruleset, t}) {
	const b = result.benchmark;
	if (!b) return <p className="small muted">{t("enc.noFighters")}</p>;
	return <>
		{result.budgets ? <Scale result={result} ruleset={ruleset} t={t} /> : null}
		{result.count ? <>
			<p className="enc-sum">{result.budgets ? <><b>{t("enc.xp", {xp: result.xp.toLocaleString()})}</b> · {t("enc.xpEach", {xp: result.each.toLocaleString()})}{result.factor !== 1 ? ` · ${t("enc.adjusted", {factor: result.factor, xp: result.adjusted.toLocaleString()})}` : ""}</> : null}</p>
			<ul className="enc-hints small">
				{later ? <li>{t("enc.later", {n: later})}</li> : null}
				<li className={b.deadly ? "enc-hints__hot" : ""}>{t(b.total > b.limit ? "enc.bench.over" : b.deadly ? "enc.bench.single" : "enc.bench.fine", {total: short(b.total), limit: short(b.limit), top: short(b.top), single: short(b.single)})}</li>
				{result.hints.map(h => <li key={h}>{t(`enc.hint.${h}`)}</li>)}
				{result.unknown ? <li>{t("enc.hint.unknown", {n: result.unknown})}</li> : null}
			</ul>
		</> : null}
	</>;
}

/** Who of the group takes part, also the sidekicks, and characters that are not in the app. */
function Group ({encounter, party, sidekicks, save, t}) {
	const [level, setLevel] = useState("");
	const {levels} = fighters(encounter, party.members, sidekicks);
	const next = level || String(levels[0] || 1);
	return <div className="enc-group">
		<div className="chips" role="group" aria-label={t("enc.group")}>
			{[...party.members.map(m => ({id: m.characterId, name: m.name, level: m.summary?.level || 1})), ...sidekicks.map(x => ({id: x.id, name: x.name, level: x.sidekick.level, helper: true}))].map(({id, name, level: n, helper}) => {
				const on = !encounter.absent.includes(id);
				return <button key={id} type="button" className={`chip${on ? " on" : ""}`} aria-pressed={on} onClick={() => save(e => ({absent: on ? [...e.absent, id] : e.absent.filter(x => x !== id)}))}>{name} · {t(helper ? "enc.sidekick" : "enc.level", {n})}</button>;
			})}
			{encounter.guests.map((n, i) => <button key={`guest${i}`} type="button" className="chip on" aria-label={t("enc.removeGuest", {n})} title={t("enc.removeGuest", {n})} onClick={() => save(e => ({guests: e.guests.filter((_, j) => j !== i)}))}>{t("enc.guest", {n})} ✕</button>)}
		</div>
		{sidekicks.length ? <p className="small muted">{t("enc.sidekickHint")}</p> : null}
		{encounter.guests.length < ENCOUNTER_LIMITS.guests ? <form className="row small enc-group__add" onSubmit={e => {
			e.preventDefault();
			save(x => ({guests: [...x.guests, Number(next)]}));
		}}>
			<label className="row">{t("enc.addGuest")} <select value={next} onChange={e => setLevel(e.target.value)}>{Array.from({length: 20}, (_, i) => <option key={i} value={i + 1}>{t("enc.level", {n: i + 1})}</option>)}</select></label>
			<button className="btn btn-xs">{t("common.add")}</button>
		</form> : null}
	</div>;
}

/** Suggestions for the group. The choice of difficulty and theme stays while the panel is open. */
function Suggestions ({entries, levels, party, tables, hasMonsters, onUse, onRead, t}) {
	const {idx} = useApp();
	const names = DIFFICULTIES[party.ruleset];
	const [difficulty, setDifficulty] = useState(names[1]);
	const [shape, setShape] = useState("");
	const [type, setType] = useState("");
	const [place, setPlace] = useState("");
	const [books, setBooks] = useState("core");
	const [found, setFound] = useState(null);
	// The sources of the party are for the players, so the game master can use all monsters, as on the initiative list.
	// Most suggestions come from the core books: the adventures have many monsters that fit only one place.
	const policy = JSON.stringify(party.sourcePolicy || null);
	const byBooks = useMemo(() => new Map([
		["core", entries.filter(m => idx?.sourceById.get(m.source.toLowerCase())?.group === "core")],
		["party", allowedMonsters(entries, JSON.parse(policy))],
		["all", entries],
	].filter(([, list], i, all) => list.length && (i === all.length - 1 || list.length < entries.length))), [entries, idx, policy]);
	const from = byBooks.has(books) ? books : "all";
	const pool = useMemo(() => suggestionPool(byBooks.get(from) || [], {
		ruleset: party.ruleset, xpOf: xpTable(tables), yearOf: source => idx?.sourceById.get(source.toLowerCase())?.edition,
	}), [byBooks, from, party.ruleset, tables, idx]);
	const lists = useMemo(() => {
		const sorted = values => [...new Set(values)].filter(Boolean).sort();
		return {types: sorted(pool.flatMap(m => [m.type].flat())), places: sorted(pool.flatMap(m => m.places || []).filter(p => p !== "any").map(p => p.split(",")[0]))};
	}, [pool]);
	const choice = (label, value, set, options, any) => <label className="init-field"><span>{label}</span><select value={value} onChange={e => set(e.target.value)}>
		{any ? <option value="">{any}</option> : null}{options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
	</select></label>;
	return <div className="enc-suggest">
		<div className="row wrap gen__form">
			{choice(t("enc.difficulty"), difficulty, setDifficulty, names.map(x => [x, t(`enc.rating.${x}`)]))}
			{choice(t("enc.shape"), shape, setShape, SHAPES.map(x => [x, t(`enc.shape.${x}`)]), t("enc.any"))}
			{choice(t("enc.type"), type, setType, lists.types.map(x => [x, capital(x)]), t("enc.any"))}
			{lists.places.length ? choice(t("enc.place"), place, setPlace, lists.places.map(x => [x, capital(x)]), t("enc.any")) : null}
			{byBooks.size > 1 ? choice(t("enc.books"), from, setBooks, [...byBooks.keys()].map(x => [x, t(`enc.books.${x}`)])) : null}
			<button type="button" className="btn btn-dice" onClick={() => setFound(suggestEncounters({pool, levels, tables, ruleset: party.ruleset, difficulty, shape: shape || null, type: type || null, place: place || null}))}><DieIcon /> {found ? t("enc.others") : t("enc.find")}</button>
		</div>
		{found?.length ? <ul className="list-plain enc-suggest__list">{found.map(s => <li key={s.monsters.map(m => `${m.count}${m.k}`).join()}>
			<div className="enc-suggest__what">
				<div>{s.monsters.map((m, i) => <span key={m.k}>{i ? ", " : ""}{m.count}× <button type="button" className="rd__ref" onClick={() => onRead(m)}>{m.name}</button> <span className="small muted">{t("enc.cr", {cr: m.cr})}</span></span>)}</div>
				<div className="small muted">{t(`enc.shape.${s.shape}`)} · {t("enc.xp", {xp: s.result.xp.toLocaleString()})}{s.result.benchmark.deadly ? ` · ${t("enc.canBeDeadly")}` : ""}</div>
			</div>
			<button type="button" className="btn btn-sm" onClick={() => onUse(s.monsters)}>{t(hasMonsters ? "enc.replace" : "enc.use")}</button>
		</li>)}</ul> : found ? <p className="small muted">{t("enc.noneFound")}</p> : null}
	</div>;
}

/**
 * A monster of an encounter with what the lists know about it now: `entry` from the data, or `npc` from the NPCs of the DM. An
 * NPC has its name and its rating of now. A deleted one has `deleted` and keeps the last ones.
 */
function withFacts (m, byKey, npcs) {
	if (!m.npcId) return {...m, entry: byKey.get(m.key), legendary: byKey.get(m.key)?.legendary};
	const npc = npcs?.get(m.npcId);
	return npc ? {...m, npc, name: npc.name, cr: npc.cr, legendary: npc.legendary} : {...m, deleted: Boolean(npcs)};
}

/** One entry for each kind of monster, with the number of all its rows. */
function kindsOf (monsters) {
	const kinds = new Map();
	for (const m of monsters) kinds.set(monsterId(m), {...m, count: m.count + (kinds.get(monsterId(m))?.count || 0)});
	return kinds;
}

/** The dialog with all monsters and the NPCs of the DM. It stays open, so that several kinds can be added one after another. */
function AddMonsters ({encounter, monsters, npcs, onAdd, onClose, t}) {
	const kinds = useMemo(() => kindsOf(monsters), [monsters]);
	const marksFor = useCallback(m => {
		const have = kinds.get(m.k);
		return have ? <span className="pill pill--ok">{have.count}×</span> : null;
	}, [kinds]);
	return <Modal title={t("enc.addTitle", {name: encounter.name})} onClose={onClose} variant="picker" footer={<>
		<div className="picker__chosen small">{monsters.length ? [...kinds.values()].map(m => `${m.count}× ${m.name}`).join(", ") : <span className="muted">{t("enc.noMonsters")}</span>}</div>
		<button type="button" className="btn btn-primary" onClick={onClose}>{t("common.done")}</button>
	</>}>
		<BrowserFavorites storeKey="ledger.monsterFavorites"><MonsterBrowser favorites="monster" forDm npcs={npcs} marksFor={marksFor} action={{label: () => `+ ${t("common.add")}`, onClick: r => onAdd(r.entry)}} /></BrowserFavorites>
	</Modal>;
}

function Note ({value, onSave, t}) {
	const [text, setText] = useState(value);
	const [last, setLast] = useState(0);
	const idea = () => {
		const n = 1 + ((last + Math.floor(Math.random() * (IDEAS - 1))) % IDEAS); // never the same one twice in a row
		setLast(n);
		const next = `${text.trim()}${text.trim() ? "\n" : ""}${t(`enc.idea.${n}`)}`.slice(0, ENCOUNTER_LIMITS.note);
		setText(next);
		onSave(next);
	};
	return <div className="enc-note">
		<textarea rows={3} maxLength={ENCOUNTER_LIMITS.note} value={text} placeholder={t("enc.notePlaceholder")} aria-label={t("enc.note")} onChange={e => setText(e.target.value)} onBlur={() => text !== value && onSave(text)} />
		<button type="button" className="btn btn-sm btn-dice" onClick={idea}><DieIcon /> {t("enc.idea")}</button>
	</div>;
}

export function Encounters ({active, ...props}) {
	// The monsters and the tables load when the game master opens the tab for the first time.
	const [seen, setSeen] = useState(active);
	if (active && !seen) setSeen(true);
	return seen || active ? <Planner {...props} /> : null;
}

function Planner ({party, sidekicks, onParty, npcsAt, drops, onDrop}) {
	const t = useT();
	const {toast, idx} = useApp();
	const tokenOf = useTokens();
	const base = `/api/parties/${party.id}/encounters`;
	const {list, failed, latest, queue, reload} = useSavedList(base, "encounters");
	const {list: npcs, failed: npcsFailed, reload: reloadNpcs} = useSavedList("/api/npcs", "npcs");
	const {tables, failed: tablesFailed, retry: retryTables} = useGameTables();
	const {entries, error, retry} = useMonsterList();
	const byKey = useMemo(() => new Map((entries || []).map(m => [m.k, m])), [entries]);
	const npcById = useMemo(() => npcs && new Map(npcs.map(x => [x.id, x])), [npcs]);
	// The list of the NPCs is on the same page. An encounter also changes when the DM deletes one of its NPCs.
	useEffect(() => {
		if (!npcsAt) return;
		reloadNpcs();
		reload();
	}, [npcsAt, reload, reloadNpcs]);
	const [name, setName] = useState("");
	const [open, setOpen] = useState({});
	const [suggesting, setSuggesting] = useState({});
	const [adding, setAdding] = useState(null);
	const [reading, setReading] = useState(null);
	const [removing, setRemoving] = useState(null);
	const [sending, setSending] = useState(false);
	const [award, setAward] = useState(null);

	const head = <div className="panel__head"><h3 className="panel__title">{t("enc.title")}</h3><span className="grow" /><span className="pill">{t("loot.private")}</span></div>;
	// Without a connection, the list, the monsters and the tables fail together. One button loads them all again.
	if (failed) return <section className="panel loot" aria-label={t("enc.title")}>{head}<div className="panel__body"><NoList retry={() => {
		reload();
		if (tablesFailed) retryTables();
		if (npcsFailed) reloadNpcs();
		if (error) retry();
	}} /></div></section>;
	if (error) return <div className="alert alert-danger" role="alert">{error} <button type="button" className="btn btn-sm" onClick={retry}>{t("common.retry")}</button></div>;
	if (!list || !tables || !entries) return <p><Spinner label={t("common.loading")} /></p>;

	/** Store a changed encounter. `change` gets the latest one and returns the fields that differ. */
	const save = (id, change) => queue(now => {
		const old = now.find(x => x.id === id);
		return old ? put(`${base}/${id}`, {...old, ...change(old)}) : null;
	});
	const create = async e => {
		e.preventDefault();
		if (!name.trim()) return;
		const known = new Set(latest.current.map(x => x.id));
		const res = await queue(() => post(base, {name: name.trim()}));
		const made = res?.encounters.find(x => !known.has(x.id));
		if (!made) return;
		setName("");
		setOpen(o => ({...o, [made.id]: true}));
	};
	const asRow = (m, count = 1) => ({...(m.npcId ? {npcId: m.npcId} : {key: m.k}), name: m.name.slice(0, 80), cr: m.cr, count: Math.min(ENCOUNTER_LIMITS.count, count)});
	const addMonster = (id, m) => {
		const now = latest.current.find(x => x.id === id);
		if (now && !now.monsters.some(x => monsterId(x) === m.k) && now.monsters.length >= ENCOUNTER_LIMITS.monsters) return toast(t("enc.full", {n: ENCOUNTER_LIMITS.monsters}), "error");
		save(id, x => {
			const old = x.monsters.find(y => monsterId(y) === m.k);
			return {monsters: old ? x.monsters.map(y => (y === old ? {...y, count: Math.min(ENCOUNTER_LIMITS.count, y.count + 1)} : y)) : [...x.monsters, asRow(m)]};
		});
	};
	const setCount = (id, row, by) => save(id, x => ({monsters: x.monsters.map(m => (rowId(m) === row ? {...m, count: Math.max(1, Math.min(ENCOUNTER_LIMITS.count, m.count + by))} : m))}));

	const split = (encounter, row) => {
		if (encounter.monsters.length >= ENCOUNTER_LIMITS.monsters) return toast(t("enc.full", {n: ENCOUNTER_LIMITS.monsters}), "error");
		save(encounter.id, x => ({monsters: splitRow(x.monsters, row)}));
	};
	/** Give a row another round. False when the row of this round has no room for its monsters. */
	const setArrival = (encounter, row, arrives) => {
		if (!moveRow(encounter.monsters, row, arrives)) {
			toast(t("enc.roundFull", {n: ENCOUNTER_LIMITS.count}), "error");
			return false;
		}
		save(encounter.id, x => ({monsters: moveRow(x.monsters, row, arrives) || x.monsters}));
		return true;
	};

	/** Put the characters and the monsters on the initiative list, next to what is there. */
	const toInitiative = async encounter => {
		const url = `/api/parties/${party.id}/initiative`;
		const group = storage.get("ledger.initGroup", true);
		const auto = storage.get("ledger.initAuto", false);
		const roll = bonus => (auto ? rollDice(d20Expr(bonus || 0)).total : null);
		setSending(true);
		try {
			const found = new Map((await get(`/api/data/monsters?${encounter.monsters.filter(m => m.key).map(m => `k=${encodeURIComponent(m.key)}`).join("&")}`)).results.map(m => [m.k, m]));
			const own = encounter.monsters.some(m => m.npcId) ? new Map((await get("/api/npcs")).npcs.map(x => [x.id, x])) : null;
			// The monsters of the start get the first numbers, so that the players do not see a gap for those that arrive later.
			const monsters = encounter.monsters.map(m => withFacts(m, found, own)).filter(m => !m.deleted).sort((a, b) => (a.arrives || 1) - (b.arrives || 1));
			const kinds = kindsOf(monsters);
			let {initiative} = await get(url);
			// A player can send a value at the same moment. Then the server refuses, and the next try starts from its list.
			for (let tries = 0; tries < 4; tries++) {
				const have = new Set(initiative.combatants.map(c => c.characterId).filter(Boolean));
				const inList = new Set(initiative.combatants.filter(c => c.sidekick).map(c => c.npcId));
				const {present, helpers} = fighters(encounter, party.members, sidekicks);
				const added = [...present.filter(m => !have.has(m.characterId)).map(m => newPlayer({name: m.name, characterId: m.characterId, initBonus: m.summary?.initiative || 0}, newItemId)), ...helpers.filter(x => !inList.has(x.id)).map(x => newSidekick(x, newItemId))];
				const later = [];
				const everybody = [...initiative.combatants, ...waitingOf(initiative)];
				for (const m of monsters) {
					const made = newMonsters([...numbersOf(initiative), ...added, ...later], m.name, m.count, m.npc ? npcFields(m.npc) : monsterFields(m.entry || {k: m.key}), {group, roll, newId: newItemId, more: kinds.get(monsterId(m)).count > 1});
					if (m.arrives) later.push(...made.map(c => ({...c, arrives: m.arrives})));
					else added.push(...made);
				}
				if (everybody.length + added.length + later.length > MAX_COMBATANTS) return toast(t("init.full", {n: MAX_COMBATANTS}), "error");
				const res = await put(url, {initiative: addWaiting(addCombatants(initiative, added), later), version: initiative.version || 0});
				if (!res.stale) return navigate(`/party/${party.id}/initiative`);
				initiative = res.initiative;
			}
			toast(t("enc.busy"), "error");
		} catch (e) {
			toast(e.message, "error");
		} finally {
			setSending(false);
		}
	};
	/** Store the suggested loot as a prepared loot drop, and remember it in the encounter. */
	const keepLoot = async (encounter, loot) => {
		try {
			const known = new Set(drops.map(d => d.id));
			const res = await post(`/api/parties/${party.id}/loot`, {name: encounter.name, ...loot});
			const made = res.drops.findLast(d => !known.has(d.id));
			if (made) {
				await save(encounter.id, () => ({lootId: made.id}));
				onDrop(made.id, false);
			}
			toast(t("enc.lootKept"), "success");
			return true;
		} catch (e) {
			toast(e.message, "error");
			return false;
		}
	};

	/** The name of a monster. It opens the stat block when there is one. */
	const monsterName = m => (m.entry || m.npc ? <button type="button" className="rd__ref" onClick={() => setReading({k: m.key, npcId: m.npcId, name: m.name})}>{m.name}</button> : m.name);
	const monsterTable = (encounter, monsters) => {
		const rows = m => monsters.filter(x => monsterId(x) === monsterId(m));
		return <table className="table loot-cols enc-monsters">
		<colgroup><col /><col className="enc-monsters__cr" /><col className="enc-monsters__xp" /><col className="enc-monsters__arrives" /><col className="enc-monsters__count" /></colgroup>
		<thead><tr><th>{t("enc.monster")}</th><th className="enc-monsters__cr">{t("enc.crHead")}</th><th className="enc-monsters__xp">{t("enc.xpHead")}</th><th className="enc-monsters__arrives">{t("enc.arrives")}</th><th className="enc-monsters__count">{t("treasury.itemQty")}</th></tr></thead>
		<tbody>{monsters.map(m => {
			const xp = xpTable(tables)(m.cr);
			const id = rowId(m);
			const same = rows(m);
			const name = same.length > 1 ? t("enc.wave", {name: m.name, n: m.arrives || 1}) : m.name; // the labels of two rows must differ
			// The key does not have the round, so that a field keeps the focus after a new round.
			return <tr key={`${monsterId(m)}|${same.indexOf(m)}`}>
				<td><span className="with-token">{tokenOf(m.npc?.token)}<span>{monsterName(m)} {m.npcId ? <span className="pill">{t("npc.one")}</span> : m.entry ? null : <span className="small muted">{t("enc.gone")}</span>} {m.deleted ? <span className="pill pill--warn">{t("enc.deleted")}</span> : null}</span></span></td>
				<td className="enc-monsters__cr">{m.cr ?? "–"}</td>
				<td className="enc-monsters__xp">{xp == null ? "–" : (xp * m.count).toLocaleString()}</td>
				<td className="enc-monsters__arrives"><span className="enc-arrives"><ArrivalField value={m.arrives} name={name} onSave={arrives => setArrival(encounter, id, arrives)} t={t} />
					<button type="button" className="btn btn-xs" aria-label={t("enc.splitOf", {name})} title={t(m.count < 2 ? "enc.splitOne" : "enc.splitHelp")} disabled={m.count < 2} onClick={() => split(encounter, id)}>{t("enc.split")}</button></span></td>
				<td className="enc-monsters__count"><span className="enc-count">
					<button type="button" className="btn btn-xs" aria-label={t("enc.fewer", {name})} disabled={m.count <= 1} onClick={() => setCount(encounter.id, id, -1)}>−</button>
					<b>{m.count}</b>
					<button type="button" className="btn btn-xs" aria-label={t("enc.more", {name})} disabled={m.count >= ENCOUNTER_LIMITS.count} onClick={() => setCount(encounter.id, id, 1)}>+</button>
					<button type="button" className="plain-btn" aria-label={t("enc.remove", {name})} onClick={() => save(encounter.id, x => ({monsters: x.monsters.filter(y => rowId(y) !== id)}))}>✕</button>
				</span></td>
			</tr>;
		})}</tbody>
	</table>;
	};

	const card = encounter => {
		const shown = open[encounter.id] ?? list.length === 1;
		const {levels, helpers} = fighters(encounter, party.members, sidekicks);
		const monsters = encounter.monsters.map(m => withFacts(m, byKey, npcById));
		const gone = monsters.filter(m => m.deleted);
		const result = assess({levels, monsters, ruleset: party.ruleset, tables});
		const drop = drops.find(d => d.id === encounter.lootId);
		const canSuggest = Boolean(result.budgets) && entries.length > 0;
		const suggest = canSuggest && (suggesting[encounter.id] ?? !monsters.length);
		return <section key={encounter.id} className="loot__drop enc" aria-label={encounter.name}>
			<div className="row loot__head">
				<button type="button" className="plain-btn loot__name" aria-expanded={shown} onClick={() => setOpen({...open, [encounter.id]: !shown})}>
					<span aria-hidden="true">{shown ? "▾" : "▸"}</span> <b>{encounter.name}</b> <span className="small muted">{t("enc.count", {n: result.count})}</span>
				</button>
				<Rating result={result} t={t} />
				<span className="grow" />
				<button type="button" className="btn btn-sm btn-primary" disabled={monsters.length === gone.length || sending} title={t("enc.toInitiativeHelp")} onClick={() => toInitiative(encounter)}>{t("enc.toInitiative")}</button>
				<button type="button" className="btn btn-sm" aria-label={t("loot.deleteName", {name: encounter.name})} title={t("loot.deleteName", {name: encounter.name})} onClick={() => setRemoving(encounter)}><Icon name="trash" size={15} /></button>
			</div>
			{shown ? <div className="loot__body">
				<Group encounter={encounter} party={party} sidekicks={sidekicks} save={change => save(encounter.id, change)} t={t} />
				<Difficulty result={result} later={monsters.reduce((n, m) => n + (m.arrives ? m.count : 0), 0)} ruleset={party.ruleset} t={t} />
				{monsters.length ? monsterTable(encounter, monsters) : null}
				{gone.length ? <p className="small muted">{t("enc.deletedHint", {names: [...kindsOf(gone).values()].map(m => m.name).join(", ")})}</p> : null}
				<div className="row wrap enc__buttons">
					<button type="button" className="btn btn-sm" onClick={() => setAdding(encounter.id)}>+ {t("enc.addMonster")}</button>
					{canSuggest ? <button type="button" className="btn btn-sm" aria-expanded={suggest} onClick={() => setSuggesting({...suggesting, [encounter.id]: !suggest})}>{t("enc.suggest")}</button> : null}
					{party.leveling?.mode === "xp" && result.xp && party.members.length ? <button type="button" className="btn btn-sm" aria-haspopup="dialog" onClick={() => setAward({xp: result.xp, share: true, absent: encounter.absent, guests: encounter.guests.length + helpers.length})}>{t("enc.giveXp")}</button> : null}
				</div>
				{suggest ? <Suggestions entries={entries} levels={levels} party={party} tables={tables} hasMonsters={monsters.length > 0} onRead={setReading} t={t}
					onUse={picked => save(encounter.id, () => ({monsters: picked.map(m => asRow(m, m.count))}))} /> : null}
				<h4 className="treasury__sub">{t("enc.note")}</h4>
				<Note key={encounter.id} value={encounter.note} onSave={note => save(encounter.id, () => ({note}))} t={t} />
				<h4 className="treasury__sub">{t("enc.loot")}</h4>
				{drop ? <p className="row wrap"><span>{t("enc.lootReady", {name: drop.name, n: drop.entries.length})}</span> <button type="button" className="btn btn-sm" onClick={() => onDrop(drop.id, true)}>{t("enc.lootOpen")}</button></p>
					: <LootGenerator party={party} level={levels.length ? Math.round(levels.reduce((a, b) => a + b, 0) / levels.length) : 1} cr={result.benchmark?.top || null}
						monsters={monsters.length ? monsters.map(m => {
							const {entry, npc} = m;
							return {cr: crToNumber(m.cr), count: m.count, carries: npc ? carriesTreasure({type: npcType(npc)}) : !entry || carriesTreasure(entry, idx?.sourceById.get(entry.source.toLowerCase())?.edition)};
						}) : null}
						onKeep={loot => keepLoot(encounter, loot)} />}
			</div> : null}
		</section>;
	};

	const editing = list.find(x => x.id === adding);
	return <section className="panel loot" aria-label={t("enc.title")}>
		{head}
		<div className="panel__body">
			<p className="small muted">{t("enc.intro")}</p>
			{tablesFailed ? <NoList retry={retryTables} message={t("enc.tablesNotLoaded")} /> : null}
			{npcsFailed ? <NoList retry={reloadNpcs} message={t("enc.npcsNotLoaded")} /> : null}
			<form className="row mb" onSubmit={create}>
				<input type="text" maxLength={80} required placeholder={t("loot.newPlaceholder")} aria-label={t("enc.newName")} value={name} onChange={e => setName(e.target.value)} className="grow" />
				<button className="btn btn-sm btn-primary">{t("enc.create")}</button>
			</form>
			{list.length ? list.map(card) : <p className="small muted">{t("enc.empty")}</p>}
			<p className="small muted enc__credit">{t("enc.credit")}</p>
		</div>
		{editing ? <AddMonsters encounter={editing} monsters={editing.monsters.map(m => withFacts(m, byKey, npcById))} npcs={npcs} onAdd={m => addMonster(editing.id, m)} onClose={() => setAdding(null)} t={t} /> : null}
		{reading ? <MonsterModal k={reading.k} npcId={reading.npcId} name={reading.name} forDm onClose={() => setReading(null)} /> : null}
		{award ? <AwardDialog party={party} start={award} onParty={onParty} onClose={() => setAward(null)} /> : null}
		{removing ? <Confirm message={t("enc.deleteConfirm", {name: removing.name})} onNo={() => setRemoving(null)} onYes={() => {
			queue(() => del(`${base}/${removing.id}`));
			setRemoving(null);
		}} /> : null}
	</section>;
}
