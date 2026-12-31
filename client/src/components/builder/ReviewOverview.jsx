// The character in short on the builder step "Review": the numbers of the sheet, and what each step gave, with a link to it.
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {coinsText, damageType, spellLevelLabel} from "../../lib/format.js";
import {sheetSpeedText} from "../../lib/speed.js";
import {stepLabel} from "../../lib/builder-steps.js";
import {displayName, fmtMod} from "@shared/util.js";
import {extraDamageText} from "@shared/engine/item-rules.js";
import {abilitiesOf} from "@shared/engine/more-abilities.js";
import {sheetSpells} from "@shared/engine/spell-list.js";

const NONE = "—";
const listText = names => names.filter(Boolean).join(", ") || NONE;

/** The numbers that a player looks at first: [label, value, what is below it]. */
function numbersOf (t, sheet) {
	const {ac, hp, hitDice, speed, pb, pbDie, spellcasting} = sheet;
	const others = Object.entries(speed).filter(([mode, feet]) => mode !== "walk" && mode !== "hover" && feet);
	const casters = spellcasting.classes.filter(block => block.ability);
	return [
		["sheet.hp", hp.max, Object.entries(hitDice).map(([die, n]) => `${n}${die}`).join(" + ")],
		["sheet.ac", ac.value, ac.label === "unarmored" ? t("sheet.unarmored") : ac.label],
		["sheet.initiative", fmtMod(sheet.initiativeDice ?? sheet.initiative)],
		["sheet.speed", speed.walk, others.length ? sheetSpeedText(speed) : t("common.ft")],
		["sheet.pb", pbDie || fmtMod(pb)],
		...casters.map(block => ["sheet.spellDc", block.dc, casters.length > 1 ? block.className : t(`abilityShort.${block.ability}`)]),
	];
}

function Numbers ({sheet}) {
	const t = useT();
	return <div className="review__numbers">{numbersOf(t, sheet).map(([label, value, below], i) => <div key={i} className="stat">
		<div className="label">{t(label)}</div>
		<div className="value">{value}</div>
		{below ? <div className="sub">{below}</div> : null}
	</div>)}</div>;
}

/** Score, modifier and saving throw of each ability. A star marks a save with proficiency. */
function Abilities ({sheet}) {
	const t = useT();
	return <div className="review__abilities">{abilitiesOf(sheet).map(ab => {
		const save = sheet.saves[ab];
		return <div key={ab} className="ability-box">
			<div className="abbr">{t(`abilityShort.${ab}`)}</div>
			<div className="score">{sheet.scores[ab]}</div>
			<div className="mod">{fmtMod(sheet.mod[ab])}</div>
			<div className="small muted">{t("sheet.saveShort")} {fmtMod(save.dice ?? save.total)}{save.prof ? "*" : ""}</div>
		</div>;
	})}</div>;
}

function Attacks ({attacks}) {
	const t = useT();
	return <table className="table review__attacks">
		<thead><tr><th>{t("sheet.attacks")}</th><th>{t("review.toHit")}</th><th>{t("cast.damage")}</th></tr></thead>
		<tbody>{attacks.map(attack => <tr key={attack.id}>
			<td>{attack.name}</td>
			<td>{fmtMod(attack.toHitDice ?? attack.toHit)}</td>
			<td>{attack.damage} {damageType(attack.damageType)}{extraDamageText(attack)}</td>
		</tr>)}</tbody>
	</table>;
}

const classText = ({name, level, subclass}) => `${name} ${level}${subclass ? ` (${subclass.name})` : ""}`;

/** The skills with proficiency and their values. Two stars mark expertise. */
const skillText = (t, sheet) => listText(Object.entries(sheet.skills).filter(([, {prof}]) => prof)
	.map(([skill, {prof, dice, total}]) => `${t(`skill.${skill}`, {fallback: displayName(skill)})} ${fmtMod(dice ?? total)}${prof === 2 ? "**" : ""}`));

const itemText = ({name, qty, equipped}) => `${name}${qty > 1 ? ` ×${qty}` : ""}${equipped ? " (E)" : ""}`;

/** The spells by level: [["Cantrip", "Light, Mending"], …]. A spell that comes from more than one place stands there once. */
function spellLines (result, idx) {
	const levels = new Map();
	for (const {ready, book} of sheetSpells(result, idx)) {
		for (const {spell} of [...ready, ...book]) levels.set(spell.level, (levels.get(spell.level) || new Set()).add(spell.name));
	}
	return [...levels].sort(([a], [b]) => a - b).map(([level, names]) => [spellLevelLabel(level), [...names].join(", ")]);
}

/** What each step gave: [step, [[name or null, text], …]]. */
function rowsOf (t, char, result, idx) {
	const {sheet, features} = result;
	const {tools, languages} = sheet.proficiencies;
	const feats = features.filter(({feat, hiddenInList}) => feat && !hiddenInList).map(({name}) => name);
	const options = features.filter(({origin, feat}) => origin?.type === "optionalfeature" && !feat).map(({name}) => name);
	const spells = spellLines(result, idx);
	const coins = coinsText(char.currency);
	return [
		["class", [[null, listText(sheet.classes.map(classText))], [t("sheet.skills"), skillText(t, sheet)]]],
		["background", [[null, sheet.background?.name || NONE], [t("sheet.feats"), listText(feats)]]],
		["species", [[null, sheet.species?.name || NONE], [t("sheet.languages"), listText(languages.map(displayName))]]],
		["equipment", [
			[null, listText([...sheet.inventory.map(itemText), coins])], ...(tools.length ? [[t("sheet.tools"), listText(tools.map(displayName))]] : []),
		]],
		["spells", spells.length || options.length ? [...(options.length ? [[t("review.options"), listText(options)]] : []), ...spells] : [[null, NONE]]],
		["details", [[null, listText([char.name || t("common.unnamed"), char.details?.alignment])]]],
	];
}

export function ReviewOverview ({id, char, result}) {
	const t = useT();
	const {idx} = useApp();
	const {sheet} = result;
	return <section className="review" aria-label={t("builder.summary")} data-testid="review-overview">
		<Numbers sheet={sheet} />
		<Abilities sheet={sheet} />
		{sheet.attacks.length ? <Attacks attacks={sheet.attacks} /> : null}
		<dl className="review__steps">{rowsOf(t, char, result, idx).map(([step, lines]) => <div key={step}>
			<dt><a href={`#/c/${id}/build/${step}`}>{t(stepLabel(step, char.ruleset))}</a></dt>
			<dd>{lines.map(([name, text]) => <p key={name || ""}>{name ? <b>{name}: </b> : null}{text}</p>)}</dd>
		</div>)}</dl>
		<p className="small muted">{t("review.legend")}</p>
	</section>;
}
