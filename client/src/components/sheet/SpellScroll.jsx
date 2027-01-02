// Spell scrolls, and other items with a spell of choice, on the Inventory tab: the line below the name of a scroll, the picker for the spell that it holds,
// and the dialogs to use it and to copy it into a spellbook. The rules are in @shared/engine/scrolls.js.
import {useMemo, useRef, useState} from "react";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {Modal} from "../ui.jsx";
import {EntityView} from "../EntityView.jsx";
import {FilterList, spellColumns, spellFilterDefs, spellRow} from "../FilterList.jsx";
import {spellLevelLabel, spellTime, fmtMod} from "../../lib/format.js";
import {d20Expr} from "@shared/dice.js";
import {formatCp, walletCp} from "@shared/engine/shop.js";
import {scrollSpells, readScroll, copyScroll} from "@shared/engine/scrolls.js";

const STATE_PILLS = {held: "pill--ok", ready: "pill--ok", check: "pill--warn", unreadable: "pill--bad"};

function stateText (t, scroll) {
	if (scroll.state !== "check") return t(`scroll.state.${scroll.state}`);
	return scroll.check.dc === null ? t("scroll.state.checkNoDc", {ability: t(`abilityShort.${scroll.check.ability}`)})
		: t("scroll.state.check", {ability: t(`abilityShort.${scroll.check.ability}`), dc: scroll.check.dc});
}

/** The save DC and the attack bonus that the text of the scroll states. */
function numbersText (t, scroll) {
	return [
		...(scroll.saveDc === null ? [] : [t("scroll.saveDc", {dc: scroll.saveDc})]),
		...(scroll.attack === null ? [] : [t("scroll.attack", {bonus: fmtMod(scroll.attack)})]),
	].join(" · ");
}

/**
 * The line below the name of a scroll: its spell, whether this character can read it, its numbers and the buttons.
 * `itemName` is the name of the scroll, for the names of the buttons.
 */
export function ScrollLine ({scroll, itemName, qty, readOnly, onPick, onUse, onCopy}) {
	const t = useT();
	const {idx, setPopover} = useApp();
	const spell = scroll.spell ? idx.spells.get(scroll.spell) : null;
	const chosen = scroll.state !== "none" && scroll.state !== "missing";
	const numbers = chosen ? numbersText(t, scroll) : "";
	const usable = qty > 0 && (scroll.state === "ready" || (scroll.state === "check" && scroll.check.dc !== null));
	return <div className="small inv-item__info inv-scroll">
		<div className="inv-scroll__facts">
			{chosen
				? <>
					<button type="button" className="rd__ref inv-scroll__spell" onClick={() => setPopover({
						kind: "spell", entity: spell
					})}>{scroll.name}</button>
					<span className={`pill ${STATE_PILLS[scroll.state]}`}>{stateText(t, scroll)}</span>
				</>
				: <span className="muted">{t(`scroll.state.${scroll.state}`)}</span>}
			{numbers ? <span className="muted">{numbers}</span> : null}
		</div>
		{readOnly ? null : <div className="inv-scroll__actions">
			{usable
				? <button type="button" className="btn btn-xs btn-primary" aria-label={t("scroll.useOf", {
					name: scroll.name
				})} onClick={onUse}>{t("scroll.use")}</button>
				: null}
			{qty > 0 && scroll.copy
				? <button type="button" className="btn btn-xs" aria-label={t("scroll.copyOf", {name: scroll.name})} onClick={onCopy}>{t("scroll.copy")}</button>
				: null}
			<button type="button" className="btn btn-xs" aria-label={t(chosen
				? "scroll.changeOf"
				: "scroll.pickOf", {name: itemName})} onClick={onPick}>{t(chosen ? "scroll.change" : "scroll.pick")}</button>
		</div>}
	</div>;
}

/** The sentence above the list: which spells the scroll or the item holds. */
function pickHint (t, {level, least = level, isHolder}) {
	if (least !== level) return t("scroll.pickHintUpTo", {level: spellLevelLabel(level)});
	const isCantrip = level === 0;
	if (isHolder) return isCantrip ? t("scroll.pickHintHolderCantrip") : t("scroll.pickHintHolder", {level: spellLevelLabel(level)});
	return isCantrip ? t("scroll.pickHintCantrip") : t("scroll.pickHint", {level: spellLevelLabel(level)});
}

/** The searchable list of the spells that a scroll or another item can hold, from the allowed sources. `scroll` is its info. */
export function ScrollPicker ({itemName, scroll, ruleset, policy, onPick, onClose}) {
	const t = useT();
	const {idx, setPopover} = useApp();
	const rows = useMemo(() => {
		const {level, least, schools, classes, names} = scroll;
		return scrollSpells(idx, {ruleset, policy, level, least, schools, classes, names}).map(({key, spell}) => spellRow(spell, key));
	}, [idx, ruleset, policy, scroll]);
	// When all spells have the same level, the list needs no column and no filter for it.
	const isOneLevel = (scroll.least ?? scroll.level) === scroll.level;
	const filters = useMemo(() => spellFilterDefs(rows, t).filter(f => !isOneLevel || f.id !== "level"), [rows, t, isOneLevel]);
	const columns = useMemo(() => spellColumns(t).filter(c => !isOneLevel || c.id !== "level"), [t, isOneLevel]);
	return <Modal title={t(scroll.isHolder ? "scroll.pickTitleHolder" : "scroll.pickTitle", {name: itemName})} onClose={onClose} variant="picker">
		<div className="picker__limits"><p>{pickHint(t, scroll)}</p></div>
		<FilterList kind="spell" rows={rows} columns={columns} filters={filters}
			emptyText={rows.length ? undefined : t(scroll.isHolder ? "scroll.pickEmptyHolder" : "scroll.pickEmpty")}
			onShow={r => setPopover(r.entity)}
			renderDetail={r => <EntityView kind="spell" entity={r.entity.entity} />}
			action={{label: () => t("scroll.choose"), onClick: r => onPick(r.key)}} />
	</Modal>;
}

