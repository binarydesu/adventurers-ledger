// The stat block of a monster: on the sheet, in the encounter planner and in the initiative of the DM.
// All text from the data (monster names, entries) is rendered as text, never as HTML.
import {useEffect, useState} from "react";
import {get, storage} from "../lib/api.js";
import {useApp} from "../lib/app.jsx";
import {useT} from "../i18n/index.js";
import {Modal, SourceBadge} from "./ui.jsx";
import {Entries} from "./Entries.jsx";
import {npcStat} from "@shared/npc/npc.js";
import {baseName, maskName} from "@shared/npc/npc-names.js";
import {companionStat} from "@shared/engine/companion-values.js";
import {ABILITIES, abilityMod, displayName} from "@shared/util.js";

// --- Stat blocks: loaded one by one and kept for the session ----------------------------------------

const statCache = new Map();

/** Whether the server says that the data has no such monster. A proxy can answer 404 too, but without this code. */
const isMissing = e => e.status === 404 && e.code === "not_found";

function loadStat (k) {
	if (!statCache.has(k)) {
		statCache.set(k, get(`/api/data/monster?k=${encodeURIComponent(k)}`).then(r => r.monster).catch(e => {
			statCache.delete(k);
			throw e;
		}));
	}
	return statCache.get(k);
}

/** The stat block of an NPC of the DM. It comes fresh each time, because the DM can change the NPC during a fight. */
async function loadNpc (id) {
	const {data} = (await get(`/api/npcs/${encodeURIComponent(id)}`)).npc;
	return {...npcStat(data), playersName: data.playersName};
}

const LOADING = {k: null, stat: null, error: null};

/**
 * The stat block of the monster with this key: {stat, error, retry}. `error` is "missing" when the data has no such
 * monster, and "failed" when the stat block did not load, for example without a connection. `retry` then loads it again.
 */
export const useMonsterStat = k => useStat(k, loadStat);

/** The same for one of the two loaders. `k` is the key of a monster or the id of an NPC. */
function useStat (k, load) {
	const [res, setRes] = useState(LOADING);
	const [attempt, setAttempt] = useState(0);
	useEffect(() => {
		if (!k) return undefined;
		let live = true;
		setRes(LOADING);
		load(k).then(stat => live && setRes({k, stat, error: null})).catch(e => live && setRes({k, stat: null, error: isMissing(e) ? "missing" : "failed"}));
		return () => {
			live = false;
		};
	}, [k, load, attempt]);
	const {stat, error} = res.k === k ? res : LOADING;
	return {stat, error, retry: () => setAttempt(n => n + 1)};
}

/** Why there is no stat block. Only a monster that the data does not have is missing. */
export function NoStat ({error, retry, npc = false}) {
	const t = useT();
	if (error === "missing") return <div className="alert alert-danger" role="alert">{t(npc ? "npc.noStat" : "comp.notFound")}</div>;
	return <div className="alert alert-danger" role="alert">
		{t("comp.notLoaded")}{" "}
		<button type="button" className="btn btn-sm" onClick={retry}>{t("common.retry")}</button>
	</div>;
}

export const SIGN = n => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);

// --- Full entry ---------------------------------------------------------------------------------------

function Section ({title, list, secret, own, mask}) {
	if (!list?.length) return null;
	return <>
		<h4 className="rd__h rd__h--2">{title}</h4>
		{list.map((x, i) => <div key={`${x.name}${i}`} className="mon-entry">
			<b><i>{x.name}.</i></b>{" "}
			<Entries entries={x.entries} ctx={{label: x.name, secret, own, mask}} />
		</div>)}
	</>;
}

/**
 * What changes the texts of the rolls from the stat block of an NPC, so that the dice log does not have its real name.
 * `fighter` is the NPC in a fight: {name, playersName, revealed}. There, the DM can show the real name. Undefined: no change.
 */
export function rollMask (npc, fighter = npc) {
	const {name, playersName, revealed} = fighter;
	return playersName && !revealed ? text => maskName(text, [baseName(name), npc.name], baseName(playersName)) : undefined;
}

/**
 * With `secret`, only the DM sees the rolls from this stat block. `mask` changes the texts of the rolls
 * (rollMask). The stat block of an NPC has no source.
 */
