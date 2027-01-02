// The rows of the box "Actions": a weapon, a spell and a feature. All of them have the same columns: the name, the to-hit
// value or the save, the damage, the range, and at the end "Cast" or the uses. The rules are in @shared/engine/actions.js.
import {Fragment, useMemo, useState} from "react";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {damageType, isConcentration, spellLevelLabel, spellRangeShort} from "../../lib/format.js";
import {Icon, Modal} from "../ui.jsx";
import {EntityView} from "../EntityView.jsx";
import {Entries} from "../Entries.jsx";
import {ConcentrationMark} from "./ConcentrationMark.jsx";
import {RollBonus} from "../RollBonus.jsx";
import {Counter} from "../Counter.jsx";
import {rollName} from "./CastDialog.jsx";
import {AmmoField, DrinkButton} from "./Consumables.jsx";
import {CriticalDamage, CriticalFrom, CriticalOfHit} from "../CriticalDamage.jsx";
import {ExtraDamage} from "./ExtraDamage.jsx";
import {SourceName, TextWithNames} from "./SourceName.jsx";
import {StateButton, stateOfRow} from "./States.jsx";
import {d20Expr} from "@shared/dice.js";
import {fmtMod} from "@shared/util.js";
import {isOfHit} from "./sheet-rolls.js";
import {hasNick} from "@shared/engine/actions.js";
import {timeText} from "@shared/engine/attack-time.js";
import {masteryOf} from "@shared/engine/mastery-rules.js";
import {shownItem} from "@shared/engine/items.js";
import {extraDice} from "@shared/engine/critical-rolls.js";
import {addedDice, d20Tags} from "@shared/engine/roll-mods.js";
import {DiceReasons, hasReasons, RollReasons} from "./RollReasons.jsx";
import {setSpent, spentUses, usesLeft} from "@shared/engine/counters.js";
import {aboutFeature, numbersOf} from "@shared/engine/text-numbers.js";

/** The heading under which the sheet lists a feature: its class, its subclass, "Species: Dwarf" and so on. */
export function originGroup (origin, t) {
	const o = origin || {};
	if (o.type === "class" || o.type === "subclass") return o.name;
	if (o.type === "species" || o.type === "background") return `${t(`origin.${o.type}`)}: ${o.name}`;
	if (o.type === "feat") return t("sheet.feats");
	if (o.type === "optionalfeature") return o.pool || t("sheet.options");
	if (o.type === "item") return t("sheet.actions.items");
	return t("sheet.otherFeatures");
}

/** The name of a part of a group: "Weapons", "Spells", "Features" or the standard actions. It has the color of the group. */
export const PartLabel = ({icon, children}) => <span className="action-part"><Icon name={icon} size={15} /> {children}</span>;

/**
 * One row of the table. `onShow` opens the details. Without
 * `values`, the uses get the space of the to-hit value, the damage and the range too.
 */
function Row ({name, onShow, sub, below = null, values = true, hit, damage, range, end, showEnd, wideEnd = false}) {
	const t = useT();
	// A row without the values of an attack gives their columns to the last cell.
	let endSpan = 1;
	if (!values) endSpan = showEnd ? 4 : 3;
	return <tr className="action-cols__row">
		<td className="action-cols__name">
			{onShow ? <button type="button" className="plain-btn attack-name" title={t("common.details")} onClick={onShow}>
				<b>{name}</b>{"\u00a0"}<span className="small muted">ⓘ</span>
			</button> : <b>{name}</b>}
			{sub?.length ? <div className="small muted action-cols__sub">{sub.map((part, i) => <span key={i}>{i ? " · " : ""}{part}</span>)}</div> : null}
			{below}
		</td>
		{values ? <>
			<td className="action-cols__hit">{hit}</td>
			<td className="action-cols__damage">{damage}</td>
			<td className="action-cols__range small muted">{range}</td>
		</> : null}
		{showEnd || !values ? <td colSpan={endSpan} className={`action-cols__use${wideEnd ? " action-cols__use--wide" : ""}`}>
			{end ? <div className="action-cols__box">{end}</div> : null}
		</td> : null}
	</tr>;
}

// --- Weapons ----------------------------------------------------------------------------------------------

