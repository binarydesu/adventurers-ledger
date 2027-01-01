// Generic renderers for the engine's choices and selection pools.
import {MasteryPicker} from "./MasteryPicker.jsx";
import {RuleFold} from "./RuleText.jsx";
import {Fragment, useId, useMemo, useRef, useState} from "react";
import {useT} from "../../i18n/index.js";
import {useApp} from "../../lib/app.jsx";
import {Confirm, DiceButton, SourceBadge} from "../ui.jsx";
import {EntityView} from "../EntityView.jsx";
import {CompareButton} from "../Compare.jsx";
import {fitsCaps, answer, fill, rootOf} from "@shared/engine/decisions.js";
import {ruleOf} from "@shared/engine/rule-text.js";
import {prerequisiteText} from "@shared/prerequisite.js";
import {ABILITIES, capital, summarizeEntries} from "@shared/util.js";
import {getAnyItem, getSubclassFeature} from "@shared/engine/data-index.js";
import {spellLevelLabel} from "../../lib/format.js";
import {inOrder} from "../../lib/builder-steps.js";
import {sourceText} from "../../lib/source-text.js";
import {
	FilterList, featColumns, featFilterDefs, featRow, optionalFeatureColumns, optionalFeatureFilterDefs, optionalFeatureRow,
	spellColumns, spellFilterDefs, spellRow
} from "../FilterList.jsx";

// Lists with more options than this use the 5etools-style filter list instead of buttons.
const LIST_THRESHOLD = 12;
const LIST_KINDS = new Set(["spell", "feat", "optionalfeature"]);

function lookupEntity (idx, kind, key) {
	if (kind === "spell") return idx.spells.get(key);
	if (kind === "feat") return idx.feats.get(key);
	if (kind === "optionalfeature") return idx.optionalfeatures.get(key);
	return null;
}

/** The sign behind an option whose prerequisites the character does not meet. */
const UNMET_SIGN = "⚠";

function UnmetSign () {
	const t = useT();
	return <span className="unmet-sign text-warning" role="img" aria-label={t("choice.unmet.sign")} title={t("choice.unmet.sign")}>{UNMET_SIGN}</span>;
}

/** The same sign for a list of the browser, which takes only text. */
const signOf = (decision, option) => (decision.unmet?.includes(option.value) ? ` ${UNMET_SIGN}` : "");

/** What the sign means, as long as a list shows it. */
function UnmetLegend ({unmet}) {
	const t = useT();
	return unmet?.length ? <p className="small muted">{UNMET_SIGN} {t("choice.unmet.legend")}</p> : null;
}

/** The chosen feats or optional features whose prerequisites the character does not meet, and what they need. */
function UnmetNote ({decision}) {
	const t = useT();
	const {idx} = useApp();
	const chosen = [decision.value?.feat ?? decision.value ?? []].flat();
	const missing = (decision.unmet || []).filter(value => chosen.includes(value)).map(value => {
		const option = decision.options.find(o => o.value === value);
		const {kind, key} = option.entity;
		return `${option.label} (${prerequisiteText(lookupEntity(idx, kind, key)?.prerequisite)})`;
	});
	return missing.length ? <p className="choice__help text-warning">{t("choice.unmet", {list: missing.join("; ")})}</p> : null;
}

/** Spells, feats or optional features in a sortable, filterable list (search, filters, details). */
export function EntityPickList ({options, unmet, value, limit, onToggle, kind, hideButton}) {
	const t = useT();
	const {idx, setPopover} = useApp();
	const k = options.find(o => o.entity?.kind)?.entity.kind || kind;
	const rows = useMemo(() => options.map(o => {
		const sign = unmet?.includes(o.value) ? <UnmetSign /> : null;
		const ent = lookupEntity(idx, o.entity?.kind || k, o.entity?.key || o.value);
		if (!ent) return {
			key: o.value, name: o.label, values: {source: o.source || ""}, cells: {name: optLabel(o, t), source: o.source || ""},
			sort: {name: o.label, source: o.source || ""}
		};
		const row = k === "spell" ? spellRow(ent, o.value) : k === "feat" ? featRow(ent, o.value) : optionalFeatureRow(ent, o.value);
		return {...row, cells: {...row.cells, name: <>{optLabel(o, t)}{sign}{o.hint ? <span className="small muted"> ({o.hint})</span> : null}</>}};
	}), [options, unmet, idx, k, t]);
	const filters = useMemo(() => (k === "spell" ? spellFilterDefs(rows, t) : k === "feat"
		? featFilterDefs(rows, t)
		: optionalFeatureFilterDefs(rows, t)), [rows, k, t]);
	const columns = k === "spell" ? spellColumns(t) : k === "feat" ? featColumns(t) : optionalFeatureColumns(t);
	const full = value.length >= limit;
	return <>
		<UnmetLegend unmet={unmet} />
		<FilterList rows={rows} columns={columns} filters={filters} hideButton={hideButton}
		initialSort={k === "spell" ? "level" : "name"}
		onShow={r => r.entity && setPopover(r.entity)}
		renderDetail={r => (r.entity ? <EntityView kind={r.entity.kind} entity={r.entity.entity} /> : null)}
		action={{
			label: r => (value.includes(r.key) ? t("common.selected") : t("common.select")),
			active: r => value.includes(r.key),
			disabled: r => !value.includes(r.key) && full && limit > 1,
			onClick: r => onToggle(r.key),
		}} />
	</>;
}

