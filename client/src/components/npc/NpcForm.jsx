// The form of one NPC with its stat block beside it. On a narrow screen, a button changes between the two. A new NPC is
// stored with "Save", and then each change saves itself. The form asks before the DM leaves it with a change that is not
// stored: a new NPC, a wrong field, or a refusal. The fields are in lib/npc-form.js. The app
// computes some values (shared/npc/npc-values.js). One that the DM has overwritten has the button to take it back beside it.
import {useEffect, useId, useMemo, useRef, useState} from "react";
import {useT} from "../../i18n/index.js";
import {useNarrow} from "../../lib/narrow.js";
import {LISTS, computedTexts, npcForm} from "../../lib/npc-form.js";
import {Confirm, Modal} from "../ui.jsx";
import {SaveState} from "../EditSave.jsx";
import {PicturePicker} from "./NpcPicture.jsx";
import {MonsterView, rollMask} from "../MonsterStat.jsx";
import {SidekickDialog} from "./SidekickDialog.jsx";
import {NpcRating} from "./NpcRating.jsx";
import {npcFields} from "./fields.jsx";
import {NpcBasics} from "./NpcBasics.jsx";
import {AbilitiesGroup, DefenseGroup, ResistGroup, SensesGroup, SkillsGroup, SpeedGroup} from "./NpcValues.jsx";
import {EntryGroup, belongs} from "./NpcEntries.jsx";
import {SidekickGroup} from "./SidekickGroup.jsx";
import {SpellPicker} from "./SpellPicker.jsx";
import {useNpcDraft} from "./useNpcDraft.js";
import {useLeaveGuard} from "./useLeaveGuard.js";
import {useFieldMessages} from "./useFieldMessages.js";
import {useSpellInsert} from "./useSpellInsert.js";
import {NPC_LISTS, npcStat} from "@shared/npc/npc.js";
import {sidekickCasting} from "@shared/npc/sidekick-data.js";
import {spellEntry} from "@shared/npc/sidekick.js";

/** The footer of the form: what went wrong, the change to the stat block, the state, and the buttons. */
function Footer ({draft, formId, narrow, stat, onStat, onSaveAsNew, onClose}) {
	const t = useT();
	const {stored, errors, failed, busy, state, changed, reload, undo, canUndo} = draft;
	const newState = () => {
		if (busy) return t("npc.saving");
		return t("npc.unsaved");
	};
	const message = () => {
		if (failed.conflict) return t("npc.conflict");
		return failed.gone ? t("npc.gone") : failed.message;
	};
	return <>
		{failed ? <div className="alert alert-danger npc-failed" role="alert">
			{message()}
			{failed.conflict || failed.gone ? <span className="row">
				{failed.conflict ? <button type="button" className="btn btn-sm" onClick={reload}>{t("npc.loadNewest")}</button> : null}
				<button type="button" className="btn btn-sm" onClick={onSaveAsNew}>{t("npc.saveAsNew")}</button>
			</span> : null}
		</div> : null}
		{narrow ? <button type="button" className="btn" aria-pressed={stat} onClick={onStat}>{t(stat ? "npc.showForm" : "npc.showStat")}</button> : null}
		{stored.id ? <>
			<SaveState className="npc-state" state={state} problem={changed && Object.keys(errors).length ? t("npc.wrongField") : null} />
			<button type="button" className="btn" disabled={!canUndo} onClick={undo}>{t("common.undoChanges")}</button>
			<button type="button" className="btn btn-primary" onClick={onClose}>{t("common.done")}</button>
		</> : <>
			<span className="small muted npc-state" role="status">{newState()}</span>
			<button type="button" className="btn" onClick={onClose}>{t("common.close")}</button>
			<button type="submit" form={formId} className="btn btn-primary" disabled={busy}>{t("common.save")}</button>
		</>}
	</>;
}

