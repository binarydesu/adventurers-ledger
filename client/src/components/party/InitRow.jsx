// One row of the initiative list of the DM.
import {useState} from "react";
import {useT} from "../../i18n/index.js";
import {currentHp} from "../../lib/hp-input.js";
import {fmtMod} from "@shared/util.js";
import {changeHp, MAX_TEMP_HP} from "@shared/hp-change.js";
import {isRunning, moveCombatant, removeCombatant, setInits} from "@shared/initiative.js";
import {DieIcon, Icon, IntField} from "../ui.jsx";
import {HpField} from "../HpField.jsx";
import {Token} from "../Token.jsx";
import {bonusOf, hasStat, rollInit} from "./init-helpers.js";
import {Conditions} from "./InitConditions.jsx";
import {InitInput, nextOpenField} from "./InitInput.jsx";

/** The name of the undo step for each kind of change of the hit points. */
const HP_STEPS = {damage: "damage", heal: "heal", set: "hp", temp: "temp", setTemp: "temp"};

/** The name, what kind of combatant it is, its numbers and what the players see of its name. */
function RowName ({c, facts, onRead, onReveal}) {
	const t = useT();
	let tag = null;
	if (c.kind === "pc") tag = <span className="tag tag-optional">{t("init.player")}</span>;
	else if (c.sidekick) tag = <span className="tag tag-optional">{t("side.title")}</span>;
	return <span className="init-row__who">
		<Token path={c.token} />
		<span>
			{hasStat(c)
				? <button type="button" className="plain-btn attack-name" title={t("common.details")} onClick={() => onRead(c)}>
					<b>{c.name}</b>{"\u00a0"}<span className="small muted" aria-hidden="true">ⓘ</span>
				</button>
				: <b>{c.name}</b>}
			{tag}
			{c.hidden ? <span className="tag tag-off">{t("init.hidden")}</span> : null}
			{facts.length ? <span className="small muted init-row__facts">{facts.join(" · ")}</span> : null}
			{c.playersName ? <span className="small muted init-row__names">
				{t(c.revealed ? "init.realShown" : "init.playersSee", {name: c.playersName})}{" "}
				<button type="button" className="rd__ref" aria-label={t(c.revealed ? "init.hideRealOf" : "init.showRealOf", {name: c.name})} onClick={onReveal}>
					{t(c.revealed ? "init.hideReal" : "init.showReal")}
				</button>
			</span> : null}
		</span>
	</span>;
}

/** The buttons of a row: conditions, up and down, hide and remove. `step` names a step for the undo. */
function RowTools ({c, i, count, change, patch, step, onMark}) {
	const t = useT();
	const name = key => t(key, {name: c.name});
	const move = (by, key) => change(now => moveCombatant(now, c.id, by), step(key));
	return <span className="init-row__tools">
		{c.characterId
			? null
			: <button type="button" className="btn btn-sm" aria-haspopup="dialog" aria-label={name("init.conditionsOf")} onClick={() => onMark(c.id)}>
				{t("sheet.conditions")}
			</button>}
		<button type="button" className="btn btn-sm" aria-label={name("init.up")} title={name("init.up")} disabled={i === 0}
			onClick={() => move(-1, "up")}>{"↑"}</button>
		<button type="button" className="btn btn-sm" aria-label={name("init.down")} title={name("init.down")} disabled={i === count - 1}
			onClick={() => move(1, "down")}>{"↓"}</button>
		<button type="button" className={`btn btn-sm${c.hidden ? " active" : ""}`} aria-pressed={c.hidden} aria-label={name("init.hide")}
			title={name("init.hide")} onClick={() => patch({hidden: !c.hidden}, step(c.hidden ? "show" : "hide"))}>
			<Icon name={c.hidden ? "eyeoff" : "eye"} size={15} />
		</button>
		<button type="button" className="btn btn-sm" aria-label={name("init.removeOne")} title={name("init.removeOne")}
			onClick={() => change(now => removeCombatant(now, c.id), step("remove"))}>{"✕"}</button>
	</span>;
}