/**
 * The name of a box with a list. The whole row is one button that opens and closes the list. Without `onToggle` there
 * is nothing to open, and the row is only the name. With `line`, the row has a line of its own on a phone.
 */
function FoldBar ({open, onToggle, line = false, children}) {
	if (!onToggle) return <span className="fold-bar"><span className="fold-bar__sign" aria-hidden="true" />{children}</span>;
	return <button type="button" className={`fold-bar${line ? " fold-bar--line" : ""}`} aria-expanded={open} onClick={onToggle}>
		<span className="fold-bar__sign" aria-hidden="true">{open ? "▾" : "▸"}</span>
		{children}
	</button>;
}

/** The chosen entries as removable chips, then the list, while it is open. */
function ChosenAndList ({options, unmet, value, limit, onToggle, kind, open}) {
	const t = useT();
	return <div>
		<div className="chips">{value.length ? value.map(v => {
			const o = options.find(x => x.value === v);
			return <button type="button" key={v} className="chip on" title={t("common.remove")} onClick={() => onToggle(v)}>
				{o ? optLabel(o, t) : v}{" "}
				{"✕"}
			</button>;
		}) : <span className="small muted">{t("filter.nothingChosen")}</span>}</div>
		{open ? <div className="mt">
			<EntityPickList options={options} unmet={unmet} value={value} limit={limit} onToggle={onToggle} kind={kind} hideButton={false} />
		</div> : null}
	</div>;
}

/** The feat of an ability score improvement. Its box has other controls first, so the list has a row of its own. */
function AsiFeat (props) {
	const t = useT();
	const [open, setOpen] = useState(!props.value.length);
	return <>
		<div className="row mb"><FoldBar open={open} onToggle={() => setOpen(!open)}>{t(open ? "filter.hideList" : "filter.showList")}</FoldBar></div>
		<ChosenAndList {...props} open={open} />
	</>;
}

/** True for a decision whose box shows its options in a list with search and filters, which opens and closes. */
const hasFoldList = choice => choice.options?.length > LIST_THRESHOLD
	&& ((choice.type === "pick" && LIST_KINDS.has(choice.kind)) || (choice.type === "entity" && choice.kind === "feat"));

function originLabel (t, o) {
	if (!o) return "";
	switch (o.type) {
		case "class": return o.level == null ? o.name : t("origin.class", {name: o.name, level: o.level});
		case "subclass": return o.name;
		case "feat": return t("origin.feat", {name: o.name});
		case "species": return `${t("origin.species")}: ${[o.name, o.feature].filter(Boolean).join(" · ")}`;
		case "background": return `${t("origin.background")}: ${o.name || ""}`;
		case "rules": return t("origin.rules");
		default: return o.name || "";
	}
}