export function NpcForm ({npc, party, onClose, onSaved, onGone}) {
	const t = useT();
	const uid = useId();
	const narrow = useNarrow();
	const [open, setOpen] = useState(null); // the id of the open entry
	const [stat, setStat] = useState(false); // a narrow screen shows the stat block
	const [picking, setPicking] = useState(false); // the choice of a picture is open
	const [rating, setRating] = useState(false); // the dialog for another challenge rating
	const [choosing, setChoosing] = useState(false); // the spells for a sidekick
	const [leveling, setLeveling] = useState(null); // the dialog for the levels of a sidekick: "next" or "back"
	const formRef = useRef(null);
	const messages = useFieldMessages();
	const onLoad = () => {
		messages.only([]);
		setOpen(null);
	};
	const draft = useNpcDraft(npc, {onLoad, onSaved, onGone});
	const {form, start, set, data, errors, changed} = draft;
	// A change of a stored NPC is on its way by itself, unless a field is wrong or the server refuses it.
	const held = draft.stored.id ? changed && (Object.keys(errors).length > 0 || Boolean(draft.failed)) : changed;
	const leaving = useLeaveGuard(held, onClose);
	const block = useMemo(() => npcStat(data), [data]);
	const texts = useMemo(() => computedTexts(data), [data]);
	const fields = npcFields({t, uid, formRef, form, start, set, errors, texts, messages});
	const spells = useSpellInsert({set, find: fields.find});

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
			const field = fields.find(key);
			field?.scrollIntoView({block: "center"});
			// The text about an ability score is under all six of them.
			document.getElementById(field?.getAttribute("aria-describedby"))?.scrollIntoView({block: "nearest"});
			field?.focus({preventScroll: true});
		});
	};
	/** Shows the messages of these fields and goes to the first one. False without a wrong field. */
	const showWrong = (wrong, message) => {
		if (!wrong.length) return false;
		messages.only(wrong);
		draft.setFailed({message: errors.all || t(message)});
		// A field of a closed entry is not on the page yet. The entries are the last groups of the form.
		const onPage = [...formRef.current.querySelectorAll("[data-field]")].map(x => x.dataset.field);
		const first = onPage.find(k => wrong.includes(k)) || wrong.find(k => k !== "all");
		if (first) goTo(first);
		return true;
	};
	const save = () => {
		if (!showWrong(Object.keys(errors), "npc.wrong")) draft.store();
	};
	const submit = e => {
		e.preventDefault();
		if (draft.stored.id) {
			if (!showWrong(Object.keys(errors), "npc.wrong")) draft.flush();
		} else if (!draft.busy) save();
	};
	const openRating = () => showWrong(Object.keys(errors).filter(k => k !== "name"), "npc.rating.wrong") || setRating(true);

	const {sidekick} = data;
	const casting = useMemo(() => sidekickCasting(data), [data]);
	const setSidekick = part => set(now => ({sidekick: {...now.sidekick, ...part(now.sidekick)}}));
	const addSidekickSpell = spell => setSidekick(now => ({spells: [...now.spells, spellEntry(spell)]}));
	const choosePicture = token => {
		set({token});
		setPicking(false);
	};
	// A new NPC can have no name yet, or a wrong one.
	const applyRating = next => {
		set(now => ({...npcForm(next), name: now.name}));
		setRating(false);
	};
	const applyLevel = next => {
		set(npcForm(next));
		setLeveling(null);
	};
	const formId = `${uid}form`;
	const title = form.name.trim() || t("npc.one");
	const spellTitle = () => {
		const name = spells.target.entry.name.trim();
		return name ? t("npc.spell.title", {name}) : t("npc.spell.add");
	};
	const footer = <Footer draft={draft} onSaveAsNew={save} formId={formId} narrow={narrow} stat={stat}
		onStat={() => setStat(!stat)} onClose={leaving.close} />;
	return <><Modal title={title} onClose={leaving.close} variant="npc" footer={footer}>
		<form id={formId} ref={formRef} className="npc-form" hidden={narrow && stat} noValidate onPointerDown={messages.onPress} onSubmit={submit}>
			<NpcBasics fields={fields} data={data} start={start} from={draft.stored.data.from} party={party} onPickPicture={() => setPicking(true)}
				onRating={openRating} onMakeSidekick={() => setLeveling("next")} />
			{sidekick ? <SidekickGroup npc={data} party={party} wrong={Object.keys(errors).length > 0} onLevel={setLeveling}
				onAddSpell={() => setChoosing(true)} onSpells={list => setSidekick(() => ({spells: list}))}
				onParties={parties => setSidekick(() => ({parties}))} /> : null}
			<DefenseGroup fields={fields} />
			<SpeedGroup fields={fields} />
			<AbilitiesGroup fields={fields} data={data} />
			<SkillsGroup fields={fields} />
			<SensesGroup fields={fields} />
			<ResistGroup fields={fields} />
			{Object.keys(NPC_LISTS).map(key => <EntryGroup key={key} fields={fields} list={key} data={data} open={open} onOpen={setOpen}
				onAskSpell={spells.ask} onRemember={spells.remember} />)}
		</form>
		<div className="npc-stat" hidden={narrow && !stat} role="region" aria-label={t("npc.showStat")} tabIndex={0}>
			<MonsterView stat={block} secret mask={rollMask(data)} t={t} />
		</div>
	</Modal>
	{picking ? <PicturePicker onClose={() => setPicking(false)} onChoose={choosePicture} /> : null}
	{rating ? <NpcRating npc={data} onClose={() => setRating(false)} onApply={applyRating} /> : null}
	{spells.target ? <SpellPicker title={spellTitle()} ruleset={data.ruleset} onPick={spells.add} onClose={spells.close} /> : null}
	{choosing && casting ? <SpellPicker title={t("npc.spell.title", {name: data.name || t("npc.one")})} ruleset={data.ruleset} caster={data}
		onClose={() => setChoosing(false)} onPick={addSidekickSpell} /> : null}
	{leveling ? <SidekickDialog npc={data} party={party} back={leveling === "back"} onClose={() => setLeveling(null)} onApply={applyLevel} /> : null}
	{leaving.question ? <Confirm action={t("npc.discard")} message={t("npc.discardConfirm", {name: title})} onNo={leaving.question.stay}
		onYes={leaving.question.go} /> : null}</>;
}