/** The computed parts of the unarmed strike, as text lines for the details popover. */
function unarmedLines (a, sheet, t) {
	const ability = t(`abilityShort.${a.ability}`);
	const mod = fmtMod(sheet.mod[a.ability]);
	const ofDamage = a.damageAbility || a.ability;
	const other = a.toHit - sheet.mod[a.ability] - sheet.pb;
	const die = /^\d+d\d+/.exec(a.damage)?.[0];
	return [
		t("sheet.unarmed.toHit", {
			total: fmtMod(a.toHitDice ?? a.toHit), ability, mod, pb: sheet.pbDie || fmtMod(sheet.pb)
		}) + (other ? ` ${t("sheet.unarmed.other", {bonus: fmtMod(other)})}` : ""),
		t("sheet.unarmed.damage", {damage: a.damage, base: die || "1", ability: t(`abilityShort.${ofDamage}`), mod: fmtMod(sheet.mod[ofDamage])}),
	];
}

const hasDice = expression => /d/.test(expression || "");
const DUELING = [{key: "Dueling", node: <SourceName name="Dueling" />}];
const criticalDiceName = ({name, count}) => ({key: name, node: <><SourceName name={name} /> (+{count})</>});

function WeaponDamage ({a, attacks}) {
	const t = useT();
	const {critical, damage, criticalRoll, rule} = attacks;
	/** Another damage of the weapon: with two hands or thrown. */
	const other = (dice, suffix, title) => <button type="button" className="rollable" title={t(title)} onClick={() => damage(a, dice, suffix)}>
		{dice}
	</button>;
	// The additional dice of a critical hit are dice of the weapon, so its extra damage has none.
	const rolled = [
		...[a.damage, a.versatile, a.thrownDamage].filter(Boolean).map(dice => ({dice, more: extraDice(a.criticalDice, dice), group: "weapon"})),
		...(a.extra || []).map(x => ({dice: x.dice})),
	];
	return <>
		{a.damage ? <button type="button" className="rollable" title={t("sheet.damage")} onClick={() => damage(a, a.damage)}>{a.damage}</button> : "—"}{" "}
		<span className="small muted">{damageType(a.damageType)}</span>
		{a.versatile ? <> / {other(a.versatile, " (two-handed)", "sheet.twoHanded")}</> : null}
		{a.thrownDamage ? <> / {other(a.thrownDamage, " (thrown)", "sheet.thrown")} <span className="small muted">{t("sheet.thrown")}</span></> : null}
		<ExtraDamage a={a} damage={damage} />
		{a.offhand && hasNick(a) ? <div className="small attack-offhand" title={t("sheet.offhandHelp")}>
			<span className="muted">{t("sheet.offhandNick")}</span>{" "}
			<button type="button" className="rollable" aria-label={t("sheet.offhandOf", {name: a.name})}
				onClick={() => damage(a, a.offhand, " (off-hand)")}>{a.offhand}</button>
		</div> : null}
		{critical?.of === a.id
			? <CriticalDamage key={critical.roll} rolls={rolled} rule={rule} onRoll={one => criticalRoll({...one, tags: d20Tags.damage}, a.name)}>
				{a.criticalDice ? <div className="small muted">
					<TextWithNames id="why.criticalDice" list={a.criticalDice.map(criticalDiceName)} />
				</div> : null}
			</CriticalDamage>
			: null}
		<CriticalFrom critical={a.critical} />
		{a.duelingApplies ? <div className="small muted"><TextWithNames id="sheet.dueling" list={DUELING} /></div> : null}
	</>;
}

/** A weapon opens its item details. The unarmed strike is no item, so it opens how its numbers add up. */
function weaponDetails (a, {sheet, features, idx, t}) {
	const item = a.ref ? idx.items.get(a.ref) || idx.baseitems.get(a.ref) : shownItem(a.item);
	if (item) return {kind: "item", entity: item, about: aboutFeature({}, sheet)};
	if (a.unarmed) return {kind: "feature", entity: {name: a.name, entries: unarmedLines(a, sheet, t)}};
	const feature = features.find(f => f.name === (a.feature || a.name));
	return feature ? {kind: "feature", entity: feature, about: aboutFeature(feature, sheet)} : null;
}

/** Says that an attack comes from a spirit or an object, and not from the place of the character. */
function Elsewhere () {
	const t = useT();
	return <span title={t("sheet.actions.elsewhereHelp")}>{t("sheet.actions.elsewhere")}</span>;
}

