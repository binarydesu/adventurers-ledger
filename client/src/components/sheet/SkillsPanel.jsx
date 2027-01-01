// Skills, passive values, senses and proficiencies: under the ability cards, or in an own tab on a phone.
import {useT} from "../../i18n/index.js";
import {displayName} from "@shared/util.js";
import {d20Tags} from "@shared/engine/roll-mods.js";
import {RollBonus} from "../RollBonus.jsx";
import {RollReasons} from "./RollReasons.jsx";
import {defenseText} from "./reason-text.js";
import {SourceName} from "./SourceName.jsx";
import {rollNoteText} from "./effect-text.js";
import {ToolChecks} from "./ToolChecks.jsx";

function SkillRow ({skill, value, rollMods, rollSkill}) {
	const t = useT();
	const name = t(`skill.${skill}`, {fallback: displayName(skill)});
	// `prof` is 2 with expertise, else 1 or 0.
	let dot = "";
	let proficiency = "";
	if (value.prof === 2) {
		dot = " exp";
		proficiency = t("sheet.expertise");
	} else if (value.prof) {
		dot = " on";
		proficiency = t("sheet.proficient");
	}
	const tags = d20Tags.skill(skill, value.ability);
	return <li>
		<button type="button" className="roll-row" onClick={e => rollSkill(e, skill)}>
			<span className={`prof-dot${dot}`} title={proficiency} />
			<span className="grow">
				{name} <span className="small muted">({t(`abilityShort.${value.ability}`)})</span>
				<RollReasons mods={rollMods} tags={tags} plain />
			</span>
			<span className="roll-value">
				<RollBonus value={value.dice ?? value.total} mods={rollMods} tags={tags} />
			</span>
		</button>
	</li>;
}

/** What the player has to decide at a roll, such as advantage only against being charmed. The numbers do not have it. */
function RollNotes ({notes}) {
	const t = useT();
	return <section data-testid="roll-notes">
		<h4 className="section-title">{t("rollNotes.title")}</h4>
		{notes.map((note, i) => <p key={i} className="small roll-note"><b><SourceName name={note.name} />:</b> {rollNoteText(t, note)}</p>)}
	</section>;
}

const names = list => list.map(displayName).join(", ");

export function SkillsPanel ({sheet, rollSkill, roll, modeOf, children = null}) {
	const t = useT();
	const {proficiencies} = sheet;
	const passives = ["perception", "investigation", "insight"].map(p => `${t(`sheet.passive.${p}`)} ${sheet.passives[p]}`);
	const defenses = [["sheet.resistances", ["resist"]], ["sheet.immunities", ["immune", "conditionImmune"]], ["sheet.vulnerabilities", ["vulnerable"]]]
		.map(([key, kinds]) => [key, kinds.map(kind => defenseText(t, sheet, kind)).filter(Boolean).join(", ")])
		.filter(([, text]) => text);
	return <div className="panel skills-panel"><div className="panel__body">
		{children}
		<h4 className="section-title">{t("sheet.skills")}</h4>
		<ul className="list-plain roll-list skill-list">
			{Object.entries(sheet.skills).map(([skill, value]) => <SkillRow key={skill} skill={skill} value={value} rollMods={sheet.rollMods}
				rollSkill={rollSkill} />)}
		</ul>
		<ToolChecks sheet={sheet} roll={roll} modeOf={modeOf} />
		{sheet.rollNotes ? <RollNotes notes={sheet.rollNotes} /> : null}
		<h4 className="section-title">{t("sheet.passives")}</h4>
		<p className="small">{passives.join(" · ")}</p>
		{Object.keys(sheet.senses).length
			? <p className="small"><b>{t("sheet.senses")}:</b> {Object.entries(sheet.senses).map(([k, v]) => `${displayName(k)} ${v} ft.`).join(", ")}</p>
			: null}
		{defenses.map(([key, text]) => <p key={key} className="small"><b>{t(key)}:</b> {text}</p>)}
		<h4 className="section-title">{t("sheet.proficiencies")}</h4>
		<p className="small"><b>{t("sheet.armor")}:</b> {names(proficiencies.armor) || "—"}<br />
			<b>{t("sheet.weapons")}:</b> {names([...proficiencies.weapons, ...proficiencies.weaponNames]) || "—"}<br />
			<b>{t("sheet.tools")}:</b> {names(proficiencies.tools) || "—"}<br />
			<b>{t("sheet.languages")}:</b> {names(proficiencies.languages) || "—"}</p>
	</div></div>;
}
