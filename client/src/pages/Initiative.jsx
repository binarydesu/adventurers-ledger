// Initiative tracker: the DM manages combat; players see a redacted live view and can submit their roll.
import {useCallback, useEffect, useRef, useState} from "react";
import {get, put, post} from "../lib/api.js";
import {useApp} from "../lib/app.jsx";
import {useT} from "../i18n/index.js";
import {usePartyEvents} from "../lib/live.js";
import {Spinner, DieIcon} from "../components/ui.jsx";
import {rollDice, d20Expr} from "@shared/dice.js";
import {fmtMod} from "@shared/util.js";

const tmpId = () => crypto.randomUUID().replace(/-/g, "");
const tokenUrl = p => `/api/img/${p.split("/").map(encodeURIComponent).join("/")}`;

function sortCombatants (list) {
	return [...list].sort((a, b) => b.init - a.init || (b.initBonus || 0) - (a.initBonus || 0) || a.name.localeCompare(b.name));
}

function DmTracker ({party, init, setInit, t}) {
	const {toast} = useApp();
	const [q, setQ] = useState("");
	const [results, setResults] = useState([]);
	const [count, setCount] = useState(1);
	const [custom, setCustom] = useState({name: "", init: "", hp: "", ac: ""});
	const [amounts, setAmounts] = useState({});
	const timer = useRef(null);
	useEffect(() => {
		clearTimeout(timer.current);
		if (q.trim().length < 2) return setResults([]);
		timer.current = setTimeout(() => get(`/api/data/monsters?q=${encodeURIComponent(q.trim())}`).then(r => setResults(r.results)).catch(() => {}), 250);
		return () => clearTimeout(timer.current);
	}, [q]);
	const combatants = init.combatants;
	const save = next => setInit({...init, ...next});
	const addMonster = m => {
		const existing = combatants.filter(c => c.monsterKey === m.k).length;
		const added = Array.from({length: Math.max(1, Math.min(20, count))}, (_, i) => {
			const r = rollDice(d20Expr(m.init));
			return {id: tmpId(), kind: "npc", name: `${m.name}${existing + i > 0 || count > 1 ? ` ${existing + i + 1}` : ""}`, init: r.total, initBonus: m.init, hp: m.hp ?? 10, hpMax: m.hp ?? 10, ac: m.ac ?? 10, monsterKey: m.k, token: m.token || null, conditions: [], hidden: false};
		});
		save({combatants: [...combatants, ...added]});
	};
	const addPcs = () => {
		const have = new Set(combatants.filter(c => c.kind === "pc").map(c => c.characterId));
		const added = party.members.filter(m => !have.has(m.characterId)).map(m => ({id: tmpId(), kind: "pc", name: m.name, characterId: m.characterId, init: rollDice(d20Expr(m.summary?.initiative || 0)).total, initBonus: m.summary?.initiative || 0, conditions: [], hidden: false}));
		save({combatants: [...combatants, ...added]});
	};
	const patchC = (id, p) => save({combatants: combatants.map(c => (c.id === id ? {...c, ...p} : c))});
	const next = dir => {
		if (!combatants.length) return;
		let turn = init.turn + dir;
		let round = init.round;
		if (turn >= combatants.length) {
			turn = 0;
			round++;
		} else if (turn < 0) {
			turn = combatants.length - 1;
			round = Math.max(1, round - 1);
		}
		save({turn, round});
	};
	return <>
		<div className="row mb">
			<button className="btn btn-primary" onClick={() => next(1)}>{t("init.next")} {"→"}</button>
			<button className="btn" onClick={() => next(-1)}>{"←"} {t("init.prev")}</button>
			<button className="btn" onClick={() => save({combatants: sortCombatants(combatants), turn: 0})}>{t("init.sort")}</button>
			<button className="btn" onClick={addPcs}>{t("init.addPcs")}</button>
			<b>{t("init.round", {n: init.round})}</b>
			<span className="grow" />
			<button className="btn btn-danger" onClick={() => save({combatants: [], turn: 0, round: 1})}>{t("init.clear")}</button>
		</div>
		<div className="panel"><div className="panel__body" style={{padding: 0}}>
			{combatants.length ? combatants.map((c, i) => <div key={c.id} className={`init-row${i === init.turn ? " current" : ""}${c.hidden ? " hiddenc" : ""}`}>
				<input type="number" value={c.init} onChange={e => patchC(c.id, {init: Math.trunc(Number(e.target.value) || 0)})} aria-label="Initiative" style={{width: 50}} />
				<div className="row">{c.token ? <img className="token" src={tokenUrl(c.token)} alt="" onError={e => (e.currentTarget.style.display = "none")} /> : null}<b>{c.name}</b>{c.kind === "npc" ? <span className="small muted">AC {c.ac}</span> : null}</div>
				{c.kind === "npc" ? <span className="small"><b>{c.hp}</b>/{c.hpMax}</span> : <span className="small muted">PC</span>}
				{c.kind === "npc" ? <input type="number" min={0} placeholder="#" value={amounts[c.id] || ""} onChange={e => setAmounts({...amounts, [c.id]: e.target.value})} aria-label={t("init.dmg")} style={{width: 60}} /> : <span />}
				{c.kind === "npc" ? <span className="row" style={{gap: 2}}>
					<button className="btn btn-xs btn-danger" onClick={() => {
						patchC(c.id, {hp: Math.max(0, c.hp - (Math.trunc(Number(amounts[c.id]) || 0)))});
						setAmounts({...amounts, [c.id]: ""});
					}}>{t("init.dmg")}</button>
					<button className="btn btn-xs btn-success" onClick={() => {
						patchC(c.id, {hp: Math.min(c.hpMax, c.hp + (Math.trunc(Number(amounts[c.id]) || 0)))});
						setAmounts({...amounts, [c.id]: ""});
					}}>{t("init.heal")}</button>
				</span> : <span />}
				<span className="row" style={{gap: 2}}>
					<label className="small" title={t("init.hidden")}><input type="checkbox" checked={c.hidden} onChange={e => patchC(c.id, {hidden: e.target.checked})} /> {t("init.hidden")}</label>
					<button className="plain-btn" aria-label={t("common.remove")} onClick={() => {
						const list = combatants.filter(x => x.id !== c.id);
						save({combatants: list, turn: Math.min(init.turn, Math.max(0, list.length - 1))});
					}}>{"✕"}</button>
				</span>
			</div>) : <p className="muted" style={{padding: 10}}>{t("init.empty")}</p>}
		</div></div>
		<div className="row" style={{alignItems: "flex-start"}}>
			<div className="panel grow"><div className="panel__head"><h3 className="panel__title">{t("init.addMonster")}</h3></div><div className="panel__body">
				<div className="row mb"><input type="search" className="grow" placeholder={t("init.searchMonster")} value={q} onChange={e => setQ(e.target.value)} /><label className="row small">{t("init.count")} <input type="number" min={1} max={20} value={count} onChange={e => setCount(Number(e.target.value) || 1)} /></label></div>
				<ul className="list-plain">{results.map(m => <li key={m.k}>
					{m.token ? <img className="token" src={tokenUrl(m.token)} alt="" onError={e => (e.currentTarget.style.display = "none")} /> : null}
					<span className="grow">{m.name} <span className="small muted">CR {m.cr ?? "?"} · AC {m.ac} · HP {m.hp} · Init {fmtMod(m.init)} · {m.source}</span></span>
					<button className="btn btn-xs" onClick={() => addMonster(m)}>{t("common.add")}</button>
				</li>)}</ul>
			</div></div>
			<form className="panel" onSubmit={e => {
				e.preventDefault();
				if (!custom.name.trim()) return;
				save({combatants: [...combatants, {id: tmpId(), kind: "npc", name: custom.name.trim().slice(0, 80), init: Math.trunc(Number(custom.init) || 0), initBonus: 0, hp: Math.trunc(Number(custom.hp) || 0), hpMax: Math.trunc(Number(custom.hp) || 0), ac: Math.trunc(Number(custom.ac) || 0), conditions: [], hidden: false}]});
				setCustom({name: "", init: "", hp: "", ac: ""});
			}}><div className="panel__head"><h3 className="panel__title">{t("init.custom")}</h3></div><div className="panel__body">
				<div className="row"><input type="text" placeholder="Name" maxLength={80} value={custom.name} onChange={e => setCustom({...custom, name: e.target.value})} />
					<input type="number" placeholder="Init" value={custom.init} onChange={e => setCustom({...custom, init: e.target.value})} />
					<input type="number" placeholder="HP" value={custom.hp} onChange={e => setCustom({...custom, hp: e.target.value})} />
					<input type="number" placeholder="AC" value={custom.ac} onChange={e => setCustom({...custom, ac: e.target.value})} />
					<button className="btn btn-sm">{t("common.add")}</button></div>
			</div></form>
		</div>
		{toast ? null : null}
	</>;
}

