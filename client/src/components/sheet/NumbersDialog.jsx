// Where the numbers of the sheet come from: each value with its parts, and each roll with what changes it. The dialog is
// the way to these reasons without a mouse, because a title shows only with one.
import {Fragment} from "react";
import {d20Tags} from "@shared/engine/roll-mods.js";
import {displayName, fmtMod} from "@shared/util.js";
import {abilitiesOf} from "@shared/engine/more-abilities.js";
import {useT} from "../../i18n/index.js";
import {Modal} from "../ui.jsx";
import {DiceReasons, RollReasons} from "./RollReasons.jsx";
import {partName, reasonName} from "./reason-text.js";
import {SourceName} from "./SourceName.jsx";

/** The parts of a value as in partsText, with the names as links to their rules. */
function Parts ({parts, isTotal}) {
	const t = useT();
	return parts.map((part, i) => {
		let word = <SourceName name={part.name} />;
		if (!part.name) word = partName(t, {...part, from: null});
		return <Fragment key={i}>
			{i ? ", " : ""}{word}{!part.name && part.from ? <> (<SourceName name={part.from} />)</> : null} {isTotal && !i ? part.value : fmtMod(part.value)}
		</Fragment>;
	});
}

/** One value: {name, total, parts, isTotal, tags, mods, isDamage}. `isTotal` is for a value without a sign, such as the armor class. */
function NumberRow ({row: {name, total, parts, isTotal = false, tags, mods, isDamage = false}, rollMods}) {
	const t = useT();
	return <li className="number-row">
		<span className="number-row__name">{name}</span>
		<b className="number-row__total">{isTotal ? total : fmtMod(total)}</b>
		<span className="number-row__why small">
			<span className="muted">{parts.length ? <Parts parts={parts} isTotal={isTotal} /> : t("why.nothing")}</span>
			{isDamage ? <DiceReasons mods={rollMods} tags={d20Tags.damage} /> : null}
			{tags ? <RollReasons mods={[...rollMods, ...(mods || [])]} tags={tags} /> : null}
		</span>
	</li>;
}

function NumberGroup ({title, rows, rollMods}) {
	if (!rows.length) return null;
	return <section>
		<h4 className="section-title">{title}</h4>
		<ul className="list-plain number-list">{rows.map((row, i) => <NumberRow key={i} row={row} rollMods={rollMods} />)}</ul>
	</section>;
}

/** The values for the fight. The ones of a form are on its stat block. */
function mainRows (sheet, t) {
	const casters = (sheet.spellcasting?.classes || []).filter(block => block.ability);
	const ofClass = (key, block) => (casters.length > 1 ? `${t(`sheet.${key}`)} (${block.className})` : t(`sheet.${key}`));
	const [way, ...others] = sheet.ac.parts;
	const acParts = way?.label ? [{...way, name: t("sheet.unarmored")}, ...others] : sheet.ac.parts;
	return [
		{name: t("sheet.ac"), total: sheet.ac.value, parts: acParts, isTotal: true},
		{name: t("sheet.initiative"), total: sheet.initiative, parts: sheet.initiativeParts, tags: d20Tags.initiative},
		{name: t("sheet.speed"), total: sheet.speed.walk, parts: sheet.speedParts, isTotal: true},
		...casters.flatMap(block => [
			{name: ofClass("spellAttack", block), total: block.attack, parts: block.attackParts, tags: d20Tags.spellAttack},
			{name: ofClass("spellDc", block), total: block.dc, parts: block.dcParts, isTotal: true},
		]),
		{name: t("sheet.deathSaves"), total: sheet.deathSave.total, parts: sheet.deathSave.parts, tags: d20Tags.deathSave},
	];
}

const attackRowsOf = (sheet, t) => sheet.attacks.flatMap(a => [
	{name: `${a.name}: ${t("sheet.toHit")}`, total: a.toHit, parts: a.toHitParts, tags: d20Tags.attack(a.ability), mods: a.mods},
	...(a.damage ? [{
		name: `${a.name}: ${t("sheet.damage")}`, total: a.damageParts.reduce((all, {value}) => all + value, 0), parts: a.damageParts, isDamage: true,
	}] : []),
]);

/** What has no effect now, and what takes the effect away: "Poisoned: no effect, immune by Periapt". */
function WithoutEffect ({list}) {
	const t = useT();
	return <section>
		<h4 className="section-title">{t("why.withoutEffect")}</h4>
		{list.map((one, i) => <p key={i} className="small">{reasonName(t, one)}: {t("why.takenAway", {by: one.by.join(", ") || t("why.part.custom")})}</p>)}
	</section>;
}

export function NumbersDialog ({sheet, onClose}) {
	const t = useT();
	const {rollMods} = sheet;
	const groups = [
		["why.main", mainRows(sheet, t)],
		["sheet.attacks", attackRowsOf(sheet, t)],
		["why.saves", abilitiesOf(sheet).map(ability => ({
			name: t(`ability.${ability}`), ...sheet.saves[ability], tags: d20Tags.save(ability),
		}))],
		["sheet.skills", Object.entries(sheet.skills).map(([skill, value]) => ({
			name: t(`skill.${skill}`, {fallback: displayName(skill)}), ...value, tags: d20Tags.skill(skill, value.ability),
		}))],
		["toolChecks.title", sheet.tools.map(({name, ability, checks}) => ({
			name: `${displayName(name)} (${t(`abilityShort.${ability}`)})`, ...checks[ability], tags: d20Tags.tool(ability),
		}))],
		["movement.jumps", ["long", "high"].map(kind => ({
			name: t(`movement.${kind}Jump`), total: sheet.jumps[kind].run, parts: sheet.jumps[kind].parts, isTotal: true,
		}))],
		["sheet.passives", Object.entries(sheet.passives.parts).map(([skill, parts]) => ({
			name: t(`sheet.passive.${skill}`), total: sheet.passives[skill], parts, isTotal: true,
		}))],
	];
	return <Modal title={t("why.title")} onClose={onClose}
		footer={<button type="button" className="btn btn-primary" onClick={onClose}>{t("common.done")}</button>}>
		<p className="small muted">{t("why.help")}</p>
		{sheet.withoutEffect ? <WithoutEffect list={sheet.withoutEffect} /> : null}
		{groups.map(([key, rows]) => <NumberGroup key={key} title={t(key)} rows={rows} rollMods={rollMods} />)}
	</Modal>;
}
