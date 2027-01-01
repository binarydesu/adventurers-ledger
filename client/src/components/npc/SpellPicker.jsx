// The choice of a spell for an NPC, and what a sidekick knows of them.
import {useMemo, useState} from "react";
import {useT} from "../../i18n/index.js";
import {useApp} from "../../lib/app.jsx";
import {Modal} from "../ui.jsx";
import {EntityView} from "../EntityView.jsx";
import {FilterList, spellColumns, spellFilterDefs, spellRow} from "../FilterList.jsx";
import {spellFitsRuleset, spellVersions} from "@shared/engine/rules-version.js";
import {missingSpells, sidekickCasting} from "@shared/npc/sidekick-data.js";
import {canChoose} from "@shared/npc/sidekick.js";
import {displayName, entKey} from "@shared/util.js";

/** How many cantrips and spells a sidekick has, and how many its level allows. */
export function spellCount (t, npc) {
	const {cantrips, spells} = sidekickCasting(npc);
	const c = npc.sidekick.spells.filter(s => !s.level).length;
	return t("side.known", {c, cantrips, s: npc.sidekick.spells.length - c, spells});
}

/** The row of a spell for the list. A spell of the other rules version comes at the end, with a mark. */
function pickerRow (t, idx, spell, key, ruleset) {
	if (spellFitsRuleset(idx, spell, ruleset)) return spellRow(spell, key);
	const mark = <span className="pill">{t("party.rules", {ruleset: ruleset === "2014" ? "2024" : "2014"})}</span>;
	return spellRow(spell, key, {row: {last: true, marks: mark}});
}

/**
 * All spells of the data. The ones of the rules version of the NPC come first. With `caster`, a sidekick that casts spells,
 * these are only the spells that it can choose, and not more than its level allows, until the DM wants all of them.
 */
export function SpellPicker ({title, ruleset, caster = null, onPick, onClose}) {
	const t = useT();
	const {idx, setPopover} = useApp();
	const [all, setAll] = useState(false);
	const casting = useMemo(() => (caster ? sidekickCasting(caster) : null), [caster]);
	const known = new Set(caster?.sidekick.spells.map(s => entKey(s.name, s.source)));
	const left = caster && !all ? missingSpells(caster) : null;
	const isFull = spell => Boolean(left) && left[spell.level ? "spells" : "cantrips"] <= 0;
	const only = all ? null : casting;
	const rows = useMemo(
		() => [...idx.spells].filter(([, spell]) => !only || canChoose(only, spell)).map(([key, spell]) => {
			const row = pickerRow(t, idx, spell, key, ruleset);
			return {...row, values: {...row.values, rules: spellVersions(idx, spell)}};
		}),
		[idx, ruleset, only, t],
	);
	const filters = useMemo(() => spellFilterDefs(rows, t), [rows, t]);
	const hint = () => t(casting.role.classes.length ? "side.pick.hint" : "side.pick.noRole", {
		classes: casting.role.classes.map(displayName).join(", "),
		level: casting.maxLevel,
	});
	const action = {
		label: r => t(known.has(r.key) ? "side.pick.known" : "common.add"),
		disabled: r => known.has(r.key) || isFull(r.entity.entity),
		onClick: r => onPick(r.entity.entity),
	};
	return <Modal title={title} onClose={onClose} variant="picker">
		<div className="picker__limits">
			{casting ? <>
				<p>{hint()} {t("npc.spell.hint", {ruleset})}</p>
				<p role="status"><b>{spellCount(t, caster)}</b>{left && Math.min(left.cantrips, left.spells) <= 0 ? ` ${t("side.pick.full")}` : ""}</p>
				<label className="row small"><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} /> {t("side.pick.all")}</label>
			</> : <p>{t("npc.spell.hint", {ruleset})}</p>}
		</div>
		<FilterList kind="spell" ruleset={ruleset} rows={rows} columns={spellColumns(t)} filters={filters} onShow={r => setPopover(r.entity)}
			renderDetail={r => <EntityView kind="spell" entity={r.entity.entity} />} action={action} />
	</Modal>;
}
