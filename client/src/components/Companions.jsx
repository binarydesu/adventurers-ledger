// Companions (familiar, animal companion, summoned creature, mount) and Wild Shape for the character sheet.
// The rules are in shared/engine/companions.js. This file only shows them and writes the play state.
// All text from the data (monster names, entries) is rendered as text, never as HTML.
import {useCallback, useEffect, useMemo, useState} from "react";
import {get, storage} from "../lib/api.js";
import {useApp} from "../lib/app.jsx";
import {useT} from "../i18n/index.js";
import {Icon, Modal, SourceBadge, IntField, Spinner} from "./ui.jsx";
import {Entries} from "./Entries.jsx";
import {HpBar} from "./HpBar.jsx";
import {HpField} from "./HpField.jsx";
import {FilterList} from "./FilterList.jsx";
import {Star, useFavorites} from "./FavoritesPanel.jsx";
import {decodeMonsterList, allowedMonsters, monsterRow, monsterColumns, monsterFilterDefs, wildShapePreset} from "../lib/monster-list.js";
import {ABILITIES, DAMAGE_TYPES, abilityMod, fmtMod, displayName} from "@shared/util.js";
import {d20Expr} from "@shared/dice.js";
import {newItemId} from "@shared/engine/equipment.js";
import {hpSnapshot, noteHit} from "@shared/engine/concentration.js";
import {resistedDamage} from "@shared/engine/damage.js";
import {countersNamed, spendUses, usesLeft} from "@shared/engine/counters.js";
import {LIMITS} from "@shared/character.js";
import {
	COMPANION_ROLES, companionHp, changeCompanionHp, monsterAttacks, formExtras, plainEntry, wildShapeInfo, formProblems,
	startWildShape, endWildShape, damageWildShape, healWildShape,
} from "@shared/engine/companions.js";
import {damageType} from "../lib/format.js";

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

