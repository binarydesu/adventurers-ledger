// The first page of a party: the clocks, the actions for the group, its members, sidekicks and rolls.
import {post} from "../../lib/api.js";
import {STATIC} from "../../lib/edition.js";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {isAway} from "../../lib/table.js";
import {Icon} from "../ui.jsx";
import {MoreMenu} from "../sheet/SheetTop.jsx";
import {restTime} from "../sheet/RestDialog.jsx";
import {ClockRow} from "./Clocks.jsx";
import {PartyMembers} from "./PartyMembers.jsx";
import {PartySidekicks} from "./PartySidekicks.jsx";
import {RollLog} from "./RollLog.jsx";
import {isGated} from "./Levels.jsx";

/** The kinds of a signal to the group, with their icons. */
const SIGNALS = [["short", "hourglass"], ["long", "moon"], ["level", "levelup"]];

/** What the DM sends to the sheets of the members: a call for a rest or a new level. */
function SignalMenu ({party}) {
	const t = useT();
	const {toast} = useApp();
	const send = async kind => {
		try {
			await post(`/api/parties/${party.id}/signal`, {kind});
			toast(t(`signal.sent.${kind}`), "info");
		} catch (e) {
			toast(e.message, "error");
		}
	};
	// With a rule for the levels, the game master releases them. A signal would only promise one.
	const kinds = SIGNALS.filter(([kind]) => kind !== "level" || !isGated(party.leveling));
	const restNote = kind => (party.variants?.rests && kind !== "level" ? ` (${restTime(t, kind, party.variants.rests)})` : null);
	return <MoreMenu label={t("signal.group")}>
		{kinds.map(([kind, icon]) => <button key={kind} type="button" title={t("signal.help")} onClick={() => send(kind)}>
			<Icon name={icon} />{t(`signal.send.${kind}`)}{restNote(kind)}
		</button>)}
		<p className="small muted more-menu__note">{t("signal.help")}</p>
	</MoreMenu>;
}

/** The row of buttons above the members. */
function PartyBar ({party, saving, onSave, onLevels, onRenew, onLeave}) {
	const t = useT();
	const isDm = party.role === "dm";
	const mine = isDm ? [] : party.members.filter(m => party.myCharacters.includes(m.characterId));
	const canLeave = !isDm && party.myCharacters.length > 0;
	return <div className="party-bar">
		{mine.length === 1
			? <a className="btn btn-sm btn-primary" href={`#/c/${mine[0].characterId}/sheet`}><Icon name="sheet" size={16} /> {t("party.mySheet")}</a>
			: null}
		{isDm && party.members.length ? <SignalMenu party={party} /> : null}
		{isDm ? <button type="button" className="btn btn-sm" aria-haspopup="dialog" onClick={onLevels}>{t("levels.button")}</button> : null}
		{(isDm && (!STATIC || party.members.length)) || canLeave ? <MoreMenu>
			{/* In the static edition, the line of the table has the button for a new link. */}
			{isDm && !STATIC ? <button type="button" onClick={onRenew}><Icon name="shuffle" />{t("party.newCode")}</button> : null}
			{isDm && party.members.length ? <>
				<button type="button" disabled={saving} onClick={() => onSave(party.members)}><Icon name="download" />{t("party.saveAll")}</button>
				<p className="small muted more-menu__note">{t("party.saveHint")}</p>
			</> : null}
			{canLeave ? <button type="button" onClick={onLeave}><Icon name="leave" />{t("party.leave")}</button> : null}
		</MoreMenu> : null}
	</div>;
}

/** `onSave(members)` saves their characters as files. `onShowRoll(entry)` shows a secret roll to the players. */
export function PartyGroup ({party, clocks, sidekicks, table, log, saving, onSave, onKick, onLevels, onRenew, onLeave, onShowRoll}) {
	const t = useT();
	const isDm = party.role === "dm";
	const isHere = m => (table?.online && m.userId !== party.dmId ? table.online.includes(m.userId) : null);
	return <>
		<ClockRow clocks={clocks} />
		<PartyBar party={party} saving={saving} onSave={onSave} onLevels={onLevels} onRenew={onRenew} onLeave={onLeave} />
		{party.members.length
			? <PartyMembers members={party.members} leveling={party.leveling} variants={party.variants} isHere={isHere} onKick={isDm ? onKick : null}
				onSave={m => onSave([m])} />
			: <p className="muted">{t(STATIC ? "table.noMembers" : "party.noMembers")}</p>}
		<PartySidekicks party={party} sidekicks={sidekicks} closed={isAway(table)} />
		<RollLog log={log} onShow={onShowRoll} />
	</>;
}
