// The line "On you" below the hit points: the effects, the conditions, the exhaustion and the concentration of a
// character. They change values on every tab, so the line is above the tabs. All of it is play state, so the DM can
// change it too.
import {useLayoutEffect, useRef, useState} from "react";
import {storage} from "../../lib/api.js";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {IntField, Modal} from "../ui.jsx";
import {ConcentrationMark} from "./ConcentrationMark.jsx";
import {ConditionChips} from "./Conditions.jsx";
import {markName, markText, masteryPopover} from "./MasteryMarks.jsx";
import {DurationsDialog, EndedNotes, timeText} from "./Durations.jsx";
import {EffectDialogs, activeEffects} from "./Effects.jsx";
import {activeStates} from "./States.jsx";
import {endWildShape} from "@shared/engine/companions.js";
import {setConcentration} from "@shared/engine/concentration.js";
import {conditionName, conditionTone} from "@shared/engine/conditions.js";
import {exhaustionLoss} from "@shared/engine/rule-differences.js";
import {masteryTone} from "@shared/engine/mastery-rules.js";
import {aboutFeature} from "@shared/engine/text-numbers.js";
import {effectTone, exhaustionName} from "@shared/engine/roll-mods.js";
import {COVER} from "@shared/engine/sheet/cover.js";
import {readTimerKey} from "@shared/engine/timers.js";

/** What the conditions change now: name -> text, such as "disadvantage on attack rolls, ability checks". */
function conditionTexts (sheet, t) {
	const byName = new Map(); // name -> Map of the rule -> its targets
	for (const m of sheet.rollMods) {
		if (m.source !== "condition") continue;
		const rules = byName.get(m.name) || new Map();
		const rule = m.fails ? "fails" : m.mode;
		const targets = m.targets.includes("attack") ? [
			t("conditionRule.attack")
		] : m.targets.map(x => (x.startsWith("save.") ? t("conditionRule.saveOf", {ability: t(`ability.${x.slice(5)}`)}) : t(`conditionRule.${x}`)));
		byName.set(m.name, rules.set(rule, [...(rules.get(rule) || []), ...targets]));
	}
	const out = new Map([
		...byName
	].map(([name, rules]) => [name, [...rules].map(([rule, targets]) => t(`conditionRule.${rule}`, {targets: targets.join(", ")}))]));
	if (sheet.speedZero) out.set(sheet.speedZero, [...(out.get(sheet.speedZero) || []), t("conditionRule.still")]);
	return new Map([...out].map(([name, texts]) => [name, texts.join(" · ")]));
}

/** A condition without an effect: "no effect, immune: Periapt of Proof against Poison". */
const noEffectText = (t, {by}) => t("why.immune", {by: by.join(", ") || t("why.part.custom")});

/** The time that a thing still lasts. A click opens the dialog that changes it. */
function TimeLabel ({time, label, onOpen}) {
	if (!time) return null;
	if (!onOpen) return <span className="effect-chip__time">{time}</span>;
	return <button type="button" className="plain-btn effect-chip__time" aria-label={`${label}: ${time}`} title={label} aria-haspopup="dialog"
		onClick={onOpen}>{time}</button>;
}

/**
 * One label. A click on the name opens what it is, and "✕" ends it. `tone` is "good" (green), "bad" (red) or "neutral"
 * (orange) for the character.
 */
function Mark ({name, text, tone = "good", mark = null, time = null, onTime, onOpen, openLabel, onEnd, endLabel}) {
	const t = useT();
	return <span className={`effect-chip effect-chip--${tone}`}>
		<span>
			{onOpen ? <button type="button" className="plain-btn effect-chip__name" aria-label={openLabel} title={openLabel} onClick={onOpen}>
				<b>{name}</b>
			</button> : <b>{name}</b>}
			{text ? <> <span className="effect-chip__text">{text}</span></> : null}
		</span>
		{mark}
		<TimeLabel time={time} label={t("durations.changeOf", {name})} onOpen={onTime} />
		{onEnd
			? <button type="button" className="plain-btn effect-chip__end no-print" aria-label={endLabel} title={endLabel} onClick={onEnd}>{"✕"}</button>
			: null}
	</span>;
}