const SIGN = n => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);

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
function MonsterEntry ({k}) {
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

// --- Monster browser ------------------------------------------------------------------------------------

/** The preview follows the list after a short pause: a held arrow key must not ask for every stat block. */
function MonsterPreview ({k}) {
	const [settled, setSettled] = useState(k);
	useEffect(() => {
		const timer = setTimeout(() => setSettled(k), 120);
		return () => clearTimeout(timer);
	}, [k]);
	return <MonsterEntry k={settled} />;
}

/** All monsters as short entries. The server sends an ETag, so a second look costs only a short check. */
export function useMonsterList () {
	const [res, setRes] = useState({entries: null, error: null});
	const [attempt, setAttempt] = useState(0);
	useEffect(() => {
		let live = true;
		setRes({entries: null, error: null});
		get("/api/data/monsters?list=1")
			.then(r => live && setRes({entries: decodeMonsterList(r), error: null}))
			.catch(e => live && setRes({entries: null, error: e.message}));
		return () => {
			live = false;
		};
	}, [attempt]);
	return {...res, retry: () => setAttempt(n => n + 1)};
}

/**
 * A list like the 5etools bestiary, with the stat block beside the list or in a dialog. `presetFor(entries)` gives
 * the filter state that the list starts with, and `marksFor(entry)` the marks beside a name. Both must keep their
 * identity between renders. `sources` is {policy, inParty}: the allowed sources and whose they are. `favorites` is the
 * kind of the favorites: each monster then has a star, and a button shows only the favorites. All other props go to
 * FilterList.
 */
export function MonsterBrowser ({presetFor, presetLabel, clearLabel, marksFor, sources, favorites, ...listProps}) {
	const t = useT();
	const {entries: all, error, retry} = useMonsterList();
	// By content: a character without a source policy gets a new, equal object on each render.
	const policyKey = JSON.stringify(sources?.policy || null);
	const entries = useMemo(() => (all ? allowedMonsters(all, JSON.parse(policyKey)) : null), [all, policyKey]);
	const preset = useMemo(() => (entries && presetFor ? {state: presetFor(entries), label: presetLabel, clearLabel} : null), [entries, presetFor, presetLabel, clearLabel]);
	const plainRows = useMemo(() => (entries || []).map(monsterRow), [entries]);
	const stars = useFavorites(favorites);
	const [onlyStars, setOnlyStars] = useState(false);
	const markedRows = useMemo(() => (marksFor || favorites ? plainRows.map(r => ({...r, marks: <>
		{favorites ? <Star kind={favorites} id={r.key} name={r.name} /> : null}{marksFor?.(r.entry)}
	</>})) : plainRows), [plainRows, marksFor, favorites]);
	const showStars = onlyStars && stars.length > 0;
	const rows = useMemo(() => (showStars ? markedRows.filter(r => stars.includes(r.key)) : markedRows), [markedRows, showStars, stars]);
	const filters = useMemo(() => monsterFilterDefs(plainRows, t, preset?.state), [plainRows, t, preset?.state]);
	if (error) return <div className="alert alert-danger" role="alert">{error} <button type="button" className="btn btn-sm" onClick={retry}>{t("common.retry")}</button></div>;
	if (!entries) return <p><Spinner label={t("comp.loadingList")} /></p>;
	const hidden = all.length - entries.length;
	const whose = sources?.inParty ? "party" : "character";
	return <>
		{hidden ? <p className={entries.length ? "small muted" : "alert alert-warning"} data-testid="monster-sources-note">
			{entries.length ? t(`comp.sources.hidden.${whose}`, {n: hidden}) : t(`comp.sources.none.${whose}`)}
		</p> : null}
		<FilterList rows={rows} columns={monsterColumns(t)} filters={filters} preset={preset} className="flist--monsters"
			header={favorites && stars.length ? <button type="button" className={`btn flist__stars${showStars ? " active" : ""}`} aria-pressed={showStars} onClick={() => setOnlyStars(!showStars)}><Icon name="star" size={15} /> {t("comp.onlyFavorites", {n: stars.length})}</button> : null}
			searchLabel={t("comp.search")} renderDetail={r => <MonsterPreview k={r.key} />} {...listProps} />
	</>;
}

/**
 * The favorite monsters as buttons, for a choice with one click. Those from a source that is not allowed stay out, as in
 * the list. `check(stat)` gives {off, note}: whether the button is off, and the text that says why.
 */
function FavoriteMonsters ({kind, label, action, check, onPick, sources}) {
	const ids = allowedMonsters(useFavorites(kind).map(k => ({k, source: k.split("|")[1] || ""})), sources?.policy).map(x => x.k);
	return ids.length ? <div className="fav-monsters" role="group" aria-label={label}>
		{ids.map(k => <FavoriteMonster key={k} k={k} kind={kind} action={action} check={check} onPick={onPick} />)}
	</div> : null;
}

function FavoriteMonster ({k, kind, action, check, onPick}) {
	const t = useT();
	const {stat, error} = useMonsterStat(k);
	const {off = false, note = null} = stat ? check?.(stat) || {} : {};
	const name = stat?.name || displayName(k.split("|")[0]);
	return <span className="fav-monster">
		<button type="button" className="btn btn-sm" disabled={!stat || off} aria-label={t(action, {name})} title={t(action, {name})} onClick={() => onPick(stat)}><b>{name}</b> <span className="small muted">{error ? t("comp.notInData") : stat ? t("enc.cr", {cr: stat.cr ?? "—"}) : ""}</span></button>
		{note}
		<Star kind={kind} id={k} name={name} />
	</span>;
}

// --- Compact card -------------------------------------------------------------------------------------

/**
 * What a monster can do, in the columns of the Attacks table of the sheet: to hit, damage and range. Its further
 * actions and its traits follow, with their text across the columns. A click on a name shows the full text.
 */
/** The columns of every table of attacks, so that the boxes of a page line up with each other. */
export function AttackColumns () {
	return <colgroup><col className="attack-cols__name" /><col className="attack-cols__hit" /><col /><col className="attack-cols__range" /></colgroup>;
}

function MonsterActions ({stat, roll, who, modeOf}) {
	const t = useT();
	const {setPopover} = useApp();
	const attacks = useMemo(() => monsterAttacks(stat), [stat]);
	const extras = useMemo(() => formExtras(stat, attacks), [stat, attacks]);
	const title = (name, entries) => <button type="button" className="plain-btn attack-name" title={t("common.details")} onClick={() => setPopover({kind: "feature", entity: {name, entries}})}><b>{name}</b> <span className="small muted">ⓘ</span></button>;
	const damage = (a, d) => <><button className="rollable" onClick={() => roll({expression: d.expr, label: `${who}: ${a.name} damage`, kind: "damage"})}>{d.expr}</button> <span className="small muted">{d.type ? damageType(d.type) : ""}</span></>;
	return <>
		{attacks.length ? null : <p className="small muted">{t(extras.length ? "comp.noAttacks" : "comp.noActions")}</p>}
		{attacks.length || extras.length ? <table className="table attack-cols mon-actions">
			<AttackColumns />
			{attacks.length ? <thead><tr><th /><th>{t("sheet.toHit")}</th><th>{t("sheet.damage")}</th><th>{t("sheet.range")}</th></tr></thead> : null}
			<tbody>
				{attacks.map((a, i) => <tr key={`attack${a.name}${i}`}>
					<td>{title(a.name, stat.actions.find(x => x.name === a.name)?.entries || [])}</td>
					<td><button className="rollable" title={t("sheet.toHit")} onClick={e => roll({expression: d20Expr(a.toHit), label: `${who}: ${a.name} attack`, kind: "attack", mode: modeOf?.(e)})}>{SIGN(a.toHit)}</button></td>
					<td>
						<div>{a.damage.some(d => !d.or) ? a.damage.filter(d => !d.or).map((d, j) => <span key={j}>{j ? " + " : ""}{damage(a, d)}</span>) : "—"}</div>
						{a.damage.filter(d => d.or).map((d, j) => <div key={j} className="mon-actions__or">{t("comp.or")} {damage(a, d)}{d.when ? <div className="small muted">{d.when}</div> : null}</div>)}
					</td>
					<td className="small muted">{a.ranges.length ? a.ranges.map(r => `${r} ft.`).join(` ${t("comp.or")} `) : "—"}</td>
				</tr>)}
				{extras.map((x, i) => <tr key={`extra${x.name}${i}`}>
					<td>{title(x.name, x.entries)}{x.kind === "action" ? null : <div><span className="pill">{t(`comp.ws.kind.${x.kind}`)}</span></div>}</td>
					<td colSpan={3} className="small muted attacks__text">{plainEntry(x.entries)}</td>
				</tr>)}
			</tbody>
		</table> : null}
	</>;
}

/** AC, speed, abilities and what a monster can do. `who` is the name used in dice log labels. */
export function MonsterMini ({stat, roll, who, modeOf, abilities = ABILITIES}) {
	const t = useT();
	return <div className="mon-mini">
		<div className="mon-mini__row">
			<span><b>{t("comp.ac")}</b> {stat.ac ?? "—"}</span>
			<span><b>{t("comp.speed")}</b> {stat.speedText}</span>
			<span><b>{t("comp.cr")}</b> {stat.cr ?? "—"}</span>
		</div>
		<div className="mon-mini__abil">{abilities.map(a => {
			const i = ABILITIES.indexOf(a);
			const mod = abilityMod(stat.abil[i]);
			return <button key={a} type="button" className="ability-box ability-box--btn" title={t("sheet.rollCheck")} onClick={e => roll({expression: d20Expr(mod), label: `${who}: ${t(`ability.${a}`)} check`, kind: "check", mode: modeOf?.(e)})}>
				<span className="abbr">{t(`abilityShort.${a}`)}</span><span className="score">{stat.abil[i]}</span><span className="small muted">{SIGN(mod)}</span>
			</button>;
		})}</div>
		<MonsterActions stat={stat} roll={roll} who={who} modeOf={modeOf} />
	</div>;
}

// --- Companions tab -------------------------------------------------------------------------------------

function CompanionCard ({comp, char, update, setState, roll, modeOf, readOnly, canEditState, t}) {
	const st = char.state;
	const {stat, error} = useMonsterStat(comp.monster);
	const [full, setFull] = useState(false);
	const hp = companionHp(st, comp);
	const edit = patch => update({...char, companions: char.companions.map(c => (c.id === comp.id ? {...c, ...patch} : c))});
	const hpChange = kind => n => setState(s => {
		const next = changeCompanionHp(s, comp, kind, n);
		s.companionHp = next.companionHp;
	});
	return <div className="panel companion" data-testid="companion-card">
		<div className="panel__head">
			{readOnly ? <h3 className="panel__title">{comp.name || stat?.name || comp.monster}</h3>
				: <input type="text" className="grow companion__name" maxLength={LIMITS.name} aria-label={t("comp.name")} value={comp.name} onChange={e => edit({name: e.target.value})} />}
			<span className="pill">{t(`comp.role.${comp.role}`)}</span>
			{!readOnly ? <button className="plain-btn" aria-label={`${t("common.remove")}: ${comp.name}`} onClick={() => update({...char, companions: char.companions.filter(c => c.id !== comp.id)})}>{"✕"}</button> : null}
		</div>
		<div className="panel__body">
			<div className="row small">
				<span className="grow muted">{stat ? `${stat.name}${stat.size || stat.type ? ` · ${[stat.size, stat.type].filter(Boolean).join(" ")}` : ""}` : comp.monster}</span>
				{stat ? <SourceBadge source={stat.source} /> : null}
				<button className="btn btn-xs" onClick={() => setFull(true)}>{t("comp.fullEntry")}</button>
			</div>
			<div className="companion__hp">
				<b>{t("sheet.hp")}</b>
				{canEditState
					? <span className="companion__hp-fields">
						<HpField value={hp.current} who={comp.name} label={`${t("sheet.hpCurrent")}: ${comp.name}`} title={t("sheet.hpInputHelp")} onApply={op => (op.type ? false : hpChange(op.kind)(op.n))} />
						<span className="small muted">/ {hp.max}</span>
						<label className="row small">{t("sheet.tempHp")} <IntField min={0} max={9999} value={hp.temp} aria-label={`${t("sheet.tempHp")}: ${comp.name}`} onCommit={hpChange("setTemp")} /></label>
					</span>
					: <span><span data-testid="companion-hp">{hp.current}</span><span className="small muted"> / {hp.max}</span>{hp.temp ? <span className="small"> +{hp.temp}</span> : null}</span>}
				<HpBar cur={hp.current} max={hp.max} />
				{!readOnly ? <label className="row small">{t("comp.hpMax")} <IntField min={0} max={9999} value={comp.hpMax} onCommit={n => edit({hpMax: n})} style={{width: 64}} /></label> : null}
			</div>
			{error ? <p className="small muted">{t("comp.notFound")}</p> : stat ? <MonsterMini stat={stat} roll={roll} who={comp.name || stat.name} modeOf={modeOf} /> : <p className="small muted">{t("common.loading")}</p>}
			{readOnly ? (comp.notes ? <p className="small" style={{whiteSpace: "pre-wrap"}}>{comp.notes}</p> : null)
				: <textarea rows={2} className="companion__notes" maxLength={LIMITS.companionNotes} placeholder={t("comp.notes")} aria-label={t("comp.notes")} value={comp.notes || ""} onChange={e => edit({notes: e.target.value || null})} />}
		</div>
		{full ? <MonsterModal k={comp.monster} onClose={() => setFull(false)} /> : null}
	</div>;
}

function AddCompanion ({char, update, sources, t}) {
	// Open while there is no companion. Otherwise the cards come first, and a button opens the browser.
	const [open, setOpen] = useState(() => !char.companions.length);
	const [role, setRole] = useState("familiar");
	const [added, setAdded] = useState(null);
	const [reading, setReading] = useState(null);
	const full = char.companions.length >= LIMITS.companions;
	const favorites = useFavorites("companion").length > 0;
	const add = m => {
		update({...char, companions: [...char.companions, {id: newItemId(), monster: m.k, name: m.name.slice(0, LIMITS.name), role, hpMax: Math.max(0, Math.min(9999, m.hp ?? 1)), notes: null}]});
		setAdded(m.name);
	};
	return <div className="panel" data-testid="add-companion">
		<div className="panel__head"><h3 className="panel__title">{t("comp.add")}</h3><span className="small muted">{char.companions.length} / {LIMITS.companions}</span>
			<button type="button" className="btn btn-sm" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? t("common.close") : t("comp.browse")}</button>
		</div>
		{open || favorites ? <div className="panel__body">
			<div className="row wrap mb">
				<label className="row small">{t("comp.roleLabel")}
					<select value={role} onChange={e => setRole(e.target.value)}>{COMPANION_ROLES.map(r => <option key={r} value={r}>{t(`comp.role.${r}`)}</option>)}</select>
				</label>
				{added ? <span className="small text-success" role="status">{t("comp.added", {name: added})}</span> : null}
			</div>
			{full ? <p className="small text-danger">{t("comp.full", {max: LIMITS.companions})}</p> : null}
			<FavoriteMonsters kind="companion" label={t("comp.favorites")} action="comp.addOne" sources={sources} check={() => ({off: full})} onPick={add} />
			{open ? <MonsterBrowser sources={sources} favorites="companion" onShow={r => setReading(r.key)}
				action={{label: () => `+ ${t("common.add")}`, disabled: () => full, onClick: r => add(r.entry)}} /> : null}
		</div> : null}
		{reading ? <MonsterModal k={reading} onClose={() => setReading(null)} /> : null}
	</div>;
}

