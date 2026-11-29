// Character sheet with play mode (HP, slots, resources, conditions, rests) and dice rolling.
import {Fragment, useEffect, useMemo, useRef, useState} from "react";
import {useApp} from "../lib/app.jsx";
import {FilterList, itemColumns, itemFilterDefs, itemRow} from "../components/FilterList.jsx";
import {useT} from "../i18n/index.js";
import {navigate} from "../lib/router.js";
import {useCharacter} from "../lib/character.js";
import {usePartyEvents} from "../lib/live.js";
import {Spinner, SourceBadge, DieIcon, Icon, PortraitPicker, IntField} from "../components/ui.jsx";
import {Entries} from "../components/Entries.jsx";
import {EntityView} from "../components/EntityView.jsx";
import {DetailsEditor} from "./Builder.jsx";
import {downloadFoundryActor} from "./Roster.jsx";
import {JournalTab} from "../components/Journal.jsx";
import {ABILITIES, SKILLS, fmtMod, entKey, profBonus, displayName} from "@shared/util.js";
import {d20Expr, cryptoRandInt} from "@shared/dice.js";
import {newItemId} from "@shared/engine/equipment.js";
import {moveEntry, removeEntries, setBagMark} from "@shared/engine/bags.js";
import {spellLevelLabel, isConcentration, isRitual, damageType} from "../lib/format.js";
import {newState} from "@shared/character.js";
import {hpSnapshot, noteHit, setConcentration} from "@shared/engine/concentration.js";
import {monsterAttacks, formExtras, plainEntry} from "@shared/engine/companions.js";
import {ConcentrationCheck} from "../components/ConcentrationCheck.jsx";
import {applyHpOp, parseCounterText} from "../lib/hp-input.js";
import {downloadSheetPdf} from "../lib/pdf-download.js";
import {OfficialSheetDialog} from "../components/OfficialSheetDialog.jsx";
import {ShopPanel} from "../components/Shop.jsx";
import {HpField} from "../components/HpField.jsx";
import {MoneyPanel} from "../components/Coins.jsx";
import {CompanionsTab, WildShapePanel, FormHpBox, useMonsterStat} from "../components/Companions.jsx";

const RESTS = {short: ["short", "short1"], long: ["short", "short1", "long"]};

function withState (char, fn) {
	const state = structuredClone(char.state || newState());
	fn(state);
	return {...char, state};
}

function HpBox ({char, sheet, setState, t}) {
	const st = char.state || newState();
	const max = sheet.hp.max;
	const cur = st.hp.current ?? max;
	const temp = st.hp.temp || 0;
	// One scale for both segments: the bar is as long as the larger of max HP and current plus temporary HP.
	const scale = Math.max(max, cur + temp) || 1;
	const pct = Math.max(0, Math.min(100, (cur / scale) * 100));
	const tempPct = Math.max(0, Math.min(100 - pct, (temp / scale) * 100));
	const setTemp = n => setState(s => {
		s.hp.temp = Math.max(0, Math.min(999, n));
	});
	return <div className="stat hp-box">
		<div className="label">{t("sheet.hp")}</div>
		<div className="hp-fields">
			<label className="hp-field">
				<span className="small muted">{t("sheet.hpCurrent")}</span>
				<span className="hp-field__row">
					{/* "-5" is damage: temporary HP first, then current HP. Temporary HP has its own field. */}
					<HpField value={cur} label={t("sheet.hpCurrent")} title={t("sheet.hpInputHelp")} onApply={op => setState(s => {
						const before = hpSnapshot(s);
						applyHpOp(s, max, op);
						// Damage while concentrating asks for a saving throw. A typed new value is a correction, not damage.
						if (op.kind === "damage") noteHit(s, {id: newItemId(), damage: op.n, before});
					})} />
					<span className="hp-max">/ {max}</span>
				</span>
			</label>
			<label className="hp-field">
				<span className="small muted">{t("sheet.tempHp")}</span>
				<IntField className="hp-temp" min={0} max={999} value={temp} aria-label={t("sheet.tempHp")} onCommit={setTemp} />
			</label>
		</div>
		<div className="hp-bar" role="img" aria-label={`${cur} / ${max}${temp ? `, +${temp} ${t("sheet.tempHpShort")}` : ""}`}><span className={pct <= 25 ? "crit" : pct <= 50 ? "low" : ""} style={{width: `${pct}%`}} />{temp ? <span className="hp-bar__temp" style={{width: `${tempPct}%`}} /> : null}</div>
		<div className="hp-legend small muted">{t("sheet.hpLegend")}</div>
	</div>;
}

/** Round markers. `variant` "orb" (spell slots) and "gem" (class resources) draw a full marker for an unused one and an empty ring for a used one. */
function Pips ({max, used, onSet, label, variant = ""}) {
	return <span className="pips" role="group" aria-label={label}>{Array.from({length: Math.min(max, 40)}, (_, i) => <button key={i} type="button" className={`pip${variant ? ` pip--${variant}` : ""}${i < used ? " used" : ""}`} aria-pressed={i < used} aria-label={`${label} ${i + 1}`} onClick={() => onSet(i < used ? i : i + 1)} />)}</span>;
}

/** A counter with markers for a few uses, and a meter with a typed change ("-5", "+3", "=10") for a large pool such as Lay on Hands. */
function Counter ({max, used, onSet, label, variant = "gem"}) {
	const [text, setText] = useState("");
	const [invalid, setInvalid] = useState(false);
	if (max <= 12) return <Pips max={max} used={used} onSet={onSet} label={label} variant={variant} />;
	const left = max - used;
	const commit = () => {
		const next = parseCounterText(text, left, max);
		if (next == null) return setInvalid(true);
		onSet(max - next);
		setText("");
		setInvalid(false);
	};
	return <span className="counter">
		<span className="meter" role="img" aria-label={`${left} / ${max}`}><span style={{width: `${(left / max) * 100}%`}} /></span>
		<button type="button" className="btn btn-xs" onClick={() => onSet(Math.min(max, used + 1))} aria-label={`${label} -1`}>{"−"}</button>
		<b>{left}</b> / {max}
		<button type="button" className="btn btn-xs" onClick={() => onSet(Math.max(0, used - 1))} aria-label={`${label} +1`}>+</button>
		<input type="text" autoComplete="off" spellCheck={false} className={`counter__input${invalid ? " invalid" : ""}`} value={text} placeholder="−5 +3" aria-label={`${label} change`} aria-invalid={invalid}
			onChange={e => {
				setText(e.target.value);
				setInvalid(false);
			}} onKeyDown={e => e.key === "Enter" && commit()} />
	</span>;
}

