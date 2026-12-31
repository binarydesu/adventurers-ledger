// What a companion or a form can do, on the sheet. All text from the data is rendered as text, never as HTML.
import {useMemo} from "react";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {RollBonus} from "../RollBonus.jsx";
import {SIGN} from "../MonsterStat.jsx";
import {ABILITIES, abilityMod} from "@shared/util.js";
import {d20Expr} from "@shared/dice.js";
import {monsterAttacks, formExtras, plainEntry} from "@shared/engine/companions.js";
import {damageType} from "../../lib/format.js";
import {CriticalDamage, CriticalFrom, useCritical} from "../CriticalDamage.jsx";

/** The columns of every table of attacks, so that the boxes of a page line up with each other. */
function AttackColumns () {
	return <colgroup><col className="attack-cols__name" /><col className="attack-cols__hit" /><col /><col className="attack-cols__range" /></colgroup>;
}

/** Damage of each hit: no alternative to it, and no extra under a condition. */
const isAlways = damage => !damage.or && !damage.extra;

/** The damage of a critical hit. Two alternatives are one group. Damage after a failed saving throw is not part of the hit. */
const criticalRolls = damage => damage.filter(d => !/\bsav(?:e|ing)\b/i.test(d.when || ""))
	.map((d, i, list) => ({dice: d.expr, ...(d.or || list[i + 1]?.or ? {group: "either"} : {})}));

/**
 * What a monster can do, in the columns of the Attacks table of the sheet: to hit, damage and range. Its further
 * actions and its traits follow, with their text across the columns. A click on a name shows the full text.
 * `own` is the sheet of the character in a form: its effects and conditions count for the rolls.
 */
export function MonsterActions ({stat, roll, who, modeOf, own}) {
	const t = useT();
	const toHit = a => a.toHit + (own?.effectBonus.attack || 0);
	const {setPopover, criticalRule: rule} = useApp();
	const attacks = useMemo(() => monsterAttacks(stat), [stat]);
	const extras = useMemo(() => formExtras(stat, attacks), [stat, attacks]);
	const title = (name, entries) => <button type="button" className="plain-btn attack-name" title={t("common.details")}
		onClick={() => setPopover({kind: "feature", entity: {name, entries}})}><b>{name}</b> <span className="small muted">ⓘ</span></button>;
	const {critical, rolled} = useCritical();
	const attack = async (e, a, i) => {
		const opts = {expression: d20Expr(toHit(a)), label: `${who}: ${a.name} attack`, kind: "attack", mode: modeOf?.(e)};
		rolled(i, await roll(opts), own?.formCritical?.from);
	};
	const criticalRoll = (a, {dice}) => {
		const label = t("sheet.criticalOf", {name: `${who}: ${a.name}`}).slice(0, 80);
		return roll({expression: dice, label, kind: "damage", critical: true});
	};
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
							onClick={e => attack(e, a, i)}>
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
						{critical?.of === i ? <CriticalDamage key={critical.roll} rule={rule} onRoll={one => criticalRoll(a, one)}
							rolls={criticalRolls(a.damage)} /> : null}
						<CriticalFrom critical={own?.formCritical} />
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
export function MonsterMini ({stat, roll, who, modeOf}) {
	const t = useT();
	return <div className="mon-mini">
		<div className="mon-mini__row">
			<span><b>{t("comp.ac")}</b> {stat.ac ?? "—"}</span>
			<span><b>{t("comp.speed")}</b> {stat.speedText}</span>
			<span><b>{t("comp.cr")}</b> {stat.cr ?? "—"}</span>
		</div>
		<div className="mon-mini__abil">{ABILITIES.map((a, i) => {
			const mod = abilityMod(stat.abil[i]);
			return <button key={a} type="button" className="ability-box ability-box--btn" title={t("sheet.rollCheck")}
				onClick={e => roll({
					expression: d20Expr(mod), label: `${who}: ${t(`ability.${a}`)} check`, kind: "check", mode: modeOf?.(e)
				})}>
				<span className="abbr">{t(`abilityShort.${a}`)}</span>
				<span className="score">{stat.abil[i]}</span>
				<span className="small muted">{SIGN(mod)}</span>
			</button>;
		})}</div>
		<MonsterActions stat={stat} roll={roll} who={who} modeOf={modeOf} />
	</div>;
}
