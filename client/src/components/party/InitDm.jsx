// The initiative tracker of the DM: the list, the fight and the panels that add combatants.
import {useState} from "react";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {arrivingNow, emptyList, isRunning, joinWaiting, patchWaiting, setInits, startFight, toggleCondition, waves,
	MAX_COMBATANTS} from "@shared/initiative.js";
import {Confirm} from "../ui.jsx";
import {MonsterModal} from "../MonsterStat.jsx";
import {ConditionsDialog} from "../sheet/Conditions.jsx";
import {InitMarks} from "./InitMarks.jsx";
import {bonusOf, rollInit, waveName} from "./init-helpers.js";
import {CombatantRow} from "./InitRow.jsx";
import {Later} from "./InitLater.jsx";
import {AddPanels} from "./InitAdd.jsx";
import {Clash} from "./InitClash.jsx";
import {InitBar} from "./InitBar.jsx";
import {EndDialog, StartDialog} from "./InitDialogs.jsx";

/** The values for all combatants without one. One group rolls once. */
function withRolls (now, party) {
	const members = new Map(party.members.map(m => [m.characterId, m]));
	const groups = new Map();
	const values = {};
	for (const c of now.combatants) {
		if (c.init != null) continue;
		const value = groups.get(c.group) ?? rollInit(bonusOf(party, c, members.get(c.characterId)));
		if (c.group) groups.set(c.group, value);
		values[c.id] = value;
	}
	return setInits(now, values);
}

/** The monsters that arrive in the running round, with the buttons that add them or end the reminder. */
function Arriving ({init, arriving, change, onJoin}) {
	const t = useT();
	const ids = arriving.flatMap(w => w.ids);
	const names = arriving.map(waveName).join(", ");
	return <div className="alert alert-info init-arriving" role="alert">
		<span className="init-arriving__text">{t("init.arriving", {n: init.round, names})}</span>
		<button type="button" className="btn btn-sm" onClick={() => onJoin(ids, names)}>{t("init.addNow")}</button>
		<button type="button" className="btn btn-sm" onClick={() => change(now => patchWaiting(now, ids, {told: true}))}>{t("init.notNow")}</button>
	</div>;
}

/** `lastStep` is the name of the step that `undo` takes back, or null. `clash` is null, or what `InitSync` tells. */
export function DmTracker ({party, sidekicks, sidekickHp, init, change, undo, lastStep, net, clash, onChoose}) {
	const t = useT();
	const {toast} = useApp();
	const [asking, setAsking] = useState(false);
	const [starting, setStarting] = useState(false);
	const [ending, setEnding] = useState(false);
	const [reading, setReading] = useState(null);
	const [marking, setMarking] = useState(null); // the id of the combatant whose conditions are open
	const list = init.combatants;
	const open = list.filter(c => c.init == null).length;
	const members = new Map(party.members.map(m => [m.characterId, m]));
	const arriving = waves(init, arrivingNow(init));
	const join = (ids, name) => {
		if (list.length + ids.length > MAX_COMBATANTS) return toast(t("init.full", {n: MAX_COMBATANTS}), "error");
		change(now => joinWaiting(now, ids), t("init.step.add", {name}));
	};
	const marked = list.find(c => c.id === marking);
	const rollOpen = now => withRolls(now, party);
	const start = () => change(startFight, t("init.start"));
	const toggle = (key, name, on) => change(now => toggleCondition(now, marked.id, key),
		t(on ? "init.step.unmark" : "init.step.mark", {name: marked.name, condition: name}));
	const empty = () => {
		change(emptyList, t("init.empty.button"));
		setAsking(false);
	};
	return <>
		<InitBar init={init} change={change} undo={undo} lastStep={lastStep} open={open} onStart={() => (open ? setStarting(true) : start())}
			onRollOpen={() => change(rollOpen, t("init.rollOpen", {n: open}))} onEnd={() => setEnding(true)} onEmpty={() => setAsking(true)} />
		{net === "offline" ? <p className="alert" role="status">{t("init.offline")}</p> : null}
		{clash ? <Clash clash={clash} onChoose={onChoose} /> : null}
		{arriving.length ? <Arriving init={init} arriving={arriving} change={change} onJoin={join} /> : null}
		<div className="panel init-list"><div className="panel__body" style={{padding: 0}}>
			{list.length
				? list.map((c, i) => <CombatantRow key={c.id} c={c} i={i} init={init} party={party} member={members.get(c.characterId)} change={change}
					sidekickHp={sidekickHp} onRead={setReading} onMark={setMarking} />)
				: <p className="muted" style={{padding: 10}}>{t("init.emptyDm")}</p>}
		</div></div>
		{list.length ? <p className="small muted">{t("init.help")}</p> : null}
		<Later init={init} change={change} onJoin={join} onRead={setReading} />
		<AddPanels party={party} sidekicks={sidekicks} init={init} change={change} />
		{reading
			? <MonsterModal k={reading.monsterKey} npcId={reading.npcId} fighter={reading} name={reading.name} forDm onClose={() => setReading(null)} />
			: null}
		{marked
			? <ConditionsDialog name={marked.name} value={marked.conditions || []} ruleset={party.ruleset} policy={party.sourcePolicy}
				hidden={marked.hidden} onToggle={toggle}
				effects={<InitMarks init={init} party={party} marked={marked} change={change} />} onClose={() => setMarking(null)} />
			: null}
		{starting
			? <StartDialog open={open} total={list.length} onClose={() => setStarting(false)} onStart={start}
				onRollAndStart={() => change(now => startFight(rollOpen(now)), t("init.start"))} />
			: null}
		{ending && isRunning(init)
			? <EndDialog partyId={party.id} init={init} offline={net === "offline"} change={change} onClose={() => setEnding(false)} />
			: null}
		{asking ? <Confirm message={t("init.empty.ask")} action={t("init.empty.button")} onNo={() => setAsking(false)} onYes={empty} /> : null}
	</>;
}
