// The builder steps "Background" and "Species".
import {useMemo} from "react";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {originFilterDefs, originValues} from "../../lib/origin-filters.js";
import {stepLabel, stepOf} from "../../lib/builder-steps.js";
import {pick} from "@shared/engine/decisions.js";
import {abilitiesOf} from "@shared/engine/more-abilities.js";
import {coreFirst} from "@shared/engine/core-books.js";
import {entKey} from "@shared/util.js";
import {ListDetail} from "../ListDetail.jsx";
import {EntityImage, EntityView} from "../EntityView.jsx";
import {ChoiceList} from "./Choices.jsx";
import {PickStep} from "./PickStep.jsx";

function BaseAbilitiesInline ({result}) {
	const t = useT();
	return <div className="small muted mb">{abilitiesOf(result.sheet).map(ab => `${t(`abilityShort.${ab}`)} ${result.sheet.scores[ab]}`).join(" · ")}</div>;
}

export function BackgroundStep ({ctx}) {
	const t = useT();
	const {idx} = useApp();
	const {char, update, result, opts} = ctx;
	// The custom background (build your own) comes first, so it is easy to find.
	const items = useMemo(() => {
		const rows = opts.backgrounds.map(b => ({
			key: entKey(b.name, b.source), name: b.name, source: b.source, values: originValues("background", b),
			custom: Boolean(b._custom), meta: b._custom ? t("bg.customMeta") : null,
		}));
		return rows.sort((a, b) => (b.custom - a.custom) || coreFirst(char.ruleset)(a, b));
	}, [opts, char.ruleset, t]);
	const filters = useMemo(() => originFilterDefs("background", items, t), [items, t]);
	const chosenKey = char.background?.key || null;
	const entityOf = key => ({kind: "background", entity: idx.backgrounds.get(key)});
	const renderDetail = item => <EntityView kind="background" entity={idx.backgrounds.get(item.key)} />;
	const choose = key => update(pick(char, idx, "background", key, {sourcePolicy: ctx.policy}).char);
	return <>
		{items.some(i => i.custom) ? <p className="small muted">{t(char.ruleset === "2014" ? "bg.customHint2014" : "bg.customHint")}</p> : null}
		<PickStep chosenItem={items.find(i => i.key === char.background?.key) || null} detail={renderDetail} list={after => {
			const onChoose = key => {
				choose(key);
				after();
			};
			return <ListDetail listLabel={t("builder.step.background")} items={items} filters={filters} entityOf={entityOf} chosenKey={chosenKey}
				onMark={ctx.onMark} onKeep={after} onChoose={onChoose} renderDetail={renderDetail} />;
		}} />
		{idx.backgrounds.get(char.background?.key)?._custom ? <div className="field mt" style={{maxWidth: 420}}>
			<label htmlFor="bg-name">{t("bg.customName")}</label>
			<input id="bg-name" type="text" maxLength={80} value={char.background?.customName || ""} placeholder={t("builder.customNameExample")}
				onChange={e => update({...char, background: {...char.background, customName: e.target.value}})} />
		</div> : null}
		<h3 className="section-title">{t("builder.decisions")}</h3>
		<BaseAbilitiesInline result={result} />
		<ChoiceList result={result} char={char} onChange={update} filter={c => stepOf(c) === "background"} sourcePolicy={ctx.policy} />
	</>;
}

export function SpeciesStep ({ctx}) {
	const t = useT();
	const {idx} = useApp();
	const {char, update, result, opts} = ctx;
	const items = useMemo(() => {
		const rows = opts.species.map(r => ({
			key: entKey(r.name, r.source), name: r.name, source: r.source, values: originValues("species", r),
			meta: r._hasSubraces ? "…" : null, older: opts.olderSpecies.has(r),
		}));
		return rows.sort(coreFirst(char.ruleset));
	}, [opts, char.ruleset]);
	const filters = useMemo(() => originFilterDefs("species", items, t), [items, t]);
	// The picture follows the chosen variant.
	const answerOf = id => result.choices.find(c => c.id === id)?.value;
	const variant = answerOf("species:version") || answerOf("species:subrace");
	const shown = idx.races.get(variant) || idx.subraces.get(variant) || idx.races.get(char.species?.key);
	const chosenKey = char.species?.key || null;
	const entityOf = key => ({kind: "race", entity: idx.races.get(key)});
	const renderDetail = item => <EntityView kind="race" entity={idx.races.get(item.key)} />;
	const choose = key => update(pick(char, idx, "species", key, {sourcePolicy: ctx.policy}).char);
	const picture = shown ? <EntityImage key={`${shown.name}|${shown.source}`} kind="race" entity={shown} size="card" /> : null;
	return <>
		<PickStep chosenItem={items.find(i => i.key === char.species?.key) || null} picture={picture} detail={renderDetail} list={after => {
			const onChoose = key => {
				choose(key);
				after();
			};
			return <ListDetail listLabel={t(stepLabel("species", char.ruleset))} items={items} filters={filters} entityOf={entityOf} chosenKey={chosenKey}
				onMark={ctx.onMark} onKeep={after} onChoose={onChoose} renderDetail={renderDetail} />;
		}} />
		<h3 className="section-title">{t("builder.decisions")}</h3>
		<ChoiceList result={result} char={char} onChange={update} filter={c => stepOf(c) === "species"} poolFilter={p => stepOf(p) === "species"}
			sourcePolicy={ctx.policy} />
	</>;
}