function EntityChoice ({choice, open, onSet}) {
	const t = useT();
	const {idx, setPopover} = useApp();
	const kindMap = {feat: "feat", subclass: "subclass", subrace: "subrace", race: "race"};
	const current = choice.value;
	const lists = {subclass: idx.subclasses, subrace: idx.subraces, race: idx.races};
	const lookup = key => (lists[choice.kind] || idx.feats).get(key);
	if (hasFoldList(choice)) {
		return <ChosenAndList options={choice.options} unmet={choice.unmet} value={current ? [current] : []} limit={1} kind="feat"
			open={open} onToggle={v => onSet(v === current ? null : v)} />;
	}
	const variants = (choice.kind === "race" || choice.kind === "subrace") && choice.options.length <= LIST_THRESHOLD;
	const label = t(choice.labelKey, choice.params);
	const pick = value => onSet(value === current && choice.optional ? null : value);
	/** A few variants of a species are buttons. */
	const chips = () => <div className={`chips${current ? " chips--one" : ""}`} role="group" aria-label={label}>
		{choice.options.map(o => <button type="button" key={o.value} className={`chip${o.value === current ? " on" : ""}`}
		aria-pressed={o.value === current} title={o.source || undefined} onClick={() => pick(o.value)}>{optLabel(o, t)}</button>)}
	</div>;
	return <div className="row wrap">
		{variants ? chips() : <select value={current || ""} onChange={e => onSet(e.target.value || null)} aria-label={label}>
			<option value="">{"—"}</option>
			{choice.options.map(o => <option key={o.value} value={o.value}>
				{optLabel(o, t)}{signOf(choice, o)}{o.source ? ` (${sourceText(idx, o.source)})` : ""}
			</option>)}
		</select>}
		{current ? <button type="button" className="btn btn-xs" onClick={() => {
			const ent = lookup(current);
			if (!ent) return;
			if (choice.kind === "subclass") setPopover({kind: "subclass", entity: {...ent, entries: subclassEntries(idx, ent)}});
			else setPopover({kind: kindMap[choice.kind] || "feat", entity: ent});
		}}>{t("common.details")}</button> : null}
	</div>;
}

function subclassEntries (idx, sc) {
	const out = [];
	for (const ref of sc.subclassFeatures || []) {
		const f = getSubclassFeature(idx, ref);
		if (f) out.push({type: "entries", name: `Level ${f.level}: ${f.name}`, entries: f.entries || []});
	}
	return out;
}

const GROUPS = ["skill", "tool", "standard", "exotic", "rare", "other", "homebrew"];

/**
 * The options in their parts, such as standard and rare languages: [{id, label, options, source}]. One part needs no
 * label. `source` is the book of more than half of the options of a part with a label. The others name their own book.
 */
function optionGroups (options, t) {
	const groups = GROUPS.map(id => ({id, options: options.filter(o => o.group === id)})).filter(g => g.options.length);
	if (groups.length < 2) return [{id: "all", label: null, options}];
	const mainBook = list => list.map(o => o.source).find(s => list.filter(o => o.source === s).length * 2 > list.length) || null;
	return groups.map(g => ({
		...g, source: mainBook(g.options),
		label: t(g.options.some(o => o.ask) ? "choice.group.ask" : `choice.group.${g.id}`, {group: t(`choice.group.${g.id}`)})
	}));
}

function PickChoice ({choice, open, onSet}) {
	const t = useT();
	const {idx} = useApp();
	const value = choice.value || [];
	const count = choice.count || 1;
	const labels = useId();
	const known = new Set((choice.known || []).map(k => k.value)); // The character has these from somewhere else.
	const groups = optionGroups(choice.options, t);
	const homebrew = choice.options.filter(o => o.group === "homebrew").length;
	if (hasFoldList(choice)) {
		return <ChosenAndList options={choice.options} unmet={choice.unmet} value={value} limit={count} kind={choice.kind} 
			open={open} onToggle={v => {
				if (value.includes(v)) onSet(value.filter(x => x !== v));
				else if (count === 1) onSet([v]);
				else if (value.length < count) onSet([...value, v]);
			}} />;
	}
	if (choice.options.length - homebrew > 30) {
		const slots = Array.from({length: count}, (_, i) => value[i] || "");
		return <div className="row">{slots.map((v, i) => <select key={i} value={v} onChange={e => {
			const next = [...slots];
			next[i] = e.target.value;
			onSet(next.filter(Boolean));
		}} aria-label={`${t(choice.labelKey, choice.params)} ${i + 1}`}>
			<option value="">{"—"}</option>
			{groups.map(g => {
				const list = g.options.map(o => <option key={o.value} value={o.value} title={o.summary || undefined}
					disabled={o.value !== v && (slots.includes(o.value) || known.has(o.value))}>
					{known.has(o.value) ? "\u2713 " : ""}
					{optLabel(o, t)}
					{o.source ? ` (${sourceText(idx, o.source)})` : ""}
				</option>);
				return g.label ? <optgroup key={g.id} label={g.label}>{list}</optgroup> : list;
			})}
		</select>)}</div>;
	}
	const chips = g => g.options.map(o => {
		const on = value.includes(o.value);
		if (known.has(o.value)) return <button type="button" key={o.value} className="chip chip--granted" aria-pressed="true" disabled
			title={t("choice.known", {list: optLabel(o, t)})}>{"\u2713"} {optLabel(o, t)}</button>;
		return <button type="button" key={o.value} className={`chip${on ? " on" : ""}`} aria-pressed={on}
			title={o.summary || (o.source ? idx.sourceById.get(o.source.toLowerCase())?.name || o.source : undefined)}
			disabled={!on && value.length >= count && count > 1} onClick={() => {
			if (on) onSet(value.filter(v => v !== o.value));
			else if (count === 1) onSet([o.value]);
			else onSet([...value, o.value]);
		}}>{optLabel(o, t)}{o.source && o.source !== g.source ? <span aria-hidden="true"> <SourceBadge source={o.source} /></span> : null}</button>;
	});
	return groups.map(g => <Fragment key={g.id}>
		{g.label ? <div className="choice__group" id={`${labels}-${g.id}`}>{g.label} {g.source ? <SourceBadge source={g.source} /> : null}</div> : null}
		<div className={`chips${count === 1 && value.length ? " chips--one" : ""}`} role={g.label ? "group" : undefined}
			aria-labelledby={g.label ? `${labels}-${g.id}` : undefined}>{chips(g)}</div>
	</Fragment>);
}

