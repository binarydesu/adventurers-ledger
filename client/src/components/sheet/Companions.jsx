// Companions (familiar, animal companion, summoned creature, mount) and Wild Shape for the character sheet.
// The rules are in shared/engine/companions.js. This file only shows them and writes the play state.
// All text from the data (monster names, entries) is rendered as text, never as HTML.
import {useCallback, useEffect, useMemo, useState} from "react";
import {get, storage} from "../../lib/api.js";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {Icon, Modal, SourceBadge, IntField, Spinner} from "../ui.jsx";
import {HpBar} from "../HpBar.jsx";
import {HpField} from "../HpField.jsx";
import {RollBonus} from "../RollBonus.jsx";
import {FilterList} from "../FilterList.jsx";
import {MonsterEntry, MonsterModal, NoStat, SIGN, useMonsterStat} from "../MonsterStat.jsx";
import {Star, useFavorites} from "./Favorites.jsx";
import {decodeMonsterList, allowedMonsters, monsterRow, npcListEntry, monsterColumns, monsterFilterDefs, wildShapePreset} from "../../lib/monster-list.js";
import {ABILITIES, DAMAGE_TYPES, abilityMod, displayName} from "@shared/util.js";
import {d20Expr} from "@shared/dice.js";
import {newItemId} from "@shared/engine/equipment.js";
import {hpSnapshot, noteHit} from "@shared/engine/concentration.js";
import {diesAtOnce, markDead} from "@shared/engine/damage.js";
import {hitOf, hitText} from "./HitPoints.jsx";
import {countersNamed, spendUses, usesLeft} from "@shared/engine/counters.js";
import {LIMITS} from "@shared/character.js";
import {defenseList} from "@shared/npc/npc.js";
import {
	COMPANION_ROLES, companionHp, changeCompanionHp, monsterAttacks, formExtras, plainEntry, wildShapeInfo, formProblems,
	startWildShape, endWildShape, damageWildShape, healWildShape,
} from "@shared/engine/companions.js";
import {companionChoices, companionOwner, companionStat} from "@shared/engine/companion-values.js";
import {damageType} from "../../lib/format.js";

// --- Monster browser ------------------------------------------------------------------------------------

