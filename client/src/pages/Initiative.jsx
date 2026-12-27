// Initiative tracker for a table with real dice, for an online game, and for both at once. Every value can be typed.
// A die button rolls a value in the app instead. The game master runs the list. The players see a redacted live view
// and can send their own value.
import {useCallback, useEffect, useRef, useState} from "react";
import {get, put, post, storage} from "../lib/api.js";
import {useApp} from "../lib/app.jsx";
import {isAway, useTable} from "../lib/table.js";
import {useT} from "../i18n/index.js";
import {sourceText} from "../lib/source-text.js";
import {usePartyEvents} from "../lib/live.js";
import {currentHp} from "../lib/hp-input.js";
import {memberInitiative} from "../lib/character.js";
import {InitSync} from "../lib/init-sync.js";
import {initDraft} from "../lib/init-draft.js";
import {startNote} from "../lib/note-draft.js";
import {holdPage, navigate} from "../lib/router.js";
import {changeHp} from "@shared/sidekick-share.js";
import {Confirm, DieIcon, Icon, Modal, SavedNumber, Spinner} from "../components/ui.jsx";
import {HpField} from "../components/HpField.jsx";
import {MonsterModal} from "../components/MonsterStat.jsx";
import {Token} from "../components/Token.jsx";
import {ConditionLabels, ConditionsDialog} from "../components/Conditions.jsx";
import {rollDice, d20Expr} from "@shared/dice.js";
import {fmtMod} from "@shared/util.js";
import {LIMITS} from "@shared/character.js";
import {newItemId} from "@shared/engine/item-id.js";
import {addCombatants, arrivingNow, emptyList, endFight, fightReport, isRunning, joinWaiting, monsterFields, moveCombatant, newMonsters, newPlayer, newSidekick, npcFields, numbersOf, patchWaiting, readInit, removeCombatant, removeWaiting, setInits, sortInitiative, startFight, stepTurn, toggleCondition, waitingOf, waves, MAX_COMBATANTS} from "@shared/initiative.js";

/** The steps that the DM can take back in this browser tab, for each party. They stay while the DM looks at another page. */
const STEPS = new Map();
function stepsOf (id) {
	if (!STEPS.has(id)) STEPS.set(id, []);
	return STEPS.get(id);
}

const rollInit = bonus => rollDice(d20Expr(bonus || 0)).total;
/** The bonus for the roll of a combatant. A character of the party has its newest one, which can have dice. */
const bonusOf = (party, c, member) => (member ? memberInitiative(party, member) : c.initBonus);

/** The conditions of a combatant. A character of the app has those of its sheet, and the list has no second ones. */
function Conditions ({c, member}) {
	if (!c.characterId) return <ConditionLabels value={c.conditions} who={c.name} />;
	return member ? <ConditionLabels value={member.state?.conditions} exhaustion={member.state?.exhaustion} who={c.name} /> : null;
}

/** The typed value of one combatant. It counts on Enter and when the field loses the focus, so that the row does not move while the user types. */
function InitInput ({value, label, onCommit, onNext}) {
	const [text, setText] = useState(value == null ? "" : String(value));
	useEffect(() => setText(value == null ? "" : String(value)), [value]);
	const commit = () => {
		const next = readInit(text);
		if (next !== (value ?? null)) onCommit(next);
		else setText(value == null ? "" : String(value));
	};
	return <input type="number" inputMode="numeric" min={-20} max={60} className={`init-val${value == null ? " init-val--open" : ""}`} placeholder="–" value={text} aria-label={label}
		onFocus={e => e.currentTarget.select()} onChange={e => setText(e.target.value)} onBlur={commit}
		onKeyDown={e => {
			if (e.key !== "Enter") return;
			e.preventDefault();
			onNext(e.currentTarget);
		}} />;
}

/** Enter goes to the next field without a value, and back to the first one at the end. */
function nextOpenField (from) {
	const fields = [...from.closest(".init-list").querySelectorAll(".init-val")];
	const at = fields.indexOf(from);
	const next = [...fields.slice(at + 1), ...fields.slice(0, at)].find(f => f.value === "");
	from.blur();
	next?.focus();
}

