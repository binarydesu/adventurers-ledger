// The form of one NPC with its stat block beside it. On a narrow screen, a button changes between the two. Nothing is
// stored before "Save", so the form asks before the DM leaves it with changes. The fields are in lib/npc-form.js. The app
// computes some values (shared/npc/npc-values.js). One that the DM has overwritten has the button to take it back beside it.
import {useEffect, useId, useMemo, useRef, useState} from "react";
import {get, post, put} from "../../lib/api.js";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {useNarrow} from "../../lib/narrow.js";
import {holdPage} from "../../lib/router.js";
import {LISTS, computedTexts, crChoices, entryForm, isChanged, npcForm, npcOf, overwrite, ownCount, sizeChoices, takeBack, toAttack, toText} from "../../lib/npc-form.js";
import {Confirm, Modal} from "../ui.jsx";
import {NpcPicture, PicturePicker} from "./NpcPicture.jsx";
import {MonsterView, SIGN, rollMask} from "../MonsterStat.jsx";
import {SidekickDialog} from "./SidekickDialog.jsx";
import {EntityView} from "../EntityView.jsx";
import {NpcRating} from "./NpcRating.jsx";
import {FilterList, spellColumns, spellFilterDefs, spellRow} from "../FilterList.jsx";
import {ATTACK_LISTS, NPC_LIMITS, NPC_LISTS, npcStat} from "@shared/npc/npc.js";
import {insertSpell} from "@shared/npc/npc-text.js";
import {spellFitsRuleset} from "@shared/engine/sources.js";
import {canCompute} from "@shared/npc/npc-values.js";
import {ATTACK_KINDS, MAX_DAMAGE} from "@shared/npc/npc-attack.js";
import {MOVES, STAT_LIMITS} from "@shared/monster-stat.js";
import {MAX_SIDEKICK_LEVEL, missingSpells, sidekickCasting} from "@shared/npc/sidekick-data.js";
import {canChoose, recommendedSpells, sidekickClass, sidekickClasses, spellEntry} from "@shared/npc/sidekick.js";
import {ABILITIES, DAMAGE_TYPES, SKILLS, abilityMod, displayName, entKey} from "@shared/util.js";

/** The names of the groups are the ones of the stat block. */
const HEADS = {trait: "comp.traits", action: "comp.actions", bonus: "comp.bonusActions", reaction: "comp.reactions", legendary: "comp.legendary"};

/** True for a field of this entry (see npcOf). */
const belongs = (field, entry) => field === entry.id || field.startsWith(`${entry.id}-`);

function Group ({title, children}) {
	return <fieldset className="npc-group"><legend>{title}</legend>{children}</fieldset>;
}

/** How many cantrips and spells a sidekick has, and how many its level allows. */
function spellCount (t, npc) {
	const {cantrips, spells} = sidekickCasting(npc);
	const c = npc.sidekick.spells.filter(s => !s.level).length;
	return t("side.known", {c, cantrips, s: npc.sidekick.spells.length - c, spells});
}

/**
 * All spells of the data. The ones of the rules version of the NPC come first. With `caster`, a sidekick that casts spells,
 * these are only the spells that it can choose, and not more than its level allows, until the DM wants all of them.
 */
function SpellPicker ({title, ruleset, caster = null, onPick, onClose}) {
	const t = useT();
	const {idx, setPopover} = useApp();
	const [all, setAll] = useState(false);
	const casting = useMemo(() => (caster ? sidekickCasting(caster) : null), [caster]);
	const known = new Set(caster?.sidekick.spells.map(s => entKey(s.name, s.source)));
	const left = caster && !all ? missingSpells(caster) : null;
	const isFull = spell => Boolean(left) && left[spell.level ? "spells" : "cantrips"] <= 0;
	const only = all ? null : casting;
	const rows = useMemo(() => [...idx.spells].filter(([, spell]) => !only || canChoose(only, spell)).map(([key, spell]) => (spellFitsRuleset(idx, spell, ruleset) ? spellRow(spell, key)
		: spellRow(spell, key, {row: {last: true, marks: <span className="pill">{t("party.rules", {ruleset: ruleset === "2014" ? "2024" : "2014"})}</span>}}))), [idx, ruleset, only, t]);
	const filters = useMemo(() => spellFilterDefs(rows, t), [rows, t]);
	return <Modal title={title} onClose={onClose} variant="picker">
		<div className="picker__limits">
			{casting ? <>
				<p>{t(casting.role.classes.length ? "side.pick.hint" : "side.pick.noRole", {classes: casting.role.classes.map(displayName).join(", "), level: casting.maxLevel})} {t("npc.spell.hint", {ruleset})}</p>
				<p role="status"><b>{spellCount(t, caster)}</b>{left && Math.min(left.cantrips, left.spells) <= 0 ? ` ${t("side.pick.full")}` : ""}</p>
				<label className="row small"><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} /> {t("side.pick.all")}</label>
			</> : <p>{t("npc.spell.hint", {ruleset})}</p>}
		</div>
		<FilterList rows={rows} columns={spellColumns(t)} filters={filters} onShow={r => setPopover(r.entity)}
			renderDetail={r => <EntityView kind="spell" entity={r.entity.entity} />}
			action={{label: r => t(known.has(r.key) ? "side.pick.known" : "common.add"), disabled: r => known.has(r.key) || isFull(r.entity.entity), onClick: r => onPick(r.entity.entity)}} />
	</Modal>;
}