function ConditionPicker ({char, sheet, policy, setState, onClose}) {
	const t = useT();
	const st = char.state;
	return <Modal title={t("sheet.conditions")} onClose={onClose}
		footer={<button type="button" className="btn btn-primary" onClick={onClose}>{t("common.done")}</button>}>
		<ConditionChips ruleset={char.ruleset} policy={policy} without="Exhaustion" value={st.conditions} onToggle={k => setState(s => {
			s.conditions = s.conditions.includes(k) ? s.conditions.filter(x => x !== k) : [...s.conditions, k];
		})} />
		<label className="row mt">{t("sheet.exhaustion")} <IntField min={0} max={6} value={st.exhaustion} onCommit={n => setState(s => {
			s.exhaustion = n;
		})} /></label>
		{sheet.exhaustion ? <p className="small muted">{exhaustionText(char, sheet, t)}</p> : null}
	</Modal>;
}

/** What the exhaustion of 2014 does: the disadvantages of its level, the speed and the hit points. */
function exhaustionSteps (level, texts, t) {
	const speed = () => {
		if (level >= 5) return t("conditionRule.still");
		return level >= 2 ? t("conditionRule.halfSpeed") : null;
	};
	return [texts.get(exhaustionName(level)), speed(), level >= 4 ? t("conditionRule.halfHp") : null].filter(Boolean).join(" · ");
}

const exhaustionText = (char, sheet, t) => t(`sheet.exhaustion.${char.ruleset === "2024" ? "2024" : "2014"}`, exhaustionLoss(char.ruleset, sheet.exhaustion));

/** The small form of a label: two letters in its color. A bad one is a square, so the color is not the only sign. */
function Pip ({name, short, text, tone = "good", onOpen}) {
	const label = text ? `${name}: ${text}` : name;
	return <button type="button" className={`on-you__pip on-you__pip--${tone}`} aria-label={label} title={label} onClick={onOpen}>{short || [
		...name
	].slice(0, 2).join("")}</button>;
}

/** The name of something that ended by itself. */
function endedName (key, value, {sheet, idx}) {
	const {kind, id} = readTimerKey(key);
	const spell = one => idx.spells.get(one)?.name || one.split("|")[0];
	switch (kind) {
		case "concentration": return spell(value.spell);
		case "spell": return spell(id);
		case "condition": return conditionName(idx, id);
		case "effect": return sheet.effects.find(e => e.id === id)?.name || id;
		default: return (sheet.states || []).find(one => one.id === id)?.name || id;
	}
}

const FOLDED = "ledger.onYouFolded";
/** In px: the line without the pips and without the two buttons, the two buttons, and one pip with its gap. */
const [LINE_REST, BUTTONS, PIP_WIDTH] = [150, 170, 32];
/** Below this width of the line, in px, the folded line has no room for the two buttons. */
const NARROW = 480;

/**
 * Whether the labels in `list` need more than one line of `box`. `labels` is a text that changes with them. The full labels are
 * on the page for the measuring, before the browser draws, so nothing flickers.
 */
function useWrap (box, list, labels) {
	const [width, setWidth] = useState(0);
	const [found, setFound] = useState({key: "", wraps: false});
	const key = `${width}|${labels}`;
	const known = found.key === key;
	const empty = labels === null;
	useLayoutEffect(() => {
		const el = box.current;
		if (!el) return undefined;
		const read = () => setWidth(Math.round(el.clientWidth));
		read();
		const watch = new ResizeObserver(read);
		watch.observe(el);
		return () => watch.disconnect();
	}, [box, empty]);
	// eslint-disable-next-line react-hooks/exhaustive-deps -- it measures until "known" is true, and that depends on what is on the page
	useLayoutEffect(() => {
		if (known || !list.current) return;
		// On a phone, the buttons go below the labels. That is a second line too.
		const parts = [
			...list.current.children, ...(list.current.nextElementSibling?.classList.contains("on-you__end") ? [list.current.nextElementSibling] : [])
		];
		const end = parts[0].offsetTop + parts[0].offsetHeight;
		setFound({key, wraps: parts.some(el => el.offsetTop >= end)});
	});
	return {width, wraps: found.wraps, known};
}

/**
 * `char` has the play state of now. `update` is null in a read-only view, and `setState` is null for a viewer who cannot
 * change the play state. For this viewer, the line is there only when something is on the character. `onNextTurn` is null
 * while a fight of the party counts the turns.
 */
