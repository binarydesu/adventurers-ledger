// Printer-friendly character sheet (use the browser's "Save as PDF").
import {useEffect, useMemo, useState} from "react";
import {useApp} from "../lib/app.jsx";
import {useT} from "../i18n/index.js";
import {useCharacter} from "../lib/character.js";
import {Spinner} from "../components/ui.jsx";
import {Entries} from "../components/Entries.jsx";
import {ABILITIES, fmtMod, displayName} from "@shared/util.js";
import {abilitiesOf} from "@shared/engine/more-abilities.js";
import {sheetSpells} from "@shared/engine/spell-list.js";
import {pointsText} from "@shared/sheet-pdf.js";
import {spellLevelLabel, coinsText, damageType} from "../lib/format.js";
import {sheetSpeedText} from "../lib/speed.js";
import {downloadSheetPdf} from "../lib/pdf-download.js";
import {OfficialSheetDialog} from "../components/OfficialSheetDialog.jsx";
import {SpellCards} from "../components/SpellCards.jsx";

export function PrintPage ({id}) {
	const t = useT();
	const {idx, toast} = useApp();
	const C = useCharacter(id);
	const [official, setOfficial] = useState(false);
	const [view, setView] = useState("sheet");
	const spells = useMemo(() => (C.result && idx ? sheetSpells(C.result, idx) : []), [C.result, idx]);
	useEffect(() => {
		document.title = C.char?.name ? `${C.char.name} - ${t("app.name")}` : t("app.name");
		return () => (document.title = t("app.name"));
	}, [C.char?.name, t]);
	if (C.error) return <div className="alert alert-danger" role="alert">{C.error} <a href="#/">{t("nav.roster")}</a></div>;
	if (!C.char || !C.result) return <Spinner label={t("common.loading")} />;
	const {char, result} = C;
	const s = result.sheet;
	const missing = s.spellcasting.missing;
	const {points} = s.spellcasting;
	const slots = points ? [] : s.spellcasting.slots;
	const hasSlots = slots.some(n => n) || Boolean(s.spellcasting.pact);
	const spellRows = list => list.map(({key, spell, from}) => <div key={key} data-spell={key}><b>{spell.name}</b> <i className="small">({[spellLevelLabel(spell.level), ...from].join(", ")})</i><Entries entries={spell.entries} /></div>);
	const d = char.details || {};
	const hasSpells = spells.some(x => x.ready.length || x.book.length);
	const choice = hasSpells ? <div className="row no-print mb print-choice" role="group" aria-label={t("cards.what")}>
		{["sheet", "cards"].map(v => <button key={v} type="button" className={`btn${view === v ? " active" : ""}`} aria-pressed={view === v} onClick={() => setView(v)}>{t(`cards.view.${v}`)}</button>)}
		{view === "cards" ? <a href={`#/c/${id}/sheet`}>{t("common.back")}</a> : null}
	</div> : null;
	if (hasSpells && view === "cards") return <div className="print">{choice}<SpellCards result={result} idx={idx} spells={spells} /></div>;
	return <div className="print">
		{choice}
		<div className="row no-print mb"><button className="btn btn-primary" onClick={() => window.print()}>{t("sheet.print")}</button><button className="btn" onClick={() => downloadSheetPdf({char, result, idx, t, toast})}>{t("pdf.download")}</button><button className="btn" onClick={() => setOfficial(true)}>{t("pdf.official.button")}</button><a href={`#/c/${id}/sheet`}>{t("common.back")}</a></div>
		{official ? <OfficialSheetDialog char={char} result={result} idx={idx} onClose={() => setOfficial(false)} /> : null}
		<div className="print-page">
			<div className="stats">
				<div className="stats__name"><span>{char.name}</span><span className="src">{char.ruleset}</span></div>
				<div className="stats__sub">{[s.species?.name, s.classes.map(c => `${c.name} ${c.level}${c.subclass ? ` (${c.subclass.name})` : ""}`).join(" / "), s.background?.name, d.alignment].filter(Boolean).join(" · ")}</div>
				<dl className="stats__meta">
					<dt>{t("sheet.ac")}</dt><dd>{s.ac.value}</dd>
					<dt>{t("sheet.hp")}</dt><dd>{s.hp.max} ({Object.entries(s.hitDice).map(([k, v]) => `${v}${k}`).join(" + ")})</dd>
					<dt>{t("sheet.speed")}</dt><dd>{sheetSpeedText(s.speed)}</dd>
					<dt>{t("sheet.initiative")}</dt><dd>{fmtMod(s.initiativeDice ?? s.initiative)}</dd>
					<dt>{t("sheet.pb")}</dt><dd>{s.pbDie ? `${s.pbDie} (${fmtMod(s.pb)})` : fmtMod(s.pb)}</dd>
				</dl>
				<table className="rd__table"><thead><tr>{ABILITIES.map(a => <th key={a}>{t(`abilityShort.${a}`)}</th>)}</tr></thead><tbody>
					<tr>{ABILITIES.map(a => <td key={a}><b>{s.scores[a]}</b> ({fmtMod(s.mod[a])})</td>)}</tr>
					<tr>{ABILITIES.map(a => <td key={a}>{t("sheet.saves")} {fmtMod(s.saves[a].dice ?? s.saves[a].total)}{s.saves[a].prof ? "*" : ""}</td>)}</tr>
				</tbody></table>
				{abilitiesOf(s).slice(ABILITIES.length).map(a => <p key={a}><b>{t(`ability.${a}`)}:</b> {s.scores[a]} ({fmtMod(s.mod[a])}), {t("pdf.save")} {fmtMod(s.saves[a].dice ?? s.saves[a].total)}{s.saves[a].prof ? "*" : ""}</p>)}
				<p><b>{t("sheet.skills")}:</b> {Object.entries(s.skills).map(([k, v]) => `${t(`skill.${k}`, {fallback: displayName(k)})} ${fmtMod(v.dice ?? v.total)}${v.prof === 2 ? "**" : v.prof ? "*" : ""}`).join(", ")}</p>
				<p><b>{t("sheet.passives")}:</b> {["perception", "investigation", "insight"].map(p => `${t(`sheet.passive.${p}`)} ${s.passives[p]}`).join(", ")}{Object.keys(s.senses).length ? `; ${Object.entries(s.senses).map(([k, v]) => `${k} ${v} ft.`).join(", ")}` : ""}</p>
				<p><b>{t("sheet.proficiencies")}:</b> {[...s.proficiencies.armor, ...s.proficiencies.weapons, ...s.proficiencies.weaponNames, ...s.proficiencies.tools].map(displayName).join(", ")}. <b>{t("sheet.languages")}:</b> {s.proficiencies.languages.map(displayName).join(", ")}</p>
				{s.resist.length ? <p><b>{t("sheet.resistances")}:</b> {s.resist.join(", ")}</p> : null}
				{s.immune.length || s.conditionImmune.length ? <p><b>{t("sheet.immunities")}:</b> {[...s.immune, ...s.conditionImmune].join(", ")}</p> : null}
				<h4 className="rd__h rd__h--1">{t("sheet.attacks")}</h4>
				<table className="rd__table"><tbody>{s.attacks.map(a => <tr key={a.id}><td>{a.name}</td><td>{fmtMod(a.toHitDice ?? a.toHit)}</td><td>{a.damage} {damageType(a.damageType)}{a.versatile ? ` / ${a.versatile}` : ""}{a.thrownDamage ? ` / ${a.thrownDamage} ${t("sheet.thrown")}` : ""}</td><td>{a.mastery.join(", ")}</td></tr>)}</tbody></table>
				{s.resources.length ? <><h4 className="rd__h rd__h--1">{t("sheet.resources")}</h4><p>{s.resources.map(r => (r.unlimited ? `${r.name}: ${t("sheet.unlimited")}` : `${r.name}: ${"☐".repeat(Math.min(r.max, 20))}${r.max > 20 ? ` (${r.max})` : ""} (${t(`sheet.recharge.${r.recharge}`)})`)).join("; ")}</p></> : null}
				<h4 className="rd__h rd__h--1">{t("sheet.inventory")}</h4>
				<p>{s.inventory.length ? `${s.inventory.map(i => `${i.name}${i.qty > 1 ? ` ×${i.qty}` : ""}${i.equipped ? " (E)" : ""}${i.attuned ? " (A)" : ""}`).join(", ")}. ` : ""}{coinsText(char.currency)}</p>
			</div>
		</div>
		{spells.length || missing.length ? <div className="print-page" data-testid="print-spells"><div className="stats">
			<div className="stats__name"><span>{t("sheet.spellcasting")}</span></div>
			{points ? <p>{t("points.title")}: {pointsText(t, points)}</p> : null}
			{hasSlots ? <p>{t("sheet.slots")}: {slots.map((n, i) => (n ? `${spellLevelLabel(i + 1)} ${"☐".repeat(n)}` : null)).filter(Boolean).join("  ")}{s.spellcasting.pact ? `  ${t("sheet.pactSlots", {level: s.spellcasting.pact.level})} ${"☐".repeat(s.spellcasting.pact.count)}` : ""}</p> : null}
			{spells.map(({block: b, ready, book}) => <div key={b?.classKey || "other"}>
				<h4 className="rd__h rd__h--1">{b ? `${b.className}${b.ability ? ` (${t("sheet.spellDc")} ${b.dc}, ${t("sheet.spellAttack")} ${fmtMod(b.attackDice ?? b.attack)})` : ""}` : t("sheet.otherSpells")}</h4>
				{spellRows(ready)}
				{book.length ? <><h4 className="rd__h rd__h--2">{t("pdf.spellbook")}</h4>{spellRows(book)}</> : null}
			</div>)}
			{missing.length ? <p>{t("sheet.missingSpellsLine", {spells: missing.map(m => `${m.name} (${m.source}, ${m.from.name})`).join(", ")})}</p> : null}
		</div></div> : null}
		<div className="print-page"><div className="stats">
			<div className="stats__name"><span>{t("sheet.features")}</span></div>
			{result.features.filter(f => !f.hiddenInList).map((f, i) => <div key={i}><h4 className="rd__h rd__h--2">{f.name}</h4><Entries entries={f.entries} /></div>)}
			{d.backstory ? <><h4 className="rd__h rd__h--1">{t("details.backstory")}</h4><p style={{whiteSpace: "pre-wrap"}}>{d.backstory}</p></> : null}
		</div></div>
	</div>;
}