function AbilitiesPanel ({sheet, roll, t, modeOf}) {
	return <div className="panel"><div className="panel__body">
		<div className="ability-grid ability-grid--sheet">{ABILITIES.map(ab => <button type="button" key={ab} className="ability-box ability-box--btn"
			title={t("sheet.rollCheck")} onClick={e => roll({expression: d20Expr(sheet.mod[ab]), label: `${t(`ability.${ab}`)} check`, kind: "check", mode: modeOf(e)})}>
			<span className="abbr">{t(`ability.${ab}`)}</span>
			<span className="score">{fmtMod(sheet.mod[ab])}</span>
			<span className="small muted">{sheet.scores[ab]}</span>
		</button>)}</div>
		<h4 className="section-title">{t("sheet.saves")}</h4>
		<ul className="list-plain roll-list">{ABILITIES.map(ab => <li key={ab}><button type="button" className="roll-row" onClick={e => roll({expression: d20Expr(sheet.saves[ab].total), label: `${t(`ability.${ab}`)} save`, kind: "save", mode: modeOf(e)})}>
			<span className={`prof-dot${sheet.saves[ab].prof ? " on" : ""}`} />
			<span className="grow">{t(`ability.${ab}`)}</span>
			<span className="roll-value">{fmtMod(sheet.saves[ab].total)}</span>
		</button></li>)}</ul>
		<h4 className="section-title">{t("sheet.skills")}</h4>
		<ul className="list-plain roll-list">{Object.entries(sheet.skills).map(([sk, v]) => <li key={sk}><button type="button" className="roll-row" onClick={e => roll({expression: d20Expr(v.total), label: t(`skill.${sk}`, {fallback: displayName(sk)}), kind: "check", mode: modeOf(e)})}>
			<span className={`prof-dot${v.prof === 2 ? " exp" : v.prof ? " on" : ""}`} title={v.prof === 2 ? "Expertise" : v.prof ? "Proficient" : ""} />
			<span className="grow">{t(`skill.${sk}`, {fallback: displayName(sk)})} <span className="small muted">({t(`abilityShort.${SKILLS[sk]}`)})</span></span>
			<span className="roll-value">{fmtMod(v.total)}</span>
		</button></li>)}</ul>
		<h4 className="section-title">{t("sheet.passives")}</h4>
		<p className="small">{["perception", "investigation", "insight"].map(p => `${t(`sheet.passive.${p}`)} ${sheet.passives[p]}`).join(" · ")}</p>
		{Object.keys(sheet.senses).length ? <p className="small"><b>{t("sheet.senses")}:</b> {Object.entries(sheet.senses).map(([k, v]) => `${displayName(k)} ${v} ft.`).join(", ")}</p> : null}
		{sheet.resist.length ? <p className="small"><b>{t("sheet.resistances")}:</b> {sheet.resist.map(displayName).join(", ")}</p> : null}
		{sheet.immune.length || sheet.conditionImmune.length ? <p className="small"><b>{t("sheet.immunities")}:</b> {[...sheet.immune, ...sheet.conditionImmune].map(displayName).join(", ")}</p> : null}
		<h4 className="section-title">{t("sheet.proficiencies")}</h4>
		<p className="small"><b>{t("sheet.armor")}:</b> {sheet.proficiencies.armor.map(displayName).join(", ") || "—"}<br />
			<b>{t("sheet.weapons")}:</b> {[...sheet.proficiencies.weapons, ...sheet.proficiencies.weaponNames].map(displayName).join(", ") || "—"}<br />
			<b>{t("sheet.tools")}:</b> {sheet.proficiencies.tools.map(displayName).join(", ") || "—"}<br />
			<b>{t("sheet.languages")}:</b> {sheet.proficiencies.languages.map(displayName).join(", ") || "—"}</p>
	</div></div>;
}

/** The computed parts of the unarmed strike, as text lines for the details popover. */
function unarmedLines (a, sheet, t) {
	const ability = t(`abilityShort.${a.ability}`);
	const mod = fmtMod(sheet.mod[a.ability]);
	const other = a.toHit - sheet.mod[a.ability] - sheet.pb;
	const die = /^\d+d\d+/.exec(a.damage)?.[0];
	return [
		t("sheet.unarmed.toHit", {total: fmtMod(a.toHit), ability, mod, pb: fmtMod(sheet.pb)}) + (other ? ` ${t("sheet.unarmed.other", {bonus: fmtMod(other)})}` : ""),
		t("sheet.unarmed.damage", {damage: a.damage, base: die || "1", ability, mod}),
	];
}

/** The rows of a Wild Shape form, in the columns of the own attacks: its attacks, then what else it can do. */
function FormRows ({form, name, roll, t, modeOf}) {
	const {setPopover} = useApp();
	const attacks = monsterAttacks(form);
	const open = (title, entries) => setPopover({kind: "feature", entity: {name: title, entries}});
	const title = (label, entries) => <button type="button" className="plain-btn attack-name" title={t("common.details")} onClick={() => open(label, entries)}><b>{label}</b> <span className="small muted">ⓘ</span></button>;
	return <>
		<tr className="attacks__group"><th colSpan={5}>{t("comp.ws.attacksOf", {name})}</th></tr>
		{attacks.map((a, i) => <tr key={`attack${a.name}${i}`}>
			<td>{title(a.name, form.actions.find(x => x.name === a.name)?.entries || [])}</td>
			<td><button className="rollable" onClick={e => roll({expression: d20Expr(a.toHit), label: `${name}: ${a.name} attack`, kind: "attack", mode: modeOf(e)})}>{fmtMod(a.toHit)}</button></td>
			<td>{a.damage.length ? a.damage.map((d, j) => <span key={j}>{j ? " + " : ""}<button className="rollable" onClick={() => roll({expression: d.expr, label: `${name}: ${a.name} damage`, kind: "damage"})}>{d.expr}</button> <span className="small muted">{d.type ? damageType(d.type) : ""}</span></span>) : "—"}</td>
			<td className="small muted nowrap">{a.reach ? `${a.reach} ft.` : "—"}</td>
			<td />
		</tr>)}
		{formExtras(form, attacks).map((x, i) => <tr key={`extra${x.name}${i}`}>
			<td>{title(x.name, x.entries)}{x.kind === "action" ? null : <div><span className="pill">{t(`comp.ws.kind.${x.kind}`)}</span></div>}</td>
			<td colSpan={4} className="small muted attacks__text">{plainEntry(x.entries)}</td>
		</tr>)}
		<tr className="attacks__group"><th colSpan={5}>{t("comp.ws.ownAttacks")}</th></tr>
	</>;
}

