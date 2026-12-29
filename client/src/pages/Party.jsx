// Parties: list/create/join, live dashboard (DM view), settings with source white/blacklists.
import {useCallback, useEffect, useRef, useState} from "react";
import {get, post, put, del} from "../lib/api.js";
import {DEMO, STATIC} from "../lib/edition.js";
import {useApp} from "../lib/app.jsx";
import {usePageLoad} from "../lib/page-load.js";
import {useT} from "../i18n/index.js";
import {navigate, parseHash} from "../lib/router.js";
import {VariantFields, variantNames} from "../components/party/Variants.jsx";
import {afterJoin, refreshSummary} from "../lib/character.js";
import {savePartyFiles} from "../lib/character-file.js";
import {useMissedEvents, usePartyEvents} from "../lib/live.js";
import {withRoll} from "../lib/roll-log.js";
import {ErrorBoundary} from "../components/ErrorBoundary.jsx";
import {Initiative} from "./Initiative.jsx";
import {PartyNotes} from "./PartyNotes.jsx";
import {useClocks} from "../lib/clocks.js";
import {ClockRow} from "../components/party/Clocks.jsx";
import {useSidekicks} from "../lib/sidekicks.js";
import {PartySidekicks} from "../components/party/PartySidekicks.jsx";
import {isRunning} from "@shared/initiative.js";
import {Banner, Confirm, DieIcon, Icon, Modal, PageWait} from "../components/ui.jsx";
import {MoreMenu} from "../components/sheet/SheetTop.jsx";
import {PartyMembers} from "../components/party/PartyMembers.jsx";
import {InviteInput, inviteLabel} from "../components/party/InviteInput.jsx";
import {blockedText} from "../components/sources/BlockedParts.jsx";
import {PlayerName, TableBox, usePlayerName} from "../components/party/TableBox.jsx";
import {isAway, useTable, waitingInvite} from "../lib/table.js";
import {blockedParts} from "@shared/engine/blocked-parts.js";
import {CharPortrait} from "../components/portrait/CharPortrait.jsx";
import {Trash} from "../components/storage/Trash.jsx";
import {Treasury} from "../components/party/Treasury.jsx";
import {LootDrops} from "../components/party/LootDrops.jsx";
import {Encounters} from "../components/party/Encounters.jsx";
import {Npcs} from "../components/npc/Npcs.jsx";
import {RollTables} from "../components/party/RollTables.jsx";
import {LevelsDialog, isGated} from "../components/party/Levels.jsx";
import {restTime} from "../components/sheet/RestDialog.jsx";
import {SourcePicker} from "../components/sources/SourcePicker.jsx";
import {defaultCoreSources} from "@shared/engine/sources.js";