function PlayerView ({party, init, t}) {
	const {toast, roll} = useApp();
	const mine = party.members.filter(m => party.myCharacters.includes(m.characterId));
	return <>
		<div className="row mb"><b>{t("init.round", {n: init.round || 1})}</b></div>
		<div className="panel"><div className="panel__body" style={{padding: 0}}>
			{init.combatants?.length ? init.combatants.map(c => <div key={c.id} className={`init-row${c.id === init.currentId ? " current" : ""}`} style={{gridTemplateColumns: "54px 1fr 120px"}}>
				<b>{c.init}</b>
				<div className="row">{c.token ? <img className="token" src={tokenUrl(c.token)} alt="" onError={e => (e.currentTarget.style.display = "none")} /> : null}<b>{c.name}</b></div>
				<span className="small muted">{c.kind === "pc" ? "PC" : t(`party.status.${c.status}`)}</span>
			</div>) : <p className="muted" style={{padding: 10}}>{t("init.empty")}</p>}
		</div></div>
		{mine.map(m => <div key={m.characterId} className="row mt">
			<b>{m.name}</b>
			<button className="btn btn-primary btn-sm" onClick={async () => {
				const e = await roll({expression: d20Expr(m.summary?.initiative || 0), label: `${m.name}: initiative`, kind: "initiative"});
				if (e) await post(`/api/parties/${party.id}/initiative/submit`, {characterId: m.characterId, value: e.result.total}).catch(err => toast(err.message, "error"));
			}}><DieIcon /> {t("init.rollInit")} ({fmtMod(m.summary?.initiative || 0)})</button>
		</div>)}
	</>;
}