function AttacksPanel ({sheet, roll, t, modeOf, idx, features, form = null, formName = ""}) {
	const {setPopover} = useApp();
	const itemOf = a => (a.ref ? idx.items.get(a.ref) || idx.baseitems.get(a.ref) : null);
	// A weapon opens its item details. The unarmed strike is no item, so it opens how its numbers add up.
	const showDetails = a => {
		const item = itemOf(a);
		if (item) return setPopover({kind: "item", entity: item});
		if (a.unarmed) return setPopover({kind: "feature", entity: {name: a.name, entries: unarmedLines(a, sheet, t)}});
		const feature = features?.find(f => f.name === a.name);
		if (feature) setPopover({kind: "feature", entity: feature});
	};
	return <div className="panel">
		<div className="panel__head"><h3 className="panel__title">{t("sheet.attacks")}</h3><span className="small muted">{t("sheet.attacksPerAction", {n: sheet.attacksPerAction})}</span></div>
		<div className="panel__body"><table className="table"><thead><tr><th /><th>{t("sheet.toHit")}</th><th>{t("sheet.damage")}</th><th>{t("sheet.range")}</th><th /></tr></thead><tbody>
			{form ? <FormRows form={form} name={formName} roll={roll} t={t} modeOf={modeOf} /> : null}
			{sheet.attacks.map(a => <tr key={a.id} className={form ? "attacks__own" : undefined}>
				<td>{a.unarmed || itemOf(a) || features?.some(f => f.name === a.name) ? <button type="button" className="plain-btn attack-name" title={t("common.details")} onClick={() => showDetails(a)}><b>{a.name}</b> <span className="small muted">ⓘ</span></button> : <b>{a.name}</b>}{a.mastery.length ? <span className="small muted"> · {a.mastery.join(", ")}</span> : null}{!a.proficient ? <span className="small" style={{color: "var(--c-danger)"}}> (not proficient)</span> : null}</td>
				<td><button className="rollable" onClick={e => roll({expression: d20Expr(a.toHit), label: `${a.name} attack`, kind: "attack", mode: modeOf(e)})}>{fmtMod(a.toHit)}</button></td>
				<td>{a.damage ? <button className="rollable" onClick={() => roll({expression: a.damage, label: `${a.name} damage`, kind: "damage"})}>{a.damage}</button> : "—"} <span className="small muted">{damageType(a.damageType)}</span>
					{a.versatile ? <> / <button className="rollable" onClick={() => roll({expression: a.versatile, label: `${a.name} damage (two-handed)`, kind: "damage"})}>{a.versatile}</button></> : null}
					{a.thrownDamage ? <> / <button className="rollable" title={t("sheet.thrown")} onClick={() => roll({expression: a.thrownDamage, label: `${a.name} damage (thrown)`, kind: "damage"})}>{a.thrownDamage}</button> <span className="small muted">{t("sheet.thrown")}</span></> : null}</td>
				<td className="small muted nowrap">{a.range ? `${a.range} ft.` : "—"}</td>
					<td className="small muted">{a.duelingApplies ? "+2 Dueling" : ""}</td>
			</tr>)}
		</tbody></table></div>
	</div>;
}

function ResourcesPanel ({char, sheet, setState, t, features}) {
	const {setPopover} = useApp();
	const used = char.state?.resourcesUsed || {};
	if (!sheet.resources.length) return null;
	return <div className="panel"><div className="panel__head"><h3 className="panel__title">{t("sheet.resources")}</h3></div>
		<div className="panel__body"><ul className="list-plain">{sheet.resources.map(r => {
			// The resource name opens the feature it comes from. The label can differ ("Lay on Hands (pool)"), so the origin counts too.
			const feature = features?.find(f => f.name === r.name) || features?.find(f => f.name === r.origin?.name);
			return <li key={r.id}>
			<span className="grow">{feature ? <button type="button" className="plain-btn attack-name" title={t("common.details")} onClick={() => setPopover({kind: "feature", entity: feature})}><b>{r.name}</b> <span className="small muted">ⓘ</span></button> : <b>{r.name}</b>} <span className="small muted">({t(`sheet.recharge.${r.recharge}`)})</span></span>
			{r.unlimited ? <span className="small">{t("sheet.unlimited")}</span> : <Counter max={r.max} used={Math.min(r.max, used[r.id] || 0)} label={r.name} onSet={n => setState(s => {
				s.resourcesUsed[r.id] = n;
			})} />}
		</li>;
		})}</ul></div>
	</div>;
}

function ConditionsPanel ({char, sheet, setState, t, idx}) {
	const st = char.state || newState();
	const conds = useMemo(() => [...idx.conditions.values()].filter(c => (char.ruleset === "2024" ? c.source === "XPHB" : c.source === "PHB")).sort((a, b) => a.name.localeCompare(b.name)), [idx, char.ruleset]);
	const {setPopover} = useApp();
	return <div className="panel"><div className="panel__head"><h3 className="panel__title">{t("sheet.conditions")}</h3></div>
		<div className="panel__body">
			<div className="chips">{conds.filter(c => c.name !== "Exhaustion").map(c => {
				const k = entKey(c.name, c.source);
				const on = st.conditions.includes(k);
				return <span key={k} className="row" style={{gap: 0}}>
					<button className={`chip${on ? " on" : ""}`} onClick={() => setState(s => {
						s.conditions = on ? s.conditions.filter(x => x !== k) : [...s.conditions, k];
					})}>{c.name}</button>
					{on ? <button className="plain-btn" aria-label={`${t("common.details")}: ${c.name}`} onClick={() => setPopover({kind: "condition", entity: c})}>{"ⓘ"}</button> : null}
				</span>;
			})}</div>
			<div className="row mt">
				<label className="row small">{t("sheet.exhaustion")} <IntField min={0} max={6} value={st.exhaustion} onCommit={n => setState(s => {
					s.exhaustion = n;
				})} /></label>
				{st.concentration ? <span className="small">{t("sheet.concentration")}: <b>{idx.spells.get(st.concentration)?.name || st.concentration}</b> <button className="btn btn-xs" onClick={() => setState(s => {
					setConcentration(s, null);
				})}>{"✕"}</button></span> : null}
			</div>
			{sheet.exhaustion ? <p className="small muted">{char.ruleset === "2024" ? `−${2 * sheet.exhaustion} to d20 tests, speed −${5 * sheet.exhaustion} ft. (already applied)` : "See the exhaustion table for effects (speed and HP already applied)."}</p> : null}
		</div>
	</div>;
}

/**
 * The properties of a spell, each in its own fixed place: C concentration, R ritual, M material. Only C is a
 * button: it starts or ends the concentration on this spell. R and M are marks.
 */
function SpellProps ({sp, concentrating, onConcentrate, t}) {
	const empty = <span className="spell-prop spell-prop--none" aria-hidden="true" />;
	return <span className="spell-props">
		{isConcentration(sp)
			? <button type="button" className={`spell-prop spell-prop--c${concentrating ? " on" : ""}`} aria-pressed={concentrating} aria-label={t("sheet.concentrateOn", {name: sp.name})}
				title={t(concentrating ? "sheet.concentrationStop" : "sheet.concentrationStart")} onClick={onConcentrate}>C</button>
			: empty}
		{isRitual(sp) ? <span className="spell-prop spell-prop--r" title={t("sheet.ritual")}>R</span> : empty}
		{sp.components?.m ? <span className="spell-prop spell-prop--m" title={t("sheet.material")}>M</span> : empty}
	</span>;
}

/** One table of spells with groups (cantrips, levels, ...), so that the columns line up across the groups. */
function SpellTable ({groups, concentration, onShow, onConcentrate, roll, t, idx}) {
	const shown = groups.map(g => ({...g, rows: g.rows.map(r => ({...r, sp: idx.spells.get(r.key)})).filter(r => r.sp)})).filter(g => g.rows.length);
	if (!shown.length) return null;
	const notes = shown.some(g => g.rows.some(r => r.note));
	const rolls = shown.some(g => g.rows.some(r => r.sp.spellAttack?.length && r.ability));
	const columns = 3 + (notes ? 1 : 0) + (rolls ? 1 : 0);
	return <table className="table spell-table">
		<thead><tr><th>{t("sheet.spellName")}</th><th>{t("sheet.spellProps")}</th>{notes ? <th>{t("sheet.spellNote")}</th> : null}{rolls ? <th>{t("sheet.spellRoll")}</th> : null}<th>{t("filter.source")}</th></tr></thead>
		{shown.map(g => <tbody key={g.id}>
			{g.label ? <tr className="spell-table__group"><th colSpan={columns} scope="rowgroup">{g.label}</th></tr> : null}
			{g.rows.map(r => <tr key={r.id || r.key} className={concentration === r.key ? "spell-table__on" : ""}>
				<td className="spell-table__name"><button type="button" className="rd__ref" onClick={() => onShow(r.sp)}>{r.sp.name}</button></td>
				<td><SpellProps sp={r.sp} concentrating={concentration === r.key} onConcentrate={() => onConcentrate(r.key)} t={t} /></td>
				{notes ? <td className="small muted">{r.note || ""}</td> : null}
				{rolls ? <td>{r.sp.spellAttack?.length && r.ability ? <button type="button" className="btn btn-xs" aria-label={t("sheet.spellAttackRoll", {name: r.sp.name})} onClick={() => roll({expression: d20Expr(r.ability.attack), label: `${r.sp.name} (spell attack)`, kind: "attack"})}>{fmtMod(r.ability.attack)}</button> : null}</td> : null}
				<td><SourceBadge source={r.sp.source} /></td>
			</tr>)}
		</tbody>)}
	</table>;
}

