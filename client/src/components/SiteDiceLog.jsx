// The rolls in the dice roller of the 5etools site. Its class names give them the look of the other rolls there, because
// the styles of the app count only inside the app.
import {useEffect, useLayoutEffect, useState} from "react";
import {createPortal} from "react-dom";
import {useApp} from "../lib/app.jsx";
import {useT} from "../i18n/index.js";
import {describeRoll} from "@shared/dice.js";
import {typedRoll} from "../lib/typed-roll.js";

const NATURAL = {20: ["roll-max", "dice.nat20"], 1: ["roll-min", "dice.nat1"]};

/** "[14] + 5" without "= 19" at its end: the total stands before it. */
const diceOf = result => describeRoll(result).replace(/ = -?\d+$/, "");

function SiteRoll ({e}) {
	const t = useT();
	const {showRoll} = useApp();
	const {mode, natural, total, expression} = e.result;
	const [color, naturalText] = (!e.text && NATURAL[natural]) || ["", null]; // on a roll table, a 20 is only a line
	const notes = [mode === "normal" ? null : t(`dice.${mode}`), e.secret ? t("dice.secretRoll") : null].filter(Boolean).join(", ");
	return <>
		<span className="roll-label">{e.label || t("common.roll")}{notes ? ` (${notes})` : ""}: </span>
		<span className={`roll ${color}`}>{total}</span>{" "}
		<span className="ve-muted ve-small"><i>{expression}</i> ⇒ {diceOf(e.result)}</span>
		{naturalText ? <b className={`ledger-roll__more roll ${color}`}>{t(naturalText)}</b> : null}
		{e.text ? <span className="ledger-roll__more message">{e.text}</span> : null}
		{e.secret && e.partyId ? <button type="button" className="ledger-roll__show ve-btn ve-btn-default ve-btn-xs"
			aria-label={t("dice.showOne", {name: e.label || expression})} onClick={() => showRoll(e.id, e.partyId)}>{t("dice.show")}</button> : null}
	</>;
}

/** An element of this page that the site gets. */
const useNode = className => useState(() => Object.assign(document.createElement("div"), {className}))[0];

/** One roll in the roller. Its content follows the log, for example when the DM shows a secret roll. */
function RollInSite ({roller, entry, onFail}) {
	const t = useT();
	const node = useNode("ledger-roll");
	const name = entry.characterName || entry.username || t("app.name");
	useLayoutEffect(() => {
		try {
			return roller.add(name, node);
		} catch {
			return onFail(); // a version of the site that works in another way: the app shows its own panel
		}
	}, [roller, name, node, onFail]);
	return createPortal(<SiteRoll e={entry} />, node);
}

function LineInSite ({roller, children}) {
	const node = useNode("ledger-roll-who ve-small ve-muted");
	useLayoutEffect(() => roller.addLine(node), [roller, node]);
	return createPortal(children, node);
}

/** `who` says who sees the next roll. `onFail` comes when the roller does not take a roll. */
export function SiteDiceLog ({roller, onFail, who}) {
	const {diceLog, setDiceLog, diceOpen, setDiceOpen, roll, rollParty} = useApp();
	const inParty = Boolean(rollParty);

	// The user also opens and closes the roller with the buttons of the site.
	useEffect(() => roller.watch({onOpen: open => setDiceOpen(open ? "all" : false), onClear: () => setDiceLog([])}), [roller, setDiceOpen, setDiceLog]);
	useEffect(() => {
		if (diceOpen) roller.open();
		else roller.close();
	}, [roller, diceOpen]);

	// In a party, the others see what the user types into the field of the site. What only the site can roll stays there.
	useEffect(() => roller.onEnter(text => {
		const typed = inParty ? typedRoll(text) : null;
		if (typed) roll(typed);
		return Boolean(typed);
	}), [roller, inParty, roll]);

	return <>
		{[...diceLog].reverse().map(e => <RollInSite key={e.id} roller={roller} entry={e} onFail={onFail} />)}
		<LineInSite roller={roller}>{who}</LineInSite>
		{diceOpen ? <div className="dice-room" /> : null}
	</>;
}