/** The values of a mastery: the damage on a miss, or the saving throw of the target. */
function masteryValues ({missDamage, save}, t) {
	return [
		...(missDamage == null ? [] : [t("mastery.missDamage", {n: missDamage})]),
		...(save ? [t("mastery.save", {ability: t(`abilityShort.${save.ability}`), dc: save.dc})] : []),
	].join(", ");
}

/** The name of a mastery as plain text. A click opens its rule below the row. */
function MasteryName ({rule, isOpen, onToggle}) {
	const t = useT();
	const values = masteryValues(rule, t);
	return <>
		<button type="button" className="mastery-name" aria-expanded={isOpen} title={t("mastery.showRule")} onClick={onToggle}>{rule.name}</button>
		{values ? ` ${values}` : null}
	</>;
}

/** The text of a mastery in a row of its own, below the row of the weapon. */
function MasteryRule ({idx, rule, columns}) {
	const t = useT();
	const {entity} = masteryOf(idx, rule.key);
	return <tr className="action-cols__rule"><td colSpan={columns}>
		<b>{rule.name}</b>
		{entity ? <Entries entries={entity.entries} ctx={{label: rule.name}} /> : <p>{t("mastery.noText")}</p>}
	</td></tr>;
}

/** What changes the attack rolls, also what is only for this weapon. */
const attackMods = (sheet, a) => [...sheet.rollMods, ...(a.mods || [])];

/** Why the attack has advantage or disadvantage, and which effects add damage, over the whole width: the name column is too narrow for it on a tablet. */
function AttackReasons ({mods, attack, columns}) {
	const tags = d20Tags.attack(attack.ability);
	const hasDamage = attack.damage && addedDice(mods, d20Tags.damage).length > 0;
	if (!hasReasons(mods, tags) && !hasDamage) return null;
	return <tr className="action-cols__why"><td colSpan={columns}>
		<RollReasons mods={mods} tags={tags} />
		{hasDamage ? <DiceReasons mods={mods} tags={d20Tags.damage} /> : null}
	</td></tr>;
}

/** The cells of an attack: the to-hit value, the damage and the range. */
function attackCells (a, {sheet, attacks, t}) {
	return {
		hit: <button type="button" className="rollable" title={t("sheet.toHit")} onClick={e => attacks.attack(e, a)}>
			<RollBonus value={a.toHitDice ?? a.toHit} mods={attackMods(sheet, a)} tags={d20Tags.attack(a.ability)} />
		</button>,
		damage: <WeaponDamage a={a} attacks={attacks} />,
		range: a.reach && a.range
			? t("sheet.actions.reachOrRange", {reach: a.reach, range: a.range})
			: t("sheet.actions.feet", {n: a.range || a.reach || 5}),
	};
}

/** `attacks` has the rolls of the attacks. `change` is null in a read-only view. */
export function WeaponRow ({a, sheet, features, idx, attacks, change, showEnd}) {
	const t = useT();
	const {setPopover} = useApp();
	const [openMastery, setOpenMastery] = useState(null); // the key of the mastery whose rule is open
	const openRule = a.masteryRules.find(rule => rule.key === openMastery);
	const details = weaponDetails(a, {sheet, features, idx, t});
	const sub = [
		...(a.reach ? [t("sheet.actions.melee")] : a.ammo ? [] : [t("sheet.actions.ranged")]),
		...(a.isFromElsewhere ? [<Elsewhere key="elsewhere" />] : []),
		...(a.isOffhand ? [<span key="offhand" title={t("sheet.offhandHelp")}>{t("sheet.offhand")}</span>] : []),
		...(a.when ? [timeText(a.when, t)] : a.ofFeature && a.feature !== a.name ? [a.feature] : []),
		...a.masteryRules.map(rule => <MasteryName key={rule.key} rule={rule} isOpen={rule === openRule}
			onToggle={() => setOpenMastery(rule === openRule ? null : rule.key)} />),
		...(a.proficient ? [] : [<span key="prof" className="text-danger">{t("sheet.actions.notProficient")}</span>]),
	];
	const columns = showEnd ? 5 : 4;
	return <>
		<Row name={a.name} onShow={details ? () => setPopover(details) : null} sub={sub}
			below={<AmmoField attack={a} change={change} />} {...attackCells(a, {sheet, attacks, t})} showEnd={showEnd} />
		<AttackReasons mods={attackMods(sheet, a)} attack={a} columns={columns} />
		{openRule ? <MasteryRule idx={idx} rule={openRule} columns={columns} /> : null}
	</>;
}

