// The dialog "Change the challenge rating" of an NPC: the DM chooses a rating, sees the old and the new values, and takes
// the ones with a check mark. The values are in shared/npc/npc-rating.js. Nothing is stored before "Save" in the form.
import {useId, useMemo, useState} from "react";
import {useT} from "../../i18n/index.js";
import {useGameTables} from "../../lib/game-tables.js";
import {crChoices} from "../../lib/npc-form.js";
import {Modal, Spinner} from "../ui.jsx";
import {NpcChanges} from "./NpcChanges.jsx";
import {applyRating, isBlank, ratingChanges} from "@shared/npc/npc-rating.js";
import {textsWithNumbers} from "@shared/npc/npc-numbers.js";

export function NpcRating ({npc, onApply, onClose}) {
	const t = useT();
	const uid = useId();
	const {tables} = useGameTables();
	const [cr, setCr] = useState("");
	const [turned, setTurned] = useState(() => new Set()); // the rows where the DM has changed the check mark
	const blank = isBlank(npc);
	const {rows, thin} = useMemo(() => (tables && cr ? ratingChanges(npc, cr, tables.monsterAverages) : {rows: [], thin: []}), [npc, cr, tables]);
	const shown = rows.map(row => ({...row, checked: row.checked === undefined ? undefined : row.checked !== turned.has(row.id)}));
	const {next, error} = useMemo(() => {
		if (!rows.length) return {};
		try {
			return {next: applyRating(npc, cr, rows, new Set(shown.filter(x => x.checked).map(x => x.id)))};
		} catch (e) {
			return {error: e.message}; // the texts of an NPC have a limit
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps -- "shown" comes from "rows" and "turned"
	}, [npc, cr, rows, turned]);
	const texts = useMemo(() => (next ? textsWithNumbers(next, {skipSaveDcs: rows.some(x => x.kind === "dc" && !x.hint)}) : []), [next, rows]);

	const labels = {hp: "npc.hp", ac: "npc.ac", dc: "npc.rating.dc", pb: "npc.pb", hit: "npc.rating.hit", damage: "npc.rating.damage"};
	const usual = {hit: "npc.rating.anyHit", damage: "npc.rating.anyDamage", dc: "npc.rating.dc"};
	const listed = shown.map(row => ({
		id: row.id, from: row.from, to: row.to, checked: row.checked, label: t((row.hint ? usual : labels)[row.kind], {name: row.name}),
		note: [
			row.hint ? t("npc.rating.usual") : "", row.own ? t("npc.rating.own") : "",
			row.kind === "dc" && row.name ? t("npc.rating.dcIn", {names: row.name}) : "",
			...row.ratings.map(x => t("npc.rating.thinRow", {cr: x.cr, ratings: x.ratings.join(", ")})),
		].filter(Boolean).join(" · "),
	}));
	return <Modal title={t("npc.rating.open")} onClose={onClose} footer={<>
		<button type="button" className="btn" onClick={onClose}>{t("common.cancel")}</button>
		<button type="button" className="btn btn-primary" disabled={!next} onClick={() => onApply(next)}>{t("npc.rating.apply")}</button>
	</>}>
		<div className="field npc-rating">
			<label htmlFor={`${uid}cr`}>{t("npc.rating.new")}</label>
			<select id={`${uid}cr`} value={cr} onChange={e => {
				setCr(e.target.value);
				setTurned(new Set());
			}}>
				<option value="" disabled>{t("npc.rating.choose")}</option>
				{crChoices(null).filter(x => blank || x !== npc.cr).map(x => <option key={x} value={x}>{x}</option>)}
			</select>
		</div>
		{!cr ? <p>{t("npc.rating.hint")}</p> : !tables ? <p><Spinner label={t("common.loading")} /></p>
		: !rows.length ? <p role="status">{t("npc.rating.none", {ruleset: npc.ruleset})}</p> : <>
			<p>{[
				t(blank ? "npc.rating.blank" : "npc.rating.ratio", {ruleset: npc.ruleset, cr: npc.cr}),
				...thin.map(x => t("npc.rating.thin", {cr: x.cr, ratings: x.ratings.join(", ")}))
			].join(" ")}</p>
			<NpcChanges rows={listed} texts={texts} onToggle={id => setTurned(now => new Set(now.has(id) ? [...now].filter(x => x !== id) : [...now, id]))} />
			<p className="small muted">{t("npc.rating.follow")}</p>
			{error ? <div className="alert alert-danger" role="alert">{error}</div> : null}
		</>}
	</Modal>;
}