/** The parties of the DM with a check mark at the ones where the sidekick travels. `onChange` gets the new list. */
function SidekickParties ({party, value, onChange}) {
	const t = useT();
	const {toast} = useApp();
	const uid = useId();
	const [parties, setParties] = useState([party]);
	useEffect(() => {
		get("/api/parties").then(r => setParties(r.parties.filter(p => p.role === "dm")), e => toast(e.message, "error"));
	}, [toast]);
	return <div className="side-parties" role="group" aria-labelledby={`${uid}t`} aria-describedby={`${uid}h`}>
		<span className="npc-label" id={`${uid}t`}>{t("side.parties")}</span>
		<div className="side-parties__list">{parties.map(({id, name}) => {
			const on = value.some(p => p.id === id);
			return <label key={id}><input type="checkbox" checked={on} onChange={() => onChange(on ? value.filter(p => p.id !== id) : [...value, {id}])} /> <span>{name}</span></label>;
		})}</div>
		<span className="small muted" id={`${uid}h`}>{t("side.partiesHint")}</span>
	</div>;
}

/** The spells of a sidekick: what its level allows, what is missing, and the list. `onChange` gets the new list. */
function SidekickSpells ({npc, onChange, onAdd}) {
	const t = useT();
	const {idx, setPopover} = useApp();
	const {role} = sidekickCasting(npc);
	const list = npc.sidekick.spells;
	const missing = missingSpells(npc);
	const more = useMemo(() => (idx ? recommendedSpells(idx, npc) : []), [idx, npc]);
	const problems = ["cantrips", "spells"].filter(k => missing[k]).map(k => t(`side.${k}.${missing[k] > 0 ? "missing" : "extra"}`, {n: Math.abs(missing[k])}));
	const levels = [...new Set(list.map(s => s.level))].sort((a, b) => a - b);
	return <div className="side-spells">
		<div className="npc-label-row"><span className="npc-label">{t("side.spells")}</span><button type="button" className="btn btn-sm" disabled={!idx} onClick={onAdd}>+ {t("npc.spell.add")}</button></div>
		<p className="small muted">{[role.name && t("side.roleOf", {name: role.name, ability: t(`ability.${role.ability}`)}), spellCount(t, npc)].filter(Boolean).join(" ")} <span role="status">{problems.length ? <b>{problems.join(" ")}</b> : null}</span></p>
		{more.length ? <p className="small side-spells__more"><span>{t("side.recommended", {names: more.map(s => s.name).join(", ")})}</span> <button type="button" className="btn btn-sm" onClick={() => onChange([...list, ...more])}>{t("side.recommended.add")}</button></p> : null}
		{levels.map(level => <div key={level} className="side-spells__row">
			<span className="small muted">{level ? t("side.spellLevel", {n: level}) : t("side.row.cantrips")}</span>
			<ul className="list-plain">{list.filter(s => s.level === level).map(s => {
				const key = entKey(s.name, s.source);
				const entity = idx?.spells.get(key);
				return <li key={key} className="side-spell">
					{entity ? <button type="button" className="rd__ref" onClick={() => setPopover(spellRow(entity, key).entity)}>{s.name}</button> : <span>{s.name}</span>}
					<button type="button" className="plain-btn" aria-label={t("npc.removeName", {name: s.name})} title={t("npc.removeName", {name: s.name})} onClick={() => onChange(list.filter(x => x !== s))}>✕</button>
				</li>;
			})}</ul>
		</div>)}
	</div>;
}

