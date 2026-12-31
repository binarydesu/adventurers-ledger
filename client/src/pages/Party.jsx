// Parties: list/create/join, live dashboard (DM view), settings with source white/blacklists.
import {useCallback, useEffect, useRef, useState} from "react";
import {get} from "../lib/api.js";
import {DEMO, STATIC} from "../lib/edition.js";
import {useApp} from "../lib/app.jsx";
import {usePageLoad} from "../lib/page-load.js";
import {useT} from "../i18n/index.js";
import {savePartyFiles} from "../lib/character-file.js";
import {ErrorBoundary} from "../components/ErrorBoundary.jsx";
import {Initiative} from "./Initiative.jsx";
import {PartyNotes} from "./PartyNotes.jsx";
import {useClocks} from "../lib/clocks.js";
import {useSidekicks} from "../lib/sidekicks.js";
import {Banner, PageWait} from "../components/ui.jsx";
import {PlayerName, usePlayerName} from "../components/party/TableBox.jsx";
import {isAway, useTable, waitingInvite} from "../lib/table.js";
import {Trash} from "../components/storage/Trash.jsx";
import {Treasury} from "../components/party/Treasury.jsx";
import {LevelsDialog} from "../components/party/Levels.jsx";
import {PartyCards} from "../components/party/PartyCards.jsx";
import {CreatePartyForm} from "../components/party/CreatePartyForm.jsx";
import {JoinPartyForm} from "../components/party/JoinPartyForm.jsx";
import {InviteLine, useInviteParty} from "../components/party/InviteLine.jsx";
import {InviteHomebrew} from "../components/party/InviteHomebrew.jsx";
import {OlderLinkNotice, useOlderLink} from "../components/party/older-link.jsx";
import {BlockedJoinDialog} from "../components/party/BlockedJoinDialog.jsx";
import {usePartyData} from "../components/party/party-data.js";
import {PartyHead} from "../components/party/PartyHead.jsx";
import {PartyNav} from "../components/party/PartyNav.jsx";
import {PartyGroup} from "../components/party/PartyGroup.jsx";
import {PartySettings} from "../components/party/PartySettings.jsx";
import {PartyPrepare} from "../components/party/PartyPrepare.jsx";
import {PartyConfirms} from "../components/party/PartyConfirms.jsx";

/** `invite` comes from an invite link of the static edition. */
export function PartiesPage ({invite = ""}) {
	const t = useT();
	const [parties, setParties] = useState(null);
	const [chars, setChars] = useState([]);
	const player = usePlayerName();
	const [join, setJoin] = useState({code: invite || waitingInvite.get(), characterId: ""});
	const [restored, setRestored] = useState(null); // the name of a party that came back from the trash
	const [joined, setJoined] = useState(null); // {party, parts, characterId}: joined, but the party does not allow some parts
	// A player of the party opens the link again, the party has a new address, or the DM moved to another browser.
	const older = useOlderLink(join.code, invite);
	const invited = useInviteParty(join.code);
	const {load, error} = usePageLoad(useCallback(async () => {
		const [p, c] = await Promise.all([get("/api/parties"), get("/api/characters")]);
		setParties(p.parties);
		setChars(c.characters);
	}, []));
	useEffect(() => {
		load();
	}, [load]);
	if (!parties) return <PageWait error={error} retry={load} />;
	// Without a party, both forms are open. Later they stay folded below the list.
	const first = !parties.length;
	const free = chars.filter(c => !c.partyId);
	const hasInvite = Boolean(join.code) && STATIC;
	const restore = async row => {
		await load();
		setRestored(row.name);
	};
	const left = () => {
		setJoined(null);
		load();
	};
	return <div>
		<h2 className="section-title">{t("party.title")}</h2>
		{invited && STATIC ? <InviteLine party={invited} /> : null}
		{STATIC ? <PlayerName player={player} /> : null}
		{older ? <OlderLinkNotice party={older} /> : null}
		{hasInvite ? <InviteHomebrew invite={join.code} /> : null}
		{first ? <p className="muted">{t(STATIC ? "table.none" : "party.none")}</p> : <PartyCards parties={parties} />}
		<div className="party-forms">
			<CreatePartyForm player={player} open={first && !hasInvite} />
			{DEMO ? null : <JoinPartyForm join={join} setJoin={setJoin} invited={invited} free={free} player={player} open={first || hasInvite}
				onBlocked={setJoined} />}
		</div>
		<div className="roster-foot">
			{restored ? <Banner onClose={() => setRestored(null)}>{t(STATIC ? "trash.partyBackTable" : "trash.partyBack", {name: restored})}</Banner> : null}
			<Trash kind="parties" list={parties} onRestored={restore} />
		</div>
		{joined ? <BlockedJoinDialog joined={joined} characterId={joined.characterId} onLeft={left} /> : null}
	</div>;
}