function AbilityChoice ({choice, onSet}) {
	const t = useT();
	const spec = choice.spec;
	const value = choice.value || {};
	// The option leaves nothing to choose.
	if (choice.fixed) return <div className="row">{Object.entries(value).map(([ab, n]) => `+${n} ${t(`ability.${ab}`)}`).join(", ")}</div>;
	if (spec.kind === "weighted") {
		const weights = [...spec.weights].sort((a, b) => b - a);
		const assigned = weights.map((w, i) => Object.entries(value).filter(([, v]) => v === w).map(([k]) => k)[weights.slice(0, i).filter(x => x === w).length]
			|| "");
		return <div className="row">{weights.map((w, i) => <label key={i} className="row small">+{w}
			<select value={assigned[i]} onChange={e => {
				const next = [...assigned];
				next[i] = e.target.value;
				const out = {};
				next.forEach((ab, j) => ab && (out[ab] = weights[j]));
				onSet(Object.keys(out).length ? out : null);
			}}>
				<option value="">{"—"}</option>
				{spec.from.map(ab => <option key={ab} value={ab} disabled={ab !== assigned[i] && assigned.includes(ab)}>{t(`ability.${ab}`)}</option>)}
			</select>
		</label>)}</div>;
	}
	return <div>
		<div className="small muted">{t("choice.chooseN", {count: spec.count, amount: spec.amount})}</div>
		<div className="chips">{spec.from.map(ab => {
			const on = value[ab] != null;
			return <button key={ab} type="button" className={`chip${on ? " on" : ""}`} disabled={!on && Object.keys(value).length >= spec.count}
				onClick={() => {
					const next = {...value};
					if (on) delete next[ab];
					else next[ab] = spec.amount;
					onSet(Object.keys(next).length ? next : null);
				}}>{t(`abilityShort.${ab}`)}</button>;
		})}</div>
	</div>;
}

function AsiChoice ({choice, onSet}) {
	const t = useT();
	const {idx} = useApp();
	const v = choice.value || {mode: "asi", bonuses: {}};
	const feats = choice.options.filter(o => o.value !== "asi");
	const bonuses = v.mode === "asi" ? v.bonuses || {} : {};
	const picks = Object.entries(bonuses).flatMap(([ab, n]) => Array(n).fill(ab));
	const setPick = (i, ab) => {
		const next = [picks[0] || "", picks[1] || ""];
		next[i] = ab;
		const out = {};
		next.filter(Boolean).forEach(a => (out[a] = (out[a] || 0) + 1));
		onSet({mode: "asi", bonuses: out});
	};
	return <div>
		<div className="btn-group mb">
			<button type="button" className={`btn btn-sm${v.mode === "asi" ? " active" : ""}`} onClick={() => onSet({
				mode: "asi", bonuses: {}
			})}>{t("choice.asi")}</button>
			<button type="button" className={`btn btn-sm${v.mode === "feat" ? " active" : ""}`} onClick={() => onSet({
				mode: "feat", feat: null
			})}>{t("choice.feat")}</button>
		</div>
		{v.mode === "feat" ? (feats.length > LIST_THRESHOLD
			? <AsiFeat options={feats} unmet={choice.unmet} value={v.feat ? [v.feat] : []} limit={1} kind="feat"
				onToggle={f => onSet({mode: "feat", feat: f === v.feat ? null : f})} />
			: <select value={v.feat || ""} onChange={e => onSet({mode: "feat", feat: e.target.value || null})}>
				<option value="">{"—"}</option>
				{feats.map(o => <option key={o.value} value={o.value}>{optLabel(o, t)}{signOf(choice, o)} ({sourceText(idx, o.source)})</option>)}
			</select>) : <div className="row">{[0, 1].map(i => <label key={i} className="row small">+1
			<select value={picks[i] || ""} onChange={e => setPick(i, e.target.value)}>
				<option value="">{"—"}</option>
				{(choice.from || ABILITIES).map(ab => <option key={ab} value={ab}>{t(`ability.${ab}`)}</option>)}
			</select></label>)}</div>}
	</div>;
}

