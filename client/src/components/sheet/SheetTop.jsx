// The upper part of the character sheet: the menu for rare actions, the values for combat, the ability cards and the
// tab bar. On a phone all of it is flat, so the attacks start on the first screen.
import {pageScroller} from "../../lib/page.js";
import {Fragment, useEffect, useLayoutEffect, useRef, useState} from "react";
import {useT} from "../../i18n/index.js";
import {ABILITIES, fmtMod, profBonus} from "@shared/util.js";
import {MAX_SCORE, MIN_SCORE, abilitiesOf} from "@shared/engine/more-abilities.js";
import {d20Expr} from "@shared/dice.js";
import {DieIcon, Icon, Pips} from "../ui.jsx";
import {RollBonus, rollBonusText} from "../RollBonus.jsx";

/** Initiative is a Dexterity check. */
const INITIATIVE_TAGS = ["initiative", "check", "check.dex"];

/**
 * A button that opens a list of buttons and links. A click on one of them, a click outside, Escape or a new page closes it.
 * `label` is the text of the button, and `name` its accessible name where the text alone does not say enough. `variant` is
 * a further class of the button.
 */
export function MoreMenu ({children, label, name, variant = "", disabled}) {
	const t = useT();
	const box = useRef(null);
	const list = useRef(null);
	const [open, setOpen] = useState(false);
	useLayoutEffect(() => {
		if (!open) return undefined;
		// The place of the button depends on the width of its text. The list stays in the window on both sides.
		const {left, right} = list.current.getBoundingClientRect();
		const shift = Math.max(Math.min(0, document.documentElement.clientWidth - 4 - right), 4 - left);
		if (shift) list.current.style.translate = `${shift}px`;
		// At the lower edge of the window, the page scrolls so that all of the list is there.
		list.current.scrollIntoView({block: "nearest"});
		const outside = e => {
			if (!box.current?.contains(e.target)) setOpen(false);
		};
		const close = () => setOpen(false); // "Back" leads to another page, and the menu must not cover it
		document.addEventListener("pointerdown", outside);
		window.addEventListener("hashchange", close);
		return () => {
			document.removeEventListener("pointerdown", outside);
			window.removeEventListener("hashchange", close);
		};
	}, [open]);
	return <div className="more-menu" ref={box} onKeyDown={e => {
		if (e.key !== "Escape" || !open) return;
		setOpen(false);
		box.current.querySelector("button").focus();
	}} onBlur={e => {
		if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false);
	}}>
		<button type="button" className={`btn btn-sm${variant ? ` ${variant}` : ""}`} disabled={disabled} aria-expanded={open} aria-label={name} title={name}
			onClick={() => setOpen(!open)}>{label || t("sheet.more")}{label && name ? null : <span aria-hidden="true"> ▾</span>}</button>
		{open ? <div className="more-menu__list" ref={list} onClick={() => setOpen(false)}>{children}</div> : null}
	</div>;
}

/** The name of a value. A phone shows the short one. */
function Label ({name}) {
	const t = useT();
	return <span className="label">
		<span className="label__long">{t(`sheet.${name}`)}</span>
		<span className="label__short" aria-hidden="true">{t(`sheet.short.${name}`)}</span>
	</span>;
}

/** The armor class now. A form has its own, and the effects of the character count there too. */
export const acOf = (sheet, form) => (form?.ac != null ? form.ac + sheet.effectBonus.ac : sheet.ac.value);