/** The dice of the classes, such as Sneak Attack. After a critical hit, the ones that deal damage have a button for it. */
export function ClassDice ({sheet, roll, attacks}) {
	const t = useT();
	return <div className="class-dice" role="group" aria-label={t("sheet.classDice")} data-testid="class-dice">
		{sheet.classDice.map(d => {
			const title = d.className ? t("sheet.classDiceOf", {name: d.name, cls: d.className}) : t("sheet.dieOfFeatures", {name: d.name});
			return d.dice
				? <Fragment key={d.id}>
					<button type="button" className="btn btn-sm class-dice__die" title={title}
						onClick={() => roll({expression: d.value, label: d.name, kind: d.damage ? "damage" : "other"})}>{d.name} <b>{d.value}</b></button>
					{d.damage ? <CriticalOfHit attacks={attacks} dice={d.value} name={d.name} /> : null}
				</Fragment>
				: <span key={d.id} className="class-dice__bonus small" title={title}>{d.name} <b>{d.value}</b></span>;
		})}
	</div>;
}

/** The extra damage of a hit that has no row of its own. */
export const shownHitDamage = sheet => sheet.hitDamage.filter(({isInRow}) => !isInRow);

/** The extra damage that features give a hit, such as Divine Strike. The player knows when it counts, a click on the name shows it. */
export function HitDamage ({sheet, roll, attacks}) {
	const t = useT();
	const textOf = ({value, types}) => [<b key="value">{value}</b>, types.length ? ` ${types.join(" / ")}` : ""];
	return <div className="hit-damage" role="group" aria-label={t("sheet.hitDamage")} data-testid="hit-damage">
		<span className="small muted">{t("sheet.hitDamage")}</span>
		{shownHitDamage(sheet).map(({id, name, rolls, isOnce}) => <span key={id} className="hit-damage__one">
			<SourceName name={name} />
			{rolls.map((one, i) => (one.dice
				? <Fragment key={i}>
					<button type="button" className="btn btn-sm class-dice__die" title={t("sheet.hitDamageOf", {name})}
						onClick={() => roll({expression: one.value, label: name, kind: "damage"})}>{textOf(one)}</button>
					<CriticalOfHit attacks={attacks} dice={one.value} name={name} />
				</Fragment>
				: <span key={i} className="class-dice__bonus small">{textOf(one)}</span>))}
			{isOnce ? <span className="small muted">{t("sheet.hitDamage.once")}</span> : null}
		</span>)}
	</div>;
}

// --- Spells and features ----------------------------------------------------------------------------------

/** A larger pool has no counter in the rows of spells. "Cast" spends from it, and the box "Resources" has its counter. */
const MAX_SPELL_COUNTER = 7;

/** The counters of the resources that a row uses. A shared pool has the same counter in every row that spends it. */
function Uses ({row, resources, state, setState}) {
	const t = useT();
	// The counter of the row itself needs no name: "Lay on Hands (pool)" in the row of Lay on Hands, or the charges
	// of a wand in the row of a spell that the wand gives, which names the wand already. Two equal items need names.
	// Beside another counter it needs its name too: a free use next to a pool looks like one more of the pool.
	const ofRow = name => name.toLowerCase().replace(/\s*\(.*\)$/, "") === row.name.toLowerCase();
	const single = resources.filter(r => ofRow(r.name)).length === 1;
	const sameName = name => single && ofRow(name);
	const named = name => !(sameName(name) && resources.length === 1) && !(row.spell && name === row.origin.name);
	return resources.map(r => <span key={r.id} className="action-use">
		{named(r.name) ? <span className="small muted">{r.name}</span> : null}
		{r.unlimited ? <span className="small">{t("sheet.unlimited")}</span>
			: setState && !(row.spell && r.max > MAX_SPELL_COUNTER) ? <Counter max={r.max} used={spentUses(state, r)}
				label={sameName(r.name) ? t("sheet.actions.usesOwn", {name: row.name}) : t("sheet.actions.usesOf", {pool: r.name, name: row.name})}
				onSet={n => setState(s => {
					setSpent(s, r, n);
				})} />
				: <span className="small action-use__left">{usesLeft(state, r)} / {r.max}</span>}
	</span>);
}

/** The counters do not fit beside a name on a phone when there are two of them, or when one has many marks. */
const isWide = (resources, most = Infinity) => resources.length > 1 || resources.some(r => !r.unlimited && r.max > 3 && r.max <= most);

