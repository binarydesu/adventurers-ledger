// The parts of the dialog for an own item: its kind, the template, the values of a weapon or an armor, and the magic. The
// rules are in @shared/engine/item-rules.js.
import {useMemo, useState} from "react";
import {useApp} from "../lib/app.jsx";
import {useT} from "../i18n/index.js";
import {sourceText} from "../lib/source-text.js";
import {getAnyItem} from "@shared/engine/data-index.js";
import {templateRules} from "@shared/engine/items.js";
import {itemVersions} from "@shared/engine/rules-version.js";
import {rulesDefault, splitByRules} from "../lib/version-filter.js";
import {RulesHint} from "./FilterList.jsx";
import {draftOfKind, rulesDraft} from "@shared/engine/item-form.js";
import {
	AMMUNITION, ARMOR_WEIGHTS, BONUS_FIELDS, ITEM_KINDS, RECHARGES, RULE_LIMITS, WEAPON_CATEGORIES, WEAPON_PROPERTIES, kindGroup,
} from "@shared/engine/item-rules.js";
import {fitsKind} from "@shared/engine/item-template.js";
import {ABILITIES, DAMAGE_TYPES, displayName, entKey} from "@shared/util.js";

const GROUPS = ["other", "weapon", "armor", "magic", "used"];
const MATCHES = 8;

/** What to write into a field, below it, while the field is not right. */
function BadHelp ({name, wrong}) {
	const t = useT();
	return wrong
		? <p className="small text-danger item-rules__bad" role="alert">
			{t(`itemRules.bad.${name}`, {bonus: RULE_LIMITS.bonus, score: RULE_LIMITS.abilityScore, charges: RULE_LIMITS.charges, ac: RULE_LIMITS.armorClass})}
		</p>
		: null;
}

/** The kind of an own item. It comes first, because it says which fields the item has. */
export function ItemKind ({draft, onChange}) {
	const t = useT();
	return <label className="item-dialog__field"><span>{t("itemRules.kind")}</span>
		<select value={draft.kind} onChange={e => onChange(draftOfKind(draft, e.target.value))}>
			{GROUPS.map(group => {
				const kinds = [
					...ITEM_KINDS.keys()
				].filter(kind => kindGroup(kind) === group).map(kind => <option key={kind} value={kind}>{t(`itemRules.kind.${kind}`)}</option>);
				return group === "other" ? kinds : <optgroup key={group} label={t(`itemRules.kinds.${group}`)}>{kinds}</optgroup>;
			})}
		</select>
	</label>;
}

/**
 * The template: an item of the data that fills the form. The user can do without one. The search has the items of the
 * chosen kind, and all items while the kind is "other". `onPick(item)` gets the item of the data.
 */
export function ItemTemplate ({draft, ruleset, onChange, onPick}) {
	const t = useT();
	const {idx} = useApp();
	const [query, setQuery] = useState("");
	const [allRules, setAllRules] = useState(false);
	const items = useMemo(() => [
		...idx.baseitems.values(), ...idx.items.values()
	].filter(it => draft.kind === "other" || fitsKind(it, draft.kind)), [idx, draft.kind]);
	const {matches, others} = useMemo(() => {
		const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
		if (!words.length) return {matches: [], others: 0};
		const found = items.map(it => ({it, name: String(it.name).toLowerCase()})).filter(({name}) => words.every(w => name.includes(w)))
			.sort((a, b) => a.name.length - b.name.length || a.name.localeCompare(b.name)).map(({it}) => it);
		const split = allRules ? {fitting: found, others: 0} : splitByRules(found, ruleset, it => itemVersions(idx, it));
		return {matches: split.fitting.slice(0, MATCHES), others: split.others};
	}, [items, query, allRules, ruleset, idx]);
	if (draft.base) {
		const item = getAnyItem(idx, draft.base);
		return <div className="item-template item-template--set">
			<span>{t("itemRules.templateOf", {name: item?.name || displayName(draft.base.split("|")[0])})}</span>
			<button type="button" className="btn btn-xs" onClick={() => onChange({...draft, base: ""})}>{t("itemRules.templateRemove")}</button>
			<span className="small muted">{t("itemRules.templateStays")}</span>
		</div>;
	}
	return <div className="item-template">
		<label className="item-dialog__field"><span>{t("itemRules.template")}</span>
			<input type="search" value={query} placeholder={t("itemRules.templateSearch")} onChange={e => setQuery(e.target.value)} onKeyDown={e => {
				if (e.key === "Enter") e.preventDefault(); // Enter must not store the item.
			}} />
			<span className="small muted">{t("itemRules.templateHelp")}</span>
		</label>
		{query.trim() ? <ul className="list-plain item-template__matches" aria-label={t("itemRules.templateMatches")}>
			{matches.map(it => {
				const key = entKey(it.name, it.source);
				return <li key={key}><button type="button" className="rd__ref" onClick={() => {
					const rules = templateRules(idx, key);
					setQuery("");
					onChange(rulesDraft(rules));
					onPick(it);
				}}>{it.name}</button> <span className="small muted">{sourceText(idx, it.source)}</span></li>;
			})}
			{matches.length ? null : <li className="small muted">{t("itemRules.templateNone")}</li>}
		</ul> : null}
		<RulesHint n={others} picked={rulesDefault(ruleset).rules} onShow={() => setAllRules(true)} />
	</div>;
}