/** Armor class, initiative, speed, proficiency and the spell values in one strip with equal cells. */
export function StatStrip ({sheet, form, formName, roll, modeOf}) {
	const t = useT();
	// A class with an unknown spellcasting ability has no numbers to show.
	const casters = (sheet.spellcasting?.classes || []).filter(b => b.ability);
	const cells = 4 + casters.length * 2;
	const speeds = form ? form.speed : sheet.speed;
	const others = Object.entries(speeds).filter(([k, v]) => k !== "walk" && k !== "hover" && v).map(([k, v]) => `${k} ${v}`).join(", ");
	/** What the armor class comes from. */
	const acSource = () => {
		if (form?.ac != null) return formName;
		return sheet.ac.label === "unarmored" ? t("sheet.unarmored") : sheet.ac.label;
	};
	return <div className="stat-strip" style={{"--cells": cells > 6 ? cells / 2 : cells}}>
		<div className="stat">
			<Label name="ac" />
			<div className="value">{acOf(sheet, form)}</div>
			<div className="sub sub--quiet">{acSource()}</div>
		</div>
		<button type="button" className="stat stat--btn"
		onClick={e => roll({
			expression: d20Expr(sheet.initiativeDice ?? sheet.initiative), label: t("sheet.initiative"), kind: "initiative",
			tags: INITIATIVE_TAGS, mode: modeOf(e)
		})}>
		<Label name="initiative" />
			<span className="value"><RollBonus value={sheet.initiativeDice ?? sheet.initiative} mods={sheet.rollMods} tags={INITIATIVE_TAGS} /></span>
		</button>
		<div className="stat">
			<Label name="speed" />
			<div className="value">{form && !sheet.speedZero ? Math.max(0, form.speed.walk + sheet.effectBonus.speed) : sheet.speed.walk}</div>
			{sheet.speedZero || others ? <div className="sub">{sheet.speedZero || others}</div> : <div className="sub sub--quiet">{t("common.ft")}</div>}
		</div>
		<div className="stat" title={sheet.pbDie ? t("sheet.pbDieHelp", {bonus: fmtMod(sheet.pb)}) : undefined}>
			<Label name="pb" />
			<div className="value">{sheet.pbDie || fmtMod(sheet.pb || profBonus(1))}</div>
			{sheet.pbDie ? <div className="sub">{t("sheet.pbDieSub", {bonus: fmtMod(sheet.pb)})}</div> : null}
		</div>
		{casters.map(b => <Fragment key={b.classKey}>
			<div className="stat" title={`${b.className}: ${t("sheet.spellDc")}`}>
				<Label name="spellDc" />
				<div className="value">{b.dc}</div>
				<div className="sub">{t(`abilityShort.${b.ability}`)}</div>
			</div>
			<button type="button" className="stat stat--btn" title={`${b.className}: ${t("sheet.spellAttack")}`}
				onClick={e => roll({
					expression: d20Expr(b.attackDice ?? b.attack), label: `${b.className} spell attack`, kind: "attack", tags: ["spellAttack"],
					mode: modeOf(e)
				})}>
				<Label name="spellAttack" />
				<span className="value"><RollBonus value={b.attackDice ?? b.attack} mods={sheet.rollMods} tags={["spellAttack"]} /></span>
				<span className="sub">{t(`abilityShort.${b.ability}`)}</span>
			</button>
		</Fragment>)}
	</div>;
}

/** One line for each size of hit die. The die opens the short rest. */
export function HitDice ({sheet, st, setState, canEdit, onRest}) {
	const t = useT();
	return <div className="stat hitdice-box"><div className="label">{t("sheet.hitDice")}</div><div className="hitdice-groups">
		{Object.entries(sheet.hitDice).map(([die, n]) => {
			const used = Math.min(n, st.hitDiceUsed[die] || 0);
			const left = n - used;
			const many = n > 8;
			const title = t("sheet.hitDiceLeft", {left, total: n, die});
			return <div key={die} className="hitdice-group" title={title}>
				{canEdit && left > 0 ? <button type="button" className="btn btn-xs hitdice-group__die" aria-haspopup="dialog" onClick={onRest}
					title={t("sheet.rest.openForDie", {die})} aria-label={t("sheet.rest.openForDie", {die})}><DieIcon /> {die}</button>
					: <b className="hitdice-group__die">{die}</b>}
				{many ? <span className="pips" role="img" aria-label={title}><span className="pip pip--gem" /></span>
					: <Pips variant="gem" max={n} used={used} label={t("sheet.hitDice")} onSet={v => setState(s => {
						s.hitDiceUsed[die] = v;
					})} />}
				<span className={`small muted hitdice-group__count${many ? "" : " sub--quiet"}`}>{left}/{n}</span>
			</div>;
		})}
	</div></div>;
}

export function Inspiration ({st, setState, canEdit, ruleset}) {
	const t = useT();
	return <button type="button" className={`stat stat--btn stat--inspiration${st.inspiration ? " on" : ""}`} aria-pressed={st.inspiration} disabled={!canEdit}
		title={t("sheet.inspirationHelp")}
		onClick={() => setState(s => {
			s.inspiration = !s.inspiration;
		})}>
		{ruleset === "2024" ? <Label name="inspiration" /> : <span className="label">{t("sheet.inspiration2014")}</span>}
		<span className="value"><Icon name="star" size={26} /></span>
	</button>;
}

/**
 * A line below an additional ability: what happened to its score during play, with a button for one less and one more.
 * The rule leaves this to the DM, so it is play state.
 */
function ScoreChange ({ab, score, change, setState}) {
	const t = useT();
	const ability = t(`ability.${ab}`);
	const step = (by, off, label, sign) => <button type="button" disabled={off} title={t(label, {ability})} aria-label={t(label, {ability})}
		onClick={() => setState(s => {
			const {[ab]: now = 0, ...others} = s.scoreChange || {};
			s.scoreChange = now + by ? {...others, [ab]: now + by} : others;
		})}>{sign}</button>;
	return <div className="ability-change" role="group" aria-label={t("sheet.scoreChange", {ability})}>
		{step(-1, score <= MIN_SCORE, "sheet.scoreDown", "−")}
		<span className="small muted" title={t("sheet.scoreChange", {ability})}>{change ? fmtMod(change) : "±0"}</span>
		{step(1, score >= MAX_SCORE, "sheet.scoreUp", "+")}
	</div>;
}