/** The numbers of a combatant in short: the bonus, the armor class and the hit points of a character. */
function factsOf (c, member, bonus, t) {
	const ac = c.kind === "npc" ? c.ac : member?.summary?.ac;
	const life = member ? `${currentHp(member.state, member.summary?.hpMax) ?? "?"}/${member.summary?.hpMax ?? "?"}` : null;
	const facts = [bonus ? t("init.bonus", {n: fmtMod(bonus)}) : null, ac != null ? t("init.acOf", {n: ac}) : null, life ? t("init.hpOf", {n: life}) : null];
	return facts.filter(Boolean);
}

/**
 * One combatant of the list of the DM. `onRead(combatant)` opens the stat block of a monster. A monster that the DM typed
 * has no key. `onMark(id)` opens the conditions. `sidekickHp(c, op, step)` changes the hit points of a sidekick at its card.
 */
export function CombatantRow ({c, i, init, party, member, change, sidekickHp, onRead, onMark}) {
	const t = useT();
	const running = isRunning(init);
	const [open, setOpen] = useState(false); // a phone shows the tools of a row only on demand
	const current = running && i === init.turn;
	/** The name of a step with this combatant, for the undo. */
	const step = (key, values) => t(`init.step.${key}`, {name: c.name, ...values});
	const patch = (fields, name) => change(now => ({...now, combatants: now.combatants.map(x => (x.id === c.id ? {...x, ...fields} : x))}), name);
	// One value counts for the whole group.
	const setValue = value => change(now => {
		const together = now.combatants.filter(x => x.id === c.id || (c.group && x.group === c.group));
		return setInits(now, Object.fromEntries(together.map(x => [x.id, value])));
	}, step(value == null ? "noInit" : "init", {n: value}));
	const hp = op => {
		const name = step(HP_STEPS[op.kind], {n: op.n});
		if (c.sidekick) return changeHp(c, c.hpMax, op) === null ? false : sidekickHp(c, op, name);
		if (op.kind === "set") return patch({hp: op.n, hpMax: c.hpMax == null ? op.n : c.hpMax}, name);
		if (c.hpMax == null) return false;
		const next = changeHp(c, c.hpMax, op);
		return next === null ? false : patch({hp: next.hp, tempHp: next.tempHp || undefined}, name);
	};
	const bonus = bonusOf(party, c, member);
	const rollLabel = t("init.rollFor", {name: c.name});
	const reveal = () => patch({revealed: !c.revealed}, step(c.revealed ? "hideReal" : "showReal"));
	const hasHp = c.kind === "npc" && !(c.sidekick && c.hpMax == null);
	return <div className={`init-row${current ? " current" : ""}${c.hidden ? " hiddenc" : ""}`} data-open={open || undefined}
		aria-current={current ? "true" : undefined}>
		<span className="init-row__val">
			<InitInput value={c.init} label={t("init.valueOf", {name: c.name})} onCommit={setValue} onNext={nextOpenField} />
			<button type="button" className="btn init-die" aria-label={rollLabel} title={rollLabel} onClick={() => setValue(rollInit(bonus))}>
				<DieIcon />
			</button>
		</span>
		<RowName c={c} facts={factsOf(c, member, bonus, t)} onRead={onRead} onReveal={reveal} />
		<button type="button" className="btn btn-sm init-row__more" aria-expanded={open} aria-label={t("init.more", {name: c.name})}
			onClick={() => setOpen(!open)}>{"⋯"}</button>
		<span className="init-row__hp">{hasHp ? <>
			<HpField value={c.hp ?? ""} label={t("init.hpField", {name: c.name})} title={t("init.hpHint")} who={c.name} onApply={hp} />
			{c.hpMax == null ? null : <>
				<span className="small muted">/ {c.hpMax}</span>
				<label className="hp-temp-field">
					<span className="small muted">{t("sheet.tempHp")}</span>
					<IntField className="hp-temp" min={0} max={MAX_TEMP_HP} value={c.tempHp || 0} aria-label={t("init.tempHpField", {name: c.name})}
						onCommit={n => hp({kind: "setTemp", n})} />
				</label>
			</>}
		</> : null}</span>
		<RowTools c={c} i={i} count={init.combatants.length} change={change} patch={patch} step={step} onMark={onMark} />
		<Conditions c={c} member={member} />
	</div>;
}