/** Where a feature comes from, short: "Monk's Focus · Monk 2" for a named part, or "Item". */
function featureOrigin (row, t) {
	const o = row.origin || {};
	const kind = () => {
		if (o.type === "class" || o.type === "subclass") return `${o.name} ${o.level}`;
		if (o.type === "feat") return t("sheet.actions.feat");
		if (o.type === "optionalfeature") return o.pool || t("sheet.options");
		return o.type === "item" ? t("sheet.actions.item") : o.name;
	};
	return [row.from, kind()].filter(Boolean);
}

const featureDetails = (row, sheet) => ({
	kind: "feature", entity: {name: row.name, source: row.source, entries: row.entries}, about: aboutFeature(row, sheet),
});

/** How many numbers of its text a row shows. The details have all of them. */
const ROW_NUMBERS = 3;

/** The save DC, the healing, the temporary hit points and the damage that the text of a feature gives, for its row. */
function RowNumber ({number: {kind, text, ability}, name, roll, attacks = null}) {
	const t = useT();
	const words = kind === "dc" && ability
		? t("mastery.save", {ability: t(`abilityShort.${ability}`), dc: text})
		: t(`sheet.actions.number.${kind}`, {n: text});
	if (!hasDice(text)) return words;
	const expression = text.replace(/\s/g, "");
	return <>
		<button type="button" className="rollable" title={t("entries.roll", {dice: text})}
			onClick={() => roll({expression, label: name, kind: kind === "damage" ? "damage" : "other"})}>{words}</button>
		{attacks && kind === "damage" ? <CriticalOfHit attacks={attacks} dice={expression} name={name} /> : null}
	</>;
}

/** The damage of an attack has its own column. */
const rowNumbers = (row, sheet) => numbersOf(row.entries, aboutFeature(row, sheet))
	.filter(({kind}) => !(row.attack && kind === "damage")).slice(0, ROW_NUMBERS);

/** The weapon that a row such as "Riposte" attacks with. `onPick` is null for a viewer who cannot change the character. */
function WeaponPick ({row, onPick}) {
	const t = useT();
	if (!row.attackWith || !onPick) return null;
	const [first] = row.attackWith;
	return <select className="weapon-pick no-print" aria-label={t("sheet.actions.weaponFor", {name: row.name})} value={row.attack.with.id}
		onChange={e => onPick(row, e.target.value === first.id ? null : e.target.value)}>
		{row.attackWith.map(({id, name, when}) => <option key={id} value={id}>{when ? `${name} (${timeText(when, t)})` : name}</option>)}
	</select>;
}

/**
 * `potion` is the item of a healing potion that the viewer can drink, or null. A feature that attacks has the
 * values of this attack, and the player picks its weapon with `onPick`.
 */
export function FeatureRow ({row, resources, state, setState, potion = null, sheet, attacks, roll, change, onPick, showEnd}) {
	const {setPopover} = useApp();
	const t = useT();
	// The list of the weapons already names the one in use.
	const weapon = row.attack?.with && !(row.attackWith && onPick) ? [row.attack.with.name] : [];
	const time = row.attack?.when ? [timeText(row.attack.when, t)] : [];
	const place = row.attack?.isFromElsewhere ? [<Elsewhere key="elsewhere" />] : [];
	const numbers = useMemo(() => rowNumbers(row, sheet), [row, sheet]);
	// The damage of a saving throw has no critical hit.
	const ofHit = numbers.some(({kind}) => kind === "dc") || !isOfHit(row.entries) ? null : attacks;
	const starts = setState ? stateOfRow(sheet, row) : null;
	const values = row.attack ? attackCells(row.attack, {sheet, attacks, t}) : {values: false};
	return <Row {...values} name={row.name} onShow={() => setPopover(featureDetails(row, sheet))}
		below={<WeaponPick row={row} onPick={onPick} />}
		sub={[...featureOrigin(row, t), ...weapon, ...place, ...time,
			...numbers.map(number => <RowNumber key={`${number.kind} ${number.text}`} number={number} name={row.name} roll={roll} attacks={ofHit} />),
			...(potion?.qty > 1 ? [`× ${potion.qty}`] : [])]}
		end={resources.length || potion || starts ? <>
			{resources.length ? <Uses row={row} resources={resources} state={state} setState={setState} /> : null}
			{starts ? <StateButton one={starts} sheet={sheet} setState={setState} /> : null}
			{potion ? <DrinkButton item={potion} sheet={sheet} roll={roll} change={change} /> : null}
		</> : null} wideEnd={isWide(resources)}
		showEnd={showEnd} />;
}

