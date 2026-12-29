// The groups of the NPC form with the numbers and words of the stat block: defense, speed, abilities, skills, senses and
// resistances.
import {useT} from "../../i18n/index.js";
import {ownCount, takeBack} from "../../lib/npc-form.js";
import {SIGN} from "../MonsterStat.jsx";
import {Group} from "./fields.jsx";
import {canCompute} from "@shared/npc/npc-values.js";
import {MOVES, STAT_LIMITS} from "@shared/monster-stat.js";
import {ABILITIES, SKILLS, abilityMod, displayName} from "@shared/util.js";

export function DefenseGroup ({fields}) {
	const t = useT();
	const {uid, form, set, bind, problem, field, value} = fields;
	// New hit dice replace an overwritten formula.
	const setDice = text => set(now => ({...takeBack(now, "hpDice"), dice: text}));
	return <Group title={t("npc.defenseTitle")}>
		<div className="npc-fields">
			{field("ac", t("npc.ac"), {maxLength: STAT_LIMITS.ac, cls: "npc-full", placeholder: t("npc.acExample")})}
			<div className="field">
				<label htmlFor={`${uid}dice`}>{t("npc.dice")}</label>
				<input type="text" autoComplete="off" inputMode="numeric" maxLength={3} {...bind("dice", form.dice, setDice)} />
				{problem("dice")}
			</div>
			{value("hp", t("npc.hp"), {inputMode: "numeric", maxLength: 5})}
			{value("hpDice", t("npc.hpDice"), {maxLength: 100, cls: "npc-wide", placeholder: t("npc.hpDiceExample")})}
		</div>
	</Group>;
}

export function SpeedGroup ({fields}) {
	const t = useT();
	const {form, set, number} = fields;
	return <Group title={t("npc.speeds")}>
		<div className="npc-fields npc-fields--short">
			{MOVES.map(k => <div key={k}>{number(k, t(`npc.speed.${k}`), {maxLength: 3})}</div>)}
			<label className="npc-check"><input type="checkbox" checked={form.hover} onChange={e => set({hover: e.target.checked})} /> {t("npc.hover")}</label>
		</div>
	</Group>;
}

/** One ability score with its modifier and its saving throw. */
function AbilityBox ({fields, ability: a, score}) {
	const t = useT();
	const {uid, form, set, bind, bindValue, own} = fields;
	const name = t(`ability.${a}`);
	const proficient = t("npc.saveProficient", {ability: name});
	const saveOf = t("npc.saveOf", {ability: name});
	const setProficient = e => set(now => ({saves: ABILITIES.filter(x => (x === a ? e.target.checked : now.saves.includes(x)))}));
	return <div className="ability-box">
		<label className="abbr" htmlFor={`${uid}${a}`}>{t(`abilityShort.${a}`)}</label>
		<input type="text" inputMode="numeric" maxLength={2} autoComplete="off" {...bind(a)} />
		<div className="mod">{SIGN(abilityMod(score))}</div>
		<span className="npc-save">
			<input type="checkbox" aria-label={proficient} title={proficient} checked={form.saves.includes(a)} onChange={setProficient} />
			<label className="abbr" htmlFor={`${uid}save.${a}`}>{t("npc.save")}</label>
			{own(`save.${a}`, saveOf)}
		</span>
		<input type="text" maxLength={20} autoComplete="off" aria-label={saveOf} {...bindValue(`save.${a}`)} />
	</div>;
}

export function AbilitiesGroup ({fields, data}) {
	const t = useT();
	const {form, problem} = fields;
	const overwritten = ownCount(form);
	const computed = () => {
		if (overwritten) return t(overwritten === 1 ? "npc.own.one" : "npc.own", {n: overwritten});
		return t(data.sidekick ? "npc.computed.sidekick" : "npc.computed");
	};
	return <Group title={t("npc.abilities")}>
		<div className="npc-abilities">{ABILITIES.map(a => <AbilityBox key={a} fields={fields} ability={a} score={data[a]} />)}</div>
		{ABILITIES.map(a => <div key={a}>{problem(a)}{problem(`save.${a}`)}</div>)}
		<p className="small muted npc-computed" role="status">{computed()}</p>
	</Group>;
}