/** "What is this?" for a decision: the text of the feature that asks for it, and why it is optional. */
function ChoiceHelp ({help}) {
	const t = useT();
	const {idx} = useApp();
	if (!help?.text && !help?.optional) return null;
	const source = help.source ? idx.sourceById?.get(String(help.source).toLowerCase())?.name || help.source : null;
	/** What the optional feature replaces, or that it comes on top. */
	const insteadOf = () => {
		if (help.replaces?.length) return ` ${t("choice.optional.replaces", {name: help.replaces.join(" / ")})}`;
		return help.adds ? ` ${t("choice.optional.adds")}` : "";
	};
	return <div className="choice__help">
		{help.optional ? <p>
			<span className="tag tag-optional">{t("choice.optional.tag")}</span>{" "}
			{t("choice.optional.why", {source: source || "—"})}
			{insteadOf()}
		</p> : null}
		{help.text ? <p className="muted">{help.optional ? <b>{help.name}: </b> : null}{help.text}</p> : null}
	</div>;
}

/** Short texts of the options (for example Magician and Warden of Primal Order). */
function OptionSummaries ({choice}) {
	const t = useT();
	const {idx, setPopover} = useApp();
	const opts = (choice.options || []).filter(o => o.summary);
	if (!opts.length) return null;
	const chosen = new Set((Array.isArray(choice.value) ? choice.value : [choice.value]).map(String));
	// Few options: show all, so the player can compare. Many: only the chosen ones.
	const shown = opts.length <= 4 ? opts : opts.filter(o => chosen.has(String(o.value)));
	if (!shown.length) return null;
	return <dl className="choice__options">{shown.map(o => <div key={o.value} className={chosen.has(String(o.value)) ? "on" : ""}>
		<dt>{optLabel(o, t)}{o.itemKey ? <button type="button" className="plain-btn" aria-label={`${t("common.details")}: ${o.label}`} onClick={() => {
			const it = getAnyItem(idx, o.itemKey);
			if (it) setPopover({kind: "item", entity: it});
		}}>{"ⓘ"}</button> : null}</dt><dd>{o.summary}</dd>
	</div>)}</dl>;
}

/** The entries behind the options of a decision, for the comparison. */
function useComparable (choice) {
	const t = useT();
	const {idx} = useApp();
	return useMemo(() => {
		const kindOf = o => o.entity?.kind || choice.kind;
		const entityOf = o => {
			const key = o.entity?.key || o.value;
			const map = {subclass: idx.subclasses, subrace: idx.subraces, race: idx.races, background: idx.backgrounds}[kindOf(o)];
			return map ? map.get(key) : lookupEntity(idx, kindOf(o), key);
		};
		const options = ["entity", "pick"].includes(choice.type) ? (choice.options || []).filter(o => entityOf(o)) : [];
		const byKey = new Map(options.map(o => [String(o.value), {kind: kindOf(o), entity: entityOf(o)}]));
		return {options: options.map(o => ({key: String(o.value), label: optLabel(o, t), source: o.source})), entityOf: key => byKey.get(key)};
	}, [choice, idx, t]);
}

/** The options of a decision between a few ways, such as "+2/+1" and "+1/+1/+1". */
function AltChoice ({choice, onSet}) {
	const t = useT();
	const name = o => (o.labelKey ? t(o.labelKey, o.params) : o.label || `#${o.value + 1}`);
	return <div className={`chips${choice.value == null ? "" : " chips--one"}`} role="group" aria-label={t(choice.labelKey, choice.params)}>
		{choice.options.map(o => <button type="button" key={o.value} aria-pressed={choice.value === o.value} title={o.summary || undefined}
		className={`chip${choice.value === o.value ? " on" : ""}`} onClick={() => onSet(o.value)}>{name(o)}</button>)}
	</div>;
}

/** The picks of an answer as texts, such as each spell of a pool. An answer without a pick has none. */
function partsOf (value) {
	if (value == null) return [];
	if (Array.isArray(value)) return value.map(String);
	return typeof value === "object" ? Object.entries(value).map(entry => JSON.stringify(entry)) : [String(value)];
}

