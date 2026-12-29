// The dialog "Choose actions": one list with all weapons, spells, features and items of a character. A line with
// a check mark stands in the main list of the box "Actions". The others are small buttons below it. The rules are in @shared/engine/actions.js.
import {useMemo, useState} from "react";
import {useT} from "../../i18n/index.js";
import {spellLevelLabel} from "../../lib/format.js";
import {Modal} from "../ui.jsx";
import {originGroup} from "./ActionRows.jsx";
import {ACTION_TYPES, actionChoices, actionItems, setAction} from "@shared/engine/actions.js";
import {timeText} from "@shared/engine/attack-time.js";

const PARTS = ["weapons", "spells", "features", "others"];
const HEADS = {weapons: "sheet.actions.weapons", spells: "sheet.actions.spells", features: "sheet.actions.featuresItems", others: "sheet.actions.others"};

/** What stands below the name of a line. */
function lineNote (line, t) {
	const {row, part} = line;
	if (part === "weapons") {
		const {reach, when} = row.attack;
		return [t(reach ? "sheet.actions.melee" : "sheet.actions.ranged"), ...(when ? [timeText(when, t)] : [])].join(" · ");
	}
	if (part === "spells") return [row.spell.level ? spellLevelLabel(row.spell.level) : t("sheet.cantrips"), row.origin.name].filter(Boolean).join(" · ");
	return [row?.from, originGroup(row ? row.origin : line.origin, t)].filter(Boolean).join(" · ");
}

function Line ({line, onSet}) {
	const t = useT();
	const [picked, setPicked] = useState(null); // the group for a line that is not in the main list
	const type = line.on ? line.type : picked || line.type;
	return <li className="effect-row action-line">
		<label className="action-line__name"><input type="checkbox" checked={line.on} onChange={() => onSet(line.on ? null : type)} />
			<span><b>{line.name}</b><span className="small muted effect-row__text">{lineNote(line, t)}</span></span></label>
		{line.types.length > 1 ? <select aria-label={t("sheet.actions.groupOf", {name: line.name})} value={type}
			onChange={e => (line.on ? onSet(e.target.value) : setPicked(e.target.value))}>
			{ACTION_TYPES.filter(x => line.types.includes(x)).map(x => <option key={x} value={x}>{t(`sheet.actionType.${x}`)}</option>)}
		</select> : <span className="small muted">{t(`sheet.actionType.${type}`)}</span>}
	</li>;
}

export function ActionPicker ({char, sheet, features, update, onClose}) {
	const t = useT();
	const [q, setQ] = useState("");
	const lines = useMemo(() => actionChoices(sheet, [
		...features, ...actionItems(sheet.inventory, char.ruleset)
	], char.actionList), [sheet, features, char.ruleset, char.actionList]);
	const isSmall = line => !line.on && line.part !== "others";
	// A line that the player puts into the main list stays in view until the next click on a button above the list.
	const [only, setOnly] = useState(null);
	const needle = q.trim().toLowerCase();
	const shown = lines.filter(line => (!only || only.has(line.id)) && (!needle || `${line.name} ${line.row?.from || ""}`.toLowerCase().includes(needle)));
	const count = lines.filter(isSmall).length;
	const button = (active, label, onClick) => <button type="button" className={`btn btn-sm${active ? " active" : ""}`} aria-pressed={active} onClick={onClick}>
		{label}
	</button>;
	return <Modal title={t("sheet.actions.choose")} onClose={onClose}
		footer={<button type="button" className="btn btn-primary" onClick={onClose}>{t("common.done")}</button>}>
		<div className="effect-picker action-picker">
			<p className="small muted">{t("sheet.actions.chooseHelp")}</p>
			<input type="search" placeholder={t("sheet.actions.search")} aria-label={t("sheet.actions.search")} value={q}
				onChange={e => setQ(e.target.value)} />
			<div className="row action-picker__filter">
				{button(!only, t("common.all"), () => setOnly(null))}
				{button(Boolean(only), t("sheet.actions.smallOnly", {n: count}), () => setOnly(new Set(lines.filter(isSmall).map(line => line.id))))}
			</div>
			{shown.length ? null : <p className="small muted" role="status">{t(needle ? "sheet.actions.noMatch" : "sheet.actions.noneSmall")}</p>}
			{PARTS.map(part => [part, shown.filter(line => line.part === part)]).filter(([, list]) => list.length).map(([part, list]) => <section key={part}
				aria-label={t(HEADS[part])}>
				<h4 className="section-title">{t(HEADS[part])}</h4>
				{part === "others" ? <p className="small muted">{t("sheet.actions.othersHelp")}</p> : null}
				<ul className="list-plain">{list.map(line => <Line key={line.id} line={line} onSet={type => update(setAction(char, line, type))} />)}</ul>
			</section>)}
		</div>
	</Modal>;
}