/** A row of the skills: the proficiency, the value, and what `children` has at the end. */
function SkillRow ({fields, field: key, name, level, onLevel, children}) {
	const t = useT();
	const {uid, bindValue, own, problem} = fields;
	const levels = key === "initiative" ? [0, 1, 2] : [1, 2];
	return <div className="npc-skill">
		<label htmlFor={`${uid}${key}`}>{name}</label>
		{canCompute(key) ? <select aria-label={t("npc.level", {name})} value={level} onChange={e => onLevel(Number(e.target.value))}>
			{levels.map(n => <option key={n} value={n}>{t(`npc.level.${n}`)}</option>)}
		</select> : <span />}
		<input type="text" maxLength={20} autoComplete="off" {...bindValue(key)} />
		<span className="npc-skill__own">{own(key, name)}</span>
		<span>{children}</span>
		{problem(key)}
	</div>;
}

export function SkillsGroup ({fields}) {
	const t = useT();
	const {form, set} = fields;
	const others = Object.keys(SKILLS).filter(k => !form.skills.some(x => x.key === k));
	const setLevel = (key, level) => set(now => ({skills: now.skills.map(x => (x.key === key ? {...x, level} : x))}));
	const remove = key => set(now => ({...takeBack(now, `skill.${key}`), skills: now.skills.filter(y => y.key !== key)}));
	const add = e => {
		const key = e.target.value;
		set(now => ({skills: [...now.skills, {key, level: 1}]}));
	};
	return <Group title={t("npc.skills")}>
		<div className="npc-skills">
			<SkillRow key="initiative" fields={fields} field="initiative" name={t("comp.initiative")} level={form.initiative}
				onLevel={level => set({initiative: level})} />
			{form.skills.map(x => {
				const label = t("npc.removeName", {name: displayName(x.key)});
				return <SkillRow key={`skill.${x.key}`} fields={fields} field={`skill.${x.key}`} name={displayName(x.key)} level={x.level}
					onLevel={level => setLevel(x.key, level)}>
					<button type="button" className="plain-btn" aria-label={label} title={label} onClick={() => remove(x.key)}>✕</button>
				</SkillRow>;
			})}
		</div>
		{others.length && form.skills.length < 20 ? <select className="npc-add-skill" aria-label={t("npc.addSkill")} value="" onChange={add}>
			<option value="">+ {t("npc.addSkill")}</option>
			{others.map(k => <option key={k} value={k}>{displayName(k)}</option>)}
		</select> : null}
	</Group>;
}

export function SensesGroup ({fields}) {
	const t = useT();
	const {field, value} = fields;
	return <Group title={t("npc.sensesTitle")}>
		<div className="npc-fields">
			{field("senses", t("comp.senses"), {maxLength: 2000, cls: "npc-most", placeholder: t("npc.sensesExample")})}
			{value("passive", t("npc.passive"), {inputMode: "numeric", maxLength: 2})}
			{field("languages", t("comp.languages"), {maxLength: 3000, cls: "npc-full", placeholder: t("npc.languagesExample")})}
		</div>
	</Group>;
}

const RESISTANCES = [["resist", "comp.resist"], ["immune", "comp.immune"], ["vulnerable", "comp.vulnerable"], ["conditionImmune", "comp.conditionImmune"]];

export function ResistGroup ({fields}) {
	const t = useT();
	const {field} = fields;
	const example = key => t(key === "conditionImmune" ? "npc.conditionExample" : "npc.damageExample");
	return <Group title={t("npc.resistTitle")}>
		<div className="npc-fields">
			{RESISTANCES.map(([key, label]) => <div key={key} className="npc-wide">
				{field(key, t(label), {maxLength: STAT_LIMITS.defense, placeholder: example(key)})}
			</div>)}
		</div>
		<p className="small muted">{t("npc.commas")}</p>
	</Group>;
}
