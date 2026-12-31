// The traits, actions and reactions of the NPC form: one group for each list, with its entries. An attack has fields.
import {useT} from "../../i18n/index.js";
import {useApp} from "../../lib/app.jsx";
import {entryForm, toAttack, toText} from "../../lib/npc-form.js";
import {Group} from "./fields.jsx";
import {ATTACK_LISTS, NPC_LIMITS} from "@shared/npc/npc.js";
import {ATTACK_KINDS, MAX_DAMAGE} from "@shared/npc/npc-attack.js";
import {DAMAGE_TYPES, displayName} from "@shared/util.js";
import {ruleFor} from "@shared/engine/rule-differences.js";

/** The names of the groups are the ones of the stat block. */
const HEADS = {trait: "comp.traits", action: "comp.actions", bonus: "comp.bonusActions", reaction: "comp.reactions", legendary: "comp.legendary"};

/** True for a field of this entry (see npcOf). */
export const belongs = (field, entry) => field === entry.id || field.startsWith(`${entry.id}-`);

/** The rows of the damage of an attack. `put` stores a part of the attack. */
function DamageRows ({fields, id, attack, put}) {
	const t = useT();
	const {uid, bind, problem, hide, goToNew} = fields;
	const change = (i, part) => put({damage: attack.damage.map((d, j) => (j === i ? {...d, ...part} : d))});
	const add = () => {
		put({damage: [...attack.damage, {dice: "", type: ""}]});
		hide(`${id}-dice${attack.damage.length}`);
		goToNew(`${id}-dice${attack.damage.length}`);
	};
	return <div className="field">
		<span className="npc-label" id={`${uid}${id}-damage`}>{t("npc.attack.damage")}</span>
		<div className="npc-damage" role="group" aria-labelledby={`${uid}${id}-damage`}>
			{attack.damage.map((d, i) => {
				const removeLabel = t("npc.attack.removeDamage", {n: i + 1});
				return <div key={i} className="npc-damage__row">
					<input type="text" autoComplete="off" maxLength={80} aria-label={t("npc.attack.dice", {n: i + 1})} placeholder="1d8 + 3"
						{...bind(`${id}-dice${i}`, d.dice, dice => change(i, {dice}))} />
					<select aria-label={t("npc.attack.type", {n: i + 1})} value={d.type} onChange={x => change(i, {type: x.target.value})}>
						<option value="">{t("npc.attack.noType")}</option>
						{DAMAGE_TYPES.map(x => <option key={x} value={x}>{displayName(x)}</option>)}
					</select>
					<button type="button" className="plain-btn" aria-label={removeLabel} title={removeLabel}
						onClick={() => put({damage: attack.damage.filter((_, j) => j !== i)})}>✕</button>
					{problem(`${id}-dice${i}`)}
				</div>;
			})}
			{attack.damage.length < MAX_DAMAGE ? <button type="button" className="btn btn-sm" onClick={add}>+ {t("npc.attack.addDamage")}</button> : null}
		</div>
	</div>;
}

/** The fields of an attack. `change` stores a part of the entry. */
function AttackFields ({fields, entry: e, ruleset, change}) {
	const t = useT();
	const {uid, bind, problem} = fields;
	const {attack} = e;
	const put = part => change({attack: {...attack, ...part}});
	// A function and no component: the input keeps its focus.
	const input = (part, label, rest) => <div className="field">
		<label htmlFor={`${uid}${e.id}-${part}`}>{label}</label>
		<input type="text" autoComplete="off" {...bind(`${e.id}-${part}`, attack[part], text => put({[part]: text}))} {...rest} />
	</div>;
	const old = ruleFor(ruleset, "attackText") === "long";
	return <>
		<div className="npc-fields npc-attack">
			<div className="field npc-attack__kind">
				<label htmlFor={`${uid}${e.id}-kind`}>{t("npc.attack.kind")}</label>
				<select id={`${uid}${e.id}-kind`} value={attack.kind} onChange={x => put({kind: x.target.value, ability: undefined})}>
					{ATTACK_KINDS.map(k => <option key={k} value={k}>{t(`npc.attack.${k.replace(",", "-")}`)}</option>)}
				</select>
			</div>
			{input("toHit", t("npc.attack.toHit"), {maxLength: 4})}
			{input("reach", t("npc.attack.reach"), {maxLength: 3, inputMode: "numeric"})}
			{input("range", t("npc.attack.range"), {maxLength: 12, placeholder: "20/60"})}
		</div>
		{["toHit", "reach", "range"].map(part => <div key={part}>{problem(`${e.id}-${part}`)}</div>)}
		<DamageRows fields={fields} id={e.id} attack={attack} put={put} />
		{old || attack.target ? input("target", t("npc.attack.target"), {maxLength: 200, placeholder: old ? t("npc.attack.oneTarget") : ""}) : null}
		{problem(`${e.id}-target`)}
	</>;
}