/** The preview follows the list after a short pause: a held arrow key must not ask for every stat block. */
function MonsterPreview ({entry, forDm, companion}) {
	const [settled, setSettled] = useState(entry);
	useEffect(() => {
		const timer = setTimeout(() => setSettled(entry), 120);
		return () => clearTimeout(timer);
	}, [entry]);
	return <MonsterEntry k={settled.k} npcId={settled.npcId} forDm={forDm} companion={companion} />;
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
 * kind of the favorites: each monster then has a star, and a button shows only the favorites. `forDm` is for the pages of
 * the DM: the stat blocks then have the control for secret rolls. `npcs` are NPCs of the DM, which stand between the
 * monsters. They have no star. `companion` gives the formulas of the stat blocks their values, see MonsterEntry. All other props go to FilterList.
 */
export function MonsterBrowser ({presetFor, presetLabel, clearLabel, marksFor, sources, favorites, forDm, npcs, companion, ...listProps}) {
	const t = useT();
	const {entries: all, error, retry} = useMonsterList();
	// By content: a character without a source policy gets a new, equal object on each render.
	const policyKey = JSON.stringify(sources?.policy || null);
	const entries = useMemo(() => (all ? allowedMonsters(all, JSON.parse(policyKey)) : null), [all, policyKey]);
	const preset = useMemo(() => (entries && presetFor
		? {state: presetFor(entries), label: presetLabel, clearLabel}
		: null), [entries, presetFor, presetLabel, clearLabel]);
	const plainRows = useMemo(() => [...(entries || []), ...(npcs || []).map(npcListEntry)].map(monsterRow), [entries, npcs]);
	const stars = useFavorites(favorites);
	const [onlyStars, setOnlyStars] = useState(false);
	const markedRows = useMemo(() => (marksFor || favorites ? plainRows.map(r => ({...r, marks: <>
		{favorites && !r.entry.npcId ? <Star kind={favorites} id={r.key} name={r.name} /> : null}{marksFor?.(r.entry)}
	</>})) : plainRows), [plainRows, marksFor, favorites]);
	const showStars = onlyStars && stars.length > 0;
	const rows = useMemo(() => (showStars ? markedRows.filter(r => stars.includes(r.key)) : markedRows), [markedRows, showStars, stars]);
	const filters = useMemo(() => monsterFilterDefs(plainRows, t, preset?.state), [plainRows, t, preset?.state]);
	if (error) return <div className="alert alert-danger" role="alert">
		{error}{" "}
		<button type="button" className="btn btn-sm" onClick={retry}>{t("common.retry")}</button>
	</div>;
	if (!entries) return <p><Spinner label={t("comp.loadingList")} /></p>;
	const hidden = all.length - entries.length;
	const whose = sources?.inParty ? "party" : "character";
	return <>
		{hidden ? <p className={entries.length ? "small muted" : "alert alert-warning"} data-testid="monster-sources-note">
			{entries.length ? t(`comp.sources.hidden.${whose}`, {n: hidden}) : t(`comp.sources.none.${whose}`)}
		</p> : null}
		<FilterList rows={rows} columns={monsterColumns(t)} filters={filters} preset={preset} className="flist--monsters"
			header={favorites && stars.length ? <button type="button" className={`btn flist__stars${showStars ? " active" : ""}`} aria-pressed={showStars}
				onClick={() => setOnlyStars(!showStars)}><Icon name="star" size={15} /> {t("comp.onlyFavorites", {n: stars.length})}</button> : null}
			searchLabel={t("comp.search")} renderDetail={r => <MonsterPreview entry={r.entry} forDm={forDm} companion={companion} />} {...listProps} />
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
	const {stat, error, retry} = useMonsterStat(k);
	const {off = false, note = null} = stat ? check?.(stat) || {} : {};
	const name = stat?.name || displayName(k.split("|")[0]);
	return <span className="fav-monster">
		{error === "failed" ? <button type="button" className="btn btn-sm" title={t("comp.notLoaded")} onClick={retry}>
			<b>{name}</b>{" "}
			<span className="small muted">{t("common.retry")}</span>
		</button>
			: <button type="button" className="btn btn-sm" disabled={!stat || off} aria-label={t(action, {name})} title={t(action, {name})}
				onClick={() => onPick(stat)}>
				<b>{name}</b>{" "}
				<span className="small muted">{error ? t("comp.notInData") : stat ? t("enc.cr", {cr: stat.cr ?? "—"}) : ""}</span>
			</button>}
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

/** Damage of each hit: no alternative to it, and no extra under a condition. */
const isAlways = damage => !damage.or && !damage.extra;

function MonsterActions ({stat, roll, who, modeOf, own}) {
	const t = useT();
	const toHit = a => a.toHit + (own?.effectBonus.attack || 0);
	const {setPopover} = useApp();
	const attacks = useMemo(() => monsterAttacks(stat), [stat]);
	const extras = useMemo(() => formExtras(stat, attacks), [stat, attacks]);
	const title = (name, entries) => <button type="button" className="plain-btn attack-name" title={t("common.details")}
		onClick={() => setPopover({kind: "feature", entity: {name, entries}})}><b>{name}</b> <span className="small muted">ⓘ</span></button>;
	const damage = (a, d) => <>
		<button className="rollable" onClick={() => roll({expression: d.expr, label: `${who}: ${a.name} damage`, kind: "damage"})}>{d.expr}</button>{" "}
		<span className="small muted">{d.type ? damageType(d.type) : ""}</span>
	</>;
	return <>
		{attacks.length ? null : <p className="small muted">{t(extras.length ? "comp.noAttacks" : "comp.noActions")}</p>}
		{attacks.length || extras.length ? <table className="table attack-cols mon-actions">
			<AttackColumns />
			{attacks.length ? <thead><tr><th /><th>{t("sheet.toHit")}</th><th>{t("sheet.damage")}</th><th>{t("sheet.range")}</th></tr></thead> : null}
			<tbody>
				{attacks.map((a, i) => <tr key={`attack${a.name}${i}`}>
					<td>{title(a.name, stat.actions.find(x => x.name === a.name)?.entries || [])}</td>
					<td>
						<button className="rollable" title={t("sheet.toHit")}
							onClick={e => roll({expression: d20Expr(toHit(a)), label: `${who}: ${a.name} attack`, kind: "attack", mode: modeOf?.(e)})}>
							{own ? <RollBonus value={toHit(a)} mods={own.rollMods} tags={["attack"]} /> : SIGN(a.toHit)}
							</button>
					</td>
					<td>
						<div>{a.damage.some(isAlways) ? a.damage.filter(isAlways).map((d, j) => <span key={j}>
							{j ? " + " : ""}
							{damage(a, d)}
						</span>) : "—"}</div>
						{a.damage.filter(d => !isAlways(d)).map((d, j) => <div key={j} className="mon-actions__or">
							{d.or ? t("comp.or") : "+"}{" "}
							{damage(a, d)}
							{d.when ? <div className="small muted">{d.when}</div> : null}
						</div>)}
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

/**
 * AC, speed, abilities and what a monster can do. `who` is the name used in dice log labels. `own` is the sheet of the
 * character in a beast form: the effects and conditions of the character count for its rolls.
 */
export function MonsterMini ({stat, roll, who, modeOf, own, abilities = ABILITIES}) {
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
			return <button key={a} type="button" className="ability-box ability-box--btn" title={t("sheet.rollCheck")}
				onClick={e => roll({
					expression: d20Expr(mod), label: `${who}: ${t(`ability.${a}`)} check`, kind: "check", tags: own && ["check", "ability"], mode: modeOf?.(e)
				})}>
				<span className="abbr">{t(`abilityShort.${a}`)}</span>
				<span className="score">{stat.abil[i]}</span>
				<span className="small muted">{SIGN(mod)}</span>
			</button>;
		})}</div>
		<MonsterActions stat={stat} roll={roll} who={who} modeOf={modeOf} own={own} />
	</div>;
}

// --- Companions tab -------------------------------------------------------------------------------------

/** The choices that the formulas of a stat block need: the level of the spell and the kind of the creature. */
function CompanionChoices ({comp, stat, edit, readOnly}) {
	const t = useT();
	const {spellLevels, kinds} = useMemo(() => companionChoices(stat), [stat]);
	if (!spellLevels.length && !kinds.length) return null;
	return <div className="row wrap companion__choices">
		{spellLevels.length ? <label className="row small">{t("comp.spellLevel")}
			<select value={comp.spellLevel ?? spellLevels[0]} disabled={readOnly} onChange={e => edit({spellLevel: Number(e.target.value)})}>
				{spellLevels.map(n => <option key={n} value={n}>{n}</option>)}
			</select>
		</label> : null}
		{kinds.length ? <label className="row small">{t("comp.kind")}
			<select value={comp.kind ?? ""} disabled={readOnly} onChange={e => edit({kind: e.target.value || null})}>
				<option value="">{t("comp.kind.none")}</option>
				{kinds.map(kind => <option key={kind} value={kind}>{displayName(kind)}</option>)}
			</select>
		</label> : null}
	</div>;
}

/** Why the card has no hit points or no armor class: the player must choose a variant, or the text is not clear. */
function MissingValues ({comp, stat}) {
	const t = useT();
	const texts = [
		comp.hpMax === null && stat.hpSpecial ? t("comp.hpText", {text: stat.hpSpecial}) : null,
		stat.ac === null && stat.acText ? t("comp.acText", {text: stat.acText}) : null,
	].filter(Boolean);
	const needsKind = !comp.kind && companionChoices(stat).kinds.length > 0;
	if (texts.length && needsKind) return <p className="small muted">{t("comp.kind.choose")}</p>;
	return texts.map(text => <p key={text} className="small muted">{text}</p>);
}

function CompanionCard ({comp: stored, char, owner, update, setState, roll, modeOf, readOnly, canEditState, t}) {
	const st = char.state;
	const {stat: raw, error, retry} = useMonsterStat(stored.monster);
	const stat = useMemo(() => raw && companionStat(raw, owner, stored), [raw, owner, stored]);
	// Without an own maximum, the one of the stat block counts.
	const comp = {...stored, hpMax: stored.hpMax ?? stat?.hp ?? null};
	const [full, setFull] = useState(false);
	const hp = companionHp(st, comp);
	const edit = patch => update({...char, companions: char.companions.map(c => (c.id === comp.id ? {...c, ...patch} : c))});
	// Only a formula grows with the character. The number of a stat block is in the companion already.
	const calculated = raw?.hp === null ? stat.hp : null;
	const setHpMax = n => edit({hpMax: n === calculated ? null : n});
	const hpChange = kind => n => setState(s => {
		const next = changeCompanionHp(s, comp, kind, n);
		s.companionHp = next.companionHp;
	});
	const statBlock = () => {
		if (error === "missing") return <p className="small muted">{t("comp.notFound")}</p>;
		if (error) return <NoStat error={error} retry={retry} />;
		if (!stat) return <p className="small muted">{t("common.loading")}</p>;
		return <MonsterMini stat={stat} roll={roll} who={comp.name || stat.name} modeOf={modeOf} />;
	};
	return <div className="panel companion" data-testid="companion-card">
		<div className="panel__head">
			{readOnly ? <h3 className="panel__title">{comp.name || stat?.name || comp.monster}</h3>
				: <input type="text" className="grow companion__name" maxLength={LIMITS.name} aria-label={t("comp.name")} value={comp.name}
					onChange={e => edit({name: e.target.value})} />}
			<span className="pill">{t(`comp.role.${comp.role}`)}</span>
			{!readOnly ? <button className="plain-btn" aria-label={`${t("common.remove")}: ${comp.name}`}
				onClick={() => update({...char, companions: char.companions.filter(c => c.id !== comp.id)})}>{"✕"}</button> : null}
		</div>
		<div className="panel__body">
			<div className="row small">
				<span className="grow muted">
					{stat ? `${stat.name}${stat.size || stat.type ? ` · ${[stat.size, stat.type].filter(Boolean).join(" ")}` : ""}` : comp.monster}
				</span>
				{stat ? <SourceBadge source={stat.source} /> : null}
				<button className="btn btn-xs" onClick={() => setFull(true)}>{t("comp.fullEntry")}</button>
			</div>
			<div className="companion__hp">
				<b>{t("sheet.hp")}</b>
				{hp.max === null ? <span>—</span> : canEditState
					? <span className="companion__hp-fields">
						<HpField value={hp.current} who={comp.name} label={`${t("sheet.hpCurrent")}: ${comp.name}`} title={t("sheet.hpInputHelp")}
							onApply={op => (op.type ? false : hpChange(op.kind)(op.n))} />
						<span className="small muted">/ {hp.max}</span>
						<label className="row small">
							{t("sheet.tempHp")}{" "}
							<IntField min={0} max={9999} value={hp.temp} aria-label={`${t("sheet.tempHp")}: ${comp.name}`} onCommit={hpChange("setTemp")} />
						</label>
					</span>
					: <span>
						<span data-testid="companion-hp">{hp.current}</span>
						<span className="small muted"> / {hp.max}</span>
						{hp.temp ? <span className="small"> +{hp.temp}</span> : null}
					</span>}
				{hp.max === null ? null : <HpBar cur={hp.current} max={hp.max} />}
				{!readOnly ? <label className="row small">
					{t("comp.hpMax")}{" "}
					<IntField min={0} max={9999} value={comp.hpMax} onCommit={setHpMax} style={{width: 64}} />
				</label> : null}
				{!readOnly && calculated !== null && comp.hpMax !== calculated ? <button type="button" className="btn btn-xs"
					onClick={() => edit({hpMax: null})}>{t("comp.useCalculated", {n: calculated})}</button> : null}
			</div>
			{raw ? <CompanionChoices comp={stored} stat={raw} edit={edit} readOnly={readOnly} /> : null}
			{raw ? <MissingValues comp={comp} stat={stat} /> : null}
			{statBlock()}
			{readOnly ? (comp.notes ? <p className="small" style={{whiteSpace: "pre-wrap"}}>{comp.notes}</p> : null)
				: <textarea rows={2} className="companion__notes" maxLength={LIMITS.companionNotes} placeholder={t("comp.notes")} aria-label={t("comp.notes")}
					value={comp.notes || ""} onChange={e => edit({notes: e.target.value || null})} />}
		</div>
		{full ? <MonsterModal k={comp.monster} name={comp.name} companion={{owner, spellLevel: comp.spellLevel, kind: comp.kind}}
			onClose={() => setFull(false)} /> : null}
	</div>;
}

function AddCompanion ({char, owner, update, sources, t}) {
	// Open while there is no companion. Otherwise the cards come first, and a button opens the browser.
	const [open, setOpen] = useState(() => !char.companions.length);
	const [role, setRole] = useState("familiar");
	const [added, setAdded] = useState(null);
	const [reading, setReading] = useState(null);
	const full = char.companions.length >= LIMITS.companions;
	const favorites = useFavorites("companion").length > 0;
	const companion = useMemo(() => ({owner}), [owner]);
	const add = m => {
		// Without a number, the maximum comes from the formula of the stat block.
		const hpMax = m.hp == null ? null : Math.max(0, Math.min(9999, m.hp));
		const companionEntry = {id: newItemId(), monster: m.k, name: m.name.slice(0, LIMITS.name), role, hpMax, notes: null};
		update({...char, companions: [...char.companions, companionEntry]});
		setAdded(m.name);
	};
	return <div className="panel" data-testid="add-companion">
		<div className="panel__head">
			<h3 className="panel__title">{t("comp.add")}</h3>
			<span className="small muted">{char.companions.length} / {LIMITS.companions}</span>
			<button type="button" className="btn btn-sm" aria-expanded={open} onClick={() => setOpen(!open)}>{open
				? t("common.close")
				: t("comp.browse")}</button>
		</div>
		{open || favorites ? <div className="panel__body">
			<div className="row wrap mb">
				<label className="row small">{t("comp.roleLabel")}
					<select value={role} onChange={e => setRole(e.target.value)}>
						{COMPANION_ROLES.map(r => <option key={r} value={r}>{t(`comp.role.${r}`)}</option>)}
					</select>
				</label>
				{added ? <span className="small text-success" role="status">{t("comp.added", {name: added})}</span> : null}
			</div>
			{full ? <p className="small text-danger">{t("comp.full", {max: LIMITS.companions})}</p> : null}
			<FavoriteMonsters kind="companion" label={t("comp.favorites")} action="comp.addOne" sources={sources} check={() => ({off: full})} onPick={add} />
			{open ? <MonsterBrowser sources={sources} favorites="companion" companion={companion} onShow={setReading}
				action={{label: () => `+ ${t("common.add")}`, disabled: () => full, onClick: r => add(r.entry)}} /> : null}
		</div> : null}
		{reading ? <MonsterModal k={reading.key} name={reading.name} companion={companion} onClose={() => setReading(null)} /> : null}
	</div>;
}

export function CompanionsTab ({char, sheet, update, setState, roll, modeOf, readOnly, canEditState, sources}) {
	const t = useT();
	const list = char.companions || [];
	const owner = useMemo(() => companionOwner(sheet), [sheet]);
	return <>
		{readOnly ? null : <AddCompanion char={{...char, companions: list}} owner={owner} update={update} sources={sources} t={t} />}
		{list.length ? list.map(c => <CompanionCard key={c.id} comp={c} char={{...char, companions: list}} owner={owner} update={update} setState={setState}
			roll={roll} modeOf={modeOf} readOnly={readOnly} canEditState={canEditState} t={t} />)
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
				{resource ? <label className="row small">
					<input type="checkbox" checked={spend} onChange={e => setSpend(e.target.checked)} />{" "}
					{t("comp.ws.spend")}
				</label> : null}
			</> : null}
			<button type="button" className="btn btn-primary picker__assume" disabled={!chosen}
				onClick={() => onPick({m: chosen, hpMax, pool, spend: Boolean(resource) && spend, resource})}>{t("comp.ws.assume")}</button>
		</>}>
			<p className="small muted picker__limits">{limitText(info, t)}</p>
			<MonsterBrowser sources={sources} favorites="form" presetFor={presetFor} presetLabel={t("comp.ws.myLimits")} clearLabel={t("comp.ws.showAll")}
				marksFor={marksFor}
				initialSort="cr" pickOnShow emptyText={t("comp.ws.noResults")}
				action={{label: () => t("common.select"), active: r => chosen?.k === r.key, onClick: choose}} />
		</Modal>
		{reading && chosen ? <MonsterModal k={chosen.k} name={chosen.name} onClose={() => setReading(false)} /> : null}
	</>;
}

/** Wild Shape panel on the Main tab: pick a form while none is active, the form and Revert while one is. */
export function WildShapePanel ({char, result, setState, roll, modeOf, canEditState, sources}) {
	const t = useT();
	const info = useMemo(() => wildShapeInfo(result), [result]);
	const st = char.state;
	const ws = st.wildShape;
	const {stat, error, retry} = useMonsterStat(ws?.form || null);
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
	const favoritesHint = () => {
		if (!hasFavorites) return "comp.ws.favoritesHint";
		if (spent) return "comp.ws.noUses";
		return resource ? "comp.ws.favoritesUse" : "comp.ws.favoritesFree";
	};
	/** The stat block of the form that the character has now. */
	const statBlock = () => {
		if (stat) return <MonsterMini stat={stat} roll={roll} who={ws.name} modeOf={modeOf} own={result.sheet} abilities={["str", "dex", "con"]} />;
		return error ? <NoStat error={error} retry={retry} /> : <p className="small muted">{t("common.loading")}</p>;
	};
	return <div className="panel" data-testid="wild-shape">
		<div className="panel__head"><h3 className="panel__title">{t("comp.ws.title")}</h3>
			{ws ? <span className="pill pill--ok">{ws.name}</span> : null}
		</div>
		<div className="panel__body">
			{ws ? <>
				<div className="row">
					<span className="grow">
						{t("comp.ws.active", {name: ws.name})}{" "}
						<span className="small muted">{t("comp.ws.ownHp", {cur: own, max: result.sheet.hp.max})}</span>
					</span>
					{canEditState ? <button className="btn btn-sm" data-testid="ws-revert" onClick={revert}>{t("comp.ws.revert")}</button> : null}
				</div>
				{statBlock()}
				{!ws.pool ? <p className="small muted">{t("comp.ws.noPool")}</p> : null}
			</> : <>
				<p className="small muted">{limitText(info, t)}</p>
				{canEditState ? <>
					<FavoriteMonsters kind="form" label={t("comp.ws.favorites")} action="comp.ws.assumeOne" sources={sources} check={checkForm}
						onPick={assumeFavorite} />
					<p className="small muted">{t(favoritesHint())}</p>
				</> : null}
				{canEditState
					? <button className="btn btn-sm" data-testid="ws-assume" onClick={() => setPicking(true)}>{t("comp.ws.assumeBtn")}</button>
					: null}
			</>}
		</div>
		{picking ? <FormPicker info={info} result={result} sources={sources} onPick={assume} onClose={() => setPicking(false)} t={t} /> : null}
	</div>;
}

/** Replaces the hit point box while a form with its own pool is active. */
/** The plain damage types of a line such as "fire, cold". A part with a condition does not count. */
/** The damage types of a defense line that count always. "cold; piercing, slashing from ..." has one: the note counts for its whole group. */
const plainTypes = text => defenseList(text || "", DAMAGE_TYPES).filter(x => typeof x === "string");

const FORM_DEFENSES = ["resist", "immune", "vulnerable"];

/** The defenses of the character and of its form, each with its source. `form` is a stat block or null. */
function withForm (sheet, form) {
	const given = FORM_DEFENSES.map(kind => [kind, plainTypes(form?.[kind])]);
	const sourcesOf = (kind, types) => {
		const own = sheet.defenseSources[kind];
		return {...own, ...Object.fromEntries(types.map(type => [type, [...(own[type] || []), form.name]]))};
	};
	return {
		...Object.fromEntries(given.map(([kind, types]) => [kind, [...sheet[kind], ...types]])),
		defenseSources: Object.fromEntries(given.map(([kind, types]) => [kind, sourcesOf(kind, types)])),
	};
}

/** `form` is the stat block of the form, or null. Its resistances count beside those of the character. */
export function FormHpBox ({char, sheet, form = null, setState, t}) {
	const {toast} = useApp();
	const st = char.state;
	const ws = st.wildShape;
	const ownMax = sheet.hp.max;
	// `isHit` is false when a typed new value corrects the pool: that asks for no concentration save.
	const damage = (n, isHit = true, step = false) => {
		const r = damageWildShape(st, n, ownMax);
		setState(s => {
			const before = hpSnapshot(s);
			const isDead = isHit && diesAtOnce(s, n, ownMax);
			Object.assign(s, damageWildShape(s, n, ownMax).state);
			if (isDead) markDead(s);
			if (isHit) noteHit(s, {id: newItemId(), damage: n, before, step});
		});
		if (r.ended) toast(t("comp.ws.ended", {carried: r.carried}), "info");
		if (isHit && diesAtOnce(st, n, ownMax)) toast(t("sheet.damage.dead", {max: ownMax}), "error");
	};
	const heal = n => setState(s => {
		Object.assign(s, healWildShape(s, n));
	});
	const defense = withForm(sheet, form);
	// The same typed field as for the own hit points. A form has no temporary hit points of its own.
	const apply = op => {
		if (op.kind === "damage") {
			const hit = hitOf(op, defense);
			const text = hitText(t, op, hit, defense);
			if (text) toast(text, "info");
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