/** `invite` comes from an invite link of the static edition. */
export function PartiesPage ({invite = ""}) {
	const t = useT();
	const {toast} = useApp();
	const [parties, setParties] = useState(null);
	const [chars, setChars] = useState([]);
	const [create, setCreate] = useState({name: "", ruleset: "2024"});
	const {idx} = useApp();
	const player = usePlayerName();
	const [join, setJoin] = useState({code: invite || waitingInvite.get(), characterId: ""});
	const [joinError, setJoinError] = useState(null);
	const [joining, setJoining] = useState(false); // the way to the table of the DM can take some seconds
	const [restored, setRestored] = useState(null); // the name of a party that came back from the trash
	const [joined, setJoined] = useState(null); // {party, parts}: joined, but the party does not allow some parts
	// A player of the party opens the link again, or the party has a new address.
	useEffect(() => {
		if (invite) post("/api/local/invite", {code: invite}).then(r => r.partyId && navigate(`/party/${r.partyId}`), () => {});
	}, [invite]);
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
	return <div>
		<h2 className="section-title">{t("party.title")}</h2>
		{STATIC ? <PlayerName player={player} /> : null}
		{first ? <p className="muted">{t(STATIC ? "table.none" : "party.none")}</p> : <div className="cards party-cards mb">{parties.map(p => <div key={p.id} className="card card--link">
			<div className="card__body">
				<div className="card__name"><a className="card__link" href={`#/party/${p.id}`}>{p.name}</a></div>
				<div className="card__sub">{p.role === "dm" ? t("party.youAreDm") : t("party.dm", {name: p.dm})} · {t("party.rules", {ruleset: p.ruleset})}</div>
				<div className="party-faces" role="img" aria-label={t("party.count", {n: p.members})}>
					{p.faces.map(f => <span key={f.characterId} title={f.name}><CharPortrait id={f.characterId} char={f} size={36} /></span>)}
					{p.members > p.faces.length ? <span className="muted">+{p.members - p.faces.length}</span> : null}
					{p.members ? null : <span className="small muted">{t("party.count", {n: 0})}</span>}
				</div>
				<div className="card__actions"><a className="btn btn-primary" href={`#/party/${p.id}/initiative`}><DieIcon /> {t("party.initiative")}</a><a className="btn" href={`#/party/${p.id}/notes`}>{t("pnotes.title")}</a></div>
			</div>
		</div>)}</div>}
		<div className="party-forms">
			<details className="panel" open={first && !hasInvite}><summary className="panel__head"><span className="panel__title">{t("party.create")}</span></summary>
			<form onSubmit={async e => {
				e.preventDefault();
				if (STATIC && !player.check()) return;
				try {
					if (STATIC) await player.save();
					const res = await post("/api/parties", {name: create.name, ruleset: create.ruleset, sourcePolicy: DEMO ? {mode: "all", list: []} : {mode: "whitelist", list: defaultCoreSources(create.ruleset)}});
					navigate(`/party/${res.party.id}${STATIC ? "" : "/settings"}`);
				} catch (err) {
					toast(err.message, "error");
				}
			}}>
				<div className="panel__body">
					<div className="field"><label htmlFor="pc-name">{t("party.name")}</label><input id="pc-name" type="text" maxLength={80} required value={create.name} onChange={e => setCreate({...create, name: e.target.value})} /></div>
					<div className="field"><label htmlFor="pc-rules">{t("party.ruleset")}</label><select id="pc-rules" value={create.ruleset} onChange={e => setCreate({...create, ruleset: e.target.value})}><option value="2024">{t("new.ruleset.2024")}</option><option value="2014">{t("new.ruleset.2014")}</option></select></div>
					<button className="btn btn-primary">{t("party.create")}</button>
				</div>
			</form></details>
			{DEMO ? null : <details className="panel" open={first || hasInvite}><summary className="panel__head"><span className="panel__title">{t("party.join")}</span></summary>
			<form onSubmit={async e => {
				e.preventDefault();
				if (joining || (STATIC && !player.check())) return;
				setJoinError(null);
				setJoining(true);
				try {
					const res = await post("/api/parties/join", {...join, ...(STATIC ? {name: player.name} : {})});
					waitingInvite.set("");
					const char = await afterJoin(join.characterId, res.party, idx);
					const parts = char ? blockedParts(char, idx, res.party.sourcePolicy) : [];
					if (parts.length) setJoined({party: res.party, parts});
					else navigate(`/party/${res.party.id}`);
				} catch (err) {
					setJoinError(err.message);
				} finally {
					setJoining(false);
				}
			}}>
				<div className="panel__body">
					<div className="field"><label htmlFor="pj-code">{inviteLabel(t)}</label><InviteInput id="pj-code" required value={join.code} onChange={code => setJoin({...join, code})} /></div>
					{free.length ? <div className="field"><label htmlFor="pj-char">{t("party.selectCharacter")}</label><select id="pj-char" required value={join.characterId} onChange={e => setJoin({...join, characterId: e.target.value})}>
						<option value="">{"—"}</option>
						{free.map(c => <option key={c.id} value={c.id}>{c.name} ({c.ruleset})</option>)}
					</select></div> : <div className="field"><p>{t(join.code ? "party.needCharacterInvite" : "party.needCharacter")}</p>
						<a className="btn btn-primary" href="#/new" onClick={() => waitingInvite.set(join.code)}><Icon name="plus" size={16} /> {t("roster.new")}</a></div>}
					{STATIC ? <p className="small muted">{t("table.address")}</p> : null}
					{joinError ? <div className="field-error" role="alert">{joinError}</div> : null}
					{free.length ? <button className="btn btn-primary" disabled={joining}>{t(joining ? "party.joining" : "party.join")}</button> : null}
				</div>
			</form></details>}
		</div>
		<div className="roster-foot">
			{restored ? <Banner onClose={() => setRestored(null)}>{t(STATIC ? "trash.partyBackTable" : "trash.partyBack", {name: restored})}</Banner> : null}
			<Trash kind="parties" list={parties} onRestored={async row => {
				await load();
				setRestored(row.name);
			}} />
		</div>
		{joined ? <Modal title={t("blocked.title", {party: joined.party.name})} onClose={() => navigate(`/party/${joined.party.id}`)} footer={<>
			<button type="button" className="btn" onClick={async () => {
				await post(`/api/parties/${joined.party.id}/leave`, {characterId: join.characterId}).catch(e => toast(e.message, "error"));
				setJoined(null);
				load();
			}}>{t("blocked.leave")}</button>
			<button type="button" className="btn btn-primary" onClick={() => navigate(`/party/${joined.party.id}`)}>{t("blocked.stay")}</button>
		</>}>
			<p>{blockedText(t, joined.parts, idx)}</p>
			<p>{t("blocked.hint")}</p>
		</Modal> : null}
	</div>;
}

