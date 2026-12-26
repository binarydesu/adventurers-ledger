// The form of one NPC with its stat block beside it. On a narrow screen, a button changes between the two. Nothing is
// stored before "Save", so the form asks before the DM leaves it with changes. The fields are in lib/npc-form.js.
import {useEffect, useId, useMemo, useRef, useState} from "react";
import {get, post, put} from "../lib/api.js";
import {useT} from "../i18n/index.js";
import {useNarrow} from "../lib/narrow.js";
import {holdPage} from "../lib/router.js";
import {LISTS, crChoices, entryForm, isChanged, npcForm, npcOf, sizeChoices, skillBonus, toAttack, toText} from "../lib/npc-form.js";
import {Confirm, Modal} from "./ui.jsx";
import {NpcPicture, PicturePicker} from "./NpcPicture.jsx";
import {MonsterView, SIGN, rollMask} from "./MonsterStat.jsx";
import {ATTACK_LISTS, NPC_LIMITS, NPC_LISTS, npcStat} from "@shared/npc.js";
import {ATTACK_KINDS, MAX_DAMAGE} from "@shared/npc-attack.js";
import {MOVES} from "@shared/monster-stat.js";
import {ABILITIES, DAMAGE_TYPES, SKILLS, abilityMod, displayName} from "@shared/util.js";

/** The names of the groups are the ones of the stat block. */
const HEADS = {trait: "comp.traits", action: "comp.actions", bonus: "comp.bonusActions", reaction: "comp.reactions", legendary: "comp.legendary"};

/** True for a field of this entry (see npcOf). */
const belongs = (field, entry) => field === entry.id || field.startsWith(`${entry.id}-`);

function Group ({title, children}) {
	return <fieldset className="npc-group"><legend>{title}</legend>{children}</fieldset>;
}