/** Whether a combatant or a wave has a stat block: of a monster, or of an NPC of the DM. */
const hasStat = c => Boolean(c.monsterKey || c.npcId);

/** `onRead(combatant)` opens the stat block of a monster. A monster that the DM typed has no key. `onMark(id)` opens the conditions. `sidekickHp(c, op, step)` changes the hit points of a sidekick at its card. */
function CombatantRow ({c, i, init, party, member, change, sidekickHp, onRead, onMark, t}) {
	const running = isRunning(init);
	const [open, setOpen] = useState(false); // a phone shows the tools of a row only on demand
	const current = running && i === init.turn;
	/** The name of a step with this combatant, for the undo. */
	const step = (key, values) => t(`init.step.${key}`, {name: c.name, ...values});
	const patch = (fields, name) => change(now => ({...now, combatants: now.combatants.map(x => (x.id === c.id ? {...x, ...fields} : x))}), name);
	// One value counts for the whole group.
	const setValue = value => change(now => setInits(now, Object.fromEntries(now.combatants.filter(x => x.id === c.id || (c.group && x.group === c.group)).map(x => [x.id, value]))), step(value == null ? "noInit" : "init", {n: value}));
	const hp = op => {
		if (c.sidekick) return !["damage", "heal", "set"].includes(op.kind) || op.n > 9999 ? false : sidekickHp(c, op, step(op.kind === "set" ? "hp" : op.kind, {n: op.n}));
		if (op.kind === "set") return patch({hp: op.n, hpMax: c.hpMax == null ? op.n : c.hpMax}, step("hp", {n: op.n}));
		if (c.hpMax == null || op.kind === "temp") return false;
		return patch({hp: op.kind === "damage" ? Math.max(0, c.hp - op.n) : Math.min(c.hpMax, c.hp + op.n)}, step(op.kind, {n: op.n}));
	};
	const ac = c.kind === "npc" ? c.ac : member?.summary?.ac;
	const bonus = bonusOf(party, c, member);
	const life = member ? `${currentHp(member.state, member.summary?.hpMax) ?? "?"}/${member.summary?.hpMax ?? "?"}` : null;
	const facts = [bonus ? t("init.bonus", {n: fmtMod(bonus)}) : null, ac != null ? t("init.acOf", {n: ac}) : null, life ? t("init.hpOf", {n: life}) : null].filter(Boolean);
	return <div className={`init-row${current ? " current" : ""}${c.hidden ? " hiddenc" : ""}`} data-open={open || undefined} aria-current={current ? "true" : undefined}>
		<span className="init-row__val">
			<InitInput value={c.init} label={t("init.valueOf", {name: c.name})} onCommit={setValue} onNext={nextOpenField} />
			<button type="button" className="btn init-die" aria-label={t("init.rollFor", {name: c.name})} title={t("init.rollFor", {name: c.name})} onClick={() => setValue(rollInit(bonus))}><DieIcon /></button>
		</span>
		<span className="init-row__who"><Token path={c.token} /><span>{hasStat(c) ? <button type="button" className="plain-btn attack-name" title={t("common.details")} onClick={() => onRead(c)}><b>{c.name}</b>{"\u00a0"}<span className="small muted" aria-hidden="true">ⓘ</span></button> : <b>{c.name}</b>}{c.kind === "pc" ? <span className="tag tag-optional">{t("init.player")}</span> : c.sidekick ? <span className="tag tag-optional">{t("side.title")}</span> : null}{c.hidden ? <span className="tag tag-off">{t("init.hidden")}</span> : null}
			{facts.length ? <span className="small muted init-row__facts">{facts.join(" · ")}</span> : null}
			{c.playersName ? <span className="small muted init-row__names">{t(c.revealed ? "init.realShown" : "init.playersSee", {name: c.playersName})} <button type="button" className="rd__ref" aria-label={t(c.revealed ? "init.hideRealOf" : "init.showRealOf", {name: c.name})} onClick={() => patch({revealed: !c.revealed}, step(c.revealed ? "hideReal" : "showReal"))}>{t(c.revealed ? "init.hideReal" : "init.showReal")}</button></span> : null}</span></span>
		<button type="button" className="btn btn-sm init-row__more" aria-expanded={open} aria-label={t("init.more", {name: c.name})} onClick={() => setOpen(!open)}>{"⋯"}</button>
		<span className="init-row__hp">{c.kind === "npc" && !(c.sidekick && c.hpMax == null) ? <><HpField value={c.hp ?? ""} label={t("init.hpField", {name: c.name})} title={t("init.hpHint")} who={c.name} onApply={hp} />{c.hpMax == null ? null : <span className="small muted">/ {c.hpMax}</span>}</> : null}</span>
		<span className="init-row__tools">
			{c.characterId ? null : <button type="button" className="btn btn-sm" aria-haspopup="dialog" aria-label={t("init.conditionsOf", {name: c.name})} onClick={() => onMark(c.id)}>{t("sheet.conditions")}</button>}
			<button type="button" className="btn btn-sm" aria-label={t("init.up", {name: c.name})} title={t("init.up", {name: c.name})} disabled={i === 0} onClick={() => change(now => moveCombatant(now, c.id, -1), step("up"))}>{"↑"}</button>
			<button type="button" className="btn btn-sm" aria-label={t("init.down", {name: c.name})} title={t("init.down", {name: c.name})} disabled={i === init.combatants.length - 1} onClick={() => change(now => moveCombatant(now, c.id, 1), step("down"))}>{"↓"}</button>
			<button type="button" className={`btn btn-sm${c.hidden ? " active" : ""}`} aria-pressed={c.hidden} aria-label={t("init.hide", {name: c.name})} title={t("init.hide", {name: c.name})} onClick={() => patch({hidden: !c.hidden}, step(c.hidden ? "show" : "hide"))}><Icon name={c.hidden ? "eyeoff" : "eye"} size={15} /></button>
			<button type="button" className="btn btn-sm" aria-label={t("init.removeOne", {name: c.name})} title={t("init.removeOne", {name: c.name})} onClick={() => change(now => removeCombatant(now, c.id), step("remove"))}>{"✕"}</button>
		</span>
		<Conditions c={c} member={member} />
	</div>;
}