/** The values that only a weapon, an armor, a shield or a potion has. */
export function ItemValues ({draft, bad, onChange}) {
	const t = useT();
	const {kind} = draft;
	const set = fields => onChange({...draft, ...fields});
	const text = (field, placeholder, more = {}) => <label className="item-dialog__field"><span>{t(`itemRules.${field}`)}</span>
		<input type="text" maxLength={9} placeholder={placeholder} value={draft[field]} aria-invalid={bad.has(field)}
			className={bad.has(field) ? "invalid" : ""} onChange={e => set({[field]: e.target.value})} {...more} /></label>;
	const choice = (field, options) => <label className="item-dialog__field"><span>{t(`itemRules.${field}`)}</span>
		<select value={draft[field]} onChange={e => set({
			[field]: e.target.value
		})}>{options.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>;
	const help = (name, field = name) => <BadHelp name={name} wrong={bad.has(field)} />;
	const names = (field, list) => list.map(x => [x, t(`itemRules.${field}.${x}`)]);
	if (kindGroup(kind) === "weapon") {
		const own = draft.ammunition && !AMMUNITION.includes(draft.ammunition) ? [[draft.ammunition, displayName(draft.ammunition.split("|")[0])]] : [];
		return <>
			<div className="item-rules__numbers">
				{text("damage", "1d8")}
				{choice("damageType", DAMAGE_TYPES.map(x => [x, displayName(x)]))}
				{kind === "melee" || draft.twoHands ? text("twoHands", "1d10") : null}
				{choice("category", names("category", WEAPON_CATEGORIES))}
				{text("range", kind === "ranged" ? "80/320" : "20/60")}
				{kind === "ranged" ? choice("ammunition", [["", t("itemRules.ammunition.none")], ...own, ...names("ammunition", AMMUNITION)]) : null}
			</div>
			<BadHelp name="damage" wrong={bad.has("damage") || bad.has("twoHands")} />
			{help("range")}
			<fieldset className="item-rules__list"><legend>{t("itemRules.properties")}</legend>
				<div className="chips">{WEAPON_PROPERTIES[kind].map(x => <button key={x} type="button"
					className={`chip${draft.properties.includes(x) ? " on" : ""}`} aria-pressed={draft.properties.includes(x)}
					onClick={() => set({
						properties: draft.properties.includes(x) ? draft.properties.filter(y => y !== x) : [...draft.properties, x]
					})}>{t(`itemRules.property.${x}`)}</button>)}</div>
			</fieldset>
		</>;
	}
	if (kindGroup(kind) === "armor") {
		return <>
			<div className="item-rules__numbers">
				{kind === "armor" ? choice("weight", names("weight", Object.keys(ARMOR_WEIGHTS))) : null}
				{text("armorClass", "", {inputMode: "numeric", maxLength: 2})}
				{kind === "armor" ? text("strength", "", {inputMode: "numeric", maxLength: 2}) : null}
			</div>
			{help("armorClass")}
			{help("strength")}
			{kind === "armor" ? <label className="item-dialog__check item-rules__attune">
				<input type="checkbox" checked={draft.stealth} onChange={e => set({stealth: e.target.checked})} />{" "}
				<span>{t("itemRules.stealth")}</span>
			</label> : null}
		</>;
	}
	return kind === "potion" ? <>{text("heal", "2d4+2")}{help("heal")}</> : null;
}

/** The magic. `draft` has the texts of the fields, and `bad` the names of those that are not right. */
export function ItemMagic ({draft, bad, onChange}) {
	const t = useT();
	const weapon = kindGroup(draft.kind) === "weapon";
	const set = fields => onChange({...draft, ...fields});
	const free = ABILITIES.filter(ab => !draft.abilities.some(x => x.ability === ab));
	const bonus = (field, label) => <label className="item-dialog__field"><span>{label}</span>
		<input type="text" inputMode="numeric" maxLength={3} placeholder="0" value={draft[field]} aria-invalid={bad.has(field)}
			className={bad.has(field) ? "invalid" : ""} onChange={e => set({[field]: e.target.value})} /></label>;
	const help = (name, wrong) => <BadHelp name={name} wrong={wrong} />;
	const anyBad = start => [...bad].some(x => x.startsWith(start));
	const replace = (list, i, fields) => list.map((x, n) => (n === i ? {...x, ...fields} : x));
	const remove = (label, onClick) => <button type="button" className="plain-btn" aria-label={label} title={label} onClick={onClick}>{"✕"}</button>;
	return <>
		<div className="item-rules__numbers">
			{weapon ? bonus("weapon", t("itemRules.weapon")) : null}
			{bonus("ac", t("itemRules.ac"))}
			{bonus("save", t("itemRules.save"))}
			{bonus("spellAttack", t("itemRules.spellAttack"))}
			{bonus("spellDc", t("itemRules.spellDc"))}
		</div>
		{help("bonus", BONUS_FIELDS.some(x => bad.has(x)))}
		{weapon ? <fieldset className="item-rules__list"><legend>{t("itemRules.extra")}</legend>
			{draft.extra.map((x, i) => <div key={i} className="item-rules__line">
				<input type="text" maxLength={9} placeholder="1d6" aria-label={t("itemRules.extraDice", {n: i + 1})} value={x.dice}
					aria-invalid={bad.has(`extra.${i}`)} className={bad.has(`extra.${i}`) ? "invalid" : ""}
					onChange={e => set({extra: replace(draft.extra, i, {dice: e.target.value})})} />
				<select aria-label={t("itemRules.extraType", {n: i + 1})} value={x.type}
					onChange={e => set({
						extra: replace(draft.extra, i, {type: e.target.value})
					})}>{DAMAGE_TYPES.map(type => <option key={type} value={type}>{displayName(type)}</option>)}</select>
				{remove(t("itemRules.extraRemove", {n: i + 1}), () => set({extra: draft.extra.filter((_, n) => n !== i)}))}
			</div>)}
			{help("extra", anyBad("extra."))}
			{draft.extra.length < RULE_LIMITS.extra ? <button type="button" className="btn btn-xs"
				onClick={() => set({extra: [...draft.extra, {dice: "", type: "fire"}]})}>{t("itemRules.extraAdd")}</button> : null}
		</fieldset> : null}
		<fieldset className="item-rules__list"><legend>{t("itemRules.abilities")}</legend>
			{draft.abilities.map((x, i) => {
				const name = t(`ability.${x.ability}`);
				return <div key={x.ability} className="item-rules__line">
					<select aria-label={t("itemRules.ability", {n: i + 1})} value={x.ability}
						onChange={e => set({
							abilities: replace(draft.abilities, i, {ability: e.target.value})
						})}>{ABILITIES.filter(ab => ab === x.ability || free.includes(ab)).map(ab => <option
							key={ab} value={ab}>{t(`ability.${ab}`)}</option>)}</select>
					<select aria-label={t("itemRules.mode", {name})} value={x.mode}
						onChange={e => set({abilities: replace(draft.abilities, i, {mode: e.target.value})})}>
						<option value="add">{t("itemRules.add")}</option>
						<option value="set">{t("itemRules.set")}</option>
					</select>
					<input type="text" inputMode="numeric" maxLength={3} placeholder={x.mode === "set" ? "19" : "+2"} aria-label={t("itemRules.value", {name})}
						value={x.value} aria-invalid={bad.has(`ability.${i}`)} className={bad.has(`ability.${i}`) ? "invalid" : ""}
						onChange={e => set({abilities: replace(draft.abilities, i, {value: e.target.value})})} />
					{remove(t("itemRules.abilityRemove", {name}), () => set({abilities: draft.abilities.filter((_, n) => n !== i)}))}
				</div>;
			})}
			{help("ability", anyBad("ability."))}
			{free.length ? <button type="button" className="btn btn-xs"
				onClick={() => set({abilities: [...draft.abilities, {ability: free[0], mode: "add", value: ""}]})}>{t("itemRules.abilityAdd")}</button> : null}
		</fieldset>
		<fieldset className="item-rules__list"><legend>{t("itemRules.resist")}</legend>
			<div className="chips">{DAMAGE_TYPES.map(type => <button key={type} type="button" className={`chip${draft.resist.includes(type) ? " on" : ""}`}
				aria-pressed={draft.resist.includes(type)}
				onClick={() => set({
					resist: draft.resist.includes(type) ? draft.resist.filter(x => x !== type) : [...draft.resist, type]
				})}>{displayName(type)}</button>)}</div>
		</fieldset>
		<label className="item-dialog__check item-rules__attune">
			<input type="checkbox" checked={draft.attune} onChange={e => set({attune: e.target.checked})} />{" "}
			<span>{t("itemRules.attune")}</span>
		</label>
		<div className="item-rules__numbers">
			{bonus("charges", t("itemRules.charges"))}
			{draft.charges.trim() ? <label className="item-dialog__field"><span>{t("itemRules.recharge")}</span>
				<select value={draft.recharge} onChange={e => set({recharge: e.target.value})}>
					{RECHARGES.map(x => <option key={x} value={x}>{t(`itemRules.recharge.${x}`)}</option>)}
					<option value="">{t("itemRules.recharge.none")}</option>
				</select></label> : null}
			{draft.charges.trim() && draft.recharge === "dawn" ? <label className="item-dialog__field"><span>{t("itemRules.regain")}</span>
				<input type="text" maxLength={9} placeholder={t("itemRules.regainAll")} value={draft.regain} aria-invalid={bad.has("regain")}
					className={bad.has("regain") ? "invalid" : ""} onChange={e => set({regain: e.target.value})} /></label> : null}
		</div>
		{help("charges", bad.has("charges"))}
		{help("regain", bad.has("regain"))}
	</>;
}
