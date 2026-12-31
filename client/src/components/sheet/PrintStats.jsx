// The first printed page of a character: the numbers of the sheet.
import {useT} from "../../i18n/index.js";
import {ABILITIES, fmtMod, displayName} from "@shared/util.js";
import {abilitiesOf} from "@shared/engine/more-abilities.js";
import {extraDamageText} from "@shared/engine/item-rules.js";
import {timeText} from "@shared/engine/attack-time.js";
import {coinsText, damageType} from "../../lib/format.js";
import {sheetSpeedText} from "../../lib/speed.js";

/** The saving throws and the abilities that only some rules have. */
function Abilities ({sheet: s}) {
	const t = useT();
	const saveOf = a => `${fmtMod(s.saves[a].dice ?? s.saves[a].total)}${s.saves[a].prof ? "*" : ""}`;
	return <>
		<table className="rd__table"><thead><tr>{ABILITIES.map(a => <th key={a}>{t(`abilityShort.${a}`)}</th>)}</tr></thead><tbody>
			<tr>{ABILITIES.map(a => <td key={a}><b>{s.scores[a]}</b> ({fmtMod(s.mod[a])})</td>)}</tr>
			<tr>{ABILITIES.map(a => <td key={a}>{t("sheet.saves")} {fmtMod(s.saves[a].dice ?? s.saves[a].total)}{s.saves[a].prof ? "*" : ""}</td>)}</tr>
		</tbody></table>
		{abilitiesOf(s).slice(ABILITIES.length).map(a => <p key={a}>
			<b>{t(`ability.${a}`)}:</b> {s.scores[a]} ({fmtMod(s.mod[a])}), {t("pdf.save")} {saveOf(a)}
		</p>)}
	</>;
}

/** Skills, passive values, proficiencies and defenses. */
function Traits ({sheet: s}) {
	const t = useT();
	const skillText = ([k, v]) => {
		let mark = "";
		if (v.prof === 2) mark = "**";
		else if (v.prof) mark = "*";
		return `${t(`skill.${k}`, {fallback: displayName(k)})} ${fmtMod(v.dice ?? v.total)}${mark}`;
	};
	const passives = ["perception", "investigation", "insight"].map(p => `${t(`sheet.passive.${p}`)} ${s.passives[p]}`).join(", ");
	const senses = Object.keys(s.senses).length ? `; ${Object.entries(s.senses).map(([k, v]) => `${k} ${v} ft.`).join(", ")}` : "";
	const {armor, weapons, weaponNames, tools, languages} = s.proficiencies;
	return <>
		<p><b>{t("sheet.skills")}:</b> {Object.entries(s.skills).map(skillText).join(", ")}</p>
		<p><b>{t("sheet.passives")}:</b> {passives}{senses}</p>
		<p>
			<b>{t("sheet.proficiencies")}:</b> {[...armor, ...weapons, ...weaponNames, ...tools].map(displayName).join(", ")}.{" "}
			<b>{t("sheet.languages")}:</b> {languages.map(displayName).join(", ")}
		</p>
		{s.resist.length ? <p><b>{t("sheet.resistances")}:</b> {s.resist.join(", ")}</p> : null}
		{s.immune.length || s.conditionImmune.length
			? <p><b>{t("sheet.immunities")}:</b> {[...s.immune, ...s.conditionImmune].join(", ")}</p>
			: null}
		{s.vulnerable.length ? <p><b>{t("sheet.vulnerabilities")}:</b> {s.vulnerable.join(", ")}</p> : null}
	</>;
}

function Attacks ({attacks}) {
	const t = useT();
	return <>
		<h4 className="rd__h rd__h--1">{t("sheet.attacks")}</h4>
		<table className="rd__table"><tbody>{attacks.map(a => <tr key={a.id}>
			<td>{a.name}</td>
			<td>{fmtMod(a.toHitDice ?? a.toHit)}</td>
			<td>
				{a.damage} {damageType(a.damageType)}{a.versatile ? ` / ${a.versatile}` : ""}
				{a.thrownDamage ? ` / ${a.thrownDamage} ${t("sheet.thrown")}` : ""}{extraDamageText(a)}
			</td>
			<td>{[...(a.when ? [timeText(a.when, t)] : []), ...a.mastery].join(", ")}</td>
		</tr>)}</tbody></table>
	</>;
}

function Resources ({resources}) {
	const t = useT();
	const textOf = r => {
		if (r.unlimited) return `${r.name}: ${t("sheet.unlimited")}`;
		const more = r.max > 20 ? ` (${r.max})` : "";
		return `${r.name}: ${"☐".repeat(Math.min(r.max, 20))}${more} (${t(`sheet.recharge.${r.recharge}`)})`;
	};
	return <><h4 className="rd__h rd__h--1">{t("sheet.resources")}</h4><p>{resources.map(textOf).join("; ")}</p></>;
}

export function PrintStats ({char, sheet: s}) {
	const t = useT();
	const d = char.details || {};
	const classes = s.classes.map(c => `${c.name} ${c.level}${c.subclass ? ` (${c.subclass.name})` : ""}`).join(" / ");
	const hitDice = Object.entries(s.hitDice).map(([k, v]) => `${v}${k}`).join(" + ");
	const itemText = i => `${i.name}${i.qty > 1 ? ` ×${i.qty}` : ""}${i.equipped ? " (E)" : ""}${i.attuned ? " (A)" : ""}`;
	return <div className="print-page">
		<div className="stats">
			<div className="stats__name"><span>{char.name}</span><span className="src">{char.ruleset}</span></div>
			<div className="stats__sub">{[s.species?.name, classes, s.background?.name, d.alignment].filter(Boolean).join(" · ")}</div>
			<dl className="stats__meta">
				<dt>{t("sheet.ac")}</dt><dd>{s.ac.value}</dd>
				<dt>{t("sheet.hp")}</dt><dd>{s.hp.max} ({hitDice})</dd>
				<dt>{t("sheet.speed")}</dt><dd>{sheetSpeedText(s.speed)}</dd>
				<dt>{t("sheet.initiative")}</dt><dd>{fmtMod(s.initiativeDice ?? s.initiative)}</dd>
				<dt>{t("sheet.pb")}</dt><dd>{s.pbDie ? `${s.pbDie} (${fmtMod(s.pb)})` : fmtMod(s.pb)}</dd>
			</dl>
			<Abilities sheet={s} />
			<Traits sheet={s} />
			<Attacks attacks={s.attacks} />
			{s.resources.length ? <Resources resources={s.resources} /> : null}
			<h4 className="rd__h rd__h--1">{t("sheet.inventory")}</h4>
			<p>{s.inventory.length ? `${s.inventory.map(itemText).join(", ")}. ` : ""}{coinsText(char.currency)}</p>
		</div>
	</div>;
}
