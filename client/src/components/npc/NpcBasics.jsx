// The first group of the NPC form: name, kind, challenge rating, picture and note.
import {useT} from "../../i18n/index.js";
import {useApp} from "../../lib/app.jsx";
import {crChoices, sizeChoices} from "../../lib/npc-form.js";
import {Group} from "./fields.jsx";
import {NpcPicture} from "./NpcPicture.jsx";
import {LevelButton} from "./SidekickGroup.jsx";
import {NPC_LIMITS} from "@shared/npc/npc.js";
import {sidekickClasses} from "@shared/npc/sidekick.js";

/** Where the NPC comes from, and which rules version it has when this can surprise. */
function Origin ({from, ruleset, startRuleset, partyRuleset}) {
	const t = useT();
	const lines = [
		from ? t("npc.copyOf", {name: from.name}) : "",
		ruleset === partyRuleset ? "" : t("npc.otherRules", {ruleset: partyRuleset}),
		ruleset === startRuleset ? "" : t("npc.rulesChanged", {ruleset}),
	];
	return <p className="small muted npc-origin">{lines.filter(Boolean).join(" ")}</p>;
}

/** Why another dialog cannot open yet, or null. An empty form has no marked field: it only waits for the name. */
function wrongHint (form, errors) {
	const wrong = Object.keys(errors);
	if (!wrong.length) return null;
	return wrong.length === 1 && wrong[0] === "name" && !form.name.trim() ? "side.nameFirst" : "side.wrong";
}

/**
 * `start` has the fields as the form opened, and `from` is the monster that the NPC is a copy of. The buttons call
 * `onPickPicture`, `onRating` (the dialog for another challenge rating) and `onMakeSidekick`.
 */
export function NpcBasics ({fields, data, start, from, party, onPickPicture, onRating, onMakeSidekick}) {
	const t = useT();
	const {idx} = useApp();
	const {form, set, errors, bind, problem, field, value, choice, uid} = fields;
	const wrong = Object.keys(errors).length > 0;
	return <Group title={t("npc.basics")}>
		<div className="npc-fields">
			{field("name", t("npc.name"), {maxLength: NPC_LIMITS.name, cls: "npc-wide"})}
			{choice("size", t("comp.col.size"), sizeChoices(start.size))}
			<div className="field">
				<label htmlFor={`${uid}ruleset`}>{t("npc.rules")}</label>
				<select {...bind("ruleset")}><option>2014</option><option>2024</option></select>
			</div>
			{field("kind", t("npc.kind"), {maxLength: 100, placeholder: t("npc.kindExample")})}
			{field("tags", t("npc.tags"), {maxLength: 200, placeholder: t("npc.tagsExample")})}
			{choice("cr", t("npc.cr"), crChoices(start.cr).map(x => [x, x]))}
			{value("pb", t("npc.pb"), {maxLength: 3})}
			{field("playersName", t("npc.playersName"), {
				maxLength: NPC_LIMITS.name, cls: "npc-wide", placeholder: t("common.optional"), hint: t("npc.playersNameHint"),
			})}
			<NpcPicture form={form} error={problem("token")} onPick={onPickPicture} onRemove={() => set({token: ""})} />
		</div>
		{data.sidekick ? null : <div className="row mb">
			<button type="button" className="btn btn-sm" aria-haspopup="dialog" onClick={onRating}>{t("npc.rating.open")}</button>
		</div>}
		<div className="field">
			<label htmlFor={`${uid}note`}>{t("npc.note")}</label>
			<textarea {...bind("note")} rows={3} maxLength={NPC_LIMITS.note} placeholder={t("npc.noteExample")} />
		</div>
		<Origin from={from} ruleset={data.ruleset} startRuleset={start.ruleset} partyRuleset={party.ruleset} />
		{!data.sidekick && sidekickClasses(idx).length ? <div className="row side-make">
			<LevelButton label={t("side.make")} disabled={wrong} onClick={onMakeSidekick} />
			<span className="small muted">{t(wrongHint(form, errors) || "side.makeHint")}</span>
		</div> : null}
	</Group>;
}