export function OnYou ({char, sheet, idx, policy, update, setState, onNextTurn = null}) {
	const t = useT();
	const {setPopover} = useApp();
	const [box, list] = [useRef(null), useRef(null)];
	const [dialog, setDialog] = useState(null); // "effect", "condition" or "durations"
	const [folded, setFolded] = useState(() => storage.get(FOLDED, false) === true);
	const st = char.state;
	const texts = conditionTexts(sheet, t);
	const openConditions = setState ? () => setDialog("condition") : null;
	const change = fn => (setState ? () => setState(fn) : null);
	const marks = [];
	if (st.wildShape) marks.push({
		key: "form", tone: "form", name: t("comp.ws.inForm", {name: st.wildShape.name}), short: "F", text: sheet.form ? t("comp.ws.body") : null,
		onEnd: change(s => Object.assign(s, endWildShape(s))), endLabel: t("comp.ws.revertFrom", {name: st.wildShape.name})
	});
	if (st.cover) marks.push({
		key: "cover", name: t(`cover.${st.cover}`), short: "▦", text: t("cover.gives", {n: COVER.get(st.cover)}),
		onEnd: change(s => {
			delete s.cover;
		}), endLabel: t("effects.endOf", {name: t(`cover.${st.cover}`)})
	});
	if (st.concentration) {
		const spell = idx.spells.get(st.concentration);
		const name = spell?.name || st.concentration;
		marks.push({
			key: "concentration", timer: "concentration", name: t("sheet.concentrationOn", {spell: name}), short: "C",
			onOpen: spell ? () => setPopover({kind: "spell", entity: spell}) : null, openLabel: `${t("common.details")}: ${name}`,
			onEnd: change(s => setConcentration(s, null)), endLabel: t("sheet.concentrationEnd")
		});
	}
	for (const one of activeStates(t, sheet, setState)) marks.push({
		key: one.id, timer: `state:${one.id}`, name: one.name, text: one.text,
		onOpen: () => setPopover({kind: "feature", entity: one.feature, about: aboutFeature(one.feature, sheet)}),
		openLabel: `${t("common.details")}: ${one.name}`,
		onEnd: setState && one.end, endLabel: t("effects.endOf", {name: one.name})
	});
	for (const e of activeEffects(t, sheet, setState)) marks.push({
		key: `effect ${e.id}`, timer: e.own ? null : e.timer, tone: e.isHarmful ? "bad" : effectTone(e.changes),
		name: e.name, text: e.text, mark: e.own ? <ConcentrationMark /> : null,
		onEnd: setState && e.end, endLabel: t("effects.endOf", {name: e.name})
	});
	for (const mark of st.masteryMarks || []) {
		const name = markName(idx, mark);
		const rule = masteryPopover(idx, mark.mastery);
		marks.push({
			key: `mastery ${mark.id}`, tone: masteryTone(mark.mastery), name, text: markText(t, mark),
			onOpen: rule ? () => setPopover(rule) : null, openLabel: `${t("common.details")}: ${name}`,
			onEnd: change(s => {
				s.masteryMarks = s.masteryMarks.filter(m => m.id !== mark.id);
			}), endLabel: t("marks.endOf", {name, text: markText(t, mark)})
		});
	}
	const immuneTo = new Map((sheet.withoutEffect || []).filter(one => one.note === "immune").map(one => [one.name, noEffectText(t, one)]));
	for (const key of st.conditions || []) {
		const entity = idx.conditions.get(key);
		const name = conditionName(idx, key);
		marks.push({
			key: `condition ${key}`, timer: `condition:${key}`, name,
			tone: immuneTo.has(name) ? "neutral" : conditionTone(key, char.ruleset), text: immuneTo.get(name) ?? texts.get(name),
			onOpen: entity ? () => setPopover({kind: "condition", entity}) : null, openLabel: `${t("common.details")}: ${name}`,
			onEnd: change(s => {
				s.conditions = s.conditions.filter(x => x !== key);
			}), endLabel: t("effects.endOf", {name})
		});
	}
	if (sheet.exhaustion) {
		marks.push({
			key: "exhaustion", tone: "bad", name: `${t("sheet.exhaustion")} ${sheet.exhaustion}`, short: `E${sheet.exhaustion}`,
			text: char.ruleset === "2024"
				? t("sheet.exhaustion.short", exhaustionLoss(char.ruleset, sheet.exhaustion))
				: exhaustionSteps(sheet.exhaustion, texts, t),
			onOpen: openConditions, openLabel: t("sheet.exhaustionChange"), onEnd: change(s => {
			s.exhaustion = 0;
		}),
			endLabel: t("effects.endOf", {name: t("sheet.exhaustion")})
		});
	}
	if (immuneTo.has("Exhaustion")) {
		marks.push({
			key: "exhaustion", tone: "neutral", name: `${t("sheet.exhaustion")} ${st.exhaustion}`, short: `E${st.exhaustion}`, text: immuneTo.get("Exhaustion"),
			onOpen: openConditions, openLabel: t("sheet.exhaustionChange"), onEnd: change(s => {
				s.exhaustion = 0;
			}), endLabel: t("effects.endOf", {name: t("sheet.exhaustion")})
		});
	}
	for (const {name} of sheet.rollMods.filter(m => m.note === "untrained")) {
		marks.push({key: `gear ${name}`, tone: "bad", name, text: t("why.untrained")});
	}
	for (const mark of marks) mark.time = mark.timer ? timeText(t, st, mark.timer) : null;
	const openDurations = setState ? () => setDialog("durations") : null;
	const empty = !setState && !marks.length;
	const {width, wraps, known} = useWrap(box, list, empty ? null : marks.map(m => `${m.name} ${m.text || ""} ${m.time || ""}`).join("|"));
	if (empty) return null;
	const small = folded && known && wraps;
	const fold = value => {
		storage.set(FOLDED, value);
		setFolded(value);
	};
	const foldable = marks.length > 0 && known && wraps;
	const narrow = width < NARROW;
	const room = Math.max(1, Math.floor((width - LINE_REST - (setState && !narrow ? BUTTONS : 0)) / PIP_WIDTH));
	const left = marks.length - room;
	return <div className={marks.length ? "on-you" : "on-you on-you--bare"} role="group" aria-label={t("sheet.onYou")} data-testid="on-you" ref={box}>
		<div className="on-you__marks" ref={list}>
			<span className="small muted" aria-hidden="true">{t("sheet.onYou")}:</span>
			{small ? <span className="on-you__pips">
				{marks.slice(0, room).map(({key, name, short, text, tone}) => <Pip key={key} name={name} short={short} text={text} tone={tone}
					onOpen={() => fold(false)} />)}
				{left > 0 ? <span className="small muted">+{left}</span> : null}
			</span>
				: marks.map(({key, ...mark}) => <Mark key={key} {...mark} onTime={openDurations} />)}
		</div>
		{setState || foldable ? <div className="on-you__end no-print">
			{setState && !(small && narrow) ? <>
				<button type="button" className="btn btn-xs" aria-haspopup="dialog" onClick={() => setDialog("effect")}>{`+ ${t("effects.new")}`}</button>
				<button type="button" className="btn btn-xs" aria-haspopup="dialog" onClick={openConditions}>{`+ ${t("sheet.condition")}`}</button>
				{marks.some(({timer}) => timer) ? <button type="button" className="btn btn-xs" aria-haspopup="dialog"
					onClick={openDurations}>{t("durations.button")}</button> : null}
			</> : null}
			{foldable ? <button type="button" className="btn btn-xs on-you__fold" aria-expanded={!small}
				aria-label={t(small ? "sheet.onYouOpen" : "sheet.onYouFold")} title={t(small ? "sheet.onYouOpen" : "sheet.onYouFold")}
				onClick={() => fold(!small)}>{small ? "▾" : "▴"}</button> : null}
		</div> : null}
		<EndedNotes state={st} setState={setState} nameOf={(key, value) => endedName(key, value, {sheet, idx})} />
		{dialog === "durations" ? <DurationsDialog things={marks.filter(({timer}) => timer).map(({timer, name}) => ({key: timer, name}))} state={st}
			setState={setState} onNextTurn={onNextTurn} onClose={() => setDialog(null)} /> : null}
		{dialog === "effect" ? <EffectDialogs char={char} sheet={sheet} idx={idx} policy={policy} update={update} setState={setState}
			onClose={() => setDialog(null)} /> : null}
		{dialog === "condition" ? <ConditionPicker char={char} sheet={sheet} policy={policy} setState={setState} onClose={() => setDialog(null)} /> : null}
	</div>;
}