/** Answers the decisions `ids` at random. A choice that the player made is replaced only after a question. */
function RandomButton ({decision, ids, char, onChange, sourcePolicy}) {
	const t = useT();
	const {idx} = useApp();
	const [asking, setAsking] = useState(false);
	const lastRandom = useRef([]); // the parts of the last random answers: they are no choice of the player
	const isOwn = partsOf(decision.value).some(part => !lastRandom.current.includes(part));
	const randomize = () => {
		const {char: next, result} = fill(char, idx, {ids, sourcePolicy});
		lastRandom.current = [...result.choices, ...result.pools].filter(d => ids.includes(d.id)).flatMap(d => partsOf(d.value));
		setAsking(false);
		onChange(next);
	};
	return <>
		<DiceButton onClick={() => (isOwn ? setAsking(true) : randomize())} />
		{asking ? <Confirm action={t("common.random")} message={t("common.randomConfirm", {name: t(decision.labelKey, decision.params)})}
			onNo={() => setAsking(false)} onYes={randomize} /> : null}
	</>;
}

const WAY_END = /:alt$/;
const isAbilityWay = ({type, id}) => type === "alt" && id.endsWith(":ability:alt");

/** The decisions of one box, for one random answer. The increase itself opens only when its way is known. */
function randomIds (choice, way) {
	if (way) return [way.id, choice.id];
	return isAbilityWay(choice) ? [choice.id, choice.id.replace(WAY_END, "")] : [choice.id];
}

/**
 * `way` is the decision that comes before this one, when both show in one box: the way to increase the ability scores.
 * `rule` is the text behind the decision, see `ruleOf`. `folded` starts with a closed list, although the decision is open.
 */
export function ChoiceCard ({choice, way = null, rule = null, folded = false, char, onChange, sourcePolicy}) {
	const t = useT();
	const {idx} = useApp();
	const onSet = v => onChange(answer(char, idx, choice.id, v, {sourcePolicy}).char);
	const comparable = useComparable(choice);
	const chosen = [].concat(choice.value ?? []).map(String);
	const count = choice.count || 1;
	const folds = hasFoldList(choice);
	const [open, setOpen] = useState(() => !folded && chosen.length < count);
	const fromCompare = key => onSet(choice.type === "entity" ? key : count === 1 ? [key] : [...chosen, key]);
	let body;
	if (choice.type === "pick") body = <PickChoice choice={choice} open={open} onSet={onSet} />;
	else if (choice.type === "alt") body = <AltChoice choice={choice} onSet={onSet} />;
	else if (choice.type === "entity") body = <EntityChoice choice={choice} open={open} onSet={onSet} />;
	else if (choice.type === "ability") body = <AbilityChoice choice={choice} onSet={onSet} />;
	else if (choice.type === "asi") body = <AsiChoice choice={choice} onSet={onSet} />;
	else return null;
	const name = <>
		<span className="choice__label">
			{t(choice.labelKey, choice.params)}
			{choice.spells?.length ? <span className="muted">{" "}
				{t("choice.forSpells", {names: choice.spells.slice(0, 4).join(", ") + (choice.spells.length > 4 ? ", …" : "")})}
			</span> : null}
		</span>
		{choice.missing ? <span className="tag tag-open">{t("choice.openTag")}</span> : null}
	</>;
	return <div className={`choice${choice.missing ? " missing" : ""}${choice.help?.optional ? " choice--optional" : ""}`} data-choice={choice.id}>
		<div className="choice__head">
			{folds ? <FoldBar open={open} onToggle={() => setOpen(!open)} line>{name}</FoldBar> : name}
			<span className="choice__origin">{capital(originLabel(t, choice.origin))}</span>
			<CompareButton title={t(choice.labelKey, choice.params)} options={comparable.options} current={chosen[0]} chosen={chosen}
			entityOf={comparable.entityOf} onChoose={count > 1 && chosen.length >= count ? null : fromCompare} />
			{choice.optional ? null : <RandomButton decision={choice} ids={randomIds(choice, way)} char={char} onChange={onChange}
				sourcePolicy={sourcePolicy} />}
		</div>
		<ChoiceHelp help={choice.help} />
		{choice.replaces ? <p className="choice__help muted">
			{t("choice.replaces", {name: choice.params.name, list: choice.replaces.map(o => originLabel(t, o)).join(", ")})}
		</p> : null}
		{way ? <AltChoice choice={way} onSet={v => onChange(answer(char, idx, way.id, v, {sourcePolicy}).char)} /> : null}
		{body}
		<KnownElsewhere choice={choice} />
		<UnmetNote decision={choice} />
		<OptionSummaries choice={choice} />
		{choice.type === "entity" ? <EntitySummary choice={choice} /> : null}
		<RuleFold rule={rule} />
	</div>;
}

