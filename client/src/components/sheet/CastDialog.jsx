// The dialog to cast a spell from the Spells tab: choose what the cast spends, then roll its dice. The rules are
// in @shared/engine/casting.js.
import {useState} from "react";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {Modal} from "../ui.jsx";
import {Entries} from "../Entries.jsx";
import {spellLevelLabel, spellTime, isConcentration} from "../../lib/format.js";
import {displayName} from "@shared/util.js";
import {d20Expr} from "@shared/dice.js";
import {applyCast, castChoices, defaultChoice, spellRolls} from "@shared/engine/casting.js";
import {newState} from "@shared/character.js";
import {PutOnMe, canPutOnMe} from "./Effects.jsx";
import {RollBonus} from "../RollBonus.jsx";
import {CriticalDamage, CriticalFrom} from "../CriticalDamage.jsx";
import {isOfHit} from "./sheet-rolls.js";

const DONE_TIME = 7000; // ms. Long enough to read the saving throw to the table.

/**
 * What stays to do after a cast with the choice `done`: {rolls, higher, either, attack, isEmpty}. `isEmpty` is true when there
 * is nothing to roll, to read or to put on the character.
 */
function afterCast ({spell, row, done, sheet, idx}) {
	const abilityMod = row.ability ? sheet.mod[row.ability] : null;
	const found = spellRolls(spell, {slotLevel: done.level, characterLevel: sheet.totalLevel, abilityMod, hitDice: sheet.hitDice});
	const attack = Boolean(spell.spellAttack?.length) && row.attack != null;
	const hasEffect = canPutOnMe(row.key, spell.name, sheet, idx);
	return {...found, attack, isEmpty: done.kind !== "dice" && !found.rolls.length && !found.higher && !attack && !hasEffect};
}

/** Whether a spell adds its damage to the hit of a weapon, such as a smite: a bonus action without a saving throw. */
const isWithHit = spell => !spell.savingThrow?.length && (spell.time || []).some(({unit}) => unit === "bonus") && isOfHit(spell.entries);

/** The saving throw against the spell, or null. */
function saveText (t, {spell, row}) {
	const saves = (spell.savingThrow || []).map(s => displayName(String(s))).join(", ");
	return saves && row.dc != null ? t("cast.save", {dc: row.dc, ability: saves}) : null;
}

/**
 * What the "Cast" buttons of a sheet need: `open(row, block)` opens the dialog for a row of the spell list, and
 * `cast` is what the dialog shows, or null. A cantrip without a cost asks only when it would end another
 * concentration. `finish(cast, done)` is true when nothing stays to do after the cast. The result is then a message at the
 * top of the window, so that nobody has to close a dialog.
 */
export function useCast ({char, sheet, idx, setState}) {
	const t = useT();
	const {toast} = useApp();
	const [cast, setCast] = useState(null);
	const finish = ({spell, row}, done) => {
		if (!afterCast({spell, row, done, sheet, idx}).isEmpty) return false;
		const parts = [doneText(t, done), isConcentration(spell) ? t("cast.concentrating", {spell: spell.name}) : null, saveText(t, {spell, row})];
		toast(`${spell.name}: ${parts.filter(Boolean).join(" ")}`, "success", DONE_TIME);
		setCast(null);
		return true;
	};
	const open = (row, block) => {
		const spell = idx.spells.get(row.key);
		const state = char.state || newState();
		const {choices, slotsFit, spent} = castChoices({spell, row, sheet, state, ruleset: char.ruleset, block});
		const concentration = isConcentration(spell);
		const direct = !spell.level && choices[0].kind === "free" && !(concentration && state.concentration && state.concentration !== row.key);
		if (direct && concentration) setState(s => applyCast(s, choices[0], {key: row.key, concentration}));
		if (direct && finish({spell, row}, choices[0])) return;
		setCast({spell, row, choices, slotsFit, spent, done: direct ? choices[0] : null, open: Date.now()});
	};
	return {cast, open, finish, close: () => setCast(null)};
}

function choiceText (t, c) {
	const values = {level: spellLevelLabel(c.level), left: c.left, max: c.max, name: c.name, count: c.count};
	return t(`cast.choice.${c.kind}`, values);
}

function doneText (t, c) {
	return t(`cast.done.${c.kind}`, {level: spellLevelLabel(c.level), name: c.name, count: c.count});
}

/** "Fire damage 8d6", "Healing 2d8+3", "Temporary hit points 2d6" or "Roll 1d4". */
export function rollName (t, r) {
	if (r.label) return r.label;
	if (r.kind === "damage") return r.type ? t("cast.damageOf", {type: displayName(r.type)}) : t("cast.damage");
	return t({heal: "cast.heal", temporary: "cast.temporary"}[r.kind] || "cast.other");
}

/**
 * `cast` is what the tab opened: {spell, row, choices, slotsFit, spent, done}. `done` is the choice that is already
 * applied, for a cantrip that needs no question, or null. `onDone(cast, choice)` is `finish` of useCast.
 */