export function CompanionsTab ({char, update, setState, roll, modeOf, readOnly, canEditState, sources}) {
	const t = useT();
	const list = char.companions || [];
	return <>
		{readOnly ? null : <AddCompanion char={{...char, companions: list}} update={update} sources={sources} t={t} />}
		{list.length ? list.map(c => <CompanionCard key={c.id} comp={c} char={{...char, companions: list}} update={update} setState={setState} roll={roll} modeOf={modeOf} readOnly={readOnly} canEditState={canEditState} t={t} />)
			: <p className="muted">{t("comp.none")}</p>}
	</>;
}

// --- Wild Shape -----------------------------------------------------------------------------------------

const PROBLEM_KEYS = {type: "comp.ws.problem.type", cr: "comp.ws.problem.cr", fly: "comp.ws.problem.fly", swim: "comp.ws.problem.swim"};

function limitText (info, t) {
	if (!info.limit) return t("comp.ws.noLimits");
	const l = info.limit;
	const parts = [t("comp.ws.maxCr", {cr: l.crText})];
	if (l.noFly) parts.push(t("comp.ws.noFly"));
	if (l.noSwim) parts.push(t("comp.ws.noSwim"));
	return t("comp.ws.limits", {level: info.classLevel, limits: parts.join(", ")});
}