/** What the character has from somewhere else, and where from. */
function KnownElsewhere ({choice}) {
	const t = useT();
	const line = marks => marks.map(({value, origin}) => {
		const o = choice.options.find(x => x.value === value);
		return [optLabel(o, t), origin && `(${originLabel(t, origin)})`].filter(Boolean).join(" ");
	}).join(", ");
	return <>
		{choice.known ? <p className="choice__help muted">{t("choice.known", {list: line(choice.known)})}</p> : null}
		{choice.twice ? <p className="choice__help text-warning">{t("choice.twice", {list: line(choice.twice)})}</p> : null}
	</>;
}

/** One line about the chosen subclass or feat. */
function EntitySummary ({choice}) {
	const {idx} = useApp();
	if (!choice.value) return null;
	let text = "";
	if (choice.kind === "subclass") {
		const sc = idx.subclasses.get(choice.value);
		if (sc) text = summarizeEntries(subclassEntries(idx, sc).map(e => e.entries), 220);
	} else if (choice.kind === "feat") text = summarizeEntries(idx.feats.get(choice.value)?.entries, 220);
	return text ? <p className="choice__help muted">{text}</p> : null;
}

export function PoolCard ({pool, rule = null, folded = false, char, onChange, sourcePolicy}) {
	const t = useT();
	const {idx, setPopover} = useApp();
	const [q, setQ] = useState("");
	const [open, setOpen] = useState(pool.missing && !folded);
	const value = pool.value;
	const full = value.length >= pool.limit;
	const isSpell = pool.kind === "spell";
	const shown = useMemo(() => {
		const needle = q.trim().toLowerCase();
		return open ? pool.options.filter(o => !needle || o.label.toLowerCase().includes(needle)) : [];
	}, [pool, q, open]);
	const set = next => onChange(answer(char, idx, pool.id, next, {sourcePolicy}).char);
	const toggle = v => {
		if (value.includes(v)) return set(value.filter(x => x !== v));
		// With one pick, another pick replaces it; with more, a full pool takes nothing more.
		if (pool.limit === 1) return set([v]);
		if (value.length >= pool.limit || !fitsCaps(value, v, pool.caps)) return;
		set([...value, v]);
	};
	const showEntity = o => {
		if (!o.entity) return;
		const map = {spell: idx.spells, optionalfeature: idx.optionalfeatures, feat: idx.feats};
		const ent = map[o.entity.kind]?.get(o.entity.key);
		if (ent) setPopover({kind: o.entity.kind, entity: ent});
	};
	const byLevel = isSpell ? shown.reduce((m, o) => ((m[o.level] ||= []).push(o), m), {}) : null;
	const missing = pool.missing;
	// The usual traits of a species, as long as the player has others.
	const suggestion = pool.suggested?.length && pool.suggested.some(v => !value.includes(v)) ? pool.suggested : null;
	const emptyHint = () => {
		if (pool.kind === "spell" && !pool.options.length) return <span className="small muted">{t("pool.selectFromBook")}</span>;
		return value.length ? null : <span className="small muted">{t("filter.nothingChosen")}</span>;
	};
	return <div className={`choice${missing ? " missing" : ""}`} data-choice={pool.id}>
		<div className="choice__head">
			<FoldBar open={open} onToggle={pool.options.length ? () => setOpen(!open) : null}>
				<span className="choice__label">{t(pool.labelKey, pool.params)}</span>
				{pool.optional ? value.length ? <span className="pill">{value.length}</span> : null
					: <span className={`pill${missing ? " pill--warn" : " pill--ok"}`}>{t("pool.count", {n: value.length, limit: pool.limit})}</span>}
			</FoldBar>
			{suggestion ? <button type="button" className="btn btn-xs" onClick={() => set(suggestion)}>{t("pool.usualTraits")}</button> : null}
			{pool.optional ? null : <RandomButton decision={pool} ids={[pool.id]} char={char} onChange={onChange} sourcePolicy={sourcePolicy} />}
		</div>
		<div className="chips chips--reserved">{value.map(v => {
			const o = pool.options.find(x => x.value === v);
			return <button type="button" key={v} className="chip on" title={t("common.remove")} onClick={() => toggle(v)}>{o?.label || v} {"✕"}</button>;
		})}
			{emptyHint()}
		</div>
		<UnmetNote decision={pool} />
		{open && pool.options.length && pool.kind === "mastery" ? <div className="mt">
			<MasteryPicker pool={pool} onToggle={toggle} full={full} />
		</div> : open && pool.options.length && (isSpell || pool.kind === "optionalfeature" || pool.kind === "feat")
			&& pool.options.length > LIST_THRESHOLD ? <div
			className="mt">
			<EntityPickList options={pool.options} unmet={pool.unmet} value={value} limit={pool.limit} kind={pool.kind} onToggle={toggle} />
		</div> : open && pool.options.length ? <div className="mt">
			{pool.options.length > 12
				? <input type="search" placeholder={t("common.search")} value={q} onChange={e => setQ(e.target.value)} className="mb" />
				: null}
			{isSpell ? Object.entries(byLevel).map(([lvl, opts]) => <div key={lvl} className="mb">
				<div className="small muted">{spellLevelLabel(Number(lvl))}</div>
				<div className="chips">{opts.map(o => <span key={o.value} className="row" style={{gap: 0}}>
					<button type="button" className={`chip${value.includes(o.value) ? " on" : ""}`} disabled={!value.includes(o.value) && full}
						onClick={() => toggle(o.value)}>{optLabel(o, t)}</button>
					<button type="button" className="plain-btn" aria-label={`${t("common.details")}: ${o.label}`} onClick={() => showEntity(o)}>{"ⓘ"}</button>
				</span>)}</div>
			</div>) : <><UnmetLegend unmet={pool.unmet} /><div className="chips">{shown.map(o => <span key={o.value} className="row" style={{gap: 0}}>
				<button type="button" className={`chip${value.includes(o.value) ? " on" : ""}`} disabled={!value.includes(o.value) && full}
					onClick={() => toggle(o.value)} title={o.hint || ""}>
					{optLabel(o, t)}
					{pool.unmet?.includes(o.value) ? <UnmetSign /> : null}
					{o.hint ? <span className="small muted"> ({o.hint})</span> : null}
				</button>
				{o.entity
					? <button type="button" className="plain-btn" aria-label={`${t("common.details")}: ${o.label}`} onClick={() => showEntity(o)}>{"ⓘ"}</button>
					: null}
			</span>)}</div></>}
		</div> : null}
		<RuleFold rule={rule} />
	</div>;
}

