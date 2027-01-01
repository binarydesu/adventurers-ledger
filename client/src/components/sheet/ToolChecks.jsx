// The checks with tools: one row for each tool that the character is proficient with or carries. The player picks the ability,
// because the DM names it in the 2014 rules, and because the 2024 rules allow another one.
import {useState} from "react";
import {d20Expr} from "@shared/dice.js";
import {d20Tags} from "@shared/engine/roll-mods.js";
import {displayName, fmtMod} from "@shared/util.js";
import {useT} from "../../i18n/index.js";
import {RollBonus} from "../RollBonus.jsx";
import {RollReasons} from "./RollReasons.jsx";
import {partsText} from "./reason-text.js";

/** The dot of a proficiency: "" without one, " on", or " exp" with Expertise, and its word. */
const DOTS = [["", ""], [" on", "sheet.proficient"], [" exp", "sheet.expertise"]];

function ToolRow ({tool: {name, level, ability: usual, checks}, sheet, roll, modeOf}) {
	const t = useT();
	const [ability, setAbility] = useState(usual);
	const check = checks[ability];
	const label = displayName(name);
	const tags = d20Tags.tool(ability);
	const [dot, word] = DOTS[level];
	const value = check.dice ?? check.total;
	return <li className="tool-row">
		<button type="button" className="roll-row" title={partsText(t, check.parts)}
			onClick={e => roll({expression: d20Expr(value), label, kind: "check", tags, mode: modeOf(e)})}>
			<span className={`prof-dot${dot}`} title={word ? t(word) : ""} />
			<span className="grow">{label}<RollReasons mods={sheet.rollMods} tags={tags} plain /></span>
			<span className="roll-value"><RollBonus value={value} mods={sheet.rollMods} tags={tags} /></span>
		</button>
		<select aria-label={t("toolChecks.abilityOf", {name: label})} value={ability} onChange={e => setAbility(e.target.value)}>
			{Object.entries(checks).map(([ab, {total}]) => <option key={ab} value={ab}>{`${t(`abilityShort.${ab}`)} ${fmtMod(total)}`}</option>)}
		</select>
	</li>;
}

export function ToolChecks ({sheet, roll, modeOf}) {
	const t = useT();
	if (!sheet.tools.length) return null;
	return <section data-testid="tool-checks">
		<h4 className="section-title">{t("toolChecks.title")}</h4>
		<ul className="list-plain roll-list">{sheet.tools.map(tool => <ToolRow key={tool.name} tool={tool} sheet={sheet} roll={roll} modeOf={modeOf} />)}</ul>
		<p className="small muted">{t(`toolChecks.help.${sheet.ruleset === "2014" ? "2014" : "2024"}`)}</p>
	</section>;
}