/** The last choice for the hit points of a form, for the next form and for the favorites. */
const OWN_POOL = "ledger.formPool";
const formHp = m => Math.max(0, Math.min(9999, m.hp ?? 1));
/** The counter of Wild Shape, or undefined when the character can change without a limit. */
const wildShapeUses = result => countersNamed(result.sheet.resources, "Wild Shape").find(r => !r.unlimited);

function FormPicker ({info, result, sources, onPick, onClose, t}) {
	const [chosen, setChosen] = useState(null);
	const [hpMax, setHpMax] = useState(1);
	const [pool, setPool] = useState(() => storage.get(OWN_POOL, true) !== false);
	const [spend, setSpend] = useState(true);
	const [reading, setReading] = useState(false);
	const resource = wildShapeUses(result);
	const presetFor = useCallback(() => wildShapePreset(info), [info]);
	// A form beyond the limits has a mark, whatever the filters show.
	const marksFor = useCallback(m => formProblems(m, info).map(p => <span key={p} className="pill pill--warn">{t(PROBLEM_KEYS[p])}</span>), [info, t]);
	const choose = ({entry: m}) => {
		if (chosen?.k === m.k) return;
		setChosen(m);
		setHpMax(formHp(m));
	};
	return <>
		<Modal title={t("comp.ws.choose")} onClose={onClose} variant="picker" footer={<>
			<div className="picker__chosen">{chosen ? <>
				<b className="picker__name">{chosen.name}</b>
				{marksFor(chosen)}
				<button type="button" className="btn btn-xs picker__read" onClick={() => setReading(true)}>{t("comp.fullEntry")}</button>
			</> : <span className="small muted">{t("comp.ws.pickFirst")}</span>}</div>
			{chosen ? <>
				<label className="row small">{t("comp.ws.formHp")} <IntField min={0} max={9999} value={hpMax} onCommit={setHpMax} style={{width: 72}} /></label>
				<label className="row small"><input type="checkbox" checked={pool} onChange={e => {
					setPool(e.target.checked);
					storage.set(OWN_POOL, e.target.checked);
				}} /> {t("comp.ws.pool")}</label>
				{resource ? <label className="row small"><input type="checkbox" checked={spend} onChange={e => setSpend(e.target.checked)} /> {t("comp.ws.spend")}</label> : null}
			</> : null}
			<button type="button" className="btn btn-primary picker__assume" disabled={!chosen} onClick={() => onPick({m: chosen, hpMax, pool, spend: Boolean(resource) && spend, resource})}>{t("comp.ws.assume")}</button>
		</>}>
			<p className="small muted picker__limits">{limitText(info, t)}</p>
			<MonsterBrowser sources={sources} favorites="form" presetFor={presetFor} presetLabel={t("comp.ws.myLimits")} clearLabel={t("comp.ws.showAll")} marksFor={marksFor}
				initialSort="cr" pickOnShow emptyText={t("comp.ws.noResults")}
				action={{label: () => t("common.select"), active: r => chosen?.k === r.key, onClick: choose}} />
		</Modal>
		{reading && chosen ? <MonsterModal k={chosen.k} onClose={() => setReading(false)} /> : null}
	</>;
}

