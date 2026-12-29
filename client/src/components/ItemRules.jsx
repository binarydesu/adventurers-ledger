// The part "Magic item or own weapon" of the dialog for an own item: the base item, the bonuses, the extra damage, the ability
// scores, the resistances and the charges. The rules are in @shared/engine/item-rules.js.
import {useMemo} from "react";
import {useApp} from "../lib/app.jsx";
import {useT} from "../i18n/index.js";
import {sourceText} from "../lib/source-text.js";
import {baseItemsFor, isArmor, isShield, isWeapon, isWeaponBase} from "@shared/engine/items.js";
import {BONUS_FIELDS, RECHARGES, RULE_LIMITS} from "@shared/engine/item-rules.js";
import {ABILITIES, DAMAGE_TYPES, displayName, entKey} from "@shared/util.js";

/** `draft` has the texts of the fields, and `bad` the names of those that are not right. */
export function ItemRules ({draft, bad, ruleset, onChange}) {
	const t = useT();
	const {idx} = useApp();
	const groups = useMemo(() => {
		const all = baseItemsFor(idx, ruleset).sort((a, b) => a.name.localeCompare(b.name));
		return [["itemRules.weapons", all.filter(isWeapon)], ["itemRules.armor", all.filter(it => isArmor(it) || isShield(it))]];
	}, [idx, ruleset]);
	const weapon = isWeaponBase(idx, draft.base);
	const set = fields => onChange({...draft, ...fields});
	const listed = groups.some(([, list]) => list.some(it => entKey(it.name, it.source) === draft.base));
	const free = ABILITIES.filter(ab => !draft.abilities.some(x => x.ability === ab));
	const bonus = (field, label) => <label className="item-dialog__field"><span>{label}</span>
		<input type="text" inputMode="numeric" maxLength={3} placeholder="0" value={draft[field]} aria-invalid={bad.has(field)} className={bad.has(field) ? "invalid" : ""} onChange={e => set({[field]: e.target.value})} /></label>;
	/** What to write into a field, below its group, while a field of the group is not right. */
	const help = (key, wrong) => (wrong ? <p className="small text-danger item-rules__bad" role="alert">{t(`itemRules.bad.${key}`, {bonus: RULE_LIMITS.bonus, score: RULE_LIMITS.abilityScore, charges: RULE_LIMITS.charges})}</p> : null);
	const anyBad = start => [...bad].some(x => x.startsWith(start));
	const replace = (list, i, fields) => list.map((x, n) => (n === i ? {...x, ...fields} : x));
	const remove = (label, onClick) => <button type="button" className="plain-btn" aria-label={label} title={label} onClick={onClick}>{"✕"}</button>;
	return <>
		<label className="item-dialog__field"><span>{t("itemRules.base")}</span>
			<select value={draft.base} onChange={e => set({base: e.target.value})}>
				<option value="">{t("itemRules.noBase")}</option>
				{draft.base && !listed ? <option value={draft.base}>{displayName(draft.base.split("|")[0])}</option> : null}
				{groups.map(([label, list]) => <optgroup key={label} label={t(label)}>{list.map(it => <option key={entKey(it.name, it.source)} value={entKey(it.name, it.source)}>{it.name} ({sourceText(idx, it.source)})</option>)}</optgroup>)}
			</select>
			<span className="small muted">{t("itemRules.baseHelp")}</span>
		</label>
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
				<input type="text" maxLength={9} placeholder="1d6" aria-label={t("itemRules.extraDice", {n: i + 1})} value={x.dice} aria-invalid={bad.has(`extra.${i}`)} className={bad.has(`extra.${i}`) ? "invalid" : ""} onChange={e => set({extra: replace(draft.extra, i, {dice: e.target.value})})} />
				<select aria-label={t("itemRules.extraType", {n: i + 1})} value={x.type} onChange={e => set({extra: replace(draft.extra, i, {type: e.target.value})})}>{DAMAGE_TYPES.map(type => <option key={type} value={type}>{displayName(type)}</option>)}</select>
				{remove(t("itemRules.extraRemove", {n: i + 1}), () => set({extra: draft.extra.filter((_, n) => n !== i)}))}
			</div>)}
			{help("extra", anyBad("extra."))}
			{draft.extra.length < RULE_LIMITS.extra ? <button type="button" className="btn btn-xs" onClick={() => set({extra: [...draft.extra, {dice: "", type: "fire"}]})}>{t("itemRules.extraAdd")}</button> : null}
		</fieldset> : null}
		<fieldset className="item-rules__list"><legend>{t("itemRules.abilities")}</legend>
			{draft.abilities.map((x, i) => {
				const name = t(`ability.${x.ability}`);
				return <div key={x.ability} className="item-rules__line">
					<select aria-label={t("itemRules.ability", {n: i + 1})} value={x.ability} onChange={e => set({abilities: replace(draft.abilities, i, {ability: e.target.value})})}>{ABILITIES.filter(ab => ab === x.ability || free.includes(ab)).map(ab => <option key={ab} value={ab}>{t(`ability.${ab}`)}</option>)}</select>
					<select aria-label={t("itemRules.mode", {name})} value={x.mode} onChange={e => set({abilities: replace(draft.abilities, i, {mode: e.target.value})})}><option value="add">{t("itemRules.add")}</option><option value="set">{t("itemRules.set")}</option></select>
					<input type="text" inputMode="numeric" maxLength={3} placeholder={x.mode === "set" ? "19" : "+2"} aria-label={t("itemRules.value", {name})} value={x.value} aria-invalid={bad.has(`ability.${i}`)} className={bad.has(`ability.${i}`) ? "invalid" : ""} onChange={e => set({abilities: replace(draft.abilities, i, {value: e.target.value})})} />
					{remove(t("itemRules.abilityRemove", {name}), () => set({abilities: draft.abilities.filter((_, n) => n !== i)}))}
				</div>;
			})}
			{help("ability", anyBad("ability."))}
			{free.length ? <button type="button" className="btn btn-xs" onClick={() => set({abilities: [...draft.abilities, {ability: free[0], mode: "add", value: ""}]})}>{t("itemRules.abilityAdd")}</button> : null}
		</fieldset>
		<fieldset className="item-rules__list"><legend>{t("itemRules.resist")}</legend>
			<div className="chips">{DAMAGE_TYPES.map(type => <button key={type} type="button" className={`chip${draft.resist.includes(type) ? " on" : ""}`} aria-pressed={draft.resist.includes(type)} onClick={() => set({resist: draft.resist.includes(type) ? draft.resist.filter(x => x !== type) : [...draft.resist, type]})}>{displayName(type)}</button>)}</div>
		</fieldset>
		<label className="item-dialog__check item-rules__attune"><input type="checkbox" checked={draft.attune} onChange={e => set({attune: e.target.checked})} /> <span>{t("itemRules.attune")}</span></label>
		<div className="item-rules__numbers">
			{bonus("charges", t("itemRules.charges"))}
			{draft.charges.trim() ? <label className="item-dialog__field"><span>{t("itemRules.recharge")}</span>
				<select value={draft.recharge} onChange={e => set({recharge: e.target.value})}>{RECHARGES.map(x => <option key={x} value={x}>{t(`itemRules.recharge.${x}`)}</option>)}<option value="">{t("itemRules.recharge.none")}</option></select></label> : null}
			{draft.charges.trim() && draft.recharge === "dawn" ? <label className="item-dialog__field"><span>{t("itemRules.regain")}</span>
				<input type="text" maxLength={9} placeholder={t("itemRules.regainAll")} value={draft.regain} aria-invalid={bad.has("regain")} className={bad.has("regain") ? "invalid" : ""} onChange={e => set({regain: e.target.value})} /></label> : null}
		</div>
		{help("charges", bad.has("charges"))}
		{help("regain", bad.has("regain"))}
	</>;
}