function SpellsTab ({char, sheet, result, setState, roll, t, idx}) {
	const {setPopover} = useApp();
	const sc = sheet.spellcasting;
	const st = char.state || newState();
	const pools = Object.fromEntries(result.pools.map(p => [p.id, p]));
	const table = {
		concentration: st.concentration,
		onShow: sp => setPopover({kind: "spell", entity: sp}),
		onConcentrate: key => setState(s => {
			setConcentration(s, s.concentration === key ? null : key);
		}),
		roll, t, idx,
	};
	if (!sc.classes.length && !sc.other.length) return <p className="muted">{t("builder.spellsNone")}</p>;
	return <>
		{st.concentration ? <div className="alert alert-info concentration-banner" data-testid="concentration-banner" role="status">
			<span className="grow">{t("sheet.concentratingOn")} <b>{idx.spells.get(st.concentration)?.name || st.concentration}</b></span>
			<button type="button" className="btn btn-xs" onClick={() => setState(s => {
				setConcentration(s, null);
			})}>{t("sheet.concentrationEnd")}</button>
		</div> : null}
		<p className="small muted">{t("sheet.spellLegend")}</p>
		{sc.slots.some(n => n) ? <div className="panel"><div className="panel__head"><h3 className="panel__title">{t("sheet.slots")}</h3></div><div className="panel__body"><ul className="list-plain">
			{sc.slots.map((n, i) => (n ? <li key={i}><span className="grow">{spellLevelLabel(i + 1)}</span><Pips variant="orb" max={n} used={Math.min(n, st.slotsUsed[i] || 0)} label={`${spellLevelLabel(i + 1)} slots`} onSet={v => setState(s => {
				s.slotsUsed[i] = v;
			})} /></li> : null))}
		</ul></div></div> : null}
		{sc.pact ? <div className="panel"><div className="panel__body row"><span className="grow">{t("sheet.pactSlots", {level: sc.pact.level})}</span><Pips variant="orb" max={sc.pact.count} used={Math.min(sc.pact.count, st.pactUsed || 0)} label="pact" onSet={v => setState(s => {
			s.pactUsed = v;
		})} /></div></div> : null}
		{sc.classes.map(b => {
			const cantrips = pools[`spells:${b.classKey}:cantrips`]?.value || [];
			const prepared = pools[`spells:${b.classKey}:prepared`]?.value || pools[`spells:${b.classKey}:known`]?.value || [];
			const book = pools[`spells:${b.classKey}:book`]?.value || [];
			const byLevel = new Map();
			for (const k of prepared) {
				const sp = idx.spells.get(k);
				if (sp) byLevel.set(sp.level, [...(byLevel.get(sp.level) || []), k]);
			}
			const rows = (keys, note) => keys.map(key => ({key, ability: b, note}));
			const groups = [
				{id: "cantrips", label: t("sheet.cantrips"), rows: rows(cantrips)},
				...[...byLevel].sort((a, c) => a[0] - c[0]).map(([level, keys]) => ({id: `level${level}`, label: spellLevelLabel(level), rows: rows(keys)})),
				{id: "always", label: t("sheet.alwaysPrepared"), rows: rows(b.alwaysPrepared)},
				{id: "bonus", label: t("sheet.bonusSpells"), rows: rows(b.bonusKnown || [], "bonus")},
			];
			return <div key={b.classKey} className="panel">
				<div className="panel__head"><h3 className="panel__title">{b.className}</h3>
					<span className="small">{t("sheet.spellDc")} <b>{b.dc}</b> · {t("sheet.spellAttack")} <button className="rollable" onClick={() => roll({expression: d20Expr(b.attack), label: `${b.className} spell attack`, kind: "attack"})}><b>{fmtMod(b.attack)}</b></button> · {b.ability.toUpperCase()}</span>
				</div>
				<div className="panel__body">
					<SpellTable groups={groups} {...table} />
					{book.length ? <p className="small muted">{t("pool.spellbook", {cls: b.className})}: {book.length}</p> : null}
				</div>
			</div>;
		})}
		{sc.other.length ? <div className="panel"><div className="panel__head"><h3 className="panel__title">{t("sheet.otherSpells")}</h3></div><div className="panel__body">
			<SpellTable groups={[{id: "other", label: "", rows: sc.other.map(g => ({id: `${g.key}${g.kind}`, key: g.key, ability: g, note: g.uses?.will ? "at will" : g.uses?.per ? `${g.uses.count}/${g.uses.per === "rest" ? "rest" : "day"}` : g.kind}))}]} {...table} />
		</div></div> : null}
	</>;
}

function FeaturesTab ({result, t}) {
	const wrap = useRef(null);
	const groups = useMemo(() => {
		const out = new Map();
		for (const f of result.features) {
			if (f.hiddenInList) continue;
			const o = f.origin || {};
			const label = o.type === "class" ? o.name : o.type === "subclass" ? o.name : o.type === "species" ? `${t("origin.species")}: ${o.name}` : o.type === "background" ? `${t("origin.background")}: ${o.name}` : o.type === "feat" ? "Feats" : o.type === "optionalfeature" ? (o.pool || "Options") : "Other";
			if (!out.has(label)) out.set(label, []);
			out.get(label).push(f);
		}
		return [...out.entries()];
	}, [result, t]);
	// Open or close every feature on the page, or only the ones in one category.
		const setOpen = (open, root) => root?.querySelectorAll("details.feature").forEach(d => {
			d.open = open;
		});
		return <div ref={wrap}>
			<div className="row small feature-tools" role="group" aria-label={t("sheet.features")}>
				<button type="button" className="btn btn-sm" onClick={() => setOpen(true, wrap.current)}>{"▾ "}{t("sheet.expandAll")}</button>
				<button type="button" className="btn btn-sm" onClick={() => setOpen(false, wrap.current)}>{"▸ "}{t("sheet.collapseAll")}</button>
			</div>
			{groups.map(([label, fs]) => <div key={label} className="panel">
		<div className="panel__head"><h3 className="panel__title">{label}</h3><span className="grow" />
				<button type="button" className="plain-btn small" aria-label={`${t("sheet.expandCategory")}: ${label}`} onClick={e => setOpen(true, e.currentTarget.closest(".panel"))}>{"▾"}</button>
				<button type="button" className="plain-btn small" aria-label={`${t("sheet.collapseCategory")}: ${label}`} onClick={e => setOpen(false, e.currentTarget.closest(".panel"))}>{"▸"}</button></div>
		<div className="panel__body">{fs.map((f, i) => <details key={`${f.name}${i}`} className="feature">
			<summary><span className="name">{f.name}</span>{f.origin?.level ? <span className="small muted">{t("common.level")} {f.origin.level}</span> : null}<SourceBadge source={f.source} /></summary>
			<div className="body"><Entries entries={f.entries} ctx={{label: f.name}} /></div>
		</details>)}</div>
	</div>)}
		</div>;
}

