// The line at the lower edge of the sheet while a fight of the party runs. It lies there so that nothing on the sheet moves
// when the fight starts or ends.
import {useT} from "../../i18n/index.js";
import {fightLine} from "@shared/fight-line.js";

/** Whose turn it is. A hidden figure has its turn when there is no name. */
function turnText (t, {current, isOwn}) {
	if (isOwn) return t("fight.yourTurn");
	return current ? t("init.turnOf", {name: current}) : t("party.fight");
}

/** What comes next for the player. */
function nextText (t, {next, isOwnNext, needsValue}) {
	if (needsValue) return t("fight.needsValue");
	if (isOwnNext) return t("fight.youNext");
	return next ? t("fight.next", {name: next}) : null;
}

/** `fight` comes from `usePartyFight`. Without a connection, the line shows the last state and does not call to the own turn. */
export function FightLine ({partyId, characterId, fight}) {
	const t = useT();
	const line = fightLine(fight.init, characterId);
	let content = null;
	if (line) {
		const live = fight.connected;
		const round = t("init.round", {n: line.round});
		const last = line.current ? `${round}, ${t("init.turnOf", {name: line.current})}` : round;
		const details = live ? [round, nextText(t, line)].filter(Boolean).join(" · ") : t("fight.lastSeen", {state: last});
		content = <a className={`fight-line${live && line.isOwn ? " fight-line--own" : ""}`} href={`#/party/${partyId}/initiative`}>
			<b>{live ? turnText(t, line) : t("fight.offline")}</b>
			<span>{details}</span>
			<span className="fight-line__go" aria-hidden="true">{"›"}</span>
		</a>;
	}
	// The box is there before the fight, so that a screen reader says what comes into it.
	return <div className="fight-dock no-print" role="status" data-testid="fight-line">{content}</div>;
}
