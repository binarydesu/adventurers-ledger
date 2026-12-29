// The panels that add combatants: the party, typed names and monsters.
import {useEffect, useState} from "react";
import {get, storage} from "../../lib/api.js";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {sourceText} from "../../lib/source-text.js";
import {fmtMod} from "@shared/util.js";
import {newItemId} from "@shared/engine/item-id.js";
import {addCombatants, monsterFields, newMonsters, newPlayer, newSidekick, npcFields, numbersOf, readInit, waitingOf,
	MAX_COMBATANTS} from "@shared/initiative.js";
import {Token} from "../Token.jsx";
import {rollInit} from "./init-helpers.js";

/** The NPCs of the DM and the monsters of the data whose name has the text `q`, after a short pause. */
function useMonsterSearch (q) {
	const [results, setResults] = useState([]);
	useEffect(() => {
		if (q.trim().length < 2) return setResults([]);
		let gone = false;
		const word = q.trim().toLowerCase();
		const timer = setTimeout(async () => {
			const [npcs, monsters] = await Promise.all([
				get("/api/npcs").then(r => r.npcs.filter(x => x.name.toLowerCase().includes(word)), () => []),
				get(`/api/data/monsters?q=${encodeURIComponent(q.trim())}`).then(r => r.results, () => []),
			]);
			if (!gone) setResults([...npcs, ...monsters]);
		}, 250);
		return () => {
			gone = true;
			clearTimeout(timer);
		};
	}, [q]);
	return results;
}

/** A monster of the data has a key `k`, an NPC of the DM has none. */
function SearchHit ({monster: m, onAdd}) {
	const t = useT();
	const {idx} = useApp();
	const values = {cr: m.cr ?? "?", ac: m.ac ?? "?", hp: m.hp ?? "?", init: fmtMod(m.init)};
	return <li>
		<Token path={m.token} />
		<span className="grow">
			{m.name}{" "}
			<span className="small muted">
				{t("init.monsterLine", values)}{m.k ? ` · ${sourceText(idx, m.source)}` : <> <span className="pill">{t("npc.one")}</span></>}
			</span>
		</span>
		<button type="button" className="btn btn-sm" onClick={onAdd}>{t("common.add")}</button>
	</li>;
}

const NO_ENTRY = {name: "", init: "", bonus: "", hp: "", ac: ""};

