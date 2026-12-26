// Character sheet with play mode (HP, slots, resources, conditions, rests) and dice rolling.
import {Fragment, useCallback, useEffect, useMemo, useRef, useState} from "react";
import {useApp} from "../lib/app.jsx";
import {PortraitPicker} from "../components/Portrait.jsx";
import {FilterList, itemColumns, itemFilterDefs, itemRow} from "../components/FilterList.jsx";
import {useT} from "../i18n/index.js";
import {navigate} from "../lib/router.js";
import {useCharacter} from "../lib/character.js";
import {newCharacterId} from "../lib/new-character.js";
import {BlockedParts} from "../components/BlockedParts.jsx";
import {SaveConflicts} from "../components/SaveConflicts.jsx";
import {usePartyEvents} from "../lib/live.js";
import {useUsedActions} from "../lib/used-actions.js";
import {XpLine, isGated} from "../components/Levels.jsx";
import {countedXp} from "@shared/leveling.js";
import {Spinner, SourceBadge, DieIcon, Icon, IntField, Pips, Bonus} from "../components/ui.jsx";
import {SpellsTab} from "../components/SpellsTab.jsx";
import {Entries} from "../components/Entries.jsx";
import {EntityView} from "../components/EntityView.jsx";
import {NotAppliedBanner, NotAppliedPanel} from "../components/Findings.jsx";
import {DetailsEditor} from "./Builder.jsx";
import {downloadFoundryActor} from "./Roster.jsx";
import {JournalTab} from "../components/Journal.jsx";
import {fmtMod, entKey, displayName} from "@shared/util.js";
import {d20Expr, criticalDice, cryptoRandInt} from "@shared/dice.js";
import {newItemId} from "@shared/engine/equipment.js";
import {adjustRoll} from "@shared/engine/roll-mods.js";
import {applyDeathSave, hitWhileDown, resistedDamage} from "@shared/engine/damage.js";
import {DEFENSE_KINDS, defenseOptions} from "@shared/engine/own-defenses.js";
import {EffectsPanel, targetLabel, targetsOf} from "../components/EffectsPanel.jsx";
import {sourceText} from "../lib/source-text.js";
import {FavoritesPanel, FavoritesProvider, Star} from "../components/FavoritesPanel.jsx";
import {AmmoField, DrinkButton} from "../components/Consumables.jsx";
import {shoot} from "@shared/engine/consumables.js";
import {moveEntry, removeEntries, setBagMark, canMoveEntry} from "@shared/engine/bags.js";
import {MAX_ENTRIES, unpackEntry, unpackNew} from "@shared/engine/packs.js";
import {editEntry, ownEntry} from "@shared/engine/own-items.js";
import {resolveItem} from "@shared/engine/items.js";
import {variantKey} from "@shared/engine/data-index.js";
import {ItemDialog} from "../components/ItemDialog.jsx";
import {BagDrag} from "../components/BagDrag.jsx";
import {ActionsPanel, originGroup} from "../components/ActionsPanel.jsx";
import {ScrollLine, ScrollPicker, ScrollDialog} from "../components/SpellScroll.jsx";
import {setScrollSpell} from "@shared/engine/scrolls.js";
import {damageType} from "../lib/format.js";
import {LIMITS, newState} from "@shared/character.js";
import {hpSnapshot, noteHit, setConcentration} from "@shared/engine/concentration.js";
import {useNarrow, usePhone} from "../lib/narrow.js";
import {AbilityCards, HitDice, Inspiration, MoreMenu, SheetTabs, StatStrip} from "../components/SheetTop.jsx";
import {ConcentrationCheck} from "../components/ConcentrationCheck.jsx";
import {RestDialog, restTime} from "../components/RestDialog.jsx";
import {ModeList} from "../components/Modes.jsx";
import {replaceState, samePlayState} from "@shared/engine/rest.js";
import {setSpent, spentUses, usesLeft} from "@shared/engine/counters.js";
import {applyHpOp, currentHp} from "../lib/hp-input.js";
import {HpBar} from "../components/HpBar.jsx";
import {Counter} from "../components/Counter.jsx";
import {downloadSheetPdf} from "../lib/pdf-download.js";
import {SourcesDialog} from "../components/SourcePicker.jsx";
import {OfficialSheetDialog} from "../components/OfficialSheetDialog.jsx";
import {HpField} from "../components/HpField.jsx";
import {MoneyPanel} from "../components/Coins.jsx";
import {AttackColumns, CompanionsTab, WildShapePanel, FormHpBox} from "../components/Companions.jsx";
import {useMonsterStat} from "../components/MonsterStat.jsx";

function withState (char, fn) {
	const state = structuredClone(char.state || newState());
	fn(state);
	return {...char, state};
}

function HpBox ({char, sheet, setState, t}) {
	const {toast} = useApp();
	const [help, setHelp] = useState(false);
	const st = char.state || newState();
	const max = sheet.hp.max;
	const cur = currentHp(st, max);
	const temp = st.hp.temp || 0;
	const setTemp = n => setState(s => {
		s.hp.temp = Math.max(0, Math.min(999, n));
	});
	return <div className="stat hp-box">
		<div className="label">{t("sheet.hp")} <button type="button" className="plain-btn hp-help" aria-expanded={help} aria-label={t("sheet.hpHelp")} title={t("sheet.hpHelp")} onClick={() => setHelp(!help)}>ⓘ</button></div>
		<div className="hp-fields">
			<span className="hp-field__row">
				{/* "-5" is damage: temporary HP first, then current HP. Temporary HP has its own field. */}
				<HpField value={cur} label={t("sheet.hpCurrent")} title={t("sheet.hpInputHelp")} defense={sheet} onApply={op => {
					const hit = op.kind === "damage" ? resistedDamage(op.n, op.type, sheet) : null;
					if (hit?.reason) toast(t(`sheet.damage.${hit.reason}`, {n: op.n, type: displayName(op.type), damage: hit.damage}), "info");
					setState(s => {
						if (!hit) return applyHpOp(s, max, op);
						const before = hpSnapshot(s);
						const down = (s.hp.current ?? max) <= 0;
						// One click too many at 0 is no new hit, so it is no failed death save.
						if (down && op.step && !s.hp.temp) return undefined;
						applyHpOp(s, max, {kind: "damage", n: hit.damage});
						if (down && hit.damage > 0) hitWhileDown(s);
						// Damage while concentrating asks for a saving throw. A typed new value is a correction, not damage.
						noteHit(s, {id: newItemId(), damage: hit.damage, before, step: op.step});
						return undefined;
					});
				}} />
				<span className="hp-max">/ {max}</span>
			</span>
			<label className="hp-temp-field">
				<span className="small muted">{t("sheet.tempHp")}</span>
				<IntField className="hp-temp" min={0} max={999} value={temp} aria-label={t("sheet.tempHp")} onCommit={setTemp} />
			</label>
		</div>
		<HpBar cur={cur} max={max} temp={temp} label={`${cur} / ${max}${temp ? `, +${temp} ${t("sheet.tempHpShort")}` : ""}`} />
		{help ? <div className="hp-legend small muted">{t("sheet.hpLegend")}</div> : null}
	</div>;
}