/** Option text: translated when the engine gives a key (skills, sizes), else the data name. */
export function optLabel (o, t) {
	const label = o?.labelKey ? t(o.labelKey, {fallback: o.label}) : o?.label;
	// Data and homebrew can have a name with a small first letter. Only the display changes.
	return label && capital(label);
}

/** The decisions that show a list with search and filters. */
const hasList = d => d.limit !== undefined || (d.type !== "alt" && LIST_KINDS.has(d.kind) && d.options.length > LIST_THRESHOLD);

/** False for a decision that comes from the species, the background or a feat. A pool of the class has no origin. */
const isOfClass = d => [undefined, "class", "subclass"].includes(rootOf(d)?.type);

/**
 * The decisions that `filter` and `poolFilter` let through. With `classFirst`, those of the class stand above the others,
 * and only the first open list starts unfolded. Without it, a character with a few feats gets a page of several long lists.
 */
export function ChoiceList ({result, char, onChange, filter, poolFilter, sourcePolicy, emptyText, classFirst = false}) {
	const t = useT();
	const {idx} = useApp();
	const choices = result.choices.filter(c => !["species", "background", "class", "abilities"].includes(c.id) && (!filter || filter(c)));
	// The way to increase the ability scores and the abilities are one question for the player, so they share a box.
	const wayOf = c => (c.type === "ability" ? result.choices.find(w => w.id === `${c.id}:alt`) : null);
	const inBox = new Set(choices.map(c => wayOf(c)?.id));
	const pools = inOrder(result.pools.filter(p => (poolFilter ? poolFilter(p) : false)));
	if (!choices.length && !pools.length) return <p className="muted">{emptyText ?? t("builder.noDecisions")}</p>;
	const all = [...choices.filter(c => !inBox.has(c.id)), ...pools];
	const shown = classFirst ? [...all.filter(isOfClass), ...all.filter(d => !isOfClass(d))] : all;
	const unfolded = classFirst ? shown.find(d => d.missing && hasList(d)) : null;
	return <div className="choices">{shown.map(d => {
		const shared = {rule: ruleOf(d, result, idx), folded: classFirst && d !== unfolded, char, onChange, sourcePolicy};
		if (pools.includes(d)) return <PoolCard key={d.id} pool={d} {...shared} />;
		const key = isAbilityWay(d) ? d.id.replace(WAY_END, "") : d.id;
		return <ChoiceCard key={key} choice={d} way={wayOf(d)} {...shared} />;
	})}</div>;
}

export {EntityView, SourceBadge};
