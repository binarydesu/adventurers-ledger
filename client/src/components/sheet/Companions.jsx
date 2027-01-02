// Companions (familiar, animal companion, summoned creature, mount) for the character sheet.
// The rules are in shared/engine/companions.js. This file only shows them and writes the play state.
// All text from the data (monster names, entries) is rendered as text, never as HTML.
import {useCallback, useMemo, useState} from "react";
import {useT} from "../../i18n/index.js";
import {SourceBadge, IntField} from "../ui.jsx";
import {Entries} from "../Entries.jsx";
import {HpBar} from "../HpBar.jsx";
import {HpField} from "../HpField.jsx";
import {MonsterModal, NoStat} from "../MonsterStat.jsx";
import {useMonsterStat} from "../../lib/monster-stats.js";
import {familiarForms, familiarPreset} from "../../lib/monster-list.js";
import {useFavorites} from "./Favorites.jsx";
import {displayName} from "@shared/util.js";
import {newItemId} from "@shared/engine/equipment.js";
import {LIMITS} from "@shared/character.js";
import {COMPANION_ROLES, companionHp, changeCompanionHp} from "@shared/engine/companions.js";
import {companionChoices, companionOwner, companionStat} from "@shared/engine/companion-values.js";
import {aboutFeature} from "@shared/engine/text-numbers.js";
import {MonsterBrowser} from "../MonsterBrowser.jsx";
import {FavoriteMonsters} from "./FavoriteMonsters.jsx";
import {MonsterMini} from "./MonsterActions.jsx";
import {SourceName} from "./SourceName.jsx";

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

function AddCompanion ({char, features, owner, update, sources, t}) {
	// Open while there is no companion. Otherwise the cards come first, and a button opens the browser.
	const [open, setOpen] = useState(() => !char.companions.length);
	const [role, setRole] = useState("familiar");
	const [added, setAdded] = useState(null);
	const [reading, setReading] = useState(null);
	const full = char.companions.length >= LIMITS.companions;
	const favorites = useFavorites("companion").length > 0;
	const companion = useMemo(() => ({owner}), [owner]);
	const {ruleset} = char;
	// By content: each change of the character gives new features, and the list must stay as it is.
	const formKeys = JSON.stringify([...familiarForms(features)]);
	const forms = useMemo(() => new Set(JSON.parse(formKeys)), [formKeys]);
	const familiars = useCallback(() => familiarPreset(ruleset, forms), [ruleset, forms]);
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
			{open ? <MonsterBrowser ruleset={char.ruleset} sources={sources} favorites="companion" companion={companion} onShow={setReading}
				familiars={forms} presetFor={role === "familiar" ? familiars : undefined} presetLabel={t("comp.familiars")} clearLabel={t("comp.ws.showAll")}
				action={{label: () => `+ ${t("common.add")}`, disabled: () => full, onClick: r => add(r.entry)}} /> : null}
		</div> : null}
		{reading ? <MonsterModal k={reading.key} name={reading.name} companion={companion} onClose={() => setReading(null)} /> : null}
	</div>;
}

/** What the features of the character give to companions. The stat blocks do not have it, and the player knows which one it is for. */
function FeatureNotes ({sheet, t}) {
	return <section className="panel" data-testid="companion-notes">
		<div className="panel__head"><h3 className="panel__title">{t("comp.fromFeatures")}</h3></div>
		<div className="panel__body">
			<p className="small muted">{t("comp.fromFeaturesHint")}</p>
			{sheet.companionNotes.map((note, i) => <div key={i} className="companion-note">
				<b><SourceName name={note.name} /></b>
				<Entries entries={note.entries} ctx={{label: note.name, about: aboutFeature(note, sheet)}} />
			</div>)}
		</div>
	</section>;
}

export function CompanionsTab ({char, result, update, setState, roll, modeOf, readOnly, canEditState, sources}) {
	const t = useT();
	const list = char.companions || [];
	const owner = useMemo(() => companionOwner(result.sheet), [result.sheet]);
	return <>
		{result.sheet.companionNotes ? <FeatureNotes sheet={result.sheet} t={t} /> : null}
		{readOnly ? null : <AddCompanion char={{...char, companions: list}} features={result.features} owner={owner} update={update} sources={sources} t={t} />}
		{list.length ? list.map(c => <CompanionCard key={c.id} comp={c} char={{...char, companions: list}} owner={owner} update={update} setState={setState}
			roll={roll} modeOf={modeOf} readOnly={readOnly} canEditState={canEditState} t={t} />)
			: <p className="muted">{t("comp.none")}</p>}
	</>;
}