export function NpcForm ({npc, party, onClose, onSaved, onGone}) {
	const t = useT();
	const {idx} = useApp();
	const uid = useId();
	const narrow = useNarrow();
	const [doc, setDoc] = useState(npc); // the stored NPC. A new one has no id.
	const [start, setStart] = useState(() => npcForm(npc.data));
	const [form, setForm] = useState(start);
	const [left, setLeft] = useState({}); // the fields that the DM has left, so their messages may show
	const [open, setOpen] = useState(null); // the id of the open entry
	const [stat, setStat] = useState(false); // a narrow screen shows the stat block
	const [busy, setBusy] = useState(false);
	const [saved, setSaved] = useState(false);
	const [failed, setFailed] = useState(null); // {message, conflict, gone}
	const [picking, setPicking] = useState(false); // the choice of a picture is open
	const [leaving, setLeaving] = useState(null); // what to do after the question
	const [spellFor, setSpellFor] = useState(null); // the text that gets a spell: {list, entry, from, to}
	const [rating, setRating] = useState(false); // the dialog for another challenge rating
	const [choosing, setChoosing] = useState(false); // the spells for a sidekick
	const [leveling, setLeveling] = useState(null); // the dialog for the levels of a sidekick: "next" or "back"
	const cursors = useRef(new Map()); // the place of the cursor in each text when the DM left it
	const formRef = useRef(null);
	const valid = useRef(new Map());
	const press = useRef(null); // the fields that the DM left with the press that is not over yet
	const {npc: data, errors} = useMemo(() => npcOf(form, doc.data, start, valid.current), [form, doc, start]);
	const block = useMemo(() => npcStat(data), [data]);
	const texts = useMemo(() => computedTexts(data), [data]);
	const changed = isChanged(form, start);
	const set = part => {
		setForm(now => ({...now, ...(typeof part === "function" ? part(now) : part)}));
		setSaved(false);
		setFailed(now => (now?.conflict || now?.gone ? now : null));
	};

	useEffect(() => {
		if (!changed) return undefined;
		const onUnload = e => {
			e.preventDefault();
			e.returnValue = "";
		};
		window.addEventListener("beforeunload", onUnload);
		const release = holdPage(leave => setLeaving(() => leave));
		return () => {
			window.removeEventListener("beforeunload", onUnload);
			release();
		};
	}, [changed]);

	// An empty form starts at the name.
	useEffect(() => {
		if (!npc.id && !npc.data.name) formRef.current?.querySelector('[data-field="name"]')?.focus();
		// eslint-disable-next-line react-hooks/exhaustive-deps -- only when the form opens
	}, []);

	/** Show the field with this key, also when it is in a closed entry or behind the stat block. */
	const goTo = key => {
		setStat(false);
		const entry = LISTS.flatMap(list => form[list]).find(e => belongs(key, e));
		if (entry) setOpen(entry.id);
		setTimeout(() => {
			const field = formRef.current?.querySelector(`[data-field="${CSS.escape(key)}"]`);
			field?.scrollIntoView({block: "center"});
			// The text about an ability score is under all six of them.
			document.getElementById(field?.getAttribute("aria-describedby"))?.scrollIntoView({block: "nearest"});
			field?.focus({preventScroll: true});
		});
	};
	const load = next => {
		const fresh = npcForm(next.data);
		setDoc(next);
		setStart(fresh);
		setForm(fresh);
		setLeft({});
		setOpen(null);
		setFailed(null);
	};
	/** Shows the messages of these fields and goes to the first one. False without a wrong field. */
	const showWrong = (wrong, message) => {
		if (!wrong.length) return false;
		setLeft(Object.fromEntries(wrong.map(k => [k, true])));
		setFailed({message: errors.all || t(message)});
		// A field of a closed entry is not on the page yet. The entries are the last groups of the form.
		const first = [...formRef.current.querySelectorAll("[data-field]")].map(x => x.dataset.field).find(k => wrong.includes(k)) || wrong.find(k => k !== "all");
		if (first) goTo(first);
		return true;
	};
	const save = async ({asNew = false} = {}) => {
		if (showWrong(Object.keys(errors), "npc.wrong")) return;
		setBusy(true);
		setFailed(null);
		try {
			const res = doc.id && !asNew ? await put(`/api/npcs/${doc.id}`, {version: doc.version, data}) : await post("/api/npcs", {data});
			// The DM can type on while the answer comes.
			setDoc(res.npc);
			setStart(form);
			setSaved(true);
			onSaved(res);
		} catch (e) {
			setFailed({message: e.message, conflict: e.status === 409, gone: e.status === 404 && Boolean(doc.id)});
			if (e.status === 404 || e.status === 409) onGone();
		} finally {
			setBusy(false);
		}
	};
	const reload = async () => {
		try {
			load((await get(`/api/npcs/${doc.id}`)).npc);
		} catch (e) {
			setFailed({message: e.message, gone: e.status === 404});
		}
	};
	const close = () => (changed ? setLeaving(() => onClose) : onClose());

	/** A message moves what is below it. It waits for the end of the click, or the button moves away from the pointer. */
	const show = keys => setLeft(now => ({...now, ...Object.fromEntries(keys.map(k => [k, true]))}));
	const leave = key => (press.current ? press.current.push(key) : setTimeout(() => show([key])));
	const onPress = () => {
		if (press.current) return;
		press.current = [];
		const end = () => {
			for (const type of ["pointerup", "pointercancel"]) window.removeEventListener(type, end);
			setTimeout(() => {
				show(press.current);
				press.current = null;
			});
		};
		for (const type of ["pointerup", "pointercancel"]) window.addEventListener(type, end);
	};

	/** What every field has: its value, its name for the messages, and its message. */
	const bind = (key, value = form[key], onText = text => set({[key]: text}), onLeave = () => leave(key)) => {
		const wrong = left[key] && errors[key];
		return {id: `${uid}${key}`, "data-field": key, value, "aria-invalid": Boolean(wrong), "aria-describedby": wrong ? `${uid}${key}-error` : undefined, onChange: e => onText(e.target.value), onBlur: onLeave};
	};
	/** The same for a value that the app computes. An empty field goes back to the computed value when the DM leaves it. */
	const bindValue = key => bind(key, form.own[key] ?? texts[key] ?? "", text => set(now => overwrite(now, key, text)), () => {
		if (form.own[key]?.trim() === "" && start.own[key] !== "" && canCompute(key)) set(now => takeBack(now, key));
		else leave(key);
	});
	/** The mark of an overwritten value: the button that takes it back. */
	const own = (key, name) => (key in form.own && canCompute(key) ? <button type="button" className="plain-btn npc-own" aria-label={t("npc.takeBack", {name})} title={t("npc.takeBack", {name})} onClick={() => {
		set(now => takeBack(now, key));
		setTimeout(() => formRef.current?.querySelector(`[data-field="${CSS.escape(key)}"]`)?.focus());
	}}>↺</button> : null);
	const problem = key => (left[key] && errors[key] ? <p className="field-error small" id={`${uid}${key}-error`}>{errors[key]}</p> : null);
	const field = (key, label, {hint, cls = "", ...rest} = {}) => <div className={`field${cls ? ` ${cls}` : ""}`}>
		<label htmlFor={`${uid}${key}`}>{label}</label>
		<input type="text" autoComplete="off" {...bind(key)} {...rest} />
		{hint ? <span className="hint">{hint}</span> : null}
		{problem(key)}
	</div>;
	const value = (key, label, {cls = "", ...rest} = {}) => <div className={`field${cls ? ` ${cls}` : ""}`}>
		<span className="npc-label-row"><label htmlFor={`${uid}${key}`}>{label}</label>{own(key, label)}</span>
		<input type="text" autoComplete="off" {...bindValue(key)} {...rest} />
		{problem(key)}
	</div>;
	const number = (key, label, rest) => field(key, label, {inputMode: "numeric", maxLength: 5, cls: "npc-short", ...rest});
	const choice = (key, label, options) => <div className="field"><label htmlFor={`${uid}${key}`}>{label}</label><select {...bind(key)}><option value="">–</option>{options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></div>;

	/** The fields of an attack. `change` stores a part of the entry. */
	const attackFields = (e, change) => {
		const {attack} = e;
		const put = part => change({attack: {...attack, ...part}});
		const input = (part, label, rest) => <div className="field">
			<label htmlFor={`${uid}${e.id}-${part}`}>{label}</label>
			<input type="text" autoComplete="off" {...bind(`${e.id}-${part}`, attack[part], text => put({[part]: text}))} {...rest} />
		</div>;
		const damage = (i, part) => put({damage: attack.damage.map((d, j) => (j === i ? {...d, ...part} : d))});
		const old = data.ruleset === "2014";
		return <>
			<div className="npc-fields npc-attack">
				<div className="field npc-attack__kind"><label htmlFor={`${uid}${e.id}-kind`}>{t("npc.attack.kind")}</label><select id={`${uid}${e.id}-kind`} value={attack.kind} onChange={x => put({kind: x.target.value, ability: undefined})}>{ATTACK_KINDS.map(k => <option key={k} value={k}>{t(`npc.attack.${k.replace(",", "-")}`)}</option>)}</select></div>
				{input("toHit", t("npc.attack.toHit"), {maxLength: 4})}
				{input("reach", t("npc.attack.reach"), {maxLength: 3, inputMode: "numeric"})}
				{input("range", t("npc.attack.range"), {maxLength: 12, placeholder: "20/60"})}
			</div>
			{["toHit", "reach", "range"].map(part => <div key={part}>{problem(`${e.id}-${part}`)}</div>)}
			<div className="field">
				<span className="npc-label" id={`${uid}${e.id}-damage`}>{t("npc.attack.damage")}</span>
				<div className="npc-damage" role="group" aria-labelledby={`${uid}${e.id}-damage`}>
					{attack.damage.map((d, i) => <div key={i} className="npc-damage__row">
						<input type="text" autoComplete="off" maxLength={80} aria-label={t("npc.attack.dice", {n: i + 1})} placeholder="1d8 + 3" {...bind(`${e.id}-dice${i}`, d.dice, dice => damage(i, {dice}))} />
						<select aria-label={t("npc.attack.type", {n: i + 1})} value={d.type} onChange={x => damage(i, {type: x.target.value})}><option value="">{t("npc.attack.noType")}</option>{DAMAGE_TYPES.map(x => <option key={x} value={x}>{displayName(x)}</option>)}</select>
						<button type="button" className="plain-btn" aria-label={t("npc.attack.removeDamage", {n: i + 1})} title={t("npc.attack.removeDamage", {n: i + 1})} onClick={() => put({damage: attack.damage.filter((_, j) => j !== i)})}>✕</button>
						{problem(`${e.id}-dice${i}`)}
					</div>)}
					{attack.damage.length < MAX_DAMAGE ? <button type="button" className="btn btn-sm" onClick={() => {
						put({damage: [...attack.damage, {dice: "", type: ""}]});
						setLeft(now => ({...now, [`${e.id}-dice${attack.damage.length}`]: false}));
						goToNew(`${e.id}-dice${attack.damage.length}`);
					}}>+ {t("npc.attack.addDamage")}</button> : null}
				</div>
			</div>
			{old || attack.target ? input("target", t("npc.attack.target"), {maxLength: 200, placeholder: old ? t("npc.attack.oneTarget") : ""}) : null}
			{problem(`${e.id}-target`)}
		</>;
	};
	/** Puts the spell where the cursor was, and the cursor behind it. */
	const addSpell = spell => {
		const {list, entry, from, to} = spellFor;
		const {at, ...part} = insertSpell(entry, {from, to}, spell);
		set(now => ({[list]: now[list].map(e => (e.id === entry.id ? {...e, ...part} : e))}));
		cursors.current.set(entry.id, [at, at]);
		setSpellFor(null);
		setTimeout(() => {
			const field = formRef.current?.querySelector(`[data-field="${entry.id}-text"]`);
			field?.focus();
			field?.setSelectionRange(at, at);
		});
	};
	const entries = key => {
		const list = form[key];
		const change = (id, part) => set(now => ({[key]: now[key].map(e => (e.id === id ? {...e, ...part} : e))}));
		return <Group key={key} title={t(HEADS[key])}>
			{list.length ? <ul className="list-plain npc-entries">{list.map((e, i) => {
				const shown = open === e.id;
				const name = e.name.trim() || t("npc.noName");
				const sum = e.attack ? [t("npc.attack.sum", {n: e.attack.toHit}), ...e.attack.damage.map(d => `${d.dice} ${d.type}`)].join(" · ") : e.text.replace(/\s+/g, " ");
				return <li key={e.id} className="npc-entry">
					<button type="button" className="plain-btn npc-entry__head" aria-expanded={shown} onClick={() => setOpen(shown ? null : e.id)}>
						<span aria-hidden="true">{shown ? "▾" : "▸"}</span> <b>{name}</b> {shown ? null : <span className="small muted">{sum}</span>}
					</button>
					{shown ? <div className="npc-entry__body">
						<div className="field"><label htmlFor={`${uid}${e.id}`}>{t("npc.name")}</label><input type="text" autoComplete="off" maxLength={NPC_LIMITS.entryName} {...bind(e.id, e.name, text => change(e.id, {name: text}))} />{problem(e.id)}</div>
						{e.attack ? attackFields(e, part => change(e.id, part)) : null}
						<div className="field">
							<span className="npc-label-row"><label htmlFor={`${uid}${e.id}-text`}>{t(e.attack ? "npc.attack.extra" : "npc.text")}</label>
								<button type="button" className="btn btn-sm" disabled={!idx} onClick={() => {
									const [from, to] = cursors.current.get(e.id) || [e.text.length, e.text.length];
									setSpellFor({list: key, entry: e, from, to});
								}}>+ {t("npc.spell.add")}</button></span>
							<textarea {...bind(`${e.id}-text`, e.text, text => change(e.id, {text}), x => {
								cursors.current.set(e.id, [x.target.selectionStart, x.target.selectionEnd]);
								leave(`${e.id}-text`);
							})} rows={Math.min(14, Math.max(e.attack ? 2 : 4, e.text.split("\n").reduce((n, line) => n + 1 + Math.floor(line.length / 70), 0)))} />
							<span className="hint">{e.attack ? `${t("npc.attack.extraHint")} ` : ""}{t("npc.textHint")}</span>
							{problem(`${e.id}-text`)}
						</div>
						<div className="row">
							{i ? <button type="button" className="btn btn-sm" onClick={() => set(now => ({[key]: now[key].flatMap((x, j) => (j === i - 1 ? [now[key][i], x] : j === i ? [] : [x]))}))}>{t("npc.up")}</button> : null}
							{!ATTACK_LISTS.includes(key) ? null : e.attack ? <button type="button" className="btn btn-sm" disabled={Object.keys(errors).some(k => k !== e.id && belongs(k, e))} onClick={() => change(e.id, toText(e, data.ruleset))}>{t("npc.attack.toText")}</button>
								: <button type="button" className="btn btn-sm" onClick={() => change(e.id, toAttack(key, e, data))}>{t("npc.attack.fromText")}</button>}
							<button type="button" className="btn btn-sm" aria-label={t("npc.removeName", {name})} onClick={() => set(now => ({[key]: now[key].filter(x => x.id !== e.id)}))}>{t("common.remove")}</button>
						</div>
					</div> : Object.keys(errors).filter(k => belongs(k, e)).map(k => <div key={k}>{problem(k)}</div>)}
				</li>;
			})}</ul> : null}
			{list.length < 30 ? <div className="row">{[["", x => x], ...(ATTACK_LISTS.includes(key) ? [["Attack", x => toAttack(key, x, data)]] : [])].map(([kind, make]) => <button key={kind} type="button" className="btn btn-sm" onClick={() => {
				const made = make(entryForm());
				set(now => ({[key]: [...now[key], made]}));
				setOpen(made.id);
				goToNew(made.id);
			}}>+ {t(`npc.add.${key}${kind}`)}</button>)}</div> : null}
		</Group>;
	};
	const goToNew = id => setTimeout(() => {
		const input = formRef.current?.querySelector(`[data-field="${id}"]`);
		(input?.closest(".npc-damage__row") || input?.closest(".npc-entry"))?.scrollIntoView({block: "nearest"});
		input?.focus();
	});

	const skills = Object.keys(SKILLS).filter(k => !form.skills.some(x => x.key === k));
	const setLevel = (key, level) => set(now => ({skills: now.skills.map(x => (x.key === key ? {...x, level} : x))}));
	/** A row of the skills: the proficiency, the value, and what `children` has at the end. */
	const skillRow = (key, name, level, onLevel, children) => <div key={key} className="npc-skill">
		<label htmlFor={`${uid}${key}`}>{name}</label>
		{canCompute(key) ? <select aria-label={t("npc.level", {name})} value={level} onChange={e => onLevel(Number(e.target.value))}>{(key === "initiative" ? [0, 1, 2] : [1, 2]).map(n => <option key={n} value={n}>{t(`npc.level.${n}`)}</option>)}</select> : <span />}
		<input type="text" maxLength={20} autoComplete="off" {...bindValue(key)} />
		<span className="npc-skill__own">{own(key, name)}</span>
		<span>{children}</span>
		{problem(key)}
	</div>;
	const overwritten = ownCount(form);
	const {sidekick} = data;
	const casting = useMemo(() => sidekickCasting(data), [data]);
	const setSpells = change => set(now => ({sidekick: {...now.sidekick, spells: change(now.sidekick.spells)}}));
	const canStep = sidekick && sidekick.levels.length < MAX_SIDEKICK_LEVEL && sidekickClass(idx, sidekick.class.key);
	const wrong = Object.keys(errors).length > 0;
	/** A button for the levels. The dialog starts with the values of the form, so they must be right first. */
	const levelButton = (kind, label) => <button type="button" className="btn btn-sm" aria-haspopup="dialog" disabled={wrong} onClick={() => setLeveling(kind)}>{label}</button>;
	const formId = `${uid}form`;
	return <><Modal title={form.name.trim() || t("npc.one")} onClose={close} variant="npc" footer={<>
		{failed ? <div className="alert alert-danger npc-failed" role="alert">
			{failed.conflict ? t("npc.conflict") : failed.gone ? t("npc.gone") : failed.message}
			{failed.conflict || failed.gone ? <span className="row">
				{failed.conflict ? <button type="button" className="btn btn-sm" onClick={reload}>{t("npc.loadNewest")}</button> : null}
				<button type="button" className="btn btn-sm" onClick={() => save({asNew: true})}>{t("npc.saveAsNew")}</button>
			</span> : null}
		</div> : null}
		{narrow ? <button type="button" className="btn" aria-pressed={stat} onClick={() => setStat(!stat)}>{t(stat ? "npc.showForm" : "npc.showStat")}</button> : null}
		<span className="small muted npc-state" role="status">{busy ? t("npc.saving") : saved && !changed ? t("common.saved") : changed || !doc.id ? t("npc.unsaved") : ""}</span>
		<button type="button" className="btn" onClick={close}>{t("common.close")}</button>
		<button type="submit" form={formId} className="btn btn-primary" disabled={busy || (Boolean(doc.id) && !changed)}>{t("common.save")}</button>
	</>}>
		<form id={formId} ref={formRef} className="npc-form" hidden={narrow && stat} noValidate onPointerDown={onPress} onSubmit={e => {
			e.preventDefault();
			if (!busy) save();
		}}>
			<Group title={t("npc.basics")}>
				<div className="npc-fields">
					{field("name", t("npc.name"), {maxLength: NPC_LIMITS.name, cls: "npc-wide"})}
					{choice("size", t("comp.col.size"), sizeChoices(start.size))}
					<div className="field"><label htmlFor={`${uid}ruleset`}>{t("npc.rules")}</label><select {...bind("ruleset")}><option>2014</option><option>2024</option></select></div>
					{field("kind", t("npc.kind"), {maxLength: 100, placeholder: t("npc.kindExample")})}
					{field("tags", t("npc.tags"), {maxLength: 200, placeholder: t("npc.tagsExample")})}
					{choice("cr", t("npc.cr"), crChoices(start.cr).map(x => [x, x]))}
					{value("pb", t("npc.pb"), {maxLength: 3})}
					{field("playersName", t("npc.playersName"), {maxLength: NPC_LIMITS.name, cls: "npc-wide", placeholder: t("common.optional"), hint: t("npc.playersNameHint")})}
					<NpcPicture form={form} error={problem("token")} onPick={() => setPicking(true)} onRemove={() => set({token: ""})} />
				</div>
				{sidekick ? null : <div className="row mb"><button type="button" className="btn btn-sm" aria-haspopup="dialog" onClick={() => showWrong(Object.keys(errors).filter(k => k !== "name"), "npc.rating.wrong") || setRating(true)}>{t("npc.rating.open")}</button></div>}
				<div className="field">
					<label htmlFor={`${uid}note`}>{t("npc.note")}</label>
					<textarea {...bind("note")} rows={3} maxLength={NPC_LIMITS.note} placeholder={t("npc.noteExample")} />
				</div>
				<p className="small muted npc-origin">{[
					doc.data.from ? t("npc.copyOf", {name: doc.data.from.name}) : "",
					data.ruleset === party.ruleset ? "" : t("npc.otherRules", {ruleset: party.ruleset}),
					data.ruleset === start.ruleset ? "" : t("npc.rulesChanged", {ruleset: data.ruleset}),
				].filter(Boolean).join(" ")}</p>
				{!sidekick && sidekickClasses(idx).length ? <div className="row side-make">{levelButton("next", t("side.make"))}<span className="small muted">{t(wrong ? "side.wrong" : "side.makeHint")}</span></div> : null}
			</Group>
			{sidekick ? <Group title={t("side.title")}>
				<div className="row side-line">
					<b className="grow">{t("side.classLevel", {name: sidekick.class.name, n: sidekick.levels.length})}</b>
					{canStep ? levelButton("next", t("side.next", {n: sidekick.levels.length + 1})) : null}
					{levelButton("back", t("side.back", {n: sidekick.levels.length}))}
				</div>
				<p className="small muted">{t(wrong ? "side.wrong" : !idx || canStep ? "side.hint" : sidekick.levels.length < MAX_SIDEKICK_LEVEL ? "side.gone" : "side.max", {name: sidekick.class.name})}</p>
				{casting ? <SidekickSpells npc={data} onAdd={() => setChoosing(true)} onChange={spells => setSpells(() => spells)} /> : null}
				<SidekickParties party={party} value={sidekick.parties} onChange={parties => set(now => ({sidekick: {...now.sidekick, parties}}))} />
			</Group> : null}
			<Group title={t("npc.defenseTitle")}>
				<div className="npc-fields">
					{field("ac", t("npc.ac"), {maxLength: STAT_LIMITS.ac, cls: "npc-full", placeholder: t("npc.acExample")})}
					<div className="field"><label htmlFor={`${uid}dice`}>{t("npc.dice")}</label><input type="text" autoComplete="off" inputMode="numeric" maxLength={3} {...bind("dice", form.dice, text => set(now => ({...takeBack(now, "hpDice"), dice: text})))} />{problem("dice")}</div>
					{value("hp", t("npc.hp"), {inputMode: "numeric", maxLength: 5})}
					{value("hpDice", t("npc.hpDice"), {maxLength: 100, cls: "npc-wide", placeholder: t("npc.hpDiceExample")})}
				</div>
			</Group>
			<Group title={t("npc.speeds")}>
				<div className="npc-fields npc-fields--short">
					{MOVES.map(k => <div key={k}>{number(k, t(`npc.speed.${k}`), {maxLength: 3})}</div>)}
					<label className="npc-check"><input type="checkbox" checked={form.hover} onChange={e => set({hover: e.target.checked})} /> {t("npc.hover")}</label>
				</div>
			</Group>
			<Group title={t("npc.abilities")}>
				<div className="npc-abilities">{ABILITIES.map(a => {
					const mod = SIGN(abilityMod(data[a]));
					return <div key={a} className="ability-box">
						<label className="abbr" htmlFor={`${uid}${a}`}>{t(`abilityShort.${a}`)}</label>
						<input type="text" inputMode="numeric" maxLength={2} autoComplete="off" {...bind(a)} />
						<div className="mod">{mod}</div>
						<span className="npc-save">
							<input type="checkbox" aria-label={t("npc.saveProficient", {ability: t(`ability.${a}`)})} title={t("npc.saveProficient", {ability: t(`ability.${a}`)})} checked={form.saves.includes(a)} onChange={e => set(now => ({saves: ABILITIES.filter(x => (x === a ? e.target.checked : now.saves.includes(x)))}))} />
							<label className="abbr" htmlFor={`${uid}save.${a}`}>{t("npc.save")}</label>
							{own(`save.${a}`, t("npc.saveOf", {ability: t(`ability.${a}`)}))}
						</span>
						<input type="text" maxLength={20} autoComplete="off" aria-label={t("npc.saveOf", {ability: t(`ability.${a}`)})} {...bindValue(`save.${a}`)} />
					</div>;
				})}</div>
				{ABILITIES.map(a => <div key={a}>{problem(a)}{problem(`save.${a}`)}</div>)}
				<p className="small muted npc-computed" role="status">{overwritten ? t(overwritten === 1 ? "npc.own.one" : "npc.own", {n: overwritten}) : t(sidekick ? "npc.computed.sidekick" : "npc.computed")}</p>
			</Group>
			<Group title={t("npc.skills")}>
				<div className="npc-skills">
					{skillRow("initiative", t("comp.initiative"), form.initiative, level => set({initiative: level}))}
					{form.skills.map(x => skillRow(`skill.${x.key}`, displayName(x.key), x.level, level => setLevel(x.key, level),
						<button type="button" className="plain-btn" aria-label={t("npc.removeName", {name: displayName(x.key)})} title={t("npc.removeName", {name: displayName(x.key)})} onClick={() => set(now => ({...takeBack(now, `skill.${x.key}`), skills: now.skills.filter(y => y.key !== x.key)}))}>✕</button>))}
				</div>
				{skills.length && form.skills.length < 20 ? <select className="npc-add-skill" aria-label={t("npc.addSkill")} value="" onChange={e => {
					const key = e.target.value;
					set(now => ({skills: [...now.skills, {key, level: 1}]}));
				}}><option value="">+ {t("npc.addSkill")}</option>{skills.map(k => <option key={k} value={k}>{displayName(k)}</option>)}</select> : null}
			</Group>
			<Group title={t("npc.sensesTitle")}>
				<div className="npc-fields">
					{field("senses", t("comp.senses"), {maxLength: 2000, cls: "npc-most", placeholder: t("npc.sensesExample")})}
					{value("passive", t("npc.passive"), {inputMode: "numeric", maxLength: 2})}
					{field("languages", t("comp.languages"), {maxLength: 3000, cls: "npc-full", placeholder: t("npc.languagesExample")})}
				</div>
			</Group>
			<Group title={t("npc.resistTitle")}>
				<div className="npc-fields">
					{[["resist", "comp.resist"], ["immune", "comp.immune"], ["vulnerable", "comp.vulnerable"], ["conditionImmune", "comp.conditionImmune"]].map(([key, label]) => <div key={key} className="npc-wide">{field(key, t(label), {maxLength: STAT_LIMITS.defense, placeholder: t(key === "conditionImmune" ? "npc.conditionExample" : "npc.damageExample")})}</div>)}
				</div>
				<p className="small muted">{t("npc.commas")}</p>
			</Group>
			{Object.keys(NPC_LISTS).map(entries)}
		</form>
		<div className="npc-stat" hidden={narrow && !stat} role="region" aria-label={t("npc.showStat")} tabIndex={0}><MonsterView stat={block} secret mask={rollMask(data)} t={t} /></div>
	</Modal>
	{picking ? <PicturePicker onClose={() => setPicking(false)} onChoose={token => {
		set({token});
		setPicking(false);
	}} /> : null}
	{rating ? <NpcRating npc={data} onClose={() => setRating(false)} onApply={next => {
		// A new NPC can have no name yet, or a wrong one.
		set(now => ({...npcForm(next), name: now.name}));
		setRating(false);
	}} /> : null}
	{spellFor ? <SpellPicker title={spellFor.entry.name.trim() ? t("npc.spell.title", {name: spellFor.entry.name.trim()}) : t("npc.spell.add")} ruleset={data.ruleset} onPick={addSpell} onClose={() => setSpellFor(null)} /> : null}
	{choosing && casting ? <SpellPicker title={t("npc.spell.title", {name: data.name || t("npc.one")})} ruleset={data.ruleset} caster={data} onClose={() => setChoosing(false)}
		onPick={spell => setSpells(now => [...now, spellEntry(spell)])} /> : null}
	{leveling ? <SidekickDialog npc={data} party={party} back={leveling === "back"} onClose={() => setLeveling(null)} onApply={next => {
		set(npcForm(next));
		setLeveling(null);
	}} /> : null}
	{leaving ? <Confirm action={t("npc.discard")} message={t("npc.discardConfirm", {name: form.name.trim() || t("npc.one")})} onNo={() => setLeaving(null)} onYes={() => {
		setLeaving(null);
		leaving();
	}} /> : null}</>;
}
