// The printed page with the spells of a character.
import {useT} from "../../i18n/index.js";
import {fmtMod} from "@shared/util.js";
import {pointsText} from "@shared/pdf/sheet-pdf.js";
import {spellLevelLabel} from "../../lib/format.js";
import {Entries} from "../Entries.jsx";

const spellRows = list => list.map(({key, spell, from}) => <div key={key} data-spell={key}>
	<b>{spell.name}</b> <i className="small">({[spellLevelLabel(spell.level), ...from].join(", ")})</i><Entries entries={spell.entries} />
</div>);

export function PrintSpells ({spellcasting, spells}) {
	const t = useT();
	const {missing, points, pact} = spellcasting;
	const slots = points ? [] : spellcasting.slots;
	const hasSlots = slots.some(n => n) || Boolean(pact);
	const boxes = slots.map((n, i) => (n ? `${spellLevelLabel(i + 1)} ${"☐".repeat(n)}` : null)).filter(Boolean).join("  ");
	const headOf = b => {
		if (!b) return t("sheet.otherSpells");
		if (!b.ability) return `${b.className}`;
		return `${b.className} (${t("sheet.spellDc")} ${b.dc}, ${t("sheet.spellAttack")} ${fmtMod(b.attackDice ?? b.attack)})`;
	};
	return <div className="print-page" data-testid="print-spells"><div className="stats">
		<div className="stats__name"><span>{t("sheet.spellcasting")}</span></div>
		{points ? <p>{t("points.title")}: {pointsText(t, points)}</p> : null}
		{hasSlots ? <p>
			{t("sheet.slots")}: {boxes}{pact ? `  ${t("sheet.pactSlots", {level: pact.level})} ${"☐".repeat(pact.count)}` : ""}
		</p> : null}
		{spells.map(({block: b, ready, book}) => <div key={b?.classKey || "other"}>
			<h4 className="rd__h rd__h--1">{headOf(b)}</h4>
			{spellRows(ready)}
			{book.length ? <><h4 className="rd__h rd__h--2">{t("pdf.spellbook")}</h4>{spellRows(book)}</> : null}
		</div>)}
		{missing.length
			? <p>{t("sheet.missingSpellsLine", {spells: missing.map(m => `${m.name} (${m.source}, ${m.from.name})`).join(", ")})}</p>
			: null}
	</div></div>;
}