/** "Cantrip" or "2nd level". */
const levelText = (sp, t) => (sp.level ? t("sheet.actions.spellLevel", {level: spellLevelLabel(sp.level)}) : spellLevelLabel(0));

/** What a player must know about a spell in a list: its level, its concentration, where it comes from and when it works. */
function spellNotes (row, sp, manyClasses, t) {
	const {fromType, name} = row.origin;
	const {castLevel} = row.spell.row;
	return [
		levelText(sp, t),
		...(castLevel && castLevel !== sp.level ? [t("sheet.castAt", {level: castLevel})] : []),
		...(isConcentration(sp) ? [<ConcentrationMark key="c" />] : []),
		...((fromType && fromType !== "class") || manyClasses ? [name || (fromType ? t(`sheet.fromType.${fromType}`) : "")].filter(Boolean) : []),
		...(row.spell.when ? [row.spell.when.replace(/^which you take /i, "")] : []),
	];
}

/**
 * `values` come from spellValues. A cantrip rolls at once. A spell with a cost opens "Cast" first, so that no spell goes
 * without its slot. `onCast` is null for a viewer who cannot change the play state.
 */
export function SpellRow ({row, sp, values, manyClasses, resources, state, setState, onCast, roll, modeOf, mods, attacks, spellCritical = null, showEnd}) {
	const t = useT();
	const {setPopover} = useApp();
	const {attack, save, rolls, kinds, cast} = values;
	const value = (content, title, onRoll) => (!cast ? <button type="button" className="rollable" title={title} onClick={onRoll}>{content}</button>
		: onCast
			? <button type="button" className="rollable" title={t("cast.title", {spell: sp.name})} aria-haspopup="dialog" onClick={onCast}>{content}</button>
			: <b>{content}</b>);
	const KIND_TEXTS = {heal: "sheet.actions.healing", temporary: "sheet.actions.temporary"};
	const kindText = r => (KIND_TEXTS[r.kind] ? t(KIND_TEXTS[r.kind]) : r.type || "");
	// "3d8 radiant / necrotic" for two types with the same dice, and "2d8 / 2d12 necrotic" for two dice of one type. The
	// dialog "Cast" has them one by one.
	const dice = [];
	for (const r of rolls) {
		const known = cast ? dice.find(d => d.roll.expression === r.expression) : null;
		if (known) known.kinds.push(kindText(r));
		else dice.push({roll: r, kinds: [kindText(r)]});
	}
	dice.forEach((d, i) => {
		if (i < Math.min(dice.length, 2) - 1 && d.kinds.join() === dice[i + 1].kinds.join()) d.kinds = [];
	});
	const rollAttack = async e => {
		const label = `${sp.name} (spell attack)`;
		const entry = await roll({expression: d20Expr(attack), label, kind: "attack", tags: ["spellAttack"], mode: modeOf(e)});
		attacks.rolled(row.id, entry, spellCritical?.from, true);
	};
	const {critical} = attacks;
	/** The abilities of the saving throw in full, with the DC. */
	const saveTitle = () => {
		const names = save.abilities.map(a => t("effects.target.saveOf", {ability: t(`ability.${a}`)})).join(", ");
		return save.dc == null ? names : `${names}, ${t("sheet.dcShort", {dc: save.dc})}`;
	};
	return <Row name={sp.name} onShow={() => setPopover({kind: "spell", entity: sp})}
		sub={spellNotes(row, sp, manyClasses, t)}
		hit={attack != null || save ? <>
			{attack != null
				? <div>{value(<RollBonus value={attack} mods={mods} tags={["spellAttack"]} />, t("sheet.spellAttack"), rollAttack)}</div>
				: null}
			{save ? <div className="action-cols__save" title={saveTitle()}>
				{save.abilities.map(a => t(`abilityShort.${a}`)).join("/")}{save.dc == null ? "" : ` ${save.dc}`}
			</div> : null}
		</> : "—"}
		damage={rolls.length ? <>
			{dice.slice(0, 2).map(({roll: r, kinds: names}, i) => <span key={i}>
				{i ? " / " : ""}
				{r.isFixed ? <b title={rollName(t, r)}>{r.expression}</b> : value(r.expression, r.label || rollName(t, r), () => roll({
					expression: r.expression, label: `${sp.name}: ${rollName(t, r)}`.slice(0, 80), kind: r.kind === "damage" ? "damage" : "other"
				}))}{" "}
				<span className="small muted">{names.filter(Boolean).join(" / ")}</span>
			</span>)}
			{dice.length > 2 ? <span className="small muted"> / …</span> : null}
			{!cast && critical?.of === row.id ? <CriticalDamage key={critical.roll} rule={attacks.rule} onRoll={one => attacks.criticalRoll(one, sp.name)}
				rolls={rolls.filter(r => r.kind === "damage" && !r.isFixed).map(r => ({dice: r.expression}))} /> : null}
			{attack == null ? null : <CriticalFrom critical={spellCritical} />}
		</> : kinds.length ? <span className="small muted">{kinds.map(k => (k === "heal" ? t("sheet.actions.healing") : k)).join(", ")}</span> : "—"}
		range={spellRangeShort(sp) || "—"} wideEnd={isWide(resources, MAX_SPELL_COUNTER)} showEnd={showEnd}
		end={resources.length || onCast ? <>
			{resources.length ? <Uses row={row} resources={resources} state={state} setState={setState} /> : null}
			{onCast
				? <button type="button" className="btn btn-xs" aria-haspopup="dialog" aria-label={t("cast.title", {
					spell: sp.name
				})} onClick={onCast}>{t("cast.button")}</button>
				: null}
		</> : null} />;
}

