// One encounter of the planner: its head, and below it the group, the difficulty, the monsters, the note and the loot.
import {useState} from "react";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {npcType} from "../../lib/monster-list.js";
import {DieIcon, Icon} from "../ui.jsx";
import {LootGenerator} from "./LootGenerator.jsx";
import {Difficulty, Rating} from "./EncounterDifficulty.jsx";
import {Group} from "./EncounterGroup.jsx";
import {MonsterTable} from "./EncounterMonsters.jsx";
import {Suggestions} from "./EncounterSuggestions.jsx";
import {asRow, kindsOf, withFacts} from "./encounter-monsters.js";
import {assess, carriesTreasure} from "@shared/engine/encounter.js";
import {ENCOUNTER_LIMITS, fighters} from "@shared/encounter-plan.js";
import {crToNumber} from "@shared/util.js";

const IDEAS = 12;

function Note ({value, onSave, t}) {
	const [text, setText] = useState(value);
	const [last, setLast] = useState(0);
	const idea = () => {
		const n = 1 + ((last + Math.floor(Math.random() * (IDEAS - 1))) % IDEAS); // never the same one twice in a row
		setLast(n);
		const next = `${text.trim()}${text.trim() ? "\n" : ""}${t(`enc.idea.${n}`)}`.slice(0, ENCOUNTER_LIMITS.note);
		setText(next);
		onSave(next);
	};
	return <div className="enc-note">
		<textarea rows={3} maxLength={ENCOUNTER_LIMITS.note} value={text} placeholder={t("enc.notePlaceholder")} aria-label={t("enc.note")}
			onChange={e => setText(e.target.value)} onBlur={() => text !== value && onSave(text)} />
		<button type="button" className="btn btn-sm btn-dice" onClick={idea}><DieIcon /> {t("enc.idea")}</button>
	</div>;
}

/** The prepared loot drop of the encounter, or the generator that suggests one for its monsters. */
function EncounterLoot ({party, drop, levels, topCr, monsters, onDrop, onKeep}) {
	const t = useT();
	const {idx} = useApp();
	if (drop) {
		return <p className="row wrap">
			<span>{t("enc.lootReady", {name: drop.name, n: drop.entries.length})}</span>{" "}
			<button type="button" className="btn btn-sm" onClick={() => onDrop(drop.id, true)}>{t("enc.lootOpen")}</button>
		</p>;
	}
	const level = levels.length ? Math.round(levels.reduce((a, b) => a + b, 0) / levels.length) : 1;
	const carries = ({entry, npc}) => {
		if (npc) return carriesTreasure({type: npcType(npc)});
		return !entry || carriesTreasure(entry, idx?.sourceById.get(entry.source.toLowerCase())?.edition);
	};
	const fought = monsters.length ? monsters.map(m => ({cr: crToNumber(m.cr), count: m.count, carries: carries(m)})) : null;
	return <LootGenerator party={party} level={level} cr={topCr} monsters={fought} onKeep={onKeep} />;
}

/**
 * The card of one encounter. `data` is what useEncounters gives: the monsters, the tables and the functions for a change.
 * `shown` is the open card, and `suggesting` is what the DM chose about the suggestions, or nothing.
 */
export function EncounterCard ({
	encounter, data, party, sidekicks, drop, shown, suggesting, sending, tokenOf,
	onToggle, onSuggest, onToInitiative, onRemove, onAdd, onAward, onRead, onDrop, onKeepLoot,
}) {
	const t = useT();
	const {tables, entries, byKey, npcById, save} = data;
	const {levels, helpers} = fighters(encounter, party.members, sidekicks);
	const monsters = encounter.monsters.map(m => withFacts(m, byKey, npcById));
	const gone = monsters.filter(m => m.deleted);
	const result = assess({levels, monsters, ruleset: party.ruleset, tables});
	const canSuggest = Boolean(result.budgets) && entries.length > 0;
	const suggest = canSuggest && (suggesting ?? !monsters.length);
	const later = monsters.reduce((n, m) => n + (m.arrives ? m.count : 0), 0);
	const deleteLabel = t("loot.deleteName", {name: encounter.name});
	const canAward = party.leveling?.mode === "xp" && result.xp && party.members.length;
	const award = () => onAward({xp: result.xp, share: true, absent: encounter.absent, guests: encounter.guests.length + helpers.length});
	const useSuggestion = picked => save(encounter.id, () => ({monsters: picked.map(m => asRow(m, m.count))}));
	const goneNames = () => [...kindsOf(gone).values()].map(m => m.name).join(", ");
	const body = () => <div className="loot__body">
		<Group encounter={encounter} party={party} sidekicks={sidekicks} save={change => save(encounter.id, change)} t={t} />
		<Difficulty result={result} later={later} ruleset={party.ruleset} t={t} />
		{monsters.length ? <MonsterTable encounter={encounter} monsters={monsters} tables={tables} tokenOf={tokenOf} changes={data} onRead={onRead}
			t={t} /> : null}
		{gone.length ? <p className="small muted">{t("enc.deletedHint", {names: goneNames()})}</p> : null}
		<div className="row wrap enc__buttons">
			<button type="button" className="btn btn-sm" onClick={onAdd}>+ {t("enc.addMonster")}</button>
			{canSuggest ? <button type="button" className="btn btn-sm" aria-expanded={suggest} onClick={() => onSuggest(!suggest)}>
				{t("enc.suggest")}
			</button> : null}
			{canAward ? <button type="button" className="btn btn-sm" aria-haspopup="dialog" onClick={award}>{t("enc.giveXp")}</button> : null}
		</div>
		{suggest ? <Suggestions entries={entries} levels={levels} party={party} tables={tables} hasMonsters={monsters.length > 0}
			onRead={onRead} t={t} onUse={useSuggestion} /> : null}
		<h4 className="treasury__sub">{t("enc.note")}</h4>
		<Note key={encounter.id} value={encounter.note} onSave={note => save(encounter.id, () => ({note}))} t={t} />
		<h4 className="treasury__sub">{t("enc.loot")}</h4>
		<EncounterLoot party={party} drop={drop} levels={levels} topCr={result.benchmark?.top || null} monsters={monsters} onDrop={onDrop}
			onKeep={onKeepLoot} />
	</div>;
	return <section className="loot__drop enc" aria-label={encounter.name}>
		<div className="row loot__head">
			<button type="button" className="plain-btn loot__name" aria-expanded={shown} onClick={onToggle}>
				<span aria-hidden="true">{shown ? "▾" : "▸"}</span> <b>{encounter.name}</b>{" "}
				<span className="small muted">{t("enc.count", {n: result.count})}</span>
			</button>
			<Rating result={result} t={t} />
			<span className="grow" />
			<button type="button" className="btn btn-sm btn-primary" disabled={monsters.length === gone.length || sending} title={t("enc.toInitiativeHelp")}
				onClick={onToInitiative}>{t("enc.toInitiative")}</button>
			<button type="button" className="btn btn-sm" aria-label={deleteLabel} title={deleteLabel} onClick={onRemove}>
				<Icon name="trash" size={15} />
			</button>
		</div>
		{shown ? body() : null}
	</section>;
}