export function NpcForm ({npc, party, onClose, onSaved, onGone}) {
	const t = useT();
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
	const formRef = useRef(null);
	const valid = useRef(new Map());
	const press = useRef(null); // the fields that the DM left with the press that is not over yet
	const {npc: data, errors} = useMemo(() => npcOf(form, doc.data, start, valid.current), [form, doc, start]);
	const block = useMemo(() => npcStat(data), [data]);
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

	/** Show the field with this key, also when it is in a closed entry or behind the stat block. */
	const goTo = key => {
		setStat(false);
		const entry = LISTS.flatMap(list => form[list]).find(e => belongs(key, e));
		if (entry) setOpen(entry.id);
		setTimeout(() => {
			const field = formRef.current?.querySelector(`[data-field="${CSS.escape(key)}"]`);
			field?.scrollIntoView({block: "center"});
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
	const save = async ({asNew = false} = {}) => {
		const wrong = Object.keys(errors);
		if (wrong.length) {
			setLeft(Object.fromEntries(wrong.map(k => [k, true])));
			setFailed({message: errors.all || t("npc.wrong")});
			// A field of a closed entry is not on the page yet. The entries are the last groups of the form.
			const first = [...formRef.current.querySelectorAll("[data-field]")].map(x => x.dataset.field).find(k => wrong.includes(k)) || wrong.find(k => k !== "all");
			if (first) goTo(first);
			return;
		}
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
	const bind = (key, value = form[key], onText = text => set({[key]: text})) => {
		const wrong = left[key] && errors[key];
		return {id: `${uid}${key}`, "data-field": key, value, "aria-invalid": Boolean(wrong), "aria-describedby": wrong ? `${uid}${key}-error` : undefined, onChange: e => onText(e.target.value), onBlur: () => leave(key)};
	};
	const problem = key => (left[key] && errors[key] ? <p className="field-error small" id={`${uid}${key}-error`}>{errors[key]}</p> : null);
	const field = (key, label, {hint, cls = "", ...rest} = {}) => <div className={`field${cls ? ` ${cls}` : ""}`}>
		<label htmlFor={`${uid}${key}`}>{label}</label>
		<input type="text" autoComplete="off" {...bind(key)} {...rest} />
		{hint ? <span className="hint">{hint}</span> : null}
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
		const old = doc.data.ruleset === "2014";
		return <>
			<div className="npc-fields npc-attack">
				<div className="field npc-attack__kind"><label htmlFor={`${uid}${e.id}-kind`}>{t("npc.attack.kind")}</label><select id={`${uid}${e.id}-kind`} value={attack.kind} onChange={x => put({kind: x.target.value})}>{ATTACK_KINDS.map(k => <option key={k} value={k}>{t(`npc.attack.${k.replace(",", "-")}`)}</option>)}</select></div>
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
							<label htmlFor={`${uid}${e.id}-text`}>{t(e.attack ? "npc.attack.extra" : "npc.text")}</label>
							<textarea {...bind(`${e.id}-text`, e.text, text => change(e.id, {text}))} rows={Math.min(14, Math.max(e.attack ? 2 : 4, e.text.split("\n").reduce((n, line) => n + 1 + Math.floor(line.length / 70), 0)))} />
							<span className="hint">{e.attack ? `${t("npc.attack.extraHint")} ` : ""}{t("npc.textHint")}</span>
							{problem(`${e.id}-text`)}
						</div>
						<div className="row">
							{i ? <button type="button" className="btn btn-sm" onClick={() => set(now => ({[key]: now[key].flatMap((x, j) => (j === i - 1 ? [now[key][i], x] : j === i ? [] : [x]))}))}>{t("npc.up")}</button> : null}
							{!ATTACK_LISTS.includes(key) ? null : e.attack ? <button type="button" className="btn btn-sm" disabled={Object.keys(errors).some(k => k !== e.id && belongs(k, e))} onClick={() => change(e.id, toText(e, doc.data.ruleset))}>{t("npc.attack.toText")}</button>
								: <button type="button" className="btn btn-sm" onClick={() => change(e.id, toAttack(key, e, form))}>{t("npc.attack.fromText")}</button>}
							<button type="button" className="btn btn-sm" aria-label={t("npc.removeName", {name})} onClick={() => set(now => ({[key]: now[key].filter(x => x.id !== e.id)}))}>{t("common.remove")}</button>
						</div>
					</div> : Object.keys(errors).filter(k => belongs(k, e)).map(k => <div key={k}>{problem(k)}</div>)}
				</li>;
			})}</ul> : null}
			{list.length < 30 ? <div className="row">{[["", x => x], ...(ATTACK_LISTS.includes(key) ? [["Attack", x => toAttack(key, x, form)]] : [])].map(([kind, make]) => <button key={kind} type="button" className="btn btn-sm" onClick={() => {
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
	const setSkill = (key, value) => set(now => ({skills: now.skills.map(x => (x.key === key ? {...x, value} : x))}));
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
					{choice("cr", t("npc.cr"), crChoices(start.cr).map(x => [x, x]))}
					{field("kind", t("npc.kind"), {maxLength: 100, cls: "npc-wide", placeholder: t("npc.kindExample")})}
					{field("tags", t("npc.tags"), {maxLength: 200, cls: "npc-wide", placeholder: t("npc.tagsExample")})}
					{field("playersName", t("npc.playersName"), {maxLength: NPC_LIMITS.name, cls: "npc-wide", placeholder: t("common.optional"), hint: t("npc.playersNameHint")})}
					<NpcPicture form={form} error={problem("token")} onPick={() => setPicking(true)} onRemove={() => set({token: ""})} />
				</div>
				<div className="field">
					<label htmlFor={`${uid}note`}>{t("npc.note")}</label>
					<textarea {...bind("note")} rows={3} maxLength={NPC_LIMITS.note} placeholder={t("npc.noteExample")} />
				</div>
				<p className="small muted npc-origin">{doc.data.from ? `${t("npc.copyOf", {name: doc.data.from.name})} ` : ""}{t("npc.rules", {ruleset: doc.data.ruleset})}{doc.data.ruleset !== party.ruleset ? ` ${t("npc.otherRules", {ruleset: party.ruleset})}` : ""}</p>
			</Group>
			<Group title={t("npc.defenseTitle")}>
				<div className="npc-fields">
					{field("ac", t("npc.ac"), {maxLength: 300, cls: "npc-wide", placeholder: t("npc.acExample")})}
					{number("hp", t("npc.hp"))}
					{field("hpDice", t("npc.hpDice"), {maxLength: 100, placeholder: t("npc.hpDiceExample")})}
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
						<label className="abbr" htmlFor={`${uid}${a}Save`} aria-label={t("npc.saveOf", {ability: t(`ability.${a}`)})}>{t("npc.save")}</label>
						<input type="text" maxLength={20} autoComplete="off" placeholder={mod} {...bind(`${a}Save`)} />
					</div>;
				})}</div>
				{ABILITIES.map(a => <div key={a}>{problem(a)}{problem(`${a}Save`)}</div>)}
			</Group>
			<Group title={t("comp.skills")}>
				<div className="npc-skills">
					{form.skills.map(x => <span key={x.key} className="npc-skill">
						<label htmlFor={`${uid}skill-${x.key}`}>{displayName(x.key)}</label>
						<input id={`${uid}skill-${x.key}`} data-skill={x.key} type="text" maxLength={20} autoComplete="off" value={x.value} onChange={e => setSkill(x.key, e.target.value)} onBlur={() => leave("skills")} />
						<button type="button" className="plain-btn" aria-label={t("npc.removeName", {name: displayName(x.key)})} title={t("npc.removeName", {name: displayName(x.key)})} onClick={() => set(now => ({skills: now.skills.filter(y => y.key !== x.key)}))}>✕</button>
					</span>)}
					{skills.length && form.skills.length < 20 ? <select data-field="skills" aria-label={t("npc.addSkill")} value="" onChange={e => {
						const key = e.target.value;
						set(now => ({skills: [...now.skills, {key, value: skillBonus(now, key)}]}));
					}}><option value="">+ {t("npc.addSkill")}</option>{skills.map(k => <option key={k} value={k}>{displayName(k)}</option>)}</select> : null}
				</div>
				{problem("skills")}
			</Group>
			<Group title={t("npc.sensesTitle")}>
				<div className="npc-fields">
					{field("senses", t("comp.senses"), {maxLength: 2000, cls: "npc-most", placeholder: t("npc.sensesExample")})}
					{number("passive", t("npc.passive"), {maxLength: 2})}
					{field("languages", t("comp.languages"), {maxLength: 3000, cls: "npc-full", placeholder: t("npc.languagesExample")})}
				</div>
			</Group>
			<Group title={t("npc.resistTitle")}>
				<div className="npc-fields">
					{[["resist", "comp.resist"], ["immune", "comp.immune"], ["vulnerable", "comp.vulnerable"], ["conditionImmune", "comp.conditionImmune"]].map(([key, label]) => <div key={key} className="npc-wide">{field(key, t(label), {maxLength: 1000, placeholder: t(key === "conditionImmune" ? "npc.conditionExample" : "npc.damageExample")})}</div>)}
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
	{leaving ? <Confirm action={t("npc.discard")} message={t("npc.discardConfirm", {name: form.name.trim() || t("npc.one")})} onNo={() => setLeaving(null)} onYes={() => {
		setLeaving(null);
		leaving();
	}} /> : null}</>;
}