/** Wild Shape panel on the Main tab: pick a form while none is active, the form and Revert while one is. */
export function WildShapePanel ({char, result, setState, roll, modeOf, canEditState, sources}) {
	const t = useT();
	const info = useMemo(() => wildShapeInfo(result), [result]);
	const st = char.state;
	const ws = st.wildShape;
	const {stat} = useMonsterStat(ws?.form || null);
	const [picking, setPicking] = useState(false);
	const hasFavorites = useFavorites("form").length > 0;
	if (!info.available && !ws) return null;
	const own = st.hp.current ?? result.sheet.hp.max;
	const revert = () => setState(s => {
		Object.assign(s, endWildShape(s));
	});
	const assume = ({m, hpMax, pool, spend, resource}) => {
		setState(s => {
			Object.assign(s, startWildShape(s, {form: m.k, name: m.name, hpMax, pool}));
			if (spend && resource) spendUses(s, resource);
		});
		setPicking(false);
	};
	const resource = wildShapeUses(result);
	const spent = Boolean(resource) && usesLeft(st, resource) < 1;
	const checkForm = m => {
		const problems = formProblems(m, info);
		return {off: spent || problems.length > 0, note: problems.map(p => <span key={p} className="pill pill--warn">{t(PROBLEM_KEYS[p])}</span>)};
	};
	const assumeFavorite = m => assume({m, hpMax: formHp(m), pool: storage.get(OWN_POOL, true) !== false, spend: true, resource});
	return <div className="panel" data-testid="wild-shape">
		<div className="panel__head"><h3 className="panel__title">{t("comp.ws.title")}</h3>
			{ws ? <span className="pill pill--ok">{ws.name}</span> : null}
		</div>
		<div className="panel__body">
			{ws ? <>
				<div className="row">
					<span className="grow">{t("comp.ws.active", {name: ws.name})} <span className="small muted">{t("comp.ws.ownHp", {cur: own, max: result.sheet.hp.max})}</span></span>
					{canEditState ? <button className="btn btn-sm" data-testid="ws-revert" onClick={revert}>{t("comp.ws.revert")}</button> : null}
				</div>
				{stat ? <MonsterMini stat={stat} roll={roll} who={ws.name} modeOf={modeOf} abilities={["str", "dex", "con"]} /> : <p className="small muted">{t("common.loading")}</p>}
				{!ws.pool ? <p className="small muted">{t("comp.ws.noPool")}</p> : null}
			</> : <>
				<p className="small muted">{limitText(info, t)}</p>
				{canEditState ? <>
					<FavoriteMonsters kind="form" label={t("comp.ws.favorites")} action="comp.ws.assumeOne" sources={sources} check={checkForm} onPick={assumeFavorite} />
					<p className="small muted">{t(!hasFavorites ? "comp.ws.favoritesHint" : spent ? "comp.ws.noUses" : resource ? "comp.ws.favoritesUse" : "comp.ws.favoritesFree")}</p>
				</> : null}
				{canEditState ? <button className="btn btn-sm" data-testid="ws-assume" onClick={() => setPicking(true)}>{t("comp.ws.assumeBtn")}</button> : null}
			</>}
		</div>
		{picking ? <FormPicker info={info} result={result} sources={sources} onPick={assume} onClose={() => setPicking(false)} t={t} /> : null}
	</div>;
}