/** Monsters of one kind in a text: "3× Goblin", or the name of a single one. */
const waveName = w => (w.ids.length > 1 ? `${w.ids.length}× ${w.name}` : w.name);

/** The report of a fight as the text of a note. The DM changes it before the players see it. */
function reportText (init, t) {
	const {rounds, characters, monsters} = fightReport(init);
	const states = {defeated: t("init.report.defeated"), removed: t("init.report.removed"), alive: t("init.report.alive")};
	const line = c => `- ${c.name}${c.state ? `: ${states[c.state]}` : ""}${c.hidden ? ` (${t("init.report.hidden")})` : ""}`;
	const part = (title, list) => (list.length ? [[title, ...list.map(line)].join("\n")] : []);
	return [t("init.report.rounds", {n: rounds}), ...part(t("init.report.characters"), characters), ...part(t("init.report.monsters"), monsters)].join("\n\n").slice(0, LIMITS.noteText);
}

/** The monsters that arrive in a later round. Only the DM sees them. `onJoin(ids, step)` adds them to the fight. */
function Later ({init, change, onJoin, onRead, t}) {
	const list = waves(init);
	if (!list.length) return null;
	return <section className="panel init-later" aria-label={t("init.later")}>
		<div className="panel__head"><h3 className="panel__title">{t("init.later")}</h3><span className="grow" /><span className="pill">{t("loot.private")}</span></div>
		<ul className="list-plain">{list.map(w => {
			const name = waveName(w);
			return <li key={w.ids[0]} className="init-later__row">
				<b className="init-later__who">{hasStat(w) ? <button type="button" className="rd__ref" onClick={() => onRead(w)}>{name}</button> : name}{w.playersName ? <span className="small muted init-row__names">{t("init.playersSee", {name: w.playersName})}</span> : null}</b>
				<label className="row small">{t("init.arrives")} <SavedNumber min={1} max={999} value={w.arrives} aria-label={t("init.arrivesOf", {name})} onSave={n => change(now => patchWaiting(now, w.ids, {arrives: n, told: false}), t("init.step.arrives", {name, n}))} /></label>
				<button type="button" className="btn btn-sm" aria-label={t("init.addNowOf", {name})} onClick={() => onJoin(w.ids, name)}>{t("init.addNow")}</button>
				<button type="button" className="btn btn-sm" aria-label={t("init.removeOne", {name})} title={t("init.removeOne", {name})} onClick={() => change(now => removeWaiting(now, w.ids), t("init.step.remove", {name}))}>{"✕"}</button>
			</li>;
		})}</ul>
	</section>;
}