/** All pages of a party. The treasury, the preparation and the settings stay while another page is open, so that half filled forms keep their text. */
export function PartyPage ({id, view}) {
	const t = useT();
	const {toast, showRoll, setRollTarget} = useApp();
	const [kick, setKick] = useState(null);
	const [leaving, setLeaving] = useState(false);
	const [renewing, setRenewing] = useState(false);
	const [saving, setSaving] = useState(false);
	const [levels, setLevels] = useState(false);
	const settingsSeen = useRef(false); // the list of the books is large, so the settings load with the first visit
	const [table, setTable, tableAsked] = useTable(id);
	const {party, setParty, log, addRoll, treasury, showTreasury, fight, load, error, connected} = usePartyData(id);
	const firstOwn = party?.myCharacters[0] || null;
	const criticalRule = party?.variants?.critical || null;
	useEffect(() => {
		if (!party) return undefined;
		setRollTarget({
			partyId: party.id, partyName: party.name, dm: party.role === "dm", characterId: party.role === "dm" ? null : firstOwn, criticalRule,
		});
		return () => setRollTarget(null);
		// eslint-disable-next-line react-hooks/exhaustive-deps -- each answer of the server is a new object
	}, [party?.id, party?.role, party?.name, firstOwn, criticalRule, setRollTarget]);
	const clocks = useClocks(id);
	const sidekicks = useSidekicks(id);
	// The table and the clocks stand above the buttons. If they came later, a button would move away under the finger.
	if (!party || !tableAsked || !clocks.list) return <PageWait error={error} retry={load} />;
	const isDm = party.role === "dm";
	if (view === "settings") settingsSeen.current = true;
	const save = async list => {
		setSaving(true);
		await savePartyFiles(list).catch(e => toast(e.message, "error"));
		setSaving(false);
	};
	const onShowRoll = async e => {
		const shown = await showRoll(e.id, id);
		if (shown) addRoll(shown);
	};
	const done = {renewing: () => setRenewing(false), leaving: () => setLeaving(false), kick: () => setKick(null)};
	const away = isAway(table);
	return <div>
		<PartyHead party={party} table={table} onTable={setTable} connected={connected} />
		<PartyNav id={id} view={view} isDm={isDm} fight={fight} loot={treasury?.items.length} />
		<ErrorBoundary key={view}>
			{view === "group"
				? <PartyGroup party={party} clocks={clocks.list} sidekicks={sidekicks} table={table} log={log} saving={saving} onSave={save} onKick={setKick}
					onLevels={() => setLevels(true)} onRenew={() => setRenewing(true)} onLeave={() => setLeaving(true)} onShowRoll={onShowRoll} />
				: null}
			{view === "initiative" ? <Initiative party={party} sidekicks={sidekicks} /> : null}
			{view === "notes" ? <PartyNotes party={party} clocks={clocks} /> : null}
			{(view === "prepare" || view === "settings") && !isDm ? <div className="alert alert-warning">{t("party.dmOnly")}</div> : null}
		</ErrorBoundary>
		<ErrorBoundary>
			<div hidden={view !== "treasury"}><Treasury party={party} treasury={treasury} closed={away} onChange={showTreasury} /></div>
		</ErrorBoundary>
		{isDm && settingsSeen.current
			? <ErrorBoundary><div hidden={view !== "settings"}>
				<PartySettings key={party.id} saved={party} onParty={setParty} active={view === "settings"} />
			</div></ErrorBoundary>
			: null}
		{isDm ? <ErrorBoundary><div hidden={view !== "prepare"}>
			<PartyPrepare party={party} sidekicks={sidekicks.list || []} onParty={setParty} onTreasury={showTreasury} active={view === "prepare"} />
		</div></ErrorBoundary> : null}
		{levels ? <LevelsDialog party={party} onParty={setParty} onClose={() => setLevels(false)} /> : null}
		<PartyConfirms party={party} renewing={renewing} leaving={leaving} kick={kick} done={done} setParty={setParty} load={load} />
	</div>;
}