/** A symbol that toggles on a click: filled when on, outlined when off. The label is the tooltip and the accessible name. */
function SymbolToggle ({icon, on, disabled, label, onToggle}) {
	return <button type="button" className={`symbol-toggle${on ? " on" : ""}`} aria-pressed={on} aria-label={label} title={label} disabled={disabled} onClick={onToggle}>
		<Icon name={icon} size={20} />
	</button>;
}

function InventoryTab ({char, sheet, update, readOnly, t, idx}) {
	const {setPopover} = useApp();
	const [custom, setCustom] = useState("");
	// The "Add item" list sits above the inventory, so new rows below do not move it.
	const [adding, setAdding] = useState(false);
	const [variant, setVariant] = useState({v: "", base: ""});
	const inv = char.inventory || [];
	const setInv = next => update({...char, inventory: next});
	// All bags start open.
	const [closedBags, setClosedBags] = useState(() => new Set());
	const setBagOpen = (id, open) => setClosedBags(before => {
		const next = new Set(before);
		if (open) next.delete(id);
		else next.add(id);
		return next;
	});
	// Bags with the same name get a number, so that the lists can tell them apart.
	const bags = sheet.inventory.filter(it => it.bag);
	const bagNames = new Map(bags.map(bag => {
		const same = bags.filter(b => b.name === bag.name);
		return [bag.id, same.length > 1 ? `${bag.name} (${same.indexOf(bag) + 1})` : bag.name];
	}));
	const itemRowOf = it => {
		const entry = inv.find(e => e.id === it.id);
		const name = bagNames.get(it.id) || it.name;
		const open = it.bag && !closedBags.has(it.id);
		return <tr key={it.id} className={it.bag ? "inv-row--bag" : it.container ? "inv-row--inside" : undefined}>
			<td><SymbolToggle icon="shield" on={!!it.equipped} disabled={readOnly} label={t("sheet.equipped")} onToggle={() => setInv(inv.map(x => (x.id === it.id ? {...x, equipped: !x.equipped} : x)))} /></td>
			<td>{it.reqAttune ? <SymbolToggle icon="attune" on={!!it.attuned} disabled={readOnly} label={t("sheet.attuned")} onToggle={() => setInv(inv.map(x => (x.id === it.id ? {...x, attuned: !x.attuned} : x)))} /> : null}</td>
			<td className="inv-cell"><div className="inv-item">
				<div className="inv-item__main">
					{it.bag ? <button type="button" className="plain-btn inv-item__fold" aria-expanded={open} aria-label={t(open ? "sheet.bagClose" : "sheet.bagOpen", {name})} onClick={() => setBagOpen(it.id, !open)}>{open ? "▾" : "▸"}</button> : null}
					<button className="rd__ref" onClick={() => setPopover({kind: "item", entity: idx.items.get(entry?.ref) || idx.baseitems.get(entry?.ref) || {name: it.name, source: it.source, entries: it.entries}})}>{name}</button> <SourceBadge source={it.source} />
					{!readOnly && (it.custom || (it.bag && !it.dataBag)) ? <> <button type="button" className="inv-item__mark" aria-pressed={it.bag} aria-label={t("sheet.useAsBag", {name})} title={t("sheet.useAsBag", {name})} onClick={() => setInv(setBagMark(inv, it.id, !it.bag))}><Icon name="bag" size={13} />{t("sheet.bag")}</button></> : null}
					{it.bag ? <div className="small muted inv-item__info">{t(it.weightless ? "sheet.bagWeightless" : "sheet.bagContents", {count: sheet.inventory.filter(x => x.container === it.id).length, weight: it.contentWeight})}</div> : null}
				</div>
				{!readOnly && !it.bag && bags.length ? <select className="inv-item__move" aria-label={t("sheet.bagOf", {name: it.name})} value={it.container || ""} onChange={e => {
					setInv(moveEntry(inv, it.id, e.target.value));
					if (e.target.value) setBagOpen(e.target.value, true);
				}}>
					<option value="">{t("sheet.noBag")}</option>
					{bags.map(b => <option key={b.id} value={b.id}>{t("sheet.inBag", {name: bagNames.get(b.id)})}</option>)}
				</select> : null}
			</div></td>
			<td><IntField className="inv-qty" min={0} max={99999} disabled={readOnly} value={it.qty} onCommit={n => setInv(inv.map(x => (x.id === it.id ? {...x, qty: n} : x)))} aria-label={t("sheet.qtyOf", {name: it.name})} /></td>
			<td>{readOnly ? null : <button className="plain-btn" aria-label={t("common.remove")} title={it.bag ? t("sheet.removeBag") : t("common.remove")} onClick={() => setInv(removeEntries(inv, [it.id]))}>{"✕"}</button>}</td>
		</tr>;
	};
	// A bag shows its contents below it while it is open.
	const bagRowsOf = bag => {
		if (closedBags.has(bag.id)) return null;
		const contents = sheet.inventory.filter(it => it.container === bag.id);
		return contents.length ? contents.map(itemRowOf) : <tr className="inv-row--inside"><td /><td /><td className="inv-cell" colSpan={3}><div className="inv-item small muted">{t("sheet.bagEmpty")}</div></td></tr>;
	};
	const allItems = useMemo(() => {
		const list = [];
		for (const it of idx.baseitems.values()) if (!(char.ruleset === "2024" && it.edition === "classic") && !(char.ruleset === "2014" && it.edition === "one")) list.push(it);
		for (const it of idx.items.values()) list.push(it);
		return list;
	}, [idx, char.ruleset]);
	const itemRows = useMemo(() => allItems.map(it => itemRow(it, entKey(it.name, it.source))), [allItems]);
	const itemFilters = useMemo(() => itemFilterDefs(itemRows, t), [itemRows, t]);
	const [added, setAdded] = useState(null);
	const variants = useMemo(() => [...idx.magicvariants.values()].filter(v => !v.edition || (char.ruleset === "2024" ? v.edition === "one" : v.edition !== "one")).sort((a, b) => a.name.localeCompare(b.name)), [idx, char.ruleset]);
	return <>
		{readOnly ? null : <div className="panel"><div className="panel__head"><h3 className="panel__title">{t("sheet.addItem")}</h3><span className="grow" /><button type="button" className="btn btn-sm" aria-expanded={adding} onClick={() => setAdding(!adding)}>{adding ? t("common.close") : `+ ${t("sheet.addItem")}`}</button></div>{adding ? <div className="panel__body">
			<FilterList rows={itemRows} columns={itemColumns(t)} filters={itemFilters}
				onShow={r => setPopover(r.entity)}
				renderDetail={r => <EntityView kind="item" entity={r.entity.entity} />}
				header={added ? <span className="small text-success" role="status">{t("sheet.itemAdded", {name: added})}</span> : null}
				action={{
					label: () => `+ ${t("common.add")}`,
					onClick: r => {
						setInv([...inv, {id: newItemId(), ref: r.key, qty: 1, equipped: false, attuned: false}]);
						setAdded(r.name);
					},
				}} />
			<div className="row mt">
				<select value={variant.v} onChange={e => setVariant({...variant, v: e.target.value})} aria-label={t("sheet.magicVariant")}>
					<option value="">{t("sheet.magicVariant")}</option>
					{variants.map(v => <option key={entKey(v.name, v.inherits?.source || v.source || "DMG")} value={entKey(v.name, v.inherits?.source || v.source || "DMG")}>{v.name}</option>)}
				</select>
				<select value={variant.base} onChange={e => setVariant({...variant, base: e.target.value})} aria-label="Base item">
					<option value="">Base item</option>
					{allItems.filter(i => idx.baseitems.has(entKey(i.name, i.source)) && (i.weapon || i.armor || i.ac)).map(i => <option key={entKey(i.name, i.source)} value={entKey(i.name, i.source)}>{i.name} ({i.source})</option>)}
				</select>
				<button className="btn btn-sm" disabled={!variant.v || !variant.base} onClick={() => {
					setInv([...inv, {id: newItemId(), variant: variant.v, base: variant.base, qty: 1, equipped: false, attuned: false}]);
					setVariant({v: "", base: ""});
				}}>{t("common.add")}</button>
			</div>
			<form className="row mt" onSubmit={e => {
				e.preventDefault();
				if (!custom.trim()) return;
				setInv([...inv, {id: newItemId(), custom: {name: custom.trim().slice(0, 80)}, qty: 1, equipped: false, attuned: false}]);
				setCustom("");
			}}><input type="text" maxLength={80} placeholder={t("sheet.customItem")} value={custom} onChange={e => setCustom(e.target.value)} /><button className="btn btn-sm">{t("common.add")}</button></form>
		</div> : null}</div>}
		<div className="panel"><div className="panel__body">
			<table className="table inv-table"><thead><tr>
				<th><span className="inv-th-text">{t("sheet.equipped")}</span><span className="inv-th-icon"><Icon name="shield" size={15} /></span></th>
				<th><span className="inv-th-text">{t("sheet.attuned")}</span><span className="inv-th-icon"><Icon name="attune" size={15} /></span></th>
				<th className="inv-cell">Item</th><th>Qty</th><th /></tr></thead><tbody>
				{sheet.inventory.filter(it => !it.container).map(it => <Fragment key={it.id}>{itemRowOf(it)}{it.bag ? bagRowsOf(it) : null}</Fragment>)}
			</tbody></table>
			<p className="small muted">{t("sheet.carry", {weight: sheet.carry.weight, capacity: sheet.carry.capacity})} · {t("sheet.attuned")}: {sheet.attunement.count}/3</p>
		</div></div>
	</>;
}

