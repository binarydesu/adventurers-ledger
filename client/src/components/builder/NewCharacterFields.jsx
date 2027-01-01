// The fields of the page for a new character.
import {useT} from "../../i18n/index.js";
import {STATIC} from "../../lib/edition.js";
import {sourceText} from "../../lib/source-text.js";
import {entKey} from "@shared/util.js";
import {classKey} from "@shared/engine/data-index.js";
import {stepLabel} from "../../lib/builder-steps.js";
import {coreFirst} from "@shared/engine/core-books.js";
import {IntField} from "../ui.jsx";
import {INVITE, NOTHING} from "./new-party.js";

/** Party, rules version, name and level. "Guided" picks the level and the name in the builder. */
export function BasicFields ({method, choice, name, onName, level, onLevel}) {
	const t = useT();
	const {parties, invited, partyId, setPartyId, party, ruleset, setRuleset, setLock} = choice;
	return <div className="new-fields">
		{STATIC && !parties.length && !invited?.name ? null : <div className="field field--party"><label htmlFor="nc-party">{t("new.party")}</label>
			<select id="nc-party" value={partyId} onChange={e => setPartyId(e.target.value)}>
				<option value="">{t("new.noParty")}</option>
				{invited?.name ? <option value={INVITE}>{invited.name} ({invited.ruleset})</option> : null}
				{parties.map(p => <option key={p.id} value={p.id}>{p.name} ({p.ruleset})</option>)}
			</select>
		</div>}
		<div className="field"><label htmlFor="nc-rules">{t("new.ruleset")}</label>
			<select id="nc-rules" value={ruleset} disabled={Boolean(party)} onChange={e => {
				setRuleset(e.target.value);
				setLock(NOTHING);
			}}>
				<option value="2024">{t("new.ruleset.2024")}</option>
				<option value="2014">{t("new.ruleset.2014")}</option>
			</select>
		</div>
		<div className="field field--name">
			<label htmlFor="nc-name">{t("details.name")}</label>
			<input id="nc-name" type="text" value={name} maxLength={80} onChange={e => onName(e.target.value)}
				placeholder={method === "guided" ? "" : t("details.randomName")} />
		</div>
		{method === "guided" ? null : <div className="field field--level">
			<label htmlFor="nc-level">{t("new.level")}</label>
			<IntField id="nc-level" min={1} max={20} value={level} onCommit={onLevel} />
		</div>}
	</div>;
}

/** A list of one kind of entries. `entries` are [key, name, source]. */
function PickField ({id, label, value, onChange, empty, entries, idx, disabled}) {
	return <div className="field field--wide">
		<label htmlFor={id}>{label}</label>
		<select id={id} value={value} disabled={disabled} onChange={e => onChange(e.target.value)} aria-label={label}>
			<option value="">{empty}</option>
			{entries.map(([key, name, source]) => <option key={key} value={key}>{name} ({sourceText(idx, source)})</option>)}
		</select>
	</div>;
}

const entryOf = e => [entKey(e.name, e.source), e.name, e.source];

/**
 * Class, species and background. "Random" can leave each one open. `options` are the ones that are allowed.
 * `waits`: the rules of the party are not here yet, and they decide what is allowed.
 */
export function LockFields ({method, options, lock, setLock, idx, waits}) {
	const t = useT();
	const random = method === "random";
	const {ruleset} = options.ev;
	const sorted = list => [...list].sort(coreFirst(ruleset));
	return <div className="new-fields">
		<PickField id="nc-cls" label={t("builder.step.class")} value={lock.cls} onChange={cls => setLock({...lock, cls})}
			idx={idx} disabled={waits} empty={random ? t("new.anyClass") : t("new.choose")}
			entries={sorted(options.classes).map(c => [classKey(c), c.name, c.source])} />
		<PickField id="nc-species" label={t(stepLabel("species", ruleset))} value={lock.species} onChange={species => setLock({...lock, species})}
			idx={idx} disabled={waits} empty={random ? t(ruleset === "2014" ? "new.anyRace" : "new.anySpecies") : t("new.choose")}
			entries={sorted(options.species.filter(r => !options.olderSpecies.has(r))).map(entryOf)} />
		<PickField id="nc-bg" label={t("builder.step.background")} value={lock.bg} onChange={bg => setLock({...lock, bg})}
			idx={idx} disabled={waits} empty={random ? t("new.anyBackground") : t("new.choose")}
			entries={sorted(options.backgrounds).map(entryOf)} />
	</div>;
}