/** The kinds of a signal to the group, with their icons. */
const SIGNALS = [["short", "hourglass"], ["long", "moon"], ["level", "levelup"]];

const ROLLS_AT_FIRST = 10;

/** `onShow(roll)` shows a secret roll to the players. Only the DM has secret rolls in the log. */
function RollLog ({log, onShow}) {
	const t = useT();
	const [all, setAll] = useState(false);
	return <section className="panel" aria-label={t("party.rolls")}>
		<div className="panel__head"><h3 className="panel__title">{t("party.rolls")}</h3></div>
		<div className="panel__body roll-log">
			{log.length ? (all ? log : log.slice(0, ROLLS_AT_FIRST)).map(e => <div key={e.id} className="roll-log__row">
				<b className="roll-log__total">{e.result.total}</b>
				<div className="roll-log__what"><div><b>{e.characterName || e.username}</b> <span>{e.label || e.result.expression}</span>
					{e.text ? <div className="roll-log__text">{e.text}</div> : null}
					<div className="small muted">{e.result.expression}{e.result.mode !== "normal" ? ` · ${e.result.mode}` : ""}{e.secret ? ` · ${t("party.secretRoll")}` : ""}</div></div>
				{e.secret ? <button type="button" className="btn btn-xs" aria-label={t("dice.showOne", {name: e.label || e.result.expression})} onClick={() => onShow(e)}>{t("dice.show")}</button> : null}</div>
				<span className="small muted">{new Date(e.at).toLocaleTimeString([], {hour: "2-digit", minute: "2-digit"})}</span>
			</div>) : <p className="muted">{t("dice.empty")}</p>}
			{!all && log.length > ROLLS_AT_FIRST ? <button type="button" className="btn btn-sm mt" onClick={() => setAll(true)}>{t("party.rollsAll", {n: log.length})}</button> : null}
		</div>
	</section>;
}

/** The pages of a party. Each one has an address, so "Back" and a link work. A phone shows all of them without scrolling. */
function PartyNav ({id, view, isDm, fight, loot}) {
	const t = useT();
	const pages = [["group", ""], ["initiative", "/initiative"], ["treasury", "/treasury"], ["notes", "/notes"], ...(isDm ? [["prepare", "/prepare"], ["settings", "/settings"]] : [])];
	return <nav className="sheet-tabs party-nav no-print" aria-label={t("party.pages")}><div className="tabs">
		{pages.map(([key, path]) => <a key={key} href={`#/party/${id}${path}`} aria-current={view === key ? "page" : undefined}>
			{t(`party.page.${key}`)}
			{key === "initiative" && fight ? <span className="party-nav__fight" role="img" aria-label={t("party.fight")} title={t("party.fight")} /> : null}
			{key === "treasury" && loot ? <span className="tab-count" aria-hidden="true">{loot}</span> : null}
		</a>)}
	</div></nav>;
}