export function AddPanels ({party, sidekicks, init, change}) {
	const t = useT();
	const {toast} = useApp();
	const [names, setNames] = useState("");
	const [q, setQ] = useState("");
	const results = useMonsterSearch(q);
	const [count, setCount] = useState("1");
	const [group, setGroup] = useState(() => storage.get("ledger.initGroup", true));
	const [auto, setAuto] = useState(() => storage.get("ledger.initAuto", false));
	const [entry, setEntry] = useState(NO_ENTRY);
	const everybody = [...init.combatants, ...waitingOf(init)];
	const have = new Set(init.combatants.map(c => c.characterId).filter(Boolean));
	const missing = party.members.filter(m => !have.has(m.characterId));
	const inList = new Set(init.combatants.filter(c => c.sidekick).map(c => c.npcId));
	const helpers = sidekicks.filter(x => !inList.has(x.id));
	const absent = missing.length + helpers.length;
	/** `step` is the name of the step for the undo. */
	const add = (list, step) => {
		if (everybody.length + list.length > MAX_COMBATANTS) return toast(t("init.full", {n: MAX_COMBATANTS}), "error");
		change(now => addCombatants(now, list), step);
	};
	const pc = fields => newPlayer(fields, newItemId);
	const addParty = () => {
		const players = missing.map(m => pc({name: m.name, characterId: m.characterId, initBonus: m.summary?.initiative || 0}));
		add([...players, ...helpers.map(x => newSidekick(x, newItemId))], t("init.addPcs"));
	};
	const addNames = e => {
		e.preventDefault();
		const list = names.split(/[,;\n]/).map(x => x.trim().slice(0, 80)).filter(Boolean);
		if (!list.length) return;
		add(list.map(name => pc({name})), t("init.step.add", {name: list.join(", ")}));
		setNames("");
	};
	const addMonsters = (name, fields) => {
		const n = Math.max(1, Math.min(20, Math.trunc(Number(count)) || 1));
		// The search finds the sidekick too. A single one is the one of the party, with the hit points of its card.
		const helper = n === 1 && helpers.find(x => x.id === fields.npcId);
		if (helper) return add([{...newSidekick(helper, newItemId), init: auto ? rollInit(helper.init) : null}], t("init.step.add", {name}));
		const made = newMonsters(numbersOf(init), name, n, fields, {group, roll: bonus => (auto ? rollInit(bonus) : null), newId: newItemId});
		add(made, t("init.step.add", {name: n > 1 ? `${n}× ${name}` : name}));
	};
	const number = text => (String(text).trim() === "" ? null : Math.trunc(Number(text)) || 0);
	const addEntry = e => {
		e.preventDefault();
		const name = entry.name.trim().slice(0, 80);
		if (!name) return;
		const hp = number(entry.hp);
		addMonsters(name, {init: readInit(entry.init), initBonus: number(entry.bonus) || 0, hp, hpMax: hp, ac: number(entry.ac)});
		setEntry(NO_ENTRY);
	};
	const field = (key, label, rest = {}) => <label className="init-field">
		<span>{label}</span>
		<input type="number" inputMode="numeric" value={entry[key]} onChange={e => setEntry({...entry, [key]: e.target.value})} {...rest} />
	</label>;
	const option = (value, set, key, label) => <label className="row small"><input type="checkbox" checked={value} onChange={e => {
		set(e.target.checked);
		storage.set(key, e.target.checked);
	}} /> {label}</label>;

	const countInRange = () => setCount(String(Math.max(1, Math.min(20, Math.trunc(Number(count)) || 1))));
	return <div className="init-add">
		<div className="panel"><div className="panel__head"><h3 className="panel__title">{t("init.addPlayers")}</h3></div><div className="panel__body">
			{party.members.length || sidekicks.length
				? <p><button type="button" className="btn" disabled={!absent} onClick={addParty}>{t("init.addPcs")}{absent ? ` (${absent})` : ""}</button></p>
				: null}
			<form onSubmit={addNames}>
				<label className="init-field">
					<span>{t("init.names")}</span>
					<input type="text" placeholder={t("init.namesExample")} value={names} onChange={e => setNames(e.target.value)} />
				</label>
				<button className="btn mt">{t("init.addNames")}</button>
			</form>
		</div></div>
		<div className="panel"><div className="panel__head"><h3 className="panel__title">{t("init.addMonster")}</h3></div><div className="panel__body">
			<div className="row mb init-options">
				<label className="row small">
					{t("init.count")}{" "}
					<input type="number" inputMode="numeric" min={1} max={20} value={count} onChange={e => setCount(e.target.value)} onBlur={countInRange} />
				</label>
				{option(group, setGroup, "ledger.initGroup", t("init.group"))}
				{option(auto, setAuto, "ledger.initAuto", t("init.auto"))}
			</div>
			<input type="search" className="init-search" placeholder={t("init.searchMonster")} aria-label={t("init.searchMonster")} value={q}
				onChange={e => setQ(e.target.value)} />
			<ul className="list-plain">
				{results.map(m => <SearchHit key={m.k || m.id} monster={m} onAdd={() => addMonsters(m.name, m.k ? monsterFields(m) : npcFields(m))} />)}
			</ul>
			<form className="init-own" onSubmit={addEntry}>
				<h4 className="rd__h">{t("init.custom")}</h4>
				<div className="init-own__fields">
					<label className="init-field init-field--name">
						<span>{t("init.name")}</span>
						<input type="text" maxLength={80} value={entry.name} onChange={e => setEntry({...entry, name: e.target.value})} />
					</label>
					{field("init", t("init.title"))}
					{field("bonus", t("init.bonusField"))}
					{field("hp", t("init.hp"), {min: 0})}
					{field("ac", t("init.ac"), {min: 0})}
					<button className="btn">{t("common.add")}</button>
				</div>
				<p className="small muted">{t("init.customHint")}</p>
			</form>
		</div></div>
	</div>;
}