/** The text of an entry, with the button that puts a spell into it. */
function EntryText ({fields, entry: e, change, spells}) {
	const t = useT();
	const {idx} = useApp();
	const {uid, bind, problem, leave} = fields;
	const onLeave = x => {
		spells.remember(e.id, x.target);
		leave(`${e.id}-text`);
	};
	// As high as the text is long, with about 70 characters in a line.
	const lines = e.text.split("\n").reduce((n, line) => n + 1 + Math.floor(line.length / 70), 0);
	const rows = Math.min(14, Math.max(e.attack ? 2 : 4, lines));
	return <div className="field">
		<span className="npc-label-row">
			<label htmlFor={`${uid}${e.id}-text`}>{t(e.attack ? "npc.attack.extra" : "npc.text")}</label>
			<button type="button" className="btn btn-sm" disabled={!idx} onClick={spells.ask}>+ {t("npc.spell.add")}</button>
		</span>
		<textarea {...bind(`${e.id}-text`, e.text, text => change({text}), onLeave)} rows={rows} />
		<span className="hint">{e.attack ? `${t("npc.attack.extraHint")} ` : ""}{t("npc.textHint")}</span>
		{problem(`${e.id}-text`)}
	</div>;
}

/** The buttons below an open entry: up, attack or free text, and remove. */
function EntryButtons ({fields, list: key, index: i, entry: e, data, change}) {
	const t = useT();
	const {set, errors} = fields;
	const name = e.name.trim() || t("npc.noName");
	const up = () => set(now => ({[key]: now[key].flatMap((x, j) => {
		if (j === i - 1) return [now[key][i], x];
		return j === i ? [] : [x];
	})}));
	const kindButton = () => {
		if (!ATTACK_LISTS.includes(key)) return null;
		if (!e.attack) return <button type="button" className="btn btn-sm" onClick={() => change(toAttack(key, e, data))}>{t("npc.attack.fromText")}</button>;
		// A wrong field of the attack would be lost in the sentence.
		const wrong = Object.keys(errors).some(k => k !== e.id && belongs(k, e));
		return <button type="button" className="btn btn-sm" disabled={wrong} onClick={() => change(toText(e, data.ruleset))}>{t("npc.attack.toText")}</button>;
	};
	return <div className="row">
		{i ? <button type="button" className="btn btn-sm" onClick={up}>{t("npc.up")}</button> : null}
		{kindButton()}
		<button type="button" className="btn btn-sm" aria-label={t("npc.removeName", {name})}
			onClick={() => set(now => ({[key]: now[key].filter(x => x.id !== e.id)}))}>{t("common.remove")}</button>
	</div>;
}

/** One entry of a list. A closed one shows its name, a short text and the messages of its fields. */
function Entry ({fields, list: key, index, entry: e, data, shown, onToggle, onAskSpell, onRemember}) {
	const t = useT();
	const {uid, set, errors, bind, problem} = fields;
	const change = part => set(now => ({[key]: now[key].map(x => (x.id === e.id ? {...x, ...part} : x))}));
	const name = e.name.trim() || t("npc.noName");
	const attackSum = () => [t("npc.attack.sum", {n: e.attack.toHit}), ...e.attack.damage.map(d => `${d.dice} ${d.type}`)].join(" · ");
	const sum = e.attack ? attackSum() : e.text.replace(/\s+/g, " ");
	const body = () => <div className="npc-entry__body">
		<div className="field">
			<label htmlFor={`${uid}${e.id}`}>{t("npc.name")}</label>
			<input type="text" autoComplete="off" maxLength={NPC_LIMITS.entryName} {...bind(e.id, e.name, text => change({name: text}))} />
			{problem(e.id)}
		</div>
		{e.attack ? <AttackFields fields={fields} entry={e} ruleset={data.ruleset} change={change} /> : null}
		<EntryText fields={fields} entry={e} change={change} spells={{ask: () => onAskSpell(key, e), remember: onRemember}} />
		<EntryButtons fields={fields} list={key} index={index} entry={e} data={data} change={change} />
	</div>;
	return <li className="npc-entry">
		<button type="button" className="plain-btn npc-entry__head" aria-expanded={shown} onClick={onToggle}>
			<span aria-hidden="true">{shown ? "▾" : "▸"}</span> <b>{name}</b> {shown ? null : <span className="small muted">{sum}</span>}
		</button>
		{shown ? body() : Object.keys(errors).filter(k => belongs(k, e)).map(k => <div key={k}>{problem(k)}</div>)}
	</li>;
}

/**
 * The entries of one list (NPC_LISTS). `open` is the id of the open entry, and `onOpen` changes it. `onAskSpell` gets the
 * list and the entry that wants a spell, and `onRemember` the place of the cursor in a text that the DM leaves.
 */
export function EntryGroup ({fields, list: key, data, open, onOpen, onAskSpell, onRemember}) {
	const t = useT();
	const {form, set, goToNew} = fields;
	const list = form[key];
	const add = make => {
		const made = make(entryForm());
		set(now => ({[key]: [...now[key], made]}));
		onOpen(made.id);
		goToNew(made.id);
	};
	const kinds = [["", x => x], ...(ATTACK_LISTS.includes(key) ? [["Attack", x => toAttack(key, x, data)]] : [])];
	return <Group title={t(HEADS[key])}>
		{list.length ? <ul className="list-plain npc-entries">{list.map((e, i) => (
			<Entry key={e.id} fields={fields} list={key} index={i} entry={e} data={data} shown={open === e.id}
				onToggle={() => onOpen(open === e.id ? null : e.id)} onAskSpell={onAskSpell} onRemember={onRemember} />
		))}</ul> : null}
		{list.length < 30 ? <div className="row">{kinds.map(([kind, make]) => (
			<button key={kind} type="button" className="btn btn-sm" onClick={() => add(make)}>+ {t(`npc.add.${key}${kind}`)}</button>
		))}</div> : null}
	</Group>;
}