/** Skills, passive values, senses and proficiencies: under the ability cards, or in an own tab on a phone. */
function SkillsPanel ({sheet, rollSkill, t, children = null}) {
	return <div className="panel skills-panel"><div className="panel__body">
		{children}
		<h4 className="section-title">{t("sheet.skills")}</h4>
		<ul className="list-plain roll-list skill-list">{Object.entries(sheet.skills).map(([sk, v]) => <li key={sk}><Star kind="skill" id={sk} name={t(`skill.${sk}`, {fallback: displayName(sk)})} /><button type="button" className="roll-row" onClick={e => rollSkill(e, sk)}>
			<span className={`prof-dot${v.prof === 2 ? " exp" : v.prof ? " on" : ""}`} title={v.prof === 2 ? "Expertise" : v.prof ? "Proficient" : ""} />
			<span className="grow">{t(`skill.${sk}`, {fallback: displayName(sk)})} <span className="small muted">({t(`abilityShort.${v.ability}`)})</span></span>
			<span className="roll-value"><Bonus value={v.dice ?? v.total} /></span>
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
		t("sheet.unarmed.toHit", {total: fmtMod(a.toHitDice ?? a.toHit), ability, mod, pb: sheet.pbDie || fmtMod(sheet.pb)}) + (other ? ` ${t("sheet.unarmed.other", {bonus: fmtMod(other)})}` : ""),
		t("sheet.unarmed.damage", {damage: a.damage, base: die || "1", ability, mod}),
	];
}

/** The rolls of the attacks, for the Attacks box and for the favorites. `change` is null in a read-only view. */
function attackRolls ({sheet, roll, modeOf, change, critical, setCritical, t}) {
	return {
		critical,
		attack: async (e, a) => {
			const entry = await roll({expression: d20Expr(a.toHitDice ?? a.toHit), label: `${a.name} attack`, kind: "attack", tags: ["attack"], mode: modeOf(e)});
			if (!entry) return;
			setCritical(entry.result.natural >= sheet.criticalFrom ? a.id : null);
			if (change && a.ammo?.id && a.ammo.qty > 0) change(c => shoot(c, a.ammo.id));
		},
		damage: (a, expression, note = "") => roll({expression, label: `${a.name} damage${note}`, kind: "damage", tags: ["damage"]}),
		criticalDamage: async (a, expression) => {
			if (await roll({expression, label: t("sheet.criticalOf", {name: a.name}), kind: "damage", tags: ["damage"], critical: true})) setCritical(null);
		},
	};
}

function AttacksPanel ({sheet, roll, t, idx, features, attacks, change}) {
	const {critical, attack, damage, criticalDamage} = attacks;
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
	const hasDice = expression => /d/.test(expression || "");
	return <div className="panel">
		<div className="panel__head"><h3 className="panel__title">{t("sheet.attacks")}</h3><span className="small muted">{t("sheet.attacksPerAction", {n: sheet.attacksPerAction})}</span></div>
		<div className="panel__body"><table className="table attack-cols"><AttackColumns /><thead><tr><th /><th>{t("sheet.toHit")}</th><th>{t("sheet.damage")}</th><th>{t("sheet.range")}</th></tr></thead><tbody>
			{sheet.attacks.map(a => <tr key={a.id}>
				<td>{a.unarmed || itemOf(a) || features?.some(f => f.name === a.name) ? <button type="button" className="plain-btn attack-name" title={t("common.details")} onClick={() => showDetails(a)}><b>{a.name}</b> <span className="small muted">ⓘ</span></button> : <b>{a.name}</b>}{a.mastery.length ? <span className="small muted"> · {a.mastery.join(", ")}</span> : null}{!a.proficient ? <span className="small" style={{color: "var(--c-danger)"}}> (not proficient)</span> : null}<Star kind="attack" id={a.id} name={a.name} /><AmmoField attack={a} change={change} /></td>
				<td><button className="rollable" onClick={e => attack(e, a)}><Bonus value={a.toHitDice ?? a.toHit} /></button></td>
				<td>{a.damage ? <button className="rollable" onClick={() => damage(a, a.damage)}>{a.damage}</button> : "—"} <span className="small muted">{damageType(a.damageType)}</span>
					{a.versatile ? <> / <button className="rollable" onClick={() => damage(a, a.versatile, " (two-handed)")}>{a.versatile}</button></> : null}
					{a.thrownDamage ? <> / <button className="rollable" title={t("sheet.thrown")} onClick={() => damage(a, a.thrownDamage, " (thrown)")}>{a.thrownDamage}</button> <span className="small muted">{t("sheet.thrown")}</span></> : null}
					{a.offhand ? <div className="small attack-offhand" title={t("sheet.offhandHelp")}><span className="muted">{t(a.mastery.some(m => /^nick$/i.test(m)) ? "sheet.offhandNick" : "sheet.offhand")}</span> <button className="rollable" aria-label={t("sheet.offhandOf", {name: a.name})} onClick={() => damage(a, a.offhand, " (off-hand)")}>{a.offhand}</button></div> : null}
					{critical === a.id && hasDice(a.damage) ? <div className="attack-critical" role="status">{[a.damage, a.versatile, a.thrownDamage].filter(hasDice).map((x, i) => <button key={i} type="button" className="btn btn-xs btn-primary" onClick={() => criticalDamage(a, x)}>{t("sheet.critical")} <b>{criticalDice(x)}</b></button>)}</div> : null}
					{a.duelingApplies ? <div className="small muted">+2 Dueling</div> : null}</td>
				<td className="small muted">{a.range ? `${a.range} ft.` : "—"}</td>
			</tr>)}
		</tbody></table>
		{sheet.classDice.length ? <div className="class-dice" role="group" aria-label={t("sheet.classDice")} data-testid="class-dice">
			{sheet.classDice.map(d => {
				const title = t("sheet.classDiceOf", {name: d.name, cls: d.className});
				return d.dice
					? <button key={d.id} type="button" className="btn btn-sm class-dice__die" title={title} onClick={() => roll({expression: d.value, label: d.name, kind: d.damage ? "damage" : "other"})}>{d.name} <b>{d.value}</b></button>
					: <span key={d.id} className="class-dice__bonus small" title={title}>{d.name} <b>{d.value}</b></span>;
			})}
		</div> : null}
		</div>
	</div>;
}

/** "New day: +1d6+1" for the charges of an item, "Long rest" and so on for the other resources. */
function rechargeText (t, r) {
	return r.amount ? t("sheet.recharge.dayAmount", {amount: r.amount}) : t(`sheet.recharge.${r.recharge}`);
}

function ResourcesPanel ({char, sheet, setState, t, features, idx}) {
	const {setPopover} = useApp();
	if (!sheet.resources.length) return null;
	return <div className="panel"><div className="panel__head"><h3 className="panel__title">{t("sheet.resources")}</h3></div>
		<div className="panel__body"><ul className="list-plain">{sheet.resources.map(r => {
			// The resource name opens the feature it comes from. The label can differ ("Lay on Hands (pool)"), so the origin counts too.
			const entry = r.origin?.type === "item" && r.origin.entryId ? char.inventory?.find(e => e.id === r.origin.entryId) : null;
			const item = entry ? idx.items.get(entry.ref) || idx.baseitems.get(entry.ref) : null;
			const feature = item ? null : features?.find(f => f.name === r.name) || features?.find(f => f.name === r.origin?.name);
			const spell = r.origin?.spell ? idx.spells.get(r.origin.spell) : null;
			const details = spell ? {kind: "spell", entity: spell} : item ? {kind: "item", entity: item} : feature ? {kind: "feature", entity: feature} : null;
			return <li key={r.id}>
			<span className="grow">{details ? <button type="button" className="plain-btn attack-name" title={t("common.details")} onClick={() => setPopover(details)}><b>{r.name}</b> <span className="small muted">ⓘ</span></button> : <b>{r.name}</b>} <span className="small muted">({r.origin?.spell ? `${t("sheet.resourceSpell")}, ` : ""}{rechargeText(t, r)})</span><Star kind="resource" id={r.id} name={r.name} /></span>
			{r.unlimited ? <span className="small">{t("sheet.unlimited")}</span> : <Counter max={r.max} used={spentUses(char.state, r)} label={r.name} onSet={n => setState(s => {
				setSpent(s, r, n);
			})} />}
		</li>;
		})}</ul></div>
	</div>;
}

/** What the conditions change, one line for each condition: "Poisoned: disadvantage on attack rolls, ability checks". */
function conditionLines (sheet, t) {
	const out = new Map();
	const add = (name, text) => out.set(name, [...(out.get(name) || []), text]);
	for (const m of sheet.rollMods) {
		if (m.source !== "condition") continue;
		const targets = m.targets.includes("attack") ? t("conditionRule.attack") : m.targets.map(x => (x.startsWith("save.") ? t("conditionRule.saveOf", {ability: t(`ability.${x.slice(5)}`)}) : t(`conditionRule.${x}`))).join(", ");
		add(m.name, t(m.fails ? "conditionRule.fails" : `conditionRule.${m.mode}`, {targets}));
	}
	if (sheet.speedZero) add(sheet.speedZero, t("conditionRule.still"));
	return [...out].map(([name, texts]) => `${name}: ${texts.join(", ")}.`);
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
			{sheet.rollMods.some(m => m.source === "condition") || sheet.speedZero ? <ul className="condition-effects small" data-testid="condition-effects">{conditionLines(sheet, t).map(line => <li key={line}>{line}</li>)}</ul> : null}
			{sheet.exhaustion ? <p className="small muted">{char.ruleset === "2024" ? `−${2 * sheet.exhaustion} to d20 tests, speed −${5 * sheet.exhaustion} ft. (already applied)` : "See the exhaustion table for effects (speed and HP already applied)."}</p> : null}
		</div>
	</div>;
}

/** `setState` is null for a viewer who cannot change the play state. */
function FeaturesTab ({result, setState, t}) {
	const wrap = useRef(null);
	const [query, setQuery] = useState("");
	const needle = query.trim().toLowerCase();
	const groups = useMemo(() => {
		const out = new Map();
		const groupOf = origin => {
			const label = originGroup(origin, t);
			if (!out.has(label)) out.set(label, {features: [], modes: []});
			return out.get(label);
		};
		const fits = f => !needle || f.name.toLowerCase().includes(needle);
		for (const f of result.features) if (!f.hiddenInList && fits(f)) groupOf(f.origin).features.push(f);
		for (const mode of result.sheet.modes || []) if (fits(mode)) groupOf(mode.origin).modes.push(mode);
		return [...out.entries()];
	}, [result, t, needle]);
	// Open or close every feature on the page, or only the ones in one category.
		const setOpen = (open, root) => root?.querySelectorAll("details.feature").forEach(d => {
			d.open = open;
		});
		return <div ref={wrap}>
			<div className="row small feature-tools" role="group" aria-label={t("sheet.features")}>
				<input type="search" className="feature-tools__search" value={query} placeholder={t("sheet.featureSearch")} aria-label={t("sheet.featureSearch")} onChange={e => setQuery(e.target.value)} />
				<button type="button" className="btn btn-sm" onClick={() => setOpen(true, wrap.current)}>{"▾ "}{t("sheet.expandAll")}</button>
				<button type="button" className="btn btn-sm" onClick={() => setOpen(false, wrap.current)}>{"▸ "}{t("sheet.collapseAll")}</button>
			</div>
			{needle && !groups.length ? <p className="muted" role="status">{t("sheet.featureSearchEmpty", {text: query.trim()})}</p> : null}
			{groups.map(([label, {features: fs, modes}]) => <div key={label} className="panel">
		<div className="panel__head"><h3 className="panel__title">{label}</h3><span className="grow" />
				<button type="button" className="plain-btn small" aria-label={`${t("sheet.expandCategory")}: ${label}`} onClick={e => setOpen(true, e.currentTarget.closest(".panel"))}>{"▾"}</button>
				<button type="button" className="plain-btn small" aria-label={`${t("sheet.collapseCategory")}: ${label}`} onClick={e => setOpen(false, e.currentTarget.closest(".panel"))}>{"▸"}</button></div>
		<div className="panel__body"><ModeList modes={modes} setState={setState} />{fs.map((f, i) => <details key={`${needle ? "found" : ""}${f.name}${i}`} className="feature" open={Boolean(needle)}>
			<summary><span className="name">{f.name}</span>{f.origin?.level ? <span className="small muted">{t("common.level")} {f.origin.level}</span> : null}<SourceBadge source={f.source} /></summary>
			<div className="body"><Entries entries={f.entries} ctx={{label: f.name}} /></div>
		</details>)}</div>
	</div>)}
			{needle ? null : <NotAppliedPanel warnings={result.warnings} t={t} />}
		</div>;
}

/** A symbol that toggles on a click: filled when on, outlined when off. The label is the tooltip and the accessible name. */
function SymbolToggle ({icon, on, disabled, label, onToggle}) {
	return <button type="button" className={`symbol-toggle${on ? " on" : ""}`} aria-pressed={on} aria-label={label} title={label} disabled={disabled} onClick={onToggle}>
		<Icon name={icon} size={20} />
	</button>;
}

function InventoryTab ({char, sheet, update, change, setState, canEditState, readOnly, canAdd, t, idx, policy, roll, modeOf}) {
	const {setPopover, toast} = useApp();
	// The open dialog of an item: {entryId} to change one, {} for a new own item.
	const [itemDialog, setItemDialog] = useState(null);
	// The open dialog of a spell scroll: {kind: "pick" | "use" | "copy", entryId, itemName, scroll}.
	const [scrollDialog, setScrollDialog] = useState(null);
	// The "Add item" list sits above the inventory, so new rows below do not move it.
	const [adding, setAdding] = useState(false);
	const [variant, setVariant] = useState({v: "", base: ""});
	const inv = char.inventory || [];
	const setInv = next => update({...char, inventory: next});
	// Where the party lets only the DM add items, a quantity can go down, and back up to what it was since the
	// sheet opened, so that a slip of the finger can be put right.
	const [mostSeen] = useState(() => new Map());
	const mostOf = it => {
		mostSeen.set(it.id, Math.max(mostSeen.get(it.id) ?? 0, it.qty));
		return canAdd ? 99999 : mostSeen.get(it.id);
	};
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
	const bagIds = new Set(bags.map(b => b.id));
	// A search lists the items that fit, also those in closed bags, each with its bag.
	const [query, setQuery] = useState("");
	const needle = query.trim().toLowerCase();
	const found = needle ? sheet.inventory.filter(it => [it.name, it.dataName, it.note].some(x => x?.toLowerCase().includes(needle))) : null;
	// The bag that takes a dragged item opens.
	const putIn = (id, bagId) => {
		setInv(moveEntry(inv, id, bagId));
		if (bagId) setBagOpen(bagId, true);
	};
	const canDrag = !readOnly && bags.length > 0 && !found;
	const dragName = id => {
		const it = sheet.inventory.find(x => x.id === id);
		return it ? `${it.name}${it.qty > 1 ? ` × ${it.qty}` : ""}` : "";
	};
	const bagInfo = it => {
		const values = {count: sheet.inventory.filter(x => x.container === it.id).length, weight: it.contentWeight, limit: it.weightLimit};
		if (it.weightLimit === null) return t(it.weightless ? "sheet.bagWeightless" : "sheet.bagContents", values);
		return <>{t(it.weightless ? "sheet.bagLoadWeightless" : "sheet.bagLoad", values)}{it.overLimit ? <> <b className="inv-item__over">{"⚠ "}{t("sheet.bagOver")}</b></> : null}</>;
	};
	// The charges of a wand and the like. They are play state, like the other resources.
	const chargeLine = (it, name) => {
		const r = sheet.resources.find(x => x.id === it.chargeId);
		if (!r) return null;
		return <div className="small inv-item__info inv-charges">
			<span className="muted">{t("sheet.chargesLeft", {left: usesLeft(char.state, r), max: r.max})}</span>
			{canEditState ? <Counter max={r.max} used={spentUses(char.state, r)} label={t("sheet.chargesOf", {name})} onSet={n => setState(s => {
				setSpent(s, r, n);
			})} /> : null}
		</div>;
	};
	const itemRowOf = it => {
		const entry = inv.find(e => e.id === it.id);
		const name = bagNames.get(it.id) || it.name;
		const open = it.bag && !closedBags.has(it.id);
		const handle = canDrag && !it.bag;
		// A bag takes a drop on its own row and on the rows of its contents. A loose item stands for "not in a bag".
		return <tr key={it.id} className={it.bag ? "inv-row--bag" : it.container && !found ? "inv-row--inside" : undefined} data-drop-bag={it.bag ? it.id : it.container || ""} data-bag-head={it.bag ? "" : undefined} data-drag-row={handle ? it.id : undefined}>
			<td><SymbolToggle icon="shield" on={!!it.equipped} disabled={readOnly} label={t("sheet.equipped")} onToggle={() => setInv(inv.map(x => (x.id === it.id ? {...x, equipped: !x.equipped} : x)))} /></td>
			<td>{it.reqAttune ? <SymbolToggle icon="attune" on={!!it.attuned} disabled={readOnly} label={t("sheet.attuned")} onToggle={() => setInv(inv.map(x => (x.id === it.id ? {...x, attuned: !x.attuned} : x)))} /> : null}</td>
			<td className="inv-cell"><div className={handle ? "inv-item inv-item--drag" : "inv-item"}>
				<div className={it.bag || handle ? "inv-item__main inv-item__main--slot" : "inv-item__main"}>
					{handle ? <span className="inv-drag" data-drag-id={it.id} aria-hidden="true" title={t("sheet.dragItem", {name: it.name})}><Icon name="grip" size={16} /></span> : null}
					{it.bag ? <button type="button" className="plain-btn inv-item__fold" aria-expanded={open} aria-label={t(open ? "sheet.bagClose" : "sheet.bagOpen", {name})} onClick={() => setBagOpen(it.id, !open)}>{open ? "▾" : "▸"}</button> : null}
					<button className="rd__ref" onClick={() => setPopover({kind: "item", entity: idx.items.get(entry?.ref) || idx.baseitems.get(entry?.ref) || {name: it.name, source: it.custom ? null : it.source, entries: it.entries}})}>{name}</button>{it.custom ? null : <> <SourceBadge source={it.source} /></>}{it.dataName ? <span className="small muted inv-item__data"> {it.dataName}</span> : null}
					{!readOnly && it.packSize ? <> <button type="button" className="inv-item__mark" aria-label={t("sheet.unpackOf", {name})} title={t("sheet.unpackHelp", {n: it.packSize})} onClick={() => {
						const next = unpackEntry(char, idx, it.id);
						if (next) update(next);
						else toast(t("sheet.unpackFull"), "error");
					}}><Icon name="bag" size={13} />{t("sheet.unpack")}</button></> : null}
					<Star kind="item" id={it.id} name={name} /> <DrinkButton item={it} sheet={sheet} roll={roll} change={change} />
					{found && it.container ? <div className="small muted inv-item__info">{t("sheet.inBag", {name: bagNames.get(it.container)})}</div> : null}
					{it.note ? <div className="small muted inv-item__info inv-item__note" title={it.note}>{it.note}</div> : null}
					{it.bag ? <div className="small muted inv-item__info">{bagInfo(it)}</div> : null}
					{it.chargeId ? chargeLine(it, name) : null}
					{it.scroll ? <ScrollLine scroll={it.scroll} itemName={name} qty={it.qty} readOnly={readOnly}
						onPick={() => setScrollDialog({kind: "pick", entryId: it.id, itemName: name, scroll: it.scroll})}
						onUse={() => setScrollDialog({kind: "use", entryId: it.id, itemName: name, scroll: it.scroll})}
						onCopy={() => setScrollDialog({kind: "copy", entryId: it.id, itemName: name, scroll: it.scroll})} /> : null}
				</div>
			</div></td>
			<td><IntField className="inv-qty" min={0} max={mostOf(it)} disabled={readOnly} value={it.qty} onCommit={n => setInv(inv.map(x => (x.id === it.id ? {...x, qty: n} : x)))} aria-label={t("sheet.qtyOf", {name: it.name})} /></td>
			<td className="inv-actions">{readOnly ? null : <>
				<button type="button" className="plain-btn inv-actions__edit" aria-haspopup="dialog" aria-label={t("sheet.editOf", {name})} title={t("sheet.editOf", {name})} onClick={() => setItemDialog({entryId: it.id})}><Icon name="build" size={15} /></button>
				<button className="plain-btn" aria-label={t("common.remove")} title={it.bag ? t("sheet.removeBag") : t("common.remove")} onClick={() => setInv(removeEntries(inv, [it.id]))}>{"✕"}</button>
			</>}</td>
		</tr>;
	};
	// A bag shows its contents below it while it is open.
	const bagRowsOf = bag => {
		if (closedBags.has(bag.id)) return null;
		const contents = sheet.inventory.filter(it => it.container === bag.id);
		return contents.length ? contents.map(itemRowOf) : <tr className="inv-row--inside" data-drop-bag={bag.id}><td /><td /><td className="inv-cell" colSpan={3}><div className={canDrag ? "inv-item inv-item--empty small muted" : "inv-item small muted"}>{t("sheet.bagEmpty")}</div></td></tr>;
	};
	const allItems = useMemo(() => {
		const list = [];
		for (const it of idx.baseitems.values()) if (!(char.ruleset === "2024" && it.edition === "classic") && !(char.ruleset === "2014" && it.edition === "one")) list.push(it);
		for (const it of idx.items.values()) list.push(it);
		return list;
	}, [idx, char.ruleset]);
	const itemRows = useMemo(() => allItems.map(it => itemRow(it, entKey(it.name, it.source), idx)), [allItems, idx]);
	const itemFilters = useMemo(() => itemFilterDefs(itemRows, t), [itemRows, t]);
	const [added, setAdded] = useState(null);
	const variants = useMemo(() => [...idx.magicvariants.values()].filter(v => !v.edition || (char.ruleset === "2024" ? v.edition === "one" : v.edition !== "one")).sort((a, b) => a.name.localeCompare(b.name)), [idx, char.ruleset]);
	return <>
		{!readOnly && !canAdd ? <p className="small muted" data-testid="add-item-off">{t("sheet.addItemOff")}</p> : null}
		{readOnly || !canAdd ? null : <div className="panel"><div className="panel__head"><h3 className="panel__title">{t("sheet.addItem")}</h3><span className="grow" /><button type="button" className="btn btn-sm" aria-haspopup="dialog" onClick={() => setItemDialog({})}>{`+ ${t("sheet.ownItem")}`}</button><button type="button" className="btn btn-sm" aria-expanded={adding} onClick={() => setAdding(!adding)}>{adding ? t("common.close") : `+ ${t("sheet.addItem")}`}</button></div>{adding ? <div className="panel__body">
			<FilterList rows={itemRows} columns={itemColumns(t)} filters={itemFilters}
				onShow={r => setPopover(r.entity)}
				renderDetail={r => <EntityView kind="item" entity={r.entity.entity} />}
				header={added ? <span className="small text-success" role="status">{t("sheet.itemAdded", {name: added})}</span> : null}
				action={{
					label: () => `+ ${t("common.add")}`,
					onClick: r => {
						setInv([...inv, ...unpackNew([{id: newItemId(), ref: r.key, qty: 1, equipped: false, attuned: false}], idx, MAX_ENTRIES - inv.length)]);
						setAdded(r.name);
					},
				}} />
			<div className="row mt">
				<select value={variant.v} onChange={e => setVariant({...variant, v: e.target.value})} aria-label={t("sheet.magicVariant")}>
					<option value="">{t("sheet.magicVariant")}</option>
					{variants.map(v => <option key={variantKey(v)} value={variantKey(v)}>{v.name}</option>)}
				</select>
				<select value={variant.base} onChange={e => setVariant({...variant, base: e.target.value})} aria-label="Base item">
					<option value="">Base item</option>
					{allItems.filter(i => idx.baseitems.has(entKey(i.name, i.source)) && (i.weapon || i.armor || i.ac)).map(i => <option key={entKey(i.name, i.source)} value={entKey(i.name, i.source)}>{i.name} ({sourceText(idx, i.source)})</option>)}
				</select>
				<button className="btn btn-sm" disabled={!variant.v || !variant.base} onClick={() => {
					setInv([...inv, {id: newItemId(), variant: variant.v, base: variant.base, qty: 1, equipped: false, attuned: false}]);
					setVariant({v: "", base: ""});
				}}>{t("common.add")}</button>
			</div>
		</div> : null}</div>}
		<div className="panel"><div className="panel__body">
			{sheet.inventory.length ? <input type="search" className="inv-search" value={query} placeholder={t("sheet.inventorySearch")} aria-label={t("sheet.inventorySearch")} onChange={e => setQuery(e.target.value)} /> : null}
			{found && !found.length ? <p className="muted" role="status">{t("sheet.inventorySearchEmpty", {text: query.trim()})}</p> : null}
			<BagDrag disabled={!canDrag} canDrop={(id, bagId) => canMoveEntry(inv, bagIds, id, bagId)} onDrop={putIn}
				nameOf={dragName} placeLabel={bagId => (bagId ? t("sheet.inBag", {name: bagNames.get(bagId)}) : t("sheet.noBag"))} outLabel={t("sheet.dropNoBag")}>
			<table className="table inv-table"><thead><tr>
				<th><span className="inv-th-text">{t("sheet.equipped")}</span><span className="inv-th-icon"><Icon name="shield" size={15} /></span></th>
				<th><span className="inv-th-text">{t("sheet.attuned")}</span><span className="inv-th-icon"><Icon name="attune" size={15} /></span></th>
				<th className="inv-cell">Item</th><th>Qty</th><th /></tr></thead><tbody>
				{found ? found.map(itemRowOf) : sheet.inventory.filter(it => !it.container).map(it => <Fragment key={it.id}>{itemRowOf(it)}{it.bag ? bagRowsOf(it) : null}</Fragment>)}
			</tbody></table>
			</BagDrag>
			<p className="small muted">{t("sheet.carry", {weight: sheet.carry.weight, capacity: sheet.carry.capacity})} · {t("sheet.attuned")}: {sheet.attunement.count}/{sheet.attunement.max}</p>
		</div></div>
		{itemDialog ? (() => {
			const entry = itemDialog.entryId ? inv.find(e => e.id === itemDialog.entryId) : null;
			if (itemDialog.entryId && !entry) return null;
			const data = entry && !entry.custom ? resolveItem(idx, {...entry, name: undefined, weight: undefined}) : null;
			return <ItemDialog key={itemDialog.entryId || "new"} entry={entry} data={data} canBeBag={!entry || Boolean(entry.custom || entry.bag)} onClose={() => setItemDialog(null)} onSave={fields => {
				const edited = entry && inv.map(e => (e.id === entry.id ? editEntry(e, fields) : e));
				setInv(edited ? (fields.bag === (entry.bag === true) ? edited : setBagMark(edited, entry.id, fields.bag)) : [...inv, ownEntry(fields, newItemId())]);
				if (!entry) setAdded(fields.name.trim());
				setItemDialog(null);
			}} />;
		})() : null}
		{scrollDialog?.kind === "pick" ? <ScrollPicker itemName={scrollDialog.itemName} level={scrollDialog.scroll.level} ruleset={char.ruleset} policy={policy}
			onClose={() => setScrollDialog(null)} onPick={key => {
				setInv(setScrollSpell(inv, scrollDialog.entryId, key));
				setScrollDialog(null);
			}} /> : null}
		{scrollDialog && scrollDialog.kind !== "pick" ? <ScrollDialog key={`${scrollDialog.kind}:${scrollDialog.entryId}`} kind={scrollDialog.kind} entryId={scrollDialog.entryId}
			scroll={scrollDialog.scroll} char={char} update={update} roll={roll} rollMode={modeOf} onClose={() => setScrollDialog(null)} /> : null}
	</>;
}

/** The resistances and immunities that the player adds by hand. The list offers only values that are not there yet. */
function DefensesPanel ({char, update, t, idx}) {
	const list = char.customDefenses || [];
	const [d, setD] = useState({kind: "resist", value: "", note: ""});
	const options = useMemo(() => defenseOptions(idx, d.kind), [idx, d.kind]).filter(v => !list.some(x => x.kind === d.kind && x.value === v));
	const value = options.includes(d.value) ? d.value : options[0];
	const nameOf = x => `${t(`sheet.defense.${x.kind}`)}: ${displayName(x.value)}`;
	return <div className="panel"><div className="panel__head"><h3 className="panel__title">{t("sheet.defenses")}</h3></div><div className="panel__body">
		<p className="small muted">{t("sheet.defensesHint")}</p>
		<ul className="list-plain">{list.map(x => <li key={x.id}><span className="grow">{nameOf(x)} {x.note ? <span className="muted">({x.note})</span> : null}</span><button className="plain-btn" aria-label={`${t("common.remove")}: ${nameOf(x)}`} onClick={() => update({...char, customDefenses: list.filter(y => y.id !== x.id)})}>{"✕"}</button></li>)}</ul>
		<form className="row mt" onSubmit={e => {
			e.preventDefault();
			if (!value) return;
			update({...char, customDefenses: [...list, {id: newItemId(), kind: d.kind, value, note: d.note.trim() || null}]});
			setD({...d, note: ""});
		}}>
			<select aria-label={t("sheet.defenseKind")} value={d.kind} onChange={e => setD({...d, kind: e.target.value})}>{DEFENSE_KINDS.map(x => <option key={x} value={x}>{t(`sheet.defense.${x}`)}</option>)}</select>
			<select aria-label={t("sheet.defenseValue")} value={value || ""} onChange={e => setD({...d, value: e.target.value})}>{options.map(x => <option key={x} value={x}>{displayName(x)}</option>)}</select>
			<input type="text" aria-label={t("sheet.modReason")} placeholder={t("sheet.modReason")} maxLength={200} value={d.note} onChange={e => setD({...d, note: e.target.value})} />
			<button className="btn btn-sm" disabled={!value || list.length >= LIMITS.customDefenses}>{t("common.add")}</button>
		</form>
	</div></div>;
}

function SettingsTab ({char, sheet, update, t, idx}) {
	const mods = char.customModifiers || [];
	const res = char.customResources || [];
	const [m, setM] = useState({target: "ac", value: 1, note: ""});
	const [r, setR] = useState({name: "", max: 1, recharge: "long"});
	return <>
		<div className="panel"><div className="panel__head"><h3 className="panel__title">{t("sheet.modifiers")}</h3></div><div className="panel__body">
			<p className="small muted">{t("sheet.modifiersHint")}</p>
			<ul className="list-plain">{mods.map(x => <li key={x.id}><span className="grow">{targetLabel(t, x.target)} {fmtMod(x.value)} {x.note ? <span className="muted">({x.note})</span> : null}</span><button className="plain-btn" aria-label={`${t("common.remove")}: ${targetLabel(t, x.target)} ${fmtMod(x.value)}`} onClick={() => update({...char, customModifiers: mods.filter(y => y.id !== x.id)})}>{"✕"}</button></li>)}</ul>
			<form className="row mt" onSubmit={e => {
				e.preventDefault();
				update({...char, customModifiers: [...mods, {id: newItemId(), target: m.target, value: Math.max(-99, Math.min(99, Math.trunc(Number(m.value) || 0))), note: m.note.slice(0, 500) || null}]});
				setM({...m, note: ""});
			}}>
				<select aria-label={t("sheet.modTarget")} value={m.target} onChange={e => setM({...m, target: e.target.value})}>{targetsOf(sheet).map(([label, list]) => <optgroup key={label} label={t(label)}>{list.map(x => <option key={x} value={x}>{targetLabel(t, x)}</option>)}</optgroup>)}</select>
				<input type="number" aria-label={t("sheet.modValue")} min={-99} max={99} value={m.value} onChange={e => setM({...m, value: e.target.value})} />
				<input type="text" aria-label={t("sheet.modReason")} placeholder={t("sheet.modReason")} maxLength={200} value={m.note} onChange={e => setM({...m, note: e.target.value})} />
				<button className="btn btn-sm">{t("common.add")}</button>
			</form>
		</div></div>
		<DefensesPanel char={char} update={update} t={t} idx={idx} />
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

/** The last rest of a character, so that it can be undone. It stays for this browser tab, also after a reload. */
function useRestUndo (id) {
	const key = `rest-undo:${id}`;
	const read = () => {
		try {
			return JSON.parse(sessionStorage.getItem(key));
		} catch {
			return null;
		}
	};
	const [value, setValue] = useState(read);
	useEffect(() => setValue(read()), [key]);
	const set = next => {
		setValue(next);
		try {
			if (next) sessionStorage.setItem(key, JSON.stringify(next));
			else sessionStorage.removeItem(key);
		} catch { /* storage not available */ }
	};
	return [value, set];
}

const SIGNAL_HOURS = 12;

/**
 * What the DM sent to the group last: a rest or a level-up. It shows on the sheet of a member until the player
 * dismisses it, at most for some hours. This browser remembers what was dismissed for each character.
 */
function usePartySignal (characterId, party) {
	const storeKey = `ledger:signal:${characterId}`;
	const [live, setLive] = useState(null);
	const [seen, setSeen] = useState(() => {
		try {
			return localStorage.getItem(storeKey);
		} catch {
			return null;
		}
	});
	const signal = live || party?.signal || null;
	const fresh = signal && Date.now() - Date.parse(signal.at) < SIGNAL_HOURS * 3600e3;
	const member = party?.myCharacters?.includes(characterId);
	return {
		signal: party && member && fresh && signal.id !== seen ? signal : null,
		receive: setLive,
		dismiss: () => {
			setSeen(signal.id);
			try {
				localStorage.setItem(storeKey, signal.id);
			} catch { /* storage not available */ }
		},
	};
}

export function SheetPage ({id}) {
	const t = useT();
	const {idx, roll: rollRaw, setRollTarget, pushRoll, toast} = useApp();
	const C = useCharacter(id);
	useEffect(() => newCharacterId.done(id), [id]);
	const narrow = useNarrow();
	const phone = usePhone();
	const vitals = useRef(null);
	const [chosenTab, setTab] = useState("main");
	const [official, setOfficial] = useState(false);
	const [sources, setSources] = useState(false);
	const [restKind, setRestKind] = useState(null); // "short" or "long" while the dialog of a rest is open
	const [restUndo, setRestUndo] = useRestUndo(id);
	// Advantage/disadvantage without modifier keys (touch screens); Shift/Ctrl still work with a mouse.
	const [rollMode, setRollMode] = useState("normal");
	const [ignoreConditions, setIgnoreConditions] = useState(false); // for the next roll only
	// The stat block of the active Wild Shape form (AC and speed on the sheet follow the form).
	const formStat = useMonsterStat(C.char?.state?.wildShape?.form || null).stat;

	// A change after a roll of the server needs the character of that moment, not the one of the click.
	const latest = useRef(null);
	latest.current = C.char;
	// A change of the whole character that can wait for a roll. The read-only views do not get it.
	const updateChar = C.update;
	const change = useCallback(fn => {
		latest.current = fn(latest.current);
		updateChar(latest.current);
	}, [updateChar]);
	const [critical, setCritical] = useState(null); // the attack whose last roll was a critical hit

	useEffect(() => {
		if (!C.doc) return undefined;
		setRollTarget({partyId: C.doc.partyId || null, partyName: C.party?.name, dm: C.party?.role === "dm", characterId: C.doc.access === "owner" ? C.doc.id : null, characterName: C.doc.data.name});
		return () => setRollTarget(null);
	}, [C.doc?.id, C.doc?.partyId, C.party?.name, C.party?.role, C.doc?.data?.name, setRollTarget]);

	const usedActions = useUsedActions(id, C.readOnly ? null : C.doc?.partyId);
	const partySignal = usePartySignal(id, C.party);
	usePartyEvents(C.doc?.partyId, {
		signal: partySignal.receive,
		party: e => {
			if (e.gone) toast(t("table.gone", {party: e.gone}));
			if (!e.deleted) C.reloadParty();
		},
		roll: e => pushRoll(e, C.doc.partyId),
		character: e => {
			if (e.id === id) C.changedTo(e.version);
		},
	});

	if (C.error) return <div className="alert alert-danger">{C.error}</div>;
	if (!C.char || !C.result) return <Spinner label={t("common.loading")} />;
	const {char, result} = C;
	const sheet = result.sheet;
	const readOnly = C.readOnly;
	const setState = fn => {
		if (!C.canEditState) return;
		latest.current = withState(latest.current, fn);
		C.update(latest.current, {kind: "state"});
	};
	const update = next => !readOnly && C.update(next);
	// Effects and conditions change the rolls that name what they are. The label says what counted.
	const roll = async ({tags, critical, ...opts}) => {
		if (!tags) return rollRaw(opts);
		const next = adjustRoll({...opts, tags, critical}, sheet.rollMods, {ignoreConditions});
		const why = next.reasons.map(r => (r.fails ? t("sheet.rollFails", {name: r.name}) : r.name)).join(", ");
		const label = why ? `${opts.label.slice(0, Math.max(20, 77 - why.length))} (${why})`.slice(0, 80) : opts.label;
		setIgnoreConditions(false);
		return rollRaw({...opts, expression: next.expression, mode: next.mode, label});
	};
	const modeOf = e => (e?.shiftKey ? "advantage" : e?.ctrlKey ? "disadvantage" : rollMode);
	const rollSkill = (e, sk) => roll({expression: d20Expr(sheet.skills[sk].dice ?? sheet.skills[sk].total), label: t(`skill.${sk}`, {fallback: displayName(sk)}), kind: "check", tags: ["check", `skill.${sk}`], mode: modeOf(e)});
	const attacks = attackRolls({sheet, roll, modeOf, change: readOnly ? null : change, critical, setCritical, t});
	const st = char.state || newState();

	const cur = currentHp(st, sheet.hp.max);
	// How long the rests take, when the party plays with a variant for them.
	const {rests} = C.policy.variants || {};
	const restTitle = key => (rests && key.endsWith("Rest") ? t("rest.takesTime", {time: restTime(t, key === "sheet.longRest" ? "long" : "short", rests)}) : undefined);
	// A phone has no space for a row of buttons, so these stand in the menu there.
	const actions = [
		...(C.canEditState ? [["sheet.shortRest", "hourglass", () => setRestKind("short")], ["sheet.longRest", "moon", () => setRestKind("long")]] : []),
		...(readOnly ? [] : [["sheet.levelUp", "levelup", () => navigate(`/c/${id}/levelup`)], ["sheet.edit", "build", () => navigate(`/c/${id}/build`)]]),
	];
	const {leveling} = C;
	// A signal of the game master lights the button up as well, as long as the player did not answer it.
	const levelUp = !readOnly && (leveling.ready || (partySignal.signal?.kind === "level" && !isGated(leveling.rule)));
	const glow = key => (levelUp && key === "sheet.levelUp" ? " btn-glow" : "");
	const cards = <AbilityCards sheet={sheet} roll={roll} modeOf={modeOf} scoreChange={st.scoreChange} setState={C.canEditState ? setState : null} />;
	const tabs = ["main", ...(narrow ? ["skills"] : []), "spells", "features", "inventory", "companions", "details", ...(readOnly ? [] : ["journal"]), "settings"];
	// A wide window has the skills beside the tabs, so it has no tab for them.
	const tab = tabs.includes(chosenTab) ? chosenTab : "main";
	const form = st.wildShape && formStat ? formStat : null;
	const formPool = Boolean(st.wildShape?.pool);
	return <FavoritesProvider char={char} change={readOnly ? null : change}><div>
		<div className="sheet-head">
			<PortraitPicker id={id} char={char} classes={sheet.classes.map(c => c.name).join(" / ")} species={sheet.species?.name} size={narrow ? 56 : 92} onChange={readOnly ? null : fields => update({...char, ...fields})} />
			<div className="grow">
				<div className="sheet-name-row"><div className="sheet-name">{char.name || "Unnamed"}</div>
					{C.unsaved ? <span className="small text-danger no-print" role="status">{t("common.notSaved")}</span> : C.saving ? <span className="small muted no-print">{t("common.saving")}</span> : null}</div>
				<div className="muted">{[sheet.species?.name, sheet.classes.map(c => `${c.name} ${c.level}${c.subclass ? ` (${c.subclass.name})` : ""}`).join(" / "), sheet.background?.name].filter(Boolean).join(" · ")} <span className="pill">{char.ruleset}</span> {C.party ? <a className="pill" href={`#/party/${C.party.id}`}>{t("sheet.party", {name: C.party.name})}</a> : null}</div>
				{leveling.level && (leveling.byXp || leveling.xp !== null) ? <XpLine leveling={leveling} onSet={!readOnly && leveling.ownXp ? xp => setState(s => {
					s.xp = xp;
				}) : null} onStop={!readOnly && !leveling.byXp ? () => setState(s => {
					delete s.xp;
				}) : null} /> : null}
			</div>
			<div className="sheet-actions no-print">
				{readOnly ? <span className="pill">{t("sheet.readOnly")}</span> : null}
				{/* On a phone the button leaves the menu when a level is open, so that the player sees it. */}
				{actions.filter(([key]) => !phone || glow(key)).map(([key, , open]) => <button key={key} type="button" className={`btn btn-sm${glow(key)}`} title={glow(key) ? t("sheet.levelUpNow") : restTitle(key)} onClick={open}>{t(key)}</button>)}
				<MoreMenu>
					{phone ? actions.filter(([key]) => !glow(key)).map(([key, icon, open]) => <button key={key} type="button" title={restTitle(key)} onClick={open}><Icon name={icon} /> {t(key)}</button>) : null}
					{readOnly ? null : <button type="button" onClick={() => navigate(`/c/${id}/plan`)}><Icon name="eye" /> {t("plan.button")}</button>}
					{!readOnly && leveling.xp === null && leveling.ownXp && leveling.steps ? <button type="button" onClick={() => setState(s => {
						s.xp = countedXp(0, leveling.level, leveling.steps);
					})}><Icon name="star" /> {t("levels.xpStart")}</button> : null}
					{readOnly ? null : <button type="button" onClick={() => setSources(true)}><Icon name="search" /> {t("party.sources")}</button>}
					<button type="button" onClick={() => navigate(`/c/${id}/print`)}><Icon name="print" /> {t("sheet.print")}</button>
					<button type="button" onClick={() => downloadSheetPdf({char, result, idx, t, toast})}><Icon name="download" /> {t("pdf.download")}</button>
					<button type="button" onClick={() => setOfficial(true)}><Icon name="sheet" /> {t("pdf.official.button")}</button>
					<button type="button" onClick={() => downloadFoundryActor(char, result, idx)}><Icon name="vtt" /> {t("sheet.exportFoundry")}</button>
				</MoreMenu>
				{sources ? <SourcesDialog char={char} party={C.party} update={update} onClose={() => setSources(false)} /> : null}
				{official ? <OfficialSheetDialog char={char} result={result} idx={idx} onClose={() => setOfficial(false)} /> : null}
			</div>
		</div>
		<div className="row roll-mode no-print" role="group" aria-label={t("sheet.rollMode")}>
			<span className="small muted roll-mode__name">{t("sheet.rollMode")}:</span>
			<span className="btn-group">{["normal", "advantage", "disadvantage"].map(m => <button key={m} type="button" className={`btn btn-sm${rollMode === m ? " active" : ""}`} aria-pressed={rollMode === m} onClick={() => setRollMode(m)}>{t(`sheet.rollMode.${m}`)}</button>)}</span>
			<span className="small muted hide-touch">{t("sheet.rollModeKeys")}</span>
			{sheet.rollMods.some(m => m.source === "condition") ? <button type="button" className={`btn btn-sm${ignoreConditions ? " active" : ""}`} aria-pressed={ignoreConditions} title={t("sheet.ignoreConditionsHelp")} onClick={() => setIgnoreConditions(!ignoreConditions)}>{t("sheet.ignoreConditions")}</button> : null}
		</div>
		<SaveConflicts C={C} />
		<BlockedParts char={char} party={C.party} />
		{readOnly ? null : <NotAppliedBanner key={id} id={id} warnings={result.warnings} />}
		{partySignal.signal && !readOnly ? <div className="alert alert-info party-signal no-print" role="status" data-testid="party-signal">
			<span className="grow">{t(`signal.got.${partySignal.signal.kind}`)}{rests && partySignal.signal.kind !== "level" ? ` ${t("rest.takesTime", {time: restTime(t, partySignal.signal.kind, rests)})}` : null}</span>
			{partySignal.signal.kind === "level" ? <a className="btn btn-sm btn-primary" href={`#/c/${id}/levelup`} onClick={partySignal.dismiss}>{t("sheet.levelUp")}</a>
				: <button type="button" className="btn btn-sm btn-primary" aria-haspopup="dialog" onClick={() => setRestKind(partySignal.signal.kind)}>{t("signal.open")}</button>}
			<button type="button" className="btn btn-sm" onClick={partySignal.dismiss}>{t("signal.dismiss")}</button>
		</div> : null}
		{C.canEditState && restUndo && samePlayState(st, restUndo.after) ? <div className="alert alert-info rest-undo no-print" role="status" data-testid="rest-undo">
			<span className="grow">{t(`rest.done.${restUndo.kind}`)}</span>
			<button type="button" className="btn btn-sm" onClick={() => {
				setState(s => replaceState(s, restUndo.before));
				setRestUndo(null);
			}}>{t("rest.undo")}</button>
		</div> : null}
		{restKind && C.canEditState ? <RestDialog kind={restKind} rests={rests} char={{...char, state: st}} sheet={sheet} idx={idx} roll={roll} onClose={() => setRestKind(null)} onTake={after => {
			setState(s => replaceState(s, after));
			setRestUndo({kind: restKind, before: st, after});
			if (partySignal.signal?.kind === restKind) partySignal.dismiss();
			setRestKind(null);
		}} /> : null}
		{result.pending && !readOnly ? <div className="alert alert-warning no-print">{t("sheet.pendingBanner", {n: result.pending})} <a href={`#/c/${id}/build/review`}>{t("sheet.finish")}</a></div> : null}
		<div className="sheet-vitals" ref={vitals}>
			{C.canEditState && formPool ? <FormHpBox char={{...char, state: st}} sheet={sheet} form={form} setState={setState} t={t} /> : C.canEditState ? <HpBox char={char} sheet={sheet} setState={setState} t={t} /> : <div className="stat"><div className="label">{t("sheet.hp")}</div><div className="value">{cur} / {sheet.hp.max}</div></div>}
			{cur <= 0 && sheet.hp.max > 0 ? <div className="stat death-saves"><div className="label">{t("sheet.deathSaves")}</div>
				<div>{t("sheet.successes")} <Pips max={3} used={st.deathSaves.success} label={t("sheet.successes")} onSet={v => setState(s => {
					s.deathSaves.success = v;
				})} /></div>
				<div>{t("sheet.failures")} <Pips max={3} used={st.deathSaves.fail} label={t("sheet.failures")} onSet={v => setState(s => {
					s.deathSaves.fail = v;
				})} /></div>
				{C.canEditState && st.deathSaves.success < 3 && st.deathSaves.fail < 3 ? <button className="btn btn-xs" aria-label={t("sheet.deathSaveRoll")} title={t("sheet.deathSaveRoll")} onClick={async e => {
					const entry = await roll({expression: "1d20", label: t("sheet.deathSaves"), kind: "save", tags: ["save"], mode: modeOf(e)});
					if (!entry) return;
					const {natural, total} = entry.result;
					toast(t(`sheet.deathSave.${applyDeathSave(structuredClone(st), {natural, total})}`), "info");
					setState(s => applyDeathSave(s, {natural, total}));
				}}><DieIcon /></button> : <span className="small">{t(st.deathSaves.fail >= 3 ? "sheet.deathDead" : "sheet.deathStable")}</span>}
			</div> : null}
			<StatStrip sheet={sheet} form={form} formName={st.wildShape?.name} roll={roll} modeOf={modeOf} />
			<div className="sheet-vitals__side">
				<Inspiration st={st} setState={setState} canEdit={C.canEditState} ruleset={char.ruleset} />
				<HitDice sheet={sheet} st={st} setState={setState} canEdit={C.canEditState} onRest={() => setRestKind("short")} />
			</div>
		</div>
		<ConcentrationCheck char={{...char, state: st}} sheet={sheet} features={result.features} form={form} setState={setState} roll={roll} modeOf={modeOf} idx={idx} canEdit={C.canEditState} />
		<div className="sheet-grid">
			{narrow ? cards : <SkillsPanel sheet={sheet} rollSkill={rollSkill} t={t}>{cards}</SkillsPanel>}
			<div>
				<SheetTabs tabs={tabs} tab={tab} onTab={setTab} narrow={narrow} vitals={vitals} ac={form?.ac ?? sheet.ac.value}
					hp={formPool ? {cur: st.wildShape.hp, max: st.wildShape.hpMax} : {cur, max: sheet.hp.max, temp: st.hp.temp}} />
				{tab === "skills" ? <SkillsPanel sheet={sheet} rollSkill={rollSkill} t={t} /> : null}
				{tab === "main" ? <>
					<WildShapePanel char={{...char, state: st}} result={result} setState={setState} roll={opts => roll({tags: [opts.kind], ...opts})} modeOf={modeOf} canEditState={C.canEditState} sources={{policy: C.policy, inParty: Boolean(C.party)}} />
					<FavoritesPanel char={{...char, state: st}} sheet={sheet} result={result} idx={idx} attacks={attacks} rollSkill={rollSkill} change={readOnly ? null : change} setState={setState} canEditState={C.canEditState} roll={roll} modeOf={modeOf} />
					<AttacksPanel sheet={sheet} roll={roll} t={t} idx={idx} features={result.features} attacks={attacks} change={readOnly ? null : change} />
					<ActionsPanel char={{...char, state: st}} sheet={sheet} features={result.features} update={readOnly ? null : update} setState={setState} canEditState={C.canEditState} turn={readOnly ? null : usedActions} roll={roll} modeOf={modeOf} idx={idx} />
					<EffectsPanel char={{...char, state: st}} sheet={sheet} update={readOnly ? null : update} setState={C.canEditState ? setState : null} />
					<ResourcesPanel char={char} sheet={sheet} setState={setState} t={t} features={result.features} idx={idx} />
					<ConditionsPanel char={char} sheet={sheet} setState={setState} t={t} idx={idx} />
				</> : null}
				{tab === "spells" ? <SpellsTab char={char} sheet={sheet} result={result} setState={setState} update={readOnly ? null : update} policy={C.policy} roll={roll} modeOf={modeOf} canCast={C.canEditState} t={t} idx={idx} editHref={readOnly ? null : `#/c/${id}/build/spells`} /> : null}
				{tab === "features" ? <FeaturesTab result={result} setState={C.canEditState ? setState : null} t={t} /> : null}
				{tab === "inventory" ? <>
					<MoneyPanel char={char} update={update} readOnly={readOnly} />
					<InventoryTab char={char} sheet={sheet} update={update} change={readOnly ? null : change} setState={setState} canEditState={C.canEditState} readOnly={readOnly} canAdd={C.canAddItems} t={t} idx={idx} policy={C.policy} roll={roll} modeOf={modeOf} />
				</> : null}
				{tab === "companions" ? <CompanionsTab char={{...char, state: st}} update={update} setState={setState} roll={roll} modeOf={modeOf} readOnly={readOnly} canEditState={C.canEditState} sources={{policy: C.policy, inParty: Boolean(C.party)}} /> : null}
				{tab === "details" ? (readOnly ? <div className="panel panel__body">{Object.entries(char.details || {}).map(([k, v]) => (v ? <p key={k}><b>{t(`details.${k}`)}:</b> {v}</p> : null))}</div> : <DetailsEditor id={id} char={char} update={update} result={result} />) : null}
				{tab === "journal" && !readOnly ? <JournalTab char={char} update={update} /> : null}
				{tab === "settings" && !readOnly ? <SettingsTab char={char} sheet={sheet} update={update} t={t} idx={idx} /> : null}
			</div>
		</div>
	</div></FavoritesProvider>;
}

export {EntityView};