const MOD_TARGETS = ["ac", "hp", "initiative", "speed", "attack", "damage", "spellDc", "spellAttack", "check", "save", "passive.perception", ...ABILITIES.map(a => `save.${a}`), ...ABILITIES.map(a => `ability.${a}`), ...Object.keys(SKILLS).map(s => `skill.${s}`)];

function SettingsTab ({char, sheet, update, t}) {
	const mods = char.customModifiers || [];
	const res = char.customResources || [];
	const [m, setM] = useState({target: "ac", value: 1, note: ""});
	const [r, setR] = useState({name: "", max: 1, recharge: "long"});
	return <>
		<div className="panel"><div className="panel__head"><h3 className="panel__title">{t("sheet.modifiers")}</h3></div><div className="panel__body">
			<p className="small muted">{t("sheet.modifiersHint")}</p>
			<ul className="list-plain">{mods.map(x => <li key={x.id}><span className="grow">{x.target} {fmtMod(x.value)} {x.note ? <span className="muted">({x.note})</span> : null}</span><button className="plain-btn" aria-label={`${t("common.remove")}: ${x.target} ${fmtMod(x.value)}`} onClick={() => update({...char, customModifiers: mods.filter(y => y.id !== x.id)})}>{"✕"}</button></li>)}</ul>
			<form className="row mt" onSubmit={e => {
				e.preventDefault();
				update({...char, customModifiers: [...mods, {id: newItemId(), target: m.target, value: Math.max(-99, Math.min(99, Math.trunc(Number(m.value) || 0))), note: m.note.slice(0, 500) || null}]});
				setM({...m, note: ""});
			}}>
				<select aria-label={t("sheet.modTarget")} value={m.target} onChange={e => setM({...m, target: e.target.value})}>{MOD_TARGETS.map(x => <option key={x} value={x}>{x}</option>)}</select>
				<input type="number" aria-label={t("sheet.modValue")} min={-99} max={99} value={m.value} onChange={e => setM({...m, value: e.target.value})} />
				<input type="text" aria-label={t("sheet.modReason")} placeholder={t("sheet.modReason")} maxLength={200} value={m.note} onChange={e => setM({...m, note: e.target.value})} />
				<button className="btn btn-sm">{t("common.add")}</button>
			</form>
		</div></div>
		<div className="panel"><div className="panel__head"><h3 className="panel__title">{t("sheet.customResources")}</h3></div><div className="panel__body">
			<ul className="list-plain">{res.map(x => <li key={x.id}><span className="grow">{x.name} ({x.max}, {t(`sheet.recharge.${x.recharge}`)})</span><button className="plain-btn" aria-label={`${t("common.remove")}: ${x.name}`} onClick={() => update({...char, customResources: res.filter(y => y.id !== x.id)})}>{"✕"}</button></li>)}</ul>
			<form className="row mt" onSubmit={e => {
				e.preventDefault();
				if (!r.name.trim()) return;
				update({...char, customResources: [...res, {id: newItemId(), name: r.name.trim().slice(0, 80), max: Math.max(1, Math.min(999, Math.trunc(Number(r.max) || 1))), recharge: r.recharge}]});
				setR({...r, name: ""});
			}}>
				<input type="text" aria-label={t("sheet.resName")} placeholder={t("sheet.resName")} maxLength={80} value={r.name} onChange={e => setR({...r, name: e.target.value})} />
				<input type="number" aria-label={t("sheet.resMax")} min={1} max={999} value={r.max} onChange={e => setR({...r, max: e.target.value})} />
				<select aria-label={t("sheet.resRecharge")} value={r.recharge} onChange={e => setR({...r, recharge: e.target.value})}>{["short", "long", "short1", "none"].map(x => <option key={x} value={x}>{t(`sheet.recharge.${x}`)}</option>)}</select>
				<button className="btn btn-sm">{t("common.add")}</button>
			</form>
		</div></div>
		<div className="panel"><div className="panel__head"><h3 className="panel__title">{t("sheet.hpLevels")}</h3></div><div className="panel__body">
			<table className="table"><tbody>{sheet.hp.levels.map((l, i) => <tr key={i}>
				<td>{t("common.level")} {l.level}</td>
				<td>d{l.faces}</td>
				<td>{i === 0 ? l.value : <select value={char.levels[i]?.hp ?? ""} onChange={e => {
					const levels = char.levels.map((x, j) => (j === i ? {...x, hp: e.target.value ? Number(e.target.value) : null} : x));
					update({...char, levels});
				}}>
					<option value="">{t("sheet.average")} ({Math.floor(l.faces / 2) + 1})</option>
					{Array.from({length: l.faces}, (_, n) => <option key={n + 1} value={n + 1}>{n + 1}</option>)}
				</select>}</td>
				<td>{i > 0 ? <button className="btn btn-xs" onClick={() => {
					const levels = char.levels.map((x, j) => (j === i ? {...x, hp: cryptoRandInt(l.faces)} : x));
					update({...char, levels});
				}}><DieIcon /> {t("sheet.rollHp")}</button> : null}</td>
			</tr>)}</tbody></table>
		</div></div>
	</>;
}