export function MonsterView ({stat, secret = false, mask, t}) {
	const meta = [];
	meta.push([t("comp.ac"), stat.acText || (stat.ac != null ? String(stat.ac) : "—")]);
	if (stat.initiative != null) meta.push([t("comp.initiative"), SIGN(stat.initiative)]);
	meta.push([t("comp.hp"), [stat.hp, stat.hpFormula && `(${stat.hpFormula})`, stat.hpSpecial].filter(x => x != null && x !== "").join(" ") || "—"]);
	meta.push([t("comp.speed"), stat.speedText]);
	if (stat.saves.length) meta.push([t("comp.saves"), stat.saves.map(([k, v]) => `${k.toUpperCase()} ${v}`).join(", ")]);
	if (stat.skills.length) meta.push([t("comp.skills"), stat.skills.map(([k, v]) => `${displayName(k)} ${v}`).join(", ")]);
	for (const [key, label] of [
		["vulnerable", "comp.vulnerable"], ["resist", "comp.resist"], ["immune", "comp.immune"], ["conditionImmune", "comp.conditionImmune"]
	]) if (stat[key]) meta.push([t(label), stat[key]]);
	meta.push([t("comp.senses"), [stat.senses, stat.passive != null ? `passive Perception ${stat.passive}` : ""].filter(Boolean).join(", ") || "—"]);
	if (stat.languages) meta.push([t("comp.languages"), stat.languages]);
	meta.push([t("comp.cr"), stat.cr ?? "—"]);
	if (stat.sidekick) meta.push([t("side.title"), t("side.classLevel", {name: stat.sidekick.name, n: stat.sidekick.level})]);
	return <div className="stats">
		<div className="stats__name"><span>{stat.name}</span><span className="src"><SourceBadge source={stat.source} /></span></div>
		<div className="stats__sub">{[stat.size, stat.type].filter(Boolean).join(" ")}</div>
		<dl className="stats__meta">{meta.map(([k, v]) => <div key={k} style={{display: "contents"}}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
		<div className="ability-grid">{ABILITIES.map((a, i) => <div key={a} className="ability-box">
			<span className="abbr">{t(`abilityShort.${a}`)}</span>
			<div className="score">{stat.abil[i]}</div>
			<div className="mod">{SIGN(abilityMod(stat.abil[i]))}</div>
		</div>)}</div>
		<Section title={t("comp.traits")} list={stat.traits} secret={secret} own={!stat.source} mask={mask} />
		<Section title={t("comp.actions")} list={stat.actions} secret={secret} own={!stat.source} mask={mask} />
		<Section title={t("comp.bonusActions")} list={stat.bonus} secret={secret} own={!stat.source} mask={mask} />
		<Section title={t("comp.reactions")} list={stat.reactions} secret={secret} own={!stat.source} mask={mask} />
		<Section title={t("comp.legendary")} list={stat.legendary} secret={secret} own={!stat.source} mask={mask} />
	</div>;
}

const OPEN_KEY = "ledger.openStatRolls";

/**
 * The rolls of the DM from the stat blocks of monsters: [secret, line]. They are secret until the DM opens them in this
 * browser. `line` is the control for it, for the place above the stat block.
 */
export function useStatRolls () {
	const t = useT();
	const {allSecret} = useApp();
	const [open, setOpen] = useState(() => storage.get(OPEN_KEY, false) === true);
	const line = <p className="stat-rolls">
		<label><input type="checkbox" checked={allSecret || !open} disabled={allSecret} onChange={e => {
			setOpen(!e.target.checked);
			storage.set(OPEN_KEY, !e.target.checked);
		}} /> {t("comp.secret")}</label>
		<span className="small muted">{t(allSecret ? "comp.secret.all" : open ? "comp.secret.off" : "comp.secret.on")}</span>
	</p>;
	return [!open, line];
}

/**
 * The stat block of the monster with this key, or of an NPC of the DM with `npcId`: in the preview of the browser and in its
 * own dialog. With `forDm`, it has the control for secret rolls. Without it, the rolls are like all rolls of the user.
 * `fighter` is the NPC in the initiative (rollMask). `companion` is {owner, spellLevel, kind} for a companion of a character:
 * the formulas of the stat block then have their values (companionStat).
 */
export function MonsterEntry ({k, npcId = null, fighter, forDm = false, companion = null}) {
	const t = useT();
	const [secret, line] = useStatRolls();
	const {stat, error, retry} = useStat(npcId || k, npcId ? loadNpc : loadStat);
	if (error) return <NoStat error={error} retry={retry} npc={Boolean(npcId)} />;
	if (!stat) return <p className="muted">{t("common.loading")}</p>;
	return <>
	{forDm ? line : null}
	<MonsterView stat={companion ? companionStat(stat, companion.owner, companion) : stat} secret={forDm && secret}
		mask={npcId ? rollMask(stat, fighter) : undefined} t={t} />
	</>;
}

/** `name` is the name of the monster in the list that the user came from. It is the title. */
export function MonsterModal ({k, npcId = null, fighter, name, forDm, companion, onClose}) {
	const t = useT();
	const {stat} = useMonsterStat(npcId ? null : k); // an NPC always comes with its name
	return <Modal title={name || stat?.name || t("comp.fullEntry")} onClose={onClose} wide>
		<MonsterEntry k={k} npcId={npcId} fighter={fighter} forDm={forDm} companion={companion} />
	</Modal>;
}