/** All pages of a party. The treasury, the preparation and the settings stay while another page is open, so that half filled forms keep their text. */
export function PartyPage ({id, view}) {
	const t = useT();
	const {toast, pushRoll, showRoll, setRollTarget} = useApp();
	const [party, setParty] = useState(null);
	const [log, setLog] = useState([]);
	const [kick, setKick] = useState(null);
	const [leaving, setLeaving] = useState(false);
	const [renewing, setRenewing] = useState(false);
	const [saving, setSaving] = useState(false);
	const [levels, setLevels] = useState(false);
	const [fight, setFight] = useState(false);
	const lootRef = useRef(null);
	const settingsSeen = useRef(false); // the list of the books is large, so the settings load with the first visit
	const [treasury, setTreasury] = useState(null);
	const [table, setTable] = useTable(id);
	const [drops, setDrops] = useState([]);
	const [openedDrop, setOpenedDrop] = useState(null);
	const [npcsAt, setNpcsAt] = useState(0); // goes up with each change of the NPCs
	// A live update or a response may arrive late: only a newer version replaces the shown one.
	const showTreasury = useCallback(next => setTreasury(cur => (cur && next.version < cur.version ? cur : next)), []);
	// Live events that arrive while an answer is on its way go on top of it, because the answer can be older.
	const loads = useRef(new Set());
	const live = useCallback(apply => {
		for (const late of loads.current) late.push(apply);
		apply();
	}, []);
	const {load, error} = usePageLoad(useCallback(async () => {
		const late = [];
		loads.current.add(late);
		try {
			const [p, l, tr, i] = await Promise.all(["", "/log", "/treasury", "/initiative"].map(part => get(`/api/parties/${id}${part}`)));
			setParty(p.party);
			setLog(l.log.slice().reverse());
			showTreasury(tr.treasury);
			setFight(isRunning(i.initiative));
			for (const apply of late) apply();
		} finally {
			loads.current.delete(late);
		}
	}, [id, showTreasury]));
	useEffect(() => {
		load();
	}, [load]);
	const firstOwn = party?.myCharacters[0] || null;
	useEffect(() => {
		if (!party) return undefined;
		setRollTarget({partyId: party.id, partyName: party.name, dm: party.role === "dm", characterId: party.role === "dm" ? null : firstOwn});
		return () => setRollTarget(null);
		// eslint-disable-next-line react-hooks/exhaustive-deps -- each answer of the server is a new object
	}, [party?.id, party?.role, party?.name, firstOwn, setRollTarget]);
	const clocks = useClocks(id);
	const sidekicks = useSidekicks(id);
	const connected = usePartyEvents(id, {
		character: e => live(() => setParty(p => (p ? {...p, members: p.members.map(m => (m.characterId === e.id ? {...m, name: e.name, summary: e.summary, state: e.state, level: e.level ?? m.level, ...e.look} : m))} : p))),
		roll: e => {
			live(() => setLog(l => withRoll(l, e, 200)));
			pushRoll(e, id);
		},
		party: e => {
			if (e.gone) toast(t("table.gone", {party: e.gone}));
			// The user can be on the way to another page already.
			if (!e.deleted) load();
			else if (parseHash(window.location.hash).params.id === id) navigate("/parties");
		},
		treasury: showTreasury,
		initiative: data => live(() => setFight(isRunning(data))),
	});
	useMissedEvents(connected, load);
	if (!party) return <PageWait error={error} retry={load} />;
	const isDm = party.role === "dm";
	if (view === "settings") settingsSeen.current = true;
	const save = async list => {
		setSaving(true);
		await savePartyFiles(list).catch(e => toast(e.message, "error"));
		setSaving(false);
	};
	const members = party.members.length ? <PartyMembers members={party.members} leveling={party.leveling} variants={party.variants} isHere={m => (table?.online && m.userId !== party.dmId ? table.online.includes(m.userId) : null)} onKick={isDm ? setKick : null} onSave={m => save([m])} />
		: <p className="muted">{t(STATIC ? "table.noMembers" : "party.noMembers")}</p>;
	const newCode = async () => {
		setRenewing(false);
		try {
			const r = await post(`/api/parties/${id}/invite`);
			setParty(p => ({...p, inviteCode: r.inviteCode}));
			toast(t("party.codeChanged"), "success");
		} catch (e) {
			toast(e.message, "error");
		}
	};
	const signal = async kind => {
		try {
			await post(`/api/parties/${id}/signal`, {kind});
			toast(t(`signal.sent.${kind}`), "info");
		} catch (e) {
			toast(e.message, "error");
		}
	};
	const leave = async () => {
		setLeaving(false);
		try {
			for (const cid of party.myCharacters) await post(`/api/parties/${id}/leave`, {characterId: cid});
			navigate("/parties");
		} catch (e) {
			toast(e.message, "error");
			load(); // some of the characters can be out already
		}
	};
	const canLeave = !isDm && party.myCharacters.length > 0;
	const dot = isAway(table) ? [false, t(table.state === "connecting" ? "party.offline" : "table.dot.closed")] : [connected, t(connected ? "party.live" : "party.offline")];
	const mine = isDm ? [] : party.members.filter(m => party.myCharacters.includes(m.characterId));
	return <div>
		<header className="party-head">
			<h2 className="party-head__name">{party.name}</h2>
			{/* The line of the table says the same to the DM. */}
			{table?.role === "dm" ? null : <span className={`small muted live-dot${dot[0] ? "" : " live-dot--off"}`}>{dot[1]}</span>}
		</header>
		{DEMO ? <p className="small muted">{t("demo.table")}</p> : STATIC ? <TableBox partyId={id} table={table} onTable={setTable} /> : null}
		<div className="small muted party-facts">
			<span>{isDm ? t("party.youAreDm") : t("party.dm", {name: party.dm})}</span>
			<span>{t("party.rules", {ruleset: party.ruleset})}</span>
			{party.variants ? <span data-testid="party-variants">{variantNames(t, party.variants).join(", ")}</span> : null}
			{isDm && STATIC && party.sourcePolicy.mode === "whitelist" ? <span>{t("table.books", {n: party.sourcePolicy.list.length})} <a href={`#/party/${id}/settings`}>{t("table.booksChange")}</a></span> : null}
			{isDm && !STATIC ? <span>{t("party.inviteCode")}: <b className="invite-code" data-testid="invite-code">{party.inviteCode}</b></span> : null}
		</div>
		<PartyNav id={id} view={view} isDm={isDm} fight={fight} loot={treasury?.items.length} />
		<ErrorBoundary key={view}>
			{view === "group" ? <>
				<ClockRow clocks={clocks.list} />
				<div className="party-bar">
					{mine.length === 1 ? <a className="btn btn-sm btn-primary" href={`#/c/${mine[0].characterId}/sheet`}><Icon name="sheet" size={16} /> {t("party.mySheet")}</a> : null}
					{isDm && party.members.length ? <MoreMenu label={t("signal.group")}>
						{/* With a rule for the levels, the game master releases them. A signal would only promise one. */}
						{SIGNALS.filter(([kind]) => kind !== "level" || !isGated(party.leveling)).map(([kind, icon]) => <button key={kind} type="button" title={t("signal.help")} onClick={() => signal(kind)}><Icon name={icon} />{t(`signal.send.${kind}`)}{party.variants?.rests && kind !== "level" ? ` (${restTime(t, kind, party.variants.rests)})` : null}</button>)}
						<p className="small muted more-menu__note">{t("signal.help")}</p>
					</MoreMenu> : null}
					{isDm ? <button type="button" className="btn btn-sm" aria-haspopup="dialog" onClick={() => setLevels(true)}>{t("levels.button")}</button> : null}
					{(isDm && (!STATIC || party.members.length)) || canLeave ? <MoreMenu>
						{/* In the static edition, the line of the table has the button for a new link. */}
						{isDm && !STATIC ? <button type="button" onClick={() => setRenewing(true)}><Icon name="shuffle" />{t("party.newCode")}</button> : null}
						{isDm && party.members.length ? <>
							<button type="button" disabled={saving} onClick={() => save(party.members)}><Icon name="download" />{t("party.saveAll")}</button>
							<p className="small muted more-menu__note">{t("party.saveHint")}</p>
						</> : null}
						{canLeave ? <button type="button" onClick={() => setLeaving(true)}><Icon name="leave" />{t("party.leave")}</button> : null}
					</MoreMenu> : null}
				</div>
				{members}
				<PartySidekicks party={party} sidekicks={sidekicks} closed={isAway(table)} />
				<RollLog log={log} onShow={async e => {
					const shown = await showRoll(e.id, id);
					if (shown) setLog(l => withRoll(l, shown, 200));
				}} />
			</> : null}
			{view === "initiative" ? <Initiative party={party} sidekicks={sidekicks} /> : null}
			{view === "notes" ? <PartyNotes party={party} clocks={clocks} /> : null}
			{(view === "prepare" || view === "settings") && !isDm ? <div className="alert alert-warning">{t("party.dmOnly")}</div> : null}
		</ErrorBoundary>
		<ErrorBoundary><div hidden={view !== "treasury"}><Treasury party={party} treasury={treasury} closed={isAway(table)} onChange={showTreasury} /></div></ErrorBoundary>
		{isDm && settingsSeen.current ? <ErrorBoundary><div hidden={view !== "settings"}><PartySettings key={party.id} saved={party} onParty={setParty} /></div></ErrorBoundary> : null}
		{isDm ? <ErrorBoundary><div hidden={view !== "prepare"}>
			<Encounters party={party} sidekicks={sidekicks.list || []} onParty={setParty} npcsAt={npcsAt} active={view === "prepare"} drops={drops} onDrop={(dropId, show) => {
				setOpenedDrop({id: dropId});
				if (show) lootRef.current?.scrollIntoView({block: "start"});
			}} />
			<Npcs party={party} active={view === "prepare"} onChange={() => setNpcsAt(n => n + 1)} />
			<RollTables party={party} active={view === "prepare"} />
			<div ref={lootRef} className="party-loot"><LootDrops party={party} onTreasury={showTreasury} onDrops={setDrops} opened={openedDrop} /></div>
		</div></ErrorBoundary> : null}
		{levels ? <LevelsDialog party={party} onParty={setParty} onClose={() => setLevels(false)} /> : null}
		{renewing ? <Confirm action={t("party.newCode")} message={t("party.newCodeConfirm")} onNo={() => setRenewing(false)} onYes={newCode} /> : null}
		{leaving ? <Confirm action={t("party.leave")} message={t("party.leaveConfirm", {party: party.name})} onNo={() => setLeaving(false)} onYes={leave} /> : null}
		{kick ? <Confirm action={t("party.remove")} message={`${t("party.remove")}: ${kick.name}?`} onNo={() => setKick(null)} onYes={async () => {
			const m = kick;
			setKick(null);
			await post(`/api/parties/${id}/leave`, {characterId: m.characterId}).catch(e => toast(e.message, "error"));
			load();
		}} /> : null}
	</div>;
}