export function SheetPage ({id}) {
	const t = useT();
	const {idx, roll: rollRaw, setRollTarget, pushRoll, toast} = useApp();
	const C = useCharacter(id);
	const [tab, setTab] = useState("main");
	const [official, setOfficial] = useState(false);
	// Advantage/disadvantage without modifier keys (touch screens); Shift/Ctrl still work with a mouse.
	const [rollMode, setRollMode] = useState("normal");
	// The stat block of the active Wild Shape form (AC and speed on the sheet follow the form).
	const formStat = useMonsterStat(C.char?.state?.wildShape?.form || null).stat;

	useEffect(() => {
		if (!C.doc) return undefined;
		setRollTarget({partyId: C.doc.partyId || null, partyName: C.party?.name, characterId: C.doc.access === "owner" ? C.doc.id : null, characterName: C.doc.data.name});
		return () => setRollTarget(null);
	}, [C.doc?.id, C.doc?.partyId, C.party?.name, C.doc?.data?.name, setRollTarget]);

	usePartyEvents(C.doc?.partyId, {
		roll: e => pushRoll(e),
		character: e => {
			if (e.id === id && e.version > (C.doc?.version || 0) && !C.saving) C.reload();
		},
	});

	if (C.error) return <div className="alert alert-danger">{C.error}</div>;
	if (!C.char || !C.result) return <Spinner label={t("common.loading")} />;
	const {char, result} = C;
	const sheet = result.sheet;
	const readOnly = C.readOnly;
	const setState = fn => {
		if (!C.canEditState) return;
		C.update(withState(char, fn), {kind: "state"});
	};
	const update = next => !readOnly && C.update(next);
	const roll = opts => rollRaw(opts);
	const modeOf = e => (e?.shiftKey ? "advantage" : e?.ctrlKey ? "disadvantage" : rollMode);
	const st = char.state || newState();

	const rest = kind => setState(s => {
		const recharge = RESTS[kind];
		for (const r of sheet.resources) {
			if (!recharge.includes(r.recharge)) continue;
			if (r.recharge === "short1" && kind === "short") s.resourcesUsed[r.id] = Math.max(0, (s.resourcesUsed[r.id] || 0) - 1);
			else s.resourcesUsed[r.id] = 0;
		}
		s.pactUsed = 0;
		if (kind === "long") {
			s.hp.current = sheet.hp.max;
			s.hp.temp = 0;
			s.slotsUsed = [0, 0, 0, 0, 0, 0, 0, 0, 0];
			s.deathSaves = {success: 0, fail: 0};
			s.exhaustion = Math.max(0, s.exhaustion - 1);
			setConcentration(s, null);
			s.wildShape = null;
			for (const [die, total] of Object.entries(sheet.hitDice)) {
				const regain = char.ruleset === "2024" ? total : Math.max(1, Math.floor(total / 2));
				s.hitDiceUsed[die] = Math.max(0, (s.hitDiceUsed[die] || 0) - regain);
			}
		}
	});

	const spendHitDie = async die => {
		const faces = Number(die.slice(1));
		const e = await roll({expression: `1${die}${sheet.mod.con >= 0 ? "+" : ""}${sheet.mod.con}`, label: t("sheet.rest.spendHitDie", {die}), kind: "other"});
		if (!e) return;
		setState(s => {
			s.hitDiceUsed[die] = (s.hitDiceUsed[die] || 0) + 1;
			s.hp.current = Math.min(sheet.hp.max, (s.hp.current ?? sheet.hp.max) + Math.max(0, e.result.total));
		});
		return faces;
	};

	const cur = st.hp.current ?? sheet.hp.max;
	const form = st.wildShape && formStat ? formStat : null;
	const formPool = Boolean(st.wildShape?.pool);
	return <div>
		<div className="sheet-head">
			<PortraitPicker src={char.portrait || null} name={char.name} classes={sheet.classes.map(c => c.name).join(" / ")} size={84} onChange={readOnly ? null : url => update({...char, portrait: url})} />
			<div className="grow">
				<div className="sheet-name">{char.name || "Unnamed"}</div>
				<div className="muted">{[sheet.species?.name, sheet.classes.map(c => `${c.name} ${c.level}${c.subclass ? ` (${c.subclass.name})` : ""}`).join(" / "), sheet.background?.name].filter(Boolean).join(" · ")} <span className="pill">{char.ruleset}</span> {C.party ? <a className="pill" href={`#/party/${C.party.id}`}>{t("sheet.party", {name: C.party.name})}</a> : null}</div>
			</div>
			<div className="row no-print">
				{C.unsaved ? <span className="small text-danger" role="status">{t("common.notSaved")}</span> : C.saving ? <span className="small muted">{t("common.saving")}</span> : null}
				{!readOnly ? <><button className="btn btn-sm" onClick={() => navigate(`/c/${id}/build`)}>{t("sheet.edit")}</button>
					<button className="btn btn-sm" onClick={() => navigate(`/c/${id}/levelup`)}>{t("sheet.levelUp")}</button></> : <span className="pill">{t("sheet.readOnly")}</span>}
				<button className="btn btn-sm" onClick={() => navigate(`/c/${id}/print`)}>{t("sheet.print")}</button>
				<button className="btn btn-sm" onClick={() => downloadFoundryActor(char, idx)}>{t("sheet.exportFoundry")}</button>
				<button className="btn btn-sm" onClick={() => downloadSheetPdf({char, result, idx, t, toast})}>{t("pdf.download")}</button>
				<button className="btn btn-sm" onClick={() => setOfficial(true)}>{t("pdf.official.button")}</button>
				{official ? <OfficialSheetDialog char={char} result={result} idx={idx} onClose={() => setOfficial(false)} /> : null}
				{C.canEditState ? <><button className="btn btn-sm" onClick={() => rest("short")}>{t("sheet.shortRest")}</button>
					<button className="btn btn-sm" onClick={() => rest("long")}>{t("sheet.longRest")}</button></> : null}
			</div>
		</div>
		<div className="row roll-mode no-print" role="group" aria-label={t("sheet.rollMode")}>
			<span className="small muted">{t("sheet.rollMode")}:</span>
			{["normal", "advantage", "disadvantage"].map(m => <button key={m} type="button" className={`btn btn-sm${rollMode === m ? " active" : ""}`} aria-pressed={rollMode === m} onClick={() => setRollMode(m)}>{t(`sheet.rollMode.${m}`)}</button>)}
			<span className="small muted hide-touch">{t("sheet.rollModeKeys")}</span>
		</div>
		{result.pending && !readOnly ? <div className="alert alert-warning no-print">{t("sheet.pendingBanner", {n: result.pending})} <a href={`#/c/${id}/build/review`}>{t("sheet.finish")}</a></div> : null}
		<div className="stat-row">
			<div className="stat"><div className="label">{t("sheet.ac")}</div><div className="value">{form?.ac ?? sheet.ac.value}</div><div className="sub">{form?.ac != null ? st.wildShape.name : sheet.ac.label === "unarmored" ? t("sheet.unarmored") : sheet.ac.label}</div></div>
			{C.canEditState && formPool ? <FormHpBox char={{...char, state: st}} sheet={sheet} setState={setState} t={t} /> : C.canEditState ? <HpBox char={char} sheet={sheet} setState={setState} t={t} /> :<div className="stat"><div className="label">{t("sheet.hp")}</div><div className="value">{cur} / {sheet.hp.max}</div></div>}
			<button type="button" className="stat stat--btn" onClick={e => roll({expression: d20Expr(sheet.initiative), label: t("sheet.initiative"), kind: "initiative", mode: modeOf(e)})}><span className="label">{t("sheet.initiative")}</span><span className="value">{fmtMod(sheet.initiative)}</span></button>
			<div className="stat"><div className="label">{t("sheet.speed")}</div><div className="value">{form ? form.speed.walk : sheet.speed.walk}</div><div className="sub">{Object.entries(form ? form.speed : sheet.speed).filter(([k, v]) => k !== "walk" && k !== "hover" && v).map(([k, v]) => `${k} ${v}`).join(", ") || "ft."}</div></div>
			<div className="stat"><div className="label">{t("sheet.pb")}</div><div className="value">{fmtMod(sheet.pb || profBonus(1))}</div></div>
			{sheet.spellcasting?.classes.map(b => <Fragment key={b.classKey}>
				<div className="stat" title={`${b.className}: ${t("sheet.spellDc")}`}><div className="label">{t("sheet.spellDc")}</div><div className="value">{b.dc}</div><div className="sub">{b.ability.toUpperCase()}</div></div>
				<button type="button" className="stat stat--btn" title={`${b.className}: ${t("sheet.spellAttack")}`} onClick={e => roll({expression: d20Expr(b.attack), label: `${b.className} spell attack`, kind: "attack", mode: modeOf(e)})}><span className="label">{t("sheet.spellAttack")}</span><span className="value">{fmtMod(b.attack)}</span></button>
			</Fragment>)}
			<button type="button" className={`stat stat--btn stat--inspiration${st.inspiration ? " on" : ""}`} aria-pressed={st.inspiration} disabled={!C.canEditState} title={t("sheet.inspirationHelp")}
				onClick={() => setState(s => {
					s.inspiration = !s.inspiration;
				})}>
				<span className="label">{char.ruleset === "2024" ? t("sheet.inspiration") : t("sheet.inspiration2014")}</span>
				<span className="value"><Icon name="star" size={30} /></span>
			</button>
			<div className="stat hitdice-box"><div className="label">{t("sheet.hitDice")}</div><div className="hitdice-groups">
				{Object.entries(sheet.hitDice).map(([die, n]) => {
					const used = Math.min(n, st.hitDiceUsed[die] || 0);
					const left = n - used;
					const many = n > 8;
					return <div key={die} className="hitdice-group" title={t("sheet.hitDiceLeft", {left, total: n, die})}>
						<div className="hitdice-group__die">{die}</div>
						{many ? <div className="hitdice-many" role="img" aria-label={t("sheet.hitDiceLeft", {left, total: n, die})}><b>{left}×</b><span className="pips"><span className="pip pip--gem" /></span></div>
							: <Pips variant="gem" max={n} used={used} label={t("sheet.hitDice")} onSet={v => setState(s => {
								s.hitDiceUsed[die] = v;
							})} />}
						<div className="small muted">{left}/{n}</div>
						{C.canEditState && left > 0 ? <button className="btn btn-xs" onClick={() => spendHitDie(die)} title={t("sheet.rest.spendHitDie", {die})} aria-label={t("sheet.rest.spendHitDie", {die})}><DieIcon /></button> : null}
					</div>;
				})}
			</div></div>
			{cur <= 0 && sheet.hp.max > 0 ? <div className="stat"><div className="label">{t("sheet.deathSaves")}</div><div className="value small">
				<div>{t("sheet.successes")} <Pips max={3} used={st.deathSaves.success} label={t("sheet.successes")} onSet={v => setState(s => {
					s.deathSaves.success = v;
				})} /></div>
				<div>{t("sheet.failures")} <Pips max={3} used={st.deathSaves.fail} label={t("sheet.failures")} onSet={v => setState(s => {
					s.deathSaves.fail = v;
				})} /></div>
				<button className="btn btn-xs" onClick={() => roll({expression: "1d20", label: t("sheet.deathSaves"), kind: "save"})}><DieIcon /></button>
			</div></div> : null}
		</div>
		<ConcentrationCheck char={{...char, state: st}} sheet={sheet} features={result.features} form={form} setState={setState} roll={roll} modeOf={modeOf} idx={idx} canEdit={C.canEditState} />
		<div className="sheet-grid">
			<AbilitiesPanel sheet={sheet} roll={roll} t={t} modeOf={modeOf} />
			<div>
				<div className="tabs" role="tablist">{["main", "spells", "features", "inventory", "companions", "details", ...(readOnly ? [] : ["journal"]), "settings"].map(k => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "active" : ""} onClick={() => setTab(k)}>{t(`sheet.tab.${k}`)}</button>)}</div>
				{tab === "main" ? <>
					<WildShapePanel char={{...char, state: st}} result={result} setState={setState} roll={roll} modeOf={modeOf} canEditState={C.canEditState} sources={{policy: C.policy, inParty: Boolean(C.party)}} />
					<AttacksPanel sheet={sheet} roll={roll} t={t} modeOf={modeOf} idx={idx} features={result.features} form={form} formName={st.wildShape?.name || ""} />
					<ResourcesPanel char={char} sheet={sheet} setState={setState} t={t} features={result.features} />
					<ConditionsPanel char={char} sheet={sheet} setState={setState} t={t} idx={idx} />
				</> : null}
				{tab === "spells" ? <SpellsTab char={char} sheet={sheet} result={result} setState={setState} roll={roll} t={t} idx={idx} /> : null}
				{tab === "features" ? <FeaturesTab result={result} t={t} /> : null}
				{tab === "inventory" ? <>
					<MoneyPanel char={char} update={update} readOnly={readOnly} />
					{readOnly || !C.canShop ? null : <ShopPanel char={char} update={update} policy={C.policy} coinFields={false} />}
					<InventoryTab char={char} sheet={sheet} update={update} readOnly={readOnly} t={t} idx={idx} />
				</> : null}
				{tab === "companions" ? <CompanionsTab char={{...char, state: st}} update={update} setState={setState} roll={roll} modeOf={modeOf} readOnly={readOnly} canEditState={C.canEditState} sources={{policy: C.policy, inParty: Boolean(C.party)}} /> : null}
				{tab === "details" ? (readOnly ? <div className="panel panel__body">{Object.entries(char.details || {}).map(([k, v]) => (v ? <p key={k}><b>{t(`details.${k}`)}:</b> {v}</p> : null))}</div> : <DetailsEditor char={char} update={update} result={result} />) : null}
				{tab === "journal" && !readOnly ? <JournalTab char={char} update={update} /> : null}
				{tab === "settings" && !readOnly ? <SettingsTab char={char} sheet={sheet} update={update} t={t} /> : null}
			</div>
		</div>
	</div>;
}

export {EntityView};