/**
 * Six cards, and one for each additional ability of the party. The upper part rolls the ability check, and the lower
 * part rolls the saving throw. `setState` is null for a viewer who cannot change the play state.
 */
export function AbilityCards ({sheet, roll, modeOf, scoreChange, setState}) {
	const t = useT();
	const abilities = abilitiesOf(sheet);
	return <div className={`ability-cards${abilities.length > ABILITIES.length ? " ability-cards--more" : ""}`}>{abilities.map(ab => {
		const save = sheet.saves[ab];
		const saveBonus = save.dice ?? save.total;
		const name = t(`ability.${ab}`);
		const saveName = t(save.prof ? "sheet.saveProficient" : "sheet.saveOf", {ability: name});
		return <div key={ab} className="ability-card">
			<button type="button" className="ability-box--btn" title={t("sheet.rollCheck")}
				onClick={e => roll({
					expression: d20Expr(sheet.mod[ab]), label: `${name} check`, kind: "check", tags: ["check", "ability", `check.${ab}`], mode: modeOf(e)
				})}>
				<span className="abbr">
					<span className="label__long">{name}</span>
					<span className="label__short" aria-hidden="true">{t(`abilityShort.${ab}`)}</span>
				</span>
				<span className="score">{fmtMod(sheet.mod[ab])}</span>
				<span className="small muted">{sheet.scores[ab]}</span>
			</button>
			<button type="button" className="ability-save" title={saveName}
			aria-label={`${saveName} ${rollBonusText(saveBonus, sheet.rollMods, ["save", `save.${ab}`])}`}
				onClick={e => roll({expression: d20Expr(saveBonus), label: `${name} save`, kind: "save", tags: ["save", `save.${ab}`], mode: modeOf(e)})}>
				<span className="ability-save__name">{save.prof ? <span className="prof-dot on" /> : null}{t("sheet.saveShort")}</span>{" "}
				<b><RollBonus value={saveBonus} mods={sheet.rollMods} tags={["save", `save.${ab}`]} /></b>
			</button>
			{setState && !ABILITIES.includes(ab) ? <ScoreChange ab={ab} score={sheet.scores[ab]} change={scoreChange?.[ab] || 0} setState={setState} /> : null}
		</div>;
	})}</div>;
}

/** True while the element of `ref` is above the visible part of the page. */
function useScrolledPast (ref) {
	const [past, setPast] = useState(false);
	useEffect(() => {
		if (!ref.current) return undefined;
		const observer = new IntersectionObserver(([entry]) => setPast(!entry.isIntersecting && entry.boundingClientRect.top < 0));
		observer.observe(ref.current);
		return () => observer.disconnect();
	}, [ref]);
	return past;
}

/**
 * The tabs of the sheet. On a phone they are one line that stays at the top. While the values above are out of view, the
 * line starts with the hit points and the armor class. A click on them goes back up.
 */
export function SheetTabs ({tabs, tab, onTab, narrow, vitals, hp, ac}) {
	const t = useT();
	const bar = useRef(null);
	const past = useScrolledPast(vitals);
	useEffect(() => {
		const list = bar.current.querySelector(".tabs");
		const active = list.querySelector("[aria-selected=true]");
		if (active) list.scrollLeft = active.offsetLeft - (list.clientWidth - active.offsetWidth) / 2;
	}, [tab, narrow]);
	const choose = k => {
		onTab(k);
		// From the middle of a long tab, the next tab starts at its top.
		const top = bar.current.parentElement.getBoundingClientRect().top;
		if (narrow && top < 0) pageScroller().scrollBy(0, top);
	};
	return <div className="sheet-tabs no-print" ref={bar}>
		{narrow && past ? <button type="button" className="mini-vitals" aria-label={t("sheet.miniVitals", {cur: hp.cur, max: hp.max, ac})}
			onClick={() => window.scrollTo(0, 0)}>
			<span className={hp.cur * 4 <= hp.max ? "crit" : ""}>
				<Icon name="heart" size={14} />{" "}
				{hp.cur}
				{hp.temp ? <span className="mini-vitals__temp">+{hp.temp}</span> : null}
			</span>
			<span><Icon name="shield" size={14} /> {ac}</span>
		</button> : null}
		<div className="tabs" role="tablist">{tabs.map(k => <button key={k} type="button" role="tab" aria-selected={tab === k}
			className={tab === k ? "active" : ""} onClick={() => choose(k)}>{t(`sheet.tab.${k}`)}</button>)}</div>
	</div>;
}