/** Replaces the hit point box while a form with its own pool is active. */
/** The plain damage types of a line such as "fire, cold". A part with a condition does not count. */
const plainTypes = text => String(text || "").split(/[,;]/).map(x => x.trim().toLowerCase()).filter(x => DAMAGE_TYPES.includes(x));

/** `form` is the stat block of the form, or null. Its resistances count beside those of the character. */
export function FormHpBox ({char, sheet, form = null, setState, t}) {
	const [resist, immune] = [plainTypes(form?.resist), plainTypes(form?.immune)];
	const {toast} = useApp();
	const st = char.state;
	const ws = st.wildShape;
	const ownMax = sheet.hp.max;
	// `isHit` is false when a typed new value corrects the pool: that asks for no concentration save.
	const damage = (n, isHit = true, step = false) => {
		const r = damageWildShape(st, n, ownMax);
		setState(s => {
			const before = hpSnapshot(s);
			Object.assign(s, damageWildShape(s, n, ownMax).state);
			if (isHit) noteHit(s, {id: newItemId(), damage: n, before, step});
		});
		if (r.ended) toast(t("comp.ws.ended", {carried: r.carried}), "info");
	};
	const heal = n => setState(s => {
		Object.assign(s, healWildShape(s, n));
	});
	const defense = {resist: [...sheet.resist, ...resist], immune: [...sheet.immune, ...immune]};
	// The same typed field as for the own hit points. A form has no temporary hit points of its own.
	const apply = op => {
		if (op.kind === "damage") {
			const hit = resistedDamage(op.n, op.type, defense);
			if (hit.reason) toast(t(`sheet.damage.${hit.reason}`, {n: op.n, type: displayName(op.type), damage: hit.damage}), "info");
			damage(hit.damage, true, op.step);
		}
		else if (op.kind === "heal") heal(op.n);
		else if (op.kind !== "set") return false;
		else if (op.n < ws.hp) damage(ws.hp - op.n, false);
		else heal(op.n - ws.hp);
		return true;
	};
	return <div className="stat hp-box" data-testid="form-hp-box">
		<div className="label">{t("comp.ws.formHp")}: {ws.name}</div>
		<div className="hp-fields">
			<span className="hp-field__row">
				<HpField value={ws.hp} label={t("sheet.hpCurrent")} title={t("sheet.hpInputHelp")} defense={defense} onApply={apply} />
				<span className="hp-max">/ {ws.hpMax}</span>
			</span>
		</div>
		<HpBar cur={ws.hp} max={ws.hpMax} />
		<div className="sub">{t("comp.ws.ownHp", {cur: st.hp.current ?? ownMax, max: ownMax})}</div>
	</div>;
}