const NO_ENTRY = {name: "", init: "", bonus: "", hp: "", ac: ""};

function AddPanels ({party, sidekicks, init, change, t}) {
	const {toast, idx} = useApp();
	const [names, setNames] = useState("");
	const [q, setQ] = useState("");
	const [results, setResults] = useState([]);
	const [count, setCount] = useState("1");
	const [group, setGroup] = useState(() => storage.get("ledger.initGroup", true));
	const [auto, setAuto] = useState(() => storage.get("ledger.initAuto", false));
	const [entry, setEntry] = useState(NO_ENTRY);
	useEffect(() => {
		if (q.trim().length < 2) return setResults([]);
		let gone = false;
		const word = q.trim().toLowerCase();
		const timer = setTimeout(async () => {
			const [npcs, monsters] = await Promise.all([get("/api/npcs").then(r => r.npcs.filter(x => x.name.toLowerCase().includes(word)), () => []), get(`/api/data/monsters?q=${encodeURIComponent(q.trim())}`).then(r => r.results, () => [])]);
			if (!gone) setResults([...npcs, ...monsters]);
		}, 250);
		return () => {
			gone = true;
			clearTimeout(timer);
		};
	}, [q]);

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
	const addParty = () => add([...missing.map(m => pc({name: m.name, characterId: m.characterId, initBonus: m.summary?.initiative || 0})), ...helpers.map(x => newSidekick(x, newItemId))], t("init.addPcs"));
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
		add(newMonsters(numbersOf(init), name, n, fields, {group, roll: bonus => (auto ? rollInit(bonus) : null), newId: newItemId}), t("init.step.add", {name: n > 1 ? `${n}× ${name}` : name}));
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
	const field = (key, label, rest = {}) => <label className="init-field"><span>{label}</span><input type="number" inputMode="numeric" value={entry[key]} onChange={e => setEntry({...entry, [key]: e.target.value})} {...rest} /></label>;
	const option = (value, set, key, label) => <label className="row small"><input type="checkbox" checked={value} onChange={e => {
		set(e.target.checked);
		storage.set(key, e.target.checked);
	}} /> {label}</label>;

	return <div className="init-add">
		<div className="panel"><div className="panel__head"><h3 className="panel__title">{t("init.addPlayers")}</h3></div><div className="panel__body">
			{party.members.length || sidekicks.length ? <p><button type="button" className="btn" disabled={!absent} onClick={addParty}>{t("init.addPcs")}{absent ? ` (${absent})` : ""}</button></p> : null}
			<form onSubmit={addNames}>
				<label className="init-field"><span>{t("init.names")}</span><input type="text" placeholder={t("init.namesExample")} value={names} onChange={e => setNames(e.target.value)} /></label>
				<button className="btn mt">{t("init.addNames")}</button>
			</form>
		</div></div>
		<div className="panel"><div className="panel__head"><h3 className="panel__title">{t("init.addMonster")}</h3></div><div className="panel__body">
			<div className="row mb init-options">
				<label className="row small">{t("init.count")} <input type="number" inputMode="numeric" min={1} max={20} value={count} onChange={e => setCount(e.target.value)} onBlur={() => setCount(String(Math.max(1, Math.min(20, Math.trunc(Number(count)) || 1))))} /></label>
				{option(group, setGroup, "ledger.initGroup", t("init.group"))}
				{option(auto, setAuto, "ledger.initAuto", t("init.auto"))}
			</div>
			<input type="search" className="init-search" placeholder={t("init.searchMonster")} aria-label={t("init.searchMonster")} value={q} onChange={e => setQ(e.target.value)} />
			<ul className="list-plain">{results.map(m => <li key={m.k || m.id}>
				<Token path={m.token} />
				<span className="grow">{m.name} <span className="small muted">CR {m.cr ?? "?"} · AC {m.ac ?? "?"} · HP {m.hp ?? "?"} · Init {fmtMod(m.init)}{m.k ? ` · ${sourceText(idx, m.source)}` : <> <span className="pill">{t("npc.one")}</span></>}</span></span>
				<button type="button" className="btn btn-sm" onClick={() => addMonsters(m.name, m.k ? monsterFields(m) : npcFields(m))}>{t("common.add")}</button>
			</li>)}</ul>
			<form className="init-own" onSubmit={addEntry}>
				<h4 className="rd__h">{t("init.custom")}</h4>
				<div className="init-own__fields">
					<label className="init-field init-field--name"><span>{t("init.name")}</span><input type="text" maxLength={80} value={entry.name} onChange={e => setEntry({...entry, name: e.target.value})} /></label>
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

const MAX_NAMES = 6;

/** The own changes and those of the server hit the same values while there was no connection. The DM says which ones count. */
function Clash ({clash: {names, turn, order}, onChoose, t}) {
	const all = [...names, ...(turn ? [t("init.clash.turn")] : []), ...(order ? [t("init.clash.order")] : [])];
	const shown = all.length > MAX_NAMES ? [...all.slice(0, MAX_NAMES), t("init.clash.more", {n: all.length - MAX_NAMES})] : all;
	return <div className="alert alert-warning init-arriving" role="alert">
		<span className="init-arriving__text">{t("init.clash", {names: shown.join(", ")})}</span>
		<span className="row wrap">
			<button type="button" className="btn btn-sm" onClick={() => onChoose(true)}>{t("init.clash.mine")}</button>
			<button type="button" className="btn btn-sm" onClick={() => onChoose(false)}>{t("init.clash.theirs")}</button>
		</span>
	</div>;
}

/** `lastStep` is the name of the step that `undo` takes back, or null. `clash` is null, or what `InitSync` tells. */
function DmTracker ({party, sidekicks, sidekickHp, init, change, undo, lastStep, net, clash, onChoose, t}) {
	const [asking, setAsking] = useState(false);
	const [starting, setStarting] = useState(false);
	const [ending, setEnding] = useState(false);
	const [reading, setReading] = useState(null);
	const [marking, setMarking] = useState(null); // the id of the combatant whose conditions are open
	const list = init.combatants;
	const running = isRunning(init);
	const open = list.filter(c => c.init == null).length;
	const members = new Map(party.members.map(m => [m.characterId, m]));
	const {toast} = useApp();
	const arriving = waves(init, arrivingNow(init));
	const join = (ids, name) => {
		if (list.length + ids.length > MAX_COMBATANTS) return toast(t("init.full", {n: MAX_COMBATANTS}), "error");
		change(now => joinWaiting(now, ids), t("init.step.add", {name}));
	};
	const marked = list.find(c => c.id === marking);
	const withRolls = now => {
		const groups = new Map();
		const values = {};
		for (const c of now.combatants) {
			if (c.init != null) continue;
			const value = groups.get(c.group) ?? rollInit(bonusOf(party, c, members.get(c.characterId)));
			if (c.group) groups.set(c.group, value);
			values[c.id] = value;
		}
		return setInits(now, values);
	};
	return <>
		<div className="init-bar" data-running={running}>
			{running ? <>
				<span className="init-bar__state"><b>{t("init.round", {n: init.round})}</b>{list[init.turn] ? <span>{t("init.turnOf", {name: list[init.turn].name})}</span> : null}</span>
				<button type="button" className="btn" disabled={init.round === 1 && init.turn === 0} onClick={() => change(now => stepTurn(now, -1), t("init.step.prev"))}>{"←"} {t("init.prev")}</button>
				<button type="button" className="btn btn-primary" disabled={!list.length} onClick={() => change(now => stepTurn(now, 1), t("init.next"))}>{t("init.next")} {"→"}</button>
			</> : <>
				<span className="init-bar__state"><b>{t("init.before")}</b>{list.length ? <span>{open ? t("init.entered", {n: list.length - open, total: list.length}) : t("init.allEntered")}</span> : null}</span>
				<button type="button" className="btn btn-primary" disabled={!list.length} onClick={() => (open ? setStarting(true) : change(startFight, t("init.start")))}>{t("init.start")}</button>
			</>}
			{open ? <button type="button" className="btn" onClick={() => change(withRolls, t("init.rollOpen", {n: open}))}><DieIcon /> {t("init.rollOpen", {n: open})}</button> : null}
			<span className="grow" />
			<button type="button" className="btn init-undo" disabled={!lastStep} aria-label={lastStep ? t("init.undoStep", {step: lastStep}) : t("init.undo")} title={lastStep ? t("init.undoStep", {step: lastStep}) : t("init.undoNone")} onClick={undo}>{"↶"} {t("init.undo")}{lastStep ? <span className="small muted">{lastStep}</span> : null}</button>
			{list.length > 1 ? <button type="button" className="btn" onClick={() => change(sortInitiative, t("init.sort"))}>{t("init.sort")}</button> : null}
			{running ? <button type="button" className="btn" title={t("init.endHint")} onClick={() => setEnding(true)}>{t("init.clear")}</button>
				: list.length || waitingOf(init).length ? <button type="button" className="btn" onClick={() => setAsking(true)}>{t("init.empty.button")}</button> : null}
		</div>
		{net === "offline" ? <p className="alert" role="status">{t("init.offline")}</p> : null}
		{clash ? <Clash clash={clash} onChoose={onChoose} t={t} /> : null}
		{arriving.length ? <div className="alert alert-info init-arriving" role="alert">
			<span className="init-arriving__text">{t("init.arriving", {n: init.round, names: arriving.map(waveName).join(", ")})}</span>
			<button type="button" className="btn btn-sm" onClick={() => join(arriving.flatMap(w => w.ids), arriving.map(waveName).join(", "))}>{t("init.addNow")}</button>
			<button type="button" className="btn btn-sm" onClick={() => change(now => patchWaiting(now, arriving.flatMap(w => w.ids), {told: true}))}>{t("init.notNow")}</button>
		</div> : null}
		<div className="panel init-list"><div className="panel__body" style={{padding: 0}}>
			{list.length ? list.map((c, i) => <CombatantRow key={c.id} c={c} i={i} init={init} party={party} member={members.get(c.characterId)} change={change} sidekickHp={sidekickHp} onRead={setReading} onMark={setMarking} t={t} />)
				: <p className="muted" style={{padding: 10}}>{t("init.emptyDm")}</p>}
		</div></div>
		{list.length ? <p className="small muted">{t("init.help")}</p> : null}
		<Later init={init} change={change} onJoin={join} onRead={setReading} t={t} />
		<AddPanels party={party} sidekicks={sidekicks} init={init} change={change} t={t} />
		{reading ? <MonsterModal k={reading.monsterKey} npcId={reading.npcId} fighter={reading} name={reading.name} forDm onClose={() => setReading(null)} /> : null}
		{marked ? <ConditionsDialog name={marked.name} value={marked.conditions || []} ruleset={party.ruleset} policy={party.sourcePolicy} hidden={marked.hidden} onToggle={(key, name, on) => change(now => toggleCondition(now, marked.id, key), t(on ? "init.step.unmark" : "init.step.mark", {name: marked.name, condition: name}))} onClose={() => setMarking(null)} /> : null}
		{starting ? <Modal title={t("init.start")} onClose={() => setStarting(false)} footer={<>
			<button type="button" className="btn" onClick={() => setStarting(false)}>{t("common.cancel")}</button>
			<button type="button" className="btn" onClick={() => {
				change(startFight, t("init.start"));
				setStarting(false);
			}}>{t("init.startAnyway")}</button>
			<button type="button" className="btn btn-primary" onClick={() => {
				change(now => startFight(withRolls(now)), t("init.start"));
				setStarting(false);
			}}><DieIcon /> {t("init.rollAndStart")}</button>
		</>}>
			<p>{t("init.startOpen", {n: open, total: list.length})}</p>
		</Modal> : null}
		{ending && running ? <Modal title={t("init.clear")} onClose={() => setEnding(false)} footer={<>
			<button type="button" className="btn" onClick={() => setEnding(false)}>{t("common.cancel")}</button>
			<button type="button" className="btn" disabled={net === "offline"} onClick={() => {
				startNote(party.id, {title: t("init.report.title"), text: reportText(init, t)});
				change(endFight, t("init.clear"));
				navigate(`/party/${party.id}/notes`);
			}}>{t("init.end.note")}</button>
			<button type="button" className="btn btn-primary" onClick={() => {
				change(endFight, t("init.clear"));
				setEnding(false);
			}}>{t("init.clear")}</button>
		</>}>
			<p>{t("init.endHint")}</p>
			<p>{t("init.end.noteHint")}</p>
		</Modal> : null}
		{asking ? <Confirm message={t("init.empty.ask")} action={t("init.empty.button")} onNo={() => setAsking(false)} onYes={() => {
			change(emptyList, t("init.empty.button"));
			setAsking(false);
		}} /> : null}
	</>;
}

/** The own value of a player: typed after a roll at the table, or rolled in the app. `who` is the character or the sidekick for the server. */
function OwnValue ({party, name, bonus, who, value, closed, t}) {
	const {toast, roll} = useApp();
	const [text, setText] = useState("");
	const send = async n => {
		try {
			await post(`/api/parties/${party.id}/initiative/submit`, {...who, value: n});
			setText("");
			toast(t("init.sent", {name, n}), "success");
		} catch (e) {
			toast(e.message, "error");
		}
	};
	const typed = readInit(text);
	return <form className="init-mine" onSubmit={e => {
		e.preventDefault();
		if (typed != null) send(typed);
	}}>
		<b className="grow">{name}{value != null ? <span className="small muted"> {t("init.mine", {n: value})}</span> : null}</b>
		<label className="init-field"><span>{t("init.total", {bonus: fmtMod(bonus)})}</span>
			<input type="number" inputMode="numeric" min={-20} max={60} value={text} onChange={e => setText(e.target.value)} /></label>
		<button className="btn btn-primary" disabled={typed == null || closed}>{t("init.submit")}</button>
		<span className="init-mine__roll"><span className="small muted">{t("init.or")}</span> <button type="button" className="btn" disabled={closed} onClick={async () => {
			const e = await roll({expression: d20Expr(bonus), label: `${name}: initiative`, kind: "initiative"});
			if (e) await send(e.result.total);
		}}><DieIcon /> {t("init.rollInit")} ({fmtMod(bonus)})</button></span>
	</form>;
}

function PlayerView ({party, sidekicks, init, t}) {
	const [table] = useTable(party.id);
	const mine = party.members.filter(m => party.myCharacters.includes(m.characterId));
	const running = isRunning(init);
	const current = init.combatants.find(c => c.id === init.currentId);
	return <>
		<div className="init-bar"><span className="init-bar__state"><b>{running ? t("init.round", {n: init.round || 1}) : t("init.before")}</b>{running && current ? <span>{t("init.turnOf", {name: current.name})}</span> : null}</span></div>
		{mine.map(m => <OwnValue key={m.characterId} party={party} name={m.name} bonus={memberInitiative(party, m)} who={{characterId: m.characterId}} value={init.combatants.find(c => c.characterId === m.characterId)?.init} closed={isAway(table)} t={t} />)}
		{sidekicks.map(x => <OwnValue key={x.id} party={party} name={x.name} bonus={x.init || 0} who={{sidekickId: x.id}} value={init.combatants.find(c => c.sidekickId === x.id)?.init} closed={isAway(table)} t={t} />)}
		<div className="panel init-list"><div className="panel__body" style={{padding: 0}}>
			{init.combatants.length ? init.combatants.map(c => <div key={c.id} className={`init-row init-row--view${c.id === init.currentId ? " current" : ""}`} aria-current={c.id === init.currentId ? "true" : undefined}>
				<b className="init-row__number">{c.init ?? "–"}</b>
				<span className="init-row__who"><Token path={c.token} /><b>{c.name}</b></span>
				<span className="small muted">{c.kind === "pc" ? t("init.player") : [c.sidekickId && c.hpMax != null ? t("init.hpOf", {n: `${c.hp}/${c.hpMax}`}) : null, c.status ? t(`party.status.${c.status}`) : null].filter(Boolean).join(" · ")}</span>
				<Conditions c={c} member={party.members.find(m => m.characterId === c.characterId)} />
			</div>) : <p className="muted" style={{padding: 10}}>{t("init.empty")}</p>}
		</div></div>
	</>;
}

/** How long a click on a link waits for the server before the page asks. */
const LEAVE_WAIT = 1500;

/** Asks before the DM leaves the page with a change that the server does not have. `open` says if there is one. */
function LeaveGuard ({open, sync, t}) {
	const [leaving, setLeaving] = useState(null); // how the DM goes on to the other page
	useEffect(() => {
		if (!open) return undefined;
		const onUnload = e => {
			e.preventDefault();
			e.returnValue = "";
		};
		window.addEventListener("beforeunload", onUnload);
		// With a connection, the last change is on the server at once, and nothing has to ask.
		const release = holdPage(async leave => {
			if (!sync.current || await sync.current.finish(LEAVE_WAIT)) leave();
			else setLeaving(() => leave);
		});
		return () => {
			window.removeEventListener("beforeunload", onUnload);
			release();
		};
	}, [open, sync]);
	// The connection is back while the question is open.
	useEffect(() => {
		if (leaving && !open) leaving();
	}, [leaving, open]);
	return leaving && open ? <Confirm action={t("init.leave")} message={t("init.leaveAsk")} onNo={() => setLeaving(null)} onYes={leaving} /> : null;
}

/** `sidekicks` comes from `useSidekicks`. */
export function Initiative ({party, sidekicks}) {
	const t = useT();
	const {toast, session} = useApp();
	const {id} = party;
	const userId = session.user.id;
	const master = party.role === "dm";
	const [init, setInit] = useState(null);
	const [net, setNet] = useState("saved");
	const [clash, setClash] = useState(null);
	const sync = useRef(null);
	const heard = useRef(0); // the number of live events, so that a late answer does not replace a newer list
	const load = useCallback(async () => {
		const before = heard.current;
		const {initiative} = await get(`/api/parties/${id}/initiative`);
		if (!master) return heard.current === before && setInit(initiative);
		sync.current?.receive(initiative);
	}, [id, master]);
	useEffect(() => {
		if (master) {
			const kept = initDraft(userId, id);
			sync.current = new InitSync({send: body => put(`/api/parties/${id}/initiative`, body), onShow: setInit, steps: stepsOf(id), keep: kept.keep, onClash: setClash, onState: setNet, onError: e => toast(e.message, "error")});
			// The DM left the page before with a change that did not reach the server. It shows at once, also without a connection.
			const draft = kept.read();
			if (draft) sync.current.resume(draft);
		}
		load().catch(e => toast(e.message, "error"));
		return () => {
			sync.current?.close();
			sync.current = null;
		};
	}, [load, toast, master, id, userId]);
	const connected = usePartyEvents(id, {initiative: data => {
		heard.current++;
		if (sync.current) sync.current.receive(data);
		else if (!master) setInit(data);
	}});
	// Live events of the time without a connection are gone, so the page asks again when the connection is back.
	const lost = useRef(false);
	useEffect(() => {
		if (!connected) lost.current = Boolean(init);
		else if (lost.current) {
			lost.current = false;
			load().catch(() => {});
		}
	}, [connected]);
	const [, redraw] = useState(0);
	if (!init) return <Spinner label={t("common.loading")} />;
	const cards = sidekicks.list || [];
	/** The hit points of a sidekick are at its card, so this is no change of the list. The new list comes from the server. */
	const sidekickHp = async (c, op, name) => {
		if (!await sidekicks.changeHp(c.npcId, op)) return;
		const by = changeHp(c.hp, c.hpMax, op) - c.hp;
		// A change of a player in the meantime stays.
		if (by) sync.current?.addStep(name, () => sidekicks.changeHp(c.npcId, {kind: by < 0 ? "heal" : "damage", n: Math.abs(by)}));
		redraw(n => n + 1);
	};
	return master ? <><LeaveGuard open={Boolean(sync.current?.dirty)} sync={sync} t={t} /><DmTracker party={party} sidekicks={cards} sidekickHp={sidekickHp} init={init} change={(fn, name) => sync.current?.change(fn, name)} undo={() => sync.current?.undo().then(() => redraw(n => n + 1))} lastStep={stepsOf(id).at(-1)?.name ?? null} net={net} clash={clash} onChoose={own => sync.current?.choose(own)} t={t} /></> : <PlayerView party={party} sidekicks={cards} init={init} t={t} />;
}
