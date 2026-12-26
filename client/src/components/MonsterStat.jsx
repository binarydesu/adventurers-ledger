// The stat block of a monster: on the sheet, in the encounter planner and in the initiative of the DM.
// All text from the data (monster names, entries) is rendered as text, never as HTML.
import {useEffect, useState} from "react";
import {get} from "../lib/api.js";
import {useT} from "../i18n/index.js";
import {Modal, SourceBadge} from "./ui.jsx";
import {Entries} from "./Entries.jsx";
import {ABILITIES, abilityMod, displayName} from "@shared/util.js";

// --- Stat blocks: loaded one by one and kept for the session ----------------------------------------

const statCache = new Map();

function loadStat (k) {
	if (!statCache.has(k)) {
		statCache.set(k, get(`/api/data/monster?k=${encodeURIComponent(k)}`).then(r => r.monster).catch(e => {
			statCache.delete(k);
			throw e;
		}));
	}
	return statCache.get(k);
}

/** The stat block of the monster with this key: {stat, error}. Both are null while it loads. */
export function useMonsterStat (k) {
	const [res, setRes] = useState({k: null, stat: null, error: null});
	useEffect(() => {
		if (!k) return undefined;
		let live = true;
		loadStat(k).then(stat => live && setRes({k, stat, error: null})).catch(e => live && setRes({k, stat: null, error: e.message}));
		return () => {
			live = false;
		};
	}, [k]);
	return res.k === k ? res : {stat: null, error: null};
}

export const SIGN = n => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);

// --- Full entry ---------------------------------------------------------------------------------------

function Section ({title, list}) {
	if (!list?.length) return null;
	return <>
		<h4 className="rd__h rd__h--2">{title}</h4>
		{list.map((x, i) => <div key={`${x.name}${i}`} className="mon-entry"><b><i>{x.name}.</i></b> <Entries entries={x.entries} ctx={{label: x.name}} /></div>)}
	</>;
}

export function MonsterView ({stat, t}) {
	const meta = [];
	meta.push([t("comp.ac"), stat.acText || (stat.ac != null ? String(stat.ac) : "—")]);
	meta.push([t("comp.hp"), `${stat.hp ?? "—"}${stat.hpFormula ? ` (${stat.hpFormula})` : ""}${stat.hpSpecial ? ` ${stat.hpSpecial}` : ""}`]);
	meta.push([t("comp.speed"), stat.speedText]);
	if (stat.saves.length) meta.push([t("comp.saves"), stat.saves.map(([k, v]) => `${k.toUpperCase()} ${v}`).join(", ")]);
	if (stat.skills.length) meta.push([t("comp.skills"), stat.skills.map(([k, v]) => `${displayName(k)} ${v}`).join(", ")]);
	for (const [key, label] of [["vulnerable", "comp.vulnerable"], ["resist", "comp.resist"], ["immune", "comp.immune"], ["conditionImmune", "comp.conditionImmune"]]) if (stat[key]) meta.push([t(label), stat[key]]);
	meta.push([t("comp.senses"), [stat.senses, stat.passive != null ? `passive Perception ${stat.passive}` : ""].filter(Boolean).join(", ") || "—"]);
	if (stat.languages) meta.push([t("comp.languages"), stat.languages]);
	meta.push([t("comp.cr"), stat.cr ?? "—"]);
	return <div className="stats">
		<div className="stats__name"><span>{stat.name}</span><span className="src"><SourceBadge source={stat.source} /></span></div>
		<div className="stats__sub">{[stat.size, stat.type].filter(Boolean).join(" ")}</div>
		<dl className="stats__meta">{meta.map(([k, v]) => <div key={k} style={{display: "contents"}}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
		<div className="ability-grid">{ABILITIES.map((a, i) => <div key={a} className="ability-box"><span className="abbr">{t(`abilityShort.${a}`)}</span><div className="score">{stat.abil[i]}</div><div className="mod">{SIGN(abilityMod(stat.abil[i]))}</div></div>)}</div>
		<Section title={t("comp.traits")} list={stat.traits} />
		<Section title={t("comp.actions")} list={stat.actions} />
		<Section title={t("comp.bonusActions")} list={stat.bonus} />
		<Section title={t("comp.reactions")} list={stat.reactions} />
		<Section title={t("comp.legendary")} list={stat.legendary} />
	</div>;
}

/** The stat block of the monster with this key: in the preview of the browser and in its own dialog. */
export function MonsterEntry ({k}) {
	const t = useT();
	const {stat, error} = useMonsterStat(k);
	return error ? <div className="alert alert-danger">{t("comp.notFound")}</div> : stat ? <MonsterView stat={stat} t={t} /> : <p className="muted">{t("common.loading")}</p>;
}

export function MonsterModal ({k, onClose}) {
	const t = useT();
	const {stat} = useMonsterStat(k);
	return <Modal title={stat?.name || t("comp.fullEntry")} onClose={onClose} wide>
		<MonsterEntry k={k} />
	</Modal>;
}