export function InitiativePage ({id}) {
	const t = useT();
	const {toast, pushRoll, setRollTarget} = useApp();
	const [party, setParty] = useState(null);
	const [init, setInitState] = useState(null);
	const saveTimer = useRef(null);
	const load = useCallback(async () => {
		const [p, i] = await Promise.all([get(`/api/parties/${id}`), get(`/api/parties/${id}/initiative`)]);
		setParty(p.party);
		setInitState(i.initiative);
	}, [id]);
	useEffect(() => {
		load().catch(e => toast(e.message, "error"));
	}, [load, toast]);
	useEffect(() => {
		if (!party) return undefined;
		setRollTarget({partyId: party.id, partyName: party.name, characterId: party.role === "dm" ? null : party.myCharacters[0] || null});
		return () => setRollTarget(null);
	}, [party?.id, party?.role, party?.name, setRollTarget]);
	usePartyEvents(id, {
		initiative: data => {
			if (!saveTimer.current) setInitState(data);
		},
		roll: e => pushRoll(e),
		character: e => setParty(p => (p ? {...p, members: p.members.map(m => (m.characterId === e.id ? {...m, summary: e.summary, state: e.state} : m))} : p)),
	});
	const setInit = next => {
		setInitState(next);
		clearTimeout(saveTimer.current);
		saveTimer.current = setTimeout(async () => {
			saveTimer.current = null;
			try {
				await put(`/api/parties/${id}/initiative`, {initiative: next});
			} catch (e) {
				toast(e.message, "error");
			}
		}, 300);
	};
	if (!party || !init) return <Spinner label={t("common.loading")} />;
	return <div>
		<div className="section-title"><span className="grow">{t("init.title")}: {party.name}</span><a className="btn btn-sm" href={`#/party/${id}`}>{t("party.dashboard")}</a></div>
		{party.role === "dm" ? <DmTracker party={party} init={init} setInit={setInit} t={t} /> : <PlayerView party={party} init={init} t={t} />}
	</div>;
}