/**
 * Confirm the use or the copy of a scroll, make the roll, and tell the result in words. `scroll` is the info from
 * the moment the dialog opened: the entry can be gone after the roll. `char` and `update` are the newest ones.
 */
export function ScrollDialog ({kind, entryId, scroll, char, update, roll, rollMode, onClose}) {
	const t = useT();
	const {idx} = useApp();
	const [busy, setBusy] = useState(false);
	const [result, setResult] = useState(null); // {ok, lines} after the confirmation
	// A roll of a party goes through the server. The character can change while it is on its way.
	const latest = useRef(null);
	latest.current = {char, update};
	const spell = idx.spells.get(scroll.spell);
	const copy = kind === "copy" ? scroll.copy : null;
	const check = kind === "use" && scroll.state === "check" ? scroll.check : null;
	const money = walletCp(char.currency);
	const price = copy ? copy.gp * 100 : 0;
	const poor = money < price;
	const concentrating = char.state?.concentration;
	const ability = check ? t(`ability.${check.ability}`) : "";

	const confirm = async event => {
		setBusy(true);
		const need = copy || check;
		let total = null;
		if (need) {
			const label = copy ? t("scroll.rollCopy", {spell: scroll.name, dc: need.dc}) : t("scroll.rollUse", {spell: scroll.name, dc: need.dc});
			const entry = await roll({
				expression: d20Expr(need.dice ?? need.bonus), label: label.slice(0, 80), kind: "check", tags: ["check"], mode: rollMode(event)
			});
			// The roll did not work, for example without a connection. The scroll stays.
			if (!entry) return setBusy(false);
			total = entry.result.total;
		}
		const success = !need || total >= need.dc;
		const next = copy
			? copyScroll(latest.current.char, {entryId, spell: scroll.spell, classKey: copy.classKey, gp: copy.gp, success})
			: readScroll(latest.current.char, {entryId, spell: scroll.spell, cast: success, concentration: scroll.concentration});
		setBusy(false);
		if (!next) return setResult({ok: false, lines: [t("scroll.gone")]});
		latest.current.update(next);
		const lines = need ? [t(success ? "scroll.rolledPass" : "scroll.rolledFail", {total, dc: need.dc})] : [];
		if (copy) {
			if (success) lines.push(t("scroll.copied", {
				spell: scroll.name
			}), t("scroll.copiedPaid", {cost: formatCp(price), hours: copy.hours}), t("scroll.copyDone"));
			else lines.push(t("scroll.copyFailed"));
		} else if (success) {
			lines.push(t("scroll.cast", {spell: scroll.name}));
			if (scroll.concentration) lines.push(t("scroll.concentrating", {spell: scroll.name}));
			lines.push(t("scroll.usedUp"));
		} else lines.push(t("scroll.castFailed"), t("scroll.usedUp"));
		return setResult({ok: success, lines});
	};

	const title = copy ? t("scroll.copyTitle", {spell: scroll.name}) : t("scroll.useTitle", {spell: scroll.name});
	// While a roll is on its way, the dialog stays: it has to tell the result.
	return <Modal title={title} onClose={() => !busy && onClose()} footer={result
		? <button type="button" className="btn btn-primary" onClick={onClose}>{t("common.close")}</button>
		: <>
			<button type="button" className="btn" disabled={busy} onClick={onClose}>{t("common.cancel")}</button>
			<button type="button" className="btn btn-primary" disabled={busy || poor} onClick={confirm}>{t(copy ? "scroll.copyConfirm" : check
				? "scroll.useRollConfirm"
				: "scroll.useConfirm")}</button>
		</>}>
		<div className="scroll-dialog">
			{result ? <div className={`alert ${result.ok ? "alert-success" : "alert-warning"}`} role="status">
				{result.lines.map((line, i) => <p key={i}>{line}</p>)}
			</div> : copy ? <>
				<p>{t("scroll.copyIntro", {cls: copy.className})}</p>
				<dl className="scroll-dialog__facts">
					<dt>{t("scroll.copyTime")}</dt><dd>{t("scroll.hours", {hours: copy.hours})}</dd>
					<dt>{t("scroll.copyCost")}</dt><dd>{formatCp(price)} <span className="muted">{t("scroll.youHave", {money: formatCp(money)})}</span></dd>
					<dt>{t("scroll.copyCheck")}</dt><dd>{t("scroll.copyCheckText", {bonus: fmtMod(copy.dice ?? copy.bonus), dc: copy.dc})}</dd>
				</dl>
				{copy.halved ? <p>{t("scroll.copyHalved")}</p> : null}
				<p>{t("scroll.copyDestroyed")}</p>
				<p className="small muted">{t("scroll.copyCoins")}</p>
				{poor ? <p className="alert alert-warning" role="alert">{t("scroll.copyPoor")}</p> : null}
			</> : <>
				<p>{t("scroll.castingTime", {time: spell ? spellTime(spell, idx) : ""})} {t("scroll.noMaterial")}</p>
				{check ? <p>{t("scroll.useCheck", {ability, bonus: fmtMod(check.dice ?? check.bonus), dc: check.dc})}</p> : null}
				{scroll.concentration ? <p>{concentrating && concentrating !== scroll.spell
					? t("scroll.concentrationEnds", {spell: idx.spells.get(concentrating)?.name || concentrating})
					: t("scroll.concentration")}</p> : null}
				<p>{t("scroll.useGone")}</p>
			</>}
		</div>
	</Modal>;
}