function PartySettings ({saved, onParty}) {
	const t = useT();
	const {toast, idx} = useApp();
	const {id} = saved;
	const [edits, setEdits] = useState({}); // a live change of the party keeps what the DM typed
	const party = {...saved, ...edits};
	const change = part => setEdits(cur => ({...cur, ...part}));
	const [confirm, setConfirm] = useState(false);
	const counted = useRef(JSON.stringify(saved.variants || null)); // the variants that the values in the list of the party have
	return <div>
		<h3 className="section-title">{t("party.settings")}</h3>
		<form className="panel" onSubmit={async e => {
			e.preventDefault();
			try {
				const res = await put(`/api/parties/${id}`, {name: party.name, sourcePolicy: party.sourcePolicy, ruleset: party.ruleset, playersAddItems: party.playersAddItems, variants: party.variants});
				onParty(cur => ({...cur, ...res.party}));
				setEdits({});
				toast(t("common.saved"), "success");
				const variants = JSON.stringify(res.party.variants || null);
				if (variants === counted.current || !idx) return;
				counted.current = variants;
				// The list of the party shows the values with the new rules before the players open their sheets. A failure costs only that.
				for (const m of res.party.members) await refreshSummary(m.characterId, res.party, idx).catch(() => {});
			} catch (err) {
				toast(err.message, "error");
			}
		}}>
			<div className="panel__body">
				<div className="row">
					<div className="field grow"><label htmlFor="ps-name">{t("party.name")}</label><input id="ps-name" type="text" maxLength={80} value={party.name} onChange={e => change({name: e.target.value})} /></div>
					<div className="field"><label htmlFor="ps-rules">{t("party.ruleset")}</label><select id="ps-rules" value={party.ruleset} disabled={party.members.length > 0} onChange={e => change({ruleset: e.target.value})}><option value="2024">{t("new.ruleset.2024")}</option><option value="2014">{t("new.ruleset.2014")}</option></select></div>
				</div>
				<label className="row small mb"><input type="checkbox" checked={party.playersAddItems !== false} onChange={e => change({playersAddItems: e.target.checked})} /> {t("party.playersAddItems")}</label>
				<p className="small muted">{t("party.playersAddItemsHint")}</p>
				<VariantFields variants={party.variants} onChange={variants => change({variants})} />
				<h3 className="section-title">{t("party.sources")}</h3>
				<SourcePicker forParty policy={party.sourcePolicy} ruleset={party.ruleset} onChange={sp => change({sourcePolicy: sp})} />
				<div className="row mt">
					<button className="btn btn-primary">{t("common.save")}</button>
					<span className="grow" />
					<button type="button" className="btn btn-danger" onClick={() => setConfirm(true)}>{t("party.deleteParty")}</button>
				</div>
			</div>
		</form>
		{confirm ? <Confirm message={t("party.deleteConfirm", {name: saved.name})} onNo={() => setConfirm(false)} onYes={async () => {
			setConfirm(false);
			try {
				await del(`/api/parties/${id}`);
				navigate("/parties");
			} catch (e) {
				toast(e.message, "error");
			}
		}} /> : null}
	</div>;
}