export function CastDialog ({cast, char, sheet, idx, setState, roll, attacks, modeOf, onDone, onClose}) {
	const t = useT();
	const {spell, row, choices, slotsFit} = cast;
	const [picked, setPicked] = useState(() => defaultChoice(choices)?.id || "");
	const [done, setDone] = useState(cast.done);
	const [results, setResults] = useState([]);
	const concentration = isConcentration(spell);
	const old = char.state?.concentration;
	const replaces = concentration && old && old !== row.key ? idx.spells.get(old)?.name || old : null;
	const choice = choices.find(c => c.id === picked);

	const confirm = () => {
		if (!choice) return;
		if (choice.kind !== "dice") setState(s => applyCast(s, choice, {key: row.key, concentration, slots: sheet.spellcasting.slots}));
		if (!onDone(cast, choice)) setDone(choice);
	};

	const title = t("cast.title", {spell: spell.name});
	if (!done) {
		const noSlot = slotsFit && !choices.some(c => ["slot", "points", "pact"].includes(c.kind));
		const {points, pact, slots} = sheet.spellcasting;
		const hasSlots = Boolean(pact) || slots.some(n => n > 0);
		return <Modal title={title} onClose={onClose} footer={<>
			<button type="button" className="btn" onClick={onClose}>{t("common.cancel")}</button>
			<button type="button" className="btn btn-primary" disabled={!choice} onClick={confirm}>{t(choice?.kind === "dice"
				? "cast.showDice"
				: "cast.confirm")}</button>
		</>}>
			<div className="cast-dialog">
				<p>{t("cast.time", {time: spellTime(spell, idx)})}</p>
				{concentration ? replaces
					? <p className="alert alert-warning" role="alert">{t("cast.replaces", {spell: replaces})}</p>
					: <p>{t("cast.needsConcentration")}</p> : null}
				{noSlot ? <p className="alert alert-warning" data-testid="cast-no-slot">
					{t(points ? "cast.noPoints" : hasSlots ? "cast.noSlot" : "cast.withoutSlots", {level: spell.level})}
				</p> : null}
				{cast.spent && choices.every(c => c.kind === "dice")
					? <p className="alert alert-warning" data-testid="cast-spent">{t("cast.spent", {name: cast.spent})}</p>
					: null}
				{spell.level || choices[0].kind !== "free" ? <fieldset className="cast-choices"><legend>{t("cast.spend")}</legend>
					{choices.map(c => <label key={c.id} className="cast-choice">
						<input type="radio" name="cast-choice" value={c.id} checked={picked === c.id} onChange={() => setPicked(c.id)} />
						<span>{choiceText(t, c)}</span>
					</label>)}
				</fieldset> : null}
			</div>
		</Modal>;
	}

	const {rolls, higher, either, attack} = afterCast({spell, row, done, sheet, idx});
	const save = saveText(t, cast);
	const make = async (name, opts) => {
		const entry = await roll({...opts, label: `${spell.name}: ${name}`.slice(0, 80)});
		if (entry) setResults(list => [...list, {id: entry.id, name, total: entry.result.total, natural: entry.result.natural}]);
		return entry;
	};
	const {critical, rule} = attacks;
	const from = sheet.spellCritical?.from ?? 20;
	const hasCritical = attack ? critical?.of === row.key : critical && !critical.isSpell && isWithHit(spell);
	const criticalRolls = rolls.filter(r => r.kind === "damage" && !r.isFixed)
		.map(r => ({dice: r.expression, ...(rolls.length > 1 ? {name: rollName(t, r)} : {})}));
	const rollCritical = one => make(t("sheet.criticalOf", {name: one.name || t("cast.damage")}), {expression: one.dice, kind: "damage", critical: true});
	return <Modal title={title} onClose={onClose} footer={<button type="button" className="btn btn-primary" onClick={onClose}>{t("common.close")}</button>}>
		<div className="cast-dialog">
			<div className="alert alert-success" role="status">
				<p>{doneText(t, done)}</p>
				{concentration && done.kind !== "dice" ? <p>{t("cast.concentrating", {spell: spell.name})}</p> : null}
			</div>
			{save ? <p><b>{save}</b></p> : null}
			{attack || rolls.length ? <div className="cast-rolls">
				{attack ? <button type="button" className="btn"
					onClick={async e => attacks.rolled(row.key, await make(t("cast.attack"), {
						expression: d20Expr(row.attackDice ?? row.attack), kind: "attack", tags: ["spellAttack"], mode: modeOf(e)
					}), from, true)}>{t("cast.attack")} <b>
						<RollBonus value={row.attackDice ?? row.attack} mods={sheet.rollMods} tags={["spellAttack"]} />
					</b></button> : null}
				{rolls.map((r, i) => (r.isFixed ? <span key={i} className="cast-rolls__fixed">
					{rollName(t, r)}{" "}
					<b>{r.expression}</b>
				</span> : <button key={i} type="button" className="btn"
					onClick={() => make(rollName(t, r), {expression: r.expression, kind: r.kind === "damage" ? "damage" : "other"})}>
					{rollName(t, r)}{" "}
					<b>{r.expression}</b>
				</button>))}
				{hasCritical ? <CriticalDamage key={critical.roll} rolls={criticalRolls} rule={rule} onRoll={rollCritical} /> : null}
			</div> : <p className="muted">{t("cast.noDice")}</p>}
			{attack ? <CriticalFrom critical={sheet.spellCritical} /> : null}
			{done.kind === "dice" ? null : <PutOnMe spellKey={row.key} name={spell.name} sheet={sheet} idx={idx} setState={setState} />}
			{either ? <p className="small" data-testid="cast-either">{t("cast.either")}</p> : null}
			{rolls.some(r => r.missingAbility) ? <p className="small">{t("cast.addAbility")}</p> : null}
			{results.length ? <ul className="cast-results" aria-live="polite">
				{results.map(r => <li key={r.id}>
					{r.name}
					: <b>{r.total}</b>
					{r.natural === 20 ? ` · ${t("dice.nat20")}` : r.natural === 1 ? ` · ${t("dice.nat1")}` : ""}
				</li>)}
			</ul> : null}
			{higher ? <div className="cast-higher" data-testid="cast-higher">
				<Entries entries={spell.entriesHigherLevel} ctx={{label: spell.name}} />
			</div> : null}
		</div>
	</Modal>;
}