/** The small spells and those that the player took out of the main list. A click shows the spell. */
export function SpellChips ({list, manyClasses, resourcesOf, state, onShow}) {
	const t = useT();
	const same = sp => list.filter(x => x.sp === sp).length > 1;
	return list.map(({row, sp}) => {
		const uses = resourcesOf(row).filter(r => !r.unlimited);
		const from = same(sp) && row.origin.name ? row.origin.name : null;
		const notes = spellNotes(row, sp, manyClasses, t).map(x => (typeof x === "string"
			? x
			: t("sheet.chip.concentration"))).concat(uses.map(r => `${r.name} ${usesLeft(state, r)}/${r.max}`)).join(" · ");
		return <button key={row.id} type="button" className="chip" aria-haspopup="dialog" title={`${sp.name} · ${notes}`} onClick={() => onShow({row, sp})}>
			{sp.name}
			{from ? <span className="muted"> ({from})</span> : null}
			<span className="muted chip__level"> {levelText(sp, t)}</span>
			{uses.map(r => <span key={r.id} className="muted"> · {usesLeft(state, r)}/{r.max}</span>)}
		</button>;
	});
}

/** The text of a spell from a small button. `onCast` opens the dialog "Cast". It is null for a viewer who cannot cast. */
export function SpellPreview ({sp, onCast, onClose}) {
	const t = useT();
	return <Modal title={sp.name} named onClose={onClose} footer={onCast
		? <button type="button" className="btn btn-primary" aria-haspopup="dialog" onClick={onCast}>{t("cast.button")}</button>
		: null}>
		<EntityView kind="spell" entity={sp} />
	</Modal>;
}

/** The weapons that the player took out of the main list. A click opens the details. */
export function WeaponChips ({list, sheet, features, idx}) {
	const t = useT();
	const {setPopover} = useApp();
	return list.map(({id, attack: a}) => <button key={id} type="button" className="chip" aria-haspopup="dialog"
		title={`${a.name} · ${t("sheet.toHit")} ${fmtMod(a.toHitDice ?? a.toHit)}${a.damage ? ` · ${a.damage} ${damageType(a.damageType)}` : ""}`}
		onClick={() => setPopover(weaponDetails(a, {sheet, features, idx, t}) || {kind: "feature", entity: {name: a.name, entries: []}})}>{a.name}</button>);
}

/** The features and items that the player took out of the main list. A click opens the text. */
export function FeatureChips ({list, resourcesOf, state, sheet}) {
	const {setPopover} = useApp();
	const t = useT();
	return list.map(row => <button key={row.id} type="button" className="chip" aria-haspopup="dialog" title={[row.name, ...featureOrigin(row, t)].join(" · ")}
		onClick={() => setPopover(featureDetails(row, sheet))}>
		{row.name}{resourcesOf(row).filter(r => !r.unlimited).map(r => <span key={r.id} className="muted"> {usesLeft(state, r)}/{r.max}</span>)}
	</button>);
}
